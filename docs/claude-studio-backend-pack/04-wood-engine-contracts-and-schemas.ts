// Kardo Design Studio — @warehouse-os/wood-engine Public Contracts & Zod Schemas
// Full type/schema definitions used by backend and frontend.

// ============================================================================
// SOURCE: packages/wood-engine/src/index.ts (lines 1-45 of 45)
// ============================================================================
export * from './dimensions.js';
export * from './snapshots.js';
export * from './geometry/face-canvas.js';
export * from './geometry/surface/surface-schema.js';
export * from './geometry/surface/machining-operations.js';
export * from './geometry/surface/surface-elements.js';
export * from './geometry/surface/surface-solver.js';
export * from './geometry/surface/face-features.js';
export * from './geometry/column/column-schema.js';
export * from './geometry/column/column-plates.js';
export * from './geometry/column/dimension-solver.js';
export * from './geometry/column/joint-solver.js';
export * from './geometry/column/stave-chain.js';
export * from './geometry/column/fillet-solver.js';
export * from './geometry/column/column-validation.js';
export * from './geometry/column/column-solver.js';
export * from './geometry/composite-column.js';
export * from './geometry/polygon-column.js';
export * from './geometry/curve-arch.js';
export * from './manufacturing/layer-development.js';
export * from './manufacturing/seam-placement.js';
export * from './manufacturing/assembly.js';
export * from './manufacturing/assembly-placement-3d.js';
export * from './manufacturing/assembly-groups.js';
export * from './manufacturing/blank-planner.js';
export * from './manufacturing/production-sequencer.js';
export * from './manufacturing/column-bom.js';
export * from './manufacturing/doubling.js';
export * from './geometry/trim/index.js';
export * from './validation/geometry-validation.js';
export * from './validation/dimension-input.js';
export * from './validation/dfm.js';
export * from './offcut-matching/index.js';
export * from './routing/index.js';
export * from './workshop-standards/index.js';
export * from './options/index.js';
export * from './geometry/parametric/coordinates.js';
export * from './geometry/parametric/material-standards.js';
export * from './geometry/parametric/schema.js';
export * from './geometry/parametric/solver.js';
export * from './geometry/parametric-furniture.js';
export * from './templates/kardo-samples.js';
export * from './manufacturing/sheet-packing.js';
export * from './studio-draft.js';


// ============================================================================
// SOURCE: packages/wood-engine/src/studio-draft.ts (lines 1-1207 of 8810)
// ============================================================================
import { z } from 'zod';
import {
  type Dimensions,
  type EdgeBands,
  edgeBandsSchema,
  type EdgeCode,
  edgeCodeSchema,
  identifier,
  nonNegativeMm,
  positiveMm,
} from './validation/geometry-validation.js';
import {
  aggregateDfmIssues,
  type DfmIssue,
  type DfmPartCheckInput,
  type DfmResult,
  type DfmStatus,
  evaluateDfm,
} from './validation/dfm.js';
import {
  calculateCutDimensions,
  roundToCutPrecisionMm,
  validatePositiveCutDimensionMm,
} from './manufacturing/cut-dimensions.js';
import {
  type MaterialRole,
  materialRoleSchema,
  type Thickness,
  thicknessSchema,
} from './offcut-matching/index.js';
import {
  ROUTE_PROFILES,
  type Route,
  type RouteProfile,
  routeProfileSchema,
  type Station,
  stationSchema,
} from './routing/index.js';
import {
  type MiterTiming,
  orderStationsByCanonicalCode,
  sequenceProductionRoute,
  validateAndNormalizeCustomWorkflowSteps,
} from './manufacturing/production-sequencer.js';
import {
  type ColumnFaceRole,
  type FaceCanvas,
  faceCanvasSchema,
  type SolvedFaceZone,
  solveFaceCanvas,
} from './geometry/face-canvas.js';
import type { StaveSurfaceSpec } from './geometry/surface/surface-schema.js';
import { solveSurfaceSpec } from './geometry/surface/surface-solver.js';
import {
  checkCncExporterSupport,
  DEFAULT_SUPPORTED_CNC_EXPORT_OPS,
} from './geometry/surface/face-features.js';
import {
  type ColumnSpec,
  solvePolygonColumn,
} from './geometry/polygon-column.js';
import {
  type ColumnChainSpec,
  type ColumnChainSpecInput,
  type RectFilletedSpec,
  type StaveIntegrityMode,
  type StudioCompositeProjectSpec,
  studioCompositeProjectSpecSchema,
} from './geometry/column/column-schema.js';
import {
  type AssemblyChildPropertyOverrides,
  type AssemblyChildResolveContext,
  type ColumnBulkheadItemSpec,
  type ColumnCapFitMode,
  type ColumnHeightMode,
  type ColumnHeightPlanResult,
  type ColumnPlatesConfig,
  columnPlatesConfigSchema,
  computeColumnHeightPlan,
  computePolygonBoundingBox,
  computePolygonEdgeSpecs,
  ensureCcwPolygon,
  offsetPolygonPerEdge,
  offsetPolygonSigned,
  type PolygonEdgeSpec,
  resolveAssemblyChildProps,
} from './geometry/column/column-plates.js';
import { buildRectFilletedPlateContour } from './geometry/column/fillet-solver.js';
import { solveRedesignedColumn } from './geometry/column/column-solver.js';
import {
  type ColumnBulkheadSpec,
  type CompositeColumn,
  solveCompositeColumn,
} from './geometry/composite-column.js';
import {
  type CurveArchSpec,
  solveCurveArch,
} from './geometry/curve-arch.js';
import {
  computeSlotCoupling,
  type SegmentedStaveSpec,
  type SkinGrainDirection,
  type SlotCouplingRecord,
} from './manufacturing/layer-development.js';
import {
  type LayerSeamLimit,
  placeCurveSeams,
} from './manufacturing/seam-placement.js';
import {
  type AssemblyBinding,
  type Part,
  partId,
  pieceInstanceId,
} from './manufacturing/assembly.js';
import {
  type AssemblyPlacement3D,
  buildColumnChainPlacements3D,
  buildCompositeColumnPlacements3D,
  buildCurveArchPlacements3D,
  buildFlatPanelPlacements3D,
  buildPolygonColumnPlacements3D,
  buildRectFilletedColumnPlacements3D,
  type CurveChildPlacementRecord,
  type ResolvedPlatePlacement3DInput,
} from './manufacturing/assembly-placement-3d.js';
import {
  solveAssemblyGroups,
  type AssemblyGroupStaveInput,
} from './manufacturing/assembly-groups.js';
import {
  planManufacturingBlanks,
  type BlankPlannerStaveInput,
  type BlankSplitStage,
} from './manufacturing/blank-planner.js';
import {
  type AggregatedCutlistEntry,
  aggregateCutlistItems,
  type BomItemKind,
  type ColumnBomSummary,
  computeCncOpsCanonicalHash,
  createAccessoryBomItem,
  createConsumableBomItem,
  summarizeColumnBom,
} from './manufacturing/column-bom.js';
import {
  type AnyOrderSnapshot,
  type AssemblyGroupSnapshot,
  type ColumnGeometrySnapshot,
  type CurveDevelopmentSnapshot,
  emptyManufacturingSnapshot,
  engineVersion,
  type FinishedPieceSnapshot,
  type ManufacturingBlankSnapshot,
  type ManufacturingSnapshot,
  type ResolvedFaceCanvas,
  schemaVersion,
  type SeamPlacementSnapshot,
  type SlotCouplingSnapshot,
  type SurfaceSummarySnapshotRecord,
} from './snapshots.js';
import {
  initialWorkshopStandards,
  resolveLayerUsefulSheetSpan,
  type WorkshopStandards,
  workshopStandardsSchema,
} from './workshop-standards/index.js';
import {
  ENGINEERING_OPTION_REGISTRY,
  evaluateOptionDfmRules,
  getOptionDefinition,
  type OptionEvalContext,
  type OptionState,
  type OptionTreeInput,
  type OptionValue,
  type OptionZoneLayer,
  optionValueSchema,
  type ResolvedOptionEntry,
  resolveOptionTree,
  resolveOptionValueChain,
  resolveSingleOptionFromTree,
  validateOptionsAgainstRegistry,
} from './options/index.js';
import {
  computePartDimensionBreakdown,
} from './geometry/parametric/coordinates.js';
import {
  linearTrimSpecSchema,
  solveLinearTrim,
  type SolvedLinearTrimResult,
} from './geometry/trim/index.js';
import {
  checkVacuumAndCncBeds,
  type ProjectSettingsV2,
  projectSettingsV2Schema,
  resolveMaterialReference,
  validateMaterialThickness,
} from './geometry/parametric/material-standards.js';
import {
  designLayerSchema,
  duplicateParametricAssembly,
  type ParametricAssemblySpec,
  parametricAssemblySpecSchema,
  validateSchemaVersion,
} from './geometry/parametric/schema.js';
import {
  type ParametricAssemblySolveResult,
  solveParametricAssembly,
} from './geometry/parametric/solver.js';

export { type OptionState, type OptionValue, optionValueSchema, resolveOptionValueChain };

// ============================================================================
// Pure Browser-Safe Canonical JSON Serialization & SHA-256 (No node:crypto)
// ============================================================================

function normalizeCanonicalValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return Object.is(value, -0) ? 0 : value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map(item => (item === undefined ? null : normalizeCanonicalValue(item)));
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const prop = record[key];
      if (prop !== undefined) {
        sorted[key] = normalizeCanonicalValue(prop);
      }
    }
    return sorted;
  }
  return String(value);
}

export function canonicalJsonStringify(value: unknown): string {
  return JSON.stringify(normalizeCanonicalValue(value));
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function encodeUtf8Bytes(input: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(++i);
      const cp = 0x10000 + (((code - 0xd800) << 10) | (next - 0xdc00));
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

function sha256Hex(input: string): string {
  const data = encodeUtf8Bytes(input);
  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map(v => v.toString(16).padStart(8, '0'))
    .join('');
}

export function canonicalPayloadHash(value: unknown): string {
  return sha256Hex(canonicalJsonStringify(value));
}

// ============================================================================
// StudioDraft Contracts & Schemas
// ============================================================================

const unknownOptionValueSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('INHERITED') }),
  z.strictObject({ state: z.literal('EXPLICIT_ZERO') }),
  z.strictObject({ state: z.literal('DISABLED') }),
  z.strictObject({ state: z.literal('VALUE'), value: z.custom<unknown>(() => true) }),
]) as z.ZodType<OptionValue<unknown>>;

export const appliedTemplateSnapshotSchema = z.strictObject({
  templateId: identifier,
  code: identifier,
  nameFa: z.string().trim().min(1),
  level: z.enum(['KARDO_DEFAULT', 'WORKSHOP_SHARED', 'USER_PERSONAL']),
  category: z.enum([
    'FACE_CANVAS',
    'DOOR_STYLE',
    'COLUMN_PRESET',
    'CURVE_PRESET',
    'OPTION_BUNDLE',
    'COMPOSITE_PROJECT',
    'PARAMETRIC_ASSEMBLY',
    'TRIM_STYLE',
  ]),
  templateType: z.enum([
    'FACE_CANVAS',
    'DOOR_STYLE',
    'COLUMN_PRESET',
    'CURVE_PRESET',
    'OPTION_BUNDLE',
    'COMPOSITE_PROJECT',
    'PARAMETRIC_ASSEMBLY',
    'TRIM_STYLE',
  ]).optional(),
  displayCategory: z.string().trim().min(1).optional(),
  folderName: z.string().trim().min(1).optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
  schemaVersion: z.int().positive(),
  appliedAtIso: identifier,
  payloadSnapshot: z.record(z.string(), z.unknown()),
});
export type AppliedTemplateSnapshot = z.infer<typeof appliedTemplateSnapshotSchema>;

export interface StudioSubmissionRecoveryState {
  clientRequestId: string;
  pendingOrderId?: string | null;
  expectedRevision?: number;
}

export const studioProjectDefaultsSchema = z.strictObject({
  materialId: identifier.optional(),
  materialType: z.string().trim().min(1).optional(),
  substructureMaterialId: identifier.optional(),
  substructureMaterialType: z.string().trim().min(1).optional(),
  thicknessMm: positiveMm.optional(),
  bindingMode: z.enum(['STRICT_SLOT_BINDING', 'DYNAMIC_POOL_BINDING']).optional(),
  routeProfile: routeProfileSchema.optional(),
  edgeBandsMm: optionValueSchema(edgeBandsSchema).optional(),
  pressOversizePerSideMm: optionValueSchema(nonNegativeMm).optional(),
  cncTrimOversizePerSideMm: optionValueSchema(nonNegativeMm).optional(),
  ignoreUnderMm: optionValueSchema(nonNegativeMm).optional(),
  seamJointAllowancePerSideMm: optionValueSchema(nonNegativeMm).optional(),
  trimAllowanceStartMm: optionValueSchema(nonNegativeMm).optional(),
  trimAllowanceEndMm: optionValueSchema(nonNegativeMm).optional(),
  sheetId: identifier.optional(),
  cncBedId: identifier.optional(),
  options: z.record(z.string(), unknownOptionValueSchema).optional(),
});
export type StudioProjectDefaults = z.infer<typeof studioProjectDefaultsSchema>;

export const studioRowKindSchema = z.enum([
  'FLAT_PANEL',
  'COLUMN',
  'CURVE_ARCH',
  'COMPOSITE_PROJECT',
  'PARAMETRIC_ASSEMBLY',
  'LINEAR_TRIM',
]);
export type StudioRowKind = z.infer<typeof studioRowKindSchema>;

export interface StudioFlatPanelSpec {
  productCategory?: 'DOOR' | 'DRAWER' | 'PANEL' | 'GENERAL';
  partName?: string;
  widthMm?: number;
  heightMm?: number;
  thicknessMm?: number;
  materialId?: string;
  materialType?: string;
  finish?: string;
  role?: MaterialRole;
  grainDirection?: SkinGrainDirection;
  edgeBandsMm?: OptionValue<EdgeBands>;
  pressOversizePerSideMm?: OptionValue<number>;
  cncTrimOversizePerSideMm?: OptionValue<number>;
  ignoreUnderMm?: OptionValue<number>;
  canvas?: FaceCanvas;
  surface?: StaveSurfaceSpec;
  cncOps?: Record<string, unknown>[];
  requiresCnc?: boolean;
  hasMiter45?: boolean;
  route?: Route;
  routeProfile?: RouteProfile;
  customWorkflowSteps?: Station[];
  preserveExplicitOrder?: boolean;
  miterTiming?: MiterTiming;
  frontGrooveDepthMm?: number;
  hingeCupDepthMm?: number;
  hasHingeCup?: boolean;
  hingeCount?: number;
  hingeSide?: string;
  minRemainingWebMm?: number;
  bevelEdgeInterference?: boolean;
  hasPrecisionCncSlot?: boolean;
  requireCaliperVerified?: boolean;
  thickness?: Thickness;
  sheetId?: string;
  cncBedId?: string;
  itemKind?: string;
  doorControlSpecs?: Record<string, unknown>;
}

export interface StudioColumnFaceOverride {
  faceId?: string;
  role?: ColumnFaceRole;
  canvas?: FaceCanvas;
  surface?: StaveSurfaceSpec;
  materialId?: string;
  materialType?: string;
  finish?: string;
  grainDirection?: SkinGrainDirection;
  bookmatchGroup?: string;
  grainSequence?: number;
  cncOps?: Record<string, unknown>[];
  frontGrooveDepthMm?: number;
  hingeCupDepthMm?: number;
  hasHingeCup?: boolean;
  minRemainingWebMm?: number;
  bevelEdgeInterference?: boolean;
  hasPrecisionCncSlot?: boolean;
  requireCaliperVerified?: boolean;
  thickness?: Thickness;
  customWorkflowSteps?: Station[];
  routeProfile?: RouteProfile;
  preserveExplicitOrder?: boolean;
  miterTiming?: MiterTiming;
  assemblyGroupId?: string | null;
  integrityMode?: StaveIntegrityMode;
}

export interface StudioColumnRowSpec {
  partName?: string;
  columnSpec?: ColumnSpec | ColumnChainSpec | RectFilletedSpec | Record<string, unknown>;
  materialId?: string;
  materialType?: string;
  finish?: string;
  miterTiming?: MiterTiming;
  assemblyGroupId?: string | null;
  integrityMode?: StaveIntegrityMode;
  substructureMaterialId?: string;
  substructureMaterialType?: string;
  bindingMode?: 'STRICT_SLOT_BINDING' | 'DYNAMIC_POOL_BINDING';
  assemblyRoute?: Station[];
  preserveExplicitOrder?: boolean;
  sheetId?: string;
  cncBedId?: string;
  slotCouplings?: Record<string, unknown>[];
  faceOverrides?: Record<string, StudioColumnFaceOverride>;
  platesConfig?: ColumnPlatesConfig;
  pressOversizePerSideMm?: OptionValue<number>;
  cncTrimOversizePerSideMm?: OptionValue<number>;
}

export interface StudioCurveArcOverride {
  materialId?: string;
  materialType?: string;
  adhesiveMm?: number;
  veneerMm?: number;
  sheetId?: string;
  layerMaterialIds?: Record<number, string>;
  layerMaterialTypes?: Record<number, string>;
  layerSheetIds?: Record<number, string>;
}

export interface StudioCurveArchRowSpec {
  partName?: string;
  curveArchSpec?: CurveArchSpec | Record<string, unknown>;
  materialId?: string;
  materialType?: string;
  substructureMaterialId?: string;
  substructureMaterialType?: string;
  layerMaterialIds?: Record<number, string>;
  layerMaterialTypes?: Record<number, string>;
  layerSheetIds?: Record<number, string>;
  arcOverrides?: Record<number, StudioCurveArcOverride>;
  seamJointAllowancePerSideMm?: OptionValue<number>;
  trimAllowanceStartMm?: OptionValue<number>;
  trimAllowanceEndMm?: OptionValue<number>;
  maxSheetSpanMmFallback?: number;
  bindingMode?: 'STRICT_SLOT_BINDING' | 'DYNAMIC_POOL_BINDING';
  assemblyRoute?: Station[];
  preserveExplicitOrder?: boolean;
  sheetId?: string;
  cncBedId?: string;
  slotCouplings?: Record<string, unknown>[];
}

export const studioRowSchema = z.strictObject({
  studioRowId: identifier,
  rowOrder: z.int().nonnegative().optional(),
  label: z.string().trim().min(1).optional(),
  quantity: z.int().positive().default(1),
  kind: studioRowKindSchema,
  spec: z.record(z.string(), z.unknown()),
  options: z.record(z.string(), unknownOptionValueSchema).optional(),
  partEdges: z.partialRecord(edgeCodeSchema, z.record(z.string(), unknownOptionValueSchema)).optional(),
  appliedTemplateSnapshot: appliedTemplateSnapshotSchema.optional(),
  // Display / organization state (never affects BOM, pricing, nesting or DFM):
  // - layerId: design layer membership for non-parametric rows (parametric parts keep their own layerId)
  // - locked: blocks edits of the whole row from grid, panel and 2D drag
  // - hiddenInScene: hides the whole row in 2D/3D views only
  // - hiddenPartKeys: hides individual compiled parts (by partKey) in 3D/2D views only
  layerId: identifier.optional(),
  locked: z.boolean().optional(),
  hiddenInScene: z.boolean().optional(),
  hiddenPartKeys: z.array(z.string().trim().min(1)).max(2000).optional(),
}).superRefine((row, ctx) => {
  if (row.kind === 'COLUMN' && 'columnCount' in row.spec && row.spec.columnCount !== undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['spec', 'columnCount'],
      message: 'columnCount has been removed; use row.quantity exclusively.',
    });
  }
});
export type StudioRow = z.infer<typeof studioRowSchema>;

export const studioDraftSchema = z.strictObject({
  draftVersion: z.literal(2),
  draftId: identifier.optional(),
  orderId: identifier.optional(),
  projectTitle: z.string().trim().min(1).optional(),
  customerLink: z.strictObject({
    customerId: identifier,
    customerName: z.string().trim().min(1).optional(),
    customerPhone: z.string().trim().min(1).optional(),
  }).optional(),
  linkedOrder: z.strictObject({
    orderId: identifier,
    orderCode: z.string().trim().min(1).optional(),
    convertedAtIso: z.string().trim().min(1).optional(),
  }).optional(),
  workshopStandards: workshopStandardsSchema.optional(),
  projectDefaults: studioProjectDefaultsSchema.default({}),
  projectSettings: projectSettingsV2Schema.optional(),
  layers: z.array(designLayerSchema).optional(),
  rows: z.array(studioRowSchema),
});
export type StudioDraft = z.infer<typeof studioDraftSchema>;

const studioDraftTopLevelSchema = studioDraftSchema.omit({ rows: true }).extend({
  rows: z.array(z.unknown()),
});

export function parseStudioDraftSafe(
  raw: unknown,
): { ok: true; draft: StudioDraft } | { ok: false; issues: DfmIssue[] } {
  const versionCheck = validateSchemaVersion(raw);
  if (!versionCheck.ok) {
    return { ok: false, issues: [versionCheck.issue] };
  }
  const parsed = studioDraftSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      issues: [
        {
          code: 'INVALID_STUDIO_DRAFT',
          severity: 'BLOCKED',
          message: parsed.error.issues[0]?.message ?? 'Invalid StudioDraft payload.',
          anchor: { field: parsed.error.issues[0]?.path?.join('.') || 'draft' },
        },
      ],
    };
  }
  return { ok: true, draft: parsed.data };
}

const STRIP_ID_FIELDS = new Set([
  'pieceBarcodes',
  'barcodes',
  'partId',
  'partIdKey',
  'pieceInstanceId',
  'itemId',
  'cuttingListItemId',
  'allocatedOffcutId',
  'barcode',
  'rowBarcode',
]);

function stripInstanceRefs(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripInstanceRefs);
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (STRIP_ID_FIELDS.has(k)) continue;
      if (k === 'slotCouplings' && Array.isArray(v)) {
        out[k] = v.map(sc => {
          if (sc && typeof sc === 'object') {
            const copy = { ...(sc as Record<string, unknown>) };
            delete copy.allocatedOffcutId;
            delete copy.partId;
            return copy;
          }
          return sc;
        });
        continue;
      }
      out[k] = stripInstanceRefs(v);
    }
    return out;
  }
  return value;
}

function deepClone<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T;
  if (Array.isArray(value)) return value.map(item => deepClone(item)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = deepClone(v);
  }
  return out as T;
}

export function duplicateStudioRow(
  draft: StudioDraft,
  sourceStudioRowId: string,
  newStudioRowId?: string,
): StudioDraft {
  const source = draft.rows.find(r => r.studioRowId === sourceStudioRowId);
  if (!source) {
    throw new Error(`StudioRow ${sourceStudioRowId} not found in draft.`);
  }
  const existingIds = new Set(draft.rows.map(r => r.studioRowId));
  let targetId = newStudioRowId?.trim();
  if (!targetId) {
    let idx = 1;
    do {
      targetId = `${sourceStudioRowId}-copy-${idx++}`;
    } while (existingIds.has(targetId));
  } else if (existingIds.has(targetId)) {
    throw new Error(`Duplicate studioRowId ${targetId}.`);
  }

  const clonedSpec =
    source.kind === 'PARAMETRIC_ASSEMBLY'
      ? (duplicateParametricAssembly(
          parametricAssemblySpecSchema.parse(source.spec),
          targetId,
        ).spec as unknown as Record<string, unknown>)
      : (stripInstanceRefs(deepClone(source.spec)) as Record<string, unknown>);
  const clonedRow: StudioRow = {
    ...deepClone(source),
    studioRowId: targetId,
    rowOrder: draft.rows.length,
    spec: clonedSpec,
  };

  return {
    ...draft,
    rows: [...draft.rows, clonedRow],
  };
}

