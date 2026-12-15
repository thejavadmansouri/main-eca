import { z } from 'zod';
import { pointSchema } from '../../validation/geometry-validation.js';
import type { DfmIssue, DfmStatus } from '../../validation/dfm.js';
import type { ColumnFaceRole } from '../face-canvas.js';
import type { ColumnBulkheadSpec } from '../composite-column.js';
import type { CurvedRibSpec, VerticalSlottedStudSpec } from '../curve-arch.js';
import {
  developCurveSkin,
  type AdditionalCurveArcInput,
  type Skin,
  type SkinDevelopmentResult,
} from '../../manufacturing/layer-development.js';
import {
  placeCurveSeams,
  type LayerSeamLimit,
  type SeamPlacementResult,
} from '../../manufacturing/seam-placement.js';
import {
  type ConcreteCurveMethod,
  resolveLayerUsefulSheetSpan,
  type WorkshopStandards,
} from '../../workshop-standards/index.js';
import {
  type CornerSpec,
  type CurveConstructionMethod,
  type RectFilletedSpec,
  rectFilletedSpecSchema,
  type StaveSpec,
} from './column-schema.js';
import { validateRectFilletedMethod } from './column-validation.js';

type Point = z.infer<typeof pointSchema>;

export interface RectFilletedSolveOptions {
  workshopStandards?: WorkshopStandards;
  materialId?: string;
  sheetId?: string;
  cncBedId?: string;
  bulkheadSpacingMm?: number;
  bulkheadClearanceMm?: number;
  bulkheadThicknessMm?: number;
  ribSpacingMm?: number;
  studSpacingMm?: number;
  standardStudWidthMm?: number;
  minEdgeBearingMm?: number;
  adhesiveMm?: number;
  veneerMm?: number;
  trimAllowanceStartMm?: number;
  trimAllowanceEndMm?: number;
  maxSheetSpanMm?: number;
  arcSegmentCount?: number;
  segmentedCount?: number;
  partId?: string;
}

export interface RectFilletedFlatStave {
  id: string;
  partKey: string;
  faceId: string;
  edgeIndex: number;
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  quantity: 1;
  role: ColumnFaceRole;
  leftBevelDeg: number;
  rightBevelDeg: number;
  startPoint2D: Point;
  endPoint2D: Point;
  position3D: { x: number; y: number; z: number };
  normal3D: { x: number; y: number; z: number };
  rotYRad: number;
  sheetNestable: true;
  materialCostExempt: false;
  specOverride?: Partial<StaveSpec>;
}

export interface RectFilletedCurvedArc {
  arcIndex: number;
  arcId: string;
  cornerKeys: Array<'tl' | 'tr' | 'bl' | 'br'>;
  isSemicircle: boolean;
  method: ConcreteCurveMethod | null;
  finishedRadiusMm: number;
  sweepDeg: number;
  leadingStraightMm: number;
  trailingStraightMm: number;
  additionalStraightMm: number;
  center2D: Point;
  startAngleDeg: number;
  endAngleDeg: number;
  position3D: { x: number; y: number; z: number };
  normal3D: { x: number; y: number; z: number };
  rotYRad: number;
  developedWidthMm: number;
  skinDevelopment: SkinDevelopmentResult | null;
  seamPlacement: SeamPlacementResult | null;
  ribs: CurvedRibSpec[];
  studs: VerticalSlottedStudSpec[];
}

export interface RectFilletedEdge {
  edgeIndex: number;
  faceId: string;
  lengthMm: number;
  interiorAngleDeg: number;
  edgeBevelDeg: number;
  role: ColumnFaceRole;
}

export interface RectFilletedSolveResult {
  status: DfmStatus;
  issues: DfmIssue[];
  kind: 'RECT_FILLETED';
  widthMm: number;
  depthMm: number;
  heightMm: number;
  thicknessMm: number;
  openBack: boolean;
  shellMode: 'SEPARATE_PIECES' | 'CONTINUOUS_SHELL';
  requestedMethod: CurveConstructionMethod;
  resolvedMethod: ConcreteCurveMethod | null;
  validAlternatives: ConcreteCurveMethod[];
  corners: RectFilletedSpec['corners'];
  semicircles: { front: boolean; back: boolean; left: boolean; right: boolean };
  straightLengthsMm: { front: number; back: number; left: number; right: number };
  outerVertices: Point[];
  innerVertices: Point[];
  edges: RectFilletedEdge[];
  flatStaves: RectFilletedFlatStave[];
  curvedArcs: RectFilletedCurvedArc[];
  bulkheads: ColumnBulkheadSpec[];
  boundingDims: { widthMm: number; depthMm: number; heightMm: number } | null;
  center2D: Point | null;
  unrolledSpanMm: number;
}

const ZERO_TOL = 1e-3;
const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
const round4 = (v: number): number => Math.round((v + Number.EPSILON) * 10000) / 10000;
const round6 = (v: number): number => Math.round((v + Number.EPSILON) * 1_000_000) / 1_000_000;

function cornerSetback(c: CornerSpec): { sx: number; sy: number } {
  if (c.kind === 'FILLET') return { sx: c.radiusMm, sy: c.radiusMm };
  if (c.kind === 'CHAMFER') return { sx: c.dxMm, sy: c.dyMm };
  return { sx: 0, sy: 0 };
}

function to3D(xMm: number, yMm: number, cx: number, cy: number): { x: number; z: number } {
  return {
    x: round2(xMm - cx),
    z: round2(-(yMm - cy)),
  };
}

function sampleArcPoints(
  centerX: number,
  centerY: number,
  radius: number,
  startDeg: number,
  endDeg: number,
  steps: number,
): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const rad = ((startDeg + (endDeg - startDeg) * t) * Math.PI) / 180;
    pts.push({
      xMm: round4(centerX + radius * Math.cos(rad)),
      yMm: round4(centerY + radius * Math.sin(rad)),
    });
  }
  return pts;
}

function dedupePts(pts: readonly Point[], tol = 1e-3): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.xMm - prev.xMm, p.yMm - prev.yMm) > tol) {
      out.push(p);
    }
  }
  if (out.length > 2 && Math.hypot(out[0]!.xMm - out[out.length - 1]!.xMm, out[0]!.yMm - out[out.length - 1]!.yMm) <= tol) {
    out.pop();
  }
  return out;
}

function buildSkinForMethod(
  method: ConcreteCurveMethod,
  thicknessMm: number,
  sweepDeg: number,
  standards: WorkshopStandards | undefined,
  segmentedCountOpt?: number,
): Skin {
  if (method === '5+3') return { method: '5+3' };
  if (method === '3+3+3') return { method: '3+3+3' };
  if (method === 'Kerf 16+3') {
    return {
      method: 'Kerf 16+3',
      ...(standards?.kerfRemainingSkinMm !== undefined ? { remainingSkinMm: standards.kerfRemainingSkinMm } : {}),
      ...(standards?.sawKerfMm !== undefined ? { kerfWidthMm: standards.sawKerfMm } : {}),
    };
  }
  if (method === 'SOLID_MACHINED') {
    return { method: 'SOLID_MACHINED', thicknessMm };
  }
  if (method === 'SOLID_LAMINATED') {
    return { method: 'SOLID_LAMINATED', thicknessMm };
  }
  const segCount = segmentedCountOpt ?? Math.max(2, Math.round(sweepDeg / 15));
  return {
    method: 'SEGMENTED_FACETED',
    segmentCount: segCount,
    segmentThicknessMm: thicknessMm,
  };
}

