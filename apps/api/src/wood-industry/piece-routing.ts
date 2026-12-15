import { ROUTE_PROFILES, type RouteProfile } from '@warehouse-os/wood-engine';
import { CANONICAL_STATION_ORDER, normalizeStationCode } from './station-registry';

export { ROUTE_PROFILES, type RouteProfile };

/**
 * موتور مسیریابی قطعی قطعه‌به‌قطعه (Per-Piece Production Routing)
 *
 * هر قطعه صرفاً بر اساس داده‌های مهندسی خود (نوار PVC، عملیات CNC، هندسه، طرح درب)
 * مسیر تولید دقیق خود را دریافت می‌کند؛ هرگز از نام قطعه (مثل وجود واژه «درب»)
 * نیاز به CNC یا نوارکاری استنباط نمی‌شود.
 */

export interface PieceCncAnalysis {
  requiresCnc: boolean;
  reasons: string[];
}

export interface SkippedStationInfo {
  code: string;
  reason: string;
}

export interface PieceRouteResolution {
  route: string[];
  cnc: PieceCncAnalysis;
  hasEdgeBanding: boolean;
  skippedStations: SkippedStationInfo[];
  preserveExplicitOrder?: boolean;
  profile?: RouteProfile | null;
}

export interface ResolvePieceRouteOptions {
  supportedStations?: string[];
  preserveExplicitOrder?: boolean;
  routeProfile?: RouteProfile | string | null;
}

export const DEFAULT_PIECE_ORDER_ROUTE: readonly string[] = [
  'SAW',
  'EDGE',
  'CNC',
  'ASSM',
  'QC_PACK',
];

export const WORKSHOP_STATION_ORDER: readonly string[] = CANONICAL_STATION_ORDER;

const EMPTY_EDGE_VALUES = new Set([
  '',
  'none',
  'null',
  'undefined',
  'false',
  '0',
  '0mm',
  '0 mm',
  '0میل',
  '0 میل',
  '-',
  '—',
  'no',
  'off',
  'n/a',
  'ندارد',
  'بدون',
  'بدون نوار',
  'بدون pvc',
  'بدون پی وی سی',
]);

const FLAT_PATTERN_VALUES = new Set([
  '',
  '-',
  'flat',
  'kd-door-flat',
  'slab',
  'plain',
  'none',
  'simple',
  'minimal',
  'ساده',
  'تخت',
  'بدون طرح',
  'ندارد',
]);

const CURVED_PRIMITIVE_PATTERN =
  /(arc|curve|bezier|spline|circle|ellipse|polygon|polyline|path|fillet|round)/i;
const CUTOUT_PRIMITIVE_PATTERN = /(cutout|pocket|inner)/i;
const GROOVE_PRIMITIVE_PATTERN = /(groove|slot|rebate|rabbet|dado)/i;
const MITER_PRIMITIVE_PATTERN = /(miter|chamfer|bevel)/i;
const HOLE_PRIMITIVE_PATTERN = /(hole|drill|bore|hinge|pin|dowel|minifix)/i;

const DRILL_ONLY_OP_PATTERN =
  /^(drill|drilling|bore|boring|hole|hinge|hinge_cup|hinge_hole|shelf_pin|shelfpin|pin|dowel|minifix|cam|system32|line_bore|confirmat|handle_hole|screw|سوراخ|لولا|پین|الیت)$/i;

const NON_DRILL_CNC_OP_PATTERN =
  /(groove|slot|rabbet|rebate|dado|pocket|cutout|profile|carv|engrav|frame|arch|curve|contour|miter|chamfer|bevel|led|شیار|پاکت|برش داخلی|کانتور|قوس|ابزار|منبت|قاب|فارسی|فاق)/i;

export const CNC_REASON = {
  DOOR_PATTERN: 'طرح ابزارزنی درب',
  CURVED_CONTOUR: 'برش قوس / کانتور غیرمستطیلی',
  GROOVE_LED: 'شیار فیبر پشت / لاینر LED',
  GLASS_REBATE: 'فاق شیشه‌خور',
  CUTOUT_POCKET: 'برش داخلی / پاکت',
  MITER_45: 'فارسی‌بر ۴۵ درجه',
  CNC_BORING: 'سوراخ‌کاری CNC لولا و پین',
  EXPLICIT_CNC: 'ماشین‌کاری CNC (ثبت صریح)',
} as const;

function isManualDrillFlagged(entry: unknown): boolean {
  if (!entry || typeof entry !== 'object') return false;
  const obj = entry as Record<string, unknown>;
  if (obj.manual === true || obj.isManualDrill === true || obj.manualDrill === true) {
    return true;
  }
  const mode = typeof obj.mode === 'string' ? obj.mode.trim().toLowerCase() : '';
  const execution = typeof obj.execution === 'string' ? obj.execution.trim().toLowerCase() : '';
  return mode === 'manual' || execution === 'manual';
}

function isDrillOnlyOp(entry: unknown): boolean {
  if (!entry || typeof entry !== 'object') return false;
  const obj = entry as Record<string, unknown>;
  const rawType = String(obj.type ?? obj.kind ?? obj.op ?? obj.operation ?? '').trim();
  const rawLabel = String(obj.label ?? obj.name ?? '').trim();
  const combined = `${rawType} ${rawLabel}`.toLowerCase();
  if (NON_DRILL_CNC_OP_PATTERN.test(combined)) {
    return false;
  }
  if (!rawType && !rawLabel) return false;
  if (rawType && DRILL_ONLY_OP_PATTERN.test(rawType)) return true;
  return /(drill|bore|boring|hole|hinge|shelf.?pin|dowel|minifix|system.?32|سوراخ|لولا|پین|الیت)/i.test(
    combined,
  );
}

