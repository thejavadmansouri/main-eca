/**
 * موتور قطعی و مهندسیِ مسیریابی تک‌قطعه در کارگاه کاردو (Deterministic Per-Piece Routing)
 *
 * قواعد ثابت (هم‌راستا با بک‌اند):
 * 1. نیاز به نوارکاری (EDGE) صرفاً از داده‌های واقعی نوار لبه تشخیص داده می‌شود؛
 *    قطعات بدون نوار (مانند فیبر پشت ۳ میل) هرگز به ایستگاه نوار لبه ارسال نمی‌شوند.
 * 2. نیاز به ماشین‌کاری CNC صرفاً از داده‌های مهندسی واقعی تشخیص داده می‌شود
 *    (عملیات ساختاریافته CNC، هندسه غیرمستطیلی/قوس‌دار/داخلی، الگوی ابزارزنی غیرساده یا پرچم صریح)
 *    و هرگز بر اساس نام قطعه (مثل `partName.includes("درب")`) حدس زده نمی‌شود.
 */

import { ROUTE_PROFILES, type RouteProfile } from "@warehouse-os/wood-engine";

export { ROUTE_PROFILES, type RouteProfile };

export interface PieceCncAnalysis {
  requiresCnc: boolean;
  reasons: string[];
}

export interface ResolvePieceRouteOptions {
  preserveExplicitOrder?: boolean;
  routeProfile?: RouteProfile | string | null;
}

export interface PieceRoutingPartLike {
  partName?: string | null;
  name?: string | null;
  status?: string | null;
  currentStationCode?: string | null;
  completedStations?: ReadonlyArray<string> | null;
  preserveExplicitOrder?: boolean | null;
  routeProfile?: RouteProfile | string | null;
  route?: {
    profile?: RouteProfile | string | null;
    preserveExplicitOrder?: boolean | null;
    steps?: Array<
      | string
      | {
          stationCode?: string | null;
          station?: string | null;
          code?: string | null;
          required?: boolean | null;
          active?: boolean | null;
        }
    > | null;
    stations?: ReadonlyArray<string> | null;
  } | null;
  // فیلدهای نوار لبه
  edgeTop?: unknown;
  edgeBottom?: unknown;
  edgeLeft?: unknown;
  edgeRight?: unknown;
  edgeL1?: unknown;
  edgeL2?: unknown;
  edgeW1?: unknown;
  edgeW2?: unknown;
  pvcTop?: unknown;
  pvcBottom?: unknown;
  pvcLeft?: unknown;
  pvcRight?: unknown;
  edges?: unknown;
  pvc?: unknown;
  pvcCode?: unknown;
  pvc1mm?: unknown;
  pvc2mm?: unknown;
  pvcThickness?: unknown;
  edgeBanding?: unknown;
  polygonEdgeSpecs?: ReadonlyArray<{
    edgeBandMm?: number | null;
    edgeBandThicknessMm?: number | null;
  }> | null;
  totalEdgeBandLengthMm?: number | null;
  // عملیات ساختاریافته و ویژگی‌های مهندسی CNC
  cncOps?: unknown[] | null;
  designOps?: unknown[] | null;
  holes?: unknown[] | null;
  grooves?: unknown[] | null;
  pockets?: unknown[] | null;
  cutouts?: unknown[] | null;
  hasBackGroove?: boolean | null;
  hasGlassRebate?: boolean | null;
  hasMiter45?: boolean | null;
  hasLedGroove?: boolean | null;
  hasHingeHoles?: boolean | null;
  isCurved?: boolean | null;
  liner?: string | null;
  steelStrip?: string | null;
  miter?: string | null;
  doorModelCode?: string | null;
  doorControlSpecs?: {
    finishType?: string | null;
    glassPattern?: string | null;
    slatPattern?: string | null;
    columnFlower?: string | null;
    crownPlinth?: string | null;
    stripedPattern?: string | null;
    packaging?: string | null;
    handleType?: string | null;
    backGroove?: string | null;
    shelfPins?: string | null;
    cornerRadiusMm?: string | null;
    doubleSidedFinish?: string | null;
  } | null;
  doorPattern?: string | null;
  styleId?: string | null;
  patternId?: string | null;
  style?: string | null;
  isCnc?: boolean | null;
  requiresCnc?: boolean | null;
  // مسیر و شناسنامه طراحی
  customWorkflowSteps?: Array<
    | string
    | {
        stationCode?: string | null;
        active?: boolean | null;
      }
  > | null;
  pieceStatuses?: Array<{
    index?: number | null;
    currentStationCode?: string | null;
    status?: string | null;
    preserveExplicitOrder?: boolean | null;
    routeProfile?: RouteProfile | string | null;
    customWorkflowSteps?: Array<
      | string
      | {
          stationCode?: string | null;
          active?: boolean | null;
        }
    > | null;
  }> | null;
  designRouteSteps?: Array<{
    stationCode?: string | null;
    required?: boolean | null;
  }> | null;
  canonicalStationCodes?: ReadonlyArray<string | null | undefined> | null;
  geometry?: {
    primitives?: Array<Record<string, unknown>> | null;
  } | Array<Record<string, unknown>> | null;
  designSnapshot?: {
    style?: string | null;
    params?: Record<string, unknown> | null;
    cncOps?: unknown[] | null;
    polygonEdgeSpecs?: ReadonlyArray<{
      edgeBandMm?: number | null;
      edgeBandThicknessMm?: number | null;
    }> | null;
    totalEdgeBandLengthMm?: number | null;
    customWorkflowSteps?: Array<
      | string
      | {
          stationCode?: string | null;
          station?: string | null;
          code?: string | null;
          active?: boolean | null;
          required?: boolean | null;
        }
    > | null;
    geometry?: {
      primitives?: Array<Record<string, unknown>> | null;
    } | null;
    material?: {
      edges?: {
        L1?: unknown;
        L2?: unknown;
        W1?: unknown;
        W2?: unknown;
      } | null;
    } | null;
    route?: {
      profile?: RouteProfile | string | null;
      preserveExplicitOrder?: boolean | null;
      stations?: ReadonlyArray<string> | null;
      steps?: Array<
        | string
        | {
            stationCode?: string | null;
            station?: string | null;
            code?: string | null;
            required?: boolean | null;
            active?: boolean | null;
          }
      > | null;
    } | null;
  } | null;
}