export interface RowEngineeringHashContext {
  projectDefaults?: StudioProjectDefaults;
  workshopStandards?: WorkshopStandards;
  resolvedOptions?: Record<string, unknown>;
  compiledOutputs?: {
    bomItems?: CanonicalBomItem[];
    resolvedFaceCanvases?: ResolvedFaceCanvas[];
    columnGeometries?: ColumnGeometrySnapshot[];
    curveDevelopments?: CurveDevelopmentSnapshot[];
    seamPlacements?: SeamPlacementSnapshot[];
    slotCouplings?: SlotCouplingSnapshot[];
    assemblyGroups?: AssemblyGroupSnapshot[];
    manufacturingBlanks?: ManufacturingBlankSnapshot[];
    finishedPieces?: FinishedPieceSnapshot[];
    surfaceSummaries?: SurfaceSummarySnapshotRecord[];
  };
}

function filterProjectOptionsForRowKind(
  kind: StudioRowKind,
  options: Record<string, OptionValue<unknown>> | undefined,
): Record<string, OptionValue<unknown>> | undefined {
  if (!options) return undefined;
  const filtered: Record<string, OptionValue<unknown>> = {};
  for (const [key, val] of Object.entries(options)) {
    const def = getOptionDefinition(key);
    if (!def || kind === 'COMPOSITE_PROJECT' || kind === 'PARAMETRIC_ASSEMBLY' || def.appliesTo.includes(kind)) {
      filtered[key] = val;
    }
  }
  return Object.keys(filtered).length > 0 ? filtered : undefined;
}

function pickNonInheritedOption<T>(
  primary?: OptionValue<T>,
  fallback?: OptionValue<T>,
): OptionValue<T> | undefined {
  if (primary && primary.state !== 'INHERITED') return primary;
  if (fallback && fallback.state !== 'INHERITED') return fallback;
  return primary ?? fallback;
}

export function extractRelevantStandardsForRowKind(
  kind: StudioRowKind,
  standards: WorkshopStandards,
): Record<string, unknown> {
  const ext = standards as Record<string, unknown>;
  const supportedCnc =
    standards.supportedCncExportOps !== undefined
      ? { supportedCncExportOps: standards.supportedCncExportOps }
      : {};
  const vacuumFields = {
    ...(standards.vacuumBedLimits !== undefined ? { vacuumBedLimits: standards.vacuumBedLimits } : {}),
    ...(standards.vacuumOversizePerSideMm !== undefined
      ? { vacuumOversizePerSideMm: standards.vacuumOversizePerSideMm }
      : {}),
    ...(standards.vacuumAllowRotation !== undefined
      ? { vacuumAllowRotation: standards.vacuumAllowRotation }
      : {}),
  };
  if (kind === 'FLAT_PANEL') {
    return {
      pressOversizePerSideMm: standards.pressOversizePerSideMm,
      cncTrimOversizePerSideMm: standards.cncTrimOversizePerSideMm,
      sheetLimits: standards.sheetLimits,
      cncBedLimits: standards.cncBedLimits,
      materialLimits: standards.materialLimits,
      slotClearanceMm: standards.slotClearanceMm,
      ...supportedCnc,
      ...vacuumFields,
      ...(ext.minRemainingWebMm !== undefined ? { minRemainingWebMm: ext.minRemainingWebMm } : {}),
      ...(ext.sawKerfMm !== undefined ? { sawKerfMm: ext.sawKerfMm } : {}),
    };
  }
  if (kind === 'COLUMN') {
    return {
      ribSpacingMm: standards.ribSpacingMm,
      studSpacingMm: standards.studSpacingMm,
      ...(standards.standardStudWidthMm !== undefined
        ? { standardStudWidthMm: standards.standardStudWidthMm }
        : {}),
      ...(standards.minEdgeBearingMm !== undefined
        ? { minEdgeBearingMm: standards.minEdgeBearingMm }
        : {}),
      kerfRemainingSkinMm: standards.kerfRemainingSkinMm,
      defaultSkin: standards.defaultSkin,
      seams: standards.seams,
      bulkheadSpacingMm: standards.bulkheadSpacingMm,
      bulkheadClearanceMm: standards.bulkheadClearanceMm,
      slotClearanceMm: standards.slotClearanceMm,
      sheetLimits: standards.sheetLimits,
      cncBedLimits: standards.cncBedLimits,
      materialLimits: standards.materialLimits,
      ...(standards.molderPlanerLimits !== undefined
        ? { molderPlanerLimits: standards.molderPlanerLimits }
        : {}),
      pressOversizePerSideMm: standards.pressOversizePerSideMm,
      cncTrimOversizePerSideMm: standards.cncTrimOversizePerSideMm,
      ...supportedCnc,
      ...(ext.minRemainingWebMm !== undefined ? { minRemainingWebMm: ext.minRemainingWebMm } : {}),
      ...(ext.sawKerfMm !== undefined ? { sawKerfMm: ext.sawKerfMm } : {}),
    };
  }
  if (kind === 'COMPOSITE_PROJECT' || kind === 'PARAMETRIC_ASSEMBLY' || kind === 'LINEAR_TRIM') {
    return {
      ribSpacingMm: standards.ribSpacingMm,
      studSpacingMm: standards.studSpacingMm,
      ...(standards.standardStudWidthMm !== undefined
        ? { standardStudWidthMm: standards.standardStudWidthMm }
        : {}),
      ...(standards.minEdgeBearingMm !== undefined
        ? { minEdgeBearingMm: standards.minEdgeBearingMm }
        : {}),
      bulkheadSpacingMm: standards.bulkheadSpacingMm,
      bulkheadClearanceMm: standards.bulkheadClearanceMm,
      slotClearanceMm: standards.slotClearanceMm,
      kerfRemainingSkinMm: standards.kerfRemainingSkinMm,
      defaultSkin: standards.defaultSkin,
      seams: standards.seams,
      sheetLimits: standards.sheetLimits,
      cncBedLimits: standards.cncBedLimits,
      materialLimits: standards.materialLimits,
      ...(standards.molderPlanerLimits !== undefined
        ? { molderPlanerLimits: standards.molderPlanerLimits }
        : {}),
      pressOversizePerSideMm: standards.pressOversizePerSideMm,
      cncTrimOversizePerSideMm: standards.cncTrimOversizePerSideMm,
      ...supportedCnc,
      ...vacuumFields,
      ...(ext.minRemainingWebMm !== undefined ? { minRemainingWebMm: ext.minRemainingWebMm } : {}),
      ...(ext.sawKerfMm !== undefined ? { sawKerfMm: ext.sawKerfMm } : {}),
    };
  }
  return {
    ribSpacingMm: standards.ribSpacingMm,
    studSpacingMm: standards.studSpacingMm,
    ...(standards.standardStudWidthMm !== undefined
      ? { standardStudWidthMm: standards.standardStudWidthMm }
      : {}),
    ...(standards.minEdgeBearingMm !== undefined
      ? { minEdgeBearingMm: standards.minEdgeBearingMm }
      : {}),
    kerfRemainingSkinMm: standards.kerfRemainingSkinMm,
    defaultSkin: standards.defaultSkin,
    seams: standards.seams,
    sheetLimits: standards.sheetLimits,
    cncBedLimits: standards.cncBedLimits,
    materialLimits: standards.materialLimits,
    slotClearanceMm: standards.slotClearanceMm,
    ...supportedCnc,
  };
}

export function extractRelevantProjectDefaultsForRowKind(
  kind: StudioRowKind,
  projectDefaults: StudioProjectDefaults,
): Record<string, unknown> {
  const scopedOptions = filterProjectOptionsForRowKind(kind, projectDefaults.options);
  if (kind === 'COMPOSITE_PROJECT' || kind === 'PARAMETRIC_ASSEMBLY' || kind === 'LINEAR_TRIM') {
    return {
      ...projectDefaults,
      ...(scopedOptions ? { options: scopedOptions } : {}),
    };
  }
  if (kind === 'FLAT_PANEL') {
    return {
      ...(projectDefaults.materialId !== undefined ? { materialId: projectDefaults.materialId } : {}),
      ...(projectDefaults.materialType !== undefined ? { materialType: projectDefaults.materialType } : {}),
      ...(projectDefaults.thicknessMm !== undefined ? { thicknessMm: projectDefaults.thicknessMm } : {}),
      ...(projectDefaults.routeProfile !== undefined ? { routeProfile: projectDefaults.routeProfile } : {}),
      ...(projectDefaults.edgeBandsMm !== undefined ? { edgeBandsMm: projectDefaults.edgeBandsMm } : {}),
      ...(projectDefaults.pressOversizePerSideMm !== undefined
        ? { pressOversizePerSideMm: projectDefaults.pressOversizePerSideMm }
        : {}),
      ...(projectDefaults.cncTrimOversizePerSideMm !== undefined
        ? { cncTrimOversizePerSideMm: projectDefaults.cncTrimOversizePerSideMm }
        : {}),
      ...(projectDefaults.ignoreUnderMm !== undefined ? { ignoreUnderMm: projectDefaults.ignoreUnderMm } : {}),
      ...(projectDefaults.sheetId !== undefined ? { sheetId: projectDefaults.sheetId } : {}),
      ...(projectDefaults.cncBedId !== undefined ? { cncBedId: projectDefaults.cncBedId } : {}),
      ...(scopedOptions ? { options: scopedOptions } : {}),
    };
  }
  if (kind === 'COLUMN') {
    return {
      ...(projectDefaults.materialId !== undefined ? { materialId: projectDefaults.materialId } : {}),
      ...(projectDefaults.materialType !== undefined ? { materialType: projectDefaults.materialType } : {}),
      ...(projectDefaults.substructureMaterialId !== undefined
        ? { substructureMaterialId: projectDefaults.substructureMaterialId }
        : {}),
      ...(projectDefaults.substructureMaterialType !== undefined
        ? { substructureMaterialType: projectDefaults.substructureMaterialType }
        : {}),
      ...(projectDefaults.thicknessMm !== undefined ? { thicknessMm: projectDefaults.thicknessMm } : {}),
      ...(projectDefaults.bindingMode !== undefined ? { bindingMode: projectDefaults.bindingMode } : {}),
      ...(projectDefaults.routeProfile !== undefined ? { routeProfile: projectDefaults.routeProfile } : {}),
      ...(projectDefaults.pressOversizePerSideMm !== undefined
        ? { pressOversizePerSideMm: projectDefaults.pressOversizePerSideMm }
        : {}),
      ...(projectDefaults.cncTrimOversizePerSideMm !== undefined
        ? { cncTrimOversizePerSideMm: projectDefaults.cncTrimOversizePerSideMm }
        : {}),
      ...(projectDefaults.sheetId !== undefined ? { sheetId: projectDefaults.sheetId } : {}),
      ...(projectDefaults.cncBedId !== undefined ? { cncBedId: projectDefaults.cncBedId } : {}),
      ...(scopedOptions ? { options: scopedOptions } : {}),
    };
  }
  return {
    ...(projectDefaults.materialId !== undefined ? { materialId: projectDefaults.materialId } : {}),
    ...(projectDefaults.materialType !== undefined ? { materialType: projectDefaults.materialType } : {}),
    ...(projectDefaults.substructureMaterialId !== undefined
      ? { substructureMaterialId: projectDefaults.substructureMaterialId }
      : {}),
    ...(projectDefaults.substructureMaterialType !== undefined
      ? { substructureMaterialType: projectDefaults.substructureMaterialType }
      : {}),
    ...(projectDefaults.bindingMode !== undefined ? { bindingMode: projectDefaults.bindingMode } : {}),
    ...(projectDefaults.seamJointAllowancePerSideMm !== undefined
      ? { seamJointAllowancePerSideMm: projectDefaults.seamJointAllowancePerSideMm }
      : {}),
    ...(projectDefaults.trimAllowanceStartMm !== undefined
      ? { trimAllowanceStartMm: projectDefaults.trimAllowanceStartMm }
      : {}),
    ...(projectDefaults.trimAllowanceEndMm !== undefined
      ? { trimAllowanceEndMm: projectDefaults.trimAllowanceEndMm }
      : {}),
    ...(projectDefaults.sheetId !== undefined ? { sheetId: projectDefaults.sheetId } : {}),
    ...(projectDefaults.cncBedId !== undefined ? { cncBedId: projectDefaults.cncBedId } : {}),
    ...(scopedOptions ? { options: scopedOptions } : {}),
  };
}

function stripAppliedTemplateSnapshots(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(item => stripAppliedTemplateSnapshots(item));
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (key === 'appliedTemplateSnapshot') continue;
      out[key] = stripAppliedTemplateSnapshots(val);
    }
    return out;
  }
  return value;
}

export function computeRowEngineeringHash(
  row: StudioRow,
  ctx?: RowEngineeringHashContext,
): string {
  const {
    rowOrder: _ignoredOrder,
    appliedTemplateSnapshot: _ignoredTemplate,
    ...restRow
  } = row;
  const sanitizedRow = stripAppliedTemplateSnapshots(restRow);
  if (!ctx) {
    return canonicalPayloadHash(sanitizedRow);
  }
  return canonicalPayloadHash({
    row: sanitizedRow,
    ...(ctx.projectDefaults !== undefined
      ? { projectDefaults: extractRelevantProjectDefaultsForRowKind(row.kind, ctx.projectDefaults) }
      : {}),
    ...(ctx.workshopStandards !== undefined
      ? { workshopStandards: extractRelevantStandardsForRowKind(row.kind, ctx.workshopStandards) }
      : {}),
    ...(ctx.resolvedOptions !== undefined ? { resolvedOptions: ctx.resolvedOptions } : {}),
    ...(ctx.compiledOutputs !== undefined ? { compiledOutputs: ctx.compiledOutputs } : {}),
  });
}

// ============================================================================
// CanonicalOrderPlan Types & Compiler
// ============================================================================

export interface CanonicalBomItem {
  studioRowId: string;
  partId: string;
  partKey: string;
  partName: string;
  partKind: 'COMPONENT' | 'SUB_ASSEMBLY';
  bomKind?: BomItemKind;
  materialRole: MaterialRole;
  sheetNestable: boolean;
  materialCostExempt: boolean;
  finishedDims: Dimensions;
  cutDims: Dimensions;
  rawCutDims: Dimensions;
  thicknessMm: number;
  quantity: number;
  materialId: string;
  materialType: string;
  grainDirection: SkinGrainDirection;
  edgeBandsMm: EdgeBands;
  edgeBevelsDeg?: Partial<Record<EdgeCode, number>>;
  polygonEdgeSpecs?: PolygonEdgeSpec[];
  totalEdgeBandLengthMm?: number;
  allowOffcut?: boolean;
  plateKind?: 'BULKHEAD' | 'TOP_CAP' | 'BOTTOM_CAP';
  route: Route;
  requiresCnc: boolean;
  hasMiter45: boolean;
  cncOps: Record<string, unknown>[];
  cncOpsCanonicalHash?: string;
  faceId?: string;
  finish?: string;
  doubleSidedFinish?: string;
  ralColor?: string;
  backRalColor?: string;
  bookmatchGroup?: string;
  grainSequence?: number;
  assemblyGroupId?: string | null;
  integrityMode?: StaveIntegrityMode;
  miterTiming?: MiterTiming;
  blankId?: string;
  parentBlankId?: string;
  splitStage?: BlankSplitStage;
  consumableMeta?: {
    kind: 'LIGHT_LINER' | 'STEEL_STRIP' | 'WATERPROOF_SEAL';
    variant: string;
    lengthMm: number;
    linearMeters: number;
  };
  accessoryMeta?: {
    kind: 'CAPITAL' | 'SHELF' | 'STEMWARE_RACK';
    mode: 'INDEPENDENT_PART' | 'HARDWARE_ACCESSORY';
    sku?: string;
  };
  staveMeta?: SegmentedStaveSpec;
  seamPartitionMeta?: {
    arcIndex: number;
    layerIndex: number;
    pieceIndex: number;
    pieceCount: number;
    seamIds: string[];
    usefulSheetSpanMm?: number;
    seamJointAllowancePerSideMm?: number;
    rawPieceLengthMm: number;
  };
}

export interface CncCrossSectionMetrics {
  partId: string;
  faceId?: string;
  nominalThicknessMm: number;
  measuredThicknessMm: number | null;
  frontGrooveDepthMm: number;
  hingeCupDepthMm: number;
  remainingWebMm: number;
  slotClearanceMm: number;
  slotWidthMm: number;
  kerfRemainingSkinMm?: number;
}

export interface CanonicalLogicalPiece {
  pieceInstanceId: string;
  partId: string;
  studioRowId: string;
  pieceIndex: number;
  binding?: AssemblyBinding;
}

export interface CanonicalAssemblyBinding {
  parentPartId: string;
  parentPieceInstanceId: string;
  childPartId: string;
  childPieceInstanceId: string;
  bindingMode: 'STRICT_SLOT_BINDING' | 'DYNAMIC_POOL_BINDING';
  slotId: string | null;
}

export interface CanonicalNestingPart {
  partId: string;
  studioRowId: string;
  partName: string;
  cutDims: Dimensions;
  thicknessMm: number;
  quantity: number;
  materialId: string;
  materialType: string;
  materialRole: MaterialRole;
  grainDirection: SkinGrainDirection;
  edgeBandsMm: EdgeBands;
  route: Route;
  requiresCnc: boolean;
  hasMiter45: boolean;
  cncOps: Record<string, unknown>[];
}

export interface CompiledStudioRow {
  studioRowId: string;
  kind: StudioRowKind;
  label?: string;
  rowEngineeringHash: string;
  dfmStatus: DfmStatus;
  dfmIssues: DfmIssue[];
  cncCrossSectionMetrics: CncCrossSectionMetrics[];
  placements3D: AssemblyPlacement3D[];
  bomItems: CanonicalBomItem[];
  logicalPieces: CanonicalLogicalPiece[];
  assemblyBindings: CanonicalAssemblyBinding[];
  resolvedFaceCanvases: ResolvedFaceCanvas[];
  columnGeometries: ColumnGeometrySnapshot[];
  curveDevelopments: CurveDevelopmentSnapshot[];
  seamPlacements: SeamPlacementSnapshot[];
  slotCouplings: SlotCouplingSnapshot[];
  assemblyGroups: AssemblyGroupSnapshot[];
  manufacturingBlanks: ManufacturingBlankSnapshot[];
  finishedPieces: FinishedPieceSnapshot[];
  surfaceSummaries: SurfaceSummarySnapshotRecord[];
  parametricAssembly?: ParametricAssemblySolveResult;
  linearTrim?: SolvedLinearTrimResult;
}

export interface CanonicalOrderPlan {
  orderId: string;
  engineVersion: string;
  schemaVersion: 3;
  revision: number;
  workshopStandards: WorkshopStandards;
  dfm: DfmResult;
  rows: CompiledStudioRow[];
  bomItems: CanonicalBomItem[];
  logicalPieces: CanonicalLogicalPiece[];
  assemblyBindings: CanonicalAssemblyBinding[];
  approvedPartsSnapshot: Part[];
  manufacturingSnapshot: ManufacturingSnapshot;
  orderRoute: string[];
  nestingParts: CanonicalNestingPart[];
  placements3D: AssemblyPlacement3D[];
  cutlist: AggregatedCutlistEntry[];
  bomSummary: ColumnBomSummary;
}

export interface CompileStudioDraftContext {
  orderId: string;
  revision?: number;
  previousSnapshot?: AnyOrderSnapshot;
}

export interface IncrementalCompileCacheEntry {
  rowEngineeringHash: string;
  relevantStandardsHash: string;
  compiledRow: CompiledStudioRow;
  dfmParts: DfmPartCheckInput[];
  slotCouplings: SlotCouplingRecord[];
  rowIssues: DfmIssue[];
  rawRowJson?: string;
  parsedRow?: StudioRow;
}

export interface IncrementalCompileCache {
  orderId: string;
  entries: Map<string, IncrementalCompileCacheEntry>;
  lastProjectDefaultsHash?: string;
  lastStandardsHash?: string;
  lastProjectSettingsHash?: string;
  relevantStandardsHashByKind?: Partial<Record<StudioRowKind, string>>;
  inputHashes?: Map<string, string>;
  definedDatumsByRow?: Map<string, string[]>;
  referencedDatumsByRow?: Map<string, string[]>;
}

// ============================================================================
// SOURCE: packages/wood-engine/src/studio-draft.ts (exported compiler entry points)
// ============================================================================
// export function canonicalizeOrderPlanForNesting(plan: CanonicalOrderPlan): CanonicalNestingPart[];
// export function compileStudioDraftToOrderPlan(draftInput: StudioDraft, ctx: CompileStudioDraftContext): CanonicalOrderPlan;
// export function createIncrementalCompileCache(orderId: string): IncrementalCompileCache;
// export function compileStudioDraftIncremental(draftInput: StudioDraft, ctx: CompileStudioDraftContext, cache: IncrementalCompileCache): { plan: CanonicalOrderPlan; recomputedRowIds: string[]; reusedRowIds: string[] };
// export function computeBomTotalRawSheetAreaSqM(bomItems: readonly CanonicalBomItem[]): number;

// ============================================================================
// SOURCE: packages/wood-engine/src/geometry/column/column-schema.ts (lines 1-262 of 262)
// ============================================================================
import { z } from 'zod';
import {
  identifier,
  nonNegativeMm,
  positiveMm,
} from '../../validation/geometry-validation.js';
import {
  columnFaceRoleSchema,
  faceCanvasSchema,
} from '../face-canvas.js';
import { staveSurfaceSpecSchema } from '../surface/surface-schema.js';

export const dimensionBasisSchema = z.enum(['FINISHED_FACE', 'RAW_CUT', 'ASSEMBLY_OUTER']);
export type DimensionBasis = z.infer<typeof dimensionBasisSchema>;

export const widthDistributionSchema = z.enum([
  'AUTO_FROM_FORM',
  'EQUAL_SPLIT',
  'MANUAL_WITH_LOCKS',
]);
export type WidthDistribution = z.infer<typeof widthDistributionSchema>;

export const columnFormSchema = z.enum([
  'L_2',
  'U_3',
  'BOX_4',
  'STEPPED_N',
  'CUSTOM',
]);
export type ColumnForm = z.infer<typeof columnFormSchema>;

export const staveJointKindSchema = z.enum(['NONE', 'BUTT', 'MITER']);
export type StaveJointKind = z.infer<typeof staveJointKindSchema>;

export const miterEdgeStateSchema = z.enum(['NONE', 'MITER_45', 'CUSTOM_DEG']);
export type MiterEdgeState = z.infer<typeof miterEdgeStateSchema>;