function classifyCncOpReason(entry: unknown): string {
  if (!entry || typeof entry !== 'object') return CNC_REASON.EXPLICIT_CNC;
  const obj = entry as Record<string, unknown>;
  const rawType = String(obj.type ?? obj.kind ?? obj.op ?? obj.operation ?? '').trim();
  const rawLabel = String(obj.label ?? obj.name ?? '').trim();
  const combined = `${rawType} ${rawLabel}`.toLowerCase();

  if (/(carv|engrav|frame|door.?pattern|shaker|neoclassic|ابزار|منبت|قاب)/i.test(combined)) {
    return CNC_REASON.DOOR_PATTERN;
  }
  if (/(miter|chamfer|bevel|فارسی|45|۴۵)/i.test(combined)) {
    return CNC_REASON.MITER_45;
  }
  if (/(groove|slot|rabbet|dado|led|شیار|لاینر)/i.test(combined)) {
    return CNC_REASON.GROOVE_LED;
  }
  if (/(rebate|glass|فاق|شیشه)/i.test(combined)) {
    return CNC_REASON.GLASS_REBATE;
  }
  if (/(pocket|cutout|inner|sink|پاکت|برش داخلی|حفره)/i.test(combined)) {
    return CNC_REASON.CUTOUT_POCKET;
  }
  if (/(arch|curve|contour|profile|arc|circle|ellipse|polygon|fillet|قوس|کانتور|پروفیل|منحنی)/i.test(combined)) {
    return CNC_REASON.CURVED_CONTOUR;
  }
  if (isDrillOnlyOp(entry)) {
    return CNC_REASON.CNC_BORING;
  }
  if (rawLabel) {
    return rawLabel;
  }
  return CNC_REASON.EXPLICIT_CNC;
}