function buildSubstructureForArc(
  arcIndex: number,
  heightMm: number,
  ribRadiusMm: number,
  sweepDeg: number,
  straightSegmentsBeforeArcMm: number,
  totalShellPathLengthMm: number,
  ribSpacingMm: number,
  studSpacingMm: number,
  studWidthMm: number,
  layers: SkinDevelopmentResult['layers'],
  additionalArcs: readonly AdditionalCurveArcInput[] | undefined,
  straightBetweenArcsMm: number,
  isContinuousShell: boolean,
): { ribs: CurvedRibSpec[]; studs: VerticalSlottedStudSpec[] } {
  const ribs: CurvedRibSpec[] = [];
  const studs: VerticalSlottedStudSpec[] = [];

  const ribIntervals = Math.max(1, Math.ceil(heightMm / ribSpacingMm));
  for (let m = 0; m <= ribIntervals; m++) {
    ribs.push({
      ribId: `arc${arcIndex}-rib-${m}`,
      zMm: round2((m / ribIntervals) * heightMm),
      outerRadiusMm: round4(Math.max(0.5, ribRadiusMm)),
      role: 'HIDDEN_SUBSTRUCTURE',
      sheetNestable: true,
      materialCostExempt: false,
      edgeBands: {},
      finish: 'RAW',
    });
  }

  if (!isContinuousShell) {
    const thetaTotalRad = (sweepDeg * Math.PI) / 180;
    const ribArcLengthMm = round2(thetaTotalRad * Math.max(0.5, ribRadiusMm));
    const arcPositions: number[] = [];
    let s = 0;
    while (s < ribArcLengthMm - 1e-3) {
      arcPositions.push(s);
      s += studSpacingMm;
    }
    if (arcPositions.length === 0 || ribArcLengthMm - arcPositions[arcPositions.length - 1]! > 1e-3) {
      arcPositions.push(ribArcLengthMm);
    }

    for (let j = 0; j < arcPositions.length; j++) {
      const posMm = round2(arcPositions[j]!);
      const thetaRad = posMm / Math.max(0.5, ribRadiusMm);
      studs.push({
        studId: `arc${arcIndex}-stud-${j}`,
        thetaRad: round6(thetaRad),
        ribArcMm: posMm,
        arcPositionMm: posMm,
        widthMm: studWidthMm,
        heightMm: round2(heightMm),
        role: 'HIDDEN_SUBSTRUCTURE',
        sheetNestable: true,
        materialCostExempt: false,
        layerArcPositionsMm: layers.map(l => ({
          layerIndex: l.layerIndex,
          arcPositionMm: round2(thetaRad * l.neutralAxisRadiusMm),
        })),
      });
    }
    return { ribs, studs };
  }

  // Continuous shell: space studs uniformly across the entire developed shell path
  const firstLayerNeutralLen =
    (layers[0]?.rawDevelopedArcMm ?? 0) +
    (layers[0]?.straightStartMm ?? 0) +
    (layers[0]?.straightEndMm ?? 0) +
    straightBetweenArcsMm;
  const pathSpanMm = Math.max(totalShellPathLengthMm, firstLayerNeutralLen);
  const positions: number[] = [];
  let s = 0;
  while (s < pathSpanMm - 1e-3) {
    positions.push(s);
    s += studSpacingMm;
  }
  if (positions.length === 0 || pathSpanMm - positions[positions.length - 1]! > 1e-3) {
    positions.push(pathSpanMm);
  }

  const totalLayerLen0 = Math.max(1e-3, firstLayerNeutralLen);
  const hasMultiArc = Boolean(additionalArcs && additionalArcs.length > 0) || straightBetweenArcsMm > ZERO_TOL;
  const primaryTheta = (sweepDeg * Math.PI) / 180;

  for (let j = 0; j < positions.length; j++) {
    const posMm = round2(positions[j]!);
    const frac = Math.min(1, Math.max(0, posMm / Math.max(1e-3, pathSpanMm)));
    const thetaRad = hasMultiArc
      ? round6(frac * primaryTheta)
      : round6(Math.max(0, (posMm - straightSegmentsBeforeArcMm) / Math.max(0.5, ribRadiusMm)));

    studs.push({
      studId: `arc${arcIndex}-stud-${j}`,
      thetaRad,
      ribArcMm: posMm,
      arcPositionMm: posMm,
      widthMm: studWidthMm,
      heightMm: round2(heightMm),
      role: 'HIDDEN_SUBSTRUCTURE',
      sheetNestable: true,
      materialCostExempt: false,
      layerArcPositionsMm: layers.map(l => {
        const layerTotalDeveloped =
          (l.rawDevelopedArcMm ?? l.developedArcMm) +
          (l.straightStartMm ?? 0) +
          (l.straightEndMm ?? 0) +
          straightBetweenArcsMm;
        const scaledPos = hasMultiArc
          ? frac * layerTotalDeveloped
          : (posMm / totalLayerLen0) * layerTotalDeveloped;
        return {
          layerIndex: l.layerIndex,
          arcPositionMm: round2(scaledPos),
        };
      }),
    });
  }

  return { ribs, studs };
}

export function buildRectFilletedPlateContour(
  widthMm: number,
  depthMm: number,
  openBack: boolean,
  corners: RectFilletedSpec['corners'],
  insetMm: number,
  arcSteps = 12,
): { vertices: Point[]; curvedEdgeIndices: number[] } {
  const { tl, tr, bl, br } = corners;
  const xMin = insetMm;
  const xMax = widthMm - insetMm;
  const yMin = insetMm;
  const yMax = openBack ? depthMm : depthMm - insetMm;

  if (xMax <= xMin + ZERO_TOL || yMax <= yMin + ZERO_TOL) {
    return { vertices: [], curvedEdgeIndices: [] };
  }

  const pts: Array<{ pt: Point; isArcPoint: boolean }> = [];
  const push = (p: Point, isArcPoint = false) => {
    pts.push({ pt: { xMm: round4(p.xMm), yMm: round4(p.yMm) }, isArcPoint });
  };

  const effRadius = (c: CornerSpec): number =>
    c.kind === 'FILLET' ? Math.max(0, c.radiusMm - insetMm) : 0;

  const effChamfer = (c: CornerSpec): { dx: number; dy: number } => {
    if (c.kind !== 'CHAMFER') return { dx: 0, dy: 0 };
    const len = Math.hypot(c.dxMm, c.dyMm);
    if (len <= ZERO_TOL) return { dx: 0, dy: 0 };
    const dx = Math.max(0, c.dxMm - insetMm * (1 + (c.dxMm - len) / c.dyMm));
    const dy = Math.max(0, c.dyMm - insetMm * (1 + (c.dyMm - len) / c.dxMm));
    return { dx, dy };
  };

  const pushArc = (cxA: number, cyA: number, r: number, startDeg: number, endDeg: number) => {
    const arcPts = sampleArcPoints(cxA, cyA, r, startDeg, endDeg, arcSteps);
    for (let i = 0; i < arcPts.length; i++) {
      // Mark intermediate arc steps; segment between consecutive arc points is curved
      push(arcPts[i]!, i < arcPts.length - 1);
    }
  };

  if (openBack) {
    push({ xMm: xMin, yMm: yMax });
  } else if (bl.kind === 'FILLET' && effRadius(bl) > ZERO_TOL) {
    const r = effRadius(bl);
    pushArc(xMin + r, yMax - r, r, 90, 180);
  } else if (bl.kind === 'CHAMFER') {
    const ch = effChamfer(bl);
    push({ xMm: xMin + ch.dx, yMm: yMax });
    push({ xMm: xMin, yMm: yMax - ch.dy });
  } else {
    push({ xMm: xMin, yMm: yMax });
  }

  if (tl.kind === 'FILLET' && effRadius(tl) > ZERO_TOL) {
    const r = effRadius(tl);
    pushArc(xMin + r, yMin + r, r, 180, 270);
  } else if (tl.kind === 'CHAMFER') {
    const ch = effChamfer(tl);
    push({ xMm: xMin, yMm: yMin + ch.dy });
    push({ xMm: xMin + ch.dx, yMm: yMin });
  } else {
    push({ xMm: xMin, yMm: yMin });
  }

  if (tr.kind === 'FILLET' && effRadius(tr) > ZERO_TOL) {
    const r = effRadius(tr);
    pushArc(xMax - r, yMin + r, r, 270, 360);
  } else if (tr.kind === 'CHAMFER') {
    const ch = effChamfer(tr);
    push({ xMm: xMax - ch.dx, yMm: yMin });
    push({ xMm: xMax, yMm: yMin + ch.dy });
  } else {
    push({ xMm: xMax, yMm: yMin });
  }

  if (openBack) {
    push({ xMm: xMax, yMm: yMax });
  } else if (br.kind === 'FILLET' && effRadius(br) > ZERO_TOL) {
    const r = effRadius(br);
    pushArc(xMax - r, yMax - r, r, 0, 90);
  } else if (br.kind === 'CHAMFER') {
    const ch = effChamfer(br);
    push({ xMm: xMax, yMm: yMax - ch.dy });
    push({ xMm: xMax - ch.dx, yMm: yMax });
  } else {
    push({ xMm: xMax, yMm: yMax });
  }

  // Dedupe sequential points while preserving arc flags
  const deduped: Array<{ pt: Point; isArcPoint: boolean }> = [];
  for (const item of pts) {
    const prev = deduped[deduped.length - 1];
    if (!prev || Math.hypot(item.pt.xMm - prev.pt.xMm, item.pt.yMm - prev.pt.yMm) > 1e-3) {
      deduped.push(item);
    } else if (item.isArcPoint) {
      prev.isArcPoint = true;
    }
  }
  if (
    !openBack &&
    deduped.length > 2 &&
    Math.hypot(
      deduped[0]!.pt.xMm - deduped[deduped.length - 1]!.pt.xMm,
      deduped[0]!.pt.yMm - deduped[deduped.length - 1]!.pt.yMm,
    ) <= 1e-3
  ) {
    deduped.pop();
  }

  const curvedEdgeIndices: number[] = [];
  for (let i = 0; i < deduped.length; i++) {
    if (deduped[i]!.isArcPoint) curvedEdgeIndices.push(i);
  }
  return {
    vertices: deduped.map(d => d.pt),
    curvedEdgeIndices,
  };
}

