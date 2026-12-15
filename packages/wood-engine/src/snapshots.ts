import { z } from 'zod';
import { approvedPartsSnapshotSchema } from './manufacturing/assembly.js';
import { workshopStandardsSchema } from './workshop-standards/index.js';
import { identifier, nonNegativeMm, pointSchema, positiveMm } from './validation/geometry-validation.js';
import { dfmResultSchema } from './validation/dfm.js';
import { columnFaceRoleSchema, faceProfileSchema, zoneLockModeSchema } from './geometry/face-canvas.js';
import { cornerSpecSchema, curveConstructionMethodSchema } from './geometry/column/column-schema.js';
import { columnHeightModeSchema, polygonEdgeSpecSchema } from './geometry/column/column-plates.js';
import { concreteCurveMethodSchema } from './workshop-standards/index.js';
import { materialRoleSchema } from './offcut-matching/index.js';
import { routeSchema } from './routing/index.js';
import { assemblyPlacement3DSchema } from './manufacturing/assembly-placement-3d.js';

export const engineVersion = '0.1.0';
export const schemaVersion = 3;
export const SUPPORTED_SCHEMA_VERSIONS = [3] as const;

const resolvedFrameRectSchema = z.strictObject({
  xMm: z.number(),
  yMm: z.number(),
  widthMm: positiveMm,
  heightMm: positiveMm,
});

const resolvedDividerSchema = z.strictObject({
  axis: z.enum(['HORIZONTAL', 'VERTICAL']),
  xMm: z.number(),
  yMm: z.number(),
  widthMm: nonNegativeMm,
  heightMm: nonNegativeMm,
});

const resolvedZoneBase = z.strictObject({
  id: identifier,
  profile: faceProfileSchema,
  xMm: z.number(),
  yMm: z.number(),
  widthMm: positiveMm,
  heightMm: positiveMm,
  lockMode: zoneLockModeSchema,
  depthMm: nonNegativeMm.optional(),
});

export type ResolvedFaceZone = z.infer<typeof resolvedZoneBase> & { zones?: ResolvedFaceZone[] };
export const resolvedFaceZoneSchema: z.ZodType<ResolvedFaceZone> = resolvedZoneBase.extend({
  zones: z.lazy(() => z.array(resolvedFaceZoneSchema).min(1)).optional(),
});

export const resolvedFaceCanvasSchema = z.strictObject({
  faceId: identifier,
  faceWidthMm: positiveMm,
  faceHeightMm: positiveMm,
  innerFrame: resolvedFrameRectSchema,
  dividers: z.array(resolvedDividerSchema),
  zones: z.array(resolvedFaceZoneSchema),
  datumAlign: z.strictObject({
    datumId: identifier,
    axis: z.enum(['X', 'Y']),
    offsetMm: z.number(),
  }).optional(),
  partId: identifier.optional(),
  studioRowId: identifier.optional(),
  materialId: identifier.optional(),
  finish: z.string().trim().min(1).optional(),
  grainDirection: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE']).optional(),
  bookmatchGroup: identifier.optional(),
  grainSequence: z.int().nonnegative().optional(),
  cncOps: z.array(z.record(z.string(), z.unknown())).optional(),
  route: routeSchema.optional(),
});
export type ResolvedFaceCanvas = z.infer<typeof resolvedFaceCanvasSchema>;

const curveLayerSnapshotSchema = z.strictObject({
  layerIndex: z.int().nonnegative(),
  role: materialRoleSchema,
  thicknessMm: positiveMm,
  neutralAxisRadiusMm: positiveMm,
  rawDevelopedArcMm: positiveMm.optional(),
  developedArcMm: positiveMm,
  straightStartMm: nonNegativeMm.optional(),
  straightEndMm: nonNegativeMm.optional(),
  trimAllowanceStartMm: nonNegativeMm.optional(),
  trimAllowanceEndMm: nonNegativeMm.optional(),
  rawCutLengthMm: positiveMm.optional(),
  cutLengthMm: positiveMm,
  bookmatchGroup: identifier.optional(),
  grainSequence: z.int().nonnegative().optional(),
});

