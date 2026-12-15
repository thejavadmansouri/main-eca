import sharp from 'sharp';

export type CncFeatureTypeLabel =
  | 'V'
  | 'U'
  | 'flat'
  | 'profile'
  | 'frame'
  | 'pocket';

export interface FrameOffsets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type GeomLayerLike =
  | 'OUTLINE'
  | 'INNER'
  | 'GROOVE'
  | 'POCKET'
  | 'HOLE'
  | 'DISPLAY';

export type GeomRoleLike = 'cut' | 'groove' | 'pocket' | 'hole' | 'display';

export interface DrawingPrimitive {
  id?: string;
  kind: 'line' | 'rect' | 'circle' | 'arc' | 'polyline';
  layer: GeomLayerLike;
  role?: GeomRoleLike;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  cx?: number;
  cy?: number;
  r?: number;
  startDeg?: number;
  endDeg?: number;
  points?: Array<[number, number]>;
  closed?: boolean;
  bitType?: string;
  bitDiameterMm?: number;
  cutDepthMm?: number | null;
}

export interface CncOperationLike {
  id?: string;
  partKey?: string;
  face?: string;
  type?: string;
  label?: string;
  geometryIds?: string[];
  widthMm?: number;
  depthMm?: number | null;
  depthSource?: string | null;
  toolFamily?: string | null;
  toolProfile?: string | null;
  lineOverrides?: Array<{
    lineIndex?: number;
    bitType?: string;
    bitDiameterMm?: number;
    cutDepthMm?: number | null;
  }>;
}

export interface DesignSnapshotLike {
  style?: string;
  params?: Record<string, unknown>;
  geometry?: {
    widthMm?: number;
    heightMm?: number;
    primitives?: DrawingPrimitive[];
  };
  cncOps?: CncOperationLike[];
  route?: {
    steps?: Array<{ stationCode?: string; kind?: string; active?: boolean }>;
  } | null;
}

export interface CncDrawingSpec {
  widthMm: number;
  heightMm: number;
  grooveTypeLabel: CncFeatureTypeLabel | null;
  direction: 'V' | 'H' | null;
  count: number;
  edgeMarginMm: number | null;
  pitchMm: number | null;
  frameOffsets: FrameOffsets | null;
  depthMm: number | null;
  toolFamily: string | null;
  specLine: string;
  hasFeatures: boolean;
  holeCount: number;
  grooveAxes: number[];
  primitives: DrawingPrimitive[];
}

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

export function toFaDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => FA_DIGITS[Number(d)]!);
}

export function formatFaNumber(n: number): string {
  const rounded = round2(n);
  const str = Number.isInteger(rounded) ? String(rounded) : String(rounded);
  return toFaDigits(str.replace(/\./g, '٫'));
}