function buildPolygonCrossSection(
  widthMm: number,
  depthMm: number,
  openBack: boolean,
  corners: RectFilletedSpec['corners'],
  insetMm: number,
  arcSteps: number,
): Point[] {
  const { tl, tr, bl, br } = corners;
  const xMin = insetMm;
  const xMax = widthMm - insetMm;
  const yMin = insetMm;
  const yMax = openBack ? depthMm : depthMm - insetMm;

  if (xMax <= xMin + ZERO_TOL || yMax <= yMin + ZERO_TOL) {
    return [];
  }

  const pts: Point[] = [];
  const push = (p: Point) => {
    pts.push({ xMm: round4(p.xMm), yMm: round4(p.yMm) });
  };

  const effRadius = (c: CornerSpec): number =>
    c.kind === 'FILLET' ? Math.max(0, c.radiusMm - insetMm) : 0;

  const effChamfer = (c: CornerSpec): { dx: number; dy: number } => {
    if (c.kind !== 'CHAMFER') return { dx: 0, dy: 0 };
    const len = Math.hypot(c.dxMm, c.dyMm);
    if (len <= ZERO_TOL) return { dx: 0, dy: 0 };
    const dx = Math.max(0, c.dxMm - insetMm * (1 + (c.dxMm - len) / c.dyMm));
    const dy = Math.max(0, c.dyMm - insetMm * (1 + (c.dyMm - len) / c.dxMm));
    return { dx, dy };
  };

  // Start at back-left (xMin, yMax) and walk CCW up Left -> tl -> Front -> tr -> Right -> br -> (Back -> bl)
  if (openBack) {
    push({ xMm: xMin, yMm: yMax });
  } else {
    if (bl.kind === 'FILLET') {
      const r = effRadius(bl);
      if (r > ZERO_TOL) {
        for (const p of sampleArcPoints(xMin + r, yMax - r, r, 90, 180, arcSteps)) push(p);
      } else {
        push({ xMm: xMin, yMm: yMax });
      }
    } else if (bl.kind === 'CHAMFER') {
      const ch = effChamfer(bl);
      push({ xMm: xMin + ch.dx, yMm: yMax });
      push({ xMm: xMin, yMm: yMax - ch.dy });
    } else {
      push({ xMm: xMin, yMm: yMax });
    }
  }

  // tl corner (at xMin, yMin): angle 180 -> 270
  if (tl.kind === 'FILLET') {
    const r = effRadius(tl);
    if (r > ZERO_TOL) {
      for (const p of sampleArcPoints(xMin + r, yMin + r, r, 180, 270, arcSteps)) push(p);
    } else {
      push({ xMm: xMin, yMm: yMin });
    }
  } else if (tl.kind === 'CHAMFER') {
    const ch = effChamfer(tl);
    push({ xMm: xMin, yMm: yMin + ch.dy });
    push({ xMm: xMin + ch.dx, yMm: yMin });
  } else {
    push({ xMm: xMin, yMm: yMin });
  }

  // tr corner (at xMax, yMin): angle 270 -> 360
  if (tr.kind === 'FILLET') {
    const r = effRadius(tr);
    if (r > ZERO_TOL) {
      for (const p of sampleArcPoints(xMax - r, yMin + r, r, 270, 360, arcSteps)) push(p);
    } else {
      push({ xMm: xMax, yMm: yMin });
    }
  } else if (tr.kind === 'CHAMFER') {
    const ch = effChamfer(tr);
    push({ xMm: xMax - ch.dx, yMm: yMin });
    push({ xMm: xMax, yMm: yMin + ch.dy });
  } else {
    push({ xMm: xMax, yMm: yMin });
  }

  // br corner (at xMax, yMax): angle 0 -> 90
  if (openBack) {
    push({ xMm: xMax, yMm: yMax });
  } else {
    if (br.kind === 'FILLET') {
      const r = effRadius(br);
      if (r > ZERO_TOL) {
        for (const p of sampleArcPoints(xMax - r, yMax - r, r, 0, 90, arcSteps)) push(p);
      } else {
        push({ xMm: xMax, yMm: yMax });
      }
    } else if (br.kind === 'CHAMFER') {
      const ch = effChamfer(br);
      push({ xMm: xMax, yMm: yMax - ch.dy });
      push({ xMm: xMax - ch.dx, yMm: yMax });
    } else {
      push({ xMm: xMax, yMm: yMax });
    }
  }

  return openBack ? pts : dedupePts(pts);
}

/**
 * Rectangle-first `RECT_FILLETED` column geometry & DFM solver.
 * Always emits geometric cross-section preview whenever corner setbacks do not overlap,
 * even when production method DFM is `BLOCKED`.
 */