function normalizeDigits(text: string): string {
  return text
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

export function normalizePieceStationCode(code?: string | null): string {
  return normalizeStationCode(code);
}

function isActiveEdgeSpec(value: unknown): boolean {
  if (value === null || value === undefined || value === false || value === 0) {
    return false;
  }
  if (value === true) {
    return true;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0;
  }
  if (typeof value === 'string') {
    const normalized = normalizeDigits(value).trim().toLowerCase().replace(/\s+/g, ' ');
    return !EMPTY_EDGE_VALUES.has(normalized);
  }
  if (Array.isArray(value)) {
    return value.some((entry) => isActiveEdgeSpec(entry));
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (obj.enabled === false || obj.applied === false || obj.active === false) {
      return false;
    }
    if (obj.thicknessMm !== undefined) {
      const thickness = Number(obj.thicknessMm);
      if (!Number.isFinite(thickness) || thickness <= 0) return false;
      if (obj.type !== undefined && !isActiveEdgeSpec(obj.type)) return false;
      return true;
    }
    if (obj.thickness !== undefined) {
      return isActiveEdgeSpec(obj.thickness);
    }
    if (obj.value !== undefined) {
      return isActiveEdgeSpec(obj.value);
    }
    if (obj.type !== undefined) {
      return isActiveEdgeSpec(obj.type);
    }
    if (obj.material !== undefined) {
      return isActiveEdgeSpec(obj.material);
    }
    if (obj.enabled === true || obj.applied === true || obj.active === true) {
      return true;
    }
    return Object.values(obj).some((nested) => isActiveEdgeSpec(nested));
  }
  return false;
}

function hasActivePolygonEdgeBanding(source: Record<string, unknown> | null | undefined): boolean {
  if (!source || typeof source !== 'object') return false;
  if (
    typeof source.totalEdgeBandLengthMm === 'number' &&
    Number.isFinite(source.totalEdgeBandLengthMm) &&
    source.totalEdgeBandLengthMm > 0
  ) {
    return true;
  }
  if (Array.isArray(source.polygonEdgeSpecs)) {
    return source.polygonEdgeSpecs.some((entry) => {
      if (!entry || typeof entry !== 'object') return false;
      const obj = entry as Record<string, unknown>;
      const thickness = Number(obj.edgeBandMm ?? obj.edgeBandThicknessMm);
      return Number.isFinite(thickness) && thickness > 0;
    });
  }
  return false;
}

/**
 * بررسی دقیق نیاز قطعه به ایستگاه نوارکاری (EDGE / PVC).
 * تمامی فیلدهای متداول لبه را بررسی می‌کند و در صورت خالی/صفر/«ندارد» بودن همه، false برمی‌گرداند.
 */
export function hasAnyEdgeBanding(part: any): boolean {
  if (!part || typeof part !== 'object') return false;

  const snap =
    part.designSnapshot && typeof part.designSnapshot === 'object' && !Array.isArray(part.designSnapshot)
      ? (part.designSnapshot as Record<string, unknown>)
      : null;

  if (hasActivePolygonEdgeBanding(part as Record<string, unknown>) || hasActivePolygonEdgeBanding(snap)) {
    return true;
  }

  const candidates: unknown[] = [
    part.edgeL1,
    part.edgeL2,
    part.edgeW1,
    part.edgeW2,
    part.edgeTop,
    part.edgeBottom,
    part.edgeLeft,
    part.edgeRight,
    part.edges,
    part.pvc,
    part.edgeBanding,
    snap?.edgeL1,
    snap?.edgeL2,
    snap?.edgeW1,
    snap?.edgeW2,
    snap?.edgeTop,
    snap?.edgeBottom,
    snap?.edgeLeft,
    snap?.edgeRight,
    snap?.edges,
    snap?.pvc,
    snap?.edgeBanding,
  ];

  return candidates.some((candidate) => isActiveEdgeSpec(candidate));
}

function analyzeGeometryPrimitives(
  primitives: unknown,
  explicitCncBoring: boolean | undefined,
): {
  curved: boolean;
  cutoutOrPocket: boolean;
  groove: boolean;
  miter: boolean;
  cncHole: boolean;
  multiFeature: boolean;
} {
  if (!Array.isArray(primitives) || primitives.length === 0) {
    return {
      curved: false,
      cutoutOrPocket: false,
      groove: false,
      miter: false,
      cncHole: false,
      multiFeature: false,
    };
  }

  let curved = false;
  let cutoutOrPocket = false;
  let groove = false;
  let miter = false;
  let cncHole = false;
  let effectivePrimitiveCount = 0;

  for (const prim of primitives) {
    if (!prim || typeof prim !== 'object') continue;
    const p = prim as Record<string, unknown>;
    if (isManualDrillFlagged(p)) continue;

    const typeStr = [p.type, p.kind, p.shape, p.role, p.op]
      .filter((v) => typeof v === 'string')
      .join(' ');

    const isHolePrim = HOLE_PRIMITIVE_PATTERN.test(typeStr) && !NON_DRILL_CNC_OP_PATTERN.test(typeStr);
    if (isHolePrim && explicitCncBoring === false) {
      continue;
    }

    effectivePrimitiveCount += 1;

    if (
      CURVED_PRIMITIVE_PATTERN.test(typeStr) ||
      p.isCurved === true ||
      p.curved === true ||
      (typeof p.cornerRadius === 'number' && p.cornerRadius > 0) ||
      (typeof p.filletRadius === 'number' && p.filletRadius > 0)
    ) {
      curved = true;
    }
    if (CUTOUT_PRIMITIVE_PATTERN.test(typeStr)) {
      cutoutOrPocket = true;
    }
    if (GROOVE_PRIMITIVE_PATTERN.test(typeStr)) {
      groove = true;
    }
    if (MITER_PRIMITIVE_PATTERN.test(typeStr)) {
      miter = true;
    }
    if (isHolePrim) {
      cncHole = true;
    }
  }

  const multiFeature = effectivePrimitiveCount > 1;
  return { curved, cutoutOrPocket, groove, miter, cncHole, multiFeature };
}

function isNonFlatPattern(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = trimmed.toLowerCase();
  if (FLAT_PATTERN_VALUES.has(normalized)) return null;
  return trimmed;
}

/**
 * تحلیل مهندسی نیاز قطعه به ماشین‌کاری CNC.
 * هرگز از نام قطعه (مانند «درب») نتیجه نمی‌گیرد و فقط داده‌های ساختاریافتهٔ مهندسی را می‌سنجد.
 * سوراخ‌کاری دستی (manual / isManualDrill یا cncBoring === false برای سوراخ‌های لولا و پین طبقه)
 * قطعه را به اشتباه وارد صف CNC نمی‌کند.
 */
export function analyzePieceCncRequirement(part: any): PieceCncAnalysis {
  if (!part || typeof part !== 'object') {
    return { requiresCnc: false, reasons: [] };
  }

  const reasons: string[] = [];
  const pushReason = (reason: string) => {
    if (reason && !reasons.includes(reason)) {
      reasons.push(reason);
    }
  };

  const snap =
    part.designSnapshot && typeof part.designSnapshot === 'object' && !Array.isArray(part.designSnapshot)
      ? (part.designSnapshot as Record<string, any>)
      : null;

  const explicitCncBoring: boolean | undefined =
    part.cncBoring === true || snap?.cncBoring === true
      ? true
      : part.cncBoring === false || snap?.cncBoring === false
        ? false
        : undefined;

  // (a) Structured CNC operations (excluding manual drills & non-opted-in drill ops when cncBoring === false)
  const allCncOps: unknown[] = [
    ...(Array.isArray(part.cncOps) ? part.cncOps : []),
    ...(Array.isArray(snap?.cncOps) ? snap.cncOps : []),
  ];
  for (const op of allCncOps) {
    if (isManualDrillFlagged(op)) continue;
    if (explicitCncBoring === false && isDrillOnlyOp(op)) continue;
    pushReason(classifyCncOpReason(op));
  }

  // Holes: manual holes never trigger CNC; when cncBoring === false, drill holes skip CNC;
  // when cncBoring === true, piece explicitly opts into CNC boring.
  const allHoles: unknown[] = [
    ...(Array.isArray(part.holes) ? part.holes : []),
    ...(Array.isArray(snap?.holes) ? snap.holes : []),
  ];
  const cncHoles = allHoles.filter((h) => !isManualDrillFlagged(h));
  if (explicitCncBoring === true || (explicitCncBoring !== false && cncHoles.length > 0)) {
    pushReason(CNC_REASON.CNC_BORING);
  }

  if (
    (Array.isArray(part.grooves) && part.grooves.length > 0) ||
    (Array.isArray(snap?.grooves) && snap.grooves.length > 0) ||
    part.hasBackGroove === true ||
    snap?.hasBackGroove === true
  ) {
    pushReason(CNC_REASON.GROOVE_LED);
  }
  if (part.hasGlassRebate === true || snap?.hasGlassRebate === true) {
    pushReason(CNC_REASON.GLASS_REBATE);
  }
  if (
    (Array.isArray(part.pockets) && part.pockets.length > 0) ||
    (Array.isArray(snap?.pockets) && snap.pockets.length > 0) ||
    (Array.isArray(part.cutouts) && part.cutouts.length > 0) ||
    (Array.isArray(snap?.cutouts) && snap.cutouts.length > 0)
  ) {
    pushReason(CNC_REASON.CUTOUT_POCKET);
  }
  const snapParams =
    snap?.params && typeof snap.params === 'object' && !Array.isArray(snap.params)
      ? (snap.params as Record<string, unknown>)
      : null;

  if (part.hasMiter45 === true || snap?.hasMiter45 === true) {
    pushReason(CNC_REASON.MITER_45);
  } else {
    const miterVal =
      (typeof part.miter === 'string' ? part.miter : undefined) ??
      (typeof snapParams?.miter === 'string' ? snapParams.miter : undefined);
    if (miterVal && !FLAT_PATTERN_VALUES.has(miterVal.trim().toLowerCase())) {
      pushReason(CNC_REASON.MITER_45);
    }
  }

  const linerVal =
    (typeof part.liner === 'string' ? part.liner : undefined) ??
    (typeof snapParams?.liner === 'string' ? snapParams.liner : undefined);
  if (linerVal && !FLAT_PATTERN_VALUES.has(linerVal.trim().toLowerCase())) {
    pushReason(CNC_REASON.GROOVE_LED);
  }

  const steelVal =
    (typeof part.steelStrip === 'string' ? part.steelStrip : undefined) ??
    (typeof snapParams?.steelStrip === 'string' ? snapParams.steelStrip : undefined);
  if (steelVal && !FLAT_PATTERN_VALUES.has(steelVal.trim().toLowerCase())) {
    pushReason(CNC_REASON.GROOVE_LED);
  }

  const controlSpecs =
    part.doorControlSpecs && typeof part.doorControlSpecs === 'object'
      ? (part.doorControlSpecs as Record<string, unknown>)
      : null;
  const pickSpec = (k: string): unknown => controlSpecs?.[k] ?? snapParams?.[k];
  if (isNonFlatPattern(pickSpec('glassPattern'))) {
    pushReason(CNC_REASON.GLASS_REBATE);
  }
  for (const specKey of ['slatPattern', 'columnFlower', 'crownPlinth', 'stripedPattern']) {
    const matchedSpec = isNonFlatPattern(pickSpec(specKey));
    if (matchedSpec) {
      pushReason(`${CNC_REASON.DOOR_PATTERN} (${matchedSpec})`);
      break;
    }
  }

  // (b) Non-rectangular / curved / inner-feature geometry
  if (part.isCurved === true || snap?.isCurved === true || snap?.geometry?.isCurved === true) {
    pushReason(CNC_REASON.CURVED_CONTOUR);
  }
  const primitives = snap?.geometry?.primitives ?? part.geometry?.primitives;
  const geomCheck = analyzeGeometryPrimitives(primitives, explicitCncBoring);
  if (geomCheck.curved) {
    pushReason(CNC_REASON.CURVED_CONTOUR);
  }
  if (geomCheck.cutoutOrPocket) {
    pushReason(CNC_REASON.CUTOUT_POCKET);
  }
  if (geomCheck.groove) {
    pushReason(CNC_REASON.GROOVE_LED);
  }
  if (geomCheck.miter) {
    pushReason(CNC_REASON.MITER_45);
  }
  if (geomCheck.cncHole) {
    pushReason(CNC_REASON.CNC_BORING);
  }
  if (
    !geomCheck.curved &&
    !geomCheck.cutoutOrPocket &&
    !geomCheck.groove &&
    !geomCheck.miter &&
    !geomCheck.cncHole &&
    geomCheck.multiFeature
  ) {
    pushReason(CNC_REASON.CUTOUT_POCKET);
  }

  // (c) Non-flat door/panel machining pattern
  const patternCandidates = [
    part.doorModelCode,
    part.doorPattern,
    part.styleId,
    part.patternId,
    snap?.doorPattern,
    snap?.styleId,
    snap?.patternId,
    snap?.doorStyle,
    snap?.machiningPattern,
    snapParams?.doorModelCode,
  ];
  for (const candidate of patternCandidates) {
    const matchedPattern = isNonFlatPattern(candidate);
    if (matchedPattern) {
      pushReason(`${CNC_REASON.DOOR_PATTERN} (${matchedPattern})`);
      break;
    }
  }

  // (d) Explicit boolean flags (only when explicitly set true, never inferred from name)
  if (
    part.isCnc === true ||
    part.requiresCnc === true ||
    snap?.isCnc === true ||
    snap?.requiresCnc === true ||
    part.hardware?.isCnc === true
  ) {
    if (reasons.length === 0) {
      pushReason(CNC_REASON.EXPLICIT_CNC);
    }
  } else if (Array.isArray(part.pieceStatuses)) {
    // Persisted engineering CNC determination stored on pieceStatuses when CuttingListItem was saved
    const persistedCncPiece = (part.pieceStatuses as any[]).find((p) => p?.requiresCnc === true);
    if (persistedCncPiece) {
      if (Array.isArray(persistedCncPiece.cncReasons) && persistedCncPiece.cncReasons.length > 0) {
        for (const r of persistedCncPiece.cncReasons) {
          if (typeof r === 'string' && r.trim()) pushReason(r.trim());
        }
      } else if (reasons.length === 0) {
        pushReason(CNC_REASON.EXPLICIT_CNC);
      }
    }
  }

  return {
    requiresCnc: reasons.length > 0,
    reasons,
  };
}

function extractRouteStepsFromRouteObject(routeObj: any): string[] {
  if (!routeObj || typeof routeObj !== 'object' || Array.isArray(routeObj)) return [];
  const rawSteps = Array.isArray(routeObj.steps) && routeObj.steps.length > 0
    ? routeObj.steps
    : Array.isArray(routeObj.stations) && routeObj.stations.length > 0
      ? routeObj.stations
      : null;
  if (!rawSteps) return [];
  const mapped: string[] = [];
  for (const step of rawSteps) {
    if (typeof step === 'string') {
      const code = normalizePieceStationCode(step);
      if (code) mapped.push(code);
    } else if (step && typeof step === 'object') {
      if ((step as any).required === false || (step as any).active === false) continue;
      const code = normalizePieceStationCode(
        (step as any).stationCode ??
          (step as any).station ??
          (step as any).code ??
          (step as any).stage,
      );
      if (code) mapped.push(code);
    }
  }
  return mapped;
}

function extractRouteStepsFromSnapshot(snapshot: any): string[] {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return [];
  const fromRoute = extractRouteStepsFromRouteObject(snapshot?.route);
  if (fromRoute.length > 0) return fromRoute;
  if (Array.isArray(snapshot.customWorkflowSteps) && snapshot.customWorkflowSteps.length > 0) {
    return snapshot.customWorkflowSteps
      .map((s: unknown) => {
        if (typeof s === 'string') return normalizePieceStationCode(s);
        if (s && typeof s === 'object' && (s as any).active !== false && (s as any).required !== false) {
          return normalizePieceStationCode((s as any).stationCode ?? (s as any).station ?? (s as any).code);
        }
        return '';
      })
      .filter(Boolean);
  }
  return [];
}

function resolveRouteProfileName(raw: unknown): RouteProfile | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toUpperCase() as RouteProfile;
  return key in ROUTE_PROFILES ? key : null;
}