const ROUTING_STATION_ALIASES: Record<string, string> = {
  CUTTING: "SAW",
  PRESS: "VENEER_PRESS",
  VENEER: "VENEER_PRESS",
  VENEER_PRESS: "VENEER_PRESS",
  PRESS_VENEER: "VENEER_PRESS",
  "پرس روکش": "VENEER_PRESS",
  "روکش طبیعی": "VENEER_PRESS",
  EDGE_BANDING: "EDGE",
  PVC: "EDGE",
  CNC_DRILLING: "CNC",
  SAND: "SANDING",
  GLUE: "GLUE",
  VACUUM_GLUE: "GLUE",
  "چسب وکیوم": "GLUE",
  TRIMMING: "TRIM",
  FINAL_TRIM: "TRIM",
  "تریم": "TRIM",
  "برش نهایی": "TRIM",
  "برش نهایی / تریم": "TRIM",
  FINISHING: "PAINT",
  GLASS_ALUMINUM: "GLASS",
  ALUMINUM: "GLASS",
  "شیشه و آلومینیوم": "GLASS",
  ASSEMBLY: "ASSM",
  QC_PACKING: "QC_PACK",
  PACKING: "QC_PACK",
  PACK: "QC_PACK",
  INSTALLED: "INST",
  INSTALLATION: "INST",
};

export const CANONICAL_STATION_ORDER = [
  "SAW",
  "VENEER_PRESS",
  "EDGE",
  "CNC",
  "DRILL",
  "MITER",
  "SANDING",
  "GLUE",
  "VACUUM",
  "TRIM",
  "PAINT",
  "GLASS",
  "ASSM",
  "QC_PACK",
  "LOAD",
  "INST",
] as const;

export function getCanonicalStationOrderIndex(code?: string | null): number {
  const norm = normalizeRoutingStationCode(code);
  const idx = CANONICAL_STATION_ORDER.indexOf(norm as (typeof CANONICAL_STATION_ORDER)[number]);
  return idx === -1 ? CANONICAL_STATION_ORDER.length : idx;
}

export function sortStationCodesCanonically(codes: ReadonlyArray<string>): string[] {
  return [...codes].sort((a, b) => {
    const idxA = getCanonicalStationOrderIndex(a);
    const idxB = getCanonicalStationOrderIndex(b);
    if (idxA !== idxB) return idxA - idxB;
    return normalizeRoutingStationCode(a).localeCompare(normalizeRoutingStationCode(b));
  });
}

const EMPTY_EDGE_TOKENS = new Set([
  "",
  "-",
  "*",
  "0",
  "۰",
  "0mm",
  "0 mm",
  "none",
  "null",
  "undefined",
  "false",
  "ندارد",
  "بدون نوار",
  "بدون",
  "no",
  "n/a",
]);

const FLAT_PATTERN_TOKENS = new Set([
  "",
  "-",
  "0",
  "flat",
  "slab",
  "plain",
  "none",
  "ساده",
  "تخت",
  "بدون طرح",
  "base_unit",
  "wall_unit",
  "tall_unit",
  "carcass",
  "simple",
  "standard",
  "default",
  "flat_slab",
  "slab_door",
  "kd-door-flat",
]);

export const STATION_SHORT_LABELS_FA: Record<string, string> = {
  SAW: "برش",
  VENEER_PRESS: "پرس روکش",
  EDGE: "نوارکاری",
  CNC: "CNC",
  DRILL: "سوراخکاری",
  MITER: "فارسی‌بر",
  GROOVE: "شیار",
  SANDING: "سنباده",
  GLUE: "چسب وکیوم",
  VACUUM: "وکیوم",
  TRIM: "برش نهایی / تریم",
  PAINT: "رنگ",
  GLASS: "شیشه و آلومینیوم",
  ASSM: "مونتاژ",
  QC_PACK: "کنترل کیفیت و بسته‌بندی",
  LOAD: "بارگیری",
  INST: "نصب",
};

export function normalizeRoutingStationCode(code?: string | null): string {
  const clean = String(code ?? "").trim().toUpperCase();
  if (!clean) return "";
  return ROUTING_STATION_ALIASES[clean] ?? clean;
}

export function getStationShortLabelFa(code?: string | null): string {
  const norm = normalizeRoutingStationCode(code);
  return STATION_SHORT_LABELS_FA[norm] || norm || String(code ?? "");
}