export const staveEdgeMiterSchema = z.strictObject({
  kind: miterEdgeStateSchema,
  angleDeg: z.number().min(0).lt(90),
});
export type StaveEdgeMiter = z.infer<typeof staveEdgeMiterSchema>;

export const staveJointToPrevSchema = z.strictObject({
  kind: staveJointKindSchema,
  angleDeg: z.number().gt(-180).lt(180),
  deductFrom: z.enum(['PREV', 'CURR', 'NEITHER']),
  offsetZMm: z.number().optional(),
});
export type StaveJointToPrev = z.infer<typeof staveJointToPrevSchema>;

export const staveIntegrityModeSchema = z.enum([
  'SEPARATE',
  'CONNECTED_TO_END',
  'MONOLITHIC_BLANK',
]);
export type StaveIntegrityMode = z.infer<typeof staveIntegrityModeSchema>;

export const staveMiterTimingSchema = z.enum(['BEFORE_COATING', 'AFTER_COATING']);
export type StaveMiterTiming = z.infer<typeof staveMiterTimingSchema>;

export const staveMiterEdgesSchema = z.strictObject({
  left: staveEdgeMiterSchema,
  right: staveEdgeMiterSchema,
  top: staveEdgeMiterSchema.optional(),
  bottom: staveEdgeMiterSchema.optional(),
});
export type StaveMiterEdges = z.infer<typeof staveMiterEdgesSchema>;

const defaultMiterEdges = (): StaveMiterEdges => ({
  left: { kind: 'NONE', angleDeg: 0 },
  right: { kind: 'NONE', angleDeg: 0 },
});

export const staveSpecSchema = z.strictObject({
  id: identifier,
  label: z.string().trim().min(1).optional(),
  quantity: z.literal(1).default(1),
  widthMm: positiveMm,
  heightMm: positiveMm,
  thicknessMm: positiveMm,
  lockedWidth: z.boolean().optional(),
  role: columnFaceRoleSchema.default('VISIBLE_FACADE'),
  jointToPrev: staveJointToPrevSchema.optional(),
  miterEdges: staveMiterEdgesSchema.default(defaultMiterEdges),
  grainDirection: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE']).optional(),
  bookmatchGroup: identifier.optional(),
  grainSequence: z.int().nonnegative().optional(),
  materialId: identifier.optional(),
  materialType: z.string().trim().min(1).optional(),
  finish: z.string().trim().min(1).optional(),
  surface: staveSurfaceSpecSchema.optional(),
  canvas: faceCanvasSchema.optional(),
  assemblyGroupId: z.string().trim().min(1).nullable().optional(),
  integrityMode: staveIntegrityModeSchema.optional(),
  miterTiming: staveMiterTimingSchema.optional(),
});
export type StaveSpec = z.infer<typeof staveSpecSchema>;
export type StaveSpecInput = z.input<typeof staveSpecSchema>;

export const columnChainSpecSchema = z.strictObject({
  kind: z.enum(['STAVE_CHAIN', 'COMPOSITE_STRIPS']),
  mode: z.literal('STAVE_CHAIN').optional(),
  axisOrientation: z.enum(['VERTICAL', 'HORIZONTAL']).optional(),
  dimensionBasis: dimensionBasisSchema.default('FINISHED_FACE'),
  widthDistribution: widthDistributionSchema.default('AUTO_FROM_FORM'),
  form: columnFormSchema.optional(),
  outerWidthMm: positiveMm.optional(),
  outerDepthMm: positiveMm.optional(),
  heightMm: positiveMm.optional(),
  thicknessMm: positiveMm.optional(),
  closedLoop: z.boolean().optional(),
  closureGapThresholdMm: positiveMm.optional(),
  generateBulkheads: z.boolean().optional(),
  bulkheadSpacingMm: positiveMm.optional(),
  bulkheadClearanceMm: nonNegativeMm.optional(),
  pressOversizePerSideMm: nonNegativeMm.optional(),
  cncTrimOversizePerSideMm: nonNegativeMm.optional(),
  materialId: identifier.optional(),
  materialType: z.string().trim().min(1).optional(),
  finish: z.string().trim().min(1).optional(),
  bookmatchGroup: identifier.optional(),
  grainSequence: z.int().nonnegative().optional(),
  staves: z.array(staveSpecSchema).min(1),
}).superRefine((spec, ctx) => {
  const seen = new Set<string>();
  for (let i = 0; i < spec.staves.length; i++) {
    const id = spec.staves[i]!.id;
    if (seen.has(id)) {
      ctx.addIssue({
        code: 'custom',
        path: ['staves', i, 'id'],
        message: `Duplicate stave id "${id}" in column chain.`,
      });
    }
    seen.add(id);
  }
});
export type ColumnChainSpec = z.infer<typeof columnChainSpecSchema>;
export type ColumnChainSpecInput = z.input<typeof columnChainSpecSchema>;

// ============================================================================
// RECT_FILLETED Schemas (Prepared for M2 / Phase 4)
// ============================================================================

export const cornerKindSchema = z.enum(['SHARP', 'CHAMFER', 'FILLET']);
export type CornerKind = z.infer<typeof cornerKindSchema>;

export const cornerSpecSchema = z.strictObject({
  kind: cornerKindSchema,
  radiusMm: nonNegativeMm,
  dxMm: nonNegativeMm,
  dyMm: nonNegativeMm,
}).superRefine((corner, ctx) => {
  if (corner.kind === 'FILLET' && corner.radiusMm <= 0) {
    ctx.addIssue({
      code: 'custom',
      path: ['radiusMm'],
      message: 'FILLET corner requires positive radiusMm.',
    });
  }
  if (corner.kind === 'CHAMFER' && (corner.dxMm <= 0 || corner.dyMm <= 0)) {
    ctx.addIssue({
      code: 'custom',
      path: ['dxMm'],
      message: 'CHAMFER corner requires positive dxMm and dyMm.',
    });
  }
});
export type CornerSpec = z.infer<typeof cornerSpecSchema>;

export const curveConstructionMethodSchema = z.enum([
  'AUTO',
  'SOLID_MACHINED',
  'SOLID_LAMINATED',
  '5+3',
  '3+3+3',
  'Kerf 16+3',
  'SEGMENTED_FACETED',
]);
export type CurveConstructionMethod = z.infer<typeof curveConstructionMethodSchema>;

export const rectFilletedSpecSchema = z.strictObject({
  kind: z.literal('RECT_FILLETED'),
  widthMm: positiveMm,
  depthMm: positiveMm,
  heightMm: positiveMm,
  thicknessMm: positiveMm,
  openBack: z.boolean(),
  corners: z.strictObject({
    tl: cornerSpecSchema,
    tr: cornerSpecSchema,
    bl: cornerSpecSchema,
    br: cornerSpecSchema,
  }),
  constructionMethod: curveConstructionMethodSchema,
  shellMode: z.enum(['SEPARATE_PIECES', 'CONTINUOUS_SHELL']),
  generateBulkheads: z.boolean().optional(),
  bulkheadSpacingMm: positiveMm.optional(),
  bulkheadClearanceMm: nonNegativeMm.optional(),
  materialId: identifier.optional(),
  sheetId: identifier.optional(),
  staveOverrides: z.record(z.string(), staveSpecSchema.partial()).optional(),
});
export type RectFilletedSpec = z.infer<typeof rectFilletedSpecSchema>;

// ============================================================================
// Phase 8 COMPOSITE_PROJECT Schemas (Multi-Part / Coffee Bar)
// ============================================================================

export const transform3DSchema = z.strictObject({
  xMm: z.number(),
  yMm: z.number(),
  zMm: z.number(),
  rotYDeg: z.number().default(0),
});
export type Transform3D = z.infer<typeof transform3DSchema>;

export const compositeProjectSubItemKindSchema = z.enum([
  'FLAT_PANEL',
  'COLUMN',
  'CURVE_ARCH',
  'ACCESSORY',
]);
export type CompositeProjectSubItemKind = z.infer<typeof compositeProjectSubItemKindSchema>;

export const compositeProjectSubItemSchema = z.strictObject({
  subItemId: identifier,
  label: z.string().trim().min(1).optional(),
  kind: compositeProjectSubItemKindSchema,
  spec: z.record(z.string(), z.unknown()),
  transform3D: transform3DSchema.default({ xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 }),
  assemblyGroupId: z.string().trim().min(1).nullable().optional(),
});
export type CompositeProjectSubItem = z.infer<typeof compositeProjectSubItemSchema>;

export const studioCompositeProjectSpecSchema = z.strictObject({
  partName: z.string().trim().min(1).optional(),
  category: z.string().trim().min(1).optional(),
  materialId: identifier.optional(),
  materialType: z.string().trim().min(1).optional(),
  finish: z.string().trim().min(1).optional(),
  bindingMode: z.enum(['STRICT_SLOT_BINDING', 'DYNAMIC_POOL_BINDING']).optional(),
  assemblyRoute: z.array(z.string().trim().min(1)).optional(),
  subItems: z.array(compositeProjectSubItemSchema).min(1),
}).superRefine((proj, ctx) => {
  const seen = new Set<string>();
  for (let i = 0; i < proj.subItems.length; i++) {
    const id = proj.subItems[i]!.subItemId;
    if (seen.has(id)) {
      ctx.addIssue({
        code: 'custom',
        path: ['subItems', i, 'subItemId'],
        message: `Duplicate subItemId "${id}" in COMPOSITE_PROJECT.`,
      });
    }
    seen.add(id);
  }
});
export type StudioCompositeProjectSpec = z.infer<typeof studioCompositeProjectSpecSchema>;
export type StudioCompositeProjectSpecInput = z.input<typeof studioCompositeProjectSpecSchema>;


// ============================================================================
// SOURCE: packages/wood-engine/src/geometry/surface/surface-schema.ts (lines 1-239 of 239)
// ============================================================================
import { z } from 'zod';
import {
  identifier,
  nonNegativeMm,
  positiveMm,
} from '../../validation/geometry-validation.js';
import { faceCanvasSchema } from '../face-canvas.js';
import { faceFeatureOpSchema } from './face-features.js';

export const surfaceMarginsSchema = z.strictObject({
  top: nonNegativeMm,
  bottom: nonNegativeMm,
  left: nonNegativeMm,
  right: nonNegativeMm,
});
export type SurfaceMargins = z.infer<typeof surfaceMarginsSchema>;

export const surfaceOrientationSchema = z.enum(['VERTICAL', 'HORIZONTAL']);
export type SurfaceOrientation = z.infer<typeof surfaceOrientationSchema>;

export const surfaceRefEdgeSchema = z.enum(['LEFT', 'RIGHT', 'TOP', 'BOTTOM']);
export type SurfaceRefEdge = z.infer<typeof surfaceRefEdgeSchema>;

export const surfaceSpanModeSchema = z.enum([
  'FULL',
  'MARGINED',
  'FULL_LENGTH',
  'CUSTOM_SPAN',
]);
export type SurfaceSpanMode = z.infer<typeof surfaceSpanModeSchema>;

// Layer 1: Pinned Base Catalog Template Snapshot
export const surfaceTemplateSnapshotSchema = z.strictObject({
  templateId: identifier.optional(),
  modelCode: z.string().trim().min(1).optional(),
  code: z.string().trim().min(1).optional(),
  variant: z.string().trim().min(1).optional(),
  category: z.enum([
    'FACE_CANVAS',
    'DOOR_STYLE',
    'COLUMN_PRESET',
    'CURVE_PRESET',
    'OPTION_BUNDLE',
    'COMPOSITE_PROJECT',
    'PARAMETRIC_ASSEMBLY',
    'TRIM_STYLE',
  ]).optional(),
  templateType: z.enum([
    'FACE_CANVAS',
    'DOOR_STYLE',
    'COLUMN_PRESET',
    'CURVE_PRESET',
    'OPTION_BUNDLE',
    'COMPOSITE_PROJECT',
    'PARAMETRIC_ASSEMBLY',
    'TRIM_STYLE',
  ]).optional(),
  displayCategory: z.string().trim().min(1).optional(),
  folderName: z.string().trim().min(1).optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
  nameFa: z.string().trim().min(1).optional(),
  level: z.enum(['KARDO_DEFAULT', 'WORKSHOP_SHARED', 'USER_PERSONAL']).optional(),
  schemaVersion: z.int().positive().optional(),
  appliedAtIso: z.string().trim().min(1).optional(),
  pinnedMargins: surfaceMarginsSchema.optional(),
  pinnedGrooves: z.array(z.record(z.string(), z.unknown())).optional(),
  payloadSnapshot: z.record(z.string(), z.unknown()).optional(),
});
export type SurfaceTemplateSnapshot = z.infer<typeof surfaceTemplateSnapshotSchema>;

// Layer 2: Parametric Machining Operations
export const doorFrameOpSchema = z.strictObject({
  id: identifier,
  kind: z.literal('DOOR_FRAME'),
  margins: surfaceMarginsSchema,
  depthMm: nonNegativeMm.optional(),
  frameWidthMm: positiveMm.optional(),
  profile: z.enum(['SHAKER', 'DOUBLE_FRAME', 'ARCH']).optional(),
  modelCode: z.string().trim().min(1).optional(),
  label: z.string().trim().min(1).optional(),
});
export type DoorFrameMachiningOp = z.infer<typeof doorFrameOpSchema>;

export const flutedOpSchema = z.strictObject({
  id: identifier,
  kind: z.literal('FLUTED'),
  orientation: surfaceOrientationSchema.default('VERTICAL'),
  lineCount: z.int().positive().optional(),
  pitchMm: positiveMm.optional(),
  firstCenterMm: nonNegativeMm.optional(),
  grooveWidthMm: positiveMm.optional(),
  depthMm: nonNegativeMm.default(5),
  withFrame: z.boolean().default(false),
  margins: surfaceMarginsSchema.default({ top: 0, bottom: 0, left: 0, right: 0 }),
  label: z.string().trim().min(1).optional(),
});
export type FlutedMachiningOp = z.infer<typeof flutedOpSchema>;

export const kafTarashOpSchema = z.strictObject({
  id: identifier,
  kind: z.literal('KAF_TARASH'),
  segments: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  split: surfaceOrientationSchema.default('VERTICAL'),
  dividerGapMm: nonNegativeMm.default(40),
  depthMm: nonNegativeMm.default(6),
  margins: surfaceMarginsSchema.default({ top: 60, bottom: 60, left: 60, right: 60 }),
  label: z.string().trim().min(1).optional(),
});
export type KafTarashMachiningOp = z.infer<typeof kafTarashOpSchema>;

export const cncGrooveOpSchema = z.strictObject({
  id: identifier,
  kind: z.literal('CNC_GROOVE'),
  orientation: surfaceOrientationSchema.optional(),
  refEdge: surfaceRefEdgeSchema,
  offsetMm: z.number(),
  widthMm: positiveMm,
  depthMm: nonNegativeMm,
  spanMode: surfaceSpanModeSchema.default('FULL'),
  startMarginMm: z.number().default(0),
  endMarginMm: z.number().default(0),
  label: z.string().trim().min(1).optional(),
});
export type CncGrooveMachiningOp = z.infer<typeof cncGrooveOpSchema>;

export const machiningOperationSchema = z.discriminatedUnion('kind', [
  doorFrameOpSchema,
  flutedOpSchema,
  kafTarashOpSchema,
  cncGrooveOpSchema,
]);
export type MachiningOperation = z.infer<typeof machiningOperationSchema>;
export type MachiningOperationInput = z.input<typeof machiningOperationSchema>;

// Layer 3: Installed Surface Elements / Consumables
export const surfaceElementBaseFields = {
  id: identifier,
  orientation: surfaceOrientationSchema.optional(),
  refEdge: surfaceRefEdgeSchema,
  offsetMm: z.number(),
  widthMm: positiveMm,
  depthMm: z.number(),
  spanMode: surfaceSpanModeSchema.default('FULL'),
  startMarginMm: z.number().default(0),
  endMarginMm: z.number().default(0),
  label: z.string().trim().min(1).optional(),
};

export const lightLinerElementSchema = z.strictObject({
  ...surfaceElementBaseFields,
  kind: z.literal('LIGHT_LINER'),
  variant: z.enum(['recessed', 'surface']).default('recessed'),
});
export type LightLinerElement = z.infer<typeof lightLinerElementSchema>;

export const steelStripElementSchema = z.strictObject({
  ...surfaceElementBaseFields,
  kind: z.literal('STEEL_STRIP'),
  variant: z.enum(['gold', 'silver', 'black']).default('gold'),
  mountMode: z.enum(['recessed', 'surface']).optional(),
});
export type SteelStripElement = z.infer<typeof steelStripElementSchema>;

export const surfaceElementSchema = z.discriminatedUnion('kind', [
  lightLinerElementSchema,
  steelStripElementSchema,
]);
export type SurfaceElement = z.infer<typeof surfaceElementSchema>;
export type SurfaceElementInput = z.input<typeof surfaceElementSchema>;

// Layer 4: Independent Accessories (CAPITAL, SHELF, STEMWARE_RACK)
export const accessoryKindSchema = z.enum(['CAPITAL', 'SHELF', 'STEMWARE_RACK']);
export type AccessoryKind = z.infer<typeof accessoryKindSchema>;

export const accessoryModeSchema = z.enum([
  'MACHINING_ONLY',
  'INDEPENDENT_PART',
  'HARDWARE_ACCESSORY',
]);
export type AccessoryMode = z.infer<typeof accessoryModeSchema>;

export const independentAccessorySchema = z.strictObject({
  id: identifier,
  kind: accessoryKindSchema,
  mode: accessoryModeSchema,
  label: z.string().trim().min(1).optional(),
  position: z.enum(['TOP', 'BOTTOM', 'CUSTOM']).optional(),
  face: z.enum(['FRONT', 'BACK', 'BOTTOM']).optional(),
  xMm: nonNegativeMm.optional(),
  yMm: nonNegativeMm.optional(),
  offsetYMm: nonNegativeMm.optional(),
  widthMm: positiveMm.optional(),
  depthMm: positiveMm.optional(),
  heightMm: positiveMm.optional(),
  thicknessMm: positiveMm.optional(),
  railCount: z.int().positive().optional(),
  pitchMm: positiveMm.optional(),
  slotWidthMm: positiveMm.optional(),
  margins: surfaceMarginsSchema.optional(),
  clearanceTopMm: nonNegativeMm.optional(),
  clearanceBottomMm: nonNegativeMm.optional(),
  quantity: z.int().positive().default(1),
  materialId: identifier.optional(),
  materialType: z.string().trim().min(1).optional(),
  slotDepthMm: nonNegativeMm.optional(),
  sku: z.string().trim().min(1).optional(),
});
export type IndependentAccessory = z.infer<typeof independentAccessorySchema>;
export type IndependentAccessoryInput = z.input<typeof independentAccessorySchema>;

// Unified 4-Layer Stave/Door Surface Spec
export const staveSurfaceSpecSchema = z.strictObject({
  appliedTemplateSnapshot: surfaceTemplateSnapshotSchema.optional(),
  machiningOperations: z.array(machiningOperationSchema).optional(),
  surfaceElements: z.array(surfaceElementSchema).optional(),
  independentAccessories: z.array(independentAccessorySchema).optional(),
  faceCanvas: faceCanvasSchema.optional(),
  faceFeatures: z.array(faceFeatureOpSchema).optional(),
});
export type StaveSurfaceSpec = z.infer<typeof staveSurfaceSpecSchema>;
export type StaveSurfaceSpecInput = z.input<typeof staveSurfaceSpecSchema>;

export function inferOrientationFromRefEdge(refEdge: SurfaceRefEdge): SurfaceOrientation {
  return refEdge === 'LEFT' || refEdge === 'RIGHT' ? 'VERTICAL' : 'HORIZONTAL';
}

export function isOrientationRefEdgeConsistent(
  orientation: SurfaceOrientation,
  refEdge: SurfaceRefEdge,
): boolean {
  if (orientation === 'VERTICAL') return refEdge === 'LEFT' || refEdge === 'RIGHT';
  return refEdge === 'TOP' || refEdge === 'BOTTOM';
}

export function normalizeSpanMode(spanMode: SurfaceSpanMode): 'FULL' | 'MARGINED' {
  if (spanMode === 'MARGINED' || spanMode === 'CUSTOM_SPAN') return 'MARGINED';
  return 'FULL';
}


// ============================================================================
// SOURCE: packages/wood-engine/src/geometry/trim/trim-schema.ts (lines 1-239 of 239)
// ============================================================================
import { z } from 'zod';
import {
  identifier,
  nonNegativeMm,
  positiveMm,
} from '../../validation/geometry-validation.js';
import { doublingSpecSchema } from '../../manufacturing/doubling.js';

export const trimCategorySchema = z.enum([
  'CROWN',
  'PLINTH',
  'UNDER_LIGHT_STRIP',
  'UNDER_LIGHT_COVER',
]);
export type TrimCategory = z.infer<typeof trimCategorySchema>;

export const trimProductionMethodSchema = z.enum(['CNC_SHEET', 'MOLDER_PLANER']);
export type TrimProductionMethod = z.infer<typeof trimProductionMethodSchema>;

export const trimHeightBasisSchema = z.enum(['MAIN_BODY', 'OVERALL_FACE']);
export type TrimHeightBasis = z.infer<typeof trimHeightBasisSchema>;

export const trimLengthInputModeSchema = z.enum(['TOTAL_METERS', 'EXPLICIT_SEGMENTS']);
export type TrimLengthInputMode = z.infer<typeof trimLengthInputModeSchema>;

export const trimStickPolicySchema = z.enum([
  'MIN_STICKS_EXACT_REMAINDER',
  'EQUAL_STICKS',
  'ROUND_UP_FULL_STICKS',
]);
export type TrimStickPolicy = z.infer<typeof trimStickPolicySchema>;

export const trimBodyProfileSchema = z.enum([
  'FLAT',
  'TWO_STEP',
  'THREE_STEP',
  'ARCHED',
  'CLASSIC_OGEE',
  'FLUTED',
]);
export type TrimBodyProfile = z.infer<typeof trimBodyProfileSchema>;

export const trimEdgeCutSchema = z.enum([
  'SQUARE_90',
  'MITER_45_OUTER',
  'MITER_45_INNER',
]);
export type TrimEdgeCut = z.infer<typeof trimEdgeCutSchema>;

export const trimTopCapModeSchema = z.enum([
  'NONE',
  'SEPARATE_GLUED',
  'DOUBLED_PROCESSED',
]);
export type TrimTopCapMode = z.infer<typeof trimTopCapModeSchema>;

export const trimTopCapProfileSchema = z.enum([
  'FLAT',
  'CHAMFER_45',
  'BULLNOSE',
  'STEPPED',
  'CLASSIC_BIT',
]);
export type TrimTopCapProfile = z.infer<typeof trimTopCapProfileSchema>;

export const trimBackerModeSchema = z.enum([
  'NONE',
  'GLUED_BACK',
  'GLUED_UNDER',
  'MITER_45',
]);
export type TrimBackerMode = z.infer<typeof trimBackerModeSchema>;

export const trimUnderCrownModeSchema = z.enum([
  'NONE',
  'SEPARATE_STRIP',
  'COMBINED_L_BACKER',
]);
export type TrimUnderCrownMode = z.infer<typeof trimUnderCrownModeSchema>;