function insertCncIntoExplicitRoute(route: string[]): string[] {
  if (route.includes('CNC')) return route;
  const next = [...route];
  const edgeIdx = next.indexOf('EDGE');
  if (edgeIdx >= 0) {
    next.splice(edgeIdx + 1, 0, 'CNC');
    return next;
  }
  const sawIdx = next.indexOf('SAW');
  if (sawIdx >= 0) {
    next.splice(sawIdx + 1, 0, 'CNC');
    return next;
  }
  const anchorOrder = ['ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK', 'LOAD', 'INST'];
  let insertIdx = -1;
  for (const anchor of anchorOrder) {
    const idx = next.indexOf(anchor);
    if (idx >= 0 && (insertIdx === -1 || idx < insertIdx)) {
      insertIdx = idx;
    }
  }
  if (insertIdx >= 0) {
    next.splice(insertIdx, 0, 'CNC');
    return next;
  }
  next.unshift('CNC');
  return next;
}

function assertTrimPrecedesQcPack(route: string[]): void {
  if (route.includes('TRIM') && route.includes('QC_PACK')) {
    if (route.lastIndexOf('TRIM') > route.indexOf('QC_PACK')) {
      throw new Error('TRIM must precede QC_PACK');
    }
  }
}

function extractPersistedPieceSteps(part: any): string[] {
  if (!Array.isArray(part?.pieceStatuses)) return [];
  for (const p of part.pieceStatuses) {
    if (Array.isArray(p?.customWorkflowSteps) && p.customWorkflowSteps.length > 0) {
      const normalized = p.customWorkflowSteps
        .map((s: unknown) => (typeof s === 'string' ? normalizePieceStationCode(s) : ''))
        .filter(Boolean);
      if (normalized.length > 0) return normalized;
    }
  }
  return [];
}