function isNonEmptyEdgeValue(value: unknown): boolean {
  if (value === null || value === undefined || value === false) return false;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) && value > 0;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (EMPTY_EDGE_TOKENS.has(normalized)) return false;
    // رشته‌های عددی صفر مثل "0.0"
    if (/^0+(?:\.0+)?\s*(?:mm|میل)?$/i.test(normalized)) return false;
    return true;
  }
  if (Array.isArray(value)) {
    return value.some((item) => isNonEmptyEdgeValue(item));
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if ("enabled" in obj) return isNonEmptyEdgeValue(obj.enabled);
    if ("hasEdge" in obj) return isNonEmptyEdgeValue(obj.hasEdge);
    if ("thickness" in obj && Object.keys(obj).length === 1) {
      return isNonEmptyEdgeValue(obj.thickness);
    }
    return Object.values(obj).some((entry) => isNonEmptyEdgeValue(entry));
  }
  return false;
}

function hasActivePolygonEdgeBanding(
  source:
    | {
        polygonEdgeSpecs?: ReadonlyArray<{
          edgeBandMm?: number | null;
          edgeBandThicknessMm?: number | null;
        }> | null;
        totalEdgeBandLengthMm?: number | null;
      }
    | null
    | undefined,
): boolean {
  if (!source || typeof source !== "object") return false;
  if (
    typeof source.totalEdgeBandLengthMm === "number" &&
    Number.isFinite(source.totalEdgeBandLengthMm) &&
    source.totalEdgeBandLengthMm > 0
  ) {
    return true;
  }
  if (Array.isArray(source.polygonEdgeSpecs)) {
    return source.polygonEdgeSpecs.some((entry) => {
      if (!entry || typeof entry !== "object") return false;
      const thickness = Number(entry.edgeBandMm ?? entry.edgeBandThicknessMm);
      return Number.isFinite(thickness) && thickness > 0;
    });
  }
  return false;
}

/**
 * بررسی وجود هرگونه نوار لبه PVC روی قطعه.
 * اگر تمامی فیلدهای نوار لبه خالی، null، "none"، "ندارد" یا "0" باشند مقدار false برمی‌گرداند.
 */
export function hasAnyEdgeBanding(part: PieceRoutingPartLike | null | undefined): boolean {
  if (!part) return false;

  if (hasActivePolygonEdgeBanding(part) || hasActivePolygonEdgeBanding(part.designSnapshot)) {
    return true;
  }

  const directEdgeFields: unknown[] = [
    part.edgeTop,
    part.edgeBottom,
    part.edgeLeft,
    part.edgeRight,
    part.edgeL1,
    part.edgeL2,
    part.edgeW1,
    part.edgeW2,
    part.pvcTop,
    part.pvcBottom,
    part.pvcLeft,
    part.pvcRight,
    part.edges,
    part.pvc,
    part.pvcCode,
    part.pvc1mm,
    part.pvc2mm,
    part.pvcThickness,
    part.edgeBanding,
  ];

  if (directEdgeFields.some((field) => isNonEmptyEdgeValue(field))) {
    return true;
  }

  const snapEdges = part.designSnapshot?.material?.edges;
  if (snapEdges) {
    return isNonEmptyEdgeValue([snapEdges.L1, snapEdges.L2, snapEdges.W1, snapEdges.W2]);
  }

  return false;
}

function normalizePoint(pt: unknown): [number, number] | null {
  if (Array.isArray(pt) && pt.length >= 2) {
    const x = Number(pt[0]);
    const y = Number(pt[1]);
    if (Number.isFinite(x) && Number.isFinite(y)) return [x, y];
  } else if (pt && typeof pt === "object") {
    const obj = pt as { x?: unknown; y?: unknown };
    const x = Number(obj.x);
    const y = Number(obj.y);
    if (Number.isFinite(x) && Number.isFinite(y)) return [x, y];
  }
  return null;
}

/**
 * تشخیص غیرمستطیلی بودن یک پلی‌لاین بسته (گوشه‌های بیشتر از ۴، زاویه غیرقائمه، قوس یا بریدگی).
 */
export function isPolylineNonRectangular(
  rawPoints: ReadonlyArray<unknown>,
  toleranceMm = 0.2,
): boolean {
  const pts: Array<[number, number]> = [];
  for (const raw of rawPoints) {
    const p = normalizePoint(raw);
    if (!p) continue;
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) <= toleranceMm) {
      continue;
    }
    pts.push(p);
  }
  if (pts.length >= 2) {
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= toleranceMm) {
      pts.pop();
    }
  }
  if (pts.length < 3) return false;

  // حذف نقاط هم‌خط میانی روی اضلاع مستقیم
  const corners: Array<[number, number]> = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n]!;
    const curr = pts[i]!;
    const next = pts[(i + 1) % n]!;
    const v1x = curr[0] - prev[0];
    const v1y = curr[1] - prev[1];
    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    if (len1 <= toleranceMm || len2 <= toleranceMm) continue;
    const sinTheta = Math.abs((v1x * v2y - v1y * v2x) / (len1 * len2));
    if (sinTheta > 0.015) {
      corners.push(curr);
    }
  }

  if (corners.length !== 4) return true;

  // بررسی قائمه بودن هر چهار زاویه
  for (let i = 0; i < 4; i++) {
    const prev = corners[(i + 3) % 4]!;
    const curr = corners[i]!;
    const next = corners[(i + 1) % 4]!;
    const v1x = curr[0] - prev[0];
    const v1y = curr[1] - prev[1];
    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    if (len1 <= toleranceMm || len2 <= toleranceMm) return true;
    const cosTheta = Math.abs((v1x * v2x + v1y * v2y) / (len1 * len2));
    if (cosTheta > 0.02) {
      return true;
    }
  }

  return false;
}

