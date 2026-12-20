import { z } from 'zod';
import { type EdgeCode, pointSchema } from '../../validation/geometry-validation.js';
type Point = z.infer<typeof pointSchema>;
import type { DfmIssue } from '../../validation/dfm.js';
import type { WorkshopStandards } from '../../workshop-standards/index.js';
import type { ColumnFaceRole } from '../face-canvas.js';
import type { ColumnBulkheadSpec } from '../composite-column.js';
import {
  type ColumnChainSpec,
  type ColumnChainSpecInput,
  columnChainSpecSchema,
  type ColumnForm,
  type DimensionBasis,
  type RectFilletedSpec,
  type StaveSpec,
  type WidthDistribution,
} from './column-schema.js';
import { solveStaveDimensions } from './dimension-solver.js';
import { type BevelOrientation, solveColumnJoints } from './joint-solver.js';
import { solveStaveChain } from './stave-chain.js';
import { validateColumnChain } from './column-validation.js';
import {
  type RectFilletedSolveOptions,
  type RectFilletedSolveResult,
  solveRectFilleted,
} from './fillet-solver.js';

export interface ColumnSolverOptions {
  bulkheadSpacingMm?: number;
  bulkheadClearanceMm?: number;
  bulkheadThicknessMm?: number;
  closureGapThresholdMm?: number;
  pressOversizePerSideMm?: number;
  cncTrimOversizePerSideMm?: number;
  workshopStandards?: WorkshopStandards;
  sheetId?: string;
  cncBedId?: string;
}

export interface SolvedStaveResult {
  id: string;
  partKey: string;
  label?: string;
  index: number;
  quantity: 1;
  role: ColumnFaceRole;
  finishedWidthMm: number;
  rawCutWidthMm: number;
  cutWidthWithOversizeMm: number;
  heightMm: number;
  thicknessMm: number;
  leftBevelDeg: number;
  rightBevelDeg: number;
  topBevelDeg: number;
  bottomBevelDeg: number;
  leftBevelOrientation: BevelOrientation;
  rightBevelOrientation: BevelOrientation;
  bevelOrientation: BevelOrientation;
  edgeBevelsDeg: Partial<Record<EdgeCode, number>>;
  leftExtensionMm: number;
  rightExtensionMm: number;
  headingDeg: number;
  startPoint2D: Point;
  endPoint2D: Point;
  outerMidpoint2D: Point;
  boardCenter2D: Point;
  tangent2D: { x: number; y: number };
  normal2D: { x: number; y: number };
  boardWidth3DMm: number;
  position3D: { x: number; y: number; z: number };
  normal3D: { x: number; y: number; z: number };
  rotYRad: number;
  spec: StaveSpec;
}

export interface SolvedColumnChainEdge {
  edgeIndex: number;
  faceId: string;
  lengthMm: number;
  interiorAngleDeg?: number;
  edgeBevelDeg: number;
  role: ColumnFaceRole;
}

export interface SolvedColumnChainResult {
  status: 'OK' | 'WARNING';
  issues: DfmIssue[];
  kind: ColumnChainSpec['kind'];
  axisOrientation?: 'VERTICAL' | 'HORIZONTAL';
  dimensionBasis: DimensionBasis;
  widthDistribution: WidthDistribution;
  form?: ColumnForm;
  heightMm: number;
  isClosedLoop: boolean;
  outerVertices: Point[];
  innerVertices: Point[];
  boundingDims: { widthMm: number; depthMm: number; heightMm: number };
  fullBoundingDims: { widthMm: number; depthMm: number; heightMm: number };
  center2D: Point;
  unrolledSpanMm: number;
  closureGapMm: number;
  staves: SolvedStaveResult[];
  edges: SolvedColumnChainEdge[];
  bulkheads: ColumnBulkheadSpec[];
}

export interface BlockedColumnChainResult {
  status: 'BLOCKED';
  issues: DfmIssue[];
  kind: ColumnChainSpec['kind'];
  outerVertices: [];
  innerVertices: [];
  boundingDims: null;
  staves: [];
  edges: [];
  bulkheads: [];
}

export type ColumnChainSolveResult = SolvedColumnChainResult | BlockedColumnChainResult;

function blockedResult(
  kind: ColumnChainSpec['kind'],
  issues: DfmIssue[],
): BlockedColumnChainResult {
  return {
    status: 'BLOCKED',
    issues,
    kind,
    outerVertices: [],
    innerVertices: [],
    boundingDims: null,
    staves: [],
    edges: [],
    bulkheads: [],
  };
}