function extractPersistedPieceMeta(part: any): {
  preserveExplicitOrder?: boolean;
  routeProfile?: RouteProfile | null;
} {
  if (!Array.isArray(part?.pieceStatuses)) return {};
  for (const p of part.pieceStatuses) {
    if (p && typeof p === 'object') {
      const hasSteps = Array.isArray(p.customWorkflowSteps) && p.customWorkflowSteps.length > 0;
      const hasMeta = p.preserveExplicitOrder !== undefined || p.routeProfile !== undefined;
      if (hasSteps || hasMeta) {
        return {
          ...(typeof p.preserveExplicitOrder === 'boolean'
            ? { preserveExplicitOrder: p.preserveExplicitOrder }
            : {}),
          ...(p.routeProfile ? { routeProfile: resolveRouteProfileName(p.routeProfile) } : {}),
        };
      }
    }
  }
  return {};
}

export function orderWorkshopStations(stations: string[]): string[] {
  const unique = Array.from(new Set(stations.map(normalizePieceStationCode).filter(Boolean)));
  const known: string[] = [];
  const custom: string[] = [];

  for (const code of unique) {
    if (WORKSHOP_STATION_ORDER.includes(code)) {
      known.push(code);
    } else {
      custom.push(code);
    }
  }

  known.sort(
    (a, b) => WORKSHOP_STATION_ORDER.indexOf(a) - WORKSHOP_STATION_ORDER.indexOf(b),
  );

  return [...known, ...custom];
}