function isNonFlatToken(value?: string | null): boolean {
  if (value === null || value === undefined) return false;
  const normalized = String(value).trim().toLowerCase();
  return !FLAT_PATTERN_TOKENS.has(normalized);
}

/**
 * تحلیل مهندسی قطعی نیاز به ماشین‌کاری CNC.
 * هرگز بر اساس نام قطعه (مانند `partName.includes("درب")`) تصمیم نمی‌گیرد.
 */
export function analyzePieceCncRequirement(
  part: PieceRoutingPartLike | null | undefined,
): PieceCncAnalysis {
  if (!part) {
    return { requiresCnc: false, reasons: [] };
  }

  const reasons: string[] = [];
  const addReason = (reason: string) => {
    if (!reasons.includes(reason)) reasons.push(reason);
  };

  // ۱. عملیات ساختاریافته CNC
  if (Array.isArray(part.cncOps) && part.cncOps.length > 0) {
    addReason("دارای عملیات ساختاریافته CNC");
  }
  if (Array.isArray(part.designOps) && part.designOps.length > 0) {
    addReason("دارای عملیات طراحی CNC");
  }
  if (Array.isArray(part.designSnapshot?.cncOps) && part.designSnapshot.cncOps.length > 0) {
    addReason("دارای عملیات CNC در شناسنامه طرح");
  }
  if (Array.isArray(part.holes) && part.holes.length > 0) {
    addReason("دارای سوراخ‌کاری CNC");
  }
  if (Array.isArray(part.grooves) && part.grooves.length > 0) {
    addReason("دارای شیار CNC");
  }
  if (Array.isArray(part.pockets) && part.pockets.length > 0) {
    addReason("دارای پاکت‌تراشی CNC");
  }
  if (Array.isArray(part.cutouts) && part.cutouts.length > 0) {
    addReason("دارای برش داخلی CNC");
  }
  if (part.hasBackGroove === true) {
    addReason("دارای شیار فیبر پشت");
  }
  if (part.hasGlassRebate === true) {
    addReason("دارای لبه/نشیمن شیشه‌خور");
  }
  const snapParams = part.designSnapshot?.params ?? undefined;
  const effectiveMiter =
    part.miter ?? (typeof snapParams?.miter === "string" ? snapParams.miter : undefined);
  const effectiveLiner =
    part.liner ?? (typeof snapParams?.liner === "string" ? snapParams.liner : undefined);
  const effectiveSteel =
    part.steelStrip ??
    (typeof snapParams?.steelStrip === "string" ? snapParams.steelStrip : undefined);
  const pickSpec = (key: string): string | undefined => {
    const top = part.doorControlSpecs?.[key as keyof NonNullable<typeof part.doorControlSpecs>];
    if (typeof top === "string") return top;
    const sp = snapParams?.[key];
    return typeof sp === "string" ? sp : undefined;
  };

  if (part.hasMiter45 === true || isNonFlatToken(effectiveMiter)) {
    addReason("دارای فارسی‌بری ۴۵ درجه");
  }
  if (part.hasLedGroove === true) {
    addReason("دارای شیار لاینر نوری");
  }
  if (part.hasHingeHoles === true) {
    addReason("دارای جای کاسه لولا");
  }
  if (isNonFlatToken(effectiveLiner)) {
    addReason(`دارای شیار لاینر (${effectiveLiner})`);
  }
  if (isNonFlatToken(effectiveSteel)) {
    addReason(`دارای شیار تسمه استیل (${effectiveSteel})`);
  }
  if (isNonFlatToken(pickSpec("glassPattern"))) {
    addReason("دارای لبه/نشیمن شیشه‌خور");
  }
  for (const specKey of ["slatPattern", "columnFlower", "crownPlinth", "stripedPattern"]) {
    const val = pickSpec(specKey);
    if (isNonFlatToken(val)) {
      addReason(`الگوی ابزارزنی CNC (${String(val).trim()})`);
    }
  }
  if (isNonFlatToken(pickSpec("backGroove"))) {
    addReason("دارای شیار فیبر پشت");
  }
  if (isNonFlatToken(pickSpec("shelfPins"))) {
    addReason("دارای سوراخ‌کاری پین طبقه (سیستم ۳۲)");
  }
  const cornerRadiusVal = Number(pickSpec("cornerRadiusMm") ?? 0);
  if (Number.isFinite(cornerRadiusVal) && cornerRadiusVal > 0) {
    addReason("دارای گوشه‌گرد CNC");
  }
  const handleTypeVal = pickSpec("handleType");
  if (handleTypeVal === "gola_top" || handleTypeVal === "gola_bottom") {
    addReason("دارای شیار دستگیره مخفی (Gola)");
  }

  // ۲. هندسه غیرمستطیلی، قوس‌دار یا دارای المان‌های داخلی
  if (part.isCurved === true) {
    addReason("قطعه قوس‌دار / منحنی");
  }

  const rawPrimitives =
    part.designSnapshot?.geometry?.primitives ??
    (Array.isArray(part.geometry) ? part.geometry : part.geometry?.primitives) ??
    [];

  if (Array.isArray(rawPrimitives) && rawPrimitives.length > 0) {
    const hasArcOrCircle = rawPrimitives.some(
      (prim) => prim && (prim.kind === "arc" || prim.kind === "circle"),
    );
    const hasInnerFeature = rawPrimitives.some((prim) => {
      if (!prim) return false;
      const layer = String(prim.layer ?? "").toUpperCase();
      const role = String(prim.role ?? "").toLowerCase();
      return (
        layer === "HOLE" ||
        layer === "GROOVE" ||
        layer === "POCKET" ||
        layer === "INNER" ||
        layer === "CUTOUT" ||
        layer === "REBATE" ||
        role === "hole" ||
        role === "groove" ||
        role === "pocket" ||
        role === "cutout"
      );
    });

    if (hasArcOrCircle) {
      addReason("دارای هندسه دایره‌ای یا قوسی");
    }
    if (hasInnerFeature) {
      addReason("دارای برش داخلی، سوراخ یا شیار");
    }
    if (rawPrimitives.length > 1 && !hasArcOrCircle && !hasInnerFeature) {
      addReason("دارای هندسه مرکب (بیش از یک عنصر)");
    }

    const outlinePolylines = rawPrimitives.filter(
      (prim) =>
        prim &&
        prim.kind === "polyline" &&
        String(prim.layer ?? "OUTLINE").toUpperCase() === "OUTLINE" &&
        Array.isArray(prim.points),
    );
    if (
      outlinePolylines.some((prim) =>
        isPolylineNonRectangular(prim.points as ReadonlyArray<unknown>),
      )
    ) {
      addReason("کانتور غیرمستطیلی / قوس‌دار");
    }
  }

  // ۳. الگوی ابزارزنی غیرساده
  const patternCandidates = [
    part.doorModelCode,
    part.doorPattern,
    part.styleId,
    part.patternId,
    part.style,
    part.designSnapshot?.style,
    typeof snapParams?.doorModelCode === "string" ? snapParams.doorModelCode : undefined,
  ];
  for (const candidate of patternCandidates) {
    if (isNonFlatToken(candidate)) {
      addReason(`الگوی ابزارزنی CNC (${String(candidate).trim()})`);
      break;
    }
  }

  // ۴. پرچم صریح CNC
  if (part.isCnc === true || part.requiresCnc === true) {
    addReason("تعیین صریح نیاز به CNC");
  }

  return {
    requiresCnc: reasons.length > 0,
    reasons,
  };
}