export function solveRedesignedColumn(
  specInput: ColumnChainSpecInput | ColumnChainSpec,
  options?: ColumnSolverOptions,
): ColumnChainSolveResult;
export function solveRedesignedColumn(
  specInput: RectFilletedSpec,
  options?: RectFilletedSolveOptions,
): RectFilletedSolveResult;
export function solveRedesignedColumn(
  specInput: ColumnChainSpecInput | ColumnChainSpec | RectFilletedSpec,
  options: ColumnSolverOptions & RectFilletedSolveOptions = {},
): ColumnChainSolveResult | RectFilletedSolveResult {
  if (specInput && typeof specInput === 'object' && specInput.kind === 'RECT_FILLETED') {
    return solveRectFilleted(specInput, options);
  }
  const fallbackKind: ColumnChainSpec['kind'] =
    specInput && typeof specInput === 'object' && specInput.kind === 'COMPOSITE_STRIPS'
      ? 'COMPOSITE_STRIPS'
      : 'STAVE_CHAIN';

  const parsed = columnChainSpecSchema.safeParse(specInput);
  if (!parsed.success) {
    return blockedResult(fallbackKind, [{
      code: 'COLUMN_INVALID_SPEC',
      severity: 'BLOCKED',
      message: parsed.error.issues[0]?.message ?? 'Invalid column chain specification.',
      anchor: { field: 'spec' },
    }]);
  }

  const spec = parsed.data;
  const dimRes = solveStaveDimensions(spec, {
    pressOversizePerSideMm: options.pressOversizePerSideMm,
    cncTrimOversizePerSideMm: options.cncTrimOversizePerSideMm,
  });
  if (dimRes.status === 'BLOCKED') {
    return blockedResult(spec.kind, dimRes.issues);
  }

  const jointRes = solveColumnJoints(spec, dimRes.staves);
  if (jointRes.status === 'BLOCKED') {
    return blockedResult(spec.kind, [...dimRes.issues, ...jointRes.issues]);
  }

  const chainRes = solveStaveChain(spec, dimRes.staves, jointRes.joints, {
    bulkheadSpacingMm: options.bulkheadSpacingMm ?? options.workshopStandards?.bulkheadSpacingMm,
    bulkheadClearanceMm: options.bulkheadClearanceMm ?? options.workshopStandards?.bulkheadClearanceMm,
    bulkheadThicknessMm: options.bulkheadThicknessMm,
    closureGapThresholdMm: options.closureGapThresholdMm,
  });
  if (chainRes.status === 'BLOCKED') {
    return blockedResult(spec.kind, [...dimRes.issues, ...jointRes.issues, ...chainRes.issues]);
  }

  const validation = validateColumnChain({
    spec,
    dimensions: dimRes.staves,
    joints: jointRes.joints,
    chain: chainRes,
    priorIssues: [...dimRes.issues, ...jointRes.issues, ...chainRes.issues],
    workshopStandards: options.workshopStandards,
    sheetId: options.sheetId,
    cncBedId: options.cncBedId,
  });
  if (validation.status === 'BLOCKED') {
    return blockedResult(spec.kind, validation.issues);
  }

  const staves: SolvedStaveResult[] = spec.staves.map((staveSpec, i) => {
    const dim = dimRes.staves[i]!;
    const joint = jointRes.joints[i]!;
    const seg = chainRes.segments[i]!;

    return {
      id: staveSpec.id,
      partKey: staveSpec.id,
      ...(staveSpec.label ? { label: staveSpec.label } : {}),
      index: i,
      quantity: 1,
      role: staveSpec.role,
      finishedWidthMm: seg.finishedWidthMm,
      rawCutWidthMm: dim.rawCutWidthMm,
      cutWidthWithOversizeMm: dim.cutWidthWithOversizeMm,
      heightMm: seg.heightMm,
      thicknessMm: seg.thicknessMm,
      leftBevelDeg: joint.leftBevelDeg,
      rightBevelDeg: joint.rightBevelDeg,
      topBevelDeg: joint.topBevelDeg,
      bottomBevelDeg: joint.bottomBevelDeg,
      leftBevelOrientation: joint.leftBevelOrientation,
      rightBevelOrientation: joint.rightBevelOrientation,
      bevelOrientation: joint.bevelOrientation,
      edgeBevelsDeg: joint.edgeBevelsDeg,
      leftExtensionMm: dim.leftExtensionMm,
      rightExtensionMm: dim.rightExtensionMm,
      headingDeg: seg.headingDeg,
      startPoint2D: seg.startPoint2D,
      endPoint2D: seg.endPoint2D,
      outerMidpoint2D: seg.outerMidpoint2D,
      boardCenter2D: seg.boardCenter2D,
      tangent2D: seg.tangent2D,
      normal2D: seg.normal2D,
      boardWidth3DMm: seg.boardWidth3DMm,
      position3D: seg.position3D,
      normal3D: seg.normal3D,
      rotYRad: seg.rotYRad,
      spec: staveSpec,
    };
  });

  const edges: SolvedColumnChainEdge[] = staves.map((st, i) => {
    const joint = jointRes.joints[i]!;
    return {
      edgeIndex: i,
      faceId: st.id,
      lengthMm: st.finishedWidthMm,
      ...(joint.leftInteriorAngleDeg !== null
        ? { interiorAngleDeg: joint.leftInteriorAngleDeg }
        : {}),
      edgeBevelDeg: Math.max(st.leftBevelDeg, st.rightBevelDeg),
      role: st.role,
    };
  });

  return {
    status: validation.status === 'WARNING' ? 'WARNING' : 'OK',
    issues: validation.issues,
    kind: spec.kind,
    ...(spec.axisOrientation ? { axisOrientation: spec.axisOrientation } : {}),
    dimensionBasis: spec.dimensionBasis,
    widthDistribution: spec.widthDistribution,
    ...(spec.form ? { form: spec.form } : {}),
    heightMm: chainRes.heightMm,
    isClosedLoop: chainRes.isClosedLoop,
    outerVertices: chainRes.outerVertices,
    innerVertices: chainRes.innerVertices,
    boundingDims: chainRes.boundingDims,
    fullBoundingDims: chainRes.fullBoundingDims,
    center2D: chainRes.center2D,
    unrolledSpanMm: chainRes.unrolledSpanMm,
    closureGapMm: chainRes.closureGapMm,
    staves,
    edges,
    bulkheads: chainRes.bulkheads,
  };
}