export const trimCoatingModeSchema = z.enum([
  'RAW',
  'POLYURETHANE',
  'PVC_MEMBRANE',
  'NATURAL_VENEER',
]);
export type TrimCoatingMode = z.infer<typeof trimCoatingModeSchema>;

export const trimSegmentSchema = z.strictObject({
  id: identifier,
  label: z.string().trim().min(1).optional(),
  lengthMm: positiveMm,
  leftEnd: trimEdgeCutSchema.default('SQUARE_90'),
  rightEnd: trimEdgeCutSchema.default('SQUARE_90'),
  quantity: z.int().positive().default(1),
});
export type TrimSegmentSpec = z.infer<typeof trimSegmentSchema>;
export type TrimSegmentSpecInput = z.input<typeof trimSegmentSchema>;

export const trimMainBodySchema = z.strictObject({
  heightMm: positiveMm.default(100),
  heightBasis: trimHeightBasisSchema.default('MAIN_BODY'),
  thicknessMm: positiveMm.default(18),
  profile: trimBodyProfileSchema.default('THREE_STEP'),
  profileDepthMm: nonNegativeMm.optional(),
  topEdgeCut: z.enum(['SQUARE_90', 'MITER_45']).default('SQUARE_90'),
  bottomEdgeCut: z.enum(['SQUARE_90', 'MITER_45']).default('SQUARE_90'),
  doubling: doublingSpecSchema.optional(),
});
export type TrimMainBodySpec = z.infer<typeof trimMainBodySchema>;

export const trimTopCapSchema = z.strictObject({
  mode: trimTopCapModeSchema.default('NONE'),
  depthMm: positiveMm.default(45),
  overhangFrontMm: nonNegativeMm.default(22),
  thicknessMm: positiveMm.default(18),
  profile: trimTopCapProfileSchema.default('STEPPED'),
  bitCode: z.string().trim().min(1).optional(),
  joinMethod: z.enum(['GLUE_PIN', 'GROOVE_TONGUE', 'MITER_45']).default('GLUE_PIN'),
  doubling: doublingSpecSchema.optional(),
});
export type TrimTopCapSpec = z.infer<typeof trimTopCapSchema>;

export const trimBackerSchema = z.strictObject({
  mode: trimBackerModeSchema.default('NONE'),
  widthMm: positiveMm.default(45),
  thicknessMm: positiveMm.default(18),
  visibleToFinish: z.boolean().default(false),
});
export type TrimBackerSpec = z.infer<typeof trimBackerSchema>;

export const trimUnderCrownSchema = z.strictObject({
  mode: trimUnderCrownModeSchema.default('NONE'),
  widthMm: positiveMm.default(35),
  thicknessMm: positiveMm.default(18),
  visibleToFinish: z.boolean().default(true),
});
export type TrimUnderCrownSpec = z.infer<typeof trimUnderCrownSchema>;

export const trimLinerChannelSchema = z.strictObject({
  enabled: z.boolean().default(false),
  mountMode: z.enum(['RECESSED', 'SURFACE']).default('RECESSED'),
  sectionKind: z.enum(['STRAIGHT', 'FLANGED_FLUSH', 'ANGLED_45']).default('STRAIGHT'),
  widthMm: positiveMm.default(17),
  depthMm: nonNegativeMm.default(8),
  flangeWidthMm: positiveMm.optional(),
  flangeDepthMm: nonNegativeMm.optional(),
  anchorRef: z.enum(['FROM_FRONT', 'FROM_BACK', 'CENTER', 'TOP', 'BOTTOM']).default('FROM_FRONT'),
  offsetMm: nonNegativeMm.default(70),
  endMarginMm: nonNegativeMm.default(40),
  seamContinuous: z.boolean().default(true),
  wireExitHole: z
    .strictObject({
      enabled: z.boolean().default(true),
      diameterMm: positiveMm.default(10),
      side: z.enum(['LEFT', 'RIGHT', 'BOTH']).default('RIGHT'),
    })
    .optional(),
});
export type TrimLinerChannelSpec = z.infer<typeof trimLinerChannelSchema>;

export const trimCoverPanelSchema = z.strictObject({
  depthMm: positiveMm.default(320),
  thicknessMm: positiveMm.default(18),
  frontFlushMode: z.enum(['FLUSH_CARCASS', 'FLUSH_DOOR', 'OFFSET']).default('FLUSH_CARCASS'),
  frontOffsetMm: z.number().default(0),
  backClearanceMm: nonNegativeMm.default(0),
  frontReturnLipMm: nonNegativeMm.default(0),
  frontReturnJoin: z.enum(['NONE', 'MITER_45', 'GLUED_STRIP']).default('NONE'),
  doubling: doublingSpecSchema.optional(),
});
export type TrimCoverPanelSpec = z.infer<typeof trimCoverPanelSchema>;

export const linearTrimSpecSchema = z
  .strictObject({
    schemaVersion: z.literal(1).default(1),
    trimCategory: trimCategorySchema.default('CROWN'),
    partName: z.string().trim().min(1).optional(),
    styleCode: z.string().trim().min(1).optional(),
    productionMethod: trimProductionMethodSchema.default('CNC_SHEET'),
    molderStockKind: z.enum(['SHEET_STRIP', 'SOLID_WOOD']).default('SOLID_WOOD'),
    molderSpeciesFa: z.string().trim().min(1).optional(),
    molderCutterCode: z.string().trim().min(1).optional(),
    coatingMode: trimCoatingModeSchema.default('POLYURETHANE'),

    lengthInputMode: trimLengthInputModeSchema.default('TOTAL_METERS'),
    totalLengthMm: positiveMm.optional(),
    preferredStickLengthMm: positiveMm.optional(),
    stickPolicy: trimStickPolicySchema.default('MIN_STICKS_EXACT_REMAINDER'),
    cornerCount90: z.int().nonnegative().default(0),
    cornerAllowanceMm: nonNegativeMm.default(25),
    segments: z.array(trimSegmentSchema).optional(),
    unitWidthsMm: z.array(positiveMm).optional(),

    mainBody: trimMainBodySchema.default(() => trimMainBodySchema.parse({})),
    topCap: trimTopCapSchema.default(() => trimTopCapSchema.parse({})),
    backer: trimBackerSchema.default(() => trimBackerSchema.parse({})),
    underCrown: trimUnderCrownSchema.default(() => trimUnderCrownSchema.parse({})),
    setbackFromUnitFrontMm: z.number().default(0),

    underLightOrientation: z.enum(['VERTICAL_APRON', 'HORIZONTAL_STRIP']).default('VERTICAL_APRON'),
    coverPanel: trimCoverPanelSchema.optional(),
    linerChannel: trimLinerChannelSchema.optional(),
    plinthWaterproofSeal: z.boolean().default(false),
    edgeBandThicknessMm: nonNegativeMm.default(0),
    doubleSidedFinish: z.boolean().default(false),

    materialId: identifier.optional(),
    materialType: z.string().trim().min(1).optional(),
    finish: z.string().trim().min(1).optional(),
    substructureMaterialId: identifier.optional(),
    substructureMaterialType: z.string().trim().min(1).optional(),
    sheetId: identifier.optional(),
    cncBedId: identifier.optional(),
  })
  .superRefine((spec, ctx) => {
    if (spec.lengthInputMode === 'TOTAL_METERS' && spec.totalLengthMm === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['totalLengthMm'],
        message: 'totalLengthMm is required when lengthInputMode is TOTAL_METERS.',
      });
    }
    if (
      spec.lengthInputMode === 'EXPLICIT_SEGMENTS' &&
      (!spec.segments || spec.segments.length === 0) &&
      (!spec.unitWidthsMm || spec.unitWidthsMm.length === 0)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['segments'],
        message: 'At least one segment or unit width is required when lengthInputMode is EXPLICIT_SEGMENTS.',
      });
    }
  });

export type LinearTrimSpec = z.infer<typeof linearTrimSpecSchema>;
export type LinearTrimSpecInput = z.input<typeof linearTrimSpecSchema>;


// ============================================================================
// SOURCE: packages/wood-engine/src/geometry/parametric/schema.ts (lines 1-751 of 751)
// ============================================================================
import { z } from 'zod';
import { edgeBandsSchema, identifier, nonNegativeMm, positiveMm } from '../../validation/geometry-validation.js';
import { faceCanvasSchema } from '../face-canvas.js';
import { staveSurfaceSpecSchema } from '../surface/surface-schema.js';
import type { DfmIssue } from '../../validation/dfm.js';
import { materialRoleSchema } from '../../offcut-matching/index.js';

export const PARAMETRIC_MODEL_TYPE = 'PARAMETRIC_ASSEMBLY_V1' as const;
export const PARAMETRIC_MODEL_VERSION = 1 as const;
export const PARAMETRIC_SCHEMA_VERSION = 1 as const;

export const SUPPORTED_DRAFT_VERSIONS = [2] as const;
export const SUPPORTED_PARAMETRIC_MODEL_VERSIONS = [1] as const;

export const designLayerKindSchema = z.enum([
  'STRUCTURE',
  'FACADE',
  'INTERIOR',
  'SUBSTRUCTURE',
  'ACCESSORY',
  'CUSTOM',
]);
export type DesignLayerKind = z.infer<typeof designLayerKindSchema>;

export const designLayerSchema = z.strictObject({
  layerId: identifier,
  kind: designLayerKindSchema,
  nameFa: z.string().trim().min(1),
  visible: z.boolean().default(true),
  locked: z.boolean().default(false),
  sortOrder: z.number().int().nonnegative(),
  builtIn: z.boolean().default(false),
});
export type DesignLayer = z.infer<typeof designLayerSchema>;

export function createDefaultDesignLayers(): DesignLayer[] {
  return [
    { layerId: 'layer-structure', kind: 'STRUCTURE', nameFa: 'سازه', visible: true, locked: false, sortOrder: 0, builtIn: true },
    { layerId: 'layer-facade', kind: 'FACADE', nameFa: 'نما', visible: true, locked: false, sortOrder: 1, builtIn: true },
    { layerId: 'layer-interior', kind: 'INTERIOR', nameFa: 'داخل', visible: true, locked: false, sortOrder: 2, builtIn: true },
    { layerId: 'layer-substructure', kind: 'SUBSTRUCTURE', nameFa: 'زیرسازی', visible: true, locked: false, sortOrder: 3, builtIn: true },
    { layerId: 'layer-accessory', kind: 'ACCESSORY', nameFa: 'اکسسوری', visible: true, locked: false, sortOrder: 4, builtIn: true },
  ];
}

export const partVisibilityFlagsSchema = z.strictObject({
  hiddenInScene: z.boolean().default(false),
  exteriorVisible: z.boolean().default(true),
  concealedStructure: z.boolean().default(false),
  excludeFromBuild: z.boolean().default(false),
});
export type PartVisibilityFlags = z.infer<typeof partVisibilityFlagsSchema>;

export const valueProvenanceTierSchema = z.enum([
  'userInput',
  'inherited',
  'computed',
  'override',
]);
export type ValueProvenanceTier = z.infer<typeof valueProvenanceTierSchema>;

export const partFieldOverrideSchema = z.strictObject({
  value: z.unknown(),
  provenance: valueProvenanceTierSchema.default('override'),
  isOverridden: z.boolean().default(true),
  baseValue: z.unknown().optional(),
  conflictPolicy: z.enum(['KEEP_DETACHED', 'ADAPT', 'REMOVE', 'REVERT_TO_DEFAULT']).optional(),
});
export type PartFieldOverride = z.infer<typeof partFieldOverrideSchema>;

export const partOverrideConflictSchema = z.strictObject({
  conflictId: identifier,
  partId: identifier,
  partLabel: z.string().optional(),
  semanticRole: z.string().optional(),
  field: z.string().trim().min(1),
  reason: z.string().trim().min(1),
  resolutionActions: z.array(z.enum(['keep_detached', 'adapt', 'remove', 'revert_to_default'])),
});
export type PartOverrideConflict = z.infer<typeof partOverrideConflictSchema>;

export const partSemanticRoleSchema = z.enum([
  'SIDE_LEFT',
  'SIDE_RIGHT',
  'TOP',
  'BOTTOM',
  'BACK',
  'SHELF',
  'FLOATING_SHELF',
  'DIVIDER',
  'DOOR',
  'GLASS_INFILL',
  'DRAWER_FRONT',
  'DRAWER_SIDE_LEFT',
  'DRAWER_SIDE_RIGHT',
  'DRAWER_BACK',
  'DRAWER_BOTTOM',
  'DRAWER_BOX',
  'PLINTH',
  'COUNTERTOP',
  'ARCH_FACIA',
  'COLUMN_STAVE',
  'WATERFALL',
  'STEMWARE_RACK',
  'CUSTOM',
]);
export type PartSemanticRole = z.infer<typeof partSemanticRoleSchema>;

export const partOrientationSchema = z.enum([
  'VERTICAL_SIDE',
  'HORIZONTAL_BOARD',
  'VERTICAL_FACE',
  'CUSTOM',
]);
export type PartOrientation = z.infer<typeof partOrientationSchema>;

export const localTransformMmSchema = z.strictObject({
  xMm: z.number(),
  yMm: z.number(),
  zMm: z.number(),
  rotXDeg: z.number().default(0),
  rotYDeg: z.number().default(0),
  rotZDeg: z.number().default(0),
});
export type ParametricLocalTransformMm = z.infer<typeof localTransformMmSchema>;

export const partFaceSpecSchema = z.strictObject({
  faceId: identifier,
  canvas: faceCanvasSchema.optional(),
  surface: staveSurfaceSpecSchema.optional(),
  features: z.array(z.record(z.string(), z.unknown())).optional(),
  cncOps: z.array(z.record(z.string(), z.unknown())).optional(),
});
export type PartFaceSpec = z.infer<typeof partFaceSpecSchema>;