function dedupeStations(codes: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of codes) {
    const code = normalizeRoutingStationCode(raw);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push(code);
  }
  return out;
}

function resolveRouteProfileName(raw: unknown): RouteProfile | null {
  if (typeof raw !== "string") return null;
  const key = raw.trim().toUpperCase() as RouteProfile;
  return key in ROUTE_PROFILES ? key : null;
}

function extractRouteStepsFromRouteObj(routeObj: PieceRoutingPartLike["route"]): string[] {
  if (!routeObj || typeof routeObj !== "object") return [];
  const rawSteps =
    Array.isArray(routeObj.steps) && routeObj.steps.length > 0
      ? routeObj.steps
      : Array.isArray(routeObj.stations) && routeObj.stations.length > 0
        ? routeObj.stations
        : null;
  if (!rawSteps) return [];
  return dedupeStations(
    rawSteps
      .filter((s) =>
        typeof s === "string"
          ? s.trim().length > 0
          : Boolean(s) && s.required !== false && s.active !== false,
      )
      .map((s) =>
        typeof s === "string"
          ? s
          : String(s?.stationCode ?? s?.station ?? s?.code ?? ""),
      ),
  );
}

function insertCncIntoExplicitRoute(route: string[]): string[] {
  if (route.includes("CNC")) return route;
  const next = [...route];
  const edgeIdx = next.indexOf("EDGE");
  if (edgeIdx >= 0) {
    next.splice(edgeIdx + 1, 0, "CNC");
    return next;
  }
  const sawIdx = next.indexOf("SAW");
  if (sawIdx >= 0) {
    next.splice(sawIdx + 1, 0, "CNC");
    return next;
  }
  const anchorOrder = ["ASSM", "VENEER_PRESS", "TRIM", "PAINT", "QC_PACK", "LOAD", "INST"];
  let insertIdx = -1;
  for (const anchor of anchorOrder) {
    const idx = next.indexOf(anchor);
    if (idx >= 0 && (insertIdx === -1 || idx < insertIdx)) {
      insertIdx = idx;
    }
  }
  if (insertIdx >= 0) {
    next.splice(insertIdx, 0, "CNC");
    return next;
  }
  next.unshift("CNC");
  return next;
}

function extractPersistedPieceMeta(part: PieceRoutingPartLike | null | undefined): {
  preserveExplicitOrder?: boolean;
  routeProfile?: RouteProfile | null;
} {
  if (!Array.isArray(part?.pieceStatuses)) return {};
  for (const p of part.pieceStatuses) {
    if (p && typeof p === "object") {
      const hasSteps = Array.isArray(p.customWorkflowSteps) && p.customWorkflowSteps.length > 0;
      const hasMeta = p.preserveExplicitOrder !== undefined || p.routeProfile !== undefined;
      if (hasSteps || hasMeta) {
        return {
          ...(typeof p.preserveExplicitOrder === "boolean"
            ? { preserveExplicitOrder: p.preserveExplicitOrder }
            : {}),
          ...(p.routeProfile ? { routeProfile: resolveRouteProfileName(p.routeProfile) } : {}),
        };
      }
    }
  }
  return {};
}