/**
 * محاسبه مسیر تولید دقیق و قطعی برای یک قطعه مشخص.
 * - همیشه ایستگاه EDGE را برای قطعات بدون نوار PVC حذف می‌کند.
 * - همیشه ایستگاه CNC را برای قطعات فاقد عملیات CNC حذف می‌کند.
 * - اگر قطعه نیازمند CNC باشد و کارگاه/سفارش از CNC پشتیبانی کند، ایستگاه CNC را پس از EDGE/SAW و پیش از ASSM تضمین می‌کند.
 */
export function resolvePieceRoute(
  orderCustomRoute: string[] | null | undefined,
  part: any,
  options?: ResolvePieceRouteOptions,
): PieceRouteResolution {
  const hasEdgeBanding = hasAnyEdgeBanding(part);
  const cnc = analyzePieceCncRequirement(part);
  const skippedStations: SkippedStationInfo[] = [];

  const partCustomSteps =
    Array.isArray(part?.customWorkflowSteps) && part.customWorkflowSteps.length > 0
      ? part.customWorkflowSteps
          .map((s: unknown) => {
            if (typeof s === 'string') return normalizePieceStationCode(s);
            if (s && typeof s === 'object' && (s as any).active !== false && (s as any).required !== false) {
              return normalizePieceStationCode((s as any).stationCode ?? (s as any).station ?? (s as any).code);
            }
            return '';
          })
          .filter(Boolean)
      : [];

  const snapshotSteps = extractRouteStepsFromSnapshot(part?.designSnapshot);
  const directRouteSteps = extractRouteStepsFromRouteObject(part?.route);
  const persistedPieceSteps = extractPersistedPieceSteps(part);
  const persistedPieceMeta = extractPersistedPieceMeta(part);
  const resolvedProfile =
    resolveRouteProfileName(options?.routeProfile) ??
    resolveRouteProfileName(part?.routeProfile) ??
    resolveRouteProfileName(part?.route?.profile) ??
    resolveRouteProfileName(part?.designSnapshot?.route?.profile) ??
    persistedPieceMeta.routeProfile ??
    null;
  const profilePreset = resolvedProfile ? ROUTE_PROFILES[resolvedProfile] : null;
  const preserveExplicitOrder =
    options?.preserveExplicitOrder === true ||
    part?.preserveExplicitOrder === true ||
    part?.route?.preserveExplicitOrder === true ||
    part?.designSnapshot?.route?.preserveExplicitOrder === true ||
    persistedPieceMeta.preserveExplicitOrder === true ||
    (options?.preserveExplicitOrder !== false &&
      part?.preserveExplicitOrder !== false &&
      part?.route?.preserveExplicitOrder !== false &&
      part?.designSnapshot?.route?.preserveExplicitOrder !== false &&
      persistedPieceMeta.preserveExplicitOrder !== false &&
      Boolean(profilePreset?.preserveExplicitOrder));

  const normalizedOrderRoute =
    Array.isArray(orderCustomRoute) && orderCustomRoute.length > 0
      ? orderCustomRoute.map(normalizePieceStationCode).filter(Boolean)
      : [];

  let candidateRoute: string[] =
    partCustomSteps.length > 0
      ? [...partCustomSteps]
      : persistedPieceSteps.length > 0
        ? [...persistedPieceSteps]
        : snapshotSteps.length > 0
          ? [...snapshotSteps]
          : directRouteSteps.length > 0
            ? [...directRouteSteps]
            : profilePreset
              ? [...profilePreset.stations]
              : normalizedOrderRoute.length > 0
                ? [...normalizedOrderRoute]
                : [...DEFAULT_PIECE_ORDER_ROUTE];

  if (
    partCustomSteps.length === 0 &&
    persistedPieceSteps.length === 0 &&
    snapshotSteps.length > 0 &&
    normalizedOrderRoute.length > 0
  ) {
    if (!normalizedOrderRoute.includes('ASSM')) {
      candidateRoute = candidateRoute.filter((code) => code !== 'ASSM');
    }
    if (
      normalizedOrderRoute.includes('LOAD') &&
      candidateRoute.includes('QC_PACK') &&
      !candidateRoute.includes('LOAD')
    ) {
      if (preserveExplicitOrder) {
        const qcIdx = candidateRoute.indexOf('QC_PACK');
        candidateRoute.splice(qcIdx + 1, 0, 'LOAD');
      } else {
        candidateRoute.push('LOAD');
      }
    }
  }

  candidateRoute = Array.from(new Set(candidateRoute.map(normalizePieceStationCode).filter(Boolean)));

  // ALWAYS remove EDGE if piece has no edge banding
  if (!hasEdgeBanding) {
    if (candidateRoute.includes('EDGE') || normalizedOrderRoute.includes('EDGE')) {
      skippedStations.push({ code: 'EDGE', reason: 'بدون نوار PVC' });
    }
    candidateRoute = candidateRoute.filter((code) => code !== 'EDGE');
  }

  // ALWAYS remove CNC if piece does not require CNC
  if (!cnc.requiresCnc) {
    if (candidateRoute.includes('CNC') || normalizedOrderRoute.includes('CNC')) {
      skippedStations.push({ code: 'CNC', reason: 'بدون عملیات CNC' });
    }
    candidateRoute = candidateRoute.filter((code) => code !== 'CNC');
  }

  // Ensure CNC is included when piece requires CNC (and workshop supports CNC)
  if (cnc.requiresCnc && !candidateRoute.includes('CNC')) {
    const supported = options?.supportedStations?.map(normalizePieceStationCode);
    const workshopSupportsCnc = !supported || supported.length === 0 || supported.includes('CNC');
    if (workshopSupportsCnc) {
      candidateRoute = preserveExplicitOrder
        ? insertCncIntoExplicitRoute(candidateRoute)
        : [...candidateRoute, 'CNC'];
    }
  }

  // ALWAYS remove PAINT if piece goes through veneer/membrane coating (VENEER_PRESS or VACUUM)
  const hasVeneerCoating =
    candidateRoute.includes('VENEER_PRESS') || candidateRoute.includes('VACUUM');
  if (hasVeneerCoating) {
    if (candidateRoute.includes('PAINT') || normalizedOrderRoute.includes('PAINT')) {
      skippedStations.push({
        code: 'PAINT',
        reason: 'قطعه دارای روکش است و نیاز به رنگ ندارد',
      });
    }
    candidateRoute = candidateRoute.filter((code) => code !== 'PAINT');
  }

  const route = preserveExplicitOrder ? candidateRoute : orderWorkshopStations(candidateRoute);
  assertTrimPrecedesQcPack(route);

  return {
    route,
    cnc,
    hasEdgeBanding,
    skippedStations,
    preserveExplicitOrder,
    profile: resolvedProfile,
  };
}