export const parametricPartSchema = z.strictObject({
  partId: identifier,
  partKey: identifier,
  label: z.string().trim().min(1),
  semanticRole: partSemanticRoleSchema,
  layerId: identifier.default('layer-structure'),
  orientation: partOrientationSchema.default('VERTICAL_FACE'),
  dimsMm: z.strictObject({
    widthMm: positiveMm,
    heightMm: positiveMm,
    thicknessMm: positiveMm,
  }),
  localTransformMm: localTransformMmSchema.default({
    xMm: 0,
    yMm: 0,
    zMm: 0,
    rotXDeg: 0,
    rotYDeg: 0,
    rotZDeg: 0,
  }),
  materialId: identifier.optional(),
  materialType: z.string().trim().min(1).optional(),
  materialRole: materialRoleSchema.optional(),
  finish: z.string().trim().min(1).optional(),
  grainDirection: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE']).optional(),
  edgeBandsMm: edgeBandsSchema.optional(),
  pressOversizePerSideMm: nonNegativeMm.optional(),
  cncTrimOversizePerSideMm: nonNegativeMm.optional(),
  ignoreUnderMm: nonNegativeMm.optional(),
  requiresVacuum: z.boolean().optional(),
  requiresCnc: z.boolean().optional(),
  sheetNestable: z.boolean().optional(),
  materialCostExempt: z.boolean().optional(),
  isHardwareAccessory: z.boolean().optional(),
  isGlass: z.boolean().optional(),
  sku: z.string().trim().min(1).optional(),
  sheetId: identifier.optional(),
  cncBedId: identifier.optional(),
  visibilityFlags: partVisibilityFlagsSchema.default({
    hiddenInScene: false,
    exteriorVisible: true,
    concealedStructure: false,
    excludeFromBuild: false,
  }),
  locked: z.boolean().default(false),
  overrides: z.record(z.string(), partFieldOverrideSchema).optional(),
  faces: z.record(z.string(), partFaceSpecSchema).default({}),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type ParametricPart = z.infer<typeof parametricPartSchema>;
export type ParametricPartInput = z.input<typeof parametricPartSchema>;

export const parametricJointKindSchema = z.enum([
  'MITER',
  'BUTT_NO_DEDUCT',
  'UNDER_OVER',
  'OVER_UNDER',
  'INSET',
  'GROOVE',
  'SPACED',
  'FREE',
]);
export type ParametricJointKind = z.infer<typeof parametricJointKindSchema>;

export const partJointRelationSchema = z.strictObject({
  jointId: identifier,
  partAId: identifier,
  edgeOrFaceA: identifier,
  partBId: identifier,
  edgeOrFaceB: identifier,
  kind: parametricJointKindSchema,
  deductFrom: z.enum(['PART_A', 'PART_B', 'NEITHER']),
  clearanceMm: nonNegativeMm.default(0),
  angleDeg: z.number().optional(),
  grooveDepthMm: nonNegativeMm.optional(),
  grooveEngagementMm: nonNegativeMm.optional(),
  grooveSetbackMm: nonNegativeMm.optional(),
});
export type PartJointRelation = z.infer<typeof partJointRelationSchema>;
export type PartJointRelationInput = z.input<typeof partJointRelationSchema>;

export const backPanelModeSchema = z.enum(['NONE', 'OVERLAY', 'INSET', 'GROOVED']);
export type BackPanelMode = z.infer<typeof backPanelModeSchema>;

export const backPanelConfigSchema = z.strictObject({
  mode: backPanelModeSchema.default('NONE'),
  widthMm: positiveMm.optional(),
  heightMm: positiveMm.optional(),
  thicknessMm: positiveMm.default(8),
  grooveEngagementMm: nonNegativeMm.default(6),
  setbackFromRearMm: nonNegativeMm.default(18),
  veneerOrientation: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE']).default('NONE'),
  affectsOverallDepth: z.boolean().default(false),
  exteriorVisible: z.boolean().default(false),
  materialId: identifier.optional(),
  materialType: z.string().trim().min(1).optional(),
  hasManualOperations: z.boolean().optional(),
});
export type BackPanelConfig = z.infer<typeof backPanelConfigSchema>;
export type BackPanelConfigInput = z.input<typeof backPanelConfigSchema>;

export const parametricConstraintKindSchema = z.enum([
  'FIXED_DIM',
  'EDGE_OFFSET',
  'GAP_BETWEEN',
  'ALIGN',
  'EQUAL_SPLIT',
  'MANUAL_POS',
]);
export type ParametricConstraintKind = z.infer<typeof parametricConstraintKindSchema>;

export const parametricConstraintSchema = z.strictObject({
  constraintId: identifier,
  kind: parametricConstraintKindSchema,
  targetPartId: identifier,
  targetVar: z.enum(['widthMm', 'heightMm', 'depthMm', 'thicknessMm', 'xMm', 'yMm', 'zMm']).optional(),
  referencePartId: identifier.optional(),
  referencePartIds: z.array(identifier).optional(),
  targetPartIds: z.array(identifier).optional(),
  axis: z.enum(['X', 'Y', 'Z']).optional(),
  alignMode: z.enum(['MIN', 'CENTER', 'MAX']).optional(),
  valueMm: z.number().optional(),
  gapsMm: z.union([z.number(), z.array(z.number())]).optional(),
  stepQuantumMm: positiveMm.optional(),
  enabled: z.boolean().default(true),
});
export type ParametricConstraint = z.infer<typeof parametricConstraintSchema>;
export type ParametricConstraintInput = z.input<typeof parametricConstraintSchema>;

export const parametricThicknessesSchema = z.strictObject({
  leftWallThicknessMm: positiveMm.optional(),
  rightWallThicknessMm: positiveMm.optional(),
  backPanelThicknessMm: positiveMm.optional(),
  topPanelThicknessMm: positiveMm.optional(),
  bottomPanelThicknessMm: positiveMm.optional(),
  shelfThicknessMm: positiveMm.optional(),
});
export type ParametricThicknesses = z.infer<typeof parametricThicknessesSchema>;

export const parametricAssemblySpecSchema = z.strictObject({
  modelType: z.literal(PARAMETRIC_MODEL_TYPE),
  modelVersion: z.literal(PARAMETRIC_MODEL_VERSION),
  schemaVersion: z.number().int().positive().default(PARAMETRIC_SCHEMA_VERSION),
  assemblyKind: z.enum(['CARCASS', 'COFFEE_BAR', 'DECOR', 'ISLAND', 'CABINET', 'CUSTOM']).default('CARCASS'),
  partName: z.string().trim().min(1).optional(),
  overallDimsMm: z.strictObject({
    lengthMm: positiveMm,
    depthMm: positiveMm,
    heightMm: positiveMm,
  }),
  thicknesses: parametricThicknessesSchema.optional(),
  backPanel: backPanelConfigSchema.optional(),
  layers: z.array(designLayerSchema).optional(),
  parts: z.array(parametricPartSchema),
  joints: z.array(partJointRelationSchema).default([]),
  constraints: z.array(parametricConstraintSchema).default([]),
  furnitureConfig: z.record(z.string(), z.unknown()).optional(),
  overrideConflicts: z.array(partOverrideConflictSchema).optional(),
  materialId: identifier.optional(),
  materialType: z.string().trim().min(1).optional(),
  substructureMaterialId: identifier.optional(),
  substructureMaterialType: z.string().trim().min(1).optional(),
  finish: z.string().trim().min(1).optional(),
  sheetId: identifier.optional(),
  cncBedId: identifier.optional(),
  legacyBackup: z.record(z.string(), z.unknown()).optional(),
});
export type ParametricAssemblySpec = z.infer<typeof parametricAssemblySpecSchema>;
export type ParametricAssemblySpecInput = z.input<typeof parametricAssemblySpecSchema>;

// ============================================================================
// Model Detection, Schema Version Guard, Overrides & Duplication
// ============================================================================

export type DetectedAssemblyModel =
  | { modelType: 'PARAMETRIC_ASSEMBLY_V1'; modelVersion: number; isParametric: true }
  | { modelType: 'LEGACY_MANUAL'; modelVersion: 0; isParametric: false }
  | { modelType: 'STANDALONE_PART'; modelVersion: 0; isParametric: false }
  | { modelType: 'UNKNOWN'; modelVersion: number; isParametric: false };

export function detectAssemblyModel(row: {
  kind?: string;
  spec?: Record<string, unknown>;
}): DetectedAssemblyModel {
  const sp = row.spec ?? {};
  if (sp.modelType === PARAMETRIC_MODEL_TYPE || row.kind === 'PARAMETRIC_ASSEMBLY') {
    const mv = typeof sp.modelVersion === 'number' ? sp.modelVersion : 1;
    return { modelType: 'PARAMETRIC_ASSEMBLY_V1', modelVersion: mv, isParametric: true };
  }
  if (row.kind === 'COMPOSITE_PROJECT' || sp.modelType === 'LEGACY_MANUAL') {
    return { modelType: 'LEGACY_MANUAL', modelVersion: 0, isParametric: false };
  }
  if (row.kind === 'FLAT_PANEL' || row.kind === 'COLUMN' || row.kind === 'CURVE_ARCH') {
    return { modelType: 'STANDALONE_PART', modelVersion: 0, isParametric: false };
  }
  return { modelType: 'UNKNOWN', modelVersion: 0, isParametric: false };
}

export function validateSchemaVersion(payload: unknown):
  | { ok: true }
  | { ok: false; issue: DfmIssue } {
  if (!payload || typeof payload !== 'object') {
    return {
      ok: false,
      issue: {
        code: 'UNSUPPORTED_SCHEMA_VERSION',
        severity: 'BLOCKED',
        message: 'Payload is missing or not an object.',
        anchor: { field: 'schemaVersion' },
      },
    };
  }
  const rec = payload as Record<string, unknown>;

  if (rec.draftVersion !== undefined && rec.draftVersion !== 2) {
    return {
      ok: false,
      issue: {
        code: 'UNSUPPORTED_SCHEMA_VERSION',
        severity: 'BLOCKED',
        message: `Unsupported draftVersion (${String(rec.draftVersion)}). Supported versions: ${SUPPORTED_DRAFT_VERSIONS.join(', ')}.`,
        anchor: { field: 'draftVersion' },
      },
    };
  }

  if (rec.schemaVersion !== undefined) {
    const sv = rec.schemaVersion;
    if (typeof sv !== 'number' || ![1, 2, 3].includes(sv)) {
      return {
        ok: false,
        issue: {
          code: 'UNSUPPORTED_SCHEMA_VERSION',
          severity: 'BLOCKED',
          message: `Unsupported schemaVersion (${String(sv)}).`,
          anchor: { field: 'schemaVersion' },
        },
      };
    }
  }

  if (rec.modelVersion !== undefined && rec.modelVersion !== 1) {
    return {
      ok: false,
      issue: {
        code: 'UNSUPPORTED_SCHEMA_VERSION',
        severity: 'BLOCKED',
        message: `Unsupported modelVersion (${String(rec.modelVersion)}).`,
        anchor: { field: 'modelVersion' },
      },
    };
  }

  if (Array.isArray(rec.rows)) {
    for (let i = 0; i < rec.rows.length; i++) {
      const r = rec.rows[i];
      if (r && typeof r === 'object') {
        const sp = (r as Record<string, unknown>).spec;
        if (sp && typeof sp === 'object') {
          const spObj = sp as Record<string, unknown>;
          if (spObj.modelVersion !== undefined && spObj.modelVersion !== 1) {
            return {
              ok: false,
              issue: {
                code: 'UNSUPPORTED_SCHEMA_VERSION',
                severity: 'BLOCKED',
                message: `Row ${String((r as Record<string, unknown>).studioRowId ?? i)} uses unsupported modelVersion (${String(spObj.modelVersion)}).`,
                anchor: { field: `rows.${i}.spec.modelVersion` },
              },
            };
          }
          if (spObj.schemaVersion !== undefined && ![1, 2, 3].includes(Number(spObj.schemaVersion))) {
            return {
              ok: false,
              issue: {
                code: 'UNSUPPORTED_SCHEMA_VERSION',
                severity: 'BLOCKED',
                message: `Row ${String((r as Record<string, unknown>).studioRowId ?? i)} uses unsupported schemaVersion (${String(spObj.schemaVersion)}).`,
                anchor: { field: `rows.${i}.spec.schemaVersion` },
              },
            };
          }
        }
      }
    }
  }

  return { ok: true };
}

export function resetToInherited(
  part: ParametricPart,
  field: string,
  inheritedValue?: unknown,
): ParametricPart {
  if (!part.overrides || !(field in part.overrides)) {
    return part;
  }
  const fallbackVal = inheritedValue !== undefined ? inheritedValue : part.overrides[field]?.baseValue;
  const nextOverrides = { ...part.overrides };
  delete nextOverrides[field];
  const nextPart: ParametricPart = {
    ...part,
    overrides: Object.keys(nextOverrides).length > 0 ? nextOverrides : undefined,
  };
  if (field === 'widthMm' || field === 'heightMm' || field === 'thicknessMm') {
    if (typeof fallbackVal === 'number' && Number.isFinite(fallbackVal) && fallbackVal > 0) {
      nextPart.dimsMm = { ...nextPart.dimsMm, [field]: fallbackVal };
    }
  } else if (field === 'materialId') {
    if (typeof fallbackVal === 'string' && fallbackVal.trim()) {
      nextPart.materialId = fallbackVal;
    } else {
      delete nextPart.materialId;
    }
    delete nextPart.materialType;
  } else if (field === 'finish') {
    if (typeof fallbackVal === 'string' && fallbackVal.trim()) {
      nextPart.finish = fallbackVal;
    } else {
      delete nextPart.finish;
    }
  } else if (field === 'grainDirection') {
    if (fallbackVal === 'NONE' || fallbackVal === 'LENGTHWISE' || fallbackVal === 'WIDTHWISE') {
      nextPart.grainDirection = fallbackVal;
    } else {
      delete nextPart.grainDirection;
    }
  } else if (fallbackVal !== undefined && field in nextPart) {
    (nextPart as Record<string, unknown>)[field] = fallbackVal;
  }
  return nextPart;
}

export function resolvePartOverrideConflict(
  spec: ParametricAssemblySpec,
  conflictId: string,
  action: 'keep_detached' | 'adapt' | 'remove' | 'revert_to_default',
): ParametricAssemblySpec {
  const conflicts = spec.overrideConflicts ?? [];
  const conflict = conflicts.find(c => c.conflictId === conflictId);
  if (!conflict) return spec;

  const remainingConflicts = conflicts.filter(c => c.conflictId !== conflictId);
  let nextParts = spec.parts;

  if (action === 'remove' || action === 'revert_to_default') {
    nextParts = spec.parts.map(p =>
      p.partId === conflict.partId ? resetToInherited(p, conflict.field) : p,
    );
  } else if (action === 'keep_detached') {
    nextParts = spec.parts.map(p => {
      if (p.partId !== conflict.partId) return p;
      const prevOv = p.overrides?.[conflict.field];
      return {
        ...p,
        overrides: {
          ...(p.overrides ?? {}),
          [conflict.field]: {
            value: prevOv?.value,
            provenance: 'override' as const,
            isOverridden: true,
            ...(prevOv?.baseValue !== undefined ? { baseValue: prevOv.baseValue } : {}),
            conflictPolicy: 'KEEP_DETACHED' as const,
          },
        },
      };
    });
  }

  return {
    ...spec,
    parts: nextParts,
    overrideConflicts: remainingConflicts.length > 0 ? remainingConflicts : undefined,
  };
}

function deepCloneJson<T>(val: T): T {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map(deepCloneJson) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    out[k] = deepCloneJson(v);
  }
  return out as T;
}

export interface DuplicateAssemblyResult {
  spec: ParametricAssemblySpec;
  idMap: {
    parts: Record<string, string>;
    layers: Record<string, string>;
    joints: Record<string, string>;
    constraints: Record<string, string>;
    faces: Record<string, string>;
    ops: Record<string, string>;
  };
}

export function duplicateParametricAssembly(
  source: ParametricAssemblySpec,
  suffix = 'copy',
): DuplicateAssemblyResult {
  const cloned = deepCloneJson(source);
  const partMap: Record<string, string> = {};
  const layerMap: Record<string, string> = {};
  const jointMap: Record<string, string> = {};
  const constraintMap: Record<string, string> = {};
  const faceMap: Record<string, string> = {};
  const opMap: Record<string, string> = {};

  const remapId = (oldId: string, map: Record<string, string>, prefix: string, idx: number) => {
    if (!map[oldId]) {
      map[oldId] = `${prefix}-${suffix}-${idx + 1}`;
    }
    return map[oldId]!;
  };

  const layers = (cloned.layers ?? createDefaultDesignLayers()).map((layer, idx) => {
    const newId = layer.builtIn ? layer.layerId : remapId(layer.layerId, layerMap, 'layer', idx);
    layerMap[layer.layerId] = newId;
    return { ...layer, layerId: newId };
  });

  cloned.parts.forEach((p, idx) => {
    remapId(p.partId, partMap, 'part', idx);
  });

  let faceCounter = 0;
  let opCounter = 0;

  const parts: ParametricPart[] = cloned.parts.map((p) => {
    const newPartId = partMap[p.partId]!;
    const newLayerId = layerMap[p.layerId] ?? p.layerId;
    const nextFaces: Record<string, PartFaceSpec> = {};

    for (const [faceKey, faceSpec] of Object.entries(p.faces ?? {})) {
      const newFaceId = remapId(faceSpec.faceId, faceMap, `${newPartId}-face`, faceCounter++);
      const nextFace: PartFaceSpec = {
        ...faceSpec,
        faceId: newFaceId,
      };
      if (nextFace.canvas) {
        nextFace.canvas = {
          ...nextFace.canvas,
          faceId: newFaceId,
        };
      }
      if (nextFace.surface) {
        if (nextFace.surface.machiningOperations) {
          nextFace.surface.machiningOperations = nextFace.surface.machiningOperations.map(op => ({
            ...op,
            id: remapId(op.id, opMap, `${newPartId}-op`, opCounter++),
          }));
        }
        if (nextFace.surface.surfaceElements) {
          nextFace.surface.surfaceElements = nextFace.surface.surfaceElements.map(el => ({
            ...el,
            id: remapId(el.id, opMap, `${newPartId}-el`, opCounter++),
          }));
        }
        if (nextFace.surface.independentAccessories) {
          nextFace.surface.independentAccessories = nextFace.surface.independentAccessories.map(acc => ({
            ...acc,
            id: remapId(acc.id, opMap, `${newPartId}-acc`, opCounter++),
          }));
        }
      }
      if (nextFace.features) {
        nextFace.features = nextFace.features.map(f => {
          const oldFid = typeof f.id === 'string' ? f.id : `feat-${opCounter}`;
          return {
            ...f,
            id: remapId(oldFid, opMap, `${newPartId}-feat`, opCounter++),
          };
        });
      }
      nextFaces[faceKey] = nextFace;
    }

    return {
      ...p,
      partId: newPartId,
      layerId: newLayerId,
      faces: nextFaces,
    };
  });

  const joints: PartJointRelation[] = (cloned.joints ?? []).map((j, idx) => ({
    ...j,
    jointId: remapId(j.jointId, jointMap, 'joint', idx),
    partAId: partMap[j.partAId] ?? j.partAId,
    partBId: partMap[j.partBId] ?? j.partBId,
  }));

  const constraints: ParametricConstraint[] = (cloned.constraints ?? []).map((c, idx) => ({
    ...c,
    constraintId: remapId(c.constraintId, constraintMap, 'constraint', idx),
    targetPartId: partMap[c.targetPartId] ?? c.targetPartId,
    ...(c.referencePartId ? { referencePartId: partMap[c.referencePartId] ?? c.referencePartId } : {}),
    ...(c.referencePartIds ? { referencePartIds: c.referencePartIds.map(id => partMap[id] ?? id) } : {}),
    ...(c.targetPartIds ? { targetPartIds: c.targetPartIds.map(id => partMap[id] ?? id) } : {}),
  }));

  const overrideConflicts = cloned.overrideConflicts?.map(oc => ({
    ...oc,
    partId: partMap[oc.partId] ?? oc.partId,
  }));

  return {
    spec: {
      ...cloned,
      layers,
      parts,
      joints,
      constraints,
      ...(overrideConflicts ? { overrideConflicts } : {}),
    },
    idMap: {
      parts: partMap,
      layers: layerMap,
      joints: jointMap,
      constraints: constraintMap,
      faces: faceMap,
      ops: opMap,
    },
  };
}

export function convertCompositeToParametric(
  row: {
    studioRowId: string;
    label?: string;
    kind: string;
    spec: Record<string, unknown>;
  },
  options?: { preserveOriginal?: boolean },
): {
  kind: 'PARAMETRIC_ASSEMBLY';
  spec: ParametricAssemblySpec;
} {
  const sp = row.spec;
  const subItems = Array.isArray(sp.subItems) ? (sp.subItems as Array<Record<string, unknown>>) : [];
  const preserveOriginal = options?.preserveOriginal ?? true;

  let maxX = 1200;
  let maxY = 900;
  let maxZ = 450;

  const parts: ParametricPart[] = subItems.map((sub, idx) => {
    const subId = typeof sub.subItemId === 'string' ? sub.subItemId : `sub-${idx + 1}`;
    const subKind = typeof sub.kind === 'string' ? sub.kind : 'FLAT_PANEL';
    const subSpec = (sub.spec && typeof sub.spec === 'object' ? sub.spec : {}) as Record<string, unknown>;
    const t3d = (sub.transform3D && typeof sub.transform3D === 'object' ? sub.transform3D : {}) as Record<string, unknown>;

    const w = typeof subSpec.widthMm === 'number' && subSpec.widthMm > 0 ? subSpec.widthMm : 600;
    const h = typeof subSpec.heightMm === 'number' && subSpec.heightMm > 0 ? subSpec.heightMm : 720;
    const t = typeof subSpec.thicknessMm === 'number' && subSpec.thicknessMm > 0 ? subSpec.thicknessMm : 18;
    const xMm = typeof t3d.xMm === 'number' ? t3d.xMm : 0;
    const yMm = typeof t3d.yMm === 'number' ? t3d.yMm : h / 2;
    const zMm = typeof t3d.zMm === 'number' ? t3d.zMm : 0;
    const rotYDeg = typeof t3d.rotYDeg === 'number' ? t3d.rotYDeg : 0;

    maxX = Math.max(maxX, Math.abs(xMm) * 2 + w);
    maxY = Math.max(maxY, yMm + h / 2);
    maxZ = Math.max(maxZ, Math.abs(zMm) * 2 + t);

    return {
      partId: `part-${subId}`,
      partKey: subId,
      label: typeof sub.label === 'string' ? sub.label : `جزء ${idx + 1}`,
      semanticRole: subKind === 'ACCESSORY' ? 'STEMWARE_RACK' : 'CUSTOM',
      layerId: subKind === 'ACCESSORY' ? 'layer-accessory' : 'layer-structure',
      orientation: 'VERTICAL_FACE',
      dimsMm: { widthMm: w, heightMm: h, thicknessMm: t },
      localTransformMm: { xMm, yMm, zMm, rotXDeg: 0, rotYDeg, rotZDeg: 0 },
      ...(typeof subSpec.materialId === 'string' ? { materialId: subSpec.materialId } : {}),
      ...(typeof subSpec.materialType === 'string' ? { materialType: subSpec.materialType } : {}),
      visibilityFlags: {
        hiddenInScene: false,
        exteriorVisible: true,
        concealedStructure: false,
        excludeFromBuild: false,
      },
      locked: false,
      faces: {},
    };
  });

  const spec: ParametricAssemblySpec = {
    modelType: PARAMETRIC_MODEL_TYPE,
    modelVersion: PARAMETRIC_MODEL_VERSION,
    schemaVersion: PARAMETRIC_SCHEMA_VERSION,
    assemblyKind: 'CUSTOM',
    ...(typeof sp.partName === 'string' ? { partName: sp.partName } : row.label ? { partName: row.label } : {}),
    overallDimsMm: {
      lengthMm: maxX,
      depthMm: maxZ,
      heightMm: maxY,
    },
    layers: createDefaultDesignLayers(),
    parts,
    joints: [],
    constraints: [],
    ...(typeof sp.materialId === 'string' ? { materialId: sp.materialId } : {}),
    ...(typeof sp.materialType === 'string' ? { materialType: sp.materialType } : {}),
    ...(typeof sp.finish === 'string' ? { finish: sp.finish } : {}),
    ...(preserveOriginal ? { legacyBackup: deepCloneJson(row.spec) } : {}),
  };

  return {
    kind: 'PARAMETRIC_ASSEMBLY',
    spec,
  };
}


// ============================================================================
// SOURCE: packages/wood-engine/src/manufacturing/doubling.ts (lines 1-302 of 302)
// ============================================================================
import { z } from 'zod';
import {
  identifier,
  nonNegativeMm,
  positiveMm,
} from '../validation/geometry-validation.js';
import type { DfmIssue } from '../validation/dfm.js';
import type { MaterialRole } from '../offcut-matching/index.js';

export const doublingModeSchema = z.enum([
  'NONE',
  'FULL_LAMINATION',
  'EDGE_STRIP',
  'MITER_FOLD',
]);
export type DoublingMode = z.infer<typeof doublingModeSchema>;

export const doublingEdgeSchema = z.enum(['TOP', 'BOTTOM', 'LEFT', 'RIGHT']);
export type DoublingEdge = z.infer<typeof doublingEdgeSchema>;

export const doublingSpecSchema = z.strictObject({
  mode: doublingModeSchema.default('NONE'),
  layerCount: z.int().min(2).max(4).optional(),
  backLayerThicknessMm: positiveMm.optional(),
  backLayerMaterialId: identifier.optional(),
  backLayerMaterialType: z.string().trim().min(1).optional(),
  laminationTrimOversizeMm: nonNegativeMm.optional(),
  edgeStripWidthMm: positiveMm.optional(),
  edgeStripEdges: z.array(doublingEdgeSchema).min(1).optional(),
  miterReturnDepthMm: positiveMm.optional(),
});
export type DoublingSpec = z.infer<typeof doublingSpecSchema>;
export type DoublingSpecInput = z.input<typeof doublingSpecSchema>;

export interface DoubledLayerCutPart {
  layerKey: string;
  label: string;
  layerRole: MaterialRole;
  finishedLengthMm: number;
  finishedWidthMm: number;
  rawCutLengthMm: number;
  rawCutWidthMm: number;
  thicknessMm: number;
  materialId: string;
  materialType: string;
  hasMiter45: boolean;
  quantity: number;
}

export interface SolveDoublingInput {
  partId?: string;
  baseLabel: string;
  lengthMm: number;
  widthMm: number;
  faceThicknessMm: number;
  faceMaterialId: string;
  faceMaterialType: string;
  concealedMaterialId?: string;
  concealedMaterialType?: string;
  doubling?: DoublingSpecInput;
  toolDepthMm?: number;
  minRemainingWebMm?: number;
}

export interface SolvedDoublingResult {
  mode: DoublingMode;
  effectiveThicknessMm: number;
  laminationTrimPerSideMm: number;
  layers: DoubledLayerCutPart[];
  requiresLaminationGlue: boolean;
  remainingWebMm: number;
  issues: DfmIssue[];
  status: 'OK' | 'WARNING' | 'BLOCKED';
}

const round3 = (v: number): number => Math.round((v + Number.EPSILON) * 1000) / 1000;

/**
 * Resolves single or multi-layer doubling (full lamination, edge strip, or miter fold)
 * into real cuttable sheet layers, effective thickness, gluing requirements, and web DFM.
 */
export function solveDoubling(input: SolveDoublingInput): SolvedDoublingResult {
  const issues: DfmIssue[] = [];
  const parsedDoubling = input.doubling
    ? doublingSpecSchema.safeParse(input.doubling)
    : ({ success: true, data: { mode: 'NONE' as const } } as const);

  if (!parsedDoubling.success) {
    issues.push({
      code: 'DOUBLING_INVALID_SPEC',
      severity: 'BLOCKED',
      message: parsedDoubling.error.issues[0]?.message ?? 'Invalid doubling specification.',
      anchor: { ...(input.partId ? { partId: input.partId } : {}), field: 'doubling' },
    });
    return {
      mode: 'NONE',
      effectiveThicknessMm: round3(input.faceThicknessMm),
      laminationTrimPerSideMm: 0,
      layers: [],
      requiresLaminationGlue: false,
      remainingWebMm: round3(input.faceThicknessMm),
      issues,
      status: 'BLOCKED',
    };
  }

  const d = parsedDoubling.data;
  const mode = d.mode;
  const backT =
    (d.mode !== 'NONE' ? d.backLayerThicknessMm : undefined) ?? input.faceThicknessMm;
  const backMatId =
    (d.mode !== 'NONE' ? d.backLayerMaterialId : undefined) ??
    input.concealedMaterialId ??
    input.faceMaterialId;
  const backMatType =
    (d.mode !== 'NONE' ? d.backLayerMaterialType : undefined) ??
    input.concealedMaterialType ??
    input.faceMaterialType;
  const layers: DoubledLayerCutPart[] = [];

  let effectiveThicknessMm = input.faceThicknessMm;
  let laminationTrimPerSideMm = 0;

  if (mode === 'NONE') {
    layers.push({
      layerKey: 'face',
      label: input.baseLabel,
      layerRole: 'VISIBLE_FACADE',
      finishedLengthMm: round3(input.lengthMm),
      finishedWidthMm: round3(input.widthMm),
      rawCutLengthMm: round3(input.lengthMm),
      rawCutWidthMm: round3(input.widthMm),
      thicknessMm: round3(input.faceThicknessMm),
      materialId: input.faceMaterialId,
      materialType: input.faceMaterialType,
      hasMiter45: false,
      quantity: 1,
    });
  } else if (mode === 'FULL_LAMINATION') {
    const layerCount = d.layerCount ?? 2;
    laminationTrimPerSideMm = d.laminationTrimOversizeMm ?? 5;
    effectiveThicknessMm = round3(input.faceThicknessMm + (layerCount - 1) * backT);
    const rawL = round3(input.lengthMm + 2 * laminationTrimPerSideMm);
    const rawW = round3(input.widthMm + 2 * laminationTrimPerSideMm);

    layers.push({
      layerKey: 'face-l1',
      label: `${input.baseLabel} (لایه رویی دوبل)`,
      layerRole: 'VISIBLE_FACADE',
      finishedLengthMm: round3(input.lengthMm),
      finishedWidthMm: round3(input.widthMm),
      rawCutLengthMm: rawL,
      rawCutWidthMm: rawW,
      thicknessMm: round3(input.faceThicknessMm),
      materialId: input.faceMaterialId,
      materialType: input.faceMaterialType,
      hasMiter45: false,
      quantity: 1,
    });

    for (let idx = 2; idx <= layerCount; idx++) {
      layers.push({
        layerKey: `core-l${idx}`,
        label: `${input.baseLabel} (لایه مغز/پشت دوبل ${idx})`,
        layerRole: 'LAMINATION_CORE',
        finishedLengthMm: round3(input.lengthMm),
        finishedWidthMm: round3(input.widthMm),
        rawCutLengthMm: rawL,
        rawCutWidthMm: rawW,
        thicknessMm: round3(backT),
        materialId: backMatId,
        materialType: backMatType,
        hasMiter45: false,
        quantity: 1,
      });
    }
  } else if (mode === 'EDGE_STRIP') {
    const edges = d.edgeStripEdges ?? ['BOTTOM'];
    const stripW = d.edgeStripWidthMm ?? 45;
    effectiveThicknessMm = round3(input.faceThicknessMm + backT);

    layers.push({
      layerKey: 'face-main',
      label: input.baseLabel,
      layerRole: 'VISIBLE_FACADE',
      finishedLengthMm: round3(input.lengthMm),
      finishedWidthMm: round3(input.widthMm),
      rawCutLengthMm: round3(input.lengthMm),
      rawCutWidthMm: round3(input.widthMm),
      thicknessMm: round3(input.faceThicknessMm),
      materialId: input.faceMaterialId,
      materialType: input.faceMaterialType,
      hasMiter45: false,
      quantity: 1,
    });

    for (const edge of edges) {
      const isHorizEdge = edge === 'TOP' || edge === 'BOTTOM';
      const stripLen = isHorizEdge ? input.lengthMm : input.widthMm;
      const limitSpan = isHorizEdge ? input.widthMm : input.lengthMm;
      if (stripW >= limitSpan) {
        issues.push({
          code: 'DOUBLING_EDGE_STRIP_EXCEEDS_WIDTH',
          severity: 'WARNING',
          message: `Edge doubling strip (${stripW}mm on ${edge}) meets or exceeds panel span (${round3(limitSpan)}mm); consider FULL_LAMINATION instead.`,
          anchor: { ...(input.partId ? { partId: input.partId } : {}), field: 'edgeStripWidthMm' },
          suggestedFix: { action: 'switch', field: 'mode', value: 'FULL_LAMINATION' },
        });
      }
      layers.push({
        layerKey: `edge-strip-${edge.toLowerCase()}`,
        label: `${input.baseLabel} (تریشه دوبل ${edge})`,
        layerRole: 'HIDDEN_SUBSTRUCTURE',
        finishedLengthMm: round3(stripLen),
        finishedWidthMm: round3(stripW),
        rawCutLengthMm: round3(stripLen),
        rawCutWidthMm: round3(stripW),
        thicknessMm: round3(backT),
        materialId: backMatId,
        materialType: backMatType,
        hasMiter45: false,
        quantity: 1,
      });
    }
  } else {
    // MITER_FOLD
    const returnDepth = d.miterReturnDepthMm ?? round3(input.faceThicknessMm * 2);
    effectiveThicknessMm = round3(returnDepth);

    layers.push({
      layerKey: 'miter-face',
      label: `${input.baseLabel} (نمای فارسی دوبل)`,
      layerRole: 'VISIBLE_FACADE',
      finishedLengthMm: round3(input.lengthMm),
      finishedWidthMm: round3(input.widthMm),
      rawCutLengthMm: round3(input.lengthMm),
      rawCutWidthMm: round3(input.widthMm),
      thicknessMm: round3(input.faceThicknessMm),
      materialId: input.faceMaterialId,
      materialType: input.faceMaterialType,
      hasMiter45: true,
      quantity: 1,
    });

    layers.push({
      layerKey: 'miter-return',
      label: `${input.baseLabel} (برگشت فارسی دوبل)`,
      layerRole: 'VISIBLE_FACADE',
      finishedLengthMm: round3(input.lengthMm),
      finishedWidthMm: round3(returnDepth),
      rawCutLengthMm: round3(input.lengthMm),
      rawCutWidthMm: round3(returnDepth),
      thicknessMm: round3(input.faceThicknessMm),
      materialId: input.faceMaterialId,
      materialType: input.faceMaterialType,
      hasMiter45: true,
      quantity: 1,
    });
  }

  const toolDepth = Math.max(0, input.toolDepthMm ?? 0);
  const remainingWebMm = round3(effectiveThicknessMm - toolDepth);
  const minWeb = input.minRemainingWebMm ?? 4;

  if (toolDepth > 0) {
    if (remainingWebMm <= 0) {
      issues.push({
        code: 'REMAINING_WEB_EXHAUSTED',
        severity: 'BLOCKED',
        message: `Tooling depth (${toolDepth}mm) cuts completely through effective thickness (${effectiveThicknessMm}mm).`,
        anchor: { ...(input.partId ? { partId: input.partId } : {}), field: 'thicknessMm' },
        suggestedFix: { action: 'enable', field: 'doubling.mode', value: 'FULL_LAMINATION' },
      });
    } else if (remainingWebMm < minWeb) {
      issues.push({
        code: 'REMAINING_WEB_BELOW_MIN',
        severity: 'BLOCKED',
        message: `Remaining web (${remainingWebMm}mm) is below required minimum (${minWeb}mm).`,
        anchor: { ...(input.partId ? { partId: input.partId } : {}), field: 'thicknessMm' },
        suggestedFix: { action: 'enable', field: 'doubling.mode', value: 'FULL_LAMINATION' },
      });
    }
  }

  const status: 'OK' | 'WARNING' | 'BLOCKED' = issues.some(i => i.severity === 'BLOCKED')
    ? 'BLOCKED'
    : issues.some(i => i.severity === 'WARNING')
      ? 'WARNING'
      : 'OK';

  return {
    mode,
    effectiveThicknessMm: round3(effectiveThicknessMm),
    laminationTrimPerSideMm: round3(laminationTrimPerSideMm),
    layers,
    requiresLaminationGlue: mode !== 'NONE',
    remainingWebMm,
    issues,
    status,
  };
}


// ============================================================================
// SOURCE: packages/wood-engine/src/workshop-standards/index.ts (lines 1-660 of 660)
// ============================================================================
import { z } from 'zod';
import { dimensionsSchema, identifier, nonNegativeMm, positiveMm } from '../validation/geometry-validation.js';
import { seamPolicySchema } from '../manufacturing/seam-placement.js';
import { skinSchema } from '../manufacturing/layer-development.js';
import type { DfmIssue } from '../validation/dfm.js';

export const verificationStatusSchema = z.enum(['DEFAULT', 'WORKSHOP_VERIFIED', 'MATERIAL_VERIFIED']);
export type VerificationStatus = z.infer<typeof verificationStatusSchema>;

export const CALIBRATION_KEYS = [
  'cncBedLimits',
  'sheetLimits',
  'materialLimits',
  'slotClearanceMm',
  'kerfRemainingSkinMm',
  'adhesiveMm',
  'veneerMm',
  'minRadiusMm',
  'thicknessToleranceMm',
  'standardStudWidthMm',
  'minEdgeBearingMm',
] as const;

export const calibrationKeySchema = z.enum(CALIBRATION_KEYS);
export type CalibrationKey = z.infer<typeof calibrationKeySchema>;

export const calibrationMetaSchema = z.strictObject({
  status: verificationStatusSchema,
  verifiedBy: identifier.optional(),
  verifiedAt: identifier.optional(),
  note: identifier.optional(),
});
export type CalibrationMeta = z.infer<typeof calibrationMetaSchema>;

export const calibrationSchema = z.strictObject({
  standards: z.partialRecord(calibrationKeySchema, calibrationMetaSchema),
});
export type Calibration = z.infer<typeof calibrationSchema>;

export const structuralGradeSchema = z.enum([
  'STRUCTURAL_MDF',
  'PARTICLEBOARD',
  'HDF',
  'PLYWOOD',
  'OTHER',
]);
export type StructuralGrade = z.infer<typeof structuralGradeSchema>;

export const CONCRETE_CURVE_METHODS = [
  '5+3',
  '3+3+3',
  'Kerf 16+3',
  'SOLID_LAMINATED',
  'SOLID_MACHINED',
  'SEGMENTED_FACETED',
] as const;

export const concreteCurveMethodSchema = z.enum([
  'SOLID_MACHINED',
  'SOLID_LAMINATED',
  '5+3',
  '3+3+3',
  'Kerf 16+3',
  'SEGMENTED_FACETED',
]);
export type ConcreteCurveMethod = z.infer<typeof concreteCurveMethodSchema>;

export const curveMethodLimitSchema = z.strictObject({
  minRadiusMm: nonNegativeMm.optional(),
  maxRadiusMm: positiveMm.optional(),
  allowed: z.boolean().optional(),
  bendable: z.boolean().optional(),
  maxThicknessMm: positiveMm.optional(),
  allowedGrain: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE', 'ANY']).optional(),
  costRank: z.number().nonnegative().optional(),
});
export type CurveMethodLimit = z.infer<typeof curveMethodLimitSchema>;

const materialLimitV1Schema = z.strictObject({
  minRadiusMm: positiveMm,
  thicknessToleranceMm: nonNegativeMm,
  adhesiveMm: nonNegativeMm,
  veneerMm: nonNegativeMm,
});

// Preserves Phase 0 v1 workshop standards strictly with zero injected defaults on read.
export const workshopStandardsV1Schema = z.strictObject({
  ribSpacingMm: positiveMm,
  studSpacingMm: positiveMm,
  bulkheadSpacingMm: positiveMm,
  bulkheadClearanceMm: nonNegativeMm,
  slotClearanceMm: nonNegativeMm,
  kerfRemainingSkinMm: positiveMm.lt(16),
  pressOversizePerSideMm: nonNegativeMm,
  cncTrimOversizePerSideMm: nonNegativeMm,
  defaultSkin: skinSchema,
  seams: seamPolicySchema,
  sheetLimits: z.record(identifier, dimensionsSchema),
  cncBedLimits: z.record(identifier, dimensionsSchema),
  materialLimits: z.record(identifier, materialLimitV1Schema),
});
export type WorkshopStandardsV1 = z.infer<typeof workshopStandardsV1Schema>;

const limitDimensionsV2Schema = z.strictObject({
  widthMm: positiveMm,
  heightMm: positiveMm,
  verificationStatus: verificationStatusSchema.optional(),
  trimMm: nonNegativeMm.optional(),
  trimStartMm: nonNegativeMm.optional(),
  trimEndMm: nonNegativeMm.optional(),
  bendable: z.boolean().optional(),
  bendDirection: z.enum(['CONCAVE', 'CONVEX', 'BOTH']).optional(),
  allowedGrain: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE', 'ANY']).optional(),
  usableSpanMm: positiveMm.optional(),
  thicknessMm: positiveMm.optional(),
  materialIds: z.array(identifier).optional(),
  methodLimits: z.partialRecord(concreteCurveMethodSchema, curveMethodLimitSchema).optional(),
});

const materialLimitV2Schema = z.strictObject({
  minRadiusMm: positiveMm,
  thicknessToleranceMm: nonNegativeMm,
  adhesiveMm: nonNegativeMm,
  veneerMm: nonNegativeMm,
  bendable: z.boolean().optional(),
  structuralGrade: structuralGradeSchema.optional(),
  verificationStatus: verificationStatusSchema.optional(),
  allowedGrain: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE', 'ANY']).optional(),
  methodLimits: z.partialRecord(concreteCurveMethodSchema, curveMethodLimitSchema).optional(),
});

const vacuumBedLimitSchema = z.strictObject({
  widthMm: positiveMm,
  heightMm: positiveMm,
  verificationStatus: verificationStatusSchema.optional(),
  oversizePerSideMm: nonNegativeMm.optional(),
  allowRotation: z.boolean().optional(),
});

export const workshopStandardsSchema = z.strictObject({
  ribSpacingMm: positiveMm,
  studSpacingMm: positiveMm,
  bulkheadSpacingMm: positiveMm,
  bulkheadClearanceMm: nonNegativeMm,
  slotClearanceMm: nonNegativeMm,
  kerfRemainingSkinMm: positiveMm.lt(16),
  pressOversizePerSideMm: nonNegativeMm,
  cncTrimOversizePerSideMm: nonNegativeMm,
  standardStudWidthMm: positiveMm.optional(),
  minEdgeBearingMm: positiveMm.optional(),
  minRemainingWebMm: nonNegativeMm.optional(),
  sawKerfMm: positiveMm.optional(),
  defaultSkin: skinSchema,
  seams: seamPolicySchema,
  sheetLimits: z.record(identifier, limitDimensionsV2Schema),
  cncBedLimits: z.record(identifier, limitDimensionsV2Schema),
  vacuumBedLimits: z.record(identifier, vacuumBedLimitSchema).optional(),
  vacuumOversizePerSideMm: nonNegativeMm.optional(),
  vacuumAllowRotation: z.boolean().optional(),
  materialLimits: z.record(identifier, materialLimitV2Schema),
  molderPlanerLimits: z
    .strictObject({
      minFeedLengthMm: positiveMm.default(400),
      maxWidthMm: positiveMm.default(220),
      maxThicknessMm: positiveMm.default(80),
      defaultStockStickLengthMm: positiveMm.default(3000),
      planerAllowanceThicknessMm: nonNegativeMm.default(3),
      planerAllowanceWidthMm: nonNegativeMm.default(4),
    })
    .optional(),
  supportedCncExportOps: z.array(identifier).optional(),
  calibration: calibrationSchema.optional(),
  isExperimental: z.boolean().optional(),
  standardsVersion: z.number().int().positive().optional(),
});
export type WorkshopStandards = z.infer<typeof workshopStandardsSchema>;

function defaultCurveMethodLimits(): Partial<Record<ConcreteCurveMethod, CurveMethodLimit>> {
  return {
    '5+3': { minRadiusMm: 80, bendable: true, allowed: true, costRank: 1 },
    '3+3+3': { minRadiusMm: 60, bendable: true, allowed: true, costRank: 2 },
    'Kerf 16+3': { minRadiusMm: 100, bendable: true, allowed: true, costRank: 3 },
    SOLID_LAMINATED: { minRadiusMm: 10, bendable: false, allowed: true, costRank: 4 },
    SOLID_MACHINED: { minRadiusMm: 5, bendable: false, allowed: true, costRank: 5 },
    SEGMENTED_FACETED: { minRadiusMm: 15, bendable: false, allowed: true, costRank: 6 },
  };
}

export function initialWorkshopStandards(): WorkshopStandards {
  return {
    ribSpacingMm: 400,
    studSpacingMm: 220,
    bulkheadSpacingMm: 500,
    bulkheadClearanceMm: 0.5,
    slotClearanceMm: 0.3,
    kerfRemainingSkinMm: 1.5,
    pressOversizePerSideMm: 10,
    cncTrimOversizePerSideMm: 0,
    standardStudWidthMm: 18,
    minEdgeBearingMm: 18,
    minRemainingWebMm: 4,
    sawKerfMm: 3.2,
    defaultSkin: { method: '5+3' },
    seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
    sheetLimits: {},
    cncBedLimits: {},
    materialLimits: {
      default: {
        minRadiusMm: 80,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.1,
        veneerMm: 0.6,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        allowedGrain: 'ANY',
        methodLimits: defaultCurveMethodLimits(),
      },
      mdf_bendable: {
        minRadiusMm: 60,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.1,
        veneerMm: 0.6,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        allowedGrain: 'ANY',
        methodLimits: defaultCurveMethodLimits(),
      },
      plywood_bendable: {
        minRadiusMm: 45,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0.1,
        veneerMm: 0.6,
        bendable: true,
        structuralGrade: 'PLYWOOD',
        allowedGrain: 'ANY',
        methodLimits: {
          '5+3': { minRadiusMm: 60, bendable: true, allowed: true, costRank: 1 },
          '3+3+3': { minRadiusMm: 45, bendable: true, allowed: true, costRank: 2 },
          'Kerf 16+3': { minRadiusMm: 90, bendable: true, allowed: true, costRank: 3 },
          SOLID_LAMINATED: { minRadiusMm: 10, bendable: false, allowed: true, costRank: 4 },
          SOLID_MACHINED: { minRadiusMm: 5, bendable: false, allowed: true, costRank: 5 },
          SEGMENTED_FACETED: { minRadiusMm: 15, bendable: false, allowed: true, costRank: 6 },
        },
      },
    },
    calibration: {
      standards: {
        cncBedLimits: { status: 'DEFAULT' },
        sheetLimits: { status: 'DEFAULT' },
        materialLimits: { status: 'DEFAULT' },
        slotClearanceMm: { status: 'DEFAULT' },
        kerfRemainingSkinMm: { status: 'DEFAULT' },
        adhesiveMm: { status: 'DEFAULT' },
        veneerMm: { status: 'DEFAULT' },
        minRadiusMm: { status: 'DEFAULT' },
        thicknessToleranceMm: { status: 'DEFAULT' },
        standardStudWidthMm: { status: 'DEFAULT' },
        minEdgeBearingMm: { status: 'DEFAULT' },
      },
    },
  };
}

export interface LayerSheetSpanInput {
  sheetId?: string;
  materialId?: string;
  thicknessMm?: number;
  curvatureDirection?: 'CONCAVE' | 'CONVEX';
  grainDirection?: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';
  partHeightMm?: number;
  partId?: string;
}

export interface ResolvedLayerSheetSpan {
  sheetId: string;
  usefulSpanMm: number;
  crossSpanMm: number;
  allowedGrain: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE' | 'ANY';
}

export function resolveLayerUsefulSheetSpan(
  standards: WorkshopStandards,
  layerSpec: LayerSheetSpanInput,
): { ok: true; value: ResolvedLayerSheetSpan } | { ok: false; issue: DfmIssue } {
  const sheetLimits = standards?.sheetLimits ?? {};
  const anchorBase = {
    ...(layerSpec.partId ? { partId: layerSpec.partId } : {}),
    field: 'sheetLimits',
  };

  let resolvedEntry: [string, z.infer<typeof limitDimensionsV2Schema>] | undefined;
  if (layerSpec.sheetId !== undefined) {
    const direct = sheetLimits[layerSpec.sheetId];
    if (direct) {
      resolvedEntry = [layerSpec.sheetId, direct];
    }
  } else {
    if (layerSpec.materialId !== undefined) {
      const matMatches = Object.entries(sheetLimits).filter(([, s]) =>
        Array.isArray(s.materialIds) && s.materialIds.includes(layerSpec.materialId!),
      );
      if (matMatches.length > 0) {
        const exactThickness = layerSpec.thicknessMm !== undefined
          ? matMatches.find(([, s]) => s.thicknessMm === layerSpec.thicknessMm)
          : undefined;
        resolvedEntry = exactThickness ?? matMatches[0];
      }
      if (!resolvedEntry && sheetLimits[layerSpec.materialId]) {
        resolvedEntry = [layerSpec.materialId, sheetLimits[layerSpec.materialId]!];
      }
    }
    if (!resolvedEntry && sheetLimits.default) {
      resolvedEntry = ['default', sheetLimits.default];
    }
  }

  if (!resolvedEntry) {
    return {
      ok: false,
      issue: {
        code: 'SHEET_LIMIT_MISSING',
        severity: 'BLOCKED',
        message: `No sheet limit entry found for ${layerSpec.sheetId ?? layerSpec.materialId ?? 'curved layer'} in workshopStandards.sheetLimits.`,
        anchor: anchorBase,
      },
    };
  }

  const [sheetId, sheet] = resolvedEntry;
  if (sheet.bendable === false) {
    return {
      ok: false,
      issue: {
        code: 'MATERIAL_NOT_BENDABLE',
        severity: 'BLOCKED',
        message: `Sheet ${sheetId} is marked non-bendable (bendable: false).`,
        anchor: { ...anchorBase, field: `sheetLimits.${sheetId}` },
      },
    };
  }

  if (
    sheet.bendDirection !== undefined &&
    sheet.bendDirection !== 'BOTH' &&
    layerSpec.curvatureDirection !== undefined &&
    sheet.bendDirection !== layerSpec.curvatureDirection
  ) {
    return {
      ok: false,
      issue: {
        code: 'BEND_DIRECTION_INCOMPATIBLE',
        severity: 'BLOCKED',
        message: `Sheet ${sheetId} bendDirection (${sheet.bendDirection}) is incompatible with ${layerSpec.curvatureDirection} curvature.`,
        anchor: { ...anchorBase, field: `sheetLimits.${sheetId}` },
      },
    };
  }

  const grain = layerSpec.grainDirection ?? 'NONE';
  const allowedGrain = sheet.allowedGrain ?? 'ANY';
  const partHeight = layerSpec.partHeightMm;

  let spanAxisMm: number;
  let crossAxisMm: number;

  if (grain === 'LENGTHWISE') {
    if (allowedGrain !== 'ANY' && allowedGrain !== 'LENGTHWISE') {
      return {
        ok: false,
        issue: {
          code: 'GRAIN_ORIENTATION_INCOMPATIBLE',
          severity: 'BLOCKED',
          message: `Layer requires LENGTHWISE grain, which conflicts with sheet ${sheetId} allowedGrain=${allowedGrain}.`,
          anchor: { ...anchorBase, field: 'grainDirection' },
        },
      };
    }
    spanAxisMm = sheet.widthMm;
    crossAxisMm = sheet.heightMm;
  } else if (grain === 'WIDTHWISE') {
    if (allowedGrain !== 'ANY' && allowedGrain !== 'WIDTHWISE') {
      return {
        ok: false,
        issue: {
          code: 'GRAIN_ORIENTATION_INCOMPATIBLE',
          severity: 'BLOCKED',
          message: `Layer requires WIDTHWISE grain, which conflicts with sheet ${sheetId} allowedGrain=${allowedGrain}.`,
          anchor: { ...anchorBase, field: 'grainDirection' },
        },
      };
    }
    spanAxisMm = sheet.heightMm;
    crossAxisMm = sheet.widthMm;
  } else {
    if (allowedGrain === 'LENGTHWISE') {
      spanAxisMm = sheet.widthMm;
      crossAxisMm = sheet.heightMm;
    } else if (allowedGrain === 'WIDTHWISE') {
      spanAxisMm = sheet.heightMm;
      crossAxisMm = sheet.widthMm;
    } else {
      const longAxis = Math.max(sheet.widthMm, sheet.heightMm);
      const shortAxis = Math.min(sheet.widthMm, sheet.heightMm);
      if (partHeight === undefined || partHeight <= shortAxis) {
        spanAxisMm = longAxis;
        crossAxisMm = shortAxis;
      } else if (partHeight <= longAxis) {
        spanAxisMm = shortAxis;
        crossAxisMm = longAxis;
      } else {
        return {
          ok: false,
          issue: {
            code: 'EXCEEDS_SHEET_LIMIT',
            severity: 'BLOCKED',
            message: `Layer height (${partHeight}mm) exceeds sheet ${sheetId} dimensions (${sheet.widthMm}x${sheet.heightMm}mm).`,
            anchor: { ...anchorBase, field: 'heightMm' },
          },
        };
      }
    }
  }

  if (partHeight !== undefined && partHeight > crossAxisMm) {
    return {
      ok: false,
      issue: {
        code: 'EXCEEDS_SHEET_LIMIT',
        severity: 'BLOCKED',
        message: `Layer height (${partHeight}mm) exceeds sheet ${sheetId} cross-axis (${crossAxisMm}mm) under grain orientation ${grain}.`,
        anchor: { ...anchorBase, field: 'heightMm' },
      },
    };
  }

  const trimStart = sheet.trimStartMm ?? sheet.trimMm ?? 0;
  const trimEnd = sheet.trimEndMm ?? sheet.trimMm ?? 0;
  const usefulSpanMm = sheet.usableSpanMm ?? (spanAxisMm - trimStart - trimEnd);
  if (!Number.isFinite(usefulSpanMm) || usefulSpanMm <= 0) {
    return {
      ok: false,
      issue: {
        code: 'INVALID_DIMENSIONS',
        severity: 'BLOCKED',
        message: `Sheet ${sheetId} resolved to non-positive usable span (${usefulSpanMm}mm) after trim deduction.`,
        anchor: { ...anchorBase, field: `sheetLimits.${sheetId}` },
      },
    };
  }

  return {
    ok: true,
    value: {
      sheetId,
      usefulSpanMm,
      crossSpanMm: crossAxisMm,
      allowedGrain,
    },
  };
}

export interface ResolvedCurveMethodLimit {
  method: ConcreteCurveMethod;
  allowed: boolean;
  bendable: boolean;
  minRadiusMm: number;
  maxRadiusMm?: number;
  maxThicknessMm?: number;
  allowedGrain: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE' | 'ANY';
  costRank: number;
  source: 'material_method' | 'sheet_method' | 'material_base' | 'standards_default';
}

const BENDABLE_CURVE_METHODS = new Set<ConcreteCurveMethod>(['5+3', '3+3+3', 'Kerf 16+3']);

export function resolveMethodLimitsForMaterial(
  standards: WorkshopStandards | undefined,
  materialId?: string,
  sheetId?: string,
): Record<ConcreteCurveMethod, ResolvedCurveMethodLimit> {
  const effectiveStd = standards ?? initialWorkshopStandards();
  const fallbackDefaults = defaultCurveMethodLimits();
  const defaultMat = effectiveStd.materialLimits.default;
  const explicitMat = materialId ? effectiveStd.materialLimits[materialId] : undefined;
  const mat = explicitMat ?? defaultMat;

  const sheet =
    (sheetId ? effectiveStd.sheetLimits[sheetId] : undefined) ??
    (materialId
      ? Object.values(effectiveStd.sheetLimits).find(
          s => Array.isArray(s.materialIds) && s.materialIds.includes(materialId),
        )
      : undefined) ??
    effectiveStd.sheetLimits.default;

  const result = {} as Record<ConcreteCurveMethod, ResolvedCurveMethodLimit>;

  for (let idx = 0; idx < CONCRETE_CURVE_METHODS.length; idx++) {
    const method = CONCRETE_CURVE_METHODS[idx]!;
    const isBendingMethod = BENDABLE_CURVE_METHODS.has(method);
    const matMethod = mat?.methodLimits?.[method];
    const defaultMatMethod = defaultMat?.methodLimits?.[method];
    const sheetMethod = sheet?.methodLimits?.[method];
    const stdFallback = fallbackDefaults[method]!;

    let source: ResolvedCurveMethodLimit['source'] = 'standards_default';
    let minRadiusMm = stdFallback.minRadiusMm ?? 0;
    let maxRadiusMm = stdFallback.maxRadiusMm;
    let maxThicknessMm = stdFallback.maxThicknessMm;
    let allowed = stdFallback.allowed ?? true;
    let bendable = stdFallback.bendable ?? isBendingMethod;
    let allowedGrain: ResolvedCurveMethodLimit['allowedGrain'] = 'ANY';
    let costRank = stdFallback.costRank ?? idx + 1;

    if (explicitMat) {
      if (matMethod) {
        source = 'material_method';
        minRadiusMm = matMethod.minRadiusMm ?? (isBendingMethod ? explicitMat.minRadiusMm : (defaultMatMethod?.minRadiusMm ?? minRadiusMm));
        maxRadiusMm = matMethod.maxRadiusMm ?? maxRadiusMm;
        maxThicknessMm = matMethod.maxThicknessMm ?? maxThicknessMm;
        allowed = matMethod.allowed ?? (matMethod.bendable ?? true);
        bendable = matMethod.bendable ?? (isBendingMethod ? (explicitMat.bendable ?? true) : false);
        allowedGrain = matMethod.allowedGrain ?? explicitMat.allowedGrain ?? allowedGrain;
        costRank = matMethod.costRank ?? costRank;
      } else {
        source = 'material_base';
        if (isBendingMethod) {
          minRadiusMm = explicitMat.minRadiusMm;
          bendable = explicitMat.bendable ?? true;
          allowed = explicitMat.bendable !== false;
        } else {
          minRadiusMm = defaultMatMethod?.minRadiusMm ?? minRadiusMm;
          bendable = false;
          allowed = defaultMatMethod?.allowed ?? true;
        }
        allowedGrain = explicitMat.allowedGrain ?? allowedGrain;
      }
    } else if (defaultMat) {
      const dm = defaultMatMethod;
      if (dm) {
        source = 'material_method';
        minRadiusMm = dm.minRadiusMm ?? (isBendingMethod ? defaultMat.minRadiusMm : minRadiusMm);
        maxRadiusMm = dm.maxRadiusMm ?? maxRadiusMm;
        maxThicknessMm = dm.maxThicknessMm ?? maxThicknessMm;
        allowed = dm.allowed ?? true;
        bendable = dm.bendable ?? (isBendingMethod ? (defaultMat.bendable ?? true) : false);
        allowedGrain = dm.allowedGrain ?? defaultMat.allowedGrain ?? allowedGrain;
        costRank = dm.costRank ?? costRank;
      } else {
        source = 'material_base';
        if (isBendingMethod) {
          minRadiusMm = defaultMat.minRadiusMm;
          bendable = defaultMat.bendable ?? true;
          allowed = defaultMat.bendable !== false;
        }
        allowedGrain = defaultMat.allowedGrain ?? allowedGrain;
      }
    }

    if (sheet) {
      if (isBendingMethod && sheet.bendable === false) {
        bendable = false;
        allowed = false;
        source = 'sheet_method';
      }
      if (sheet.allowedGrain && sheet.allowedGrain !== 'ANY') {
        allowedGrain = sheet.allowedGrain;
      }
      if (sheetMethod) {
        source = 'sheet_method';
        if (sheetMethod.allowed === false) allowed = false;
        if (sheetMethod.bendable === false) {
          bendable = false;
          if (isBendingMethod) allowed = false;
        }
        if (sheetMethod.minRadiusMm !== undefined) {
          minRadiusMm = Math.max(minRadiusMm, sheetMethod.minRadiusMm);
        }
        if (sheetMethod.maxRadiusMm !== undefined) {
          maxRadiusMm = maxRadiusMm !== undefined
            ? Math.min(maxRadiusMm, sheetMethod.maxRadiusMm)
            : sheetMethod.maxRadiusMm;
        }
        if (sheetMethod.maxThicknessMm !== undefined) {
          maxThicknessMm = maxThicknessMm !== undefined
            ? Math.min(maxThicknessMm, sheetMethod.maxThicknessMm)
            : sheetMethod.maxThicknessMm;
        }
        if (sheetMethod.allowedGrain !== undefined) {
          allowedGrain = sheetMethod.allowedGrain;
        }
        if (sheetMethod.costRank !== undefined) {
          costRank = sheetMethod.costRank;
        }
      }
    }

    result[method] = {
      method,
      allowed,
      bendable,
      minRadiusMm,
      ...(maxRadiusMm !== undefined ? { maxRadiusMm } : {}),
      ...(maxThicknessMm !== undefined ? { maxThicknessMm } : {}),
      allowedGrain,
      costRank,
      source,
    };
  }

  return result;
}

export function isMethodFeasibleForRadius(
  limit: ResolvedCurveMethodLimit,
  radiusMm: number | null,
  thicknessMm?: number,
): boolean {
  if (!limit.allowed) return false;
  if (BENDABLE_CURVE_METHODS.has(limit.method) && !limit.bendable) return false;
  if (radiusMm !== null) {
    if (radiusMm < limit.minRadiusMm - 1e-6) return false;
    if (limit.maxRadiusMm !== undefined && radiusMm > limit.maxRadiusMm + 1e-6) return false;
  }
  if (
    thicknessMm !== undefined &&
    limit.maxThicknessMm !== undefined &&
    thicknessMm > limit.maxThicknessMm + 1e-6
  ) {
    return false;
  }
  return true;
}

export function listValidMethodsForRadius(
  standards: WorkshopStandards | undefined,
  radiusMm: number | null,
  thicknessMm?: number,
  materialId?: string,
  sheetId?: string,
): ConcreteCurveMethod[] {
  const limits = resolveMethodLimitsForMaterial(standards, materialId, sheetId);
  return CONCRETE_CURVE_METHODS
    .map(m => limits[m])
    .filter(l => isMethodFeasibleForRadius(l, radiusMm, thicknessMm))
    .sort((a, b) => a.costRank - b.costRank)
    .map(l => l.method);
}

export function selectAutoConstructionMethod(
  standards: WorkshopStandards | undefined,
  radiusMm: number | null,
  thicknessMm?: number,
  materialId?: string,
  sheetId?: string,
): ConcreteCurveMethod | null {
  const valid = listValidMethodsForRadius(standards, radiusMm, thicknessMm, materialId, sheetId);
  return valid[0] ?? null;
}


// ============================================================================
// SOURCE: packages/wood-engine/src/options/registry.ts (lines 1-883 of 883)
// ============================================================================
import { z } from 'zod';
import { edgeBandsSchema, nonNegativeMm } from '../validation/geometry-validation.js';
import type { DfmIssue } from '../validation/dfm.js';
import type { Station } from '../routing/index.js';
import type {
  EngineeringOptionDefinition,
  OptionEvalContext,
  OptionRowKind,
  OptionScope,
  OptionValue,
  ResolvedOptionEntry,
} from './types.js';

const ALL_KINDS: readonly OptionRowKind[] = ['FLAT_PANEL', 'COLUMN', 'CURVE_ARCH', 'LINEAR_TRIM'];

function isActiveNonNeutralValue(val: unknown): boolean {
  if (val === undefined || val === null) return false;
  if (typeof val === 'string') {
    const clean = val.trim().toLowerCase();
    return clean !== '' && clean !== 'none' && clean !== 'auto' && clean !== '0';
  }
  if (typeof val === 'number') return Number.isFinite(val) && val > 0;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'object') {
    return Object.values(val as Record<string, unknown>).some(v => typeof v === 'number' && v > 0);
  }
  return true;
}