const curveKerfSnapshotSchema = z.strictObject({
  grooveDepthMm: positiveMm,
  kerfWidthMm: positiveMm,
  groovePitchMm: positiveMm,
  grooveCount: z.int().positive(),
  grooveXCoordsMm: z.array(nonNegativeMm),
  remainingSkinMm: positiveMm,
});

const segmentedStaveSnapshotSchema = z.strictObject({
  staveIndex: z.int().nonnegative(),
  partKey: identifier,
  assemblySequenceIndex: z.int().nonnegative(),
  rawOuterStaveWidthMm: positiveMm.optional(),
  rawInnerStaveWidthMm: positiveMm.optional(),
  outerStaveWidthMm: positiveMm,
  innerStaveWidthMm: positiveMm,
  rawCutBlankWidthMm: positiveMm,
  leftBevelDeg: z.number().min(0).lt(90),
  rightBevelDeg: z.number().min(0).lt(90),
  grainDirection: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE']),
});

const curveSegmentedSnapshotSchema = z.strictObject({
  segmentCount: z.int().min(2),
  segmentThicknessMm: positiveMm,
  miterAngleDeg: z.number().positive(),
  outerStaveWidthMm: positiveMm,
  innerStaveWidthMm: positiveMm,
  miterTrimAllowanceMm: nonNegativeMm.optional(),
  staves: z.array(segmentedStaveSnapshotSchema).optional(),
  vertices: z.array(pointSchema),
});

const curveRibSnapshotSchema = z.strictObject({
  ribId: identifier,
  zMm: nonNegativeMm,
  outerRadiusMm: positiveMm,
  role: z.literal('HIDDEN_SUBSTRUCTURE'),
  sheetNestable: z.literal(true),
});

const curveStudSnapshotSchema = z.strictObject({
  studId: identifier,
  thetaRad: z.number(),
  arcPositionMm: nonNegativeMm,
  widthMm: positiveMm,
  role: z.literal('HIDDEN_SUBSTRUCTURE'),
  sheetNestable: z.literal(true),
});

export const solvedCurveArcSnapshotSchema = z.strictObject({
  arcIndex: z.int().nonnegative(),
  method: z.enum([
    'SOLID_MACHINED',
    'SOLID_LAMINATED',
    '5+3',
    '3+3+3',
    'Kerf 16+3',
    'SEGMENTED_FACETED',
  ]),
  curvatureDirection: z.enum(['CONCAVE', 'CONVEX']),
  finishedRadiusMm: positiveMm,
  sweepDeg: z.number().positive().max(360),
  ribRadiusMm: positiveMm.optional(),
  leadingStraightMm: nonNegativeMm.optional(),
  trailingStraightMm: nonNegativeMm.optional(),
  trimAllowanceStartMm: nonNegativeMm.optional(),
  trimAllowanceEndMm: nonNegativeMm.optional(),
  grainDirection: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE']).optional(),
  layers: z.array(curveLayerSnapshotSchema),
  kerf: curveKerfSnapshotSchema.optional(),
  segmented: curveSegmentedSnapshotSchema.optional(),
  ribs: z.array(curveRibSnapshotSchema).optional(),
  studs: z.array(curveStudSnapshotSchema).optional(),
});