function shouldPreserveExplicitOrder(
  part: PieceRoutingPartLike | null | undefined,
  options?: ResolvePieceRouteOptions,
): boolean {
  const persistedMeta = extractPersistedPieceMeta(part);
  const resolvedProfile =
    resolveRouteProfileName(options?.routeProfile) ??
    resolveRouteProfileName(part?.routeProfile) ??
    resolveRouteProfileName(part?.route?.profile) ??
    resolveRouteProfileName(part?.designSnapshot?.route?.profile) ??
    persistedMeta.routeProfile ??
    null;
  const profilePreset = resolvedProfile ? ROUTE_PROFILES[resolvedProfile] : null;
  return (
    options?.preserveExplicitOrder === true ||
    part?.preserveExplicitOrder === true ||
    part?.route?.preserveExplicitOrder === true ||
    part?.designSnapshot?.route?.preserveExplicitOrder === true ||
    persistedMeta.preserveExplicitOrder === true ||
    (options?.preserveExplicitOrder !== false &&
      part?.preserveExplicitOrder !== false &&
      part?.route?.preserveExplicitOrder !== false &&
      part?.designSnapshot?.route?.preserveExplicitOrder !== false &&
      persistedMeta.preserveExplicitOrder !== false &&
      Boolean(profilePreset?.preserveExplicitOrder))
  );
}

/**
 * استخراج مسیر واقعی و قطعی ایستگاه‌های یک قطعه.
 */
export function resolvePieceRoute(
  orderCustomRoute: ReadonlyArray<string> | null | undefined,
  part: PieceRoutingPartLike | null | undefined,
  options?: ResolvePieceRouteOptions,
): string[] {
  let baseSteps: string[] = [];
  let usedSnapshotSteps = false;

  const persistedMeta = extractPersistedPieceMeta(part);
  const resolvedProfile =
    resolveRouteProfileName(options?.routeProfile) ??
    resolveRouteProfileName(part?.routeProfile) ??
    resolveRouteProfileName(part?.route?.profile) ??
    resolveRouteProfileName(part?.designSnapshot?.route?.profile) ??
    persistedMeta.routeProfile ??
    null;
  const profilePreset = resolvedProfile ? ROUTE_PROFILES[resolvedProfile] : null;
  const preserveExplicitOrder = shouldPreserveExplicitOrder(part, options);

  const persistedPieceSteps: string[] = [];
  if (Array.isArray(part?.pieceStatuses)) {
    for (const p of part.pieceStatuses) {
      if (Array.isArray(p?.customWorkflowSteps) && p.customWorkflowSteps.length > 0) {
        const extracted = dedupeStations(
          p.customWorkflowSteps
            .filter((s) => (typeof s === "string" ? s.trim().length > 0 : Boolean(s) && s.active !== false))
            .map((s) => (typeof s === "string" ? s : String(s?.stationCode ?? ""))),
        );
        if (extracted.length > 0) {
          persistedPieceSteps.push(...extracted);
          break;
        }
      }
    }
  }

  const snapshotRouteSteps = extractRouteStepsFromRouteObj(part?.designSnapshot?.route);
  const snapshotWorkflowSteps = Array.isArray(part?.designSnapshot?.customWorkflowSteps)
    ? dedupeStations(
        part.designSnapshot.customWorkflowSteps
          .filter((s) => (typeof s === "string" ? s.trim().length > 0 : Boolean(s) && s.active !== false && s.required !== false))
          .map((s) => (typeof s === "string" ? s : String(s?.stationCode ?? s?.station ?? s?.code ?? ""))),
      )
    : [];
  const directRouteSteps = extractRouteStepsFromRouteObj(part?.route);

  if (Array.isArray(part?.customWorkflowSteps) && part.customWorkflowSteps.length > 0) {
    const active = part.customWorkflowSteps.filter((s) => {
      if (typeof s === "string") return s.trim().length > 0;
      return Boolean(s) && s.active !== false;
    });
    const source = active.length > 0 ? active : part.customWorkflowSteps;
    baseSteps = dedupeStations(
      source.map((s) => (typeof s === "string" ? s : String(s?.stationCode ?? ""))),
    );
  } else if (persistedPieceSteps.length > 0) {
    baseSteps = persistedPieceSteps;
  } else if (snapshotRouteSteps.length > 0) {
    usedSnapshotSteps = true;
    baseSteps = snapshotRouteSteps;
  } else if (snapshotWorkflowSteps.length > 0) {
    usedSnapshotSteps = true;
    baseSteps = snapshotWorkflowSteps;
  } else if (directRouteSteps.length > 0) {
    baseSteps = directRouteSteps;
  } else if (Array.isArray(part?.designRouteSteps) && part.designRouteSteps.length > 0) {
    baseSteps = dedupeStations(
      part.designRouteSteps.map((s) => String(s?.stationCode ?? "")),
    );
  } else if (
    Array.isArray(part?.canonicalStationCodes) &&
    part.canonicalStationCodes.length > 0
  ) {
    baseSteps = dedupeStations(
      part.canonicalStationCodes.map((s) => String(s ?? "")),
    );
  } else if (profilePreset) {
    baseSteps = [...profilePreset.stations];
  } else if (Array.isArray(orderCustomRoute) && orderCustomRoute.length > 0) {
    baseSteps = dedupeStations([...orderCustomRoute]);
  }

  if (usedSnapshotSteps && Array.isArray(orderCustomRoute) && orderCustomRoute.length > 0) {
    const orderRouteNorm = dedupeStations([...orderCustomRoute]);
    if (!orderRouteNorm.includes("ASSM")) {
      baseSteps = baseSteps.filter((code) => code !== "ASSM");
    }
    if (orderRouteNorm.includes("LOAD") && baseSteps.includes("QC_PACK") && !baseSteps.includes("LOAD")) {
      if (preserveExplicitOrder) {
        const qcIdx = baseSteps.indexOf("QC_PACK");
        baseSteps.splice(qcIdx + 1, 0, "LOAD");
      } else {
        baseSteps.push("LOAD");
      }
    }
  }

  if (baseSteps.length === 0) return [];

  const hasEdge = hasAnyEdgeBanding(part);
  const { requiresCnc } = analyzePieceCncRequirement(part);

  let resolved = [...baseSteps];

  // حذف قطعی نوارکاری برای قطعات بدون نوار (مثلاً فیبر پشت ۳ میل)
  if (!hasEdge) {
    resolved = resolved.filter((code) => code !== "EDGE");
  }

  // حذف قطعی CNC برای قطعات بدون نیاز مهندسی واقعی به CNC
  if (!requiresCnc) {
    resolved = resolved.filter((code) => code !== "CNC");
  } else if (!resolved.includes("CNC")) {
    // تضمین حضور CNC در مسیر وقتی قطعه واقعاً نیازمند CNC است
    resolved = insertCncIntoExplicitRoute(resolved);
  }

  // قطعه‌ای که به ایستگاه روکش (پرس روکش یا وکیوم) می‌رود دیگر نباید به ایستگاه رنگ برود
  if (resolved.includes("VENEER_PRESS") || resolved.includes("VACUUM")) {
    resolved = resolved.filter((code) => code !== "PAINT");
  }

  const finalRoute = preserveExplicitOrder ? resolved : sortStationCodesCanonically(resolved);
  if (
    finalRoute.includes("TRIM") &&
    finalRoute.includes("QC_PACK") &&
    finalRoute.lastIndexOf("TRIM") > finalRoute.indexOf("QC_PACK")
  ) {
    throw new Error("TRIM must precede QC_PACK");
  }
  return finalRoute;
}