function matchesRulePredicate(
  predicate: string,
  resolvedValues: Record<string, { enabled: boolean; value: unknown }>,
): boolean {
  const neqIdx = predicate.indexOf('!=');
  if (neqIdx > 0) {
    const targetId = predicate.slice(0, neqIdx).trim();
    const expected = predicate.slice(neqIdx + 2).trim();
    const entry = resolvedValues[targetId];
    if (!entry || !entry.enabled) return false;
    return String(entry.value ?? '') !== expected;
  }
  const eqIdx = predicate.indexOf('=');
  if (eqIdx > 0) {
    const targetId = predicate.slice(0, eqIdx).trim();
    const expected = predicate.slice(eqIdx + 1).trim();
    const entry = resolvedValues[targetId];
    if (!entry || !entry.enabled) return false;
    return String(entry.value ?? '') === expected;
  }
  const entry = resolvedValues[predicate.trim()];
  if (!entry || !entry.enabled) return false;
  return isActiveNonNeutralValue(entry.value);
}

const finishCoatingSchema = z.enum(['POLYURETHANE', 'MEMBRANE', 'VENEER', 'HIGHGLOSS', 'RAW']);
const doubleSidedSchema = z.enum(['none', 'same_color', 'veneer_both']);
const glassPatternSchema = z.enum(['none', '1x1', '2x2', '3x2', '4x2']);
const slatPatternSchema = z.enum(['none', 'vertical', 'horizontal']);
const stripedPatternSchema = z.enum(['none', 'vertical', 'horizontal']);
const linerSchema = z.enum(['none', 'vertical', 'horizontal', 'recessed', 'surface']);
const hingeSideSchema = z.enum(['none', 'left', 'right', 'top']);
const handleTypeSchema = z.enum([
  'none',
  'two_hole_96',
  'two_hole_128',
  'two_hole_160',
  'two_hole_192',
  'two_hole_320',
  'knob',
  'gola_top',
  'gola_bottom',
  'tip_on',
]);
const handlePositionSchema = z.enum(['auto', 'top', 'bottom', 'center', 'left', 'right']);
const shelfPinsSchema = z.enum(['none', 'system32_full', 'system32_mid']);
const miterSchema = z.enum([
  'none',
  '1',
  '2',
  '4',
  '45_top',
  '45_bottom',
  '45_left',
  '45_right',
  '45_all',
]);
const backGrooveSchema = z.enum(['none', 'back_left', 'back_right', 'back_top', 'back_bottom']);
const steelStripSchema = z.enum(['none', 'gold', 'silver', 'black']);
const columnFlowerSchema = z.enum(['none', 'classic', 'neoclassic', 'fluted']);
const crownPlinthSchema = z.enum(['none', 'classic', 'neoclassic', 'modern']);
const columnCapitalSchema = z.enum(['none', 'classic', 'neoclassic', 'modern']);
const curveSkinMethodSchema = z.enum([
  'SOLID_MACHINED',
  'SOLID_LAMINATED',
  '5+3',
  '3+3+3',
  'Kerf 16+3',
  'SEGMENTED_FACETED',
]);
const columnConstructionMethodOptionSchema = z.enum([
  'AUTO',
  'SOLID_MACHINED',
  'SOLID_LAMINATED',
  '5+3',
  '3+3+3',
  'Kerf 16+3',
  'SEGMENTED_FACETED',
]);
const columnDimensionBasisOptionSchema = z.enum([
  'FINISHED_FACE',
  'RAW_CUT',
  'ASSEMBLY_OUTER',
]);
const columnWidthDistributionOptionSchema = z.enum([
  'AUTO_FROM_FORM',
  'EQUAL_SPLIT',
  'MANUAL_WITH_LOCKS',
]);
const surfaceMiterTimingOptionSchema = z.enum([
  'BEFORE_COATING',
  'AFTER_COATING',
]);
const grainDirectionSchema = z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE']);
const packingLevelSchema = z.enum(['none', 'standard', 'premium']);