export const columnGeometrySnapshotSchema = z.strictObject({
  partId: identifier,
  kind: z.enum(['REGULAR', 'RECT_CHAMFERED', 'RECT_FILLETED', 'CUSTOM_POLYGON', 'COMPOSITE_STRIPS']),
  heightMm: positiveMm,
  heightMode: columnHeightModeSchema.optional(),
  staveBottomYMm: nonNegativeMm.optional(),
  outerVertices: z.array(pointSchema),
  innerVertices: z.array(pointSchema).optional(),
  edges: z.array(z.strictObject({
    edgeIndex: z.int().nonnegative(),
    faceId: identifier.optional(),
    lengthMm: positiveMm,
    interiorAngleDeg: z.number().optional(),
    edgeBevelDeg: z.number(),
    role: columnFaceRoleSchema.optional(),
  })),
  bulkheads: z.array(z.strictObject({
    bulkheadId: identifier,
    partId: identifier.optional(),
    plateKind: z.enum(['BULKHEAD', 'TOP_CAP', 'BOTTOM_CAP']).optional(),
    fitMode: z.enum(['INSET', 'OVERLAY']).optional(),
    zMm: nonNegativeMm,
    role: materialRoleSchema,
    sheetNestable: z.literal(true),
    materialCostExempt: z.literal(false),
    vertices: z.array(pointSchema).optional(),
    widthMm: positiveMm.optional(),
    depthMm: positiveMm.optional(),
    thicknessMm: positiveMm.optional(),
    overhangMm: nonNegativeMm.optional(),
    materialId: identifier.optional(),
    materialType: z.string().optional(),
    finish: z.string().optional(),
    allowOffcut: z.boolean().optional(),
    polygonEdgeSpecs: z.array(polygonEdgeSpecSchema).optional(),
    totalEdgeBandLengthMm: nonNegativeMm.optional(),
    clearanceMm: nonNegativeMm,
  })),
  openBack: z.boolean().optional(),
  corners: z.strictObject({
    tl: cornerSpecSchema,
    tr: cornerSpecSchema,
    bl: cornerSpecSchema,
    br: cornerSpecSchema,
  }).optional(),
  shellMode: z.enum(['SEPARATE_PIECES', 'CONTINUOUS_SHELL']).optional(),
  constructionMethod: curveConstructionMethodSchema.optional(),
  resolvedMethod: concreteCurveMethodSchema.optional(),
  curvedArcs: z.array(solvedCurveArcSnapshotSchema).optional(),
});
export type ColumnGeometrySnapshot = z.infer<typeof columnGeometrySnapshotSchema>;

export const curveDevelopmentSnapshotSchema = z.strictObject({
  partId: identifier,
  kind: z.enum([
    'SINGLE_EDGE',
    'DOUBLE_EDGE',
    'CONCAVE_ARCH',
    'HALF_CYLINDER',
    'QUARTER_CYLINDER',
    'VERTICAL_ARCH',
    'RECT_FILLETED',
  ]),
  method: z.enum([
    'SOLID_MACHINED',
    'SOLID_LAMINATED',
    '5+3',
    '3+3+3',
    'Kerf 16+3',
    'SEGMENTED_FACETED',
  ]),
  curvatureDirection: z.enum(['CONCAVE', 'CONVEX']),
  finishedRadiusMm: positiveMm,
  sweepDeg: z.number().positive().max(360),
  ribRadiusMm: positiveMm.optional(),
  layers: z.array(curveLayerSnapshotSchema),
  kerf: curveKerfSnapshotSchema.optional(),
  segmented: curveSegmentedSnapshotSchema.optional(),
  ribs: z.array(curveRibSnapshotSchema).optional(),
  studs: z.array(curveStudSnapshotSchema).optional(),
  arcs: z.array(solvedCurveArcSnapshotSchema).optional(),
});
export type CurveDevelopmentSnapshot = z.infer<typeof curveDevelopmentSnapshotSchema>;

export const seamPlacementSnapshotSchema = z.strictObject({
  partId: identifier,
  arcIndex: z.int().nonnegative().optional(),
  layerIndex: z.int().nonnegative(),
  usefulSheetSpanMm: positiveMm.optional(),
  seamJointAllowancePerSideMm: nonNegativeMm.optional(),
  seams: z.array(z.strictObject({
    seamId: identifier,
    studId: identifier,
    thetaRad: z.number(),
    arcPositionMm: nonNegativeMm,
    support: z.literal('VERTICAL_STUD_CENTER'),
    supportStudWidthMm: positiveMm,
    auxiliaryDoubleStudInserted: z.boolean(),
  })),
  minAchievedStaggerMm: nonNegativeMm.optional(),
  rawPieceLengthsMm: z.array(positiveMm).optional(),
  pieceLengthsMm: z.array(positiveMm).optional(),
  auxiliaryStuds: z.array(z.strictObject({
    studId: identifier,
    thetaRad: z.number(),
    arcPositionMm: nonNegativeMm,
    widthMm: positiveMm,
    role: z.literal('HIDDEN_SUBSTRUCTURE'),
    sheetNestable: z.literal(true),
  })).optional(),
});
export type SeamPlacementSnapshot = z.infer<typeof seamPlacementSnapshotSchema>;