const PIECE_TERMINAL_STATUSES = new Set(["COMPLETED", "DONE", "INSTALLED", "FINISHED"]);
const PIECE_TERMINAL_STATIONS = new Set(["COMPLETED", "DONE", "FINISHED"]);
const PIECE_DEFECTIVE_STATUSES = new Set(["DEFECT_REPORTED", "REWORK", "MANAGER_REVIEW", "SCRAPPED"]);
const PIECE_STATUS_IMPLIED_STATION: Record<string, string> = {
  CUT: "SAW",
  EDGED: "EDGE",
  CNC_DONE: "CNC",
  ASSEMBLED: "ASSM",
  PACKED: "QC_PACK",
};

export function getPieceInitialStation(
  orderCustomRoute: ReadonlyArray<string> | null | undefined,
  part: PieceRoutingPartLike | null | undefined,
  options?: ResolvePieceRouteOptions,
): string | null {
  const route = resolvePieceRoute(orderCustomRoute, part, options);
  if (route.length > 0) return route[0]!;
  if (Array.isArray(orderCustomRoute) && orderCustomRoute.length > 0) {
    const first = normalizeRoutingStationCode(orderCustomRoute[0]);
    return first || null;
  }
  return null;
}

export function hasPiecePassedStation(
  orderCustomRoute: ReadonlyArray<string> | null | undefined,
  part: PieceRoutingPartLike | null | undefined,
  piece:
    | {
        currentStationCode?: string | null;
        status?: string | null;
        completedStations?: ReadonlyArray<string> | null;
        customWorkflowSteps?: PieceRoutingPartLike["customWorkflowSteps"];
      }
    | null
    | undefined,
  stationCode: string | null | undefined,
  options?: ResolvePieceRouteOptions,
): boolean {
  const target = normalizeRoutingStationCode(stationCode);
  if (!target) return false;

  const pieceSteps =
    Array.isArray(piece?.customWorkflowSteps) && piece.customWorkflowSteps.length > 0
      ? piece.customWorkflowSteps
      : undefined;
  const routeTargetPart: PieceRoutingPartLike | null | undefined = pieceSteps
    ? { ...(part ?? {}), customWorkflowSteps: pieceSteps }
    : part;
  const effectiveRoute = resolvePieceRoute(orderCustomRoute, routeTargetPart, options);

  const rawStatus = String(piece?.status ?? part?.status ?? "").trim().toUpperCase();
  const rawStation = String(piece?.currentStationCode ?? part?.currentStationCode ?? "")
    .trim()
    .toUpperCase();
  const isDefective = PIECE_DEFECTIVE_STATUSES.has(rawStatus);

  const completedRaw = Array.isArray(piece?.completedStations)
    ? piece.completedStations
    : Array.isArray(part?.completedStations)
      ? part.completedStations
      : [];
  const completedSet = new Set<string>(
    completedRaw.map((c) => normalizeRoutingStationCode(String(c ?? ""))).filter(Boolean),
  );
  const impliedDone = PIECE_STATUS_IMPLIED_STATION[rawStatus];
  if (impliedDone) {
    completedSet.add(impliedDone);
  }

  const lastRouteStation = effectiveRoute[effectiveRoute.length - 1];
  const isPackedTerminal =
    rawStatus === "PACKED" &&
    (lastRouteStation === "QC_PACK" ||
      (!effectiveRoute.includes("LOAD") && !effectiveRoute.includes("INST")));
  const allRouteCompleted =
    !isDefective &&
    effectiveRoute.length > 0 &&
    effectiveRoute.every((st) => completedSet.has(st));
  const isPieceDone =
    !isDefective &&
    (PIECE_TERMINAL_STATUSES.has(rawStatus) ||
      PIECE_TERMINAL_STATIONS.has(rawStation) ||
      isPackedTerminal ||
      allRouteCompleted);

  if (isPieceDone) return true;

  const activeStation = normalizeRoutingStationCode(
    piece?.currentStationCode ?? part?.currentStationCode ?? "",
  );
  const activeIdx = activeStation ? effectiveRoute.indexOf(activeStation) : -1;
  const targetIdx = effectiveRoute.indexOf(target);

  const isTargetStrictlyBeforeActive = (() => {
    if (!activeStation) return true;
    if (activeStation === target) return false;
    if (activeIdx >= 0 && targetIdx >= 0) return targetIdx < activeIdx;
    const activeOrder = getCanonicalStationOrderIndex(activeStation);
    const targetOrder = getCanonicalStationOrderIndex(target);
    if (
      activeOrder < CANONICAL_STATION_ORDER.length &&
      targetOrder < CANONICAL_STATION_ORDER.length
    ) {
      return targetOrder < activeOrder;
    }
    return true;
  })();

  if (isDefective) {
    return completedSet.has(target) && isTargetStrictlyBeforeActive;
  }

  if (impliedDone && impliedDone === target) return true;

  if (completedSet.has(target)) {
    if (activeStation && (rawStatus === "ACCEPTED" || rawStatus === "PENDING")) {
      return isTargetStrictlyBeforeActive;
    }
    return true;
  }

  if (!activeStation) return false;

  if (activeIdx >= 0 && targetIdx >= 0) {
    return activeIdx > targetIdx;
  }

  const activeOrder = getCanonicalStationOrderIndex(activeStation);
  const targetOrder = getCanonicalStationOrderIndex(target);
  return (
    activeOrder < CANONICAL_STATION_ORDER.length &&
    targetOrder < CANONICAL_STATION_ORDER.length &&
    activeOrder > targetOrder
  );
}