const PIECE_TERMINAL_STATUSES = new Set(['COMPLETED', 'DONE', 'INSTALLED', 'FINISHED']);
const PIECE_TERMINAL_STATIONS = new Set(['COMPLETED', 'DONE', 'FINISHED']);
const PIECE_DEFECTIVE_STATUSES = new Set(['DEFECT_REPORTED', 'REWORK', 'MANAGER_REVIEW', 'SCRAPPED']);
const PIECE_STATUS_IMPLIED_STATION: Record<string, string> = {
  CUT: 'SAW',
  EDGED: 'EDGE',
  CNC_DONE: 'CNC',
  ASSEMBLED: 'ASSM',
  PACKED: 'QC_PACK',
};

export function getPieceInitialStation(
  orderCustomRoute: string[] | null | undefined,
  part: any,
  options?: ResolvePieceRouteOptions,
): string | null {
  const { route } = resolvePieceRoute(orderCustomRoute, part, options);
  if (route.length > 0) return route[0];
  if (Array.isArray(orderCustomRoute) && orderCustomRoute.length > 0) {
    const first = normalizePieceStationCode(orderCustomRoute[0]);
    return first || null;
  }
  return null;
}

/**
 * پاک‌سازی ایستگاه مقصد برگشت و تمام ایستگاه‌های پس از آن از آرایه `completedStations`
 * در حین حفظ ایستگاه‌های پیشین (مثلاً در برگشت MITER → CNC: ایستگاه SAW در completedStations می‌ماند
 * اما CNC و MITER حذف می‌شوند).
 */
export function stripCompletedStationsFromTarget(
  completedStations: ReadonlyArray<unknown> | null | undefined,
  effectiveRoute: ReadonlyArray<string>,
  targetStationCode: string,
): string[] {
  const target = normalizePieceStationCode(targetStationCode);
  const normalizedCompleted = Array.from(
    new Set(
      (Array.isArray(completedStations) ? completedStations : [])
        .map((c) => normalizePieceStationCode(String(c ?? '')))
        .filter(Boolean),
    ),
  );
  if (!target) return normalizedCompleted;

  const normalizedRoute = effectiveRoute
    .map((c) => normalizePieceStationCode(c))
    .filter(Boolean);
  const targetIdx = normalizedRoute.indexOf(target);

  if (targetIdx >= 0) {
    const fromAndAfter = new Set(normalizedRoute.slice(targetIdx));
    return normalizedCompleted.filter((st) => !fromAndAfter.has(st));
  }

  const targetOrder = WORKSHOP_STATION_ORDER.indexOf(target);
  if (targetOrder >= 0) {
    return normalizedCompleted.filter((st) => {
      if (st === target) return false;
      const stOrder = WORKSHOP_STATION_ORDER.indexOf(st);
      return stOrder >= 0 ? stOrder < targetOrder : true;
    });
  }

  return normalizedCompleted.filter((st) => st !== target);
}