const definitionsList: EngineeringOptionDefinition<any>[] = [
  {
    id: 'finish.coating',
    schemaVersion: 1,
    valueSchema: finishCoatingSchema,
    zeroValue: 'RAW',
    workshopDefault: 'POLYURETHANE',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ALL_KINDS,
    affectsBom: false,
    recomputesCutDims: false,
    routeStations: (val: z.infer<typeof finishCoatingSchema>): Station[] => {
      if (val === 'POLYURETHANE') return ['SANDING', 'PAINT'];
      if (val === 'MEMBRANE') return ['SANDING', 'GLUE', 'VACUUM', 'TRIM'];
      if (val === 'VENEER') return ['VENEER_PRESS', 'SANDING', 'TRIM'];
      return [];
    },
    pricingKey: 'finish.coating',
  },
  {
    id: 'finish.doubleSided',
    schemaVersion: 1,
    valueSchema: doubleSidedSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: true,
    recomputesCutDims: false,
    routeStations: (val: z.infer<typeof doubleSidedSchema>): Station[] => {
      if (val === 'same_color') return ['SANDING', 'PAINT'];
      if (val === 'veneer_both') return ['VENEER_PRESS', 'SANDING', 'TRIM'];
      return [];
    },
    pricingKey: 'finish.doubleSided',
  },
  {
    id: 'finish.ralColor',
    schemaVersion: 1,
    valueSchema: z.string().trim(),
    zeroValue: '',
    unit: 'string',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ALL_KINDS,
    affectsBom: false,
    recomputesCutDims: false,
    pricingKey: 'finish.ralColor',
  },
  {
    id: 'finish.backRalColor',
    schemaVersion: 1,
    valueSchema: z.string().trim(),
    zeroValue: '',
    unit: 'string',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    requires: ['finish.doubleSided'],
    affectsBom: false,
    recomputesCutDims: false,
    pricingKey: 'finish.backRalColor',
  },
  {
    id: 'finish.ralColorNameFa',
    schemaVersion: 1,
    valueSchema: z.string().trim(),
    zeroValue: '',
    unit: 'string',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ALL_KINDS,
    affectsBom: false,
    recomputesCutDims: false,
  },
  {
    id: 'finish.colorHex',
    schemaVersion: 1,
    valueSchema: z.string().trim(),
    zeroValue: '',
    unit: 'string',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ALL_KINDS,
    affectsBom: false,
    recomputesCutDims: false,
  },
  {
    id: 'finish.colorAssignMode',
    schemaVersion: 1,
    valueSchema: z.enum(['UNASSIGNED', 'RAL', 'CUSTOM', 'CATALOG']),
    zeroValue: 'UNASSIGNED',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ALL_KINDS,
    affectsBom: false,
    recomputesCutDims: false,
  },
  {
    id: 'facade.doorModelCode',
    schemaVersion: 1,
    valueSchema: z.string().trim(),
    zeroValue: '',
    unit: 'string',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: false,
    recomputesCutDims: false,
    pricingKey: 'facade.doorModelCode',
  },
  {
    id: 'facade.glass',
    schemaVersion: 1,
    valueSchema: glassPatternSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['ROW', 'FACE', 'ZONE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    conflictsWith: ['facade.slat', 'facade.striped'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{
            type: 'GLASS_CUTOUT',
            pattern: val,
            ...(ctx.faceId ? { faceId: ctx.faceId } : {}),
            ...(ctx.zoneId ? { zoneId: ctx.zoneId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['CNC', 'GLASS']),
    dfmRules: (val, ctx) => {
      if (val === 'none') return [];
      const issues: DfmIssue[] = [];
      if (
        (ctx.widthMm !== undefined && ctx.widthMm < 200) ||
        (ctx.heightMm !== undefined && ctx.heightMm < 200)
      ) {
        issues.push({
          code: 'GLASS_CUTOUT_PANEL_TOO_SMALL',
          severity: 'BLOCKED',
          message: `Panel (${ctx.widthMm ?? '?'}x${ctx.heightMm ?? '?'}mm) is too small for glass cutout ${val}.`,
          anchor: { ...(ctx.partId ? { partId: ctx.partId } : {}), field: 'facade.glass' },
        });
      }
      return issues;
    },
    pricingKey: 'facade.glass',
  },
  {
    id: 'facade.slat',
    schemaVersion: 1,
    valueSchema: slatPatternSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['ROW', 'FACE', 'ZONE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    conflictsWith: ['facade.glass'],
    affectsBom: false,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{
            type: 'SLAT_GROOVE',
            direction: val,
            ...(ctx.faceId ? { faceId: ctx.faceId } : {}),
            ...(ctx.zoneId ? { zoneId: ctx.zoneId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['CNC']),
    pricingKey: 'facade.slat',
  },
  {
    id: 'facade.striped',
    schemaVersion: 1,
    valueSchema: stripedPatternSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['ROW', 'FACE', 'ZONE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    conflictsWith: ['facade.glass'],
    affectsBom: false,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{
            type: 'STRIPED_GROOVE',
            direction: val,
            ...(ctx.faceId ? { faceId: ctx.faceId } : {}),
            ...(ctx.zoneId ? { zoneId: ctx.zoneId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['CNC']),
    pricingKey: 'facade.striped',
  },
  {
    id: 'facade.cornerRadiusMm',
    schemaVersion: 1,
    valueSchema: nonNegativeMm,
    zeroValue: 0,
    workshopDefault: 0,
    unit: 'mm',
    scope: ['PROJECT', 'ROW', 'FACE', 'EDGE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    conflictsWith: ['edge.miter'],
    affectsBom: false,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val > 0
        ? [{
            type: 'CORNER_RADIUS',
            radiusMm: val,
            ...(ctx.edge ? { edge: ctx.edge } : {}),
            ...(ctx.zoneId ? { zoneId: ctx.zoneId } : {}),
          }]
        : [],
    routeStations: (val) => (val > 0 ? ['CNC'] : []),
    dfmRules: (val, ctx) => {
      if (val <= 0) return [];
      const minDim = Math.min(ctx.widthMm ?? Infinity, ctx.heightMm ?? Infinity);
      if (Number.isFinite(minDim) && val * 2 >= minDim) {
        return [{
          code: 'CORNER_RADIUS_EXCEEDS_PANEL',
          severity: 'BLOCKED',
          message: `Corner radius (${val}mm) exceeds half the minimum panel span (${minDim}mm).`,
          anchor: { ...(ctx.partId ? { partId: ctx.partId } : {}), field: 'facade.cornerRadiusMm' },
        }];
      }
      return [];
    },
    pricingKey: 'facade.cornerRadiusMm',
  },
  {
    id: 'lighting.liner',
    schemaVersion: 1,
    valueSchema: linerSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['ROW', 'FACE', 'ZONE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{
            type: 'LIGHT_LINER_CHANNEL',
            mode: val,
            ...(ctx.faceId ? { faceId: ctx.faceId } : {}),
            ...(ctx.zoneId ? { zoneId: ctx.zoneId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['CNC']),
    pricingKey: 'lighting.liner',
  },
  {
    id: 'hardware.hingeSide',
    schemaVersion: 1,
    valueSchema: hingeSideSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL'],
    affectsBom: false,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{ type: 'HINGE_CUP_DRILL', side: val, ...(ctx.faceId ? { faceId: ctx.faceId } : {}) }],
    routeStations: (val) => (val === 'none' ? [] : ['CNC', 'DRILL']),
    pricingKey: 'hardware.hingeSide',
  },
  {
    id: 'hardware.hingeCount',
    schemaVersion: 1,
    valueSchema: z.int().nonnegative(),
    zeroValue: 0,
    workshopDefault: 0,
    unit: 'count',
    scope: ['ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL'],
    requires: ['hardware.hingeSide'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val) => (val > 0 ? [{ type: 'HINGE_CUP_COUNT', count: val }] : []),
    routeStations: (val) => (val > 0 ? ['CNC', 'DRILL'] : []),
    pricingKey: 'hardware.hingeCount',
  },
  {
    id: 'hardware.handleType',
    schemaVersion: 1,
    valueSchema: handleTypeSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val) => (val === 'none' ? [] : [{ type: 'HANDLE_PREP', handleType: val }]),
    routeStations: (val) =>
      val === 'none' ? [] : val === 'gola_top' || val === 'gola_bottom' ? ['CNC'] : ['DRILL'],
    pricingKey: 'hardware.handleType',
  },
  {
    id: 'hardware.handlePosition',
    schemaVersion: 1,
    valueSchema: handlePositionSchema,
    zeroValue: 'auto',
    workshopDefault: 'auto',
    unit: 'enum',
    scope: ['ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL'],
    requires: ['hardware.handleType'],
    affectsBom: false,
    recomputesCutDims: false,
  },
  {
    id: 'hardware.shelfPins',
    schemaVersion: 1,
    valueSchema: shelfPinsSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val) => (val === 'none' ? [] : [{ type: 'SHELF_PIN_DRILL', mode: val }]),
    routeStations: (val) => (val === 'none' ? [] : ['CNC', 'DRILL']),
    pricingKey: 'hardware.shelfPins',
  },
  {
    id: 'edge.miter',
    schemaVersion: 1,
    valueSchema: miterSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE', 'ZONE', 'EDGE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    conflictsWith: ['facade.cornerRadiusMm'],
    affectsBom: false,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{
            type: 'MITER_45',
            mode: val,
            ...(ctx.edge ? { edge: ctx.edge } : {}),
            ...(ctx.zoneId ? { zoneId: ctx.zoneId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['MITER']),
    pricingKey: 'edge.miter',
  },
  {
    id: 'edge.bandsMm',
    schemaVersion: 1,
    valueSchema: edgeBandsSchema,
    zeroValue: {},
    unit: 'mm',
    scope: ['PROJECT', 'ROW', 'FACE', 'EDGE'],
    appliesTo: ['FLAT_PANEL'],
    affectsBom: true,
    recomputesCutDims: true,
    routeStations: (val) =>
      Object.values(val).some(v => typeof v === 'number' && v > 0) ? ['EDGE'] : [],
    pricingKey: 'edge.bandsMm',
  },
  {
    id: 'edge.thicknessMm',
    schemaVersion: 1,
    valueSchema: nonNegativeMm,
    zeroValue: 0,
    workshopDefault: 2,
    unit: 'mm',
    scope: ['PROJECT', 'ROW', 'EDGE'],
    appliesTo: ['FLAT_PANEL'],
    affectsBom: true,
    recomputesCutDims: true,
    pricingKey: 'edge.thicknessMm',
  },
  {
    id: 'edge.backGroove',
    schemaVersion: 1,
    valueSchema: backGrooveSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['ROW', 'FACE', 'EDGE'],
    appliesTo: ['FLAT_PANEL'],
    affectsBom: false,
    recomputesCutDims: false,
    cncOpsBuilder: (val) => (val === 'none' ? [] : [{ type: 'BACK_GROOVE', side: val }]),
    routeStations: (val) => (val === 'none' ? [] : ['CNC']),
    pricingKey: 'edge.backGroove',
  },
  {
    id: 'decor.steelStrip',
    schemaVersion: 1,
    valueSchema: steelStripSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['ROW', 'FACE', 'ZONE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{
            type: 'STEEL_INLAY_GROOVE',
            finish: val,
            ...(ctx.faceId ? { faceId: ctx.faceId } : {}),
            ...(ctx.zoneId ? { zoneId: ctx.zoneId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['CNC']),
    pricingKey: 'decor.steelStrip',
  },
  {
    id: 'decor.columnFlower',
    schemaVersion: 1,
    valueSchema: columnFlowerSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['COLUMN', 'FLAT_PANEL'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{
            type: 'DECOR_COLUMN_FLOWER',
            style: val,
            ...(ctx.faceId ? { faceId: ctx.faceId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['ASSM']),
    pricingKey: 'decor.columnFlower',
  },
  {
    id: 'decor.crownPlinth',
    schemaVersion: 1,
    valueSchema: crownPlinthSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: true,
    recomputesCutDims: false,
    cncOpsBuilder: (val, ctx) =>
      val === 'none'
        ? []
        : [{
            type: 'DECOR_CROWN_PLINTH',
            style: val,
            ...(ctx.faceId ? { faceId: ctx.faceId } : {}),
          }],
    routeStations: (val) => (val === 'none' ? [] : ['ASSM']),
    pricingKey: 'decor.crownPlinth',
  },
  {
    id: 'column.capital',
    schemaVersion: 1,
    valueSchema: columnCapitalSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['COLUMN'],
    affectsBom: true,
    recomputesCutDims: false,
    pricingKey: 'column.capital',
  },
  {
    id: 'column.constructionMethod',
    schemaVersion: 1,
    valueSchema: columnConstructionMethodOptionSchema,
    zeroValue: 'AUTO',
    workshopDefault: 'AUTO',
    unit: 'enum',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ['COLUMN', 'CURVE_ARCH'],
    affectsBom: true,
    recomputesCutDims: true,
    pricingKey: 'column.constructionMethod',
  },
  {
    id: 'column.dimensionBasis',
    schemaVersion: 1,
    valueSchema: columnDimensionBasisOptionSchema,
    zeroValue: 'FINISHED_FACE',
    workshopDefault: 'FINISHED_FACE',
    unit: 'enum',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ['COLUMN'],
    affectsBom: true,
    recomputesCutDims: true,
  },
  {
    id: 'column.widthDistribution',
    schemaVersion: 1,
    valueSchema: columnWidthDistributionOptionSchema,
    zeroValue: 'AUTO_FROM_FORM',
    workshopDefault: 'AUTO_FROM_FORM',
    unit: 'enum',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ['COLUMN'],
    affectsBom: true,
    recomputesCutDims: true,
  },
  {
    id: 'surface.miterTiming',
    schemaVersion: 1,
    valueSchema: surfaceMiterTimingOptionSchema,
    zeroValue: 'AFTER_COATING',
    workshopDefault: 'AFTER_COATING',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: false,
    recomputesCutDims: false,
  },
  {
    id: 'curve.skin',
    schemaVersion: 1,
    valueSchema: curveSkinMethodSchema,
    zeroValue: '5+3',
    workshopDefault: '5+3',
    unit: 'enum',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ['CURVE_ARCH'],
    affectsBom: true,
    recomputesCutDims: false,
    pricingKey: 'curve.skin',
  },
  {
    id: 'allowance.pressOversizePerSideMm',
    schemaVersion: 1,
    valueSchema: nonNegativeMm,
    zeroValue: 0,
    unit: 'mm',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: false,
    recomputesCutDims: true,
  },
  {
    id: 'allowance.cncTrimOversizePerSideMm',
    schemaVersion: 1,
    valueSchema: nonNegativeMm,
    zeroValue: 0,
    unit: 'mm',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    affectsBom: false,
    recomputesCutDims: true,
  },
  {
    id: 'allowance.ignoreUnderMm',
    schemaVersion: 1,
    valueSchema: nonNegativeMm,
    zeroValue: 0,
    workshopDefault: 0.5,
    unit: 'mm',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ['FLAT_PANEL'],
    affectsBom: false,
    recomputesCutDims: true,
  },
  {
    id: 'grain.direction',
    schemaVersion: 1,
    valueSchema: grainDirectionSchema,
    zeroValue: 'NONE',
    workshopDefault: 'NONE',
    unit: 'enum',
    scope: ['PROJECT', 'ROW', 'FACE', 'ZONE'],
    appliesTo: ALL_KINDS,
    affectsBom: true,
    recomputesCutDims: false,
  },
  {
    id: 'packing.level',
    schemaVersion: 1,
    valueSchema: packingLevelSchema,
    zeroValue: 'none',
    workshopDefault: 'none',
    unit: 'enum',
    scope: ['PROJECT', 'ROW'],
    appliesTo: ALL_KINDS,
    affectsBom: true,
    recomputesCutDims: false,
    pricingKey: 'packing.level',
  },
];

export const ENGINEERING_OPTION_REGISTRY: Record<string, EngineeringOptionDefinition<any>> =
  Object.fromEntries(definitionsList.map(def => [def.id, def]));

export function getOptionDefinition(id: string): EngineeringOptionDefinition<any> | undefined {
  return ENGINEERING_OPTION_REGISTRY[id];
}

export function listOptionDefinitions(): EngineeringOptionDefinition<any>[] {
  return [...definitionsList];
}

export interface ValidateOptionsAgainstRegistryOptions {
  expectedSchemaVersion?: number;
  resolvedContextValues?: Record<string, ResolvedOptionEntry>;
  partId?: string;
}

export function validateOptionsAgainstRegistry(
  options: Record<string, OptionValue<unknown>> | undefined,
  scope: OptionScope,
  rowKind: OptionRowKind,
  extra: ValidateOptionsAgainstRegistryOptions = {},
): DfmIssue[] {
  const issues: DfmIssue[] = [];
  if (!options) return issues;

  const anchorBase = extra.partId ? { partId: extra.partId } : {};
  const localResolved: Record<string, { enabled: boolean; value: unknown }> = {};

  if (extra.resolvedContextValues) {
    for (const [k, entry] of Object.entries(extra.resolvedContextValues)) {
      localResolved[k] = { enabled: entry.enabled, value: entry.effectiveValue };
    }
  }

  for (const [optionId, rawOpt] of Object.entries(options)) {
    const def = ENGINEERING_OPTION_REGISTRY[optionId];
    if (!def) {
      issues.push({
        code: 'OPTION_UNREGISTERED',
        severity: 'WARNING',
        message: `Option "${optionId}" is not registered in EngineeringOptionRegistry.`,
        anchor: { ...anchorBase, field: optionId },
      });
      continue;
    }

    if (
      extra.expectedSchemaVersion !== undefined &&
      def.schemaVersion !== extra.expectedSchemaVersion
    ) {
      issues.push({
        code: 'OPTION_SCHEMA_VERSION_MISMATCH',
        severity: 'BLOCKED',
        message: `Option "${optionId}" schemaVersion (${def.schemaVersion}) does not match expected (${extra.expectedSchemaVersion}).`,
        anchor: { ...anchorBase, field: optionId },
      });
    }

    if (!def.scope.includes(scope)) {
      issues.push({
        code: 'OPTION_SCOPE_INVALID',
        severity: 'BLOCKED',
        message: `Option "${optionId}" is not permitted at scope ${scope}.`,
        anchor: { ...anchorBase, field: optionId },
      });
    }

    if (!def.appliesTo.includes(rowKind)) {
      issues.push({
        code: 'OPTION_ROW_KIND_INVALID',
        severity: 'BLOCKED',
        message: `Option "${optionId}" does not apply to row kind ${rowKind}.`,
        anchor: { ...anchorBase, field: optionId },
      });
    }

    if (!rawOpt || typeof rawOpt !== 'object' || !('state' in rawOpt)) {
      issues.push({
        code: 'OPTION_VALUE_INVALID',
        severity: 'BLOCKED',
        message: `Option "${optionId}" must be a valid 4-state OptionValue.`,
        anchor: { ...anchorBase, field: optionId },
      });
      continue;
    }

    if (rawOpt.state === 'VALUE') {
      const parsed = def.valueSchema.safeParse(rawOpt.value);
      if (!parsed.success) {
        issues.push({
          code: 'OPTION_VALUE_INVALID',
          severity: 'BLOCKED',
          message: `Option "${optionId}" has invalid value: ${parsed.error.issues[0]?.message ?? 'validation failed'}.`,
          anchor: { ...anchorBase, field: optionId },
        });
      } else {
        localResolved[optionId] = { enabled: true, value: parsed.data };
      }
    } else if (rawOpt.state === 'EXPLICIT_ZERO') {
      localResolved[optionId] = { enabled: true, value: def.zeroValue };
    } else if (rawOpt.state === 'DISABLED') {
      localResolved[optionId] = { enabled: false, value: undefined };
    }
  }

  for (const [optionId, rawOpt] of Object.entries(options)) {
    const def = ENGINEERING_OPTION_REGISTRY[optionId];
    if (!def) continue;
    if (rawOpt.state !== 'VALUE') continue;
    const entry = localResolved[optionId];
    if (!entry || !entry.enabled || !isActiveNonNeutralValue(entry.value)) continue;

    for (const conflictPred of def.conflictsWith ?? []) {
      if (matchesRulePredicate(conflictPred, localResolved)) {
        issues.push({
          code: 'OPTION_CONFLICT',
          severity: 'BLOCKED',
          message: `Option "${optionId}" conflicts with active option "${conflictPred}".`,
          anchor: { ...anchorBase, field: optionId },
        });
      }
    }

    for (const reqPred of def.requires ?? []) {
      if (!matchesRulePredicate(reqPred, localResolved)) {
        issues.push({
          code: 'OPTION_DEPENDENCY_MISSING',
          severity: 'BLOCKED',
          message: `Option "${optionId}" requires active option "${reqPred}".`,
          anchor: { ...anchorBase, field: optionId },
        });
      }
    }
  }

  return issues;
}

export function evaluateOptionDfmRules(
  resolvedOptions: Record<string, ResolvedOptionEntry>,
  ctx: Omit<OptionEvalContext, 'resolvedOptions'>,
): DfmIssue[] {
  const issues: DfmIssue[] = [];
  const evalCtx: OptionEvalContext = { ...ctx, resolvedOptions };
  for (const [optionId, entry] of Object.entries(resolvedOptions)) {
    if (!entry.enabled || entry.effectiveValue === undefined) continue;
    const def = ENGINEERING_OPTION_REGISTRY[optionId];
    if (!def?.dfmRules) continue;
    if (!def.appliesTo.includes(ctx.rowKind)) continue;
    issues.push(...def.dfmRules(entry.effectiveValue, evalCtx));
  }
  return issues;
}


// ============================================================================
// SOURCE: packages/wood-engine/src/templates/kardo-samples.ts (types + KS01..KS20 catalog summary)
// ============================================================================
import { buildParametricFurnitureAssembly } from '../geometry/parametric-furniture.js';
import { createCarcassAssemblySpec } from '../geometry/parametric/solver.js';
import { solveLinearTrim } from '../geometry/trim/index.js';
import type { StudioRow } from '../studio-draft.js';

export type KardoSampleCode =
  | 'KS01'
  | 'KS02'
  | 'KS03'
  | 'KS04'
  | 'KS05'
  | 'KS06'
  | 'KS07'
  | 'KS08'
  | 'KS09'
  | 'KS10'
  | 'KS11'
  | 'KS12'
  | 'KS13'
  | 'KS14'
  | 'KS15'
  | 'KS16'
  | 'KS17'
  | 'KS18'
  | 'KS19'
  | 'KS20';

export type KardoTemplateType =
  | 'FACE_CANVAS'
  | 'DOOR_STYLE'
  | 'COLUMN_PRESET'
  | 'CURVE_PRESET'
  | 'OPTION_BUNDLE'
  | 'COMPOSITE_PROJECT'
  | 'PARAMETRIC_ASSEMBLY'
  | 'TRIM_STYLE';

export type KardoTemplateDisplayCategory =
  | 'FLAT_DOOR_FACADE'
  | 'UTILITY_PANEL'
  | 'ASYMMETRIC_PANEL'
  | 'FILLETED_EDGE'
  | 'VERTICAL_COLUMN'
  | 'HORIZONTAL_BEAM'
  | 'COFFEE_BAR'
  | 'KITCHEN_ISLAND'
  | 'DECOR'
  | 'LINEAR_TRIM';

export interface KardoSampleDefinition {
  code: KardoSampleCode;
  nameFa: string;
  descriptionFa: string;
  templateType: KardoTemplateType;
  displayCategory: KardoTemplateDisplayCategory;
  folderName: string;
  tags: string[];
  isExperimental: true;
  dimensionsSummaryMm: string;
  buildRow: (studioRowId?: string) => StudioRow;
}

const EXP_MAT_18 = 'mdf_18_standard';
const EXP_MAT_18_NAME = 'ام‌دی‌اف ۱۸ میل استاندارد (آزمایشی)';


// Built-in Kardo Sample Catalog Summary (20 samples: KS01..KS20):
export const KARDO_BUILT_IN_SAMPLE_CATALOG_SUMMARY = [
  {
    "code": "KS01",
    "nameFa": "درب سادهٔ مات",
    "descriptionFa": "درب تخت ۴۹۸×۷۱۸×۱۸ میلی‌متر با جهت رگهٔ عمودی و پوشش مات آزمایشی",
    "templateType": "DOOR_STYLE",
    "displayCategory": "FLAT_DOOR_FACADE",
    "rowKind": "FLAT_PANEL"
  },
  {
    "code": "KS02",
    "nameFa": "درب قاب‌دار شیکر",
    "descriptionFa": "درب ۵۹۶×۷۱۶×۱۸ میلی‌متر با ۴ حاشیهٔ ۷۰ میلی‌متر و بوم میانی ۴۵۶×۵۷۶",
    "templateType": "DOOR_STYLE",
    "displayCategory": "FLAT_DOOR_FACADE",
    "rowKind": "FLAT_PANEL"
  },
  {
    "code": "KS03",
    "nameFa": "درب ویترینی شیشه‌خور",
    "descriptionFa": "درب ۴۹۶×۸۹۶×۱۸ میلی‌متر با قاب ۶۰، بازشوی مرکزی ۳۷۶×۷۷۶ و شیشهٔ ۳۷۲×۷۷۲ با لقی ۲",
    "templateType": "DOOR_STYLE",
    "displayCategory": "FLAT_DOOR_FACADE",
    "rowKind": "FLAT_PANEL"
  },
  {
    "code": "KS04",
    "nameFa": "نمای فلوت عمودی",
    "descriptionFa": "نمای ۶۰۰×۹۰۰×۱۸ با ۲۸ شیار عرض ۶، گام ۲۰، اولین مرکز ۳۰ و حاشیهٔ بالا/پایین ۴۰",
    "templateType": "FACE_CANVAS",
    "displayCategory": "FLAT_DOOR_FACADE",
    "rowKind": "FLAT_PANEL"
  },
  {
    "code": "KS05",
    "nameFa": "پنل نامتقارن",
    "descriptionFa": "پنل ۹۰۰×۷۲۰×۱۸ با بوم چپ ۳۰۰، جداکننده ۲۰، بوم راست ۵۸۰ و لاینر عمودی ۶۰۰ در بوم راست",
    "templateType": "FACE_CANVAS",
    "displayCategory": "ASYMMETRIC_PANEL",
    "rowKind": "FLAT_PANEL"
  },
  {
    "code": "KS06",
    "nameFa": "نمای فیلت‌دار",
    "descriptionFa": "پنل ۸۰۰×۴۰۰×۱۸ با فقط دو گوشهٔ بالایی R۴۰ و دو گوشهٔ پایین قائم",
    "templateType": "FACE_CANVAS",
    "displayCategory": "FILLETED_EDGE",
    "rowKind": "FLAT_PANEL"
  },
  {
    "code": "KS07",
    "nameFa": "پنل پشت تأسیسات",
    "descriptionFa": "پنل ۱۲۰۰×۶۰۰×۱۸ با سوراخ عبوری قطر ۶۰ در (۱۵۰، ۱۲۰) و بازشوی ۱۴۰×۸۰ در (۷۵۰، ۱۲۰)",
    "templateType": "FACE_CANVAS",
    "displayCategory": "UTILITY_PANEL",
    "rowKind": "FLAT_PANEL"
  },
  {
    "code": "KS08",
    "nameFa": "ستون عمودی چهاروجه",
    "descriptionFa": "ستون مقطع خارجی ۳۰۰×۳۰۰، ارتفاع ۲۴۰۰، ورق ۱۸، چهار وجه با فارسی قائم و دو قید داخلی و یک وجه شیاردار",
    "templateType": "COLUMN_PRESET",
    "displayCategory": "VERTICAL_COLUMN",
    "rowKind": "COLUMN"
  },
  {
    "code": "KS09",
    "nameFa": "تیرک افقی دکور",
    "descriptionFa": "تیرک افقی مقطع ۲۵۰×۲۰۰، طول محوری ۱۸۰۰، ۴ وجه، دو قید در ۳۰۰ و ۱۵۰۰، وجه زیرین قابل انتخاب",
    "templateType": "COLUMN_PRESET",
    "displayCategory": "HORIZONTAL_BEAM",
    "rowKind": "COLUMN"
  },
  {
    "code": "KS10",
    "nameFa": "بدنهٔ مرجع کتابخانه",
    "descriptionFa": "بدنهٔ ۱۲۰۰×۴۵۰×۹۰۰ با دو دیوارهٔ تمام‌قد ۱۸، سقف و کف بین دیواره‌ها و دو طبقهٔ عمق ۴۲۰",
    "templateType": "PARAMETRIC_ASSEMBLY",
    "displayCategory": "DECOR",
    "rowKind": "PARAMETRIC_ASSEMBLY"
  },
  {
    "code": "KS11",
    "nameFa": "کافی‌بار کلاسیک",
    "descriptionFa": "کافی‌بار ۲۰۰۰×۶۰۰×۲۴۰۰ با پشتی دکوراتیو، ۳ شلف ۱۸/۲۵/۳۶، ۲ کشو، درب شیشه‌خور، جاگیلاسی و لاینر",
    "templateType": "PARAMETRIC_ASSEMBLY",
    "displayCategory": "COFFEE_BAR",
    "rowKind": "PARAMETRIC_ASSEMBLY"
  },
  {
    "code": "KS12",
    "nameFa": "کافی‌بار قوسی نامتقارن",
    "descriptionFa": "کافی‌بار ۲۲۰۰×۶۰۰×۲۴۰۰ با سمت چپ قوسی R۲۰۰، راست حجمی، پیشانی قوسی دهانه ۱۴۰۰ و خیز ۲۵۰",
    "templateType": "PARAMETRIC_ASSEMBLY",
    "displayCategory": "COFFEE_BAR",
    "rowKind": "PARAMETRIC_ASSEMBLY"
  },
  {
    "code": "KS13",
    "nameFa": "جزیرهٔ آشپزخانه",
    "descriptionFa": "جزیره صفحه ۲۲۰۰×۹۰۰×۳۶، ارتفاع نهایی ۹۰۰، پاخور ۱۰۰، پیش‌آمدگی ۵۰ چپ/راست، ۳۰ جلو، ۲۷۰ پشت",
    "templateType": "PARAMETRIC_ASSEMBLY",
    "displayCategory": "KITCHEN_ISLAND",
    "rowKind": "PARAMETRIC_ASSEMBLY"
  },
  {
    "code": "KS14",
    "nameFa": "دکور باز با شلف و جاگیلاسی",
    "descriptionFa": "دکور ۱۴۰۰×۴۰۰×۲۱۰۰ بدون پشت، تقسیم‌کننده میانی، شلف‌ها در ۹۰۰ و ۱۴۰۰، جاگیلاسی ۳۶۰×۲۴۰×۳۲ و لاینر روکار",
    "templateType": "PARAMETRIC_ASSEMBLY",
    "displayCategory": "DECOR",
    "rowKind": "LIGHT_LINER"
  },
  {
    "code": "KS15",
    "nameFa": "تاج سه‌پله ۱۰ سانت (۱۵ متر)",
    "descriptionFa": "تاج کلاسیک/نئوکلاسیک با پروفیل سه‌پله روی شاخه‌های ۲۴۰۰ میلی‌متری",
    "templateType": "TRIM_STYLE",
    "displayCategory": "LINEAR_TRIM",
    "rowKind": "LINEAR_TRIM"
  },
  {
    "code": "KS16",
    "nameFa": "تاج کلاسیک روتاجی‌دوبل ۳۲ میل",
    "descriptionFa": "بدنه ۱۰ سانت سه‌پله + روتاجی دوبل ۳۲ میل تیغه کلاسیک + پشت‌تاجی فارسی + آفست ۲۰- میلی‌متر",
    "templateType": "TRIM_STYLE",
    "displayCategory": "LINEAR_TRIM",
    "rowKind": "LINEAR_TRIM"
  },
  {
    "code": "KS17",
    "nameFa": "تاج ممبران وکیوم PVC",
    "descriptionFa": "تاج ممبران با روتاجی جداگانه بول‌نوز جهت پرس وکیوم مجزا پیش از مونتاژ",
    "templateType": "TRIM_STYLE",
    "displayCategory": "LINEAR_TRIM",
    "rowKind": "LINEAR_TRIM"
  },
  {
    "code": "KS18",
    "nameFa": "پاخور دوبل لبه‌ای + لاینر + نوار آب‌بند",
    "descriptionFa": "پاخور ۱۰۰ میلی‌متری با تریشه دوبل لبه بالا، شیار لاینر توکار و نوار ژله‌ای آب‌بندی کف",
    "templateType": "TRIM_STYLE",
    "displayCategory": "LINEAR_TRIM",
    "rowKind": "LINEAR_TRIM"
  },
  {
    "code": "KS19",
    "nameFa": "زیرچراغی تریشه‌ای ۵ سانت طرح‌دار",
    "descriptionFa": "زیرچراغی کلاسیک آویز زیر کابینت هوایی با پروفیل دوپله و پشت‌کار فارسی",
    "templateType": "TRIM_STYLE",
    "displayCategory": "LINEAR_TRIM",
    "rowKind": "LINEAR_TRIM"
  },
  {
    "code": "KS20",
    "nameFa": "زیرچراغی کفی‌پوش لاینر فلت دوپله",
    "descriptionFa": "پنل تمام‌عمق زیر کابینت هوایی با کانال لاینر فلت هم‌سطح، پیوستگی درز و سوراخ خروج سیم",
    "templateType": "TRIM_STYLE",
    "displayCategory": "LINEAR_TRIM",
    "rowKind": "LINEAR_TRIM"
  }
] as const;

// Exported helper functions in kardo-samples.ts:
// export function getKardoSampleDefinition(code: KardoSampleCode): KardoSampleDefinition;
// export function buildKardoSampleRow(code: KardoSampleCode, studioRowId?: string): StudioRow;
// export function generateSampleSvgPreview(code: KardoSampleCode): string;