export function solveRectFilleted(
  specInput: RectFilletedSpec,
  options: RectFilletedSolveOptions = {},
): RectFilletedSolveResult {
  const parsed = rectFilletedSpecSchema.safeParse(specInput);
  if (!parsed.success) {
    const raw = (specInput ?? {}) as Partial<RectFilletedSpec>;
    return {
      status: 'BLOCKED',
      issues: [{
        code: 'COLUMN_INVALID_SPEC',
        severity: 'BLOCKED',
        message: parsed.error.issues[0]?.message ?? 'Invalid RECT_FILLETED specification.',
        anchor: { field: 'spec' },
      }],
      kind: 'RECT_FILLETED',
      widthMm: raw.widthMm ?? 0,
      depthMm: raw.depthMm ?? 0,
      heightMm: raw.heightMm ?? 0,
      thicknessMm: raw.thicknessMm ?? 0,
      openBack: raw.openBack ?? true,
      shellMode: raw.shellMode ?? 'SEPARATE_PIECES',
      requestedMethod: raw.constructionMethod ?? 'AUTO',
      resolvedMethod: null,
      validAlternatives: [],
      corners: raw.corners ?? {
        tl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
        tr: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
        bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
        br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
      },
      semicircles: { front: false, back: false, left: false, right: false },
      straightLengthsMm: { front: 0, back: 0, left: 0, right: 0 },
      outerVertices: [],
      innerVertices: [],
      edges: [],
      flatStaves: [],
      curvedArcs: [],
      bulkheads: [],
      boundingDims: null,
      center2D: null,
      unrolledSpanMm: 0,
    };
  }

  const spec = parsed.data;
  const std = options.workshopStandards;
  const effectiveSpec: RectFilletedSpec = {
    ...spec,
    ...(options.materialId && !spec.materialId ? { materialId: options.materialId } : {}),
    ...(options.sheetId && !spec.sheetId ? { sheetId: options.sheetId } : {}),
  };

  const { widthMm, depthMm, heightMm, thicknessMm, openBack, corners, shellMode } = effectiveSpec;
  const { tl, tr, bl, br } = corners;
  const issues: DfmIssue[] = [];

  const sbTl = cornerSetback(tl);
  const sbTr = cornerSetback(tr);
  const sbBl = cornerSetback(bl);
  const sbBr = cornerSetback(br);

  // 1. Open-back back-corner invariant
  if (openBack && (bl.kind !== 'SHARP' || br.kind !== 'SHARP')) {
    issues.push({
      code: 'OPEN_BACK_CORNER_FILLET_INVALID',
      severity: 'BLOCKED',
      message: 'Open-back RECT_FILLETED column requires SHARP back corners (bl and br).',
      anchor: { ...(options.partId ? { partId: options.partId } : {}), field: 'corners' },
    });
  }

  // 2. Corner setback feasibility
  const setbackExceeds =
    sbTl.sx + sbTr.sx > widthMm + 1e-6 ||
    sbBl.sx + sbBr.sx > widthMm + 1e-6 ||
    sbTl.sy + sbBl.sy > depthMm + 1e-6 ||
    sbTr.sy + sbBr.sy > depthMm + 1e-6;

  if (setbackExceeds) {
    issues.push({
      code: 'FILLET_SUM_EXCEEDS_EDGE',
      severity: 'BLOCKED',
      message: 'Adjacent corner fillet/chamfer setbacks exceed rectangle edge length.',
      anchor: { ...(options.partId ? { partId: options.partId } : {}), field: 'corners' },
      suggestedFix: { action: 'reduce', field: 'corners' },
    });
  }

  // 3. Thickness collapse invariant
  const thicknessCollapsed =
    widthMm <= 2 * thicknessMm + 1e-6 ||
    (openBack ? depthMm <= thicknessMm + 1e-6 : depthMm <= 2 * thicknessMm + 1e-6);

  if (thicknessCollapsed) {
    issues.push({
      code: 'THICKNESS_COLLAPSE',
      severity: 'BLOCKED',
      message: `Wall thickness (${thicknessMm}mm) collapses the interior of ${widthMm}x${depthMm}mm column.`,
      anchor: { ...(options.partId ? { partId: options.partId } : {}), field: 'thicknessMm' },
      suggestedFix: { action: 'reduce', field: 'thicknessMm' },
    });
  }

  // 4. Semicircle detection (tolerant to 1e-3 mm)
  const frontSemi =
    tl.kind === 'FILLET' &&
    tr.kind === 'FILLET' &&
    Math.abs(tl.radiusMm - tr.radiusMm) <= ZERO_TOL &&
    Math.abs(tl.radiusMm - widthMm / 2) <= ZERO_TOL &&
    depthMm >= tl.radiusMm - ZERO_TOL;

  const backSemi =
    !openBack &&
    bl.kind === 'FILLET' &&
    br.kind === 'FILLET' &&
    Math.abs(bl.radiusMm - br.radiusMm) <= ZERO_TOL &&
    Math.abs(bl.radiusMm - widthMm / 2) <= ZERO_TOL &&
    depthMm >= bl.radiusMm - ZERO_TOL;

  const leftSemi =
    !openBack &&
    !frontSemi &&
    !backSemi &&
    tl.kind === 'FILLET' &&
    bl.kind === 'FILLET' &&
    Math.abs(tl.radiusMm - bl.radiusMm) <= ZERO_TOL &&
    Math.abs(tl.radiusMm - depthMm / 2) <= ZERO_TOL &&
    widthMm >= tl.radiusMm - ZERO_TOL;

  const rightSemi =
    !openBack &&
    !frontSemi &&
    !backSemi &&
    tr.kind === 'FILLET' &&
    br.kind === 'FILLET' &&
    Math.abs(tr.radiusMm - br.radiusMm) <= ZERO_TOL &&
    Math.abs(tr.radiusMm - depthMm / 2) <= ZERO_TOL &&
    widthMm >= tr.radiusMm - ZERO_TOL;

  const rawFrontFlat = Math.max(0, widthMm - sbTl.sx - sbTr.sx);
  const rawBackFlat = openBack ? 0 : Math.max(0, widthMm - sbBl.sx - sbBr.sx);
  const rawLeftStraight = Math.max(0, depthMm - sbTl.sy - sbBl.sy);
  const rawRightStraight = Math.max(0, depthMm - sbTr.sy - sbBr.sy);

  const frontFlatMm = rawFrontFlat <= ZERO_TOL ? 0 : round2(rawFrontFlat);
  const backFlatMm = rawBackFlat <= ZERO_TOL ? 0 : round2(rawBackFlat);
  const leftStraightMm = rawLeftStraight <= ZERO_TOL ? 0 : round2(rawLeftStraight);
  const rightStraightMm = rawRightStraight <= ZERO_TOL ? 0 : round2(rawRightStraight);

  // If setbacks exceed edges, geometry cannot be drawn cleanly without self-intersection
  if (setbackExceeds) {
    return {
      status: 'BLOCKED',
      issues,
      kind: 'RECT_FILLETED',
      widthMm: round2(widthMm),
      depthMm: round2(depthMm),
      heightMm: round2(heightMm),
      thicknessMm,
      openBack,
      shellMode,
      requestedMethod: effectiveSpec.constructionMethod,
      resolvedMethod: null,
      validAlternatives: [],
      corners,
      semicircles: { front: frontSemi, back: backSemi, left: leftSemi, right: rightSemi },
      straightLengthsMm: {
        front: frontFlatMm,
        back: backFlatMm,
        left: leftStraightMm,
        right: rightStraightMm,
      },
      outerVertices: [],
      innerVertices: [],
      edges: [],
      flatStaves: [],
      curvedArcs: [],
      bulkheads: [],
      boundingDims: { widthMm: round2(widthMm), depthMm: round2(depthMm), heightMm: round2(heightMm) },
      center2D: { xMm: round4(widthMm / 2), yMm: round4(depthMm / 2) },
      unrolledSpanMm: 0,
    };
  }

  // 5. Geometric Cross-Section Preview (ALWAYS emitted even if DFM method is BLOCKED)
  const arcSteps = options.arcSegmentCount ?? 12;
  const outerVertices = buildPolygonCrossSection(widthMm, depthMm, openBack, corners, 0, arcSteps);
  const innerVertices = thicknessCollapsed
    ? []
    : buildPolygonCrossSection(widthMm, depthMm, openBack, corners, thicknessMm, arcSteps);

  const cx = widthMm / 2;
  const cy = depthMm / 2;

  // 6. Bulkheads
  const shouldGenerateBulkheads = effectiveSpec.generateBulkheads ?? true;
  const spacingMm = effectiveSpec.bulkheadSpacingMm ?? options.bulkheadSpacingMm ?? std?.bulkheadSpacingMm ?? 500;
  const clearanceMm = effectiveSpec.bulkheadClearanceMm ?? options.bulkheadClearanceMm ?? std?.bulkheadClearanceMm ?? 0.5;
  const bulkheads: ColumnBulkheadSpec[] = [];

  if (shouldGenerateBulkheads && !thicknessCollapsed) {
    const bhInset = thicknessMm + clearanceMm;
    const bhWidth = widthMm - 2 * bhInset;
    const bhDepth = openBack ? depthMm - bhInset - clearanceMm : depthMm - 2 * bhInset;
    if (bhWidth <= ZERO_TOL || bhDepth <= ZERO_TOL) {
      issues.push({
        code: 'BULKHEAD_COLLAPSE',
        severity: 'BLOCKED',
        message: 'Interior bulkhead contour collapsed after wall thickness and clearance deduction.',
        anchor: { ...(options.partId ? { partId: options.partId } : {}), field: 'bulkheadClearanceMm' },
      });
    } else {
      const bhVertices = buildPolygonCrossSection(widthMm, depthMm, openBack, corners, bhInset, arcSteps);
      // For openBack bulkheads, inset back chord by clearanceMm
      const adjustedBhVertices = openBack
        ? bhVertices.map(v => (Math.abs(v.yMm - depthMm) <= 1e-3 ? { xMm: v.xMm, yMm: round4(depthMm - clearanceMm) } : v))
        : bhVertices;
      const xs = adjustedBhVertices.map(v => v.xMm);
      const ys = adjustedBhVertices.map(v => v.yMm);
      const rBhW = round2(Math.max(...xs) - Math.min(...xs));
      const rBhD = round2(Math.max(...ys) - Math.min(...ys));
      if (rBhW <= 0 || rBhD <= 0) {
        issues.push({
          code: 'BULKHEAD_COLLAPSE',
          severity: 'BLOCKED',
          message: 'Interior bulkhead span is non-positive after clearance deduction.',
          anchor: { ...(options.partId ? { partId: options.partId } : {}), field: 'bulkheadClearanceMm' },
        });
      } else {
        const intervals = Math.max(1, Math.ceil(heightMm / spacingMm));
        const minZ = options.bulkheadThicknessMm && options.bulkheadThicknessMm > 0
          ? options.bulkheadThicknessMm / 2
          : 0;
        const maxZ = options.bulkheadThicknessMm && options.bulkheadThicknessMm > 0
          ? Math.max(minZ, heightMm - options.bulkheadThicknessMm / 2)
          : heightMm;
        for (let m = 0; m <= intervals; m++) {
          const rawZ = (m / intervals) * heightMm;
          bulkheads.push({
            bulkheadId: `bulkhead-${m}`,
            zMm: round2(Math.min(maxZ, Math.max(minZ, rawZ))),
            role: 'HIDDEN_SUBSTRUCTURE',
            sheetNestable: true,
            materialCostExempt: false,
            vertices: adjustedBhVertices,
            widthMm: rBhW,
            depthMm: rBhD,
            ...(options.bulkheadThicknessMm ? { thicknessMm: options.bulkheadThicknessMm } : {}),
            clearanceMm,
            edgeBands: {},
            finish: 'RAW',
          });
        }
      }
    }
  }

  // 7. Collect active radii & validate construction method strictly against workshopStandards
  const activeRadiiMm: number[] = [];
  for (const c of [tl, tr, bl, br]) {
    if (c.kind === 'FILLET' && c.radiusMm > 0) {
      activeRadiiMm.push(c.radiusMm);
    }
  }

  const methodValidation = validateRectFilletedMethod({
    spec: effectiveSpec,
    activeRadiiMm,
    workshopStandards: std,
    priorIssues: issues,
    partId: options.partId,
  });
  const finalIssues = methodValidation.issues;
  const resolvedMethod = methodValidation.resolvedMethod;
  const validAlternatives = methodValidation.validAlternatives;

  // 8. Build flat staves (omitting zero-length <= 1e-3 segments) and curved arcs
  const flatStaves: RectFilletedFlatStave[] = [];
  const edges: RectFilletedEdge[] = [];
  const curvedArcs: RectFilletedCurvedArc[] = [];

  const mkFlatStave = (
    id: string,
    edgeIndex: number,
    width: number,
    start2D: Point,
    end2D: Point,
    normal2D: { x: number; y: number },
    defaultRole: ColumnFaceRole,
    leftBevelDeg = 0,
    rightBevelDeg = 0,
  ): RectFilletedFlatStave => {
    const override = effectiveSpec.staveOverrides?.[id];
    const role: ColumnFaceRole = override?.role ?? defaultRole;
    const effThick = override?.thicknessMm ?? thicknessMm;
    const effHeight = override?.heightMm ?? heightMm;
    const midX = (start2D.xMm + end2D.xMm) / 2 - (effThick / 2) * normal2D.x;
    const midY = (start2D.yMm + end2D.yMm) / 2 - (effThick / 2) * normal2D.y;
    const p3 = to3D(midX, midY, cx, cy);
    const nx3 = round4(normal2D.x);
    const nz3 = round4(-normal2D.y);
    const rotYRad = round6(Math.atan2(nx3, nz3));
    return {
      id,
      partKey: `stave-${id}`,
      faceId: id,
      edgeIndex,
      widthMm: round2(width),
      heightMm: round2(effHeight),
      thicknessMm: effThick,
      quantity: 1,
      role,
      leftBevelDeg,
      rightBevelDeg,
      startPoint2D: start2D,
      endPoint2D: end2D,
      position3D: { x: p3.x, y: round2(effHeight / 2), z: p3.z },
      normal3D: { x: nx3, y: 0, z: nz3 },
      rotYRad,
      sheetNestable: true,
      materialCostExempt: false,
      ...(override ? { specOverride: override } : {}),
    };
  };

  // Edge/segment list for flat faces when SEPARATE_PIECES or when no fillets exist
  const hasAnyFillet = activeRadiiMm.length > 0;
  const emitSeparateFlatStaves = shellMode === 'SEPARATE_PIECES' || !hasAnyFillet;

  let edgeIdx = 0;
  // Left wall (bl -> tl along -Y, outward normal (-1, 0))
  if (leftStraightMm > ZERO_TOL) {
    const start2D = { xMm: 0, yMm: depthMm - sbBl.sy };
    const end2D = { xMm: 0, yMm: sbTl.sy };
    edges.push({
      edgeIndex: edgeIdx,
      faceId: 'left',
      lengthMm: leftStraightMm,
      interiorAngleDeg: 90,
      edgeBevelDeg: 0,
      role: effectiveSpec.staveOverrides?.left?.role ?? 'VISIBLE_FACADE',
    });
    if (emitSeparateFlatStaves) {
      flatStaves.push(mkFlatStave('left', edgeIdx, leftStraightMm, start2D, end2D, { x: -1, y: 0 }, 'VISIBLE_FACADE'));
    }
    edgeIdx++;
  }

  // tl chamfer
  if (tl.kind === 'CHAMFER') {
    const len = round2(Math.hypot(tl.dxMm, tl.dyMm));
    if (len > ZERO_TOL) {
      const start2D = { xMm: 0, yMm: tl.dyMm };
      const end2D = { xMm: tl.dxMm, yMm: 0 };
      const ux = (end2D.xMm - start2D.xMm) / len;
      const uy = (end2D.yMm - start2D.yMm) / len;
      const leftBevel = round4((Math.atan2(tl.dxMm, tl.dyMm) * 90) / Math.PI);
      const rightBevel = round4((Math.atan2(tl.dyMm, tl.dxMm) * 90) / Math.PI);
      edges.push({ edgeIndex: edgeIdx, faceId: 'chamfer-tl', lengthMm: len, interiorAngleDeg: round4(180 - Math.max(leftBevel, rightBevel) * 2), edgeBevelDeg: Math.max(leftBevel, rightBevel), role: 'VISIBLE_FACADE' });
      if (emitSeparateFlatStaves) {
        flatStaves.push(mkFlatStave('chamfer-tl', edgeIdx, len, start2D, end2D, { x: uy, y: -ux }, 'VISIBLE_FACADE', leftBevel, rightBevel));
      }
      edgeIdx++;
    }
  }

  // Front wall (tl -> tr along +X, outward normal (0, -1))
  if (frontFlatMm > ZERO_TOL) {
    const start2D = { xMm: sbTl.sx, yMm: 0 };
    const end2D = { xMm: widthMm - sbTr.sx, yMm: 0 };
    edges.push({
      edgeIndex: edgeIdx,
      faceId: 'front',
      lengthMm: frontFlatMm,
      interiorAngleDeg: 90,
      edgeBevelDeg: 0,
      role: effectiveSpec.staveOverrides?.front?.role ?? 'VISIBLE_FACADE',
    });
    if (emitSeparateFlatStaves) {
      flatStaves.push(mkFlatStave('front', edgeIdx, frontFlatMm, start2D, end2D, { x: 0, y: -1 }, 'VISIBLE_FACADE'));
    }
    edgeIdx++;
  }

  // tr chamfer
  if (tr.kind === 'CHAMFER') {
    const len = round2(Math.hypot(tr.dxMm, tr.dyMm));
    if (len > ZERO_TOL) {
      const start2D = { xMm: widthMm - tr.dxMm, yMm: 0 };
      const end2D = { xMm: widthMm, yMm: tr.dyMm };
      const ux = (end2D.xMm - start2D.xMm) / len;
      const uy = (end2D.yMm - start2D.yMm) / len;
      const leftBevel = round4((Math.atan2(tr.dyMm, tr.dxMm) * 90) / Math.PI);
      const rightBevel = round4((Math.atan2(tr.dxMm, tr.dyMm) * 90) / Math.PI);
      edges.push({ edgeIndex: edgeIdx, faceId: 'chamfer-tr', lengthMm: len, interiorAngleDeg: round4(180 - Math.max(leftBevel, rightBevel) * 2), edgeBevelDeg: Math.max(leftBevel, rightBevel), role: 'VISIBLE_FACADE' });
      if (emitSeparateFlatStaves) {
        flatStaves.push(mkFlatStave('chamfer-tr', edgeIdx, len, start2D, end2D, { x: uy, y: -ux }, 'VISIBLE_FACADE', leftBevel, rightBevel));
      }
      edgeIdx++;
    }
  }

  // Right wall (tr -> br along +Y, outward normal (+1, 0))
  if (rightStraightMm > ZERO_TOL) {
    const start2D = { xMm: widthMm, yMm: sbTr.sy };
    const end2D = { xMm: widthMm, yMm: depthMm - sbBr.sy };
    edges.push({
      edgeIndex: edgeIdx,
      faceId: 'right',
      lengthMm: rightStraightMm,
      interiorAngleDeg: 90,
      edgeBevelDeg: 0,
      role: effectiveSpec.staveOverrides?.right?.role ?? 'VISIBLE_FACADE',
    });
    if (emitSeparateFlatStaves) {
      flatStaves.push(mkFlatStave('right', edgeIdx, rightStraightMm, start2D, end2D, { x: 1, y: 0 }, 'VISIBLE_FACADE'));
    }
    edgeIdx++;
  }

  // br chamfer
  if (!openBack && br.kind === 'CHAMFER') {
    const len = round2(Math.hypot(br.dxMm, br.dyMm));
    if (len > ZERO_TOL) {
      const start2D = { xMm: widthMm, yMm: depthMm - br.dyMm };
      const end2D = { xMm: widthMm - br.dxMm, yMm: depthMm };
      const ux = (end2D.xMm - start2D.xMm) / len;
      const uy = (end2D.yMm - start2D.yMm) / len;
      const leftBevel = round4((Math.atan2(br.dxMm, br.dyMm) * 90) / Math.PI);
      const rightBevel = round4((Math.atan2(br.dyMm, br.dxMm) * 90) / Math.PI);
      edges.push({ edgeIndex: edgeIdx, faceId: 'chamfer-br', lengthMm: len, interiorAngleDeg: round4(180 - Math.max(leftBevel, rightBevel) * 2), edgeBevelDeg: Math.max(leftBevel, rightBevel), role: 'VISIBLE_FACADE' });
      if (emitSeparateFlatStaves) {
        flatStaves.push(mkFlatStave('chamfer-br', edgeIdx, len, start2D, end2D, { x: uy, y: -ux }, 'VISIBLE_FACADE', leftBevel, rightBevel));
      }
      edgeIdx++;
    }
  }

  // Back wall (br -> bl along -X, outward normal (0, +1))
  if (!openBack && backFlatMm > ZERO_TOL) {
    const start2D = { xMm: widthMm - sbBr.sx, yMm: depthMm };
    const end2D = { xMm: sbBl.sx, yMm: depthMm };
    edges.push({
      edgeIndex: edgeIdx,
      faceId: 'back',
      lengthMm: backFlatMm,
      interiorAngleDeg: 90,
      edgeBevelDeg: 0,
      role: effectiveSpec.staveOverrides?.back?.role ?? 'VISIBLE_FACADE',
    });
    if (emitSeparateFlatStaves) {
      flatStaves.push(mkFlatStave('back', edgeIdx, backFlatMm, start2D, end2D, { x: 0, y: 1 }, 'VISIBLE_FACADE'));
    }
    edgeIdx++;
  }

  // bl chamfer
  if (!openBack && bl.kind === 'CHAMFER') {
    const len = round2(Math.hypot(bl.dxMm, bl.dyMm));
    if (len > ZERO_TOL) {
      const start2D = { xMm: bl.dxMm, yMm: depthMm };
      const end2D = { xMm: 0, yMm: depthMm - bl.dyMm };
      const ux = (end2D.xMm - start2D.xMm) / len;
      const uy = (end2D.yMm - start2D.yMm) / len;
      const leftBevel = round4((Math.atan2(bl.dyMm, bl.dxMm) * 90) / Math.PI);
      const rightBevel = round4((Math.atan2(bl.dxMm, bl.dyMm) * 90) / Math.PI);
      edges.push({ edgeIndex: edgeIdx, faceId: 'chamfer-bl', lengthMm: len, interiorAngleDeg: round4(180 - Math.max(leftBevel, rightBevel) * 2), edgeBevelDeg: Math.max(leftBevel, rightBevel), role: 'VISIBLE_FACADE' });
      if (emitSeparateFlatStaves) {
        flatStaves.push(mkFlatStave('chamfer-bl', edgeIdx, len, start2D, end2D, { x: uy, y: -ux }, 'VISIBLE_FACADE', leftBevel, rightBevel));
      }
      edgeIdx++;
    }
  }

  // 9. Build raw curved arc descriptors (merging exact 180° semicircles)
  interface RawArcDesc {
    arcId: string;
    cornerKeys: Array<'tl' | 'tr' | 'bl' | 'br'>;
    isSemicircle: boolean;
    radiusMm: number;
    sweepDeg: number;
    center2D: Point;
    startAngleDeg: number;
    endAngleDeg: number;
  }

  const rawArcs: RawArcDesc[] = [];
  const handled = new Set<'tl' | 'tr' | 'bl' | 'br'>();

  if (frontSemi) {
    handled.add('tl');
    handled.add('tr');
    const r = tl.radiusMm;
    rawArcs.push({
      arcId: 'front-semicircle',
      cornerKeys: ['tl', 'tr'],
      isSemicircle: true,
      radiusMm: r,
      sweepDeg: 180,
      center2D: { xMm: round4(widthMm / 2), yMm: round4(r) },
      startAngleDeg: 180,
      endAngleDeg: 360,
    });
  }
  if (backSemi) {
    handled.add('bl');
    handled.add('br');
    const r = bl.radiusMm;
    rawArcs.push({
      arcId: 'back-semicircle',
      cornerKeys: ['br', 'bl'],
      isSemicircle: true,
      radiusMm: r,
      sweepDeg: 180,
      center2D: { xMm: round4(widthMm / 2), yMm: round4(depthMm - r) },
      startAngleDeg: 0,
      endAngleDeg: 180,
    });
  }
  if (leftSemi) {
    handled.add('tl');
    handled.add('bl');
    const r = tl.radiusMm;
    rawArcs.push({
      arcId: 'left-semicircle',
      cornerKeys: ['bl', 'tl'],
      isSemicircle: true,
      radiusMm: r,
      sweepDeg: 180,
      center2D: { xMm: round4(r), yMm: round4(depthMm / 2) },
      startAngleDeg: 90,
      endAngleDeg: 270,
    });
  }
  if (rightSemi) {
    handled.add('tr');
    handled.add('br');
    const r = tr.radiusMm;
    rawArcs.push({
      arcId: 'right-semicircle',
      cornerKeys: ['tr', 'br'],
      isSemicircle: true,
      radiusMm: r,
      sweepDeg: 180,
      center2D: { xMm: round4(widthMm - r), yMm: round4(depthMm / 2) },
      startAngleDeg: 270,
      endAngleDeg: 450,
    });
  }

  if (!handled.has('tl') && tl.kind === 'FILLET') {
    rawArcs.push({
      arcId: 'corner-tl',
      cornerKeys: ['tl'],
      isSemicircle: false,
      radiusMm: tl.radiusMm,
      sweepDeg: 90,
      center2D: { xMm: round4(tl.radiusMm), yMm: round4(tl.radiusMm) },
      startAngleDeg: 180,
      endAngleDeg: 270,
    });
  }
  if (!handled.has('tr') && tr.kind === 'FILLET') {
    rawArcs.push({
      arcId: 'corner-tr',
      cornerKeys: ['tr'],
      isSemicircle: false,
      radiusMm: tr.radiusMm,
      sweepDeg: 90,
      center2D: { xMm: round4(widthMm - tr.radiusMm), yMm: round4(tr.radiusMm) },
      startAngleDeg: 270,
      endAngleDeg: 360,
    });
  }
  if (!openBack && !handled.has('br') && br.kind === 'FILLET') {
    rawArcs.push({
      arcId: 'corner-br',
      cornerKeys: ['br'],
      isSemicircle: false,
      radiusMm: br.radiusMm,
      sweepDeg: 90,
      center2D: { xMm: round4(widthMm - br.radiusMm), yMm: round4(depthMm - br.radiusMm) },
      startAngleDeg: 0,
      endAngleDeg: 90,
    });
  }
  if (!openBack && !handled.has('bl') && bl.kind === 'FILLET') {
    rawArcs.push({
      arcId: 'corner-bl',
      cornerKeys: ['bl'],
      isSemicircle: false,
      radiusMm: bl.radiusMm,
      sweepDeg: 90,
      center2D: { xMm: round4(bl.radiusMm), yMm: round4(depthMm - bl.radiusMm) },
      startAngleDeg: 90,
      endAngleDeg: 180,
    });
  }

  // 10. Develop skin layers & place seams
  const ribSpacingMm = options.ribSpacingMm ?? std?.ribSpacingMm ?? 400;
  const studSpacingMm = options.studSpacingMm ?? std?.studSpacingMm ?? 220;
  const stdStudWidthMm = options.standardStudWidthMm ?? std?.standardStudWidthMm ?? 18;
  const minEdgeBearingMm = options.minEdgeBearingMm ?? std?.minEdgeBearingMm ?? 18;
  const adhesiveMm = options.adhesiveMm ?? 0;
  const veneerMm = options.veneerMm ?? 0;
  const trimStartMm = options.trimAllowanceStartMm ?? 0;
  const trimEndMm = options.trimAllowanceEndMm ?? 0;

  const resolveUsefulSpanForLayer = (layerIdx: number): number | undefined => {
    if (options.maxSheetSpanMm !== undefined) return options.maxSheetSpanMm;
    if (std && (effectiveSpec.sheetId || effectiveSpec.materialId)) {
      const spanRes = resolveLayerUsefulSheetSpan(std, {
        sheetId: effectiveSpec.sheetId,
        materialId: effectiveSpec.materialId,
        partHeightMm: heightMm,
        curvatureDirection: 'CONVEX',
      });
      if (spanRes.ok) return spanRes.value.usefulSpanMm;
    }
    void layerIdx;
    return undefined;
  };

  if (rawArcs.length > 0 && shellMode === 'CONTINUOUS_SHELL') {
    const primary = rawArcs[0]!;
    const additionalArcs: AdditionalCurveArcInput[] = rawArcs.slice(1).map(a => ({
      finishedRadiusMm: a.radiusMm,
      sweepDeg: a.sweepDeg,
      curvatureDirection: 'CONVEX',
    }));

    // Leading straight = leftStraightMm, trailing straight = rightStraightMm, intermediate straight = frontFlatMm + backFlatMm
    const leadingStraightMm = leftStraightMm;
    const trailingStraightMm = rightStraightMm;
    const additionalStraightMm = round2(frontFlatMm + backFlatMm);
    const totalArcSweepDeg = rawArcs.reduce((s, a) => s + a.sweepDeg, 0);

    let skinDev: SkinDevelopmentResult | null = null;
    if (resolvedMethod) {
      const skin = buildSkinForMethod(
        resolvedMethod,
        thicknessMm,
        primary.sweepDeg,
        std,
        options.segmentedCount,
      );
      const attempt = developCurveSkin({
        finishedRadiusMm: primary.radiusMm,
        sweepDeg: primary.sweepDeg,
        curvatureDirection: 'CONVEX',
        skin,
        adhesiveMm,
        veneerMm,
        trimAllowanceStartMm: trimStartMm,
        trimAllowanceEndMm: trimEndMm,
        straightStartMm: leadingStraightMm,
        straightEndMm: trailingStraightMm,
        additionalStraightMm,
        ...(additionalArcs.length > 0 ? { additionalArcs } : {}),
      });
      if (attempt.status === 'OK') {
        skinDev = attempt;
      } else {
        // Keep preview valid even if thin-ply skin stack failed while DFM already flagged radius
        skinDev = attempt;
      }
    }

    const outerArcSum = rawArcs.reduce((s, a) => s + ((a.sweepDeg * Math.PI) / 180) * a.radiusMm, 0);
    const totalShellPathMm = round2(outerArcSum + leadingStraightMm + trailingStraightMm + additionalStraightMm);
    const ribRadius = skinDev?.status === 'OK' ? skinDev.ribRadiusMm : Math.max(0.5, primary.radiusMm - thicknessMm);
    const { ribs, studs } = buildSubstructureForArc(
      0,
      heightMm,
      ribRadius,
      primary.sweepDeg,
      leadingStraightMm,
      totalShellPathMm,
      ribSpacingMm,
      studSpacingMm,
      stdStudWidthMm,
      skinDev?.status === 'OK' ? skinDev.layers : [],
      additionalArcs,
      additionalStraightMm,
      true,
    );

    let seamPlacement: SeamPlacementResult | null = null;
    const usefulSpan = resolveUsefulSpanForLayer(0);
    if (skinDev?.status === 'OK' && usefulSpan !== undefined && skinDev.layers.length > 0) {
      const layerLimits: Record<number, LayerSeamLimit> = {};
      for (const l of skinDev.layers) {
        layerLimits[l.layerIndex] = { usefulSheetSpanMm: usefulSpan };
      }
      seamPlacement = placeCurveSeams({
        partId: options.partId ?? 'rect-filleted-shell',
        arcIndex: 0,
        layers: skinDev.layers,
        studs,
        layerSheetLimits: layerLimits,
        policy: std?.seams ?? { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
        standardStudWidthMm: stdStudWidthMm,
        minEdgeBearingMm,
        useShellArcPositions: additionalArcs.length > 0 || additionalStraightMm > ZERO_TOL || leadingStraightMm > ZERO_TOL || trailingStraightMm > ZERO_TOL,
      });
      if (seamPlacement.status === 'BLOCKED') {
        for (const iss of seamPlacement.issues) {
          if (!finalIssues.some(existing => existing.code === iss.code)) {
            finalIssues.push(iss);
          }
        }
      }
    }

    const midDeg = (primary.startAngleDeg + primary.endAngleDeg) / 2;
    const midRad = (midDeg * Math.PI) / 180;
    const midX = primary.center2D.xMm + primary.radiusMm * Math.cos(midRad);
    const midY = primary.center2D.yMm + primary.radiusMm * Math.sin(midRad);
    const nx2 = Math.cos(midRad);
    const ny2 = Math.sin(midRad);
    const p3 = to3D(midX - (thicknessMm / 2) * nx2, midY - (thicknessMm / 2) * ny2, cx, cy);
    const nx3 = round4(nx2);
    const nz3 = round4(-ny2);

    curvedArcs.push({
      arcIndex: 0,
      arcId: rawArcs.length === 1 && primary.isSemicircle ? primary.arcId : 'continuous-shell',
      cornerKeys: rawArcs.flatMap(a => a.cornerKeys),
      isSemicircle: rawArcs.length === 1 && primary.isSemicircle,
      method: resolvedMethod,
      finishedRadiusMm: primary.radiusMm,
      sweepDeg: rawArcs.length === 1 ? primary.sweepDeg : totalArcSweepDeg,
      leadingStraightMm,
      trailingStraightMm,
      additionalStraightMm,
      center2D: primary.center2D,
      startAngleDeg: primary.startAngleDeg,
      endAngleDeg: primary.endAngleDeg,
      position3D: { x: p3.x, y: round2(heightMm / 2), z: p3.z },
      normal3D: { x: nx3, y: 0, z: nz3 },
      rotYRad: round6(Math.atan2(nx3, nz3)),
      developedWidthMm: skinDev?.status === 'OK' && skinDev.layers[0]
        ? skinDev.layers[0].totalDevelopedLengthMm
        : totalShellPathMm,
      skinDevelopment: skinDev,
      seamPlacement,
      ribs,
      studs,
    });
  } else {
    // SEPARATE_PIECES: each corner/semicircle arc solved independently with 0 mm tangents
    for (let aIdx = 0; aIdx < rawArcs.length; aIdx++) {
      const arc = rawArcs[aIdx]!;
      let skinDev: SkinDevelopmentResult | null = null;
      if (resolvedMethod) {
        const skin = buildSkinForMethod(
          resolvedMethod,
          thicknessMm,
          arc.sweepDeg,
          std,
          options.segmentedCount,
        );
        skinDev = developCurveSkin({
          finishedRadiusMm: arc.radiusMm,
          sweepDeg: arc.sweepDeg,
          curvatureDirection: 'CONVEX',
          skin,
          adhesiveMm,
          veneerMm,
          trimAllowanceStartMm: trimStartMm,
          trimAllowanceEndMm: trimEndMm,
          straightStartMm: 0,
          straightEndMm: 0,
        });
      }

      const outerArcMm = round2(((arc.sweepDeg * Math.PI) / 180) * arc.radiusMm);
      const ribRadius = skinDev?.status === 'OK' ? skinDev.ribRadiusMm : Math.max(0.5, arc.radiusMm - thicknessMm);
      const { ribs, studs } = buildSubstructureForArc(
        aIdx,
        heightMm,
        ribRadius,
        arc.sweepDeg,
        0,
        outerArcMm,
        ribSpacingMm,
        studSpacingMm,
        stdStudWidthMm,
        skinDev?.status === 'OK' ? skinDev.layers : [],
        undefined,
        0,
        false,
      );

      let seamPlacement: SeamPlacementResult | null = null;
      const usefulSpan = resolveUsefulSpanForLayer(0);
      if (skinDev?.status === 'OK' && usefulSpan !== undefined && skinDev.layers.length > 0) {
        const layerLimits: Record<number, LayerSeamLimit> = {};
        for (const l of skinDev.layers) {
          layerLimits[l.layerIndex] = { usefulSheetSpanMm: usefulSpan };
        }
        seamPlacement = placeCurveSeams({
          partId: options.partId ?? `rect-filleted-${arc.arcId}`,
          arcIndex: aIdx,
          layers: skinDev.layers,
          studs,
          layerSheetLimits: layerLimits,
          policy: std?.seams ?? { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
          standardStudWidthMm: stdStudWidthMm,
          minEdgeBearingMm,
        });
        if (seamPlacement.status === 'BLOCKED') {
          for (const iss of seamPlacement.issues) {
            if (!finalIssues.some(existing => existing.code === iss.code)) {
              finalIssues.push(iss);
            }
          }
        }
      }

      const midDeg = (arc.startAngleDeg + arc.endAngleDeg) / 2;
      const midRad = (midDeg * Math.PI) / 180;
      const midX = arc.center2D.xMm + arc.radiusMm * Math.cos(midRad);
      const midY = arc.center2D.yMm + arc.radiusMm * Math.sin(midRad);
      const nx2 = Math.cos(midRad);
      const ny2 = Math.sin(midRad);
      const p3 = to3D(midX - (thicknessMm / 2) * nx2, midY - (thicknessMm / 2) * ny2, cx, cy);
      const nx3 = round4(nx2);
      const nz3 = round4(-ny2);

      curvedArcs.push({
        arcIndex: aIdx,
        arcId: arc.arcId,
        cornerKeys: arc.cornerKeys,
        isSemicircle: arc.isSemicircle,
        method: resolvedMethod,
        finishedRadiusMm: arc.radiusMm,
        sweepDeg: arc.sweepDeg,
        leadingStraightMm: 0,
        trailingStraightMm: 0,
        additionalStraightMm: 0,
        center2D: arc.center2D,
        startAngleDeg: arc.startAngleDeg,
        endAngleDeg: arc.endAngleDeg,
        position3D: { x: p3.x, y: round2(heightMm / 2), z: p3.z },
        normal3D: { x: nx3, y: 0, z: nz3 },
        rotYRad: round6(Math.atan2(nx3, nz3)),
        developedWidthMm: skinDev?.status === 'OK' && skinDev.layers[0]
          ? skinDev.layers[0].totalDevelopedLengthMm
          : outerArcMm,
        skinDevelopment: skinDev,
        seamPlacement,
        ribs,
        studs,
      });
    }
  }

  // Record curved arcs in edges list too so columnGeometries snapshot always has >=1 edge even for pure semicircle
  for (const arc of curvedArcs) {
    edges.push({
      edgeIndex: edgeIdx++,
      faceId: arc.arcId,
      lengthMm: Math.max(1, round2(arc.developedWidthMm)),
      interiorAngleDeg: 180 - arc.sweepDeg,
      edgeBevelDeg: 0,
      role: 'VISIBLE_FACADE',
    });
  }

  const flatSpan = flatStaves.reduce((sum, s) => sum + s.widthMm, 0);
  const arcSpan = curvedArcs.reduce((sum, a) => sum + a.developedWidthMm, 0);
  const unrolledSpanMm = round2(flatSpan + arcSpan);

  const status: DfmStatus = finalIssues.some(i => i.severity === 'BLOCKED')
    ? 'BLOCKED'
    : finalIssues.length > 0
      ? 'WARNING'
      : 'OK';

  return {
    status,
    issues: finalIssues,
    kind: 'RECT_FILLETED',
    widthMm: round2(widthMm),
    depthMm: round2(depthMm),
    heightMm: round2(heightMm),
    thicknessMm,
    openBack,
    shellMode,
    requestedMethod: effectiveSpec.constructionMethod,
    resolvedMethod,
    validAlternatives,
    corners,
    semicircles: {
      front: frontSemi,
      back: backSemi,
      left: leftSemi,
      right: rightSemi,
    },
    straightLengthsMm: {
      front: frontFlatMm,
      back: backFlatMm,
      left: leftStraightMm,
      right: rightStraightMm,
    },
    outerVertices,
    innerVertices,
    edges,
    flatStaves,
    curvedArcs,
    bulkheads,
    boundingDims: {
      widthMm: round2(widthMm),
      depthMm: round2(depthMm),
      heightMm: round2(heightMm),
    },
    center2D: { xMm: round4(cx), yMm: round4(cy) },
    unrolledSpanMm,
  };
}