export const slotCouplingSnapshotSchema = z.strictObject({
  jointId: identifier,
  partId: identifier,
  allocatedMaterialId: identifier,
  allocatedOffcutId: identifier.optional(),
  thicknessStatus: z.enum(['UNVERIFIED', 'NOMINAL_ONLY', 'CALIPER_VERIFIED']),
  nominalThicknessMm: positiveMm.nullable(),
  measuredThicknessMm: positiveMm.nullable(),
  slotClearanceMm: nonNegativeMm,
  computedSlotWidthMm: positiveMm.nullable(),
  state: z.enum(['VALID', 'REVALIDATION_REQUIRED']),
});
export type SlotCouplingSnapshot = z.infer<typeof slotCouplingSnapshotSchema>;

export const assemblyGroupSnapshotSchema = z.strictObject({
  studioRowId: identifier.optional(),
  assemblyGroupId: identifier,
  integrityMode: z.enum(['SEPARATE', 'CONNECTED_TO_END', 'MONOLITHIC_BLANK']),
  miterTiming: z.enum(['BEFORE_COATING', 'AFTER_COATING']),
  coating: z.string().trim().min(1).optional(),
  staveIds: z.array(identifier),
  staveIndices: z.array(z.int().nonnegative()),
  outputPartKind: z.enum(['SUB_ASSEMBLY', 'MONOLITHIC_BLANK', 'COMPONENT']),
});
export type AssemblyGroupSnapshot = z.infer<typeof assemblyGroupSnapshotSchema>;

export const manufacturingBlankSnapshotSchema = z.strictObject({
  studioRowId: identifier.optional(),
  blankId: identifier,
  partKey: identifier,
  assemblyGroupId: identifier.nullable(),
  integrityMode: z.enum(['SEPARATE', 'CONNECTED_TO_END', 'MONOLITHIC_BLANK']),
  miterTiming: z.enum(['BEFORE_COATING', 'AFTER_COATING']),
  splitStage: z.enum(['NONE', 'AFTER_VENEER_PRESS', 'AFTER_CNC']),
  isMonolithic: z.boolean(),
  childStaveIds: z.array(identifier),
  materialId: identifier,
  thicknessMm: positiveMm,
  finishedDims: z.strictObject({ widthMm: positiveMm, heightMm: positiveMm }),
  cutDims: z.strictObject({ widthMm: positiveMm, heightMm: positiveMm }),
  sheetNestable: z.literal(true),
  materialCostExempt: z.literal(false),
});
export type ManufacturingBlankSnapshot = z.infer<typeof manufacturingBlankSnapshotSchema>;

export const finishedPieceSnapshotSchema = z.strictObject({
  studioRowId: identifier.optional(),
  pieceId: identifier,
  staveId: identifier,
  partKey: identifier,
  parentBlankId: identifier,
  assemblyGroupId: identifier.nullable(),
  integrityMode: z.enum(['SEPARATE', 'CONNECTED_TO_END', 'MONOLITHIC_BLANK']),
  miterTiming: z.enum(['BEFORE_COATING', 'AFTER_COATING']),
  splitStage: z.enum(['NONE', 'AFTER_VENEER_PRESS', 'AFTER_CNC']),
  finishedDims: z.strictObject({ widthMm: positiveMm, heightMm: positiveMm }),
  cutDims: z.strictObject({ widthMm: positiveMm, heightMm: positiveMm }),
  sheetNestable: z.literal(false),
  materialCostExempt: z.literal(true),
});
export type FinishedPieceSnapshot = z.infer<typeof finishedPieceSnapshotSchema>;

export const surfaceSummarySnapshotSchema = z.strictObject({
  studioRowId: identifier.optional(),
  faceId: identifier,
  partId: identifier.optional(),
  templateModelCode: z.string().trim().min(1).optional(),
  machiningOpKinds: z.array(z.string().trim().min(1)),
  elementCount: z.int().nonnegative(),
  consumableLinearMeters: nonNegativeMm,
  accessoryCount: z.int().nonnegative(),
  maxOverlapDepthMm: nonNegativeMm,
  remainingWebMm: z.number(),
  bevelEdgeInterference: z.boolean(),
});
export type SurfaceSummarySnapshotRecord = z.infer<typeof surfaceSummarySnapshotSchema>;