/**
 * تعیین دقیق ایستگاه بعدی برای یک قطعه مشخص از ایستگاه فعلی.
 */
export function getNextPieceStation(
  orderCustomRoute: ReadonlyArray<string> | null | undefined,
  part: PieceRoutingPartLike | null | undefined,
  currentStationCode: string | null | undefined,
  options?: ResolvePieceRouteOptions,
): string | null {
  const current = normalizeRoutingStationCode(currentStationCode);
  if (!current) return null;

  const pieceRoute = resolvePieceRoute(orderCustomRoute, part, options);
  if (pieceRoute.length === 0) return null;

  const idx = pieceRoute.indexOf(current);
  if (idx >= 0) {
    return pieceRoute[idx + 1] ?? null;
  }

  if (shouldPreserveExplicitOrder(part, options)) {
    return null;
  }

  // اگر ایستگاه فعلی در مسیر شخصی این قطعه نبود، اولین ایستگاه معتبر بعدی از مسیر کل سفارش را برگردان
  const normalizedOrderRoute = dedupeStations([...(orderCustomRoute ?? [])]);
  const orderIdx = normalizedOrderRoute.indexOf(current);
  if (orderIdx >= 0) {
    for (let i = orderIdx + 1; i < normalizedOrderRoute.length; i++) {
      const candidate = normalizedOrderRoute[i]!;
      if (pieceRoute.includes(candidate)) {
        return candidate;
      }
    }
  }

  return null;
}

/**
 * تعیین ایستگاه قبلی یک قطعه نسبت به currentStationCode (برای برگشت کیفی / دوباره‌کاری).
 */
export function getPreviousPieceStation(
  orderCustomRoute: ReadonlyArray<string> | null | undefined,
  part: PieceRoutingPartLike | null | undefined,
  currentStationCode: string | null | undefined,
  options?: ResolvePieceRouteOptions,
): string | null {
  const pieceRoute = resolvePieceRoute(orderCustomRoute, part, options);
  if (pieceRoute.length === 0) return null;

  const current = normalizeRoutingStationCode(currentStationCode);
  if (!current) return pieceRoute[0] ?? null;

  const idx = pieceRoute.indexOf(current);
  if (idx > 0) {
    return pieceRoute[idx - 1] ?? null;
  }
  if (idx === 0) {
    return pieceRoute[0] ?? null;
  }

  if (!shouldPreserveExplicitOrder(part, options)) {
    const curOrderIdx = getCanonicalStationOrderIndex(current);
    if (curOrderIdx < CANONICAL_STATION_ORDER.length) {
      for (let i = pieceRoute.length - 1; i >= 0; i--) {
        const stOrderIdx = getCanonicalStationOrderIndex(pieceRoute[i]);
        if (stOrderIdx < curOrderIdx) {
          return pieceRoute[i] ?? null;
        }
      }
    }
  }

  return pieceRoute[0] ?? null;
}

/**
 * استخراج ایستگاه‌هایی از مسیر سفارش که برای این قطعه رد (Skip) شده‌اند.
 */
export function getSkippedPieceStations(
  orderCustomRoute: ReadonlyArray<string> | null | undefined,
  part: PieceRoutingPartLike | null | undefined,
  options?: ResolvePieceRouteOptions,
): string[] {
  const orderRoute = dedupeStations([...(orderCustomRoute ?? [])]);
  if (orderRoute.length === 0 || !part) return [];
  const pieceRoute = new Set(resolvePieceRoute(orderRoute, part, options));
  return orderRoute.filter((st) => !pieceRoute.has(st));
}