export function hasPiecePassedStation(
  orderCustomRoute: string[] | null | undefined,
  part: any,
  piece: any,
  stationCode: string,
  options?: ResolvePieceRouteOptions,
): boolean {
  const target = normalizePieceStationCode(stationCode);
  if (!target) return false;

  const pieceSteps = Array.isArray(piece?.customWorkflowSteps) && piece.customWorkflowSteps.length > 0
    ? piece.customWorkflowSteps
    : undefined;
  const routeTargetPart =
    pieceSteps && part && typeof part === 'object'
      ? { ...part, customWorkflowSteps: pieceSteps }
      : pieceSteps
        ? { customWorkflowSteps: pieceSteps }
        : part;
  const { route: effectiveRoute } = resolvePieceRoute(orderCustomRoute, routeTargetPart, options);

  const rawStatus = String(piece?.status ?? part?.status ?? '').trim().toUpperCase();
  const rawStation = String(piece?.currentStationCode ?? part?.currentStationCode ?? '').trim().toUpperCase();
  const isDefective = PIECE_DEFECTIVE_STATUSES.has(rawStatus);

  const completedRaw = Array.isArray(piece?.completedStations)
    ? piece.completedStations
    : Array.isArray(part?.completedStations)
      ? part.completedStations
      : [];
  const completedSet = new Set<string>(
    completedRaw.map((c: unknown) => normalizePieceStationCode(String(c ?? ''))).filter(Boolean),
  );
  const impliedDone = PIECE_STATUS_IMPLIED_STATION[rawStatus];
  if (impliedDone) {
    completedSet.add(impliedDone);
  }

  const lastRouteStation = effectiveRoute[effectiveRoute.length - 1];
  const isPackedTerminal =
    rawStatus === 'PACKED' &&
    (lastRouteStation === 'QC_PACK' ||
      (!effectiveRoute.includes('LOAD') && !effectiveRoute.includes('INST')));
  const allRouteCompleted =
    !isDefective && effectiveRoute.length > 0 && effectiveRoute.every((st) => completedSet.has(st));
  const isPieceDone =
    !isDefective &&
    (PIECE_TERMINAL_STATUSES.has(rawStatus) ||
      PIECE_TERMINAL_STATIONS.has(rawStation) ||
      isPackedTerminal ||
      allRouteCompleted);

  if (isPieceDone) return true;

  const activeStation = normalizePieceStationCode(
    piece?.currentStationCode ?? part?.currentStationCode ?? '',
  );
  const activeIdx = activeStation ? effectiveRoute.indexOf(activeStation) : -1;
  const targetIdx = effectiveRoute.indexOf(target);

  const isTargetStrictlyBeforeActive = (() => {
    if (!activeStation) return true;
    if (activeStation === target) return false;
    if (activeIdx >= 0 && targetIdx >= 0) return targetIdx < activeIdx;
    const activeOrder = WORKSHOP_STATION_ORDER.indexOf(activeStation);
    const targetOrder = WORKSHOP_STATION_ORDER.indexOf(target);
    if (activeOrder >= 0 && targetOrder >= 0) return targetOrder < activeOrder;
    return true;
  })();

  if (isDefective) {
    // در حالت معیوب/دوباره‌کاری، ایستگاه‌های پیش از ایستگاه فعلی که واقعاً تکمیل شده‌اند
    // همچنان «انجام‌شده» می‌مانند (مثلاً برگشت MITER → CNC: SAW سبز، CNC قرمز، MITER در انتظار)
    return completedSet.has(target) && isTargetStrictlyBeforeActive;
  }

  if (impliedDone && impliedDone === target) return true;

  if (completedSet.has(target)) {
    if (activeStation && (rawStatus === 'ACCEPTED' || rawStatus === 'PENDING')) {
      return isTargetStrictlyBeforeActive;
    }
    return true;
  }

  if (!activeStation) return false;

  if (activeIdx >= 0 && targetIdx >= 0) {
    return activeIdx > targetIdx;
  }

  const activeOrder = WORKSHOP_STATION_ORDER.indexOf(activeStation);
  const targetOrder = WORKSHOP_STATION_ORDER.indexOf(target);
  return activeOrder > targetOrder && targetOrder >= 0;
}

/**
 * تعیین ایستگاه بعدی دقیق یک قطعه پس از currentStationCode بر اساس مسیر اختصاصی همان قطعه.
 * اگر currentStationCode در مسیر فعلی قطعه نباشد (مثلاً قطعات قدیمی)، اولین ایستگاه معتبر بعدی
 * در ترتیب استاندارد کارگاه انتخاب می‌شود.
 */
export function getNextPieceStation(
  orderCustomRoute: string[] | null | undefined,
  part: any,
  currentStationCode: string,
  options?: ResolvePieceRouteOptions,
): string | undefined {
  const { route, preserveExplicitOrder } = resolvePieceRoute(orderCustomRoute, part, options);
  if (route.length === 0) return undefined;

  const cur = normalizePieceStationCode(currentStationCode);
  if (!cur) return route[0];

  const idx = route.indexOf(cur);
  if (idx >= 0) {
    return route[idx + 1];
  }

  if (preserveExplicitOrder) {
    return undefined;
  }

  const curOrderIdx = WORKSHOP_STATION_ORDER.indexOf(cur);
  if (curOrderIdx >= 0) {
    for (const station of route) {
      const stOrderIdx = WORKSHOP_STATION_ORDER.indexOf(station);
      if (stOrderIdx > curOrderIdx) {
        return station;
      }
    }
  }

  return undefined;
}

/**
 * تعیین ایستگاه قبلی یک قطعه نسبت به currentStationCode (برای برگشت کیفی / دوباره‌کاری).
 */
export function getPreviousPieceStation(
  orderCustomRoute: string[] | null | undefined,
  part: any,
  currentStationCode: string,
  options?: ResolvePieceRouteOptions,
): string | undefined {
  const { route, preserveExplicitOrder } = resolvePieceRoute(orderCustomRoute, part, options);
  if (route.length === 0) return undefined;

  const cur = normalizePieceStationCode(currentStationCode);
  if (!cur) return route[0];

  const idx = route.indexOf(cur);
  if (idx > 0) {
    return route[idx - 1];
  }
  if (idx === 0) {
    return route[0];
  }

  if (!preserveExplicitOrder) {
    const curOrderIdx = WORKSHOP_STATION_ORDER.indexOf(cur);
    if (curOrderIdx >= 0) {
      for (let i = route.length - 1; i >= 0; i--) {
        const stOrderIdx = WORKSHOP_STATION_ORDER.indexOf(route[i]);
        if (stOrderIdx >= 0 && stOrderIdx < curOrderIdx) {
          return route[i];
        }
      }
    }
  }

  return route[0];
}