export const manufacturingSnapshotSchema = z.strictObject({
  resolvedFaceCanvases: z.array(resolvedFaceCanvasSchema),
  columnGeometries: z.array(columnGeometrySnapshotSchema),
  curveDevelopments: z.array(curveDevelopmentSnapshotSchema),
  seamPlacements: z.array(seamPlacementSnapshotSchema),
  slotCouplings: z.array(slotCouplingSnapshotSchema),
  dfm: dfmResultSchema,
  placements3D: z.array(assemblyPlacement3DSchema).optional(),
  assemblyGroups: z.array(assemblyGroupSnapshotSchema).optional(),
  manufacturingBlanks: z.array(manufacturingBlankSnapshotSchema).optional(),
  finishedPieces: z.array(finishedPieceSnapshotSchema).optional(),
  surfaceSummary: z.array(surfaceSummarySnapshotSchema).optional(),
});
export type ManufacturingSnapshot = z.infer<typeof manufacturingSnapshotSchema>;

export function emptyManufacturingSnapshot(): ManufacturingSnapshot {
  return {
    resolvedFaceCanvases: [],
    columnGeometries: [],
    curveDevelopments: [],
    seamPlacements: [],
    slotCouplings: [],
    dfm: { status: 'OK', issues: [] },
  };
}

export const orderSnapshotV3Schema = z.strictObject({
  schemaVersion: z.literal(3),
  engineVersion: identifier,
  orderId: identifier,
  revision: z.int().positive(),
  workshopStandardsSnapshot: workshopStandardsSchema,
  approvedPartsSnapshot: approvedPartsSnapshotSchema,
  manufacturingSnapshot: manufacturingSnapshotSchema,
});

export const orderSnapshotSchema = orderSnapshotV3Schema;

type SnapshotV3Data = z.infer<typeof orderSnapshotV3Schema>;
export type Immutable<T> = T extends object ? { readonly [K in keyof T]: Immutable<T[K]> } : T;
export type OrderSnapshotV3 = Immutable<SnapshotV3Data>;
export type OrderSnapshot = OrderSnapshotV3;
export type AnyOrderSnapshot = OrderSnapshotV3;
export type ApprovedPartsSnapshot = OrderSnapshot['approvedPartsSnapshot'];
export type WorkshopStandardsSnapshot = OrderSnapshot['workshopStandardsSnapshot'];

function freeze<T>(value: T): Immutable<T> {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value as Immutable<T>;
}

type Approval = Pick<SnapshotV3Data, 'workshopStandardsSnapshot' | 'approvedPartsSnapshot'> & {
  manufacturingSnapshot?: ManufacturingSnapshot;
};

function approve(orderId: string, revision: number, input: Approval): OrderSnapshot {
  // Parsing copies the entire tree. Never freeze or retain the editor's live objects.
  return freeze(orderSnapshotV3Schema.parse({
    ...input,
    manufacturingSnapshot: input.manufacturingSnapshot ?? emptyManufacturingSnapshot(),
    orderId,
    revision,
    engineVersion,
    schemaVersion,
  }));
}

export function createOrderSnapshot(orderId: string, input: Approval): OrderSnapshot {
  return approve(orderId, 1, input);
}

export function reviseOrderSnapshot(
  previous: Pick<AnyOrderSnapshot, 'orderId' | 'revision'>,
  input: Approval,
): OrderSnapshot {
  return approve(previous.orderId, previous.revision + 1, input);
}

// Legacy design snapshots may already carry a design-library schemaVersion.
// A partial engine envelope must fail validation rather than falling back to legacy.
export function readOrderSnapshot(serialized: unknown) {
  const value: unknown = typeof serialized === 'string' ? JSON.parse(serialized) : serialized;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Expected an order snapshot object');
  }
  if ('approvedPartsSnapshot' in value || 'workshopStandardsSnapshot' in value ||
      ('engineVersion' in value && 'schemaVersion' in value)) {
    return {
      kind: 'APPROVED',
      schemaVersion: 3,
      snapshot: freeze(orderSnapshotV3Schema.parse(value)),
    } as const;
  }
  const legacy: Record<string, unknown> = z.record(z.string(), z.json()).parse(value);
  return { kind: 'LEGACY', snapshot: freeze(legacy) } as const;
}