export function formatDimNumber(n: number): string {
  const rounded = round2(n);
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function finitePos(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function finiteNum(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeLayer(raw: unknown): GeomLayerLike {
  const up = String(raw ?? '')
    .trim()
    .toUpperCase();
  if (
    up === 'OUTLINE' ||
    up === 'INNER' ||
    up === 'GROOVE' ||
    up === 'POCKET' ||
    up === 'HOLE' ||
    up === 'DISPLAY'
  ) {
    return up;
  }
  return 'DISPLAY';
}

function normalizePrimitive(raw: unknown): DrawingPrimitive | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const kind = String(p.kind ?? '').toLowerCase();
  const layer = normalizeLayer(p.layer);
  const role =
    typeof p.role === 'string' ? (p.role.toLowerCase() as GeomRoleLike) : undefined;
  const id = typeof p.id === 'string' ? p.id : undefined;
  const bitType = typeof p.bitType === 'string' ? p.bitType : undefined;
  const bitDiameterMm = finitePos(p.bitDiameterMm) ?? undefined;

  if (kind === 'line') {
    const x1 = finiteNum(p.x1);
    const y1 = finiteNum(p.y1);
    const x2 = finiteNum(p.x2);
    const y2 = finiteNum(p.y2);
    if (x1 === null || y1 === null || x2 === null || y2 === null) return null;
    return {
      id,
      kind: 'line',
      layer,
      role,
      x1,
      y1,
      x2,
      y2,
      bitType,
      bitDiameterMm,
    };
  }
  if (kind === 'rect') {
    const x = finiteNum(p.x);
    const y = finiteNum(p.y);
    const w = finiteNum(p.w);
    const h = finiteNum(p.h);
    if (x === null || y === null || w === null || h === null || w <= 0 || h <= 0) {
      return null;
    }
    return { id, kind: 'rect', layer, role, x, y, w, h, bitType, bitDiameterMm };
  }
  if (kind === 'circle') {
    const cx = finiteNum(p.cx);
    const cy = finiteNum(p.cy);
    const r = finitePos(p.r);
    if (cx === null || cy === null || r === null) return null;
    return { id, kind: 'circle', layer, role, cx, cy, r };
  }
  if (kind === 'arc') {
    const cx = finiteNum(p.cx);
    const cy = finiteNum(p.cy);
    const r = finitePos(p.r);
    const startDeg = finiteNum(p.startDeg);
    const endDeg = finiteNum(p.endDeg);
    if (
      cx === null ||
      cy === null ||
      r === null ||
      startDeg === null ||
      endDeg === null
    ) {
      return null;
    }
    return { id, kind: 'arc', layer, role, cx, cy, r, startDeg, endDeg };
  }
  if (kind === 'polyline' && Array.isArray(p.points)) {
    const pts: Array<[number, number]> = [];
    for (const pt of p.points) {
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const px = finiteNum(pt[0]);
      const py = finiteNum(pt[1]);
      if (px !== null && py !== null) pts.push([px, py]);
    }
    if (pts.length < 2) return null;
    return {
      id,
      kind: 'polyline',
      layer,
      role,
      points: pts,
      closed: p.closed === true,
      bitType,
      bitDiameterMm,
    };
  }
  return null;
}

function primitiveBounds(
  primitives: DrawingPrimitive[],
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const push = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  for (const p of primitives) {
    if (p.kind === 'line') {
      push(p.x1!, p.y1!);
      push(p.x2!, p.y2!);
    } else if (p.kind === 'rect') {
      push(p.x!, p.y!);
      push(p.x! + p.w!, p.y! + p.h!);
    } else if (p.kind === 'circle' || p.kind === 'arc') {
      push(p.cx! - p.r!, p.cy! - p.r!);
      push(p.cx! + p.r!, p.cy! + p.r!);
    } else if (p.kind === 'polyline' && p.points) {
      for (const [px, py] of p.points) push(px, py);
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

function shiftPrimitives(
  primitives: DrawingPrimitive[],
  dx: number,
  dy: number,
): DrawingPrimitive[] {
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return primitives;
  return primitives.map((p) => {
    if (p.kind === 'line') {
      return {
        ...p,
        x1: round2(p.x1! + dx),
        y1: round2(p.y1! + dy),
        x2: round2(p.x2! + dx),
        y2: round2(p.y2! + dy),
      };
    }
    if (p.kind === 'rect') {
      return { ...p, x: round2(p.x! + dx), y: round2(p.y! + dy) };
    }
    if (p.kind === 'circle' || p.kind === 'arc') {
      return { ...p, cx: round2(p.cx! + dx), cy: round2(p.cy! + dy) };
    }
    if (p.kind === 'polyline' && p.points) {
      return {
        ...p,
        points: p.points.map(([px, py]) => [round2(px + dx), round2(py + dy)]),
      };
    }
    return p;
  });
}

function rectFromPolyline(
  p: DrawingPrimitive,
): { x: number; y: number; w: number; h: number } | null {
  if (p.kind !== 'polyline' || !p.points || p.points.length < 4) return null;
  const xs = p.points.map((pt) => pt[0]);
  const ys = p.points.map((pt) => pt[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const w = maxX - minX;
  const h = maxY - minY;
  if (w <= 0.5 || h <= 0.5) return null;
  const tol = 0.5;
  const isClosedLoop =
    p.closed === true ||
    (Math.abs(p.points[0]![0] - p.points[p.points.length - 1]![0]) <= tol &&
      Math.abs(p.points[0]![1] - p.points[p.points.length - 1]![1]) <= tol);
  if (!isClosedLoop && p.points.length !== 4) return null;
  const allOnBox = p.points.every(
    ([px, py]) =>
      (Math.abs(px - minX) <= tol || Math.abs(px - maxX) <= tol) &&
      (Math.abs(py - minY) <= tol || Math.abs(py - maxY) <= tol),
  );
  if (!allOnBox) return null;
  return { x: minX, y: minY, w, h };
}

function classifyToolText(text: string): CncFeatureTypeLabel | null {
  const s = text.trim();
  if (!s) return null;
  if (
    /v[-_ ]?bit|مقطع\s*v|شیار\s*v|v\s*شکل|^v$/i.test(s) ||
    /\bV90\b|\bV60\b|\bV120\b/i.test(s)
  ) {
    return 'V';
  }
  if (
    /ball[-_ ]?nose|u[-_ ]?bit|\bu\b|نیم[‌\s]*گرد|سرگرد|هلالی|شیار\s*u|round/i.test(
      s,
    )
  ) {
    return 'U';
  }
  if (
    /end[-_ ]?mill|کف[‌\s]*تخت|انگشتی|مستطیلی|flat|rect/i.test(s)
  ) {
    return 'flat';
  }
  if (/form[-_ ]?cutter|profile[-_ ]?tt|فرم[‌\s]*زن|پروفیل|دوربری/i.test(s)) {
    return 'profile';
  }
  return null;
}

function uniqueSortedAxes(values: number[], tol = 0.25): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (out.length === 0 || Math.abs(v - out[out.length - 1]!) > tol) {
      out.push(round2(v));
    }
  }
  return out;
}

function isApprovedOrSourceDepth(op: CncOperationLike): boolean {
  return (
    (op.depthSource === 'TECH_APPROVED' || op.depthSource === 'SOURCE_FILE') &&
    typeof op.depthMm === 'number' &&
    Number.isFinite(op.depthMm) &&
    op.depthMm > 0
  );
}

function pickDepthMm(
  ops: CncOperationLike[],
  preferredType?: string,
): number | null {
  const validOps = ops.filter(isApprovedOrSourceDepth);
  if (!validOps.length) return null;
  const preferred = preferredType
    ? validOps.find(
        (op) => String(op.type ?? '').toUpperCase() === preferredType,
      )
    : undefined;
  return round2((preferred ?? validOps[0]!).depthMm!);
}

function pickToolFamily(
  ops: CncOperationLike[],
  preferredType?: string,
): string | null {
  const withTool = ops.filter(
    (op) => typeof op.toolFamily === 'string' && op.toolFamily.trim().length > 0,
  );
  if (!withTool.length) return null;
  const preferred = preferredType
    ? withTool.find(
        (op) => String(op.type ?? '').toUpperCase() === preferredType,
      )
    : undefined;
  return (preferred ?? withTool[0]!).toolFamily!.trim();
}

export function deriveCncDrawingSpec(
  designSnapshot?: unknown,
  fallbackDims?: { widthMm?: number; heightMm?: number },
): CncDrawingSpec {
  const snap =
    designSnapshot && typeof designSnapshot === 'object'
      ? (designSnapshot as DesignSnapshotLike)
      : null;
  const rawPrims = Array.isArray(snap?.geometry?.primitives)
    ? snap!.geometry!.primitives
        .map(normalizePrimitive)
        .filter((p): p is DrawingPrimitive => p !== null)
    : [];

  const outlinePrims = rawPrims.filter((p) => p.layer === 'OUTLINE');
  const bounds =
    primitiveBounds(outlinePrims) ?? primitiveBounds(rawPrims) ?? null;

  let widthMm =
    finitePos(snap?.geometry?.widthMm) ??
    (bounds ? finitePos(bounds.maxX - bounds.minX) : null) ??
    finitePos(fallbackDims?.widthMm) ??
    400;
  let heightMm =
    finitePos(snap?.geometry?.heightMm) ??
    (bounds ? finitePos(bounds.maxY - bounds.minY) : null) ??
    finitePos(fallbackDims?.heightMm) ??
    700;
  widthMm = round2(widthMm);
  heightMm = round2(heightMm);

  let primitives = rawPrims;
  if (
    bounds &&
    (bounds.minX < -0.5 ||
      bounds.minY < -0.5 ||
      bounds.maxX > widthMm + 0.5 ||
      bounds.maxY > heightMm + 0.5)
  ) {
    primitives = shiftPrimitives(rawPrims, -bounds.minX, -bounds.minY);
  }

  if (outlinePrims.length === 0) {
    primitives = [
      {
        id: 'fallback-outline',
        kind: 'rect',
        layer: 'OUTLINE',
        role: 'cut',
        x: 0,
        y: 0,
        w: widthMm,
        h: heightMm,
      },
      ...primitives,
    ];
  }

  const cncOps = Array.isArray(snap?.cncOps) ? snap!.cncOps : [];
  const style = String(snap?.style ?? '').toUpperCase();
  const params =
    snap?.params && typeof snap.params === 'object' ? snap.params : {};

  // 1. Extract straight grooves & closed groove/inner/pocket rectangles
  const groovePrims = primitives.filter(
    (p) => p.layer === 'GROOVE' || p.role === 'groove',
  );
  const vGrooveLines: number[] = [];
  const hGrooveLines: number[] = [];
  const otherGroovePrims: DrawingPrimitive[] = [];
  const insetRectCandidates: Array<{
    layer: GeomLayerLike;
    x: number;
    y: number;
    w: number;
    h: number;
  }> = [];

  for (const p of groovePrims) {
    if (p.kind === 'line') {
      const dx = Math.abs(p.x1! - p.x2!);
      const dy = Math.abs(p.y1! - p.y2!);
      if (dx <= 0.5 && dy > 0.5) {
        vGrooveLines.push((p.x1! + p.x2!) / 2);
      } else if (dy <= 0.5 && dx > 0.5) {
        hGrooveLines.push((p.y1! + p.y2!) / 2);
      } else {
        otherGroovePrims.push(p);
      }
    } else if (p.kind === 'polyline' && p.points?.length === 2) {
      const [a, b] = p.points;
      const dx = Math.abs(a![0] - b![0]);
      const dy = Math.abs(a![1] - b![1]);
      if (dx <= 0.5 && dy > 0.5) {
        vGrooveLines.push((a![0] + b![0]) / 2);
      } else if (dy <= 0.5 && dx > 0.5) {
        hGrooveLines.push((a![1] + b![1]) / 2);
      } else {
        otherGroovePrims.push(p);
      }
    } else if (p.kind === 'rect') {
      insetRectCandidates.push({
        layer: 'GROOVE',
        x: p.x!,
        y: p.y!,
        w: p.w!,
        h: p.h!,
      });
    } else if (p.kind === 'polyline') {
      const asRect = rectFromPolyline(p);
      if (asRect) {
        insetRectCandidates.push({ layer: 'GROOVE', ...asRect });
      } else {
        otherGroovePrims.push(p);
      }
    } else {
      otherGroovePrims.push(p);
    }
  }

  for (const p of primitives) {
    if (p.layer === 'INNER' || p.layer === 'POCKET' || p.role === 'pocket') {
      if (p.kind === 'rect') {
        insetRectCandidates.push({
          layer: p.layer,
          x: p.x!,
          y: p.y!,
          w: p.w!,
          h: p.h!,
        });
      } else if (p.kind === 'polyline') {
        const asRect = rectFromPolyline(p);
        if (asRect) {
          insetRectCandidates.push({ layer: p.layer, ...asRect });
        }
      }
    }
  }

  const vAxes = uniqueSortedAxes(vGrooveLines);
  const hAxes = uniqueSortedAxes(hGrooveLines);
  let direction: 'V' | 'H' | null = null;
  let grooveAxes: number[] = [];
  if (vAxes.length > 0 && vAxes.length >= hAxes.length) {
    direction = 'V';
    grooveAxes = vAxes;
  } else if (hAxes.length > 0) {
    direction = 'H';
    grooveAxes = hAxes;
  }

  // 2. Extract frame offsets & localized pockets
  const opLabelsCombined = cncOps.map((op) => op.label ?? '').join(' ');
  const isFrameStyle =
    style === 'SHAKER' ||
    style === 'SHAKER_CNC' ||
    style === 'DOUBLE_FRAME' ||
    style === 'GLASS';

  let frameOffsets: FrameOffsets | null = null;
  let bestFrameArea = -1;
  const localizedPockets: Array<{ x: number; y: number; w: number; h: number }> =
    [];

  for (const cand of insetRectCandidates) {
    const left = round2(cand.x);
    const top = round2(cand.y);
    const right = round2(widthMm - (cand.x + cand.w));
    const bottom = round2(heightMm - (cand.y + cand.h));
    const allSidesInset =
      left > 0.5 && top > 0.5 && right > 0.5 && bottom > 0.5;
    const symmetricEnough =
      Math.abs(left - right) <= Math.max(20, widthMm * 0.15) &&
      cand.w >= widthMm * 0.25 &&
      cand.h >= heightMm * 0.25;
    const isFrame =
      allSidesInset &&
      (cand.layer === 'INNER' ||
        isFrameStyle ||
        /قاب|شیکر|frame|shaker/i.test(opLabelsCombined) ||
        symmetricEnough);

    if (isFrame) {
      const area = cand.w * cand.h;
      if (area > bestFrameArea && area < widthMm * heightMm) {
        bestFrameArea = area;
        frameOffsets = { left, top, right, bottom };
      }
    } else if (cand.layer === 'POCKET') {
      localizedPockets.push({ x: cand.x, y: cand.y, w: cand.w, h: cand.h });
    }
  }

  const pocketOps = cncOps.filter(
    (op) => String(op.type ?? '').toUpperCase() === 'POCKET',
  );
  const grooveOps = cncOps.filter(
    (op) => String(op.type ?? '').toUpperCase() === 'GROOVE',
  );
  const profileOps = cncOps.filter((op) => {
    const t = String(op.type ?? '').toUpperCase();
    return t === 'PROFILE' || t === 'ENGRAVE';
  });
  const holePrims = primitives.filter(
    (p) => p.layer === 'HOLE' || p.role === 'hole',
  );
  const holeCount = holePrims.length;

  const hasGrooveLines = grooveAxes.length > 0 || otherGroovePrims.length > 0;
  const hasNonRectOutline = outlinePrims.some(
    (p) => p.kind === 'polyline' || p.kind === 'arc' || p.kind === 'circle',
  );

  // 3. Determine count, edgeMarginMm, pitchMm, grooveTypeLabel, depthMm, toolFamily
  let grooveTypeLabel: CncFeatureTypeLabel | null = null;
  let count = 0;
  let edgeMarginMm: number | null = null;
  let pitchMm: number | null = null;
  let preferredOpType: string | undefined;

  if (hasGrooveLines || (grooveOps.length > 0 && !frameOffsets)) {
    preferredOpType = 'GROOVE';
    count = grooveAxes.length || otherGroovePrims.length || 1;
    if (grooveAxes.length > 0) {
      const span = direction === 'V' ? widthMm : heightMm;
      const firstDist = round2(grooveAxes[0]!);
      const lastDist = round2(Math.max(0, span - grooveAxes[grooveAxes.length - 1]!));
      edgeMarginMm = round2(Math.min(firstDist, lastDist));
      if (grooveAxes.length >= 2) {
        const diffs: number[] = [];
        for (let i = 1; i < grooveAxes.length; i++) {
          diffs.push(round2(grooveAxes[i]! - grooveAxes[i - 1]!));
        }
        const uniform = diffs.every((d) => Math.abs(d - diffs[0]!) <= 0.3);
        pitchMm = uniform ? diffs[0]! : null;
      }
    }

    const grooveSignals: string[] = [];
    for (const op of grooveOps) {
      if (op.toolFamily) grooveSignals.push(op.toolFamily);
      if (op.lineOverrides) {
        for (const lo of op.lineOverrides) {
          if (lo.bitType) grooveSignals.push(lo.bitType);
        }
      }
      if (op.toolProfile) grooveSignals.push(op.toolProfile);
      if (op.label) grooveSignals.push(op.label);
    }
    for (const p of groovePrims) {
      if (p.bitType) grooveSignals.push(p.bitType);
    }
    if (typeof params.grooveProfile === 'string') {
      grooveSignals.push(params.grooveProfile);
    }
    for (const op of cncOps) {
      if (op.toolFamily) grooveSignals.push(op.toolFamily);
    }

    let resolved: CncFeatureTypeLabel | null = null;
    for (const sig of grooveSignals) {
      resolved = classifyToolText(sig);
      if (resolved) break;
    }
    grooveTypeLabel = resolved ?? 'flat';
  } else if (frameOffsets || isFrameStyle) {
    preferredOpType = 'POCKET';
    grooveTypeLabel = 'frame';
    count = 1;
  } else if (localizedPockets.length > 0 || pocketOps.length > 0) {
    preferredOpType = 'POCKET';
    grooveTypeLabel = 'pocket';
    count = Math.max(localizedPockets.length, pocketOps.length, 1);
    if (localizedPockets.length > 0) {
      const p0 = localizedPockets[0]!;
      const margins = [
        p0.x,
        p0.y,
        Math.max(0, widthMm - (p0.x + p0.w)),
        Math.max(0, heightMm - (p0.y + p0.h)),
      ].filter((m) => m > 0.5);
      if (margins.length > 0) {
        edgeMarginMm = round2(Math.min(...margins));
      }
    }
  } else if (profileOps.length > 0 || hasNonRectOutline) {
    preferredOpType = 'PROFILE';
    grooveTypeLabel = 'profile';
    count = Math.max(profileOps.length, 1);
  }

  const depthMm = pickDepthMm(cncOps, preferredOpType);
  const toolFamily = pickToolFamily(cncOps, preferredOpType);
  const hasFeatures = Boolean(
    grooveTypeLabel || holeCount > 0 || cncOps.length > 0,
  );

  // 4. Build one-line Persian spec
  const specLine = buildPersianSpecLine({
    widthMm,
    heightMm,
    grooveTypeLabel,
    count,
    edgeMarginMm,
    pitchMm,
    frameOffsets,
    depthMm,
    holeCount,
    cncOps,
  });

  return {
    widthMm,
    heightMm,
    grooveTypeLabel,
    direction,
    count,
    edgeMarginMm,
    pitchMm,
    frameOffsets,
    depthMm,
    toolFamily,
    specLine,
    hasFeatures,
    holeCount,
    grooveAxes,
    primitives,
  };
}

function buildPersianSpecLine(input: {
  widthMm: number;
  heightMm: number;
  grooveTypeLabel: CncFeatureTypeLabel | null;
  count: number;
  edgeMarginMm: number | null;
  pitchMm: number | null;
  frameOffsets: FrameOffsets | null;
  depthMm: number | null;
  holeCount: number;
  cncOps: CncOperationLike[];
}): string {
  const parts: string[] = [];
  const {
    widthMm,
    heightMm,
    grooveTypeLabel,
    count,
    edgeMarginMm,
    pitchMm,
    frameOffsets,
    depthMm,
    holeCount,
    cncOps,
  } = input;

  if (
    grooveTypeLabel === 'V' ||
    grooveTypeLabel === 'U' ||
    grooveTypeLabel === 'flat'
  ) {
    parts.push(
      count > 0
        ? `شیار ${grooveTypeLabel} ×${toFaDigits(count)}`
        : `شیار ${grooveTypeLabel}`,
    );
    if (edgeMarginMm !== null && edgeMarginMm > 0) {
      parts.push(`لبه ${formatFaNumber(edgeMarginMm)}`);
    }
    if (pitchMm !== null && pitchMm > 0) {
      parts.push(`گام ${formatFaNumber(pitchMm)}`);
    }
  } else if (grooveTypeLabel === 'frame') {
    if (frameOffsets) {
      const { left, top, right, bottom } = frameOffsets;
      if (left === top && top === right && right === bottom) {
        parts.push(`قاب ${formatFaNumber(left)}`);
      } else if (left === right && top === bottom) {
        parts.push(`قاب ${formatFaNumber(left)}×${formatFaNumber(top)}`);
      } else {
        parts.push(
          `قاب ${formatFaNumber(left)}/${formatFaNumber(top)}/${formatFaNumber(right)}/${formatFaNumber(bottom)}`,
        );
      }
    } else {
      parts.push('قاب CNC');
    }
  } else if (grooveTypeLabel === 'pocket') {
    parts.push(count > 1 ? `پاکت ×${toFaDigits(count)}` : 'پاکت');
    if (edgeMarginMm !== null && edgeMarginMm > 0) {
      parts.push(`لبه ${formatFaNumber(edgeMarginMm)}`);
    }
  } else if (grooveTypeLabel === 'profile') {
    parts.push(count > 1 ? `پروفیل ×${toFaDigits(count)}` : 'پروفیل');
  } else if (holeCount > 0) {
    parts.push(`سوراخ ×${toFaDigits(holeCount)}`);
  } else if (cncOps.length > 0) {
    const firstType = String(cncOps[0]?.type ?? '').toUpperCase();
    parts.push(
      firstType === 'DRILL'
        ? 'سوراخ‌کاری'
        : firstType === 'ENGRAVE'
          ? 'حکاکی CNC'
          : 'عملیات CNC',
    );
  } else {
    parts.push(
      `عملیات CNC · ${formatFaNumber(widthMm)}×${formatFaNumber(heightMm)}`,
    );
  }

  if (depthMm !== null && depthMm > 0) {
    parts.push(`عمق ${formatFaNumber(depthMm)}`);
  }

  return parts.join(' · ');
}

function escapeXml(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function arcSvgPath(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
  steps = 40,
): string {
  const from = (startDeg * Math.PI) / 180;
  const to = (endDeg * Math.PI) / 180;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`)
    .join(' ');
}

export function buildCncDrawingSvg(
  spec: CncDrawingSpec,
  opts: { widthDots?: number; heightDots?: number } = {},
): string {
  const svgW = Math.max(96, Math.round(opts.widthDots ?? 208));
  const svgH = Math.max(96, Math.round(opts.heightDots ?? 192));
  const W = Math.max(1, spec.widthMm);
  const H = Math.max(1, spec.heightMm);

  const wLabel = formatDimNumber(W);
  const hLabel = formatDimNumber(H);

  const hasVerticalGrooveDim =
    spec.direction === 'V' && spec.grooveAxes.length > 0;
  const hasHorizontalGrooveDim =
    spec.direction === 'H' && spec.grooveAxes.length > 0;
  const hasFrameDim = spec.frameOffsets !== null;

  const hasTopDim = hasVerticalGrooveDim || hasFrameDim;
  const hasRightDim = hasHorizontalGrooveDim || hasFrameDim;

  const padLeft = Math.max(42, 16 + hLabel.length * 7.5);
  const padBottom = 26;
  const padTop = hasTopDim ? 24 : 10;
  const padRight = hasRightDim ? 40 : 14;

  const availW = Math.max(24, svgW - padLeft - padRight);
  const availH = Math.max(24, svgH - padTop - padBottom);
  const scale = Math.min(availW / W, availH / H);
  const drawW = W * scale;
  const drawH = H * scale;
  const ox = padLeft + (availW - drawW) / 2;
  const oy = padTop + (availH - drawH) / 2;

  const tx = (x: number) => +(ox + x * scale).toFixed(2);
  const ty = (y: number) => +(oy + y * scale).toFixed(2);

  const elements: string[] = [
    `<rect x="0" y="0" width="${svgW}" height="${svgH}" fill="#ffffff"/>`,
  ];

  // 1. Render geometry primitives in pure B&W (#000000 strokes, fill="none")
  for (const p of spec.primitives) {
    // Skip tiny display hinge dots to keep thermal bitmap clean
    if (p.layer === 'DISPLAY' && p.kind === 'circle' && (p.r ?? 0) <= 2.5) {
      continue;
    }

    const strokeWidth =
      p.layer === 'OUTLINE'
        ? '2'
        : p.layer === 'GROOVE'
          ? '1.5'
          : p.layer === 'DISPLAY'
            ? '1'
            : '1.3';
    const dash =
      p.layer === 'DISPLAY'
        ? ' stroke-dasharray="3 2"'
        : p.layer === 'POCKET' && !spec.frameOffsets
          ? ' stroke-dasharray="4 2"'
          : '';

    if (p.kind === 'rect') {
      elements.push(
        `<rect x="${tx(p.x!)}" y="${ty(p.y!)}" width="${(p.w! * scale).toFixed(2)}" height="${(p.h! * scale).toFixed(2)}" fill="none" stroke="#000000" stroke-width="${strokeWidth}"${dash}/>`,
      );
    } else if (p.kind === 'line') {
      elements.push(
        `<line x1="${tx(p.x1!)}" y1="${ty(p.y1!)}" x2="${tx(p.x2!)}" y2="${ty(p.y2!)}" stroke="#000000" stroke-width="${strokeWidth}"${dash}/>`,
      );
    } else if (p.kind === 'circle') {
      const rr = Math.max(p.layer === 'HOLE' ? 2.2 : 1.5, p.r! * scale);
      elements.push(
        `<circle cx="${tx(p.cx!)}" cy="${ty(p.cy!)}" r="${rr.toFixed(2)}" fill="none" stroke="#000000" stroke-width="${strokeWidth}"${dash}/>`,
      );
    } else if (p.kind === 'arc') {
      const d = arcSvgPath(
        tx(p.cx!),
        ty(p.cy!),
        p.r! * scale,
        p.startDeg!,
        p.endDeg!,
      );
      elements.push(
        `<path d="${d}" fill="none" stroke="#000000" stroke-width="${strokeWidth}"${dash}/>`,
      );
    } else if (p.kind === 'polyline' && p.points?.length) {
      const d =
        p.points
          .map(
            ([px, py], idx) =>
              `${idx === 0 ? 'M' : 'L'} ${tx(px)} ${ty(py)}`,
          )
          .join(' ') + (p.closed ? ' Z' : '');
      elements.push(
        `<path d="${d}" fill="none" stroke="#000000" stroke-width="${strokeWidth}"${dash}/>`,
      );
    }
  }

  // 2. Overall W (bottom) & H (left) dimension lines in LTR monospace
  const wDimY = +(oy + drawH + 8).toFixed(2);
  const wTextX = Math.max(16, Math.min(svgW - 16, +(ox + drawW / 2).toFixed(2)));
  elements.push(
    `<line x1="${ox.toFixed(2)}" y1="${(oy + drawH + 2).toFixed(2)}" x2="${ox.toFixed(2)}" y2="${(wDimY + 4).toFixed(2)}" stroke="#000000" stroke-width="1"/>`,
    `<line x1="${(ox + drawW).toFixed(2)}" y1="${(oy + drawH + 2).toFixed(2)}" x2="${(ox + drawW).toFixed(2)}" y2="${(wDimY + 4).toFixed(2)}" stroke="#000000" stroke-width="1"/>`,
    `<line x1="${ox.toFixed(2)}" y1="${wDimY}" x2="${(ox + drawW).toFixed(2)}" y2="${wDimY}" stroke="#000000" stroke-width="1"/>`,
    `<text x="${wTextX}" y="${(oy + drawH + 22).toFixed(2)}" text-anchor="middle" font-family="DejaVu Sans Mono, Liberation Mono, Consolas, monospace" font-size="11" font-weight="bold" fill="#000000">${escapeXml(wLabel)}</text>`,
  );

  const hDimX = +(ox - 8).toFixed(2);
  const hTextY = +(oy + drawH / 2 + 4).toFixed(2);
  elements.push(
    `<line x1="${(ox - 2).toFixed(2)}" y1="${oy.toFixed(2)}" x2="${(hDimX - 4).toFixed(2)}" y2="${oy.toFixed(2)}" stroke="#000000" stroke-width="1"/>`,
    `<line x1="${(ox - 2).toFixed(2)}" y1="${(oy + drawH).toFixed(2)}" x2="${(hDimX - 4).toFixed(2)}" y2="${(oy + drawH).toFixed(2)}" stroke="#000000" stroke-width="1"/>`,
    `<line x1="${hDimX}" y1="${oy.toFixed(2)}" x2="${hDimX}" y2="${(oy + drawH).toFixed(2)}" stroke="#000000" stroke-width="1"/>`,
    `<text x="${(hDimX - 5).toFixed(2)}" y="${hTextY}" text-anchor="end" font-family="DejaVu Sans Mono, Liberation Mono, Consolas, monospace" font-size="11" font-weight="bold" fill="#000000">${escapeXml(hLabel)}</text>`,
  );

  // 3. Groove / Frame placement dimensions (margin, pitch / offset)
  const topDimY = +(oy - 7).toFixed(2);
  const topTextY = +(oy - 12).toFixed(2);

  if (hasVerticalGrooveDim) {
    const x0 = spec.grooveAxes[0]!;
    const px0 = tx(x0);
    if (x0 > 0.1) {
      elements.push(
        `<line x1="${ox.toFixed(2)}" y1="${(oy - 2).toFixed(2)}" x2="${ox.toFixed(2)}" y2="${(topDimY - 3).toFixed(2)}" stroke="#000000" stroke-width="1"/>`,
        `<line x1="${px0}" y1="${(oy - 2).toFixed(2)}" x2="${px0}" y2="${(topDimY - 3).toFixed(2)}" stroke="#000000" stroke-width="1"/>`,
        `<line x1="${ox.toFixed(2)}" y1="${topDimY}" x2="${px0}" y2="${topDimY}" stroke="#000000" stroke-width="1"/>`,
      );
      const marginLabel = formatDimNumber(x0);
      if (x0 * scale >= 22) {
        elements.push(
          `<text x="${((ox + px0) / 2).toFixed(2)}" y="${topTextY}" text-anchor="middle" font-family="DejaVu Sans Mono, Liberation Mono, Consolas, monospace" font-size="10" font-weight="bold" fill="#000000">${escapeXml(marginLabel)}</text>`,
        );
      } else {
        elements.push(
          `<text x="${(ox - 3).toFixed(2)}" y="${(topTextY + 1).toFixed(2)}" text-anchor="end" font-family="DejaVu Sans Mono, Liberation Mono, Consolas, monospace" font-size="10" font-weight="bold" fill="#000000">${escapeXml(marginLabel)}</text>`,
        );
      }
    }

    if (spec.grooveAxes.length >= 2 && spec.pitchMm !== null) {
      const x1 = spec.grooveAxes[1]!;
      const px1 = tx(x1);
      const pitchLabel = formatDimNumber(spec.pitchMm);
      elements.push(
        `<line x1="${px0}" y1="${(oy - 2).toFixed(2)}" x2="${px0}" y2="${(topDimY - 3).toFixed(2)}" stroke="#000000" stroke-width="1"/>`,
        `<line x1="${px1}" y1="${(oy - 2).toFixed(2)}" x2="${px1}" y2="${(topDimY - 3).toFixed(2)}" stroke="#000000" stroke-width="1"/>`,
        `<line x1="${px0}" y1="${topDimY}" x2="${px1}" y2="${topDimY}" stroke="#000000" stroke-width="1"/>`,
      );
      if ((x1 - x0) * scale >= 26) {
        elements.push(
          `<text x="${((px0 + px1) / 2).toFixed(2)}" y="${topTextY}" text-anchor="middle" font-family="DejaVu Sans Mono, Liberation Mono, Consolas, monospace" font-size="10" font-weight="bold" fill="#000000">${escapeXml(pitchLabel)}</text>`,
        );
      } else {
        elements.push(
          `<text x="${Math.min(svgW - 4, px1 + 3).toFixed(2)}" y="${(topTextY + 1).toFixed(2)}" text-anchor="start" font-family="DejaVu Sans Mono, Liberation Mono, Consolas, monospace" font-size="10" font-weight="bold" fill="#000000">${escapeXml(pitchLabel)}</text>`,
        );
      }
    }
  } else if (hasFrameDim && spec.frameOffsets) {
    const { left, right } = spec.frameOffsets;
    const pLeft = tx(left);
    elements.push(
      `<line x1="${ox.toFixed(2)}" y1="${(oy - 2).toFixed(2)}" x2="${ox.toFixed(2)}" y2="${(topDimY - 3).toFixed(2)}" stroke="#000000" stroke-width="1"/>`,
      `<line x1="${pLeft}" y1="${(oy - 2).toFixed(2)}" x2="${pLeft}" y2="${(topDimY - 3).toFixed(2)}" stroke="#000000" stroke-width="1"/>`,
      `<line x1="${ox.toFixed(2)}" y1="${topDimY}" x2="${pLeft}" y2="${topDimY}" stroke="#000000" stroke-width="1"/>`,
    );
    const leftLabel = formatDimNumber(left);
    if (left * scale >= 22) {
      elements.push(
        `<text x="${((ox + pLeft) / 2).toFixed(2)}" y="${topTextY}" text-anchor="middle" font-family="DejaVu Sans Mono, Liberation Mono, Consolas, monospace" font-size="10" font-weight="bold" fill="#000000">${escapeXml(leftLabel)}</text>`,
      );
    } else {
      elements.push(
        `<text x="${(ox - 3).toFixed(2)}" y="${(topTextY + 1).toFixed(2)}" text-anchor="end" font-family="DejaVu Sans Mono, Liberation Mono, Consolas, monospace" font-size="10" font-weight="bold" fill="#000000">${escapeXml(leftLabel)}</text>`,
      );
    }

    if (Math.abs(right - left) > 0.2) {
      const pRightStart = tx(W - right);
      const pRightEnd = +(ox + drawW).toFixed(2);
      const rightLabel = formatDimNumber(right);
      elements.push(
        `<line x1="${pRightStart}" y1="${(oy - 2).toFixed(2)}" x2="${pRightStart}" y2="${(topDimY - 3).toFixed(2)}" stroke="#000000" stroke-width="1"/>`,
        `<line x1="${pRightEnd}" y1="${(oy - 2).toFixed(2)}" x2="${pRightEnd}" y2="${(topDimY - 3).toFixed(2)}" stroke="#000000" stroke-width="1"/>`,
        `<line x1="${pRightStart}" y1="${topDimY}" x2="${pRightEnd}" y2="${topDimY}" stroke="#000000" stroke-width="1"/>`,
      );
      if (right * scale >= 22) {
        elements.push(
          `<text x="${((pRightStart + pRightEnd) / 2).toFixed(2)}" y="${topTextY}" text-anchor="middle" font-family="DejaVu Sans Mono, Liberation Mono, Consolas, monospace" font-size="10" font-weight="bold" fill="#000000">${escapeXml(rightLabel)}</text>`,
        );
      } else {
        elements.push(
          `<text x="${Math.min(svgW - 4, pRightEnd + 3).toFixed(2)}" y="${(topTextY + 1).toFixed(2)}" text-anchor="start" font-family="DejaVu Sans Mono, Liberation Mono, Consolas, monospace" font-size="10" font-weight="bold" fill="#000000">${escapeXml(rightLabel)}</text>`,
        );
      }
    }
  }

  // Right side: horizontal groove margin/pitch or frame top/bottom offsets
  const rightDimX = +(ox + drawW + 7).toFixed(2);
  const rightTextX = +(rightDimX + 5).toFixed(2);

  if (hasHorizontalGrooveDim) {
    const y0 = spec.grooveAxes[0]!;
    const py0 = ty(y0);
    let label0Y = oy + 4;
    if (y0 > 0.1) {
      elements.push(
        `<line x1="${(ox + drawW + 2).toFixed(2)}" y1="${oy.toFixed(2)}" x2="${(rightDimX + 3).toFixed(2)}" y2="${oy.toFixed(2)}" stroke="#000000" stroke-width="1"/>`,
        `<line x1="${(ox + drawW + 2).toFixed(2)}" y1="${py0}" x2="${(rightDimX + 3).toFixed(2)}" y2="${py0}" stroke="#000000" stroke-width="1"/>`,
        `<line x1="${rightDimX}" y1="${oy.toFixed(2)}" x2="${rightDimX}" y2="${py0}" stroke="#000000" stroke-width="1"/>`,
      );
      label0Y = Math.max(oy + 8, (oy + py0) / 2 + 3);
      elements.push(
        `<text x="${rightTextX}" y="${label0Y.toFixed(2)}" text-anchor="start" font-family="DejaVu Sans Mono, Liberation Mono, Consolas, monospace" font-size="10" font-weight="bold" fill="#000000">${escapeXml(formatDimNumber(y0))}</text>`,
      );
    }

    if (spec.grooveAxes.length >= 2 && spec.pitchMm !== null) {
      const y1 = spec.grooveAxes[1]!;
      const py1 = ty(y1);
      elements.push(
        `<line x1="${(ox + drawW + 2).toFixed(2)}" y1="${py0}" x2="${(rightDimX + 3).toFixed(2)}" y2="${py0}" stroke="#000000" stroke-width="1"/>`,
        `<line x1="${(ox + drawW + 2).toFixed(2)}" y1="${py1}" x2="${(rightDimX + 3).toFixed(2)}" y2="${py1}" stroke="#000000" stroke-width="1"/>`,
        `<line x1="${rightDimX}" y1="${py0}" x2="${rightDimX}" y2="${py1}" stroke="#000000" stroke-width="1"/>`,
      );
      const rawY1 = (py0 + py1) / 2 + 3;
      const label1Y = y0 > 0.1 ? Math.max(label0Y + 13, rawY1) : rawY1;
      elements.push(
        `<text x="${rightTextX}" y="${label1Y.toFixed(2)}" text-anchor="start" font-family="DejaVu Sans Mono, Liberation Mono, Consolas, monospace" font-size="10" font-weight="bold" fill="#000000">${escapeXml(formatDimNumber(spec.pitchMm))}</text>`,
      );
    }
  } else if (hasFrameDim && spec.frameOffsets) {
    const { top, bottom } = spec.frameOffsets;
    const pTop = ty(top);
    elements.push(
      `<line x1="${(ox + drawW + 2).toFixed(2)}" y1="${oy.toFixed(2)}" x2="${(rightDimX + 3).toFixed(2)}" y2="${oy.toFixed(2)}" stroke="#000000" stroke-width="1"/>`,
      `<line x1="${(ox + drawW + 2).toFixed(2)}" y1="${pTop}" x2="${(rightDimX + 3).toFixed(2)}" y2="${pTop}" stroke="#000000" stroke-width="1"/>`,
      `<line x1="${rightDimX}" y1="${oy.toFixed(2)}" x2="${rightDimX}" y2="${pTop}" stroke="#000000" stroke-width="1"/>`,
      `<text x="${rightTextX}" y="${Math.max(oy + 8, (oy + pTop) / 2 + 3).toFixed(2)}" text-anchor="start" font-family="DejaVu Sans Mono, Liberation Mono, Consolas, monospace" font-size="10" font-weight="bold" fill="#000000">${escapeXml(formatDimNumber(top))}</text>`,
    );

    if (Math.abs(bottom - top) > 0.2) {
      const pBottomStart = ty(H - bottom);
      const pBottomEnd = +(oy + drawH).toFixed(2);
      elements.push(
        `<line x1="${(ox + drawW + 2).toFixed(2)}" y1="${pBottomStart}" x2="${(rightDimX + 3).toFixed(2)}" y2="${pBottomStart}" stroke="#000000" stroke-width="1"/>`,
        `<line x1="${(ox + drawW + 2).toFixed(2)}" y1="${pBottomEnd}" x2="${(rightDimX + 3).toFixed(2)}" y2="${pBottomEnd}" stroke="#000000" stroke-width="1"/>`,
        `<line x1="${rightDimX}" y1="${pBottomStart}" x2="${rightDimX}" y2="${pBottomEnd}" stroke="#000000" stroke-width="1"/>`,
        `<text x="${rightTextX}" y="${Math.min(pBottomEnd, (pBottomStart + pBottomEnd) / 2 + 3).toFixed(2)}" text-anchor="start" font-family="DejaVu Sans Mono, Liberation Mono, Consolas, monospace" font-size="10" font-weight="bold" fill="#000000">${escapeXml(formatDimNumber(bottom))}</text>`,
      );
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}">${elements.join('')}</svg>`;
}

export async function rasterizeCncSvgToBitmap(
  svg: string,
  widthDots: number,
  heightDots: number,
): Promise<{ widthBytes: number; height: number; data: Buffer }> {
  const { data: raw, info } = await sharp(Buffer.from(svg, 'utf8'))
    .resize(widthDots, heightDots, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    })
    .flatten({ background: '#ffffff' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const widthBytes = Math.ceil(info.width / 8);
  const out = Buffer.alloc(widthBytes * info.height, 0xff); // 0xff = white, 0 bit = black (TSPL burn)
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const dark = raw[y * info.width + x]! < 160;
      if (!dark) continue;
      out[y * widthBytes + (x >> 3)] &= ~(0x80 >> (x & 7));
    }
  }
  return { widthBytes, height: info.height, data: out };
}

export async function renderCncDrawingBitmap(
  designSnapshot?: unknown,
  opts: {
    widthDots?: number;
    heightDots?: number;
    fallbackWidthMm?: number;
    fallbackHeightMm?: number;
  } = {},
): Promise<{
  spec: CncDrawingSpec;
  svg: string;
  bitmap: { widthBytes: number; height: number; data: Buffer };
}> {
  const widthDots = Math.max(96, Math.round(opts.widthDots ?? 208));
  const heightDots = Math.max(96, Math.round(opts.heightDots ?? 192));
  const spec = deriveCncDrawingSpec(designSnapshot, {
    widthMm: opts.fallbackWidthMm,
    heightMm: opts.fallbackHeightMm,
  });
  const svg = buildCncDrawingSvg(spec, { widthDots, heightDots });
  const bitmap = await rasterizeCncSvgToBitmap(svg, widthDots, heightDots);
  return { spec, svg, bitmap };
}
