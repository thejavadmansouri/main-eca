import {axisExtent} from "./manufacturing/axis-bore.js";
import {utilitySchema,productionSchema,serviceBounds,serviceCuts,applyRoutes} from './manufacturing/room-production.js';
import {roomCalibrationSchema} from './workshop-standards/room-calibration.js';
import type { BoardMate } from './manufacturing/board-mate.js';
import { boardSupportSchema, resolveSupportedUnits } from './manufacturing/board-support.js';
import {compoundDoor,linkedDoors,PRESS_REVIEW,developDoor, type BendSheet} from './geometry/forming.js';
import {compileFittings} from './geometry/room-profiles.js';
import { compileHardwareDrilling, type HardwareDrilling } from './geometry/hardware-drilling.js';
import { resolveBoardMounts, type BoardMount } from './manufacturing/board-mount.js';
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
  isPolygonSelfIntersecting,
  DEFAULT_SUPPORTED_CNC_EXPORT_OPS,
} from './geometry/surface/face-features.js';
import type { PositiveVolumeBomPartSpec } from './geometry/surface/positive-volumes.js';
import type { ShapeDocumentSpec } from './geometry/shape-composer/shape-boolean-solver.js';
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
  boardPanelRole,
  boardPanelRoles,
  type BoardPanelRole,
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
import { solvePanelDoublingParts } from './manufacturing/doubling.js';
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
  type CabinetCalcSettings,
  resolveCabinetCalcSettings,
} from './workshop-standards/cabinet-calc.js';
import {
  ENGINEERING_OPTION_REGISTRY,
  evaluateOptionDfmRules,
  getOptionDefinition,
  isMiterActive,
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
  checkWorkshopMachineLimits,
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
  productCategory: z.enum(['DOOR', 'DRAWER', 'PANEL', 'GENERAL']).optional(),
  role: materialRoleSchema.optional(),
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

// A closed external trim path on the finished face, in mm from bottom left.
// The blank remains rectangular for saw placement and stock accounting.
export function validPanelOutline(value: unknown, w: number, h: number): value is {xMm:number; yMm:number}[] {
  if (!Array.isArray(value) || value.length < 3 || value.length > 2048 ||
    !value.every(p => Number.isFinite(p?.xMm) && Number.isFinite(p?.yMm) &&
      p.xMm >= 0 && p.xMm <= w && p.yMm >= 0 && p.yMm <= h)) return false;
  const xs = value.map(p => p.xMm), ys = value.map(p => p.yMm);
  if (Math.min(...xs) !== 0 || Math.min(...ys) !== 0 ||
      Math.abs(Math.max(...xs)-w) > 1e-6 || Math.abs(Math.max(...ys)-h) > 1e-6) return false;
  let area = 0;
  for (let i=0;i<value.length;i++) {
    const a = value[i], b = value[(i+1)%value.length];
    if (a.xMm === b.xMm && a.yMm === b.yMm) return false;
    area += a.xMm*b.yMm - a.yMm*b.xMm;
  }
  return Math.abs(area) > 1e-6 && !isPolygonSelfIntersecting(value);
}

export interface StudioFlatPanelSpec {
  boardMount?: BoardMount;
  boardWidthAnchor?: 'LEFT' | 'CENTER' | 'RIGHT';
  boardMate?: BoardMate;
  panelRole?: BoardPanelRole;
  panelOutlineMm?: { xMm: number; yMm: number }[];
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
  boardDrilling?: HardwareDrilling;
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
  shapeDocument?: ShapeDocumentSpec;
}

export interface StudioColumnFaceOverride {
  /** Door-grid fields on the manufactured panel, independent of the column path. */
  panelOptions?: StudioRow['options'];
  panelLabel?: string;
  panelQuantity?: number;
  panelRole?: MaterialRole;
  productCategory?: StudioFlatPanelSpec['productCategory'];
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
  finish?: string;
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
  shapeDocument?: ShapeDocumentSpec;
}

export const studioRowSchema = z.strictObject({
  boardSupport: boardSupportSchema.optional(),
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

// Room coordinates are drawing information only. Stock is compiled exclusively
// from the linked studio rows, never from walls, openings or appliance symbols.
export const studioRoomPlanSchema = z.strictObject({
  wallSettings: z.array(z.strictObject({
    name: z.string().trim().max(40).optional(),
    thickness: z.number().min(1).max(1500).optional(),
    height: z.number().min(100).max(30000).optional(),
  })).max(64).optional(),
  utilities:z.array(utilitySchema).max(256).optional(),
  height: z.number().positive().max(30000),
  points: z.array(z.strictObject({ x: z.number().finite(), y: z.number().finite() })).min(3).max(64),
  openings: z.array(z.strictObject({
    id: identifier, wall: z.int().nonnegative(), start: z.number().nonnegative(),
    width: z.number().positive(), height: z.number().positive(), sill: z.number().nonnegative(),
    kind: z.enum(['door','window','column']), depth: z.number().nonnegative(), reverse: z.boolean(),
  })).max(256),
  placements: z.array(z.strictObject({
    fit:z.strictObject({loops:z.array(z.array(z.tuple([z.number(),z.number()])).min(3).max(8192)).min(1).max(128), gap:z.number().nonnegative()}).optional(),
    rowId: identifier, wall: z.int().nonnegative(), start: z.number().nonnegative(),
    bottom: z.number().nonnegative(), setback: z.number().nonnegative().optional(), appliance: z.enum(['sink','hob']).optional(),
  })).max(512),
});
export type StudioRoomPlan = z.infer<typeof studioRoomPlanSchema>;

export const studioDraftSchema = z.strictObject({
  roomPlan: studioRoomPlanSchema.optional(),
  production:productionSchema.optional(),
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
  if (source.kind === 'FLAT_PANEL') {
    delete clonedSpec.boardMount;
    delete clonedSpec.boardMate;
  }
  const clonedRow: StudioRow = {
    ...deepClone(source),
    studioRowId: targetId,
    rowOrder: draft.rows.length,
    spec: clonedSpec,
  };
  delete clonedRow.boardSupport;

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
    ...(standards.veneerPressLimits !== undefined ? { veneerPressLimits: standards.veneerPressLimits } : {}),
    ...(standards.paintBoothLimits !== undefined ? { paintBoothLimits: standards.paintBoothLimits } : {}),
    ...(standards.sawLimits !== undefined ? { sawLimits: standards.sawLimits } : {}),
    ...(standards.edgeBanderLimits !== undefined ? { edgeBanderLimits: standards.edgeBanderLimits } : {}),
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
  bendDevelopment?: BendSheet;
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
  maxPositiveHeightMm?: number;
  maxBackPositiveHeightMm?: number;
  maxBackDepthMm?: number;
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

function appendCncExporterSupportIssues(
  partIdValue: string,
  cncOps: readonly Record<string, unknown>[],
  standards: WorkshopStandards,
  rowIssues: DfmIssue[],
): void {
  if (!cncOps || cncOps.length === 0) return;
  const supportedOps = standards.supportedCncExportOps ?? DEFAULT_SUPPORTED_CNC_EXPORT_OPS;
  const exportCheck = checkCncExporterSupport(cncOps, [], supportedOps);
  for (const iss of exportCheck.blockedIssues) {
    if (iss.code === 'UNSUPPORTED_EXPORTER_OPERATION') {
      rowIssues.push({
        ...iss,
        anchor: {
          ...iss.anchor,
          partId: partIdValue,
        },
      });
    }
  }
}

function buildSequencedRoute(
  opts: Parameters<typeof sequenceProductionRoute>[0],
  rowIssues: DfmIssue[],
): Route {
  const res = sequenceProductionRoute(opts);
  if (res.issues.length > 0) {
    rowIssues.push(...res.issues);
  }
  return res.route;
}

function hasActiveEdgeBand(edgeBands: EdgeBands): boolean {
  return Object.values(edgeBands).some(v => typeof v === 'number' && v > 0);
}

function computeEdgeBandConsumptionMm(
  edgeBandsMm: EdgeBands,
  finishedDims: Dimensions,
  activeCalc: CabinetCalcSettings | null,
): { rawMm: number; withWasteMm: number; belowMinPartSize: boolean } {
  const overhangPerSide = activeCalc ? activeCalc.edgeAndCutting.edgeBandOverhangPerSideMm : 0;
  const wasteFactor = activeCalc ? 1 + activeCalc.edgeAndCutting.edgeBandWastePercent / 100 : 1;
  const rawMm =
    ((edgeBandsMm.L1 ?? 0) > 0 ? finishedDims.heightMm + 2 * overhangPerSide : 0) +
    ((edgeBandsMm.L2 ?? 0) > 0 ? finishedDims.heightMm + 2 * overhangPerSide : 0) +
    ((edgeBandsMm.W1 ?? 0) > 0 ? finishedDims.widthMm + 2 * overhangPerSide : 0) +
    ((edgeBandsMm.W2 ?? 0) > 0 ? finishedDims.widthMm + 2 * overhangPerSide : 0);
  const withWasteMm = rawMm * wasteFactor;
  const belowMinPartSize = Boolean(
    activeCalc &&
      rawMm > 0 &&
      Math.min(finishedDims.widthMm, finishedDims.heightMm) < activeCalc.edgeAndCutting.minEdgeBandableDimMm,
  );
  return { rawMm, withWasteMm, belowMinPartSize };
}

function parseSlotCouplingsForRow(
  rawCouplings: unknown,
  defaultPartId: string,
  defaultMaterialId: string,
  slotClearanceMm: number,
): { records: SlotCouplingRecord[]; issues: DfmIssue[] } {
  const records: SlotCouplingRecord[] = [];
  const issues: DfmIssue[] = [];
  if (!Array.isArray(rawCouplings)) return { records, issues };

  for (let i = 0; i < rawCouplings.length; i++) {
    const raw = rawCouplings[i];
    if (!raw || typeof raw !== 'object') continue;
    const sc = raw as Record<string, unknown>;
    const thicknessParsed = thicknessSchema.safeParse(
      sc.thickness ?? {
        measurementStatus: 'NOMINAL_ONLY',
        nominalThicknessMm: 16,
        measuredThicknessMm: null,
      },
    );
    if (!thicknessParsed.success) {
      issues.push({
        code: 'INVALID_DIMENSIONS',
        severity: 'BLOCKED',
        message: 'Invalid thickness record in slotCouplings.',
        anchor: { partId: defaultPartId, field: 'slotCouplings' },
      });
      continue;
    }
    const res = computeSlotCoupling({
      jointId: typeof sc.jointId === 'string' && sc.jointId.trim() ? sc.jointId.trim() : `joint-${i + 1}`,
      partId: typeof sc.partId === 'string' && sc.partId.trim() ? sc.partId.trim() : defaultPartId,
      allocatedMaterialId:
        typeof sc.allocatedMaterialId === 'string' && sc.allocatedMaterialId.trim()
          ? sc.allocatedMaterialId.trim()
          : defaultMaterialId,
      ...(typeof sc.allocatedOffcutId === 'string' && sc.allocatedOffcutId.trim()
        ? { allocatedOffcutId: sc.allocatedOffcutId.trim() }
        : {}),
      thickness: thicknessParsed.data,
      slotClearanceMm:
        typeof sc.slotClearanceMm === 'number' && Number.isFinite(sc.slotClearanceMm)
          ? sc.slotClearanceMm
          : slotClearanceMm,
      requireCaliperVerified: Boolean(sc.requireCaliperVerified),
    });
    records.push(res.coupling);
    issues.push(...res.issues);
  }
  return { records, issues };
}

function isPositiveFiniteNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

export function canonicalizeOrderPlanForNesting(plan: CanonicalOrderPlan): CanonicalNestingPart[] {
  return plan.nestingParts.map(p => ({ ...p }));
}

const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
const round3 = (v: number): number => Math.round((v + Number.EPSILON) * 1000) / 1000;

function resolveFaceOverride(
  faceOverrides: Record<string, StudioColumnFaceOverride> | undefined,
  candidateKeys: readonly string[],
): StudioColumnFaceOverride | undefined {
  if (!faceOverrides) return undefined;
  for (const key of candidateKeys) {
    if (key && Object.prototype.hasOwnProperty.call(faceOverrides, key)) {
      return faceOverrides[key];
    }
  }
  return undefined;
}

function collectZoneLeavesAndMaxDepth(zones: readonly SolvedFaceZone[]): {
  nonFlatZones: SolvedFaceZone[];
  maxDepthMm: number;
} {
  const nonFlatZones: SolvedFaceZone[] = [];
  let maxDepthMm = 0;
  const walk = (list: readonly SolvedFaceZone[]) => {
    for (const z of list) {
      if (z.profile !== 'FLAT') {
        nonFlatZones.push(z);
        if (typeof z.depthMm === 'number' && z.depthMm > maxDepthMm) {
          maxDepthMm = z.depthMm;
        }
      }
      if (z.zones && z.zones.length > 0) {
        walk(z.zones);
      }
    }
  };
  walk(zones);
  return { nonFlatZones, maxDepthMm };
}

function hasBevelEdgeInterference(opts: {
  thicknessMm: number;
  leftBevelDeg: number;
  rightBevelDeg: number;
  faceWidthMm: number;
  nonFlatZones: readonly SolvedFaceZone[];
  frontGrooveDepthMm?: number;
  explicitInterference?: boolean;
}): boolean {
  if (opts.explicitInterference !== undefined) {
    return opts.explicitInterference;
  }
  const grooveDepth = opts.frontGrooveDepthMm ?? 0;
  if (grooveDepth <= 0 && opts.nonFlatZones.length === 0) return false;
  if (opts.leftBevelDeg <= 0.1 && opts.rightBevelDeg <= 0.1) return false;

  const leftTan = Math.tan((Math.min(85, Math.max(0, opts.leftBevelDeg)) * Math.PI) / 180);
  const rightTan = Math.tan((Math.min(85, Math.max(0, opts.rightBevelDeg)) * Math.PI) / 180);

  for (const z of opts.nonFlatZones) {
    const zDepth = typeof z.depthMm === 'number' && z.depthMm > 0 ? z.depthMm : grooveDepth;
    if (zDepth <= 0) continue;
    const leftSetback = zDepth * leftTan;
    const rightSetback = zDepth * rightTan;
    if (leftSetback > 0 && z.xMm < leftSetback - 1e-6) return true;
    if (rightSetback > 0 && opts.faceWidthMm - (z.xMm + z.widthMm) < rightSetback - 1e-6) return true;
  }
  return false;
}

function buildCrossSectionMetrics(opts: {
  partId: string;
  faceId?: string;
  nominalThicknessMm: number;
  measuredThicknessMm: number | null;
  frontGrooveDepthMm: number;
  hingeCupDepthMm: number;
  slotClearanceMm: number;
  kerfRemainingSkinMm?: number;
  maxPositiveHeightMm?: number;
  maxBackPositiveHeightMm?: number;
  maxBackDepthMm?: number;
}): CncCrossSectionMetrics {
  const effectiveThickness = opts.measuredThicknessMm ?? opts.nominalThicknessMm;
  return {
    partId: opts.partId,
    ...(opts.faceId ? { faceId: opts.faceId } : {}),
    nominalThicknessMm: opts.nominalThicknessMm,
    measuredThicknessMm: opts.measuredThicknessMm,
    frontGrooveDepthMm: opts.frontGrooveDepthMm,
    hingeCupDepthMm: opts.hingeCupDepthMm,
    remainingWebMm: round3(
      effectiveThickness - opts.frontGrooveDepthMm - Math.max(opts.hingeCupDepthMm, opts.maxBackDepthMm ?? 0),
    ),
    slotClearanceMm: opts.slotClearanceMm,
    slotWidthMm: round2(effectiveThickness + opts.slotClearanceMm),
    ...(opts.kerfRemainingSkinMm !== undefined ? { kerfRemainingSkinMm: opts.kerfRemainingSkinMm } : {}),
    ...(opts.maxPositiveHeightMm && opts.maxPositiveHeightMm > 0
      ? { maxPositiveHeightMm: opts.maxPositiveHeightMm }
      : {}),
    ...(opts.maxBackPositiveHeightMm && opts.maxBackPositiveHeightMm > 0
      ? { maxBackPositiveHeightMm: opts.maxBackPositiveHeightMm }
      : {}),
    ...(opts.maxBackDepthMm && opts.maxBackDepthMm > 0 ? { maxBackDepthMm: opts.maxBackDepthMm } : {}),
  };
}

function createPositiveVolumeBomItem(opts: {
  studioRowId: string;
  partId: string;
  partKey: string;
  partSpec: PositiveVolumeBomPartSpec;
  rowQuantity: number;
  defaultMaterialId: string;
  defaultMaterialType: string;
  defaultGrainDirection: SkinGrainDirection;
  faceId?: string;
  coating?: string;
  issues: DfmIssue[];
}): CanonicalBomItem {
  const ps = opts.partSpec;
  const baseStations: Station[] = [
    'SAW',
    'EDGE',
    ...(ps.requiresCnc || ps.hasMiter45 ? (['CNC'] as const) : []),
    'GLUE',
    'ASSM',
    'QC_PACK',
  ];
  const route = buildSequencedRoute(
    {
      stations: baseStations,
      profile: null,
      preserveExplicitOrder: false,
      coating: opts.coating,
      hasEdgeBanding: true,
      requiresCnc: ps.requiresCnc || ps.hasMiter45,
      hasMiter: ps.hasMiter45,
      partId: opts.partId,
    },
    opts.issues,
  );
  const w = Math.max(1, round2(ps.widthMm));
  const h = Math.max(1, round2(ps.heightMm));
  const t = Math.max(1, round2(ps.thicknessMm));
  const cncOps: Record<string, unknown>[] = ps.hasMiter45
    ? [{ type: 'MITER_45', sourceOpId: ps.sourceOpId, kind: ps.kind }]
    : [];
  return {
    studioRowId: opts.studioRowId,
    partId: opts.partId,
    partKey: opts.partKey,
    partName: ps.partName,
    partKind: 'COMPONENT',
    bomKind: 'SHEET_PART',
    materialRole: 'VISIBLE_FACADE',
    sheetNestable: true,
    materialCostExempt: false,
    finishedDims: { widthMm: w, heightMm: h },
    cutDims: { widthMm: w, heightMm: h },
    rawCutDims: { widthMm: w, heightMm: h },
    thicknessMm: t,
    quantity: ps.quantity * opts.rowQuantity,
    materialId: ps.materialId ?? opts.defaultMaterialId,
    materialType: ps.materialType ?? opts.defaultMaterialType,
    grainDirection: opts.defaultGrainDirection,
    edgeBandsMm: {},
    route,
    requiresCnc: ps.requiresCnc || ps.hasMiter45,
    hasMiter45: ps.hasMiter45,
    cncOps,
    cncOpsCanonicalHash: computeCncOpsCanonicalHash(cncOps),
    ...(opts.faceId ? { faceId: opts.faceId } : {}),
    ...(opts.coating ? { finish: opts.coating } : {}),
  };
}

function collectCanvasTreeOptionsIssues(
  canvas: FaceCanvas | undefined,
  rowKind: StudioRowKind,
  partIdStr: string,
  resolvedCtx: Record<string, ResolvedOptionEntry>,
  treeInput?: OptionTreeInput,
): DfmIssue[] {
  if (!canvas) return [];
  const issues: DfmIssue[] = [];
  if (canvas.options) {
    issues.push(
      ...validateOptionsAgainstRegistry(canvas.options, 'FACE', rowKind, {
        partId: partIdStr,
        resolvedContextValues: resolvedCtx,
      }),
    );
  }
  if (canvas.faceEdges) {
    for (const edgeKey of ['L1', 'L2', 'W1', 'W2'] as const) {
      const edgeOpts = canvas.faceEdges[edgeKey];
      if (edgeOpts) {
        const edgeCtx = treeInput
          ? resolveOptionTree({ ...treeInput, edge: edgeKey })
          : resolvedCtx;
        issues.push(
          ...validateOptionsAgainstRegistry(edgeOpts, 'EDGE', rowKind, {
            partId: partIdStr,
            resolvedContextValues: edgeCtx,
          }),
        );
      }
    }
  }
  const walkZones = (zones: FaceCanvas['zones'], ancestors: OptionZoneLayer[]) => {
    for (const z of zones) {
      const curZonePath: OptionZoneLayer[] = [
        ...ancestors,
        { zoneId: z.id, options: z.options, zoneEdges: z.zoneEdges },
      ];
      const zoneCtx = treeInput
        ? resolveOptionTree({ ...treeInput, zonePath: curZonePath })
        : resolvedCtx;
      if (z.options) {
        issues.push(
          ...validateOptionsAgainstRegistry(z.options, 'ZONE', rowKind, {
            partId: partIdStr,
            resolvedContextValues: zoneCtx,
          }),
        );
      }
      if (z.zoneEdges) {
        for (const edgeKey of ['L1', 'L2', 'W1', 'W2'] as const) {
          const edgeOpts = z.zoneEdges[edgeKey];
          if (edgeOpts) {
            const zeCtx = treeInput
              ? resolveOptionTree({ ...treeInput, zonePath: curZonePath, edge: edgeKey })
              : zoneCtx;
            issues.push(
              ...validateOptionsAgainstRegistry(edgeOpts, 'EDGE', rowKind, {
                partId: partIdStr,
                resolvedContextValues: zeCtx,
              }),
            );
          }
        }
      }
      if (z.zones && z.zones.length > 0) walkZones(z.zones, curZonePath);
    }
  };
  walkZones(canvas.zones, []);
  return issues;
}

function collectOptionOutputs(
  resolvedTree: Record<string, ResolvedOptionEntry>,
  partEdges: StudioRow['partEdges'] | undefined,
  evalCtx: Omit<OptionEvalContext, 'resolvedOptions'>,
  extra?: {
    canvas?: FaceCanvas;
    treeInput?: OptionTreeInput;
  },
): {
  cncOps: Record<string, unknown>[];
  routeStations: Station[];
  dfmIssues: DfmIssue[];
  hasMiter: boolean;
} {
  const cncOps: Record<string, unknown>[] = [];
  const routeStations: Station[] = [];
  const dfmIssues: DfmIssue[] = [];
  let hasMiter = false;
  const fullCtx: OptionEvalContext = { ...evalCtx, resolvedOptions: resolvedTree };

  for (const [optionId, entry] of Object.entries(resolvedTree)) {
    if (entry.inheritedFrom === 'WORKSHOP_STANDARD' || entry.inheritedFrom === 'NONE') continue;
    if (!entry.enabled || entry.effectiveValue === undefined) continue;
    const def = ENGINEERING_OPTION_REGISTRY[optionId];
    if (!def || !def.appliesTo.includes(evalCtx.rowKind)) continue;

    if (optionId === 'edge.miter' && isMiterActive(entry.effectiveValue)) {
      hasMiter = true;
    }
    if (def.cncOpsBuilder) {
      cncOps.push(...def.cncOpsBuilder(entry.effectiveValue, fullCtx));
    }
    if (def.routeStations) {
      routeStations.push(...def.routeStations(entry.effectiveValue));
    }
  }

  const baseTreeInput: OptionTreeInput = extra?.treeInput ?? {
    rowKind: evalCtx.rowKind,
    partEdges,
    faceOptions: extra?.canvas?.options,
    faceEdges: extra?.canvas?.faceEdges,
  };

  const emitFromResolvedEdge = (
    optionId: string,
    entry: ResolvedOptionEntry,
    edgeKey: EdgeCode,
    zoneId?: string,
  ) => {
    if (!entry.enabled || entry.effectiveValue === undefined) return;
    const def = ENGINEERING_OPTION_REGISTRY[optionId];
    if (!def || !def.appliesTo.includes(evalCtx.rowKind)) return;
    if (optionId === 'edge.miter' && isMiterActive(entry.effectiveValue)) hasMiter = true;
    const ctxWithScope: OptionEvalContext = {
      ...fullCtx,
      edge: edgeKey,
      ...(zoneId ? { zoneId } : {}),
    };
    if (def.cncOpsBuilder) {
      const ops = def.cncOpsBuilder(entry.effectiveValue, ctxWithScope);
      cncOps.push(...(zoneId ? ops.map(op => ({ ...op, ...(op.zoneId ? {} : { zoneId }) })) : ops));
    }
    if (def.routeStations) {
      routeStations.push(...def.routeStations(entry.effectiveValue));
    }
    if (def.dfmRules) {
      dfmIssues.push(...def.dfmRules(entry.effectiveValue, ctxWithScope));
    }
  };

  // PART_EDGE & FACE_EDGE (resolved with FACE_EDGE overriding PART_EDGE)
  const faceEdges = extra?.canvas?.faceEdges;
  if (partEdges || faceEdges) {
    for (const edgeKey of ['L1', 'L2', 'W1', 'W2'] as const) {
      const pMap = partEdges?.[edgeKey];
      const fMap = faceEdges?.[edgeKey];
      if (!pMap && !fMap) continue;
      const keys = new Set<string>([
        ...Object.keys(pMap ?? {}),
        ...Object.keys(fMap ?? {}),
      ]);
      for (const optionId of keys) {
        const entry = resolveSingleOptionFromTree(optionId, { ...baseTreeInput, edge: edgeKey });
        if (entry.inheritedFrom !== 'PART_EDGE' && entry.inheritedFrom !== 'FACE_EDGE') continue;
        emitFromResolvedEdge(optionId, entry, edgeKey);
      }
    }
  }

  // ZONE & ZONE_EDGE (recursive, outermost -> innermost)
  if (extra?.canvas?.zones?.length) {
    const walkZones = (zones: FaceCanvas['zones'], ancestors: OptionZoneLayer[]) => {
      for (const z of zones) {
        const curZonePath: OptionZoneLayer[] = [
          ...ancestors,
          { zoneId: z.id, options: z.options, zoneEdges: z.zoneEdges },
        ];
        if (z.options) {
          for (const optionId of Object.keys(z.options)) {
            const entry = resolveSingleOptionFromTree(optionId, {
              ...baseTreeInput,
              zonePath: curZonePath,
            });
            if (entry.inheritedFrom !== 'ZONE') continue;
            if (!entry.enabled || entry.effectiveValue === undefined) continue;
            const def = ENGINEERING_OPTION_REGISTRY[optionId];
            if (!def || !def.appliesTo.includes(evalCtx.rowKind)) continue;
            if (optionId === 'edge.miter' && isMiterActive(entry.effectiveValue)) hasMiter = true;
            const zoneCtx: OptionEvalContext = { ...fullCtx, zoneId: z.id };
            if (def.cncOpsBuilder) {
              const ops = def.cncOpsBuilder(entry.effectiveValue, zoneCtx);
              cncOps.push(...ops.map(op => ({ ...op, ...(op.zoneId ? {} : { zoneId: z.id }) })));
            }
            if (def.routeStations) {
              routeStations.push(...def.routeStations(entry.effectiveValue));
            }
            if (def.dfmRules) {
              dfmIssues.push(...def.dfmRules(entry.effectiveValue, zoneCtx));
            }
          }
        }
        if (z.zoneEdges) {
          for (const edgeKey of ['L1', 'L2', 'W1', 'W2'] as const) {
            const zeMap = z.zoneEdges[edgeKey];
            if (!zeMap) continue;
            for (const optionId of Object.keys(zeMap)) {
              const entry = resolveSingleOptionFromTree(optionId, {
                ...baseTreeInput,
                zonePath: curZonePath,
                edge: edgeKey,
              });
              if (entry.inheritedFrom !== 'ZONE_EDGE') continue;
              emitFromResolvedEdge(optionId, entry, edgeKey, z.id);
            }
          }
        }
        if (z.zones && z.zones.length > 0) {
          walkZones(z.zones, curZonePath);
        }
      }
    };
    walkZones(extra.canvas.zones, []);
  }

  dfmIssues.push(...evaluateOptionDfmRules(resolvedTree, evalCtx));
  return { cncOps, routeStations, dfmIssues, hasMiter };
}

function extractBomFinishMetadata(
  resolvedTree: Record<string, ResolvedOptionEntry>,
): {
  doubleSidedFinish?: string;
  ralColor?: string;
  backRalColor?: string;
} {
  const readActiveStr = (key: string): string | undefined => {
    const entry = resolvedTree[key];
    if (!entry || entry.inheritedFrom === 'WORKSHOP_STANDARD' || entry.inheritedFrom === 'NONE') {
      return undefined;
    }
    if (!entry.enabled || typeof entry.effectiveValue !== 'string') return undefined;
    const trimmed = entry.effectiveValue.trim();
    return trimmed && trimmed !== 'none' ? trimmed : undefined;
  };
  const doubleSidedFinish = readActiveStr('finish.doubleSided');
  const ralColor = readActiveStr('finish.ralColor');
  const backRalColor = readActiveStr('finish.backRalColor');
  return {
    ...(doubleSidedFinish ? { doubleSidedFinish } : {}),
    ...(ralColor ? { ralColor } : {}),
    ...(backRalColor ? { backRalColor } : {}),
  };
}

function resolveActiveOptionString(
  resolvedTree: Record<string, ResolvedOptionEntry>,
  key: string,
): string | undefined {
  const entry = resolvedTree[key];
  if (!entry || entry.inheritedFrom === 'WORKSHOP_STANDARD' || entry.inheritedFrom === 'NONE') {
    return undefined;
  }
  if (!entry.enabled || typeof entry.effectiveValue !== 'string') return undefined;
  const trimmed = entry.effectiveValue.trim();
  return trimmed && trimmed !== 'none' ? trimmed : undefined;
}

function collectOptionBomAccessories(opts: {
  resolvedTree: Record<string, ResolvedOptionEntry>;
  orderId: string;
  studioRowId: string;
  rowQuantity: number;
  defaultMaterialId: string;
  defaultMaterialType: string;
  defaultThicknessMm: number;
  faceId?: string;
  prefix?: string;
}): CanonicalBomItem[] {
  const items: CanonicalBomItem[] = [];
  const { resolvedTree, orderId, studioRowId, rowQuantity } = opts;
  const keyPrefix = opts.prefix ? `${opts.prefix}-` : '';

  const defs: Array<{
    optionId: string;
    partKey: string;
    labelPrefix: string;
    skuPrefix: string;
    kind: 'CAPITAL' | 'SHELF' | 'STEMWARE_RACK';
  }> = [
    {
      optionId: 'decor.columnFlower',
      partKey: `${keyPrefix}decor-column-flower`,
      labelPrefix: 'گل و سرستون',
      skuPrefix: 'DECOR-FLOWER',
      kind: 'CAPITAL',
    },
    {
      optionId: 'decor.crownPlinth',
      partKey: `${keyPrefix}decor-crown-plinth`,
      labelPrefix: 'تاج و پاخور',
      skuPrefix: 'DECOR-CROWN',
      kind: 'CAPITAL',
    },
    {
      optionId: 'column.capital',
      partKey: `${keyPrefix}column-capital`,
      labelPrefix: 'سرستون سازه‌ای',
      skuPrefix: 'COL-CAPITAL',
      kind: 'CAPITAL',
    },
    {
      optionId: 'packing.level',
      partKey: `${keyPrefix}packing-level`,
      labelPrefix: 'بسته‌بندی',
      skuPrefix: 'PACKING',
      kind: 'SHELF',
    },
  ];

  for (const d of defs) {
    const val = resolveActiveOptionString(resolvedTree, d.optionId);
    if (!val) continue;
    items.push(
      createAccessoryBomItem({
        studioRowId,
        partId: partId(orderId, studioRowId, d.partKey),
        partKey: d.partKey,
        accessory: {
          id: d.partKey,
          bomKind: 'HARDWARE_ACCESSORY',
          kind: d.kind,
          mode: 'HARDWARE_ACCESSORY',
          label: `${d.labelPrefix} (${val})`,
          sku: `${d.skuPrefix}-${val.toUpperCase()}`,
          quantity: 1,
          sheetNestable: false,
          materialCostExempt: true,
        },
        rowQuantity,
        defaultMaterialId: opts.defaultMaterialId,
        defaultMaterialType: opts.defaultMaterialType,
        defaultThicknessMm: opts.defaultThicknessMm,
        faceId: opts.faceId,
      }),
    );
  }
  return items;
}

function resolveFlatPanelEdgeBands(opts: {
  sp: StudioFlatPanelSpec;
  row: StudioRow;
  defaults: StudioProjectDefaults;
  scopedProjOpts: Record<string, OptionValue<unknown>> | undefined;
  faceTree: Record<string, ResolvedOptionEntry>;
  treeInput: OptionTreeInput;
}): EdgeBands {
  const { sp, row, defaults, scopedProjOpts, faceTree, treeInput } = opts;
  const rowBandsOpt = pickNonInheritedOption(
    sp.edgeBandsMm,
    row.options?.['edge.bandsMm'] as OptionValue<EdgeBands> | undefined,
  );
  const projBandsOpt = pickNonInheritedOption(
    scopedProjOpts?.['edge.bandsMm'] as OptionValue<EdgeBands> | undefined,
    defaults.edgeBandsMm,
  );
  const edgeRes = resolveOptionValueChain<EdgeBands>(
    rowBandsOpt,
    projBandsOpt,
    {},
    {},
  );

  if (!edgeRes.enabled) {
    return {};
  }

  const out: EdgeBands = { ...(edgeRes.value ?? {}) };
  const bandsTier = rowBandsOpt ? 2 : projBandsOpt ? 1 : 0;

  const thickEntry = faceTree['edge.thicknessMm'];
  const hasExplicitThick =
    thickEntry &&
    thickEntry.inheritedFrom !== 'WORKSHOP_STANDARD' &&
    thickEntry.inheritedFrom !== 'NONE';
  const thickTier =
    thickEntry?.inheritedFrom === 'FACE'
      ? 3
      : thickEntry?.inheritedFrom === 'ROW'
        ? 2
        : thickEntry?.inheritedFrom === 'PROJECT_DEFAULT'
          ? 1
          : 0;

  if (hasExplicitThick && thickEntry) {
    const thickVal =
      thickEntry.enabled && typeof thickEntry.effectiveValue === 'number'
        ? thickEntry.effectiveValue
        : 0;
    if (bandsTier === 0) {
      if (thickVal > 0) {
        out.L1 = thickVal;
        out.L2 = thickVal;
        out.W1 = thickVal;
        out.W2 = thickVal;
      }
    } else if (thickTier > bandsTier) {
      for (const edgeKey of ['L1', 'L2', 'W1', 'W2'] as const) {
        if ((out[edgeKey] ?? 0) > 0) {
          out[edgeKey] = thickVal;
        }
      }
    }
  }

  // Per-edge EDGE overrides via partEdges / faceEdges
  for (const edgeKey of ['L1', 'L2', 'W1', 'W2'] as const) {
    if (
      row.partEdges?.[edgeKey]?.['edge.bandsMm'] ||
      sp.canvas?.faceEdges?.[edgeKey]?.['edge.bandsMm']
    ) {
      const edgeBandEntry = resolveSingleOptionFromTree('edge.bandsMm', {
        ...treeInput,
        edge: edgeKey,
      });
      if (
        edgeBandEntry.inheritedFrom === 'PART_EDGE' ||
        edgeBandEntry.inheritedFrom === 'FACE_EDGE'
      ) {
        if (!edgeBandEntry.enabled) {
          out[edgeKey] = 0;
        } else if (
          edgeBandEntry.effectiveValue &&
          typeof edgeBandEntry.effectiveValue === 'object'
        ) {
          const valObj = edgeBandEntry.effectiveValue as EdgeBands;
          if (typeof valObj[edgeKey] === 'number') {
            out[edgeKey] = valObj[edgeKey];
          }
        }
      }
    }

    if (
      row.partEdges?.[edgeKey]?.['edge.thicknessMm'] ||
      sp.canvas?.faceEdges?.[edgeKey]?.['edge.thicknessMm']
    ) {
      const edgeThickEntry = resolveSingleOptionFromTree('edge.thicknessMm', {
        ...treeInput,
        edge: edgeKey,
      });
      if (
        edgeThickEntry.inheritedFrom === 'PART_EDGE' ||
        edgeThickEntry.inheritedFrom === 'FACE_EDGE'
      ) {
        out[edgeKey] =
          edgeThickEntry.enabled && typeof edgeThickEntry.effectiveValue === 'number'
            ? edgeThickEntry.effectiveValue
            : 0;
      }
    }
  }

  return out;
}

function canvasHasOptions(canvas: FaceCanvas | undefined): boolean {
  if (!canvas) return false;
  if (canvas.options || canvas.faceEdges) return true;
  const walk = (zones: FaceCanvas['zones'] | undefined): boolean => {
    if (!Array.isArray(zones)) return false;
    for (const z of zones) {
      if (z.options || z.zoneEdges) return true;
      if (z.zones && walk(z.zones)) return true;
    }
    return false;
  };
  return walk(canvas.zones);
}

function resolveRowScopedOptions(
  row: StudioRow,
  defaults: StudioProjectDefaults,
  standards?: WorkshopStandards,
): Record<string, unknown> | undefined {
  const projOpts = filterProjectOptionsForRowKind(row.kind, defaults.options);
  const rowOpts = row.options;
  const partEdges = row.partEdges;
  const sp = row.spec as Record<string, unknown>;
  const curveSpecObj =
    sp.curveArchSpec && typeof sp.curveArchSpec === 'object'
      ? (sp.curveArchSpec as Record<string, unknown>)
      : undefined;
  const canvas = (
    (sp.canvas && typeof sp.canvas === 'object' ? sp.canvas : undefined) ??
    (curveSpecObj?.canvas && typeof curveSpecObj.canvas === 'object' ? curveSpecObj.canvas : undefined)
  ) as FaceCanvas | undefined;
  const hasFaceOrZoneOpts = canvasHasOptions(canvas);
  if (!projOpts && !rowOpts && !partEdges && !hasFaceOrZoneOpts) return undefined;

  const tree = resolveOptionTree({
    rowKind: row.kind,
    workshopStandards: standards,
    projectDefaults: {
      ...defaults,
      options: projOpts,
    },
    rowOptions: rowOpts,
    partEdges,
    faceOptions: canvas?.options,
    faceEdges: canvas?.faceEdges,
  });

  const resolved: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(tree)) {
    if (entry.inheritedFrom === 'WORKSHOP_STANDARD' || entry.inheritedFrom === 'NONE') continue;
    if (entry.enabled) {
      resolved[key] = entry.effectiveValue;
    } else if (entry.state === 'DISABLED') {
      resolved[key] = { disabled: true };
    }
  }
  if (partEdges && Object.keys(partEdges).length > 0) {
    resolved.__partEdges = partEdges;
  }
  if (canvas?.options) resolved.__faceOptions = canvas.options;
  if (canvas?.faceEdges) resolved.__faceEdges = canvas.faceEdges;
  if (canvas?.zones?.length) {
    const zoneOptions: Record<string, unknown> = {};
    const zoneEdges: Record<string, unknown> = {};
    const collectZones = (zones: FaceCanvas['zones']) => {
      for (const z of zones) {
        if (z.options && Object.keys(z.options).length > 0) zoneOptions[z.id] = z.options;
        if (z.zoneEdges && Object.keys(z.zoneEdges).length > 0) zoneEdges[z.id] = z.zoneEdges;
        if (z.zones?.length) collectZones(z.zones);
      }
    };
    collectZones(canvas.zones);
    if (Object.keys(zoneOptions).length > 0) resolved.__zoneOptions = zoneOptions;
    if (Object.keys(zoneEdges).length > 0) resolved.__zoneEdges = zoneEdges;
  }
  return Object.keys(resolved).length > 0 ? resolved : undefined;
}

function extractRowDatumRefs(row: StudioRow): { defined: string[]; referenced: string[] } {
  const defined = new Set<string>();
  const referenced = new Set<string>();
  defined.add(row.studioRowId);

  const inspectCanvas = (canvas: unknown) => {
    if (!canvas || typeof canvas !== 'object') return;
    const c = canvas as Record<string, unknown>;
    if (typeof c.faceId === 'string' && c.faceId.trim()) {
      defined.add(c.faceId.trim());
    }
    if (c.datumAlign && typeof c.datumAlign === 'object') {
      const da = c.datumAlign as Record<string, unknown>;
      if (typeof da.datumId === 'string' && da.datumId.trim()) {
        referenced.add(da.datumId.trim());
      }
    }
  };

  const sp = row.spec as Record<string, unknown>;
  inspectCanvas(sp.canvas);
  if (sp.columnSpec && typeof sp.columnSpec === 'object') {
    const cs = sp.columnSpec as Record<string, unknown>;
    if (Array.isArray(cs.faces)) {
      for (const f of cs.faces) inspectCanvas(f);
    }
    if (Array.isArray(cs.strips)) {
      for (const s of cs.strips) {
        if (s && typeof s === 'object') inspectCanvas((s as Record<string, unknown>).canvas);
      }
    }
  }
  if (sp.faceOverrides && typeof sp.faceOverrides === 'object') {
    for (const ov of Object.values(sp.faceOverrides as Record<string, unknown>)) {
      if (ov && typeof ov === 'object') {
        inspectCanvas((ov as Record<string, unknown>).canvas);
      }
    }
  }
  if (sp.curveArchSpec && typeof sp.curveArchSpec === 'object') {
    inspectCanvas((sp.curveArchSpec as Record<string, unknown>).canvas);
  }
  if (Array.isArray(sp.subItems)) {
    for (const item of sp.subItems) {
      if (item && typeof item === 'object') {
        const subSpec = (item as Record<string, unknown>).spec as Record<string, unknown> | undefined;
        if (subSpec) {
          inspectCanvas(subSpec.canvas);
        }
      }
    }
  }

  return {
    defined: Array.from(defined),
    referenced: Array.from(referenced),
  };
}

interface PreparedColumnPlatesContext {
  platesConfig?: ColumnPlatesConfig;
  childContext: AssemblyChildResolveContext;
  heightPlan: ColumnHeightPlanResult;
  adjustedColSpec: Record<string, unknown>;
  defaultBulkheadThicknessMm: number;
  topCapProps?: ReturnType<typeof resolveAssemblyChildProps>;
  bottomCapProps?: ReturnType<typeof resolveAssemblyChildProps>;
  topCapFitMode: ColumnCapFitMode;
  bottomCapFitMode: ColumnCapFitMode;
}

function prepareColumnHeightAndPlatesContext(opts: {
  rawColSpec: Record<string, unknown>;
  sp: StudioColumnRowSpec;
  subPartId: string;
  materialId: string;
  materialType: string;
  subMaterialId: string;
  subMaterialType: string;
  defaultThicknessMm: number;
  standards: WorkshopStandards;
  resolvedRowOptionTree: Record<string, ResolvedOptionEntry>;
  rowIssues: DfmIssue[];
}): PreparedColumnPlatesContext {
  const {
    rawColSpec,
    sp,
    subPartId,
    materialId,
    materialType,
    subMaterialId,
    subMaterialType,
    defaultThicknessMm,
    standards,
    resolvedRowOptionTree,
    rowIssues,
  } = opts;

  let platesConfig: ColumnPlatesConfig | undefined;
  if (sp.platesConfig !== undefined) {
    const parsed = columnPlatesConfigSchema.safeParse(sp.platesConfig);
    if (!parsed.success) {
      rowIssues.push({
        code: 'COLUMN_INVALID_SPEC',
        severity: 'BLOCKED',
        message: parsed.error.issues[0]?.message ?? 'Invalid platesConfig specification.',
        anchor: { partId: subPartId, field: 'platesConfig' },
      });
    } else {
      platesConfig = parsed.data;
    }
  }

  const stavesArr = Array.isArray(rawColSpec.staves)
    ? (rawColSpec.staves as Array<Record<string, unknown>>)
    : [];
  const stripsArr = Array.isArray(rawColSpec.strips)
    ? (rawColSpec.strips as Array<Record<string, unknown>>)
    : [];

  const nominalHeightMm =
    typeof rawColSpec.heightMm === 'number' && Number.isFinite(rawColSpec.heightMm)
      ? rawColSpec.heightMm
      : stavesArr.length > 0
        ? Math.max(1, ...stavesArr.map(s => (typeof s.heightMm === 'number' ? s.heightMm : 2400)))
        : stripsArr.length > 0
          ? Math.max(1, ...stripsArr.map(s => (typeof s.heightMm === 'number' ? s.heightMm : 2400)))
          : 2400;

  const columnThicknessMm =
    typeof rawColSpec.thicknessMm === 'number' && Number.isFinite(rawColSpec.thicknessMm)
      ? rawColSpec.thicknessMm
      : typeof stavesArr[0]?.thicknessMm === 'number'
        ? (stavesArr[0].thicknessMm as number)
        : typeof stripsArr[0]?.thicknessMm === 'number'
          ? (stripsArr[0].thicknessMm as number)
          : defaultThicknessMm;

  const isRectFilleted = rawColSpec.kind === 'RECT_FILLETED';
  const colMatId =
    isRectFilleted && typeof rawColSpec.materialId === 'string'
      ? rawColSpec.materialId
      : materialId;

  const finishFromOpt =
    resolvedRowOptionTree['finish.coating']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
    resolvedRowOptionTree['finish.coating']?.enabled &&
    typeof resolvedRowOptionTree['finish.coating'].effectiveValue === 'string'
      ? resolvedRowOptionTree['finish.coating'].effectiveValue
      : undefined;
  const grainFromOpt: SkinGrainDirection =
    resolvedRowOptionTree['grain.direction']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
    resolvedRowOptionTree['grain.direction']?.enabled
      ? (resolvedRowOptionTree['grain.direction'].effectiveValue as SkinGrainDirection)
      : 'NONE';

  const childContext: AssemblyChildResolveContext = {
    defaultMode: platesConfig ? 'INHERIT' : 'SUBSTRUCTURE',
    columnMaterialId: colMatId,
    columnMaterialType: materialType,
    columnThicknessMm,
    ...(sp.finish ?? finishFromOpt ? { columnFinish: sp.finish ?? finishFromOpt } : {}),
    columnGrainDirection: grainFromOpt,
    subMaterialId,
    subMaterialType,
    subThicknessMm: defaultThicknessMm,
    defaultClearanceMm:
      typeof rawColSpec.bulkheadClearanceMm === 'number'
        ? rawColSpec.bulkheadClearanceMm
        : standards.bulkheadClearanceMm,
  };

  const defaultsProps = resolveAssemblyChildProps(
    childContext,
    platesConfig?.bulkheadDefaults,
    undefined,
  );

  const topCapRaw = platesConfig?.topCap;
  const topCapFitMode: ColumnCapFitMode = topCapRaw?.fitMode ?? 'OPEN';
  const topCapEnabled = Boolean(topCapRaw && (topCapRaw.enabled ?? (topCapFitMode !== 'OPEN')) && topCapFitMode !== 'OPEN');
  const topCapProps = topCapRaw
    ? resolveAssemblyChildProps(childContext, platesConfig?.bulkheadDefaults, topCapRaw)
    : undefined;

  const bottomCapRaw = platesConfig?.bottomCap;
  const bottomCapFitMode: ColumnCapFitMode = bottomCapRaw?.fitMode ?? 'OPEN';
  const bottomCapEnabled = Boolean(bottomCapRaw && (bottomCapRaw.enabled ?? (bottomCapFitMode !== 'OPEN')) && bottomCapFitMode !== 'OPEN');
  const bottomCapProps = bottomCapRaw
    ? resolveAssemblyChildProps(childContext, platesConfig?.bulkheadDefaults, bottomCapRaw)
    : undefined;

  const heightMode: ColumnHeightMode = platesConfig?.heightMode ?? 'FIXED_TOTAL_HEIGHT';
  const heightPlan = computeColumnHeightPlan(
    nominalHeightMm,
    topCapEnabled && topCapProps
      ? {
          enabled: true,
          fitMode: topCapFitMode,
          thicknessMm: topCapProps.thicknessMm,
          zOffsetMm: topCapRaw?.zOffsetMm ?? 0,
        }
      : null,
    bottomCapEnabled && bottomCapProps
      ? {
          enabled: true,
          fitMode: bottomCapFitMode,
          thicknessMm: bottomCapProps.thicknessMm,
          zOffsetMm: bottomCapRaw?.zOffsetMm ?? 0,
        }
      : null,
    heightMode,
    subPartId,
  );
  rowIssues.push(...heightPlan.issues);

  let adjustedColSpec = rawColSpec;
  const optConstructionMethod = resolveActiveOptionString(resolvedRowOptionTree, 'column.constructionMethod');
  const optDimensionBasis = resolveActiveOptionString(resolvedRowOptionTree, 'column.dimensionBasis');
  const optWidthDistribution = resolveActiveOptionString(resolvedRowOptionTree, 'column.widthDistribution');
  if (optConstructionMethod || optDimensionBasis || optWidthDistribution) {
    adjustedColSpec = {
      ...adjustedColSpec,
      ...(optConstructionMethod ? { constructionMethod: optConstructionMethod } : {}),
      ...(optDimensionBasis ? { dimensionBasis: optDimensionBasis } : {}),
      ...(optWidthDistribution ? { widthDistribution: optWidthDistribution } : {}),
    };
  }
  const overlayDeductMm =
    heightPlan.staveHeightMm > 0 && heightPlan.staveHeightMm < nominalHeightMm - 1e-4
      ? roundToCutPrecisionMm(nominalHeightMm - heightPlan.staveHeightMm)
      : 0;
  if (heightPlan.staveHeightMm > 0 && overlayDeductMm > 0) {
    adjustedColSpec = {
      ...adjustedColSpec,
      ...(adjustedColSpec.heightMm !== undefined || adjustedColSpec.kind === 'COMPOSITE_STRIPS'
        ? { heightMm: heightPlan.staveHeightMm }
        : {}),
      ...(stavesArr.length > 0
        ? {
            staves: stavesArr.map(s => ({
              ...s,
              heightMm: Math.max(
                1,
                roundToCutPrecisionMm(
                  (typeof s.heightMm === 'number' ? s.heightMm : nominalHeightMm) - overlayDeductMm,
                ),
              ),
            })),
          }
        : {}),
      ...(stripsArr.length > 0 && rawColSpec.mode === 'PARAMETRIC_ASSEMBLY'
        ? {
            strips: stripsArr.map(s => ({
              ...s,
              heightMm: Math.max(
                1,
                roundToCutPrecisionMm(
                  (typeof s.heightMm === 'number' ? s.heightMm : nominalHeightMm) - overlayDeductMm,
                ),
              ),
            })),
          }
        : {}),
    };
  }

  return {
    platesConfig,
    childContext,
    heightPlan,
    adjustedColSpec,
    defaultBulkheadThicknessMm: defaultsProps.thicknessMm,
    ...(topCapProps ? { topCapProps } : {}),
    ...(bottomCapProps ? { bottomCapProps } : {}),
    topCapFitMode,
    bottomCapFitMode,
  };
}

function compileColumnPlatesForRow(opts: {
  orderId: string;
  row: StudioRow;
  colCount: number;
  bindingMode: 'STRICT_SLOT_BINDING' | 'DYNAMIC_POOL_BINDING';
  subPartId: string;
  parentPartId: string;
  parentPieceIds: string[];
  sheetId?: string;
  cncBedId?: string;
  prep: PreparedColumnPlatesContext;
  outerVertices: Array<{ xMm: number; yMm: number }>;
  innerVertices?: Array<{ xMm: number; yMm: number }>;
  staveThicknessesPerEdge?: number[];
  solverBulkheads: ColumnBulkheadSpec[];
  rectFilletedSpec?: RectFilletedSpec;
  rowIssues: DfmIssue[];
  rowBom: CanonicalBomItem[];
  rowPieces: CanonicalLogicalPiece[];
  rowBindings: CanonicalAssemblyBinding[];
  dfmParts: DfmPartCheckInput[];
  rowCanvases: ResolvedFaceCanvas[];
  snapshotBulkheadsOut: ColumnGeometrySnapshot['bulkheads'];
}): ResolvedPlatePlacement3DInput[] {
  const {
    orderId,
    row,
    colCount,
    bindingMode,
    parentPartId,
    parentPieceIds,
    sheetId,
    cncBedId,
    prep,
    outerVertices,
    innerVertices,
    staveThicknessesPerEdge,
    solverBulkheads,
    rectFilletedSpec,
    rowIssues,
    rowBom,
    rowPieces,
    rowBindings,
    dfmParts,
    rowCanvases,
    snapshotBulkheadsOut,
  } = opts;

  const { platesConfig, childContext, heightPlan } = prep;
  const resolvedPlacements: ResolvedPlatePlacement3DInput[] = [];
  if (outerVertices.length < 3) {
    return resolvedPlacements;
  }

  const outerBox = computePolygonBoundingBox(outerVertices);
  const outerCx = (outerBox.minX + outerBox.maxX) / 2;
  const outerCy = (outerBox.minY + outerBox.maxY) / 2;
  const ccwOuter = ensureCcwPolygon(outerVertices);
  const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
  const round4 = (v: number): number => Math.round((v + Number.EPSILON) * 10000) / 10000;

  interface CandidatePlate {
    id: string;
    partKey: string;
    partName: string;
    plateKind: 'BULKHEAD' | 'TOP_CAP' | 'BOTTOM_CAP';
    fitMode: 'INSET' | 'OVERLAY';
    zCenterMm: number;
    overhangMm: number;
    props: ReturnType<typeof resolveAssemblyChildProps>;
  }

  const candidates: CandidatePlate[] = [];
  const bottomCapActive = heightPlan.bottomCapZCenterMm !== null && prep.bottomCapProps !== undefined;
  const topCapActive = heightPlan.topCapZCenterMm !== null && prep.topCapProps !== undefined;

  if (bottomCapActive && prep.bottomCapProps && platesConfig?.bottomCap) {
    const cap = platesConfig.bottomCap;
    const rawFit = prep.bottomCapFitMode;
    const geomFit: 'INSET' | 'OVERLAY' = rawFit === 'OVERLAY' ? 'OVERLAY' : 'INSET';
    candidates.push({
      id: 'bottom-cap',
      partKey: 'bottom-cap',
      partName: prep.bottomCapProps.label ?? (rawFit === 'INTERNAL_BULKHEAD' ? 'قید کف ستون' : 'کف / درپوش پایین ستون'),
      plateKind: 'BOTTOM_CAP',
      fitMode: geomFit,
      zCenterMm: heightPlan.bottomCapZCenterMm!,
      overhangMm: geomFit === 'OVERLAY' ? (cap.overhangMm ?? 0) : 0,
      props: prep.bottomCapProps,
    });
  }

  const manualItems =
    platesConfig?.bulkheadLayoutMode === 'MANUAL' && Array.isArray(platesConfig.bulkheadItems)
      ? platesConfig.bulkheadItems
      : null;

  if (manualItems) {
    const enabledItems = manualItems.filter(it => it.enabled !== false);
    const autoCount = enabledItems.filter(it => (it.anchor ?? 'AUTO') === 'AUTO').length;
    let autoIdx = 0;

    for (const item of enabledItems) {
      const ov = platesConfig?.bulkheadOverrides?.[item.id];
      const mergedItem: ColumnBulkheadItemSpec = ov ? { ...item, ...ov, id: item.id } : item;
      if (mergedItem.enabled === false) continue;

      const props = resolveAssemblyChildProps(
        childContext,
        platesConfig?.bulkheadDefaults,
        mergedItem,
      );
      const anchor = mergedItem.anchor ?? 'AUTO';
      const minZ = heightPlan.staveBottomYMm + props.thicknessMm / 2;
      const maxZ = Math.max(minZ, heightPlan.staveBottomYMm + heightPlan.staveHeightMm - props.thicknessMm / 2);

      let zCenterMm: number;
      if (anchor === 'FROM_BOTTOM') {
        zCenterMm = heightPlan.staveBottomYMm + (mergedItem.zMm ?? props.thicknessMm / 2);
      } else if (anchor === 'FROM_TOP') {
        zCenterMm = heightPlan.staveBottomYMm + heightPlan.staveHeightMm - (mergedItem.zMm ?? props.thicknessMm / 2);
      } else if (anchor === 'RATIO') {
        const frac = Math.min(1, Math.max(0, mergedItem.ratio ?? 0.5));
        zCenterMm = minZ + frac * Math.max(0, maxZ - minZ);
      } else {
        const frac = autoCount <= 1 ? 0.5 : autoIdx / (autoCount - 1);
        autoIdx += 1;
        zCenterMm = minZ + frac * Math.max(0, maxZ - minZ);
      }

      candidates.push({
        id: mergedItem.id,
        partKey: mergedItem.id,
        partName: props.label ?? `قید داخلی ستون (${mergedItem.id})`,
        plateKind: 'BULKHEAD',
        fitMode: 'INSET',
        zCenterMm: round2(zCenterMm),
        overhangMm: 0,
        props,
      });
    }
  } else if (solverBulkheads.length > 0) {
    for (let bIdx = 0; bIdx < solverBulkheads.length; bIdx++) {
      const bh = solverBulkheads[bIdx]!;
      const ov = platesConfig?.bulkheadOverrides?.[bh.bulkheadId];
      if (ov?.enabled === false) continue;

      const isBottomEnd = bIdx === 0 && (bh.bulkheadId === 'bulkhead-0' || bh.zMm <= (bh.thicknessMm ?? prep.defaultBulkheadThicknessMm) + 1);
      const isTopEnd =
        bIdx === solverBulkheads.length - 1 &&
        bh.zMm >= heightPlan.staveHeightMm - (bh.thicknessMm ?? prep.defaultBulkheadThicknessMm) - 1;
      if (bottomCapActive && isBottomEnd) continue;
      if (topCapActive && isTopEnd) continue;

      const props = resolveAssemblyChildProps(
        childContext,
        platesConfig?.bulkheadDefaults,
        ov,
      );
      const minZ = heightPlan.staveBottomYMm + props.thicknessMm / 2;
      const maxZ = Math.max(
        minZ,
        heightPlan.staveBottomYMm + heightPlan.staveHeightMm - props.thicknessMm / 2,
      );

      let zCenterMm: number;
      if (ov?.anchor === 'FROM_BOTTOM' && ov.zMm !== undefined) {
        zCenterMm = heightPlan.staveBottomYMm + ov.zMm;
      } else if (ov?.anchor === 'FROM_TOP' && ov.zMm !== undefined) {
        zCenterMm = heightPlan.staveBottomYMm + heightPlan.staveHeightMm - ov.zMm;
      } else if (ov?.anchor === 'RATIO' && ov.ratio !== undefined) {
        zCenterMm = minZ + ov.ratio * Math.max(0, maxZ - minZ);
      } else if (ov?.zMm !== undefined) {
        zCenterMm = heightPlan.staveBottomYMm + ov.zMm;
      } else {
        const rawWorldZ = heightPlan.staveBottomYMm + bh.zMm;
        zCenterMm = Math.min(maxZ, Math.max(minZ, rawWorldZ));
      }

      candidates.push({
        id: bh.bulkheadId,
        partKey: bh.bulkheadId,
        partName: props.label ?? `بک‌هد ستون ${bh.bulkheadId}`,
        plateKind: 'BULKHEAD',
        fitMode: 'INSET',
        zCenterMm: round2(zCenterMm),
        overhangMm: 0,
        props,
      });
    }
  }

  if (topCapActive && prep.topCapProps && platesConfig?.topCap) {
    const cap = platesConfig.topCap;
    const rawFit = prep.topCapFitMode;
    const geomFit: 'INSET' | 'OVERLAY' = rawFit === 'OVERLAY' ? 'OVERLAY' : 'INSET';
    candidates.push({
      id: 'top-cap',
      partKey: 'top-cap',
      partName: prep.topCapProps.label ?? (rawFit === 'INTERNAL_BULKHEAD' ? 'قید سقف ستون' : 'سقف / درپوش بالای ستون'),
      plateKind: 'TOP_CAP',
      fitMode: geomFit,
      zCenterMm: heightPlan.topCapZCenterMm!,
      overhangMm: geomFit === 'OVERLAY' ? (cap.overhangMm ?? 0) : 0,
      props: prep.topCapProps,
    });
  }

  const resolvedPlatesForOverlapCheck: Array<{ id: string; zCenterMm: number; thicknessMm: number; partId: string }> = [];

  for (const cand of candidates) {
    const pId = partId(orderId, row.studioRowId, cand.id);
    let vertices: Array<{ xMm: number; yMm: number }> | null = null;
    let curvedEdgeSet: Set<number> | undefined;

    if (rectFilletedSpec) {
      const insetMm =
        cand.fitMode === 'OVERLAY'
          ? -cand.overhangMm
          : rectFilletedSpec.thicknessMm + cand.props.clearanceMm;
      const contour = buildRectFilletedPlateContour(
        rectFilletedSpec.widthMm,
        rectFilletedSpec.depthMm,
        rectFilletedSpec.openBack,
        rectFilletedSpec.corners,
        insetMm,
      );
      let pts = contour.vertices;
      if (cand.fitMode === 'INSET' && rectFilletedSpec.openBack && pts.length >= 2) {
        pts = pts.map(v =>
          Math.abs(v.yMm - rectFilletedSpec.depthMm) <= 1e-3
            ? { xMm: v.xMm, yMm: round4(rectFilletedSpec.depthMm - cand.props.clearanceMm) }
            : v,
        );
      }
      if (pts.length >= 3) {
        vertices = pts;
        if (contour.curvedEdgeIndices.length > 0) {
          curvedEdgeSet = new Set(contour.curvedEdgeIndices);
        }
      }
    } else if (cand.fitMode === 'OVERLAY') {
      vertices =
        cand.overhangMm > 0
          ? offsetPolygonSigned(ccwOuter, -cand.overhangMm)
          : ccwOuter;
    } else {
      if (
        staveThicknessesPerEdge &&
        staveThicknessesPerEdge.length === ccwOuter.length
      ) {
        vertices = offsetPolygonPerEdge(
          ccwOuter,
          staveThicknessesPerEdge.map(t => t + cand.props.clearanceMm),
        );
      } else if (innerVertices && innerVertices.length >= 3) {
        vertices = offsetPolygonSigned(ensureCcwPolygon(innerVertices), cand.props.clearanceMm);
      } else {
        vertices = offsetPolygonSigned(
          ccwOuter,
          childContext.columnThicknessMm + cand.props.clearanceMm,
        );
      }
    }

    if (!vertices || vertices.length < 3) {
      rowIssues.push({
        code: 'BULKHEAD_COLLAPSE',
        severity: 'BLOCKED',
        message: `Plate "${cand.id}" contour collapsed for current wall thicknesses and clearance.`,
        anchor: { partId: pId, field: 'clearanceMm' },
      });
      continue;
    }

    const plateBox = computePolygonBoundingBox(vertices);
    const wCheck = validatePositiveCutDimensionMm(plateBox.widthMm, 'widthMm', pId);
    const hCheck = validatePositiveCutDimensionMm(plateBox.depthMm, 'heightMm', pId);
    if (!wCheck.ok || !hCheck.ok) {
      if (!wCheck.ok) rowIssues.push(wCheck.issue);
      if (!hCheck.ok) rowIssues.push(hCheck.issue);
      continue;
    }

    const edgeRes = computePolygonEdgeSpecs(
      vertices,
      cand.props.defaultEdgeBandMm,
      cand.props.defaultBevelDeg,
      cand.props.edgeOverrides,
      curvedEdgeSet,
    );

    if (edgeRes.staleEdgeOverrideKeys.length > 0) {
      rowIssues.push({
        code: 'PLATE_EDGE_OVERRIDE_OUT_OF_RANGE',
        severity: 'WARNING',
        message: `Plate "${cand.id}" has edge overrides for edges [${edgeRes.staleEdgeOverrideKeys.join(', ')}] that exceed current polygon side count (${vertices.length}).`,
        anchor: { partId: pId, field: 'edgeOverrides' },
      });
    }
    if (edgeRes.hasCurvedEdgeBandConflict || edgeRes.hasMiteredEdgeBandConflict) {
      rowIssues.push({
        code: 'PLATE_EDGE_BANDING_UNSUPPORTED_EDGE',
        severity: 'WARNING',
        message: `Plate "${cand.id}" applies machine edge banding to a curved or mitered edge.`,
        anchor: { partId: pId, field: 'edgeOverrides' },
      });
    }

    const plateDims: Dimensions = { widthMm: wCheck.valueMm, heightMm: hCheck.valueMm };
    const plateFinish =
      cand.props.finish && cand.props.finish !== 'RAW' ? cand.props.finish : undefined;

    let canvasZonesOps: Record<string, unknown>[] = [];
    if (cand.props.canvas) {
      const solvedCanvas = solveFaceCanvas(cand.props.canvas, plateDims);
      if (solvedCanvas.status === 'BLOCKED') {
        rowIssues.push(
          ...solvedCanvas.issues.map(iss => ({
            ...iss,
            anchor: { ...iss.anchor, partId: pId, faceId: cand.id },
          })),
        );
      } else {
        rowIssues.push(...solvedCanvas.issues);
        const zonesInfo = collectZoneLeavesAndMaxDepth(solvedCanvas.zones);
        canvasZonesOps = zonesInfo.nonFlatZones.map(z => ({
          type: 'FACE_ZONE',
          zoneId: z.id,
          profile: z.profile,
          xMm: z.xMm,
          yMm: z.yMm,
          widthMm: z.widthMm,
          heightMm: z.heightMm,
          ...(z.depthMm !== undefined ? { depthMm: z.depthMm } : {}),
        }));
      }
    }

    const baseStations: Station[] = cand.props.customWorkflowSteps?.length
      ? [...cand.props.customWorkflowSteps]
      : [
          'CNC',
          ...(edgeRes.hasEdgeBanding ? (['EDGE'] as const) : []),
          ...(cand.props.materialRole === 'VISIBLE_FACADE' && plateFinish
            ? (plateFinish.toUpperCase().includes('VENEER')
              ? (['VENEER_PRESS'] as const)
              : (['PAINT'] as const))
            : []),
          'ASSM',
        ];

    const route = buildSequencedRoute(
      {
        stations: baseStations,
        profile: null,
        preserveExplicitOrder: Boolean(cand.props.customWorkflowSteps?.length),
        coating: plateFinish,
        hasEdgeBanding: edgeRes.hasEdgeBanding,
        requiresCnc: true,
        hasMiter: edgeRes.hasMiter45,
        partId: pId,
      },
      rowIssues,
    );

    const cncOps: Record<string, unknown>[] = platesConfig
      ? [
          {
            type: 'POLYGON_BULKHEAD',
            bulkheadId: cand.id,
            plateKind: cand.plateKind,
            fitMode: cand.fitMode,
            vertexCount: vertices.length,
            ...(cand.overhangMm > 0 ? { overhangMm: cand.overhangMm } : {}),
          },
          ...canvasZonesOps,
        ]
      : [{ type: 'POLYGON_BULKHEAD', bulkheadId: cand.id }];

    rowBom.push({
      studioRowId: row.studioRowId,
      partId: pId,
      partKey: cand.partKey,
      partName: cand.partName,
      partKind: 'COMPONENT',
      bomKind: 'SHEET_PART',
      materialRole: cand.props.materialRole,
      sheetNestable: true,
      materialCostExempt: false,
      finishedDims: plateDims,
      cutDims: plateDims,
      rawCutDims: { widthMm: plateBox.widthMm, heightMm: plateBox.depthMm },
      thicknessMm: cand.props.thicknessMm,
      quantity: colCount,
      materialId: cand.props.materialId,
      materialType: cand.props.materialType,
      grainDirection: cand.props.grainDirection,
      edgeBandsMm: edgeRes.edgeBandsMm,
      ...(edgeRes.edgeBevelsDeg ? { edgeBevelsDeg: edgeRes.edgeBevelsDeg } : {}),
      ...(platesConfig ? {
        polygonEdgeSpecs: edgeRes.polygonEdgeSpecs,
        totalEdgeBandLengthMm: edgeRes.totalEdgeBandLengthMm,
        allowOffcut: cand.props.allowOffcut,
        plateKind: cand.plateKind,
      } : {}),
      route,
      requiresCnc: true,
      hasMiter45: edgeRes.hasMiter45,
      cncOps,
      cncOpsCanonicalHash: computeCncOpsCanonicalHash(cncOps),
      ...(plateFinish ? { finish: plateFinish } : {}),
    });

    if (cand.props.canvas) {
      const solvedCanvas = solveFaceCanvas(cand.props.canvas, plateDims);
      if (solvedCanvas.status !== 'BLOCKED') {
        rowCanvases.push({
          faceId: cand.id,
          faceWidthMm: solvedCanvas.faceWidthMm,
          faceHeightMm: solvedCanvas.faceHeightMm,
          innerFrame: solvedCanvas.innerFrame,
          dividers: solvedCanvas.dividers,
          zones: solvedCanvas.zones,
          partId: pId,
          studioRowId: row.studioRowId,
          materialId: cand.props.materialId,
          ...(plateFinish ? { finish: plateFinish } : {}),
          grainDirection: cand.props.grainDirection,
          cncOps,
          route,
        });
      }
    }

    dfmParts.push({
      partId: pId,
      cutDims: plateDims,
      materialId: cand.props.materialId,
      sheetId,
      cncBedId,
      requiresCnc: true,
      ...(cand.props.grainDirection !== 'NONE' ? { grainLocked: true } : {}),
      thicknessMm: cand.props.thicknessMm,
    });

    const pieceIdsForCols: string[] = [];
    for (let colIdx = 0; colIdx < colCount; colIdx++) {
      const parentPieceInst = parentPieceIds[colIdx];
      const childInstId = pieceInstanceId(pId, String(colIdx + 1));
      pieceIdsForCols.push(childInstId);
      if (parentPieceInst) {
        const slotId = `col-${colIdx + 1}-${cand.id}`;
        const binding: AssemblyBinding =
          bindingMode === 'STRICT_SLOT_BINDING'
            ? { mode: 'STRICT_SLOT_BINDING', parentPieceId: parentPieceInst, slotId }
            : {
                mode: 'DYNAMIC_POOL_BINDING',
                poolId: `pool-${orderId}-${row.studioRowId}`,
                parentPieceId: parentPieceInst,
              };
        rowPieces.push({
          pieceInstanceId: childInstId,
          partId: pId,
          studioRowId: row.studioRowId,
          pieceIndex: colIdx + 1,
          binding,
        });
        rowBindings.push({
          parentPartId,
          parentPieceInstanceId: parentPieceInst,
          childPartId: pId,
          childPieceInstanceId: childInstId,
          bindingMode,
          slotId: bindingMode === 'STRICT_SLOT_BINDING' ? slotId : null,
        });
      } else {
        rowPieces.push({
          pieceInstanceId: childInstId,
          partId: pId,
          studioRowId: row.studioRowId,
          pieceIndex: colIdx + 1,
        });
      }
    }

    snapshotBulkheadsOut.push({
      bulkheadId: cand.id,
      ...(platesConfig ? {
        partId: pId,
        plateKind: cand.plateKind,
        fitMode: cand.fitMode,
        thicknessMm: cand.props.thicknessMm,
        ...(cand.overhangMm > 0 ? { overhangMm: cand.overhangMm } : {}),
        materialId: cand.props.materialId,
        materialType: cand.props.materialType,
        ...(plateFinish ? { finish: plateFinish } : {}),
        allowOffcut: cand.props.allowOffcut,
        polygonEdgeSpecs: edgeRes.polygonEdgeSpecs,
        totalEdgeBandLengthMm: edgeRes.totalEdgeBandLengthMm,
      } : {}),
      zMm: cand.zCenterMm,
      role: cand.props.materialRole,
      sheetNestable: true as const,
      materialCostExempt: false as const,
      vertices,
      widthMm: wCheck.valueMm,
      depthMm: hCheck.valueMm,
      clearanceMm: cand.props.clearanceMm,
    });

    const plateCx = (plateBox.minX + plateBox.maxX) / 2;
    const plateCy = (plateBox.minY + plateBox.maxY) / 2;
    resolvedPlatesForOverlapCheck.push({
      id: cand.id,
      partId: pId,
      zCenterMm: cand.zCenterMm,
      thicknessMm: cand.props.thicknessMm,
    });

    resolvedPlacements.push({
      id: cand.id,
      partId: pId,
      partKey: cand.partKey,
      plateKind: cand.plateKind,
      zCenterMm: cand.zCenterMm,
      widthMm: wCheck.valueMm,
      depthMm: hCheck.valueMm,
      thicknessMm: cand.props.thicknessMm,
      materialRole: cand.props.materialRole,
      grainDirection: cand.props.grainDirection,
      pieceInstanceIdsByCol: pieceIdsForCols,
      offsetXMm: round2(plateCx - outerCx),
      offsetZMm: round2(-(plateCy - outerCy)),
    });
  }

  // Detect Z overlaps across enabled plates
  const sortedByZ = [...resolvedPlatesForOverlapCheck].sort((a, b) => a.zCenterMm - b.zCenterMm);
  for (let i = 1; i < sortedByZ.length; i++) {
    const prev = sortedByZ[i - 1]!;
    const curr = sortedByZ[i]!;
    const minSep = (prev.thicknessMm + curr.thicknessMm) / 2;
    if (curr.zCenterMm - prev.zCenterMm < minSep - 0.05) {
      rowIssues.push({
        code: 'COLUMN_PLATE_Z_OVERLAP',
        severity: 'WARNING',
        message: `Column plates "${prev.id}" (z=${prev.zCenterMm}mm) and "${curr.id}" (z=${curr.zCenterMm}mm) overlap vertically.`,
        anchor: { partId: curr.partId, field: 'zMm' },
      });
    }
  }

  return resolvedPlacements;
}

interface CompiledSingleRowOutput {
  compiledRow: CompiledStudioRow;
  dfmParts: DfmPartCheckInput[];
  slotCouplings: SlotCouplingRecord[];
  rowIssues: DfmIssue[];
}

function cupAnchors(ops: Record<string, unknown>[], dims: Dimensions, thickness: number): AssemblyPlacement3D['jointAnchors'] {
  return ops.filter(op => op.type === 'CIRCULAR_HOLE' && op.hardware === 'hinge').map((op, index) => ({
    anchorId: 'hinge-cup-' + (index+1), jointKind: 'HINGE_CUP',
    localPosMm: { x: Number(op.centerXMm) - dims.widthMm / 2,
      y: Number(op.centerYMm) - dims.heightMm / 2, z: -thickness / 2 },
    normal: { x: 0, y: 0, z: -1 },
  }));
}

function resolveCncToolDiameterMm(toolId?: string): number | undefined {
  if (!toolId) return undefined;
  const match = /(\d+(?:\.\d+)?)\s*MM/i.exec(toolId.trim());
  if (match) {
    const val = Number(match[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  return undefined;
}

function compileSingleStudioRow(
  row: StudioRow,
  ctx: {
    roomPlan?:StudioRoomPlan;
    production?:StudioDraft['production'];
    orderId: string;
    standards: WorkshopStandards;
    defaults: StudioProjectDefaults;
    projectSettings?: ProjectSettingsV2;
  },
): CompiledSingleRowOutput {
  const { orderId, standards, defaults, projectSettings } = ctx;
  const activeCalc: CabinetCalcSettings | null =
    standards.cabinetCalc || projectSettings?.cabinetCalc
      ? resolveCabinetCalcSettings(standards, projectSettings)
      : null;
  const projectSheetId = projectSettings?.selectedSheetId ?? defaults.sheetId;
  const projectToolDiameterMm = resolveCncToolDiameterMm(projectSettings?.selectedCncToolId);
  const defaultMaterialId = defaults.materialId ?? 'raw_mdf_16';
  const defaultMaterialType = defaults.materialType ?? 'ام‌دی‌اف خام ۱۶ میل';
  const defaultSubMaterialId = defaults.substructureMaterialId ?? 'sub_mdf_16';
  const defaultSubMaterialType = defaults.substructureMaterialType ?? 'زیرساخت ام‌دی‌اف ۱۶ میل';
  const defaultThicknessMm = defaults.thicknessMm ?? 16;
  const defaultBindingMode: 'STRICT_SLOT_BINDING' | 'DYNAMIC_POOL_BINDING' =
    defaults.bindingMode ?? 'STRICT_SLOT_BINDING';

  const rowIssues: DfmIssue[] = [];
  const dfmParts: DfmPartCheckInput[] = [];
  const rowSlotCouplingRecords: SlotCouplingRecord[] = [];
  const rowBom: CanonicalBomItem[] = [];
  const rowPieces: CanonicalLogicalPiece[] = [];
  const rowBindings: CanonicalAssemblyBinding[] = [];
  const rowCanvases: ResolvedFaceCanvas[] = [];
  const rowCols: ColumnGeometrySnapshot[] = [];
  const rowCurves: CurveDevelopmentSnapshot[] = [];
  const rowSeams: SeamPlacementSnapshot[] = [];
  const rowSlotCouplings: SlotCouplingSnapshot[] = [];
  const rowMetrics: CncCrossSectionMetrics[] = [];
  const rowAssemblyGroups: AssemblyGroupSnapshot[] = [];
  const rowManufacturingBlanks: ManufacturingBlankSnapshot[] = [];
  const rowFinishedPieces: FinishedPieceSnapshot[] = [];
  const rowSurfaceSummaries: SurfaceSummarySnapshotRecord[] = [];
  let rowPlacements3D: AssemblyPlacement3D[] = [];
  let rowParametricAssembly: ParametricAssemblySolveResult | undefined;
  let rowLinearTrim: SolvedLinearTrimResult | undefined;

  const scopedProjOpts = filterProjectOptionsForRowKind(row.kind, defaults.options);
  const rowAnchorPartId = partId(
    orderId,
    row.studioRowId,
    row.kind === 'FLAT_PANEL' ? 'panel' : 'subassembly',
  );
  const resolvedRowOptionTree = row.kind === 'COMPOSITE_PROJECT'
    ? {}
    : resolveOptionTree({
        rowKind: row.kind,
        workshopStandards: standards,
        projectDefaults: {
          ...defaults,
          options: scopedProjOpts,
        },
        rowOptions: row.options,
        partEdges: row.partEdges,
      });
  if (row.kind !== 'COMPOSITE_PROJECT' && scopedProjOpts) {
    rowIssues.push(
      ...validateOptionsAgainstRegistry(scopedProjOpts, 'PROJECT', row.kind, {
        partId: rowAnchorPartId,
        resolvedContextValues: resolvedRowOptionTree,
      }),
    );
  }
  if (row.kind !== 'COMPOSITE_PROJECT' && row.options) {
    rowIssues.push(
      ...validateOptionsAgainstRegistry(row.options, 'ROW', row.kind, {
        partId: rowAnchorPartId,
        resolvedContextValues: resolvedRowOptionTree,
      }),
    );
  }
  if (row.kind !== 'COMPOSITE_PROJECT' && row.partEdges) {
    for (const edgeKey of ['L1', 'L2', 'W1', 'W2'] as const) {
      const edgeMap = row.partEdges[edgeKey];
      if (edgeMap) {
        rowIssues.push(
          ...validateOptionsAgainstRegistry(edgeMap, 'EDGE', row.kind, {
            partId: rowAnchorPartId,
            resolvedContextValues: resolvedRowOptionTree,
          }),
        );
      }
    }
  }

  if (row.kind === 'FLAT_PANEL') {
    const sp = row.spec as StudioFlatPanelSpec;
    const pId = partId(orderId, row.studioRowId, 'panel');
    const materialId = sp.materialId ?? defaultMaterialId;
    const materialType = sp.materialType ?? defaultMaterialType;
    const role: MaterialRole = sp.role ?? 'VISIBLE_FACADE';
    const grainFromOption =
      resolvedRowOptionTree['grain.direction']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
      resolvedRowOptionTree['grain.direction']?.enabled
        ? (resolvedRowOptionTree['grain.direction'].effectiveValue as SkinGrainDirection)
        : undefined;
    const baseGrain: SkinGrainDirection = sp.grainDirection ?? grainFromOption ?? 'NONE';
    const panelRole = boardPanelRole(sp);
    const isFacadeFlat = sp.productCategory === 'DOOR' || sp.productCategory === 'DRAWER' || (sp.productCategory === 'PANEL' && !panelRole);
    const roleName = panelRole ? boardPanelRoles[panelRole].labelFa : row.spec.boardOriginMm
      ? sp.productCategory === 'DOOR' ? 'درب' : sp.productCategory === 'DRAWER' ? 'جلوکشو' : undefined
      : undefined;
    const name = sp.partName || row.label;
    const panelName = roleName ? (name && name !== roleName ? `${name} · ${roleName}` : roleName)
      : name ?? `${sp.productCategory ?? 'PANEL'} (${row.studioRowId})`;
    const grainDirection: SkinGrainDirection =
      activeCalc?.edgeAndCutting.grainPolicy === 'FREE_ALL'
        ? 'NONE'
        : activeCalc?.edgeAndCutting.grainPolicy === 'LOCK_VERTICAL_FACADES' && isFacadeFlat && baseGrain === 'NONE'
          ? 'LENGTHWISE'
          : baseGrain;
    const thicknessMm = sp.thicknessMm ?? defaultThicknessMm;

    const flatTreeInput: OptionTreeInput = {
      rowKind: row.kind,
      workshopStandards: standards,
      projectDefaults: { ...defaults, options: scopedProjOpts },
      rowOptions: row.options,
      partEdges: row.partEdges,
      faceOptions: sp.canvas?.options,
      faceEdges: sp.canvas?.faceEdges,
    };
    const faceTree = sp.canvas
      ? resolveOptionTree(flatTreeInput)
      : resolvedRowOptionTree;
    rowIssues.push(...collectCanvasTreeOptionsIssues(sp.canvas, row.kind, pId, faceTree, flatTreeInput));

    if (!isPositiveFiniteNumber(sp.widthMm) || !isPositiveFiniteNumber(sp.heightMm)) {
      rowIssues.push({
        code: 'INVALID_DIMENSIONS',
        severity: 'BLOCKED',
        message: `Row ${row.studioRowId} FLAT_PANEL requires positive finite widthMm and heightMm.`,
        anchor: { partId: pId, field: 'widthMm' },
      });
    } else if (!isPositiveFiniteNumber(thicknessMm)) {
      rowIssues.push({
        code: 'INVALID_DIMENSIONS',
        severity: 'BLOCKED',
        message: `Row ${row.studioRowId} FLAT_PANEL requires positive thicknessMm.`,
        anchor: { partId: pId, field: 'thicknessMm' },
      });
    } else {
      const effectiveInputEdgeBands = resolveFlatPanelEdgeBands({
        sp,
        row,
        defaults,
        scopedProjOpts,
        faceTree,
        treeInput: flatTreeInput,
      });
      const pressRes = resolveOptionValueChain<number>(
        pickNonInheritedOption(
          sp.pressOversizePerSideMm,
          row.options?.['allowance.pressOversizePerSideMm'] as OptionValue<number> | undefined,
        ),
        pickNonInheritedOption(
          scopedProjOpts?.['allowance.pressOversizePerSideMm'] as OptionValue<number> | undefined,
          defaults.pressOversizePerSideMm,
        ),
        standards.pressOversizePerSideMm,
        0,
      );
      const cncTrimRes = resolveOptionValueChain<number>(
        pickNonInheritedOption(
          sp.cncTrimOversizePerSideMm,
          row.options?.['allowance.cncTrimOversizePerSideMm'] as OptionValue<number> | undefined,
        ),
        pickNonInheritedOption(
          scopedProjOpts?.['allowance.cncTrimOversizePerSideMm'] as OptionValue<number> | undefined,
          defaults.cncTrimOversizePerSideMm,
        ),
        standards.cncTrimOversizePerSideMm,
        0,
      );
      const ignoreMinDefault = activeCalc ? activeCalc.edgeAndCutting.deductEdgeBandMinMm : 0.5;
      const ignoreRes = resolveOptionValueChain<number>(
        pickNonInheritedOption(
          sp.ignoreUnderMm,
          row.options?.['allowance.ignoreUnderMm'] as OptionValue<number> | undefined,
        ),
        pickNonInheritedOption(
          scopedProjOpts?.['allowance.ignoreUnderMm'] as OptionValue<number> | undefined,
          defaults.ignoreUnderMm,
        ),
        ignoreMinDefault,
        0,
      );

      const finishedDims: Dimensions = { widthMm: sp.widthMm, heightMm: sp.heightMm };
      const effectiveIgnoreUnderMm =
        activeCalc && !activeCalc.edgeAndCutting.deductEdgeBandFromCut
          ? 999
          : (ignoreRes.enabled ? (ignoreRes.value ?? ignoreMinDefault) : 0);
      const cutRes = calculateCutDimensions({
        finishedDims,
        edgeBandsMm: effectiveInputEdgeBands,
        pressOversizePerSideMm: pressRes.enabled ? (pressRes.value ?? 0) : 0,
        cncTrimOversizePerSideMm: cncTrimRes.enabled ? (cncTrimRes.value ?? 0) : 0,
        ignoreUnderMm: effectiveIgnoreUnderMm,
      });

      if (cutRes.status === 'BLOCKED') {
        rowIssues.push(
          ...cutRes.issues.map(iss => ({ ...iss, anchor: { ...iss.anchor, partId: pId } })),
        );
      } else {
        const optionOutputs = collectOptionOutputs(faceTree, row.partEdges, {
          rowKind: row.kind,
          partId: pId,
          faceId: sp.canvas?.faceId ?? sp.surface?.faceCanvas?.faceId,
          widthMm: sp.widthMm,
          heightMm: sp.heightMm,
          thicknessMm,
          materialId,
        }, { canvas: sp.canvas, treeInput: flatTreeInput });
        rowIssues.push(...optionOutputs.dfmIssues);

        const hingeSideFromOpt =
          faceTree['hardware.hingeSide']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
          faceTree['hardware.hingeSide']?.enabled
            ? String(faceTree['hardware.hingeSide'].effectiveValue ?? 'none')
            : undefined;
        const hingeCountFromOpt =
          faceTree['hardware.hingeCount']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
          faceTree['hardware.hingeCount']?.enabled &&
          typeof faceTree['hardware.hingeCount'].effectiveValue === 'number'
            ? faceTree['hardware.hingeCount'].effectiveValue
            : undefined;
        const effectiveHasHingeCup =
          sp.hasHingeCup === true ||
          (hingeSideFromOpt !== undefined && hingeSideFromOpt !== 'none');
        const effectiveHingeSide = sp.hingeSide ?? hingeSideFromOpt;
        const effectiveHingeCount = sp.hingeCount ?? hingeCountFromOpt;
        const hingeCupDepthMm =
          effectiveHasHingeCup || sp.hingeCupDepthMm !== undefined
            ? (sp.hingeCupDepthMm ?? activeCalc?.drawersAndHardware.hingeCupDepthMm ?? 12.5)
            : 0;

        const hasExplicitCncOps = Array.isArray(sp.cncOps) && sp.cncOps.length > 0;
        const surfacePlan = solveSurfaceSpec({
          faceId: sp.canvas?.faceId ?? sp.surface?.faceCanvas?.faceId ?? 'front',
          partId: pId,
          panelWidthMm: finishedDims.widthMm,
          panelHeightMm: finishedDims.heightMm,
          panelThicknessMm: thicknessMm,
          minRemainingWebMm: sp.minRemainingWebMm ?? standards.minRemainingWebMm,
          ...(projectToolDiameterMm !== undefined ? { toolDiameterMm: projectToolDiameterMm } : {}),
          hingeCupDepthMm,
          canvas: sp.canvas,
          surface: sp.surface,
          optionCncOps: hasExplicitCncOps ? undefined : optionOutputs.cncOps,
          overrideCncOps: hasExplicitCncOps ? sp.cncOps : undefined,
          explicitBevelInterference: sp.bevelEdgeInterference,
        });
        rowIssues.push(...surfacePlan.issues);
        if (sp.surface || sp.canvas) {
          rowSurfaceSummaries.push({
            studioRowId: row.studioRowId,
            ...surfacePlan.summary,
          });
        }

        const cncOps = [...(hasExplicitCncOps ? sp.cncOps! : surfacePlan.cncOps)];
        if (sp.panelOutlineMm !== undefined) {
          if (!validPanelOutline(sp.panelOutlineMm, finishedDims.widthMm, finishedDims.heightMm)) {
            rowIssues.push({ code: 'INVALID_DIMENSIONS', severity: 'BLOCKED',
              message: 'مرز بیرونی با ابعاد قطعه سازگار نیست.', anchor: { partId: pId, field: 'panelOutlineMm' } });
          } else {
            cncOps.push({ type: 'PANEL_OUTLINE', opId: 'outer', face: 'FRONT', through: true,
              depthMm: thicknessMm, vertices: sp.panelOutlineMm });
          }
        }
        if (sp.boardDrilling !== undefined) {
          // The advanced inspector owns the side and count. Replace generic
          // option markers with the actual bores, never emit both.
          const pattern = { ...sp.boardDrilling, side: effectiveHingeSide, count: effectiveHingeCount, depthMm: hingeCupDepthMm };
          for (let i = cncOps.length - 1; i >= 0; i--) {
            if (cncOps[i]!.type === 'HINGE_CUP_DRILL' || cncOps[i]!.type === 'HINGE_CUP_COUNT') cncOps.splice(i, 1);
          }
          if (effectiveHingeSide !== 'none') {
            const drilling = compileHardwareDrilling(pattern, {
              partId: pId, ...finishedDims, thicknessMm, role: 'DOOR', otherOps: cncOps,
              frontDepthMm: sp.frontGrooveDepthMm ?? surfacePlan.maxFrontDepthMm,
              minRemainingWebMm: sp.minRemainingWebMm ?? standards.minRemainingWebMm, toolDiameterMm: projectToolDiameterMm,
            });
            rowIssues.push(...drilling.issues);
            cncOps.push(...drilling.cncOps);
          }
        }
        const effectiveHasMiter45 = Boolean(sp.hasMiter45) || optionOutputs.hasMiter;
        const frontGrooveDepthMm = sp.frontGrooveDepthMm ?? surfacePlan.maxFrontDepthMm;
        const requiresCnc =
          sp.requiresCnc === true ||
          cncOps.length > 0 ||
          frontGrooveDepthMm > 0 ||
          effectiveHasHingeCup ||
          sp.hasPrecisionCncSlot === true ||
          effectiveHasMiter45;

        const finishFromOpt =
          faceTree['finish.coating']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
          faceTree['finish.coating']?.enabled &&
          typeof faceTree['finish.coating'].effectiveValue === 'string'
            ? faceTree['finish.coating'].effectiveValue
            : undefined;
        const effectiveFinish = sp.finish ?? finishFromOpt;
        const miterTimingFromOpt = resolveActiveOptionString(faceTree, 'surface.miterTiming') as MiterTiming | undefined;
        const effectiveMiterTiming = sp.miterTiming ?? miterTimingFromOpt;
        const bomFinishMeta = extractBomFinishMetadata(faceTree);

        const appliedFlatEdgeBands: EdgeBands =
          activeCalc && !activeCalc.edgeAndCutting.deductEdgeBandFromCut
            ? effectiveInputEdgeBands
            : cutRes.edgeBandsMm;
        const hasEdgeBanding = hasActiveEdgeBand(appliedFlatEdgeBands);
        const profile = sp.route?.profile ?? sp.routeProfile ?? defaults.routeProfile ?? null;
        const profilePreset = profile ? ROUTE_PROFILES[profile] : null;
        const hasExplicitFlatStations = Boolean(sp.customWorkflowSteps?.length || sp.route?.stations?.length);
        const preserveExplicitOrder =
          sp.preserveExplicitOrder ??
          sp.route?.preserveExplicitOrder ??
          (sp.customWorkflowSteps?.length ? true : profilePreset?.preserveExplicitOrder ?? false);

        let route: Route;
        if (sp.customWorkflowSteps?.length) {
          const customRes = validateAndNormalizeCustomWorkflowSteps({
            customWorkflowSteps: sp.customWorkflowSteps,
            preserveExplicitOrder,
            coating: effectiveFinish,
            miterTiming: effectiveMiterTiming,
            profile,
            hasEdgeBanding,
            requiresCnc,
            hasMiter: false,
            partId: pId,
          });
          rowIssues.push(...customRes.issues);
          route = customRes.route;
        } else {
          const defaultBaseStations: Station[] = sp.route?.stations?.length
            ? sp.route.stations
            : profilePreset
              ? [...profilePreset.stations]
              : ['SAW', 'EDGE', 'CNC', 'QC_PACK'];
          const baseStations: Station[] = hasExplicitFlatStations
            ? defaultBaseStations
            : Array.from(new Set([...defaultBaseStations, ...optionOutputs.routeStations]));

          route = buildSequencedRoute(
            {
              stations: baseStations,
              profile,
              preserveExplicitOrder,
              coating: effectiveFinish,
              miterTiming: effectiveMiterTiming,
              hasEdgeBanding,
              requiresCnc,
              hasMiter: hasExplicitFlatStations ? false : effectiveHasMiter45,
              partId: pId,
            },
            rowIssues,
          );
        }

        if (surfacePlan.innerFrame && surfacePlan.status !== 'BLOCKED') {
          rowCanvases.push({
            faceId: surfacePlan.faceId,
            faceWidthMm: surfacePlan.panelWidthMm,
            faceHeightMm: surfacePlan.panelHeightMm,
            innerFrame: surfacePlan.innerFrame,
            dividers: surfacePlan.dividers,
            zones: surfacePlan.zones,
            ...(surfacePlan.datumAlign ? { datumAlign: surfacePlan.datumAlign } : {}),
            partId: pId,
            studioRowId: row.studioRowId,
            materialId,
            ...(effectiveFinish ? { finish: effectiveFinish } : {}),
            grainDirection,
            cncOps,
            route,
          });
        }

        const doublingEntry = faceTree['edge.doubling'];
        const doublingPlan =
          doublingEntry?.enabled
            ? solvePanelDoublingParts({
                partId: pId,
                baseLabel: panelName,
                panelWidthMm: finishedDims.widthMm,
                panelHeightMm: finishedDims.heightMm,
                baseThicknessMm: thicknessMm,
                faceMaterialId: materialId,
                faceMaterialType: materialType,
                concealedMaterialId: defaults.substructureMaterialId,
                concealedMaterialType: defaults.substructureMaterialType,
                doubling: doublingEntry.effectiveValue,
              })
            : null;
        if (doublingPlan?.active) {
          rowIssues.push(...doublingPlan.issues);
        }
        const doublingTrimAdd =
          doublingPlan?.active && doublingPlan.normalized.mode === 'FULL_LAMINATION'
            ? doublingPlan.laminationTrimPerSideMm
            : 0;
        const rawCutW = Math.max(
          sp.widthMm -
            (cutRes.edgeBandsMm.L1 ?? 0) -
            (cutRes.edgeBandsMm.L2 ?? 0) +
            2 * (cutRes.pressOversizePerSideMm + cutRes.cncTrimOversizePerSideMm),
          doublingTrimAdd > 0 ? finishedDims.widthMm + 2 * doublingTrimAdd : 0,
        );
        const rawCutH = Math.max(
          sp.heightMm -
            (cutRes.edgeBandsMm.W1 ?? 0) -
            (cutRes.edgeBandsMm.W2 ?? 0) +
            2 * (cutRes.pressOversizePerSideMm + cutRes.cncTrimOversizePerSideMm),
          doublingTrimAdd > 0 ? finishedDims.heightMm + 2 * doublingTrimAdd : 0,
        );

        const flatEdgeConsum = computeEdgeBandConsumptionMm(appliedFlatEdgeBands, finishedDims, activeCalc);
        if (flatEdgeConsum.belowMinPartSize) {
          rowIssues.push({
            code: 'EDGE_BAND_MIN_PART_SIZE',
            severity: 'WARNING',
            message: `Part "${sp.partName ?? row.studioRowId}" min dimension (${Math.min(finishedDims.widthMm, finishedDims.heightMm)}mm) is below edgebander minimum (${activeCalc!.edgeAndCutting.minEdgeBandableDimMm}mm).`,
            anchor: { partId: pId, field: 'widthMm' },
          });
        }

        rowBom.push({
          studioRowId: row.studioRowId,
          partId: pId,
          partKey: 'panel',
          partName: panelName,
          partKind: 'COMPONENT',
          bomKind: 'SHEET_PART',
          materialRole: role,
          sheetNestable: true,
          materialCostExempt: false,
          finishedDims,
          cutDims: cutRes.cutDims,
          rawCutDims: { widthMm: rawCutW, heightMm: rawCutH },
          thicknessMm,
          quantity: row.quantity,
          materialId,
          materialType,
          grainDirection,
          edgeBandsMm: appliedFlatEdgeBands,
          ...(flatEdgeConsum.withWasteMm > 0
            ? { totalEdgeBandLengthMm: roundToCutPrecisionMm(flatEdgeConsum.withWasteMm) }
            : {}),
          route,
          requiresCnc,
          hasMiter45: effectiveHasMiter45,
          cncOps,
          cncOpsCanonicalHash: computeCncOpsCanonicalHash(cncOps),
          ...(surfacePlan.innerFrame && surfacePlan.status !== 'BLOCKED' ? { faceId: surfacePlan.faceId } : {}),
          ...(effectiveFinish ? { finish: effectiveFinish } : {}),
          ...(effectiveMiterTiming ? { miterTiming: effectiveMiterTiming } : {}),
          ...bomFinishMeta,
        });

        if (doublingPlan?.active) {
          for (const sub of doublingPlan.subParts) {
            const subKey = `doubling-${sub.layerKey}`;
            const subPartId = partId(orderId, row.studioRowId, subKey);
            const subRoute = buildSequencedRoute(
              {
                stations: ['SAW', ...(sub.hasMiter45 ? (['MITER'] as const) : []), 'GLUE', 'TRIM', 'QC_PACK'],
                profile: null,
                preserveExplicitOrder: false,
                hasEdgeBanding: false,
                requiresCnc: false,
                hasMiter: sub.hasMiter45,
                partId: subPartId,
              },
              rowIssues,
            );
            rowBom.push({
              studioRowId: row.studioRowId,
              partId: subPartId,
              partKey: subKey,
              partName: sub.label,
              partKind: 'COMPONENT',
              bomKind: 'SHEET_PART',
              materialRole: sub.layerRole,
              sheetNestable: true,
              materialCostExempt: false,
              finishedDims: { widthMm: sub.finishedWidthMm, heightMm: sub.finishedHeightMm },
              cutDims: { widthMm: sub.finishedWidthMm, heightMm: sub.finishedHeightMm },
              rawCutDims: { widthMm: sub.rawCutWidthMm, heightMm: sub.rawCutHeightMm },
              thicknessMm: sub.thicknessMm,
              quantity: row.quantity * sub.quantity,
              materialId: sub.materialId,
              materialType: sub.materialType,
              grainDirection: 'NONE',
              edgeBandsMm: {},
              route: subRoute,
              requiresCnc: false,
              hasMiter45: sub.hasMiter45,
              cncOps: [],
            });
          }
        }

        rowBom.push(
          ...collectOptionBomAccessories({
            resolvedTree: faceTree,
            orderId,
            studioRowId: row.studioRowId,
            rowQuantity: row.quantity,
            defaultMaterialId: materialId,
            defaultMaterialType: materialType,
            defaultThicknessMm: thicknessMm,
            faceId: surfacePlan.innerFrame && surfacePlan.status !== 'BLOCKED' ? surfacePlan.faceId : undefined,
          }),
        );

        for (const cons of surfacePlan.consumables) {
          const consKey = `consumable-${cons.id}`;
          rowBom.push(
            createConsumableBomItem({
              studioRowId: row.studioRowId,
              partId: partId(orderId, row.studioRowId, consKey),
              partKey: consKey,
              consumable: cons,
              quantity: row.quantity,
              faceId: surfacePlan.faceId,
            }),
          );
        }

        for (const acc of surfacePlan.accessories) {
          const accKey = `accessory-${acc.id}`;
          rowBom.push(
            createAccessoryBomItem({
              studioRowId: row.studioRowId,
              partId: partId(orderId, row.studioRowId, accKey),
              partKey: accKey,
              accessory: acc,
              rowQuantity: row.quantity,
              defaultMaterialId: materialId,
              defaultMaterialType: materialType,
              defaultThicknessMm: thicknessMm,
              faceId: surfacePlan.faceId,
            }),
          );
        }

        for (const glass of surfacePlan.glassInfills) {
          const glassKey = `glass-${glass.id}`;
          const glassRoute = buildSequencedRoute(
            {
              stations: ['GLASS', 'QC_PACK'],
              profile: null,
              preserveExplicitOrder: false,
              hasEdgeBanding: false,
              requiresCnc: false,
              partId: partId(orderId, row.studioRowId, glassKey),
            },
            rowIssues,
          );
          rowBom.push({
            studioRowId: row.studioRowId,
            partId: partId(orderId, row.studioRowId, glassKey),
            partKey: glassKey,
            partName: glass.label,
            partKind: 'COMPONENT',
            bomKind: 'INDEPENDENT_PART',
            materialRole: 'VISIBLE_FACADE',
            sheetNestable: false,
            materialCostExempt: false,
            finishedDims: { widthMm: glass.widthMm, heightMm: glass.heightMm },
            cutDims: { widthMm: glass.widthMm, heightMm: glass.heightMm },
            rawCutDims: { widthMm: glass.widthMm, heightMm: glass.heightMm },
            thicknessMm: glass.thicknessMm,
            quantity: row.quantity,
            materialId: glass.materialId,
            materialType: glass.materialType,
            grainDirection: 'NONE',
            edgeBandsMm: {},
            route: glassRoute,
            requiresCnc: false,
            hasMiter45: false,
            cncOps: [],
          });
        }

        for (const pvPart of surfacePlan.positiveVolumeBomParts) {
          rowBom.push(
            createPositiveVolumeBomItem({
              studioRowId: row.studioRowId,
              partId: partId(orderId, row.studioRowId, pvPart.partKey),
              partKey: pvPart.partKey,
              partSpec: pvPart,
              rowQuantity: row.quantity,
              defaultMaterialId: materialId,
              defaultMaterialType: materialType,
              defaultGrainDirection: grainDirection,
              faceId: surfacePlan.faceId,
              coating: effectiveFinish,
              issues: rowIssues,
            }),
          );
        }

        const pieceIds: string[] = [];
        for (let q = 1; q <= row.quantity; q++) {
          const instId = pieceInstanceId(pId, String(q));
          pieceIds.push(instId);
          rowPieces.push({
            pieceInstanceId: instId,
            partId: pId,
            studioRowId: row.studioRowId,
            pieceIndex: q,
          });
        }

        const effectiveThicknessObj: Thickness = sp.thickness ?? {
          measurementStatus: 'NOMINAL_ONLY',
          nominalThicknessMm: thicknessMm,
          measuredThicknessMm: null,
        };

        rowMetrics.push(
          buildCrossSectionMetrics({
            partId: pId,
            faceId: surfacePlan.innerFrame && surfacePlan.status !== 'BLOCKED' ? surfacePlan.faceId : 'front',
            nominalThicknessMm: effectiveThicknessObj.nominalThicknessMm ?? thicknessMm,
            measuredThicknessMm: effectiveThicknessObj.measuredThicknessMm,
            frontGrooveDepthMm,
            hingeCupDepthMm,
            slotClearanceMm: standards.slotClearanceMm,
            maxPositiveHeightMm: surfacePlan.maxFrontProtrusionMm,
            maxBackPositiveHeightMm: surfacePlan.maxBackProtrusionMm,
            maxBackDepthMm: surfacePlan.maxBackDepthMm,
          }),
        );

        rowPlacements3D = buildFlatPanelPlacements3D({
          panelRole,
          studioRowId: row.studioRowId,
          partId: pId,
          pieceInstanceIds: pieceIds,
          materialRole: role,
          finishedDims,
          thicknessMm,
          grainDirection,
          hasHingeCup: effectiveHasHingeCup,
          hingeCount: effectiveHingeCount,
          hingeSide: effectiveHingeSide,
        });
        if (sp.boardDrilling) {
          for (const placement of rowPlacements3D) placement.jointAnchors = cupAnchors(cncOps, finishedDims, thicknessMm);
        }

        dfmParts.push({
          partId: pId,
          cutDims: cutRes.cutDims,
          materialId,
          sheetId: sp.sheetId ?? projectSheetId,
          cncBedId: sp.cncBedId ?? defaults.cncBedId,
          requiresCnc,
          grainLocked: grainDirection !== 'NONE',
          thicknessMm,
          frontGrooveDepthMm: frontGrooveDepthMm > 0 ? frontGrooveDepthMm : sp.frontGrooveDepthMm,
          hingeCupDepthMm: sp.hingeCupDepthMm,
          hasHingeCup: effectiveHasHingeCup,
          minRemainingWebMm: sp.minRemainingWebMm,
          bevelEdgeInterference: sp.bevelEdgeInterference,
          hasPrecisionCncSlot: sp.hasPrecisionCncSlot,
          requireCaliperVerified: sp.requireCaliperVerified,
          thickness: effectiveThicknessObj,
        });

        const requiresVacuum =
          Boolean((sp as Record<string, unknown>).requiresVacuum) ||
          profile === 'PVC_MEMBRANE' ||
          route.stations.includes('VACUUM');
        if (requiresVacuum) {
          rowIssues.push(
            ...checkVacuumAndCncBeds({
              partId: pId,
              cutDims: cutRes.cutDims,
              thicknessMm,
              requiresVacuum: true,
              requiresCnc: false,
              grainLocked: grainDirection !== 'NONE',
              workshopStandards: standards,
            }),
          );
        }
        const finishStrFlat = String(effectiveFinish ?? sp.finish ?? materialType ?? '');
        const requiresVeneerFlat =
          route.stations.includes('VENEER_PRESS') ||
          /VENEER|NATURAL_VENEER|روکش/i.test(finishStrFlat);
        const requiresPaintFlat =
          route.stations.includes('PAINT') ||
          /PAINT|POLYURETHANE|LACQUER|RAL|پلی.?اورتان|رنگ/i.test(String(effectiveFinish ?? sp.finish ?? ''));
        rowIssues.push(
          ...checkWorkshopMachineLimits({
            partId: pId,
            cutDims: cutRes.cutDims,
            thicknessMm,
            grainLocked: grainDirection !== 'NONE',
            cncBedId: sp.cncBedId ?? defaults.cncBedId,
            requiresCnc,
            requiresVacuum: false,
            requiresVeneer: requiresVeneerFlat,
            requiresPaint: requiresPaintFlat,
            edgeBandsMm: appliedFlatEdgeBands,
            workshopStandards: standards,
          }),
        );
      }
    }
  } else if (row.kind === 'COLUMN') {
    const sp = row.spec as StudioColumnRowSpec;
    const colCount = row.quantity;
    function panelCut(
      original: Dimensions,
      raw: Dimensions,
      treeInput: OptionTreeInput,
      faceTree: Record<string, ResolvedOptionEntry>,
      pId: string,
      opts?: StudioRow['options'],
    ): { cutDims: Dimensions; edgeBandsMm: EdgeBands } {
      const unchanged = { cutDims: original, edgeBandsMm: {} };
      if (!opts) return unchanged;
      const specified = (key: string) => opts[key] && opts[key]?.state !== 'INHERITED';
      const bands = specified('edge.bandsMm') || specified('edge.thicknessMm') || treeInput.faceEdges
        ? resolveFlatPanelEdgeBands({
            sp: {}, row: { ...row, options: opts }, defaults, scopedProjOpts, faceTree, treeInput,
          })
        : {};
      const press = 'allowance.pressOversizePerSideMm';
      const trim = 'allowance.cncTrimOversizePerSideMm';
      const customAllowance = specified(press) || specified(trim);
      const mm = (key: string, fallback = 0) => {
        const entry = faceTree[key];
        return entry?.enabled && typeof entry.effectiveValue === 'number' ? entry.effectiveValue : fallback;
      };
      const result = calculateCutDimensions({
        finishedDims: customAllowance ? raw : original,
        edgeBandsMm: activeCalc && !activeCalc.edgeAndCutting.deductEdgeBandFromCut ? {} : bands,
        pressOversizePerSideMm: customAllowance ? mm(press) : 0,
        cncTrimOversizePerSideMm: customAllowance ? mm(trim) : 0,
        ignoreUnderMm: mm('allowance.ignoreUnderMm', 0.5),
      });
      if (result.status === 'BLOCKED') {
        rowIssues.push(...result.issues.map(issue => ({ ...issue, anchor: { ...issue.anchor, partId: pId } })));
        return unchanged;
      }
      return { cutDims: result.cutDims, edgeBandsMm: activeCalc && !activeCalc.edgeAndCutting.deductEdgeBandFromCut
        ? bands : result.edgeBandsMm };
    }

    const appendSurfaceParts = (
      surfacePlan: ReturnType<typeof solveSurfaceSpec>,
      key: string,
      resolvedFaceId: string,
      thicknessMm: number,
      faceMatId: string,
      faceMatType: string,
      faceGrain: SkinGrainDirection,
      faceFinish?: string,
      quantity = colCount,
    ) => {
      for (const cons of surfacePlan.consumables) {
        const consKey = `${key}-consumable-${cons.id}`;
        rowBom.push(
          createConsumableBomItem({
            studioRowId: row.studioRowId,
            partId: partId(orderId, row.studioRowId, consKey),
            partKey: consKey,
            consumable: cons,
            quantity,
            faceId: resolvedFaceId,
          }),
        );
      }

      for (const acc of surfacePlan.accessories) {
        const accKey = `${key}-accessory-${acc.id}`;
        rowBom.push(
          createAccessoryBomItem({
            studioRowId: row.studioRowId,
            partId: partId(orderId, row.studioRowId, accKey),
            partKey: accKey,
            accessory: acc,
            rowQuantity: quantity,
            defaultMaterialId: faceMatId,
            defaultMaterialType: faceMatType,
            defaultThicknessMm: thicknessMm,
            faceId: resolvedFaceId,
          }),
        );
      }

      for (const pvPart of surfacePlan.positiveVolumeBomParts) {
        const pvKey = `${key}-${pvPart.partKey}`;
        rowBom.push(
          createPositiveVolumeBomItem({
            studioRowId: row.studioRowId,
            partId: partId(orderId, row.studioRowId, pvKey),
            partKey: pvKey,
            partSpec: pvPart,
            rowQuantity: quantity,
            defaultMaterialId: faceMatId,
            defaultMaterialType: faceMatType,
            defaultGrainDirection: faceGrain,
            faceId: resolvedFaceId,
            coating: faceFinish,
            issues: rowIssues,
          }),
        );
      }
    };
    const bindingMode = sp.bindingMode ?? defaultBindingMode;
    const materialId = sp.materialId ?? defaultMaterialId;
    const materialType = sp.materialType ?? defaultMaterialType;
    const subMaterialId = sp.substructureMaterialId ?? defaultSubMaterialId;
    const subMaterialType = sp.substructureMaterialType ?? defaultSubMaterialType;
    const sheetId = sp.sheetId ?? projectSheetId;
    const cncBedId = sp.cncBedId ?? defaults.cncBedId;

    if (typeof colCount !== 'number' || !Number.isInteger(colCount) || colCount <= 0) {
      rowIssues.push({
        code: 'INVALID_DIMENSIONS',
        severity: 'BLOCKED',
        message: `Row ${row.studioRowId} quantity (${String(colCount)}) must be a positive integer.`,
        anchor: { partId: partId(orderId, row.studioRowId, 'subassembly'), field: 'quantity' },
      });
    } else if (!sp.columnSpec) {
      rowIssues.push({
        code: 'COLUMN_INVALID_SPEC',
        severity: 'BLOCKED',
        message: `Row ${row.studioRowId} COLUMN requires columnSpec.`,
        anchor: { field: 'columnSpec' },
      });
    } else {
      const rawColSpec = sp.columnSpec as Record<string, unknown>;
      const isChainSpec =
        rawColSpec.kind === 'STAVE_CHAIN' ||
        Array.isArray(rawColSpec.staves);
      const isRectFilletedSpec = rawColSpec.kind === 'RECT_FILLETED';
      const subPartId = partId(orderId, row.studioRowId, 'subassembly');
      const platesPrep = prepareColumnHeightAndPlatesContext({
        rawColSpec,
        sp,
        subPartId,
        materialId,
        materialType,
        subMaterialId,
        subMaterialType,
        defaultThicknessMm,
        standards,
        resolvedRowOptionTree,
        rowIssues,
      });

      if (platesPrep.heightPlan.staveHeightMm <= 0) {
        // BLOCKED issue already pushed by computeColumnHeightPlan
      } else if (isRectFilletedSpec) {
        const rfSpec = platesPrep.adjustedColSpec as unknown as RectFilletedSpec;
        const effMatId = rfSpec.materialId ?? materialId;
        const effSheetId = rfSpec.sheetId ?? sheetId;
        const matLimit = standards.materialLimits[effMatId];
        const solvedFilleted = solveRedesignedColumn(rfSpec, {
          workshopStandards: standards,
          materialId: effMatId,
          sheetId: effSheetId,
          cncBedId,
          bulkheadSpacingMm: standards.bulkheadSpacingMm,
          bulkheadClearanceMm: standards.bulkheadClearanceMm,
          bulkheadThicknessMm: platesPrep.defaultBulkheadThicknessMm,
          adhesiveMm: matLimit?.adhesiveMm ?? 0,
          veneerMm: matLimit?.veneerMm ?? 0,
          partId: subPartId,
        });

        rowIssues.push(...solvedFilleted.issues);

        const mappedArcs = solvedFilleted.curvedArcs
          .filter(a => a.method !== null && a.skinDevelopment?.status === 'OK')
          .map(a => {
            const sd = a.skinDevelopment!;
            if (sd.status !== 'OK') return null;
            return {
              arcIndex: a.arcIndex,
              method: a.method!,
              curvatureDirection: 'CONVEX' as const,
              finishedRadiusMm: a.finishedRadiusMm,
              sweepDeg: a.sweepDeg,
              ribRadiusMm: sd.ribRadiusMm,
              leadingStraightMm: a.leadingStraightMm,
              trailingStraightMm: a.trailingStraightMm,
              layers: sd.layers.map(l => ({
                layerIndex: l.layerIndex,
                role: l.role,
                thicknessMm: l.thicknessMm,
                neutralAxisRadiusMm: l.neutralAxisRadiusMm,
                ...(l.rawDevelopedArcMm !== undefined ? { rawDevelopedArcMm: l.rawDevelopedArcMm } : {}),
                developedArcMm: l.developedArcMm,
                ...(l.straightStartMm !== undefined ? { straightStartMm: l.straightStartMm } : {}),
                ...(l.straightEndMm !== undefined ? { straightEndMm: l.straightEndMm } : {}),
                ...(l.trimAllowanceStartMm !== undefined ? { trimAllowanceStartMm: l.trimAllowanceStartMm } : {}),
                ...(l.trimAllowanceEndMm !== undefined ? { trimAllowanceEndMm: l.trimAllowanceEndMm } : {}),
                ...(l.rawCutLengthMm !== undefined ? { rawCutLengthMm: l.rawCutLengthMm } : {}),
                cutLengthMm: l.cutLengthMm,
              })),
              ...(sd.kerf ? { kerf: sd.kerf } : {}),
              ...(sd.segmented ? { segmented: sd.segmented } : {}),
              ...(a.ribs.length > 0
                ? {
                    ribs: a.ribs.map(r => ({
                      ribId: r.ribId,
                      zMm: r.zMm,
                      outerRadiusMm: r.outerRadiusMm,
                      role: 'HIDDEN_SUBSTRUCTURE' as const,
                      sheetNestable: true as const,
                    })),
                  }
                : {}),
              ...(a.studs.length > 0
                ? {
                    studs: a.studs.map(st => ({
                      studId: st.studId,
                      thetaRad: st.thetaRad,
                      arcPositionMm: st.arcPositionMm,
                      widthMm: st.widthMm,
                      role: 'HIDDEN_SUBSTRUCTURE' as const,
                      sheetNestable: true as const,
                    })),
                  }
                : {}),
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        if (mappedArcs.length > 0) {
          const primaryArc = mappedArcs[0]!;
          rowCurves.push({
            partId: subPartId,
            kind: 'RECT_FILLETED',
            method: primaryArc.method,
            curvatureDirection: 'CONVEX',
            finishedRadiusMm: primaryArc.finishedRadiusMm,
            sweepDeg: primaryArc.sweepDeg,
            ...(primaryArc.ribRadiusMm !== undefined ? { ribRadiusMm: primaryArc.ribRadiusMm } : {}),
            layers: primaryArc.layers,
            ...(primaryArc.kerf ? { kerf: primaryArc.kerf } : {}),
            ...(primaryArc.segmented ? { segmented: primaryArc.segmented } : {}),
            ...(primaryArc.ribs ? { ribs: primaryArc.ribs } : {}),
            ...(primaryArc.studs ? { studs: primaryArc.studs } : {}),
            arcs: mappedArcs,
          });
        }

        for (const arc of solvedFilleted.curvedArcs) {
          if (!arc.seamPlacement || arc.seamPlacement.status === 'BLOCKED') continue;
          for (const lp of arc.seamPlacement.layerPlacements) {
            rowSeams.push({
              partId: subPartId,
              arcIndex: arc.arcIndex,
              layerIndex: lp.layerIndex,
              ...(lp.usefulSheetSpanMm !== undefined ? { usefulSheetSpanMm: lp.usefulSheetSpanMm } : {}),
              ...(lp.seamJointAllowancePerSideMm !== undefined
                ? { seamJointAllowancePerSideMm: lp.seamJointAllowancePerSideMm }
                : {}),
              seams: lp.seams.map(sm => ({ ...sm })),
              ...(lp.minAchievedStaggerMm !== undefined
                ? { minAchievedStaggerMm: lp.minAchievedStaggerMm }
                : {}),
              ...(lp.rawPieceLengthsMm ? { rawPieceLengthsMm: [...lp.rawPieceLengthsMm] } : {}),
              ...(lp.pieceLengthsMm ? { pieceLengthsMm: [...lp.pieceLengthsMm] } : {}),
              ...(lp.auxiliaryStuds.length
                ? {
                    auxiliaryStuds: lp.auxiliaryStuds.map(st => ({
                      studId: st.studId,
                      thetaRad: st.thetaRad,
                      arcPositionMm: st.arcPositionMm,
                      widthMm: st.widthMm,
                      role: 'HIDDEN_SUBSTRUCTURE' as const,
                      sheetNestable: true as const,
                    })),
                  }
                : {}),
            });
          }
        }

        if (solvedFilleted.status === 'BLOCKED') {
          if (solvedFilleted.outerVertices.length > 0) {
            rowCols.push({
              partId: subPartId,
              kind: 'RECT_FILLETED',
              heightMm: solvedFilleted.heightMm,
              outerVertices: solvedFilleted.outerVertices,
              ...(solvedFilleted.innerVertices.length > 0 ? { innerVertices: solvedFilleted.innerVertices } : {}),
              edges: solvedFilleted.edges.map(e => ({
                edgeIndex: e.edgeIndex,
                faceId: e.faceId,
                lengthMm: e.lengthMm,
                interiorAngleDeg: e.interiorAngleDeg,
                edgeBevelDeg: e.edgeBevelDeg,
                role: e.role,
              })),
              bulkheads: solvedFilleted.bulkheads.map(b => ({
                bulkheadId: b.bulkheadId,
                zMm: b.zMm,
                role: b.role,
                sheetNestable: true as const,
                materialCostExempt: false as const,
                ...(b.vertices ? { vertices: b.vertices } : {}),
                ...(b.widthMm ? { widthMm: b.widthMm } : {}),
                ...(b.depthMm ? { depthMm: b.depthMm } : {}),
                clearanceMm: b.clearanceMm,
              })),
              openBack: solvedFilleted.openBack,
              corners: solvedFilleted.corners,
              shellMode: solvedFilleted.shellMode,
              constructionMethod: solvedFilleted.requestedMethod,
              ...(solvedFilleted.resolvedMethod ? { resolvedMethod: solvedFilleted.resolvedMethod } : {}),
              ...(mappedArcs.length > 0 ? { curvedArcs: mappedArcs } : {}),
            });
          }
          if (solvedFilleted.outerVertices.length > 0 && solvedFilleted.boundingDims !== null) {
            const previewSubPieceIds = Array.from(
              { length: colCount },
              (_, c) => pieceInstanceId(subPartId, `col-${c + 1}`),
            );
            rowPlacements3D = buildRectFilletedColumnPlacements3D({
              studioRowId: row.studioRowId,
              subPartId,
              subPieceIds: previewSubPieceIds,
              solvedFilleted,
            });
          }
        } else {
          const effectiveColHeightMm = platesPrep.heightPlan.effectiveTotalHeightMm;
          const defaultAssmRoute: Station[] = sp.assemblyRoute?.length
            ? sp.assemblyRoute
            : ['ASSM', 'VENEER_PRESS', 'TRIM', 'QC_PACK'];
          const subRoute = buildSequencedRoute(
            {
              stations: defaultAssmRoute,
              profile: null,
              preserveExplicitOrder: sp.preserveExplicitOrder ?? Boolean(sp.assemblyRoute?.length),
              coating: sp.finish,
              miterTiming: sp.miterTiming,
              hasEdgeBanding: false,
              requiresCnc: false,
              partId: subPartId,
            },
            rowIssues,
          );
          const subWCheck = validatePositiveCutDimensionMm(
            solvedFilleted.boundingDims?.widthMm ?? solvedFilleted.widthMm,
            'widthMm',
            subPartId,
          );
          const subHCheck = validatePositiveCutDimensionMm(effectiveColHeightMm, 'heightMm', subPartId);

          if (!subWCheck.ok || !subHCheck.ok) {
            if (!subWCheck.ok) rowIssues.push(subWCheck.issue);
            if (!subHCheck.ok) rowIssues.push(subHCheck.issue);
          } else {
            const subDims: Dimensions = { widthMm: subWCheck.valueMm, heightMm: subHCheck.valueMm };
            rowBom.push({
              studioRowId: row.studioRowId,
              partId: subPartId,
              partKey: 'subassembly',
              partName: row.label ?? `ستون فیلت‌دار (${row.studioRowId})`,
              partKind: 'SUB_ASSEMBLY',
              bomKind: 'SUB_ASSEMBLY',
              materialRole: 'VISIBLE_FACADE',
              sheetNestable: false,
              materialCostExempt: true,
              finishedDims: subDims,
              cutDims: subDims,
              rawCutDims: {
                widthMm: solvedFilleted.boundingDims?.widthMm ?? solvedFilleted.widthMm,
                heightMm: effectiveColHeightMm,
              },
              thicknessMm: solvedFilleted.thicknessMm,
              quantity: colCount,
              materialId: effMatId,
              materialType,
              grainDirection: 'NONE',
              edgeBandsMm: {},
              route: subRoute,
              requiresCnc: false,
              hasMiter45: false,
              cncOps: [],
              ...(sp.finish ? { finish: sp.finish } : {}),
            });

            const subPieceIds: string[] = [];
            for (let colIdx = 0; colIdx < colCount; colIdx++) {
              const pInstId = pieceInstanceId(subPartId, `col-${colIdx + 1}`);
              subPieceIds.push(pInstId);
              rowPieces.push({
                pieceInstanceId: pInstId,
                partId: subPartId,
                studioRowId: row.studioRowId,
                pieceIndex: colIdx + 1,
              });
            }

            const stavePartIds: string[] = [];
            const stavePieceIdsByCol: string[][] = Array.from({ length: colCount }, () => []);

            for (const stave of solvedFilleted.flatStaves) {
              const override = resolveFaceOverride(sp.faceOverrides, [
                stave.id,
                stave.faceId,
                stave.partKey,
                `edge-${stave.edgeIndex}`,
                String(stave.edgeIndex),
              ]);
              const specOv = stave.specOverride;
              const resolvedFaceId = override?.faceId ?? stave.faceId;
              const effectiveFaceRole: ColumnFaceRole = override?.role ?? specOv?.role ?? stave.role;
              const role: MaterialRole =
                effectiveFaceRole === 'HIDDEN_WALL' ? 'HIDDEN_SUBSTRUCTURE' : 'VISIBLE_FACADE';
              const pId = partId(orderId, row.studioRowId, stave.partKey);
              const faceCanvas = override?.canvas ?? specOv?.canvas ?? specOv?.surface?.faceCanvas;
              const effectiveSurface = override?.surface ?? specOv?.surface;
              const faceTreeInput: OptionTreeInput = {
                rowKind: row.kind,
                workshopStandards: standards,
                projectDefaults: { ...defaults, options: scopedProjOpts },
                rowOptions: row.options,
                partEdges: row.partEdges,
                faceOptions: faceCanvas?.options,
                faceEdges: faceCanvas?.faceEdges,
              };
              const faceTree = faceCanvas
                ? resolveOptionTree(faceTreeInput)
                : resolvedRowOptionTree;
              rowIssues.push(...collectCanvasTreeOptionsIssues(faceCanvas, row.kind, pId, faceTree, faceTreeInput));

              const wCheck = validatePositiveCutDimensionMm(stave.widthMm, 'widthMm', pId);
              const hCheck = validatePositiveCutDimensionMm(stave.heightMm, 'heightMm', pId);
              if (!wCheck.ok || !hCheck.ok) {
                if (!wCheck.ok) rowIssues.push(wCheck.issue);
                if (!hCheck.ok) rowIssues.push(hCheck.issue);
                continue;
              }
              const staveDims: Dimensions = { widthMm: wCheck.valueMm, heightMm: hCheck.valueMm };
              const faceMatId =
                override?.materialId ??
                specOv?.materialId ??
                (role === 'HIDDEN_SUBSTRUCTURE' ? subMaterialId : effMatId);
              const faceMatType =
                override?.materialType ??
                specOv?.materialType ??
                (role === 'HIDDEN_SUBSTRUCTURE' ? subMaterialType : materialType);
              const finishFromOpt =
                faceTree['finish.coating']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
                faceTree['finish.coating']?.enabled &&
                typeof faceTree['finish.coating'].effectiveValue === 'string'
                  ? faceTree['finish.coating'].effectiveValue
                  : undefined;
              const faceFinish = override?.finish ??
                (faceTree['finish.coating']?.inheritedFrom === 'FACE' ? finishFromOpt : undefined) ??
                specOv?.finish ?? sp.finish ?? finishFromOpt;
              const grainFromOption =
                faceTree['grain.direction']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
                faceTree['grain.direction']?.enabled
                  ? (faceTree['grain.direction'].effectiveValue as SkinGrainDirection)
                  : undefined;
              const faceGrain: SkinGrainDirection =
                override?.grainDirection ?? specOv?.grainDirection ?? grainFromOption ?? 'NONE';
              const faceBookmatch = override?.bookmatchGroup ?? specOv?.bookmatchGroup;
              const faceGrainSeq = override?.grainSequence ?? specOv?.grainSequence;

              const optionOutputs = collectOptionOutputs(faceTree, row.partEdges, {
                rowKind: row.kind,
                partId: pId,
                faceId: resolvedFaceId,
                widthMm: staveDims.widthMm,
                heightMm: staveDims.heightMm,
                thicknessMm: stave.thicknessMm,
                materialId: faceMatId,
              }, { canvas: faceCanvas, treeInput: faceTreeInput });
              rowIssues.push(...optionOutputs.dfmIssues);

              const hasBevel = stave.leftBevelDeg > 0.1 || stave.rightBevelDeg > 0.1;
              const effectiveHasMiter45 = hasBevel || optionOutputs.hasMiter;
              const baseBevelOps: Record<string, unknown>[] = hasBevel
                ? [{
                    type: 'MITER_STAVE',
                    leftBevelDeg: stave.leftBevelDeg,
                    rightBevelDeg: stave.rightBevelDeg,
                  }]
                : [];
              const hasOverrideCnc = Array.isArray(override?.cncOps) && override.cncOps.length > 0;
              const surfacePlan = solveSurfaceSpec({
                faceId: resolvedFaceId,
                partId: pId,
                panelWidthMm: staveDims.widthMm,
                panelHeightMm: staveDims.heightMm,
                panelThicknessMm: stave.thicknessMm,
                minRemainingWebMm: override?.minRemainingWebMm ?? standards.minRemainingWebMm,
                ...(projectToolDiameterMm !== undefined ? { toolDiameterMm: projectToolDiameterMm } : {}),
                bevels: hasBevel
                  ? { leftDeg: stave.leftBevelDeg, rightDeg: stave.rightBevelDeg, topDeg: 0, bottomDeg: 0 }
                  : undefined,
                canvas: faceCanvas,
                surface: effectiveSurface,
                optionCncOps: hasOverrideCnc ? undefined : optionOutputs.cncOps,
                overrideCncOps: hasOverrideCnc ? [...baseBevelOps, ...override!.cncOps!] : undefined,
                explicitBevelInterference: override?.bevelEdgeInterference,
              });
              rowIssues.push(...surfacePlan.issues);
              if (effectiveSurface || faceCanvas) {
                rowSurfaceSummaries.push({
                  studioRowId: row.studioRowId,
                  ...surfacePlan.summary,
                });
              }

              const cncOps = hasOverrideCnc ? surfacePlan.cncOps : [...baseBevelOps, ...surfacePlan.cncOps];
              const frontGrooveDepthMm = override?.frontGrooveDepthMm ?? surfacePlan.maxFrontDepthMm;
              const requiresCnc =
                hasBevel ||
                cncOps.length > 0 ||
                frontGrooveDepthMm > 0 ||
                override?.hasHingeCup === true ||
                override?.hasPrecisionCncSlot === true ||
                effectiveHasMiter45;

              const faceProfile = override?.routeProfile ?? null;
              const faceProfilePreset = faceProfile ? ROUTE_PROFILES[faceProfile] : null;
              const defaultFaceStations: Station[] = faceProfilePreset
                ? [...faceProfilePreset.stations]
                : requiresCnc
                  ? ['SAW', 'CNC', 'ASSM']
                  : ['SAW', 'ASSM'];
              const baseStations: Station[] = Array.from(new Set([
                ...defaultFaceStations,
                ...optionOutputs.routeStations,
                ...(faceFinish && faceFinish.toUpperCase().includes('VENEER')
                  ? (['VENEER_PRESS'] as const)
                  : []),
              ]));
              const staveRoute = buildSequencedRoute(
                {
                  stations: baseStations,
                  profile: faceProfile,
                  preserveExplicitOrder: override?.preserveExplicitOrder ?? faceProfilePreset?.preserveExplicitOrder ?? false,
                  coating: faceFinish,
                  miterTiming: override?.miterTiming ?? specOv?.miterTiming ?? sp.miterTiming,
                  hasEdgeBanding: false,
                  requiresCnc,
                  hasMiter: effectiveHasMiter45,
                  partId: pId,
                },
                rowIssues,
              );

              if (surfacePlan.innerFrame && surfacePlan.status !== 'BLOCKED') {
                rowCanvases.push({
                  faceId: resolvedFaceId,
                  faceWidthMm: surfacePlan.panelWidthMm,
                  faceHeightMm: surfacePlan.panelHeightMm,
                  innerFrame: surfacePlan.innerFrame,
                  dividers: surfacePlan.dividers,
                  zones: surfacePlan.zones,
                  ...(surfacePlan.datumAlign ? { datumAlign: surfacePlan.datumAlign } : {}),
                  partId: pId,
                  studioRowId: row.studioRowId,
                  materialId: faceMatId,
                  ...(faceFinish ? { finish: faceFinish } : {}),
                  grainDirection: faceGrain,
                  ...(faceBookmatch ? { bookmatchGroup: faceBookmatch } : {}),
                  ...(faceGrainSeq !== undefined ? { grainSequence: faceGrainSeq } : {}),
                  cncOps,
                  route: staveRoute,
                });
              }

              rowBom.push({
                studioRowId: row.studioRowId,
                partId: pId,
                partKey: stave.partKey,
                partName: `لت ستون ${resolvedFaceId}`,
                partKind: 'COMPONENT',
                bomKind: 'SHEET_PART',
                materialRole: role,
                sheetNestable: true,
                materialCostExempt: false,
                finishedDims: staveDims,
                cutDims: staveDims,
                rawCutDims: { widthMm: stave.widthMm, heightMm: stave.heightMm },
                thicknessMm: stave.thicknessMm,
                quantity: colCount,
                materialId: faceMatId,
                materialType: faceMatType,
                grainDirection: faceGrain,
                edgeBandsMm: {},
                ...(hasBevel ? { edgeBevelsDeg: { L1: stave.leftBevelDeg, L2: stave.rightBevelDeg } } : {}),
                route: staveRoute,
                requiresCnc,
                hasMiter45: effectiveHasMiter45,
                cncOps,
                cncOpsCanonicalHash: computeCncOpsCanonicalHash(cncOps),
                faceId: resolvedFaceId,
                ...(faceFinish ? { finish: faceFinish } : {}),
                ...(faceBookmatch ? { bookmatchGroup: faceBookmatch } : {}),
                ...(faceGrainSeq !== undefined ? { grainSequence: faceGrainSeq } : {}),
              });

              for (const pvPart of surfacePlan.positiveVolumeBomParts) {
                const pvKey = `${stave.partKey}-${pvPart.partKey}`;
                rowBom.push(
                  createPositiveVolumeBomItem({
                    studioRowId: row.studioRowId,
                    partId: partId(orderId, row.studioRowId, pvKey),
                    partKey: pvKey,
                    partSpec: pvPart,
                    rowQuantity: colCount,
                    defaultMaterialId: faceMatId,
                    defaultMaterialType: faceMatType,
                    defaultGrainDirection: faceGrain,
                    faceId: resolvedFaceId,
                    coating: faceFinish,
                    issues: rowIssues,
                  }),
                );
              }

              dfmParts.push({
                partId: pId,
                cutDims: staveDims,
                materialId: faceMatId,
                sheetId: effSheetId,
                cncBedId,
                requiresCnc,
                grainLocked: faceGrain !== 'NONE',
                thicknessMm: stave.thicknessMm,
                frontGrooveDepthMm: frontGrooveDepthMm > 0 ? frontGrooveDepthMm : override?.frontGrooveDepthMm,
                hingeCupDepthMm: override?.hingeCupDepthMm,
                hasHingeCup: override?.hasHingeCup,
                minRemainingWebMm: override?.minRemainingWebMm,
                bevelEdgeInterference: override?.bevelEdgeInterference,
              });

              stavePartIds.push(pId);
              for (let colIdx = 0; colIdx < colCount; colIdx++) {
                const parentPieceInst = subPieceIds[colIdx]!;
                const slotId = `col-${colIdx + 1}-${stave.partKey}`;
                const childInstId = pieceInstanceId(pId, String(colIdx + 1));
                stavePieceIdsByCol[colIdx]!.push(childInstId);
                const binding: AssemblyBinding =
                  bindingMode === 'STRICT_SLOT_BINDING'
                    ? { mode: 'STRICT_SLOT_BINDING', parentPieceId: parentPieceInst, slotId }
                    : { mode: 'DYNAMIC_POOL_BINDING', poolId: `pool-${orderId}-${row.studioRowId}`, parentPieceId: parentPieceInst };
                rowPieces.push({
                  pieceInstanceId: childInstId,
                  partId: pId,
                  studioRowId: row.studioRowId,
                  pieceIndex: colIdx + 1,
                  binding,
                });
                rowBindings.push({
                  parentPartId: subPartId,
                  parentPieceInstanceId: parentPieceInst,
                  childPartId: pId,
                  childPieceInstanceId: childInstId,
                  bindingMode,
                  slotId: bindingMode === 'STRICT_SLOT_BINDING' ? slotId : null,
                });
              }
            }

            const arcPartIds: string[] = [];
            const arcPieceIdsByCol: string[][] = Array.from({ length: colCount }, () => []);

            const addFilletChild = (opts: {
              partKey: string;
              partName: string;
              rawWidthMm: number;
              rawHeightMm: number;
              thicknessMm: number;
              role: MaterialRole;
              materialId: string;
              materialType: string;
              grainDirection: SkinGrainDirection;
              requiresCnc: boolean;
              hasMiter45: boolean;
              baseStations: Station[];
              cncOps: Record<string, unknown>[];
              slotId: string;
              sheetId?: string;
              skipSheetLimitCheck?: boolean;
              staveMeta?: SegmentedStaveSpec;
              seamPartitionMeta?: CanonicalBomItem['seamPartitionMeta'];
            }): { pId: string; pieceIds: string[] } | null => {
              const pId = partId(orderId, row.studioRowId, opts.partKey);
              const wCheck = validatePositiveCutDimensionMm(opts.rawWidthMm, 'widthMm', pId);
              const hCheck = validatePositiveCutDimensionMm(opts.rawHeightMm, 'heightMm', pId);
              if (!wCheck.ok || !hCheck.ok) {
                if (!wCheck.ok) rowIssues.push(wCheck.issue);
                if (!hCheck.ok) rowIssues.push(hCheck.issue);
                return null;
              }
              const cutDims: Dimensions = { widthMm: wCheck.valueMm, heightMm: hCheck.valueMm };
              const route = buildSequencedRoute(
                {
                  stations: opts.baseStations,
                  profile: null,
                  preserveExplicitOrder: false,
                  coating: opts.role === 'VISIBLE_FACADE' ? sp.finish : undefined,
                  miterTiming: sp.miterTiming,
                  hasEdgeBanding: false,
                  requiresCnc: opts.requiresCnc,
                  hasMiter: opts.hasMiter45,
                  partId: pId,
                },
                rowIssues,
              );
              rowBom.push({
                studioRowId: row.studioRowId,
                partId: pId,
                partKey: opts.partKey,
                partName: opts.partName,
                partKind: 'COMPONENT',
                bomKind: 'SHEET_PART',
                materialRole: opts.role,
                sheetNestable: true,
                materialCostExempt: false,
                finishedDims: cutDims,
                cutDims,
                rawCutDims: { widthMm: opts.rawWidthMm, heightMm: opts.rawHeightMm },
                thicknessMm: opts.thicknessMm,
                quantity: colCount,
                materialId: opts.materialId,
                materialType: opts.materialType,
                grainDirection: opts.grainDirection,
                edgeBandsMm: {},
                route,
                requiresCnc: opts.requiresCnc,
                hasMiter45: opts.hasMiter45,
                cncOps: opts.cncOps,
                cncOpsCanonicalHash: computeCncOpsCanonicalHash(opts.cncOps),
                ...(opts.role === 'VISIBLE_FACADE' && sp.finish ? { finish: sp.finish } : {}),
                ...(opts.staveMeta ? { staveMeta: opts.staveMeta } : {}),
                ...(opts.seamPartitionMeta ? { seamPartitionMeta: opts.seamPartitionMeta } : {}),
              });
              const pieceIds: string[] = [];
              for (let colIdx = 0; colIdx < colCount; colIdx++) {
                const parentPieceInst = subPieceIds[colIdx]!;
                const childInstId = pieceInstanceId(pId, String(colIdx + 1));
                pieceIds.push(childInstId);
                const slotId = `col-${colIdx + 1}-${opts.slotId}`;
                const binding: AssemblyBinding =
                  bindingMode === 'STRICT_SLOT_BINDING'
                    ? { mode: 'STRICT_SLOT_BINDING', parentPieceId: parentPieceInst, slotId }
                    : { mode: 'DYNAMIC_POOL_BINDING', poolId: `pool-${orderId}-${row.studioRowId}`, parentPieceId: parentPieceInst };
                rowPieces.push({
                  pieceInstanceId: childInstId,
                  partId: pId,
                  studioRowId: row.studioRowId,
                  pieceIndex: colIdx + 1,
                  binding,
                });
                rowBindings.push({
                  parentPartId: subPartId,
                  parentPieceInstanceId: parentPieceInst,
                  childPartId: pId,
                  childPieceInstanceId: childInstId,
                  bindingMode,
                  slotId: bindingMode === 'STRICT_SLOT_BINDING' ? slotId : null,
                });
              }
              dfmParts.push({
                partId: pId,
                cutDims,
                materialId: opts.materialId,
                ...(opts.skipSheetLimitCheck ? {} : { sheetId: opts.sheetId }),
                cncBedId,
                requiresCnc: opts.requiresCnc,
                grainLocked: opts.grainDirection !== 'NONE',
                thicknessMm: opts.thicknessMm,
              });
              return { pId, pieceIds };
            };

            for (const arc of solvedFilleted.curvedArcs) {
              let primaryArcPart: { pId: string; pieceIds: string[] } | null = null;
              const sd = arc.skinDevelopment;

              if (arc.method === 'SEGMENTED_FACETED' && sd?.status === 'OK' && sd.segmented) {
                for (const st of sd.segmented.staves) {
                  const pKey = `arc${arc.arcIndex}-stave-${st.staveIndex}`;
                  const created = addFilletChild({
                    partKey: pKey,
                    partName: `لت قوس ${arc.arcId} (${st.staveIndex + 1})`,
                    rawWidthMm: st.rawCutBlankWidthMm,
                    rawHeightMm: solvedFilleted.heightMm,
                    thicknessMm: sd.segmented.segmentThicknessMm,
                    role: 'VISIBLE_FACADE',
                    materialId: effMatId,
                    materialType,
                    grainDirection: st.grainDirection,
                    requiresCnc: true,
                    hasMiter45: true,
                    baseStations: ['SAW', 'CNC', 'MITER', 'ASSM'],
                    cncOps: [{
                      type: 'STAVE_BEVEL',
                      arcIndex: arc.arcIndex,
                      staveIndex: st.staveIndex,
                      leftBevelDeg: st.leftBevelDeg,
                      rightBevelDeg: st.rightBevelDeg,
                      assemblySequenceIndex: st.assemblySequenceIndex,
                    }],
                    slotId: pKey,
                    sheetId: effSheetId,
                    staveMeta: st,
                  });
                  if (!primaryArcPart && created) primaryArcPart = created;
                }
              } else if (sd?.status === 'OK') {
                for (const layer of sd.layers) {
                  const lp = arc.seamPlacement && arc.seamPlacement.status !== 'BLOCKED'
                    ? arc.seamPlacement.layerPlacements.find(p => p.layerIndex === layer.layerIndex)
                    : undefined;
                  const isKerfCore = arc.method === 'Kerf 16+3' && layer.thicknessMm === 16;
                  const cncOps = isKerfCore && sd.kerf
                    ? [{
                        type: 'KERF_GROOVE',
                        arcIndex: arc.arcIndex,
                        grooveCount: sd.kerf.grooveCount,
                        groovePitchMm: sd.kerf.groovePitchMm,
                        grooveDepthMm: sd.kerf.grooveDepthMm,
                        kerfWidthMm: sd.kerf.kerfWidthMm,
                      }]
                    : [];

                  if (lp && lp.pieceLengthsMm.length > 0) {
                    for (let pieceIdx = 0; pieceIdx < lp.pieceLengthsMm.length; pieceIdx++) {
                      const pieceLenMm = lp.pieceLengthsMm[pieceIdx]!;
                      const rawLenMm = lp.rawPieceLengthsMm?.[pieceIdx] ?? pieceLenMm;
                      const pKey = `arc${arc.arcIndex}-layer-${layer.layerIndex}-piece-${pieceIdx}`;
                      const adjacentSeamIds: string[] = [];
                      if (pieceIdx > 0 && lp.seams[pieceIdx - 1]) adjacentSeamIds.push(lp.seams[pieceIdx - 1]!.seamId);
                      if (pieceIdx < lp.seams.length && lp.seams[pieceIdx]) adjacentSeamIds.push(lp.seams[pieceIdx]!.seamId);
                      const created = addFilletChild({
                        partKey: pKey,
                        partName: `پوسته ${arc.arcId} لایه ${layer.layerIndex + 1} قطعه ${pieceIdx + 1}/${lp.pieceLengthsMm.length}`,
                        rawWidthMm: rawLenMm,
                        rawHeightMm: solvedFilleted.heightMm,
                        thicknessMm: layer.thicknessMm,
                        role: layer.role,
                        materialId: effMatId,
                        materialType,
                        grainDirection: 'NONE',
                        requiresCnc: isKerfCore,
                        hasMiter45: false,
                        baseStations: isKerfCore ? ['SAW', 'CNC', 'ASSM'] : ['SAW', 'ASSM'],
                        cncOps,
                        slotId: pKey,
                        sheetId: effSheetId,
                        skipSheetLimitCheck: true,
                        seamPartitionMeta: {
                          arcIndex: arc.arcIndex,
                          layerIndex: layer.layerIndex,
                          pieceIndex: pieceIdx,
                          pieceCount: lp.pieceLengthsMm.length,
                          seamIds: adjacentSeamIds,
                          usefulSheetSpanMm: lp.usefulSheetSpanMm,
                          seamJointAllowancePerSideMm: lp.seamJointAllowancePerSideMm,
                          rawPieceLengthMm: rawLenMm,
                        },
                      });
                      if (!primaryArcPart && created) primaryArcPart = created;
                    }
                  } else {
                    const rawLenMm = layer.rawCutLengthMm ?? layer.cutLengthMm;
                    const pKey = `arc${arc.arcIndex}-layer-${layer.layerIndex}-piece-0`;
                    const created = addFilletChild({
                      partKey: pKey,
                      partName: `پوسته ${arc.arcId} لایه ${layer.layerIndex + 1} (${arc.method})`,
                      rawWidthMm: rawLenMm,
                      rawHeightMm: solvedFilleted.heightMm,
                      thicknessMm: layer.thicknessMm,
                      role: layer.role,
                      materialId: effMatId,
                      materialType,
                      grainDirection: 'NONE',
                      requiresCnc: isKerfCore || arc.method === 'SOLID_MACHINED',
                      hasMiter45: false,
                      baseStations: isKerfCore || arc.method === 'SOLID_MACHINED' ? ['SAW', 'CNC', 'ASSM'] : ['SAW', 'ASSM'],
                      cncOps,
                      slotId: pKey,
                      sheetId: effSheetId,
                      skipSheetLimitCheck: Boolean(arc.seamPlacement && arc.seamPlacement.status !== 'BLOCKED'),
                    });
                    if (!primaryArcPart && created) primaryArcPart = created;
                  }
                }
              }

              arcPartIds.push(primaryArcPart?.pId ?? `${subPartId}-arc-${arc.arcId}`);
              for (let colIdx = 0; colIdx < colCount; colIdx++) {
                arcPieceIdsByCol[colIdx]!.push(
                  primaryArcPart?.pieceIds[colIdx] ?? `${subPieceIds[colIdx]!}-arc-${arc.arcId}`,
                );
              }

              if (arc.seamPlacement && arc.seamPlacement.status !== 'BLOCKED') {
                for (let aIdx = 0; aIdx < arc.seamPlacement.auxiliaryStuds.length; aIdx++) {
                  const auxStud = arc.seamPlacement.auxiliaryStuds[aIdx]!;
                  const pKey = `arc${arc.arcIndex}-aux-stud-${aIdx}-${auxStud.studId}`;
                  addFilletChild({
                    partKey: pKey,
                    partName: `استاد دوبل کمکی ${arc.arcId} (${auxStud.studId})`,
                    rawWidthMm: auxStud.widthMm,
                    rawHeightMm: auxStud.heightMm,
                    thicknessMm: defaultThicknessMm,
                    role: 'HIDDEN_SUBSTRUCTURE',
                    materialId: subMaterialId,
                    materialType: subMaterialType,
                    grainDirection: 'NONE',
                    requiresCnc: true,
                    hasMiter45: false,
                    baseStations: ['SAW', 'CNC', 'ASSM'],
                    cncOps: [{ type: 'AUX_DOUBLE_STUD', studId: auxStud.studId, arcIndex: arc.arcIndex }],
                    slotId: pKey,
                    sheetId: effSheetId,
                  });
                }
              }

              for (const rib of arc.ribs) {
                const pKey = rib.ribId.startsWith(`arc${arc.arcIndex}-`)
                  ? rib.ribId
                  : `arc${arc.arcIndex}-rib-${rib.ribId}`;
                addFilletChild({
                  partKey: pKey,
                  partName: `دنده قوس ${arc.arcId} (${rib.ribId})`,
                  rawWidthMm: rib.outerRadiusMm,
                  rawHeightMm: rib.outerRadiusMm * 2,
                  thicknessMm: defaultThicknessMm,
                  role: 'HIDDEN_SUBSTRUCTURE',
                  materialId: subMaterialId,
                  materialType: subMaterialType,
                  grainDirection: 'NONE',
                  requiresCnc: true,
                  hasMiter45: false,
                  baseStations: ['CNC', 'ASSM'],
                  cncOps: [{ type: 'CURVED_RIB_CONTOUR', ribId: rib.ribId, outerRadiusMm: rib.outerRadiusMm, zMm: rib.zMm }],
                  slotId: pKey,
                  sheetId: effSheetId,
                });
              }

              for (let sIdx = 0; sIdx < arc.studs.length; sIdx++) {
                const stud = arc.studs[sIdx]!;
                const pKey = `arc${arc.arcIndex}-stud-${sIdx}-${stud.studId}`;
                addFilletChild({
                  partKey: pKey,
                  partName: `استاد قوس ${arc.arcId} (${stud.studId})`,
                  rawWidthMm: stud.widthMm,
                  rawHeightMm: stud.heightMm,
                  thicknessMm: defaultThicknessMm,
                  role: 'HIDDEN_SUBSTRUCTURE',
                  materialId: subMaterialId,
                  materialType: subMaterialType,
                  grainDirection: 'NONE',
                  requiresCnc: true,
                  hasMiter45: false,
                  baseStations: ['CNC', 'ASSM'],
                  cncOps: [{ type: 'VERTICAL_SLOTTED_STUD', studId: stud.studId, thetaRad: stud.thetaRad }],
                  slotId: pKey,
                  sheetId: effSheetId,
                });
              }
            }

            const snapshotPlates: ColumnGeometrySnapshot['bulkheads'] = [];
            const resolvedPlates = compileColumnPlatesForRow({
              orderId,
              row,
              colCount,
              bindingMode,
              subPartId,
              parentPartId: subPartId,
              parentPieceIds: subPieceIds,
              sheetId: effSheetId,
              cncBedId,
              prep: platesPrep,
              outerVertices: solvedFilleted.outerVertices,
              innerVertices: solvedFilleted.innerVertices,
              solverBulkheads: solvedFilleted.bulkheads,
              rectFilletedSpec: rfSpec,
              rowIssues,
              rowBom,
              rowPieces,
              rowBindings,
              dfmParts,
              rowCanvases,
              snapshotBulkheadsOut: snapshotPlates,
            });

            if (solvedFilleted.outerVertices.length > 0) {
              rowCols.push({
                partId: subPartId,
                kind: 'RECT_FILLETED',
                heightMm: effectiveColHeightMm,
                ...(platesPrep.platesConfig ? {
                  heightMode: platesPrep.heightPlan.heightMode,
                  staveBottomYMm: platesPrep.heightPlan.staveBottomYMm,
                } : {}),
                outerVertices: solvedFilleted.outerVertices,
                ...(solvedFilleted.innerVertices.length > 0 ? { innerVertices: solvedFilleted.innerVertices } : {}),
                edges: solvedFilleted.edges.map(e => ({
                  edgeIndex: e.edgeIndex,
                  faceId: e.faceId,
                  lengthMm: e.lengthMm,
                  interiorAngleDeg: e.interiorAngleDeg,
                  edgeBevelDeg: e.edgeBevelDeg,
                  role: e.role,
                })),
                bulkheads: snapshotPlates,
                openBack: solvedFilleted.openBack,
                corners: solvedFilleted.corners,
                shellMode: solvedFilleted.shellMode,
                constructionMethod: solvedFilleted.requestedMethod,
                ...(solvedFilleted.resolvedMethod ? { resolvedMethod: solvedFilleted.resolvedMethod } : {}),
                ...(mappedArcs.length > 0 ? { curvedArcs: mappedArcs } : {}),
              });
            }

            rowPlacements3D = buildRectFilletedColumnPlacements3D({
              studioRowId: row.studioRowId,
              subPartId,
              subPieceIds,
              solvedFilleted,
              stavePartIds,
              stavePieceIdsByCol,
              arcPartIds,
              arcPieceIdsByCol,
              resolvedPlates,
              totalHeightMm: effectiveColHeightMm,
              staveBottomYMm: platesPrep.heightPlan.staveBottomYMm,
            });
          }
        }

        const couplings = parseSlotCouplingsForRow(
          sp.slotCouplings,
          subPartId,
          subMaterialId,
          standards.slotClearanceMm,
        );
        rowSlotCouplingRecords.push(...couplings.records);
        rowSlotCouplings.push(...couplings.records);
        rowIssues.push(...couplings.issues);
      } else if (isChainSpec) {
        const pressOversizeOpt = sp.pressOversizePerSideMm;
        const cncTrimOpt = sp.cncTrimOversizePerSideMm;
        const resolvedPressOversize =
          pressOversizeOpt?.state === 'VALUE'
            ? pressOversizeOpt.value
            : pressOversizeOpt?.state === 'EXPLICIT_ZERO'
              ? 0
              : undefined;
        const resolvedCncTrimOversize =
          cncTrimOpt?.state === 'VALUE'
            ? cncTrimOpt.value
            : cncTrimOpt?.state === 'EXPLICIT_ZERO'
              ? 0
              : undefined;

        const solvedChain = solveRedesignedColumn(platesPrep.adjustedColSpec as unknown as ColumnChainSpecInput, {
          bulkheadSpacingMm: standards.bulkheadSpacingMm,
          bulkheadClearanceMm: standards.bulkheadClearanceMm,
          bulkheadThicknessMm: platesPrep.defaultBulkheadThicknessMm,
          ...(resolvedPressOversize !== undefined ? { pressOversizePerSideMm: resolvedPressOversize } : {}),
          ...(resolvedCncTrimOversize !== undefined ? { cncTrimOversizePerSideMm: resolvedCncTrimOversize } : {}),
        });

        if (solvedChain.status === 'BLOCKED') {
          rowIssues.push(...solvedChain.issues);
        } else {
          rowIssues.push(...solvedChain.issues);
          const effectiveColHeightMm = platesPrep.heightPlan.effectiveTotalHeightMm;
          const defaultAssmRoute: Station[] = sp.assemblyRoute?.length
            ? sp.assemblyRoute
            : ['ASSM', 'VENEER_PRESS', 'TRIM', 'QC_PACK'];
          const subRoute = buildSequencedRoute(
            {
              stations: defaultAssmRoute,
              profile: null,
              preserveExplicitOrder: sp.preserveExplicitOrder ?? Boolean(sp.assemblyRoute?.length),
              coating: sp.finish,
              miterTiming: sp.miterTiming,
              hasEdgeBanding: false,
              requiresCnc: false,
              partId: subPartId,
            },
            rowIssues,
          );
          const subWidthRaw = Math.max(
            solvedChain.boundingDims.widthMm,
            solvedChain.staves[0]?.finishedWidthMm ?? 1,
          );
          const subWCheck = validatePositiveCutDimensionMm(subWidthRaw, 'widthMm', subPartId);
          const subHCheck = validatePositiveCutDimensionMm(effectiveColHeightMm, 'heightMm', subPartId);

          if (!subWCheck.ok || !subHCheck.ok) {
            if (!subWCheck.ok) rowIssues.push(subWCheck.issue);
            if (!subHCheck.ok) rowIssues.push(subHCheck.issue);
          } else {
            const subDims: Dimensions = { widthMm: subWCheck.valueMm, heightMm: subHCheck.valueMm };

            // Resolve assembly groups across all staves in the chain
            const groupInputs: AssemblyGroupStaveInput[] = solvedChain.staves.map(st => {
              const ov = resolveFaceOverride(sp.faceOverrides, [
                st.id,
                st.partKey,
                `F${st.index + 1}`,
                `face-${st.index}`,
                String(st.index),
              ]);
              const effRole = ov?.role ?? st.role;
              const defaultMat = effRole === 'HIDDEN_WALL' ? subMaterialId : materialId;
              return {
                staveId: st.id,
                index: st.index,
                assemblyGroupId: ov?.assemblyGroupId ?? st.spec.assemblyGroupId ?? sp.assemblyGroupId ?? null,
                integrityMode: ov?.integrityMode ?? st.spec.integrityMode ?? sp.integrityMode,
                miterTiming: ov?.miterTiming ?? st.spec.miterTiming ?? sp.miterTiming,
                thicknessMm: st.thicknessMm,
                materialId: ov?.materialId ?? st.spec.materialId ?? defaultMat,
                finish: ov?.finish ?? st.spec.finish ?? sp.finish,
                grainDirection: ov?.grainDirection ?? st.spec.grainDirection ?? 'NONE',
              };
            });

            const groupPlan = solveAssemblyGroups({
              staves: groupInputs,
              defaultFinish: sp.finish,
              defaultMiterTiming: sp.miterTiming,
              defaultIntegrityMode: sp.integrityMode,
              partId: subPartId,
            });
            rowIssues.push(...groupPlan.issues);

            for (const grp of groupPlan.groups) {
              rowAssemblyGroups.push({
                studioRowId: row.studioRowId,
                assemblyGroupId: grp.assemblyGroupId,
                integrityMode: grp.integrityMode,
                miterTiming: grp.miterTiming,
                ...(grp.coating ? { coating: grp.coating } : {}),
                staveIds: grp.staveIds,
                staveIndices: grp.staveIndices,
                outputPartKind: grp.outputPartKind,
              });
            }

            // Build parent SUB_ASSEMBLY records:
            // - When explicit groups are NOT used: single column SUB_ASSEMBLY (M1 backward compatible)
            // - When explicit groups ARE used: one SUB_ASSEMBLY per CONNECTED_TO_END group
            const subPieceIds: string[] = [];
            const groupSubPartByGroupId = new Map<string, { partId: string; pieceIds: string[] }>();

            if (!groupPlan.usesExplicitGroups) {
              rowBom.push({
                studioRowId: row.studioRowId,
                partId: subPartId,
                partKey: 'subassembly',
                partName: row.label ?? `ستون زنجیره‌ای (${row.studioRowId})`,
                partKind: 'SUB_ASSEMBLY',
                bomKind: 'SUB_ASSEMBLY',
                materialRole: 'VISIBLE_FACADE',
                sheetNestable: false,
                materialCostExempt: true,
                finishedDims: subDims,
                cutDims: subDims,
                rawCutDims: {
                  widthMm: subWidthRaw,
                  heightMm: effectiveColHeightMm,
                },
                thicknessMm: solvedChain.staves[0]?.thicknessMm ?? defaultThicknessMm,
                quantity: colCount,
                materialId,
                materialType,
                grainDirection: 'NONE',
                edgeBandsMm: {},
                route: subRoute,
                requiresCnc: false,
                hasMiter45: false,
                cncOps: [],
              });

              for (let colIdx = 0; colIdx < colCount; colIdx++) {
                const pInstId = pieceInstanceId(subPartId, `col-${colIdx + 1}`);
                subPieceIds.push(pInstId);
                rowPieces.push({
                  pieceInstanceId: pInstId,
                  partId: subPartId,
                  studioRowId: row.studioRowId,
                  pieceIndex: colIdx + 1,
                });
              }
            } else {
              for (const grp of groupPlan.groups) {
                if (grp.integrityMode !== 'CONNECTED_TO_END') continue;
                const grpSubPartId = partId(orderId, row.studioRowId, `group-${grp.assemblyGroupId}`);
                const grpRoute = buildSequencedRoute(
                  {
                    stations: defaultAssmRoute,
                    profile: null,
                    preserveExplicitOrder: sp.preserveExplicitOrder ?? Boolean(sp.assemblyRoute?.length),
                    coating: grp.coating ?? sp.finish,
                    miterTiming: grp.miterTiming,
                    hasEdgeBanding: false,
                    requiresCnc: false,
                    partId: grpSubPartId,
                  },
                  rowIssues,
                );
                rowBom.push({
                  studioRowId: row.studioRowId,
                  partId: grpSubPartId,
                  partKey: `group-${grp.assemblyGroupId}`,
                  partName: `${row.label ?? 'گروه مونتاژ'} (${grp.assemblyGroupId})`,
                  partKind: 'SUB_ASSEMBLY',
                  bomKind: 'SUB_ASSEMBLY',
                  materialRole: 'VISIBLE_FACADE',
                  sheetNestable: false,
                  materialCostExempt: true,
                  finishedDims: subDims,
                  cutDims: subDims,
                  rawCutDims: {
                    widthMm: subWidthRaw,
                    heightMm: effectiveColHeightMm,
                  },
                  thicknessMm: solvedChain.staves[0]?.thicknessMm ?? defaultThicknessMm,
                  quantity: colCount,
                  materialId,
                  materialType,
                  grainDirection: 'NONE',
                  edgeBandsMm: {},
                  route: grpRoute,
                  requiresCnc: false,
                  hasMiter45: false,
                  cncOps: [],
                  assemblyGroupId: grp.assemblyGroupId,
                  integrityMode: grp.integrityMode,
                  miterTiming: grp.miterTiming,
                });
                const grpPieceIds: string[] = [];
                for (let colIdx = 0; colIdx < colCount; colIdx++) {
                  const pInstId = pieceInstanceId(grpSubPartId, `col-${colIdx + 1}`);
                  grpPieceIds.push(pInstId);
                  rowPieces.push({
                    pieceInstanceId: pInstId,
                    partId: grpSubPartId,
                    studioRowId: row.studioRowId,
                    pieceIndex: colIdx + 1,
                  });
                }
                groupSubPartByGroupId.set(grp.assemblyGroupId, {
                  partId: grpSubPartId,
                  pieceIds: grpPieceIds,
                });
                if (subPieceIds.length === 0) {
                  subPieceIds.push(...grpPieceIds);
                }
              }
            }

            const stavePartIds: string[] = [];
            const stavePieceIdsByCol: string[][] = Array.from({ length: colCount }, () => []);
            const staveGrainDirections: SkinGrainDirection[] = [];
            const staveRoles: MaterialRole[] = [];
            const blankStaveInputs: BlankPlannerStaveInput[] = [];
            const resolvedStaveExtras = new Map<
              string,
              {
                pId: string;
                edgeBandsMm: EdgeBands;
                quantity: number;
                edgeBevelsDeg: Partial<Record<EdgeCode, number>>;
                route: Route;
                finishedDims: Dimensions;
                cutDims: Dimensions;
                rawCutDims: Dimensions;
                materialId: string;
                materialType: string;
                role: MaterialRole;
                grain: SkinGrainDirection;
                finish?: string;
                bookmatchGroup?: string;
                grainSequence?: number;
                cncOps: Record<string, unknown>[];
                requiresCnc: boolean;
                hasMiter45: boolean;
                faceId: string;
                label?: string;
              }
            >();

            for (const stave of solvedChain.staves) {
              const override = resolveFaceOverride(sp.faceOverrides, [
                stave.id,
                stave.partKey,
                `F${stave.index + 1}`,
                `face-${stave.index}`,
                String(stave.index),
              ]);
              const resolvedFaceId = override?.faceId ?? stave.id;
              const effectiveFaceRole: ColumnFaceRole = override?.role ?? stave.role;
              const role: MaterialRole =
                override?.panelRole ?? (effectiveFaceRole === 'HIDDEN_WALL' ? 'HIDDEN_SUBSTRUCTURE' : 'VISIBLE_FACADE');
              const pId = partId(orderId, row.studioRowId, `stave-${stave.id}`);
              const faceCanvas = override?.canvas ?? stave.spec.canvas ?? stave.spec.surface?.faceCanvas;
              const effectiveSurface = override?.surface ?? stave.spec.surface;
              const panelOptions = override?.panelOptions;
              const copies = override?.panelQuantity ?? 1;
              const panelQuantity = colCount * (Number.isSafeInteger(copies) && copies > 0 ? copies : 1);
              const faceTreeInput: OptionTreeInput = {
                rowKind: panelOptions ? 'FLAT_PANEL' : row.kind,
                workshopStandards: standards,
                projectDefaults: { ...defaults, options: scopedProjOpts },
                rowOptions: panelOptions ? { ...row.options, ...panelOptions } : row.options,
                partEdges: row.partEdges,
                faceOptions: faceCanvas?.options,
                faceEdges: faceCanvas?.faceEdges,
              };
              const faceTree = faceCanvas || panelOptions
                ? resolveOptionTree(faceTreeInput)
                : resolvedRowOptionTree;
              if (panelOptions) {
                rowIssues.push(...validateOptionsAgainstRegistry(panelOptions, 'ROW', 'FLAT_PANEL', {
                  partId: pId, resolvedContextValues: faceTree,
                }));
              }
              rowIssues.push(...collectCanvasTreeOptionsIssues(faceCanvas, row.kind, pId, faceTree, faceTreeInput));

              const wCheck = validatePositiveCutDimensionMm(stave.cutWidthWithOversizeMm, 'widthMm', pId);
              const hCheck = validatePositiveCutDimensionMm(stave.heightMm, 'heightMm', pId);
              if (!wCheck.ok || !hCheck.ok) {
                if (!wCheck.ok) rowIssues.push(wCheck.issue);
                if (!hCheck.ok) rowIssues.push(hCheck.issue);
                continue;
              }

              const { cutDims, edgeBandsMm } = panelCut(
                { widthMm: wCheck.valueMm, heightMm: hCheck.valueMm },
                { widthMm: stave.rawCutWidthMm, heightMm: stave.heightMm },
                faceTreeInput, faceTree, pId, panelOptions,
              );
              const finishedDims: Dimensions = {
                widthMm: roundToCutPrecisionMm(stave.finishedWidthMm),
                heightMm: hCheck.valueMm,
              };
              const faceMatId =
                override?.materialId ??
                stave.spec.materialId ??
                (role === 'HIDDEN_SUBSTRUCTURE' ? subMaterialId : materialId);
              const faceMatType =
                override?.materialType ??
                stave.spec.materialType ??
                (role === 'HIDDEN_SUBSTRUCTURE' ? subMaterialType : materialType);
              const finishFromOpt =
                faceTree['finish.coating']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
                faceTree['finish.coating']?.enabled &&
                typeof faceTree['finish.coating'].effectiveValue === 'string'
                  ? faceTree['finish.coating'].effectiveValue
                  : undefined;
              const faceFinish = override?.finish ??
                (faceTree['finish.coating']?.inheritedFrom === 'FACE' || panelOptions?.['finish.coating']?.state === 'VALUE' ? finishFromOpt : undefined) ??
                stave.spec.finish ?? sp.finish ?? finishFromOpt;
              const grainFromOption =
                faceTree['grain.direction']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
                faceTree['grain.direction']?.enabled
                  ? (faceTree['grain.direction'].effectiveValue as SkinGrainDirection)
                  : undefined;
              const faceGrain: SkinGrainDirection =
                override?.grainDirection ?? (panelOptions?.['grain.direction']?.state === 'VALUE' ? grainFromOption : undefined) ??
                stave.spec.grainDirection ?? grainFromOption ?? 'NONE';
              const faceBookmatch = override?.bookmatchGroup ?? stave.spec.bookmatchGroup;
              const faceGrainSeq = override?.grainSequence ?? stave.spec.grainSequence;

              const optionOutputs = collectOptionOutputs(faceTree, row.partEdges, {
                rowKind: faceTreeInput.rowKind,
                partId: pId,
                faceId: resolvedFaceId,
                widthMm: finishedDims.widthMm,
                heightMm: finishedDims.heightMm,
                thicknessMm: stave.thicknessMm,
                materialId: faceMatId,
              }, { canvas: faceCanvas, treeInput: faceTreeInput });
              rowIssues.push(...optionOutputs.dfmIssues);

              const faceMiterOpt = faceCanvas?.options?.['edge.miter'];
              const faceMiterEntry = faceTree['edge.miter'];
              const explicitMiterOff =
                faceMiterOpt?.state === 'DISABLED' ||
                faceMiterOpt?.state === 'EXPLICIT_ZERO' ||
                (faceMiterOpt?.state === 'VALUE' && !isMiterActive(faceMiterOpt.value)) ||
                (faceMiterEntry !== undefined && !faceMiterEntry.enabled) ||
                (faceMiterEntry?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
                  !isMiterActive(faceMiterEntry?.effectiveValue));

              const hasBevel =
                stave.leftBevelDeg > 0.1 ||
                stave.rightBevelDeg > 0.1 ||
                stave.topBevelDeg > 0.1 ||
                stave.bottomBevelDeg > 0.1;
              const effectiveHasMiter45 = explicitMiterOff ? false : (hasBevel || optionOutputs.hasMiter);
              const baseBevelOps: Record<string, unknown>[] =
                hasBevel && !explicitMiterOff
                  ? [{
                      type: 'MITER_STAVE',
                      leftBevelDeg: stave.leftBevelDeg,
                      rightBevelDeg: stave.rightBevelDeg,
                      bevelOrientation: stave.bevelOrientation,
                      edgeBevelsDeg: stave.edgeBevelsDeg,
                    }]
                  : [];

              const hasHingeCup = override?.hasHingeCup === true ||
                optionOutputs.cncOps.some(op => op.type === 'HINGE_CUP_DRILL');
              const hingeCupDepthMm = hasHingeCup || override?.hingeCupDepthMm !== undefined
                ? (override?.hingeCupDepthMm ?? activeCalc?.drawersAndHardware.hingeCupDepthMm ?? 12.5)
                : 0;

              const hasOverrideCnc = Array.isArray(override?.cncOps) && override.cncOps.length > 0;
              const surfacePlan = solveSurfaceSpec({
                faceId: resolvedFaceId,
                partId: pId,
                panelWidthMm: finishedDims.widthMm,
                panelHeightMm: finishedDims.heightMm,
                panelThicknessMm: stave.thicknessMm,
                minRemainingWebMm: override?.minRemainingWebMm ?? standards.minRemainingWebMm,
                ...(projectToolDiameterMm !== undefined ? { toolDiameterMm: projectToolDiameterMm } : {}),
                bevels: explicitMiterOff
                  ? undefined
                  : {
                      leftDeg: stave.leftBevelDeg,
                      rightDeg: stave.rightBevelDeg,
                      topDeg: stave.topBevelDeg,
                      bottomDeg: stave.bottomBevelDeg,
                    },
                hingeCupDepthMm,
                canvas: faceCanvas,
                surface: effectiveSurface,
                optionCncOps: hasOverrideCnc ? undefined : optionOutputs.cncOps,
                overrideCncOps: hasOverrideCnc
                  ? [
                      ...(explicitMiterOff || override!.cncOps!.some(op => op.type === 'MITER_STAVE')
                        ? []
                        : baseBevelOps),
                      ...override!.cncOps!,
                    ]
                  : undefined,
                explicitBevelInterference: override?.bevelEdgeInterference,
              });
              rowIssues.push(...surfacePlan.issues);
              if (effectiveSurface || faceCanvas) {
                rowSurfaceSummaries.push({
                  studioRowId: row.studioRowId,
                  ...surfacePlan.summary,
                });
              }

              const cncOps = hasOverrideCnc
                ? surfacePlan.cncOps
                : [...baseBevelOps, ...surfacePlan.cncOps];

              const frontGrooveDepthMm = override?.frontGrooveDepthMm ?? surfacePlan.maxFrontDepthMm;
              const requiresCnc =
                (hasBevel && !explicitMiterOff) ||
                cncOps.length > 0 ||
                frontGrooveDepthMm > 0 ||
                override?.hasHingeCup === true ||
                override?.hasPrecisionCncSlot === true ||
                effectiveHasMiter45;

              const groupMeta = groupPlan.staveGroupMap[stave.id]!;
              const faceProfile = override?.routeProfile ?? null;
              const faceProfilePreset = faceProfile ? ROUTE_PROFILES[faceProfile] : null;
              const hasCustomSteps = Boolean(override?.customWorkflowSteps?.length);
              const preserveOrder =
                override?.preserveExplicitOrder ??
                (hasCustomSteps ? true : faceProfilePreset?.preserveExplicitOrder ?? false);

              let staveRoute: Route;
              if (hasCustomSteps) {
                const customRes = validateAndNormalizeCustomWorkflowSteps({
                  customWorkflowSteps: override!.customWorkflowSteps!,
                  preserveExplicitOrder: preserveOrder,
                  coating: faceFinish,
                  miterTiming: groupMeta.miterTiming,
                  profile: faceProfile,
                  hasEdgeBanding: hasActiveEdgeBand(edgeBandsMm),
                  requiresCnc,
                  hasMiter: false,
                  partId: pId,
                });
                rowIssues.push(...customRes.issues);
                staveRoute = customRes.route;
              } else {
                const defaultFaceStations: Station[] = faceProfilePreset
                  ? [...faceProfilePreset.stations]
                  : requiresCnc
                    ? ['SAW', 'CNC', 'ASSM']
                    : ['SAW', 'ASSM'];
                const baseStations: Station[] = Array.from(new Set([
                  ...defaultFaceStations,
                  ...optionOutputs.routeStations,
                  ...(faceFinish && faceFinish.toUpperCase().includes('VENEER')
                    ? (['VENEER_PRESS'] as const)
                    : []),
                ]));
                staveRoute = buildSequencedRoute(
                  {
                    stations: baseStations,
                    profile: faceProfile,
                    preserveExplicitOrder: preserveOrder,
                    coating: faceFinish,
                    miterTiming: groupMeta.miterTiming,
                    hasEdgeBanding: hasActiveEdgeBand(edgeBandsMm),
                    requiresCnc,
                    hasMiter: effectiveHasMiter45,
                    partId: pId,
                  },
                  rowIssues,
                );
              }

              if (surfacePlan.innerFrame && surfacePlan.status !== 'BLOCKED') {
                rowCanvases.push({
                  faceId: resolvedFaceId,
                  faceWidthMm: surfacePlan.panelWidthMm,
                  faceHeightMm: surfacePlan.panelHeightMm,
                  innerFrame: surfacePlan.innerFrame,
                  dividers: surfacePlan.dividers,
                  zones: surfacePlan.zones,
                  ...(surfacePlan.datumAlign ? { datumAlign: surfacePlan.datumAlign } : {}),
                  partId: pId,
                  studioRowId: row.studioRowId,
                  materialId: faceMatId,
                  ...(faceFinish ? { finish: faceFinish } : {}),
                  grainDirection: faceGrain,
                  ...(faceBookmatch ? { bookmatchGroup: faceBookmatch } : {}),
                  ...(faceGrainSeq !== undefined ? { grainSequence: faceGrainSeq } : {}),
                  cncOps,
                  route: staveRoute,
                });
              }

              appendSurfaceParts(surfacePlan, `stave-${stave.id}`, resolvedFaceId,
                stave.thicknessMm, faceMatId, faceMatType, faceGrain, faceFinish, panelQuantity);

              const effThickness: Thickness = override?.thickness ?? {
                measurementStatus: 'NOMINAL_ONLY',
                nominalThicknessMm: stave.thicknessMm,
                measuredThicknessMm: null,
              };

              rowMetrics.push(
                buildCrossSectionMetrics({
                  partId: pId,
                  faceId: resolvedFaceId,
                  nominalThicknessMm: effThickness.nominalThicknessMm ?? stave.thicknessMm,
                  measuredThicknessMm: effThickness.measuredThicknessMm,
                  frontGrooveDepthMm,
                  hingeCupDepthMm,
                  slotClearanceMm: standards.slotClearanceMm,
                  maxPositiveHeightMm: surfacePlan.maxFrontProtrusionMm,
                  maxBackPositiveHeightMm: surfacePlan.maxBackProtrusionMm,
                  maxBackDepthMm: surfacePlan.maxBackDepthMm,
                }),
              );

              const isMonolithicChild = groupMeta.integrityMode === 'MONOLITHIC_BLANK';
              dfmParts.push({
                partId: pId,
                cutDims,
                materialId: faceMatId,
                ...(isMonolithicChild ? {} : { sheetId, cncBedId }),
                requiresCnc,
                grainLocked: faceGrain !== 'NONE',
                thicknessMm: stave.thicknessMm,
                frontGrooveDepthMm: frontGrooveDepthMm > 0 ? frontGrooveDepthMm : override?.frontGrooveDepthMm,
                hingeCupDepthMm: hasHingeCup ? hingeCupDepthMm : override?.hingeCupDepthMm,
                hasHingeCup,
                minRemainingWebMm: override?.minRemainingWebMm,
                bevelEdgeInterference: override?.bevelEdgeInterference,
                hasPrecisionCncSlot: override?.hasPrecisionCncSlot,
                requireCaliperVerified: override?.requireCaliperVerified,
                thickness: effThickness,
              });

              resolvedStaveExtras.set(stave.id, {
                edgeBandsMm,
                quantity: panelQuantity,
                pId,
                edgeBevelsDeg: explicitMiterOff ? {} : stave.edgeBevelsDeg,
                route: staveRoute,
                finishedDims,
                cutDims,
                rawCutDims: { widthMm: stave.rawCutWidthMm, heightMm: stave.heightMm },
                materialId: faceMatId,
                materialType: faceMatType,
                role,
                grain: faceGrain,
                ...(faceFinish ? { finish: faceFinish } : {}),
                ...(faceBookmatch ? { bookmatchGroup: faceBookmatch } : {}),
                ...(faceGrainSeq !== undefined ? { grainSequence: faceGrainSeq } : {}),
                cncOps,
                requiresCnc,
                hasMiter45: effectiveHasMiter45,
                faceId: resolvedFaceId,
                label: override?.panelLabel ?? stave.label,
              });

              blankStaveInputs.push({
                staveId: stave.id,
                partKey: `stave-${stave.partKey}`,
                ...(stave.label ? { label: stave.label } : {}),
                index: stave.index,
                finishedWidthMm: stave.finishedWidthMm,
                rawCutWidthMm: stave.rawCutWidthMm,
                cutWidthWithOversizeMm: cutDims.widthMm,
                heightMm: stave.heightMm,
                thicknessMm: stave.thicknessMm,
                materialId: faceMatId,
                materialType: faceMatType,
                materialRole: role,
                grainDirection: faceGrain,
                ...(faceFinish ? { finish: faceFinish } : {}),
                assemblyGroupId: groupMeta.assemblyGroupId,
                integrityMode: groupMeta.integrityMode,
                miterTiming: groupMeta.miterTiming,
                leftBevelDeg: stave.leftBevelDeg,
                rightBevelDeg: stave.rightBevelDeg,
                cncOps,
                requiresCnc,
                hasMiter45: effectiveHasMiter45,
              });
            }

            // Plan 3-layer ManufacturingBlanks & FinishedPieces
            const blankPlan = planManufacturingBlanks({
              staves: blankStaveInputs,
              groups: groupPlan.groups,
              sawKerfMm: standards.sawKerfMm ?? 3.2,
              pressOversizePerSideMm: resolvedPressOversize ?? standards.pressOversizePerSideMm ?? 0,
              cncTrimOversizePerSideMm: resolvedCncTrimOversize ?? standards.cncTrimOversizePerSideMm ?? 0,
            });
            rowIssues.push(...blankPlan.issues);

            for (const mb of blankPlan.manufacturingBlanks) {
              rowManufacturingBlanks.push({
                studioRowId: row.studioRowId,
                blankId: mb.blankId,
                partKey: mb.partKey,
                assemblyGroupId: mb.assemblyGroupId,
                integrityMode: mb.integrityMode,
                miterTiming: mb.miterTiming,
                splitStage: mb.splitStage,
                isMonolithic: mb.isMonolithic,
                childStaveIds: mb.childStaveIds,
                materialId: mb.materialId,
                thicknessMm: mb.thicknessMm,
                finishedDims: mb.finishedDims,
                cutDims: mb.cutDims,
                sheetNestable: true,
                materialCostExempt: false,
              });
            }

            for (const fp of blankPlan.finishedPieces) {
              rowFinishedPieces.push({
                studioRowId: row.studioRowId,
                pieceId: fp.pieceId,
                staveId: fp.staveId,
                partKey: fp.partKey,
                parentBlankId: fp.parentBlankId,
                assemblyGroupId: fp.assemblyGroupId,
                integrityMode: fp.integrityMode,
                miterTiming: fp.miterTiming,
                splitStage: fp.splitStage,
                finishedDims: fp.finishedDims,
                cutDims: fp.cutDims,
                sheetNestable: false,
                materialCostExempt: true,
              });
            }

            // Emit BOM + logicalPieces + bindings:
            // 1) Monolithic blanks emit ONE nestable COMPONENT (parent blank) + child FinishedPiece BOM entries (materialCostExempt: true)
            const emittedMonolithicBlanks = new Set<string>();
            for (const mb of blankPlan.manufacturingBlanks) {
              if (!mb.isMonolithic) continue;
              emittedMonolithicBlanks.add(mb.blankId);
              const blankPartId = partId(orderId, row.studioRowId, mb.blankId);
              const blankRoute = buildSequencedRoute(
                {
                  stations: ['SAW', ...(mb.finish && mb.finish.toUpperCase().includes('VENEER') ? (['VENEER_PRESS'] as const) : []), 'CNC', ...(mb.hasMiter45 ? (['MITER'] as const) : []), 'ASSM', 'QC_PACK'],
                  profile: null,
                  preserveExplicitOrder: false,
                  coating: mb.finish,
                  miterTiming: mb.miterTiming,
                  hasEdgeBanding: false,
                  requiresCnc: mb.requiresCnc,
                  hasMiter: mb.hasMiter45,
                  partId: blankPartId,
                },
                rowIssues,
              );
              rowBom.push({
                studioRowId: row.studioRowId,
                partId: blankPartId,
                partKey: mb.partKey,
                partName: mb.label,
                partKind: 'COMPONENT',
                bomKind: 'SHEET_PART',
                materialRole: mb.materialRole,
                sheetNestable: true,
                materialCostExempt: false,
                finishedDims: mb.finishedDims,
                cutDims: mb.cutDims,
                rawCutDims: mb.rawCutDims,
                thicknessMm: mb.thicknessMm,
                quantity: colCount,
                materialId: mb.materialId,
                materialType: mb.materialType,
                grainDirection: mb.grainDirection,
                edgeBandsMm: {},
                route: blankRoute,
                requiresCnc: mb.requiresCnc,
                hasMiter45: mb.hasMiter45,
                cncOps: mb.cncOps,
                cncOpsCanonicalHash: computeCncOpsCanonicalHash(mb.cncOps),
                ...(mb.finish ? { finish: mb.finish } : {}),
                assemblyGroupId: mb.assemblyGroupId,
                integrityMode: mb.integrityMode,
                miterTiming: mb.miterTiming,
                blankId: mb.blankId,
                splitStage: mb.splitStage,
              });
              dfmParts.push({
                partId: blankPartId,
                cutDims: mb.cutDims,
                materialId: mb.materialId,
                sheetId,
                cncBedId,
                requiresCnc: mb.requiresCnc,
                grainLocked: mb.grainDirection !== 'NONE',
                thicknessMm: mb.thicknessMm,
              });
              for (let colIdx = 0; colIdx < colCount; colIdx++) {
                rowPieces.push({
                  pieceInstanceId: pieceInstanceId(blankPartId, String(colIdx + 1)),
                  partId: blankPartId,
                  studioRowId: row.studioRowId,
                  pieceIndex: colIdx + 1,
                });
              }
            }

            for (const stave of solvedChain.staves) {
              const ex = resolvedStaveExtras.get(stave.id);
              if (!ex) continue;
              const groupMeta = groupPlan.staveGroupMap[stave.id]!;
              const fp = blankPlan.finishedPieces.find(f => f.staveId === stave.id);
              const isMonolithicChild = groupMeta.integrityMode === 'MONOLITHIC_BLANK';

              rowBom.push({
                studioRowId: row.studioRowId,
                partId: ex.pId,
                partKey: `stave-${stave.partKey}`,
                partName: ex.label ?? `لت ستون ${ex.faceId}`,
                partKind: 'COMPONENT',
                bomKind: 'SHEET_PART',
                materialRole: ex.role,
                sheetNestable: !isMonolithicChild,
                materialCostExempt: isMonolithicChild,
                finishedDims: ex.finishedDims,
                cutDims: ex.cutDims,
                rawCutDims: ex.rawCutDims,
                thicknessMm: stave.thicknessMm,
                quantity: ex.quantity,
                materialId: ex.materialId,
                materialType: ex.materialType,
                grainDirection: ex.grain,
                edgeBandsMm: ex.edgeBandsMm,
                edgeBevelsDeg: ex.edgeBevelsDeg,
                route: ex.route,
                requiresCnc: ex.requiresCnc,
                hasMiter45: ex.hasMiter45,
                cncOps: ex.cncOps,
                cncOpsCanonicalHash: computeCncOpsCanonicalHash(ex.cncOps),
                faceId: ex.faceId,
                ...(ex.finish ? { finish: ex.finish } : {}),
                ...(ex.bookmatchGroup ? { bookmatchGroup: ex.bookmatchGroup } : {}),
                ...(ex.grainSequence !== undefined ? { grainSequence: ex.grainSequence } : {}),
                assemblyGroupId: groupMeta.assemblyGroupId,
                integrityMode: groupMeta.integrityMode,
                miterTiming: groupMeta.miterTiming,
                ...(fp ? { parentBlankId: fp.parentBlankId, splitStage: fp.splitStage } : {}),
              });

              stavePartIds.push(ex.pId);
              staveGrainDirections.push(ex.grain);
              staveRoles.push(ex.role);

              // Bind ONLY when part of a SUB_ASSEMBLY (non-explicit legacy mode, or CONNECTED_TO_END group)
              const boundParentInfo = !groupPlan.usesExplicitGroups
                ? { partId: subPartId, pieceIds: subPieceIds }
                : groupMeta.assemblyGroupId && groupMeta.integrityMode === 'CONNECTED_TO_END'
                  ? groupSubPartByGroupId.get(groupMeta.assemblyGroupId)
                  : undefined;

              for (let colIdx = 0; colIdx < colCount; colIdx++) {
                const childInstId = pieceInstanceId(ex.pId, String(colIdx + 1));
                stavePieceIdsByCol[colIdx]!.push(childInstId);
                if (isMonolithicChild) continue;
                if (boundParentInfo) {
                  const parentPieceInst = boundParentInfo.pieceIds[colIdx]!;
                  const slotId = `col-${colIdx + 1}-${stave.partKey}`;
                  const binding: AssemblyBinding =
                    bindingMode === 'STRICT_SLOT_BINDING'
                      ? { mode: 'STRICT_SLOT_BINDING', parentPieceId: parentPieceInst, slotId }
                      : { mode: 'DYNAMIC_POOL_BINDING', poolId: `pool-${orderId}-${row.studioRowId}`, parentPieceId: parentPieceInst };
                  rowPieces.push({
                    pieceInstanceId: childInstId,
                    partId: ex.pId,
                    studioRowId: row.studioRowId,
                    pieceIndex: colIdx + 1,
                    binding,
                  });
                  rowBindings.push({
                    parentPartId: boundParentInfo.partId,
                    parentPieceInstanceId: parentPieceInst,
                    childPartId: ex.pId,
                    childPieceInstanceId: childInstId,
                    bindingMode,
                    slotId: bindingMode === 'STRICT_SLOT_BINDING' ? slotId : null,
                  });
                } else {
                  rowPieces.push({
                    pieceInstanceId: childInstId,
                    partId: ex.pId,
                    studioRowId: row.studioRowId,
                    pieceIndex: colIdx + 1,
                  });
                }
              }
            }

            const bhParentInfo = groupSubPartByGroupId.size > 0
              ? Array.from(groupSubPartByGroupId.values())[0]!
              : { partId: subPartId, pieceIds: subPieceIds };
            const snapshotPlates: ColumnGeometrySnapshot['bulkheads'] = [];
            const chainPerEdgeThicknesses =
              solvedChain.outerVertices.length === solvedChain.staves.length
                ? solvedChain.staves.map(s => s.thicknessMm)
                : undefined;
            const resolvedPlates = compileColumnPlatesForRow({
              orderId,
              row,
              colCount,
              bindingMode,
              subPartId,
              parentPartId: bhParentInfo.partId,
              parentPieceIds: bhParentInfo.pieceIds,
              sheetId,
              cncBedId,
              prep: platesPrep,
              outerVertices: solvedChain.outerVertices,
              innerVertices: solvedChain.innerVertices,
              staveThicknessesPerEdge: chainPerEdgeThicknesses,
              solverBulkheads: solvedChain.bulkheads,
              rowIssues,
              rowBom,
              rowPieces,
              rowBindings,
              dfmParts,
              rowCanvases,
              snapshotBulkheadsOut: snapshotPlates,
            });

            rowCols.push({
              partId: subPartId,
              kind: 'COMPOSITE_STRIPS',
              heightMm: effectiveColHeightMm,
              ...(platesPrep.platesConfig ? {
                heightMode: platesPrep.heightPlan.heightMode,
                staveBottomYMm: platesPrep.heightPlan.staveBottomYMm,
              } : {}),
              outerVertices: solvedChain.outerVertices,
              innerVertices: solvedChain.innerVertices,
              edges: solvedChain.edges,
              bulkheads: snapshotPlates,
            });

            if (stavePartIds.length === solvedChain.staves.length) {
              const placementSubPartId = bhParentInfo.partId;
              const placementSubPieceIds = bhParentInfo.pieceIds.length === colCount
                ? bhParentInfo.pieceIds
                : Array.from({ length: colCount }, (_, c) => pieceInstanceId(placementSubPartId, `col-${c + 1}`));
              rowPlacements3D = buildColumnChainPlacements3D({
                studioRowId: row.studioRowId,
                subPartId: placementSubPartId,
                subPieceIds: placementSubPieceIds,
                solvedChain,
                stavePartIds,
                stavePieceIdsByCol,
                staveGrainDirections,
                staveRoles,
                resolvedPlates,
                totalHeightMm: effectiveColHeightMm,
                staveBottomYMm: platesPrep.heightPlan.staveBottomYMm,
                defaultThicknessMm: platesPrep.defaultBulkheadThicknessMm,
                ...(solvedChain.axisOrientation ? { axisOrientation: solvedChain.axisOrientation } : {}),
              });
            }
          }

          const couplings = parseSlotCouplingsForRow(
            sp.slotCouplings,
            subPartId,
            subMaterialId,
            standards.slotClearanceMm,
          );
          rowSlotCouplingRecords.push(...couplings.records);
          rowSlotCouplings.push(...couplings.records);
          rowIssues.push(...couplings.issues);
        }
      } else {
        const solvedCol = platesPrep.adjustedColSpec.kind === 'COMPOSITE_STRIPS'
          ? solveCompositeColumn(platesPrep.adjustedColSpec as unknown as Extract<ColumnSpec, { kind: 'COMPOSITE_STRIPS' }>, {
              columnCount: colCount,
              bulkheadSpacingMm: standards.bulkheadSpacingMm,
              bulkheadClearanceMm: standards.bulkheadClearanceMm,
            })
          : solvePolygonColumn(platesPrep.adjustedColSpec as unknown as Exclude<ColumnSpec, { kind: 'COMPOSITE_STRIPS' }>, {
              bulkheadSpacingMm: standards.bulkheadSpacingMm,
              bulkheadClearanceMm: standards.bulkheadClearanceMm,
              bulkheadThicknessMm: platesPrep.defaultBulkheadThicknessMm,
            });

      if (solvedCol.status === 'BLOCKED') {
        rowIssues.push(...solvedCol.issues);
      } else {
        rowIssues.push(...solvedCol.issues);
        const effectiveColHeightMm = platesPrep.heightPlan.effectiveTotalHeightMm;
        const defaultAssmRoute: Station[] = sp.assemblyRoute?.length
          ? sp.assemblyRoute
          : ['ASSM', 'VENEER_PRESS', 'TRIM', 'QC_PACK'];
        const subRoute = buildSequencedRoute(
          {
            stations: defaultAssmRoute,
            profile: null,
            preserveExplicitOrder: sp.preserveExplicitOrder ?? Boolean(sp.assemblyRoute?.length),
            coating: sp.finish,
            miterTiming: sp.miterTiming,
            hasEdgeBanding: false,
            requiresCnc: false,
            partId: subPartId,
          },
          rowIssues,
        );
        const subPieceIds: string[] = [];

        if (solvedCol.kind === 'COMPOSITE_STRIPS') {
          const compositeSpec = platesPrep.adjustedColSpec as unknown as CompositeColumn;
          const stripById = new Map(compositeSpec.strips.map(s => [s.id, s]));

          const subWCheck = validatePositiveCutDimensionMm(
            solvedCol.boundingDims?.widthMm ?? solvedCol.bomParts[0]?.widthMm ?? 0,
            'widthMm',
            subPartId,
          );
          const subHCheck = validatePositiveCutDimensionMm(effectiveColHeightMm, 'heightMm', subPartId);
          if (!subWCheck.ok || !subHCheck.ok) {
            if (!subWCheck.ok) rowIssues.push(subWCheck.issue);
            if (!subHCheck.ok) rowIssues.push(subHCheck.issue);
          } else {
            const subDims: Dimensions = { widthMm: subWCheck.valueMm, heightMm: subHCheck.valueMm };
            rowBom.push({
              studioRowId: row.studioRowId,
              partId: subPartId,
              partKey: 'subassembly',
              partName: row.label ?? `ستون مونتاژشده (${row.studioRowId})`,
              partKind: 'SUB_ASSEMBLY',
              materialRole: 'VISIBLE_FACADE',
              sheetNestable: false,
              materialCostExempt: true,
              finishedDims: subDims,
              cutDims: subDims,
              rawCutDims: {
                widthMm: solvedCol.boundingDims?.widthMm ?? solvedCol.bomParts[0]?.widthMm ?? subDims.widthMm,
                heightMm: effectiveColHeightMm,
              },
              thicknessMm: solvedCol.bomParts[0]?.thicknessMm ?? defaultThicknessMm,
              quantity: colCount,
              materialId,
              materialType,
              grainDirection: 'NONE',
              edgeBandsMm: {},
              route: subRoute,
              requiresCnc: false,
              hasMiter45: false,
              cncOps: [],
            });

            for (let colIdx = 0; colIdx < colCount; colIdx++) {
              const pInstId = pieceInstanceId(subPartId, `col-${colIdx + 1}`);
              subPieceIds.push(pInstId);
              rowPieces.push({
                pieceInstanceId: pInstId,
                partId: subPartId,
                studioRowId: row.studioRowId,
                pieceIndex: colIdx + 1,
              });
            }

            const stripBomByKey = new Map<string, CanonicalBomItem>();
            const stripPartIds = new Map<string, string>();
            const stripRoles = new Map<string, MaterialRole>();
            const stripGrainDirections = new Map<string, SkinGrainDirection>();

            for (let bIdx = 0; bIdx < solvedCol.bomParts.length; bIdx++) {
              const bom = solvedCol.bomParts[bIdx]!;
              const stripDef = stripById.get(bom.stripId);
              const override = resolveFaceOverride(sp.faceOverrides, [
                bom.partKey,
                bom.stripId,
                `F${bIdx + 1}`,
                `face-${bIdx}`,
                String(bIdx),
              ]);
              const resolvedFaceId = override?.faceId ?? bom.partKey;
              const effectiveFaceRole: ColumnFaceRole =
                override?.role ?? bom.role;
              const role: MaterialRole =
                effectiveFaceRole === 'HIDDEN_WALL' ? 'HIDDEN_SUBSTRUCTURE' : 'VISIBLE_FACADE';
              const pId = partId(orderId, row.studioRowId, `strip-${bom.partKey}`);
              const faceCanvas = override?.canvas ?? stripDef?.canvas;
              const faceTreeInput: OptionTreeInput = {
                rowKind: row.kind,
                workshopStandards: standards,
                projectDefaults: { ...defaults, options: scopedProjOpts },
                rowOptions: row.options,
                partEdges: row.partEdges,
                faceOptions: faceCanvas?.options,
                faceEdges: faceCanvas?.faceEdges,
              };
              const faceTree = faceCanvas
                ? resolveOptionTree(faceTreeInput)
                : resolvedRowOptionTree;
              rowIssues.push(...collectCanvasTreeOptionsIssues(faceCanvas, row.kind, pId, faceTree, faceTreeInput));

              const wCheck = validatePositiveCutDimensionMm(bom.widthMm, 'widthMm', pId);
              const hCheck = validatePositiveCutDimensionMm(bom.heightMm, 'heightMm', pId);
              if (!wCheck.ok || !hCheck.ok) {
                if (!wCheck.ok) rowIssues.push(wCheck.issue);
                if (!hCheck.ok) rowIssues.push(hCheck.issue);
                continue;
              }
              const cutDims: Dimensions = { widthMm: wCheck.valueMm, heightMm: hCheck.valueMm };
              const faceMatId =
                override?.materialId ?? (role === 'HIDDEN_SUBSTRUCTURE' ? subMaterialId : materialId);
              const faceMatType =
                override?.materialType ?? (role === 'HIDDEN_SUBSTRUCTURE' ? subMaterialType : materialType);
              const finishFromOpt =
                faceTree['finish.coating']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
                faceTree['finish.coating']?.enabled &&
                typeof faceTree['finish.coating'].effectiveValue === 'string'
                  ? faceTree['finish.coating'].effectiveValue
                  : undefined;
              const faceFinish = override?.finish ??
                (faceTree['finish.coating']?.inheritedFrom === 'FACE' ? finishFromOpt : undefined) ??
                sp.finish ?? finishFromOpt;
              const grainFromOption =
                faceTree['grain.direction']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
                faceTree['grain.direction']?.enabled
                  ? (faceTree['grain.direction'].effectiveValue as SkinGrainDirection)
                  : undefined;
              const faceGrain: SkinGrainDirection = override?.grainDirection ?? grainFromOption ?? 'NONE';
              const faceBookmatch = override?.bookmatchGroup ?? bom.bookmatchGroup;
              const faceGrainSeq = override?.grainSequence ?? bom.grainSequence;

              let solvedCanvas: ReturnType<typeof solveFaceCanvas> | null = null;
              let resolvedZonesInfo: { nonFlatZones: SolvedFaceZone[]; maxDepthMm: number } = {
                nonFlatZones: [],
                maxDepthMm: 0,
              };
              if (faceCanvas) {
                solvedCanvas = solveFaceCanvas(faceCanvas, cutDims);
                if (solvedCanvas.status === 'BLOCKED') {
                  rowIssues.push(
                    ...solvedCanvas.issues.map(iss => ({
                      ...iss,
                      anchor: { ...iss.anchor, partId: pId, faceId: resolvedFaceId },
                    })),
                  );
                } else {
                  rowIssues.push(...solvedCanvas.issues);
                  resolvedZonesInfo = collectZoneLeavesAndMaxDepth(solvedCanvas.zones);
                }
              }

              const optionOutputs = collectOptionOutputs(faceTree, row.partEdges, {
                rowKind: row.kind,
                partId: pId,
                faceId: resolvedFaceId,
                widthMm: cutDims.widthMm,
                heightMm: cutDims.heightMm,
                thicknessMm: bom.thicknessMm,
                materialId: faceMatId,
              }, { canvas: faceCanvas, treeInput: faceTreeInput });
              rowIssues.push(...optionOutputs.dfmIssues);

              const faceMiterOpt = faceCanvas?.options?.['edge.miter'];
              const faceMiterEntry = faceTree['edge.miter'];
              const explicitMiterOff =
                faceMiterOpt?.state === 'DISABLED' ||
                faceMiterOpt?.state === 'EXPLICIT_ZERO' ||
                (faceMiterOpt?.state === 'VALUE' && !isMiterActive(faceMiterOpt.value)) ||
                (faceMiterEntry !== undefined && !faceMiterEntry.enabled) ||
                (faceMiterEntry?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
                  !isMiterActive(faceMiterEntry?.effectiveValue));

              const bevelValues = Object.values(bom.edgeBevelsDeg).filter(
                (v): v is number => typeof v === 'number' && Math.abs(v) > 0.1,
              );
              const hasBevel = bevelValues.length > 0;
              const effectiveHasMiter45 = explicitMiterOff ? false : (hasBevel || optionOutputs.hasMiter);
              const baseBevelOps: Record<string, unknown>[] =
                hasBevel && !explicitMiterOff
                  ? [{ type: 'EDGE_BEVEL', edgeBevelsDeg: bom.edgeBevelsDeg }]
                  : [];
              const zoneOps: Record<string, unknown>[] = resolvedZonesInfo.nonFlatZones.map(z => ({
                type: 'FACE_ZONE',
                zoneId: z.id,
                profile: z.profile,
                xMm: z.xMm,
                yMm: z.yMm,
                widthMm: z.widthMm,
                heightMm: z.heightMm,
                ...(z.depthMm !== undefined ? { depthMm: z.depthMm } : {}),
              }));
              const cncOps =
                Array.isArray(override?.cncOps) && override.cncOps.length > 0
                  ? [
                      ...(explicitMiterOff || override.cncOps.some(op => op.type === 'EDGE_BEVEL')
                        ? []
                        : baseBevelOps),
                      ...override.cncOps,
                    ]
                  : [...baseBevelOps, ...zoneOps, ...optionOutputs.cncOps];

              const frontGrooveDepthMm = override?.frontGrooveDepthMm ?? resolvedZonesInfo.maxDepthMm;
              const requiresCnc =
                (hasBevel && !explicitMiterOff) ||
                cncOps.length > 0 ||
                frontGrooveDepthMm > 0 ||
                override?.hasHingeCup === true ||
                override?.hasPrecisionCncSlot === true ||
                effectiveHasMiter45;

              const faceProfile = override?.routeProfile ?? null;
              const faceProfilePreset = faceProfile ? ROUTE_PROFILES[faceProfile] : null;
              const hasCustomSteps = Boolean(override?.customWorkflowSteps?.length);
              const defaultFaceStations: Station[] = hasCustomSteps
                ? override!.customWorkflowSteps!
                : faceProfilePreset
                  ? [...faceProfilePreset.stations]
                  : requiresCnc
                    ? ['SAW', 'CNC', 'ASSM']
                    : ['SAW', 'ASSM'];
              const baseStations: Station[] = hasCustomSteps
                ? defaultFaceStations
                : Array.from(new Set([
                    ...defaultFaceStations,
                    ...optionOutputs.routeStations,
                    ...(faceFinish && faceFinish.toUpperCase().includes('VENEER')
                      ? (['VENEER_PRESS'] as const)
                      : []),
                  ]));
              const preserveOrder =
                override?.preserveExplicitOrder ??
                (hasCustomSteps ? true : faceProfilePreset?.preserveExplicitOrder ?? false);

              const route = buildSequencedRoute(
                {
                  stations: baseStations,
                  profile: faceProfile,
                  preserveExplicitOrder: preserveOrder,
                  coating: faceFinish,
                  miterTiming: override?.miterTiming ?? sp.miterTiming,
                  hasEdgeBanding: false,
                  requiresCnc,
                  hasMiter: hasCustomSteps ? false : effectiveHasMiter45,
                  partId: pId,
                },
                rowIssues,
              );

              if (solvedCanvas && solvedCanvas.status !== 'BLOCKED') {
                rowCanvases.push({
                  faceId: override?.faceId ?? solvedCanvas.faceId,
                  faceWidthMm: solvedCanvas.faceWidthMm,
                  faceHeightMm: solvedCanvas.faceHeightMm,
                  innerFrame: solvedCanvas.innerFrame,
                  dividers: solvedCanvas.dividers,
                  zones: solvedCanvas.zones,
                  ...(solvedCanvas.datumAlign ? { datumAlign: solvedCanvas.datumAlign } : {}),
                  partId: pId,
                  studioRowId: row.studioRowId,
                  materialId: faceMatId,
                  ...(faceFinish ? { finish: faceFinish } : {}),
                  grainDirection: faceGrain,
                  ...(faceBookmatch ? { bookmatchGroup: faceBookmatch } : {}),
                  ...(faceGrainSeq !== undefined ? { grainSequence: faceGrainSeq } : {}),
                  cncOps,
                  route,
                });
              }

              const item: CanonicalBomItem = {
                studioRowId: row.studioRowId,
                partId: pId,
                partKey: `strip-${bom.partKey}`,
                partName: `ستون — ${bom.stripId}`,
                partKind: 'COMPONENT',
                materialRole: role,
                sheetNestable: true,
                materialCostExempt: false,
                finishedDims: cutDims,
                cutDims,
                rawCutDims: { widthMm: bom.widthMm, heightMm: bom.heightMm },
                thicknessMm: bom.thicknessMm,
                quantity: bom.quantity * colCount,
                materialId: faceMatId,
                materialType: faceMatType,
                grainDirection: faceGrain,
                edgeBandsMm: {},
                route,
                requiresCnc,
                hasMiter45: effectiveHasMiter45,
                cncOps,
                faceId: resolvedFaceId,
                ...(faceFinish ? { finish: faceFinish } : {}),
                ...(faceBookmatch ? { bookmatchGroup: faceBookmatch } : {}),
                ...(faceGrainSeq !== undefined ? { grainSequence: faceGrainSeq } : {}),
              };
              rowBom.push(item);
              stripBomByKey.set(bom.partKey, item);
              if (!stripBomByKey.has(bom.stripId)) {
                stripBomByKey.set(bom.stripId, item);
              }
              stripPartIds.set(bom.partKey, pId);
              if (!stripPartIds.has(bom.stripId)) {
                stripPartIds.set(bom.stripId, pId);
              }
              stripRoles.set(bom.partKey, role);
              stripRoles.set(bom.stripId, role);
              stripGrainDirections.set(bom.partKey, faceGrain);
              stripGrainDirections.set(bom.stripId, faceGrain);

              const bevelInterference = hasBevelEdgeInterference({
                thicknessMm: bom.thicknessMm,
                leftBevelDeg: bom.edgeBevelsDeg.L1 ?? 0,
                rightBevelDeg: bom.edgeBevelsDeg.L2 ?? 0,
                faceWidthMm: cutDims.widthMm,
                nonFlatZones: resolvedZonesInfo.nonFlatZones,
                frontGrooveDepthMm,
                explicitInterference: override?.bevelEdgeInterference,
              });

              const effThickness: Thickness = override?.thickness ?? {
                measurementStatus: 'NOMINAL_ONLY',
                nominalThicknessMm: bom.thicknessMm,
                measuredThicknessMm: null,
              };
              const hingeCupDepthMm =
                override?.hasHingeCup || override?.hingeCupDepthMm !== undefined
                  ? (override.hingeCupDepthMm ?? 12.5)
                  : 0;

              rowMetrics.push(
                buildCrossSectionMetrics({
                  partId: pId,
                  faceId: resolvedFaceId,
                  nominalThicknessMm: effThickness.nominalThicknessMm ?? bom.thicknessMm,
                  measuredThicknessMm: effThickness.measuredThicknessMm,
                  frontGrooveDepthMm,
                  hingeCupDepthMm,
                  slotClearanceMm: standards.slotClearanceMm,
                }),
              );

              dfmParts.push({
                partId: pId,
                cutDims,
                materialId: faceMatId,
                sheetId,
                cncBedId,
                requiresCnc,
                grainLocked: faceGrain !== 'NONE',
                thicknessMm: bom.thicknessMm,
                frontGrooveDepthMm: frontGrooveDepthMm > 0 ? frontGrooveDepthMm : override?.frontGrooveDepthMm,
                hingeCupDepthMm: override?.hingeCupDepthMm,
                hasHingeCup: override?.hasHingeCup,
                minRemainingWebMm: override?.minRemainingWebMm,
                bevelEdgeInterference: bevelInterference,
                hasPrecisionCncSlot: override?.hasPrecisionCncSlot,
                requireCaliperVerified: override?.requireCaliperVerified,
                thickness: effThickness,
              });
            }

            const stripPieceIdsByCol: Map<string, string[]>[] = Array.from(
              { length: colCount },
              () => new Map<string, string[]>(),
            );
            const cursorByPartKey = new Map<string, number>();
            for (const cp of solvedCol.componentPieces) {
              const bomItem = stripBomByKey.get(cp.partKey) ?? stripBomByKey.get(cp.stripId);
              if (!bomItem) continue;
              const cursorKey = bomItem.partId;
              const nextIdx = (cursorByPartKey.get(cursorKey) ?? 0) + 1;
              cursorByPartKey.set(cursorKey, nextIdx);
              const parentPieceInst = subPieceIds[cp.columnIndex]!;
              const slotId = `col-${cp.columnIndex + 1}-${cp.partKey}`;
              const childInstId = pieceInstanceId(bomItem.partId, String(nextIdx));
              const binding: AssemblyBinding =
                bindingMode === 'STRICT_SLOT_BINDING'
                  ? { mode: 'STRICT_SLOT_BINDING', parentPieceId: parentPieceInst, slotId }
                  : { mode: 'DYNAMIC_POOL_BINDING', poolId: `pool-${orderId}-${row.studioRowId}`, parentPieceId: parentPieceInst };
              rowPieces.push({
                pieceInstanceId: childInstId,
                partId: bomItem.partId,
                studioRowId: row.studioRowId,
                pieceIndex: nextIdx,
                binding,
              });
              rowBindings.push({
                parentPartId: subPartId,
                parentPieceInstanceId: parentPieceInst,
                childPartId: bomItem.partId,
                childPieceInstanceId: childInstId,
                bindingMode,
                slotId: bindingMode === 'STRICT_SLOT_BINDING' ? slotId : null,
              });

              const colMap = stripPieceIdsByCol[cp.columnIndex]!;
              const byPartKey = colMap.get(cp.partKey) ?? [];
              byPartKey.push(childInstId);
              colMap.set(cp.partKey, byPartKey);
              if (cp.partKey !== cp.stripId) {
                const byStripId = colMap.get(cp.stripId) ?? [];
                byStripId.push(childInstId);
                colMap.set(cp.stripId, byStripId);
              }
            }

            const snapshotPlates: ColumnGeometrySnapshot['bulkheads'] = [];
            const fallbackCompW = solvedCol.boundingDims?.widthMm ?? solvedCol.bulkheads[0]?.widthMm ?? 0;
            const fallbackCompD = solvedCol.boundingDims?.depthMm ?? solvedCol.bulkheads[0]?.depthMm ?? 0;
            const compOuterVerts =
              solvedCol.outerVertices && solvedCol.outerVertices.length >= 3
                ? solvedCol.outerVertices
                : fallbackCompW > 0 && fallbackCompD > 0
                  ? [
                      { xMm: -fallbackCompW / 2, yMm: -fallbackCompD / 2 },
                      { xMm: fallbackCompW / 2, yMm: -fallbackCompD / 2 },
                      { xMm: fallbackCompW / 2, yMm: fallbackCompD / 2 },
                      { xMm: -fallbackCompW / 2, yMm: fallbackCompD / 2 },
                    ]
                  : [];

            const resolvedPlates =
              solvedCol.mode === 'PARAMETRIC_ASSEMBLY' && compOuterVerts.length >= 3
                ? compileColumnPlatesForRow({
                    orderId,
                    row,
                    colCount,
                    bindingMode,
                    subPartId,
                    parentPartId: subPartId,
                    parentPieceIds: subPieceIds,
                    sheetId,
                    cncBedId,
                    prep: platesPrep,
                    outerVertices: compOuterVerts,
                    innerVertices: solvedCol.innerVertices,
                    solverBulkheads: solvedCol.bulkheads,
                    rowIssues,
                    rowBom,
                    rowPieces,
                    rowBindings,
                    dfmParts,
                    rowCanvases,
                    snapshotBulkheadsOut: snapshotPlates,
                  })
                : [];

            rowPlacements3D = buildCompositeColumnPlacements3D({
              studioRowId: row.studioRowId,
              mode: solvedCol.mode,
              subPartId,
              subPieceIds,
              heightMm: solvedCol.heightMm,
              boundingDims: solvedCol.boundingDims,
              bomEntries: solvedCol.bomParts,
              stripPartIds,
              stripPieceIdsByCol,
              stripRoles,
              stripGrainDirections,
              bulkheads: solvedCol.bulkheads,
              resolvedPlates,
              totalHeightMm: effectiveColHeightMm,
              staveBottomYMm: platesPrep.heightPlan.staveBottomYMm,
              defaultThicknessMm: platesPrep.defaultBulkheadThicknessMm,
              ...(solvedCol.chainKinematics ? { chainKinematics: solvedCol.chainKinematics } : {}),
            });
          }
        } else {
          // Polygon column (REGULAR | RECT_CHAMFERED | CUSTOM_POLYGON)
          const polySpec = platesPrep.adjustedColSpec as unknown as Exclude<ColumnSpec, { kind: 'COMPOSITE_STRIPS' }>;
          const subWCheck = validatePositiveCutDimensionMm(
            solvedCol.staves[0]?.widthMm ?? 0,
            'widthMm',
            subPartId,
          );
          const subHCheck = validatePositiveCutDimensionMm(effectiveColHeightMm, 'heightMm', subPartId);
          if (!subWCheck.ok || !subHCheck.ok) {
            if (!subWCheck.ok) rowIssues.push(subWCheck.issue);
            if (!subHCheck.ok) rowIssues.push(subHCheck.issue);
          } else {
            const subDims: Dimensions = { widthMm: subWCheck.valueMm, heightMm: subHCheck.valueMm };
            rowBom.push({
              studioRowId: row.studioRowId,
              partId: subPartId,
              partKey: 'subassembly',
              partName: row.label ?? `ستون ${solvedCol.kind} (${row.studioRowId})`,
              partKind: 'SUB_ASSEMBLY',
              materialRole: 'VISIBLE_FACADE',
              sheetNestable: false,
              materialCostExempt: true,
              finishedDims: subDims,
              cutDims: subDims,
              rawCutDims: {
                widthMm: solvedCol.staves[0]?.widthMm ?? subDims.widthMm,
                heightMm: effectiveColHeightMm,
              },
              thicknessMm: solvedCol.thicknessMm,
              quantity: colCount,
              materialId,
              materialType,
              grainDirection: 'NONE',
              edgeBandsMm: {},
              route: subRoute,
              requiresCnc: false,
              hasMiter45: false,
              cncOps: [],
            });

            for (let colIdx = 0; colIdx < colCount; colIdx++) {
              const pInstId = pieceInstanceId(subPartId, `col-${colIdx + 1}`);
              subPieceIds.push(pInstId);
              rowPieces.push({
                pieceInstanceId: pInstId,
                partId: subPartId,
                studioRowId: row.studioRowId,
                pieceIndex: colIdx + 1,
              });
            }

            const stavePartIds: string[] = [];
            const stavePieceIdsByCol: string[][] = Array.from({ length: colCount }, () => []);
            const staveGrainDirections: SkinGrainDirection[] = [];
            const staveRoles: MaterialRole[] = [];

            for (let sIdx = 0; sIdx < solvedCol.staves.length; sIdx++) {
              const stave = solvedCol.staves[sIdx]!;
              const override = resolveFaceOverride(sp.faceOverrides, [
                stave.faceId,
                `F${sIdx + 1}`,
                `face-${sIdx}`,
                `edge-${stave.edgeIndex}`,
                String(sIdx),
              ]);
              const resolvedFaceId = override?.faceId ?? stave.faceId;
              const effectiveFaceRole: ColumnFaceRole = override?.role ?? stave.role;
              const role: MaterialRole =
                override?.panelRole ?? (effectiveFaceRole === 'HIDDEN_WALL' ? 'HIDDEN_SUBSTRUCTURE' : 'VISIBLE_FACADE');
              const pId = partId(orderId, row.studioRowId, stave.partKey);
              const faceCanvas = override?.canvas ?? polySpec.faces?.[sIdx];
              const panelOptions = override?.panelOptions;
              const copies = override?.panelQuantity ?? 1;
              const panelQuantity = colCount * (Number.isSafeInteger(copies) && copies > 0 ? copies : 1);
              const faceTreeInput: OptionTreeInput = {
                rowKind: panelOptions ? 'FLAT_PANEL' : row.kind,
                workshopStandards: standards,
                projectDefaults: { ...defaults, options: scopedProjOpts },
                rowOptions: panelOptions ? { ...row.options, ...panelOptions } : row.options,
                partEdges: row.partEdges,
                faceOptions: faceCanvas?.options,
                faceEdges: faceCanvas?.faceEdges,
              };
              const faceTree = faceCanvas || panelOptions
                ? resolveOptionTree(faceTreeInput)
                : resolvedRowOptionTree;
              if (panelOptions) {
                rowIssues.push(...validateOptionsAgainstRegistry(panelOptions, 'ROW', 'FLAT_PANEL', {
                  partId: pId, resolvedContextValues: faceTree,
                }));
              }
              rowIssues.push(...collectCanvasTreeOptionsIssues(faceCanvas, row.kind, pId, faceTree, faceTreeInput));

              const wCheck = validatePositiveCutDimensionMm(stave.widthMm, 'widthMm', pId);
              const hCheck = validatePositiveCutDimensionMm(stave.heightMm, 'heightMm', pId);
              if (!wCheck.ok || !hCheck.ok) {
                if (!wCheck.ok) rowIssues.push(wCheck.issue);
                if (!hCheck.ok) rowIssues.push(hCheck.issue);
                continue;
              }
              const staveDims: Dimensions = { widthMm: wCheck.valueMm, heightMm: hCheck.valueMm };
              const { cutDims, edgeBandsMm } = panelCut(staveDims, staveDims, faceTreeInput, faceTree, pId, panelOptions);
              const faceMatId =
                override?.materialId ?? (role === 'HIDDEN_SUBSTRUCTURE' ? subMaterialId : materialId);
              const faceMatType =
                override?.materialType ?? (role === 'HIDDEN_SUBSTRUCTURE' ? subMaterialType : materialType);
              const finishFromOpt =
                faceTree['finish.coating']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
                faceTree['finish.coating']?.enabled &&
                typeof faceTree['finish.coating'].effectiveValue === 'string'
                  ? faceTree['finish.coating'].effectiveValue
                  : undefined;
              const faceFinish = override?.finish ??
                (faceTree['finish.coating']?.inheritedFrom === 'FACE' || panelOptions?.['finish.coating']?.state === 'VALUE' ? finishFromOpt : undefined) ??
                sp.finish ?? finishFromOpt;
              const grainFromOption =
                faceTree['grain.direction']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
                faceTree['grain.direction']?.enabled
                  ? (faceTree['grain.direction'].effectiveValue as SkinGrainDirection)
                  : undefined;
              const faceGrain: SkinGrainDirection = override?.grainDirection ?? grainFromOption ?? 'NONE';
              const faceBookmatch = override?.bookmatchGroup ?? stave.bookmatchGroup;
              const faceGrainSeq = override?.grainSequence ?? stave.grainSequence;

              let solvedCanvas: ReturnType<typeof solveFaceCanvas> | null = null;
              let resolvedZonesInfo: { nonFlatZones: SolvedFaceZone[]; maxDepthMm: number } = {
                nonFlatZones: [],
                maxDepthMm: 0,
              };
              if (faceCanvas) {
                solvedCanvas = solveFaceCanvas(faceCanvas, staveDims);
                if (solvedCanvas.status === 'BLOCKED') {
                  rowIssues.push(
                    ...solvedCanvas.issues.map(iss => ({
                      ...iss,
                      anchor: { ...iss.anchor, partId: pId, faceId: resolvedFaceId },
                    })),
                  );
                } else {
                  rowIssues.push(...solvedCanvas.issues);
                  resolvedZonesInfo = collectZoneLeavesAndMaxDepth(solvedCanvas.zones);
                }
              }

              const optionOutputs = collectOptionOutputs(faceTree, row.partEdges, {
                rowKind: faceTreeInput.rowKind,
                partId: pId,
                faceId: resolvedFaceId,
                widthMm: staveDims.widthMm,
                heightMm: staveDims.heightMm,
                thicknessMm: stave.thicknessMm,
                materialId: faceMatId,
              }, { canvas: faceCanvas, treeInput: faceTreeInput });
              rowIssues.push(...optionOutputs.dfmIssues);

              const faceMiterOpt = faceCanvas?.options?.['edge.miter'];
              const faceMiterEntry = faceTree['edge.miter'];
              const explicitMiterOff =
                faceMiterOpt?.state === 'DISABLED' ||
                faceMiterOpt?.state === 'EXPLICIT_ZERO' ||
                (faceMiterOpt?.state === 'VALUE' && !isMiterActive(faceMiterOpt.value)) ||
                (faceMiterEntry !== undefined && !faceMiterEntry.enabled) ||
                (faceMiterEntry?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
                  !isMiterActive(faceMiterEntry?.effectiveValue));
              const effectiveHasMiter45 = explicitMiterOff ? false : true;

              const baseBevelOps: Record<string, unknown>[] = explicitMiterOff
                ? []
                : [{
                    type: 'MITER_STAVE',
                    leftBevelDeg: stave.leftBevelDeg,
                    rightBevelDeg: stave.rightBevelDeg,
                  }];
              const zoneOps: Record<string, unknown>[] = resolvedZonesInfo.nonFlatZones.map(z => ({
                type: 'FACE_ZONE',
                zoneId: z.id,
                profile: z.profile,
                xMm: z.xMm,
                yMm: z.yMm,
                widthMm: z.widthMm,
                heightMm: z.heightMm,
                ...(z.depthMm !== undefined ? { depthMm: z.depthMm } : {}),
              }));
              const hasHingeCup = override?.hasHingeCup === true ||
                optionOutputs.cncOps.some(op => op.type === 'HINGE_CUP_DRILL');
              const hingeCupDepthMm = hasHingeCup || override?.hingeCupDepthMm !== undefined
                ? (override?.hingeCupDepthMm ?? activeCalc?.drawersAndHardware.hingeCupDepthMm ?? 12.5)
                : 0;
              const hasOverrideCnc = Array.isArray(override?.cncOps) && override.cncOps.length > 0;
              const surfacePlan = override?.surface ? solveSurfaceSpec({
                faceId: resolvedFaceId,
                partId: pId,
                panelWidthMm: staveDims.widthMm,
                panelHeightMm: staveDims.heightMm,
                panelThicknessMm: stave.thicknessMm,
                minRemainingWebMm: override?.minRemainingWebMm ?? standards.minRemainingWebMm,
                ...(projectToolDiameterMm !== undefined ? { toolDiameterMm: projectToolDiameterMm } : {}),
                bevels: explicitMiterOff
                  ? undefined
                  : {
                      leftDeg: stave.leftBevelDeg,
                      rightDeg: stave.rightBevelDeg,
                      topDeg: 0,
                      bottomDeg: 0,
                    },
                hingeCupDepthMm,
                canvas: faceCanvas,
                surface: override.surface,
                optionCncOps: hasOverrideCnc ? undefined : optionOutputs.cncOps,
                overrideCncOps: hasOverrideCnc
                  ? [
                      ...(explicitMiterOff || override!.cncOps!.some(op => op.type === 'MITER_STAVE')
                        ? []
                        : baseBevelOps),
                      ...override!.cncOps!,
                    ]
                  : undefined,
                explicitBevelInterference: override?.bevelEdgeInterference,
              }) : undefined;
              if (surfacePlan) {
                rowIssues.push(...surfacePlan.issues);
                rowSurfaceSummaries.push({ studioRowId: row.studioRowId, ...surfacePlan.summary });
                appendSurfaceParts(surfacePlan, stave.partKey, resolvedFaceId,
                  stave.thicknessMm, faceMatId, faceMatType, faceGrain, faceFinish, panelQuantity);
              }
              const cncOps = hasOverrideCnc
                ? surfacePlan?.cncOps ?? [
                    ...(explicitMiterOff || override!.cncOps!.some(op => op.type === 'MITER_STAVE')
                      ? [] : baseBevelOps),
                    ...override!.cncOps!,
                  ]
                : [...baseBevelOps, ...(surfacePlan?.cncOps ?? [...zoneOps, ...optionOutputs.cncOps])];

              const frontGrooveDepthMm =
                override?.frontGrooveDepthMm ?? surfacePlan?.maxFrontDepthMm ?? resolvedZonesInfo.maxDepthMm;
              const faceProfile = override?.routeProfile ?? null;
              const faceProfilePreset = faceProfile ? ROUTE_PROFILES[faceProfile] : null;
              const hasCustomSteps = Boolean(override?.customWorkflowSteps?.length);
              const defaultFaceStations: Station[] = hasCustomSteps
                ? override!.customWorkflowSteps!
                : faceProfilePreset
                  ? [...faceProfilePreset.stations]
                  : ['SAW', 'CNC', 'ASSM'];
              const baseStations: Station[] = hasCustomSteps
                ? defaultFaceStations
                : Array.from(new Set([
                    ...defaultFaceStations,
                    ...optionOutputs.routeStations,
                    ...(faceFinish && faceFinish.toUpperCase().includes('VENEER')
                      ? (['VENEER_PRESS'] as const)
                      : []),
                  ]));
              const preserveOrder =
                override?.preserveExplicitOrder ??
                (hasCustomSteps ? true : faceProfilePreset?.preserveExplicitOrder ?? false);

              const staveRoute = buildSequencedRoute(
                {
                  stations: baseStations,
                  profile: faceProfile,
                  preserveExplicitOrder: preserveOrder,
                  coating: faceFinish,
                  miterTiming: override?.miterTiming ?? sp.miterTiming,
                  hasEdgeBanding: hasActiveEdgeBand(edgeBandsMm),
                  requiresCnc: true,
                  hasMiter: hasCustomSteps ? false : effectiveHasMiter45,
                  partId: pId,
                },
                rowIssues,
              );

              if (solvedCanvas && solvedCanvas.status !== 'BLOCKED') {
                rowCanvases.push({
                  faceId: override?.faceId ?? solvedCanvas.faceId,
                  faceWidthMm: solvedCanvas.faceWidthMm,
                  faceHeightMm: solvedCanvas.faceHeightMm,
                  innerFrame: solvedCanvas.innerFrame,
                  dividers: solvedCanvas.dividers,
                  zones: solvedCanvas.zones,
                  ...(solvedCanvas.datumAlign ? { datumAlign: solvedCanvas.datumAlign } : {}),
                  partId: pId,
                  studioRowId: row.studioRowId,
                  materialId: faceMatId,
                  ...(faceFinish ? { finish: faceFinish } : {}),
                  grainDirection: faceGrain,
                  ...(faceBookmatch ? { bookmatchGroup: faceBookmatch } : {}),
                  ...(faceGrainSeq !== undefined ? { grainSequence: faceGrainSeq } : {}),
                  cncOps,
                  route: staveRoute,
                });
              }

              rowBom.push({
                studioRowId: row.studioRowId,
                partId: pId,
                partKey: stave.partKey,
                partName: override?.panelLabel || `لت ستون ${resolvedFaceId}`,
                partKind: 'COMPONENT',
                materialRole: role,
                sheetNestable: true,
                materialCostExempt: false,
                finishedDims: staveDims,
                cutDims,
                rawCutDims: { widthMm: stave.widthMm, heightMm: stave.heightMm },
                thicknessMm: stave.thicknessMm,
                quantity: panelQuantity,
                materialId: faceMatId,
                materialType: faceMatType,
                grainDirection: faceGrain,
                edgeBandsMm,
                route: staveRoute,
                requiresCnc: true,
                hasMiter45: effectiveHasMiter45,
                cncOps,
                faceId: resolvedFaceId,
                ...(faceFinish ? { finish: faceFinish } : {}),
                ...(faceBookmatch ? { bookmatchGroup: faceBookmatch } : {}),
                ...(faceGrainSeq !== undefined ? { grainSequence: faceGrainSeq } : {}),
              });

              const bevelInterference = hasBevelEdgeInterference({
                thicknessMm: stave.thicknessMm,
                leftBevelDeg: stave.leftBevelDeg,
                rightBevelDeg: stave.rightBevelDeg,
                faceWidthMm: staveDims.widthMm,
                nonFlatZones: resolvedZonesInfo.nonFlatZones,
                frontGrooveDepthMm,
                explicitInterference: override?.bevelEdgeInterference,
              });

              const effThickness: Thickness = override?.thickness ?? {
                measurementStatus: 'NOMINAL_ONLY',
                nominalThicknessMm: stave.thicknessMm,
                measuredThicknessMm: null,
              };

              rowMetrics.push(
                buildCrossSectionMetrics({
                  partId: pId,
                  faceId: resolvedFaceId,
                  nominalThicknessMm: effThickness.nominalThicknessMm ?? stave.thicknessMm,
                  measuredThicknessMm: effThickness.measuredThicknessMm,
                  frontGrooveDepthMm,
                  hingeCupDepthMm,
                  slotClearanceMm: standards.slotClearanceMm,
                  maxPositiveHeightMm: surfacePlan?.maxFrontProtrusionMm,
                  maxBackPositiveHeightMm: surfacePlan?.maxBackProtrusionMm,
                  maxBackDepthMm: surfacePlan?.maxBackDepthMm,
                }),
              );

              dfmParts.push({
                partId: pId,
                cutDims,
                materialId: faceMatId,
                sheetId,
                cncBedId,
                requiresCnc: true,
                grainLocked: faceGrain !== 'NONE',
                thicknessMm: stave.thicknessMm,
                frontGrooveDepthMm: frontGrooveDepthMm > 0 ? frontGrooveDepthMm : override?.frontGrooveDepthMm,
                hingeCupDepthMm: hasHingeCup ? hingeCupDepthMm : override?.hingeCupDepthMm,
                hasHingeCup,
                minRemainingWebMm: override?.minRemainingWebMm,
                bevelEdgeInterference: bevelInterference,
                hasPrecisionCncSlot: override?.hasPrecisionCncSlot,
                requireCaliperVerified: override?.requireCaliperVerified,
                thickness: effThickness,
              });

              stavePartIds.push(pId);
              staveGrainDirections.push(faceGrain);
              staveRoles.push(role);

              for (let colIdx = 0; colIdx < colCount; colIdx++) {
                const parentPieceInst = subPieceIds[colIdx]!;
                const slotId = `col-${colIdx + 1}-${stave.partKey}`;
                const childInstId = pieceInstanceId(pId, String(colIdx + 1));
                stavePieceIdsByCol[colIdx]!.push(childInstId);
                const binding: AssemblyBinding =
                  bindingMode === 'STRICT_SLOT_BINDING'
                    ? { mode: 'STRICT_SLOT_BINDING', parentPieceId: parentPieceInst, slotId }
                    : { mode: 'DYNAMIC_POOL_BINDING', poolId: `pool-${orderId}-${row.studioRowId}`, parentPieceId: parentPieceInst };
                rowPieces.push({
                  pieceInstanceId: childInstId,
                  partId: pId,
                  studioRowId: row.studioRowId,
                  pieceIndex: colIdx + 1,
                  binding,
                });
                rowBindings.push({
                  parentPartId: subPartId,
                  parentPieceInstanceId: parentPieceInst,
                  childPartId: pId,
                  childPieceInstanceId: childInstId,
                  bindingMode,
                  slotId: bindingMode === 'STRICT_SLOT_BINDING' ? slotId : null,
                });
              }
            }

            const snapshotPlates: ColumnGeometrySnapshot['bulkheads'] = [];
            const resolvedPlates = compileColumnPlatesForRow({
              orderId,
              row,
              colCount,
              bindingMode,
              subPartId,
              parentPartId: subPartId,
              parentPieceIds: subPieceIds,
              sheetId,
              cncBedId,
              prep: platesPrep,
              outerVertices: solvedCol.outerVertices,
              innerVertices: solvedCol.innerVertices,
              solverBulkheads: solvedCol.bulkheads,
              rowIssues,
              rowBom,
              rowPieces,
              rowBindings,
              dfmParts,
              rowCanvases,
              snapshotBulkheadsOut: snapshotPlates,
            });

            rowCols.push({
              partId: subPartId,
              kind: solvedCol.kind,
              heightMm: effectiveColHeightMm,
              ...(platesPrep.platesConfig ? {
                heightMode: platesPrep.heightPlan.heightMode,
                staveBottomYMm: platesPrep.heightPlan.staveBottomYMm,
              } : {}),
              outerVertices: solvedCol.outerVertices,
              ...(solvedCol.innerVertices ? { innerVertices: solvedCol.innerVertices } : {}),
              edges: solvedCol.edges.map(e => ({
                edgeIndex: e.edgeIndex,
                faceId: e.faceId,
                lengthMm: e.lengthMm,
                interiorAngleDeg: e.interiorAngleDeg,
                edgeBevelDeg: e.edgeBevelDeg,
                role: e.role,
              })),
              bulkheads: snapshotPlates,
            });

            if (stavePartIds.length === solvedCol.staves.length) {
              rowPlacements3D = buildPolygonColumnPlacements3D({
                studioRowId: row.studioRowId,
                subPartId,
                subPieceIds,
                heightMm: solvedCol.heightMm,
                totalHeightMm: effectiveColHeightMm,
                staveBottomYMm: platesPrep.heightPlan.staveBottomYMm,
                thicknessMm: solvedCol.thicknessMm,
                outerVertices: solvedCol.outerVertices,
                edges: solvedCol.edges,
                staves: solvedCol.staves,
                stavePartIds,
                stavePieceIdsByCol,
                staveGrainDirections,
                staveRoles,
                bulkheads: solvedCol.bulkheads,
                resolvedPlates,
              });
            }
          }
        }

        const couplings = parseSlotCouplingsForRow(
          sp.slotCouplings,
          subPartId,
          subMaterialId,
          standards.slotClearanceMm,
        );
        rowSlotCouplingRecords.push(...couplings.records);
        rowSlotCouplings.push(...couplings.records);
        rowIssues.push(...couplings.issues);

        rowBom.push(
          ...collectOptionBomAccessories({
            resolvedTree: resolvedRowOptionTree,
            orderId,
            studioRowId: row.studioRowId,
            rowQuantity: colCount,
            defaultMaterialId: materialId,
            defaultMaterialType: materialType,
            defaultThicknessMm: defaultThicknessMm,
          }),
        );
      }
      }
    }
  } else if (row.kind === 'CURVE_ARCH') {
    const sp = row.spec as StudioCurveArchRowSpec;
    const bindingMode = sp.bindingMode ?? defaultBindingMode;
    const materialId = sp.materialId ?? defaultMaterialId;
    const materialType = sp.materialType ?? defaultMaterialType;
    const subMaterialId = sp.substructureMaterialId ?? defaultSubMaterialId;
    const subMaterialType = sp.substructureMaterialType ?? defaultSubMaterialType;
    const cncBedId = sp.cncBedId ?? defaults.cncBedId;
    const qty = row.quantity ?? 1;

    const seamJointRes = resolveOptionValueChain<number>(
      pickNonInheritedOption(
        sp.seamJointAllowancePerSideMm,
        row.options?.['allowance.seamJointAllowancePerSideMm'] as OptionValue<number> | undefined,
      ),
      pickNonInheritedOption(
        scopedProjOpts?.['allowance.seamJointAllowancePerSideMm'] as OptionValue<number> | undefined,
        defaults.seamJointAllowancePerSideMm,
      ),
      0,
      0,
    );
    const trimStartRes = resolveOptionValueChain<number>(
      pickNonInheritedOption(
        sp.trimAllowanceStartMm,
        row.options?.['allowance.trimAllowanceStartMm'] as OptionValue<number> | undefined,
      ),
      pickNonInheritedOption(
        scopedProjOpts?.['allowance.trimAllowanceStartMm'] as OptionValue<number> | undefined,
        defaults.trimAllowanceStartMm,
      ),
      0,
      0,
    );
    const trimEndRes = resolveOptionValueChain<number>(
      pickNonInheritedOption(
        sp.trimAllowanceEndMm,
        row.options?.['allowance.trimAllowanceEndMm'] as OptionValue<number> | undefined,
      ),
      pickNonInheritedOption(
        scopedProjOpts?.['allowance.trimAllowanceEndMm'] as OptionValue<number> | undefined,
        defaults.trimAllowanceEndMm,
      ),
      0,
      0,
    );
    const seamJointAllowancePerSideMm = seamJointRes.enabled ? (seamJointRes.value ?? 0) : 0;
    const trimAllowanceStartMm = trimStartRes.enabled ? (trimStartRes.value ?? 0) : 0;
    const trimAllowanceEndMm = trimEndRes.enabled ? (trimEndRes.value ?? 0) : 0;

    const subPartIdForAnchor = partId(orderId, row.studioRowId, 'subassembly');
    const curveCanvas = ((sp.curveArchSpec as CurveArchSpec | undefined)?.canvas ??
      (sp as Record<string, unknown>).canvas) as FaceCanvas | undefined;
    const curveTreeInput: OptionTreeInput = {
      rowKind: row.kind,
      workshopStandards: standards,
      projectDefaults: { ...defaults, options: scopedProjOpts },
      rowOptions: row.options,
      partEdges: row.partEdges,
      faceOptions: curveCanvas?.options,
      faceEdges: curveCanvas?.faceEdges,
    };
    const curveTree = curveCanvas
      ? resolveOptionTree(curveTreeInput)
      : resolvedRowOptionTree;
    rowIssues.push(...collectCanvasTreeOptionsIssues(curveCanvas, row.kind, subPartIdForAnchor, curveTree, curveTreeInput));
    let allowanceInvalid = false;
    if (
      typeof seamJointAllowancePerSideMm !== 'number' ||
      !Number.isFinite(seamJointAllowancePerSideMm) ||
      seamJointAllowancePerSideMm < 0
    ) {
      allowanceInvalid = true;
      rowIssues.push({
        code: 'INVALID_ALLOWANCE',
        severity: 'BLOCKED',
        message: `Row ${row.studioRowId} seamJointAllowancePerSideMm must be a finite non-negative number.`,
        anchor: { partId: subPartIdForAnchor, field: 'seamJointAllowancePerSideMm' },
      });
    }
    if (
      typeof trimAllowanceStartMm !== 'number' ||
      !Number.isFinite(trimAllowanceStartMm) ||
      trimAllowanceStartMm < 0
    ) {
      allowanceInvalid = true;
      rowIssues.push({
        code: 'INVALID_ALLOWANCE',
        severity: 'BLOCKED',
        message: `Row ${row.studioRowId} trimAllowanceStartMm must be a finite non-negative number.`,
        anchor: { partId: subPartIdForAnchor, field: 'trimAllowanceStartMm' },
      });
    }
    if (
      typeof trimAllowanceEndMm !== 'number' ||
      !Number.isFinite(trimAllowanceEndMm) ||
      trimAllowanceEndMm < 0
    ) {
      allowanceInvalid = true;
      rowIssues.push({
        code: 'INVALID_ALLOWANCE',
        severity: 'BLOCKED',
        message: `Row ${row.studioRowId} trimAllowanceEndMm must be a finite non-negative number.`,
        anchor: { partId: subPartIdForAnchor, field: 'trimAllowanceEndMm' },
      });
    }

    if (allowanceInvalid) {
      // Blocked by invalid allowance; skip curve solving and BOM generation for this row.
    } else if (!sp.curveArchSpec) {
      rowIssues.push({
        code: 'CURVE_INVALID_SPEC',
        severity: 'BLOCKED',
        message: `Row ${row.studioRowId} CURVE_ARCH requires curveArchSpec.`,
        anchor: { field: 'curveArchSpec' },
      });
    } else {
      const matLimit = standards.materialLimits[materialId];
      const arcSolveOverrides: Record<number, { adhesiveMm?: number; veneerMm?: number }> = {};
      if (sp.arcOverrides) {
        for (const [idxStr, ov] of Object.entries(sp.arcOverrides)) {
          const idx = Number(idxStr);
          const ovMatLimit = ov.materialId ? standards.materialLimits[ov.materialId] : undefined;
          arcSolveOverrides[idx] = {
            adhesiveMm: ov.adhesiveMm ?? ovMatLimit?.adhesiveMm ?? matLimit?.adhesiveMm ?? 0,
            veneerMm: ov.veneerMm ?? ovMatLimit?.veneerMm ?? matLimit?.veneerMm ?? 0,
          };
        }
      }
      const curveSkinOpt =
        resolveActiveOptionString(curveTree, 'curve.skin') ??
        (() => {
          const m = resolveActiveOptionString(curveTree, 'column.constructionMethod');
          return m && m !== 'AUTO' ? m : undefined;
        })();
      let effectiveCurveArchSpec = sp.curveArchSpec as CurveArchSpec;
      if (curveSkinOpt) {
        const clonedCurveSpec = deepClone(effectiveCurveArchSpec) as Record<string, unknown>;
        const buildSkinObj = (existingSkin: unknown) => {
          if (curveSkinOpt === 'SEGMENTED_FACETED') {
            const cur = existingSkin && typeof existingSkin === 'object' ? (existingSkin as Record<string, unknown>) : {};
            if (cur.method === 'SEGMENTED_FACETED') return cur;
            return {
              method: 'SEGMENTED_FACETED',
              segmentCount: 6,
              segmentThicknessMm: defaultThicknessMm,
            };
          }
          return { method: curveSkinOpt };
        };
        if (clonedCurveSpec.arc && typeof clonedCurveSpec.arc === 'object') {
          const arcObj = clonedCurveSpec.arc as Record<string, unknown>;
          arcObj.skin = buildSkinObj(arcObj.skin);
        }
        if (clonedCurveSpec.secondArc && typeof clonedCurveSpec.secondArc === 'object') {
          const arc2Obj = clonedCurveSpec.secondArc as Record<string, unknown>;
          arc2Obj.skin = buildSkinObj(arc2Obj.skin);
        }
        effectiveCurveArchSpec = clonedCurveSpec as unknown as CurveArchSpec;
      }
      const solvedCurve = solveCurveArch(effectiveCurveArchSpec, {
        ribSpacingMm: standards.ribSpacingMm,
        studSpacingMm: standards.studSpacingMm,
        standardStudWidthMm: standards.standardStudWidthMm ?? 18,
        minEdgeBearingMm: standards.minEdgeBearingMm ?? 18,
        adhesiveMm: matLimit?.adhesiveMm ?? 0,
        veneerMm: matLimit?.veneerMm ?? 0,
        trimAllowanceStartMm,
        trimAllowanceEndMm,
        ...(Object.keys(arcSolveOverrides).length > 0 ? { arcOverrides: arcSolveOverrides } : {}),
      });

      if (solvedCurve.status === 'BLOCKED') {
        rowIssues.push(...solvedCurve.issues);
      } else {
        rowIssues.push(...solvedCurve.issues);
        const subPartId = partId(orderId, row.studioRowId, 'subassembly');
        const optionOutputs = collectOptionOutputs(curveTree, row.partEdges, {
          rowKind: row.kind,
          partId: subPartId,
          faceId: curveCanvas?.faceId,
          widthMm: solvedCurve.finishedRadiusMm * 2,
          heightMm: solvedCurve.heightMm,
          thicknessMm: defaultThicknessMm,
          materialId,
        }, { canvas: curveCanvas, treeInput: curveTreeInput });
        rowIssues.push(...optionOutputs.dfmIssues);

        const finishFromOpt =
          curveTree['finish.coating']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
          curveTree['finish.coating']?.enabled &&
          typeof curveTree['finish.coating'].effectiveValue === 'string'
            ? curveTree['finish.coating'].effectiveValue
            : undefined;
        const grainFromOpt =
          curveTree['grain.direction']?.inheritedFrom !== 'WORKSHOP_STANDARD' &&
          curveTree['grain.direction']?.enabled
            ? (curveTree['grain.direction'].effectiveValue as SkinGrainDirection)
            : undefined;

        const defaultArchRoute: Station[] = sp.assemblyRoute?.length
          ? sp.assemblyRoute
          : ['ASSM', 'VENEER_PRESS', 'TRIM', 'QC_PACK'];
        const subBaseStations: Station[] = sp.assemblyRoute?.length
          ? defaultArchRoute
          : Array.from(new Set([...defaultArchRoute, ...optionOutputs.routeStations]));
        const subCncOps = [...optionOutputs.cncOps];
        const subHasMiter45 = optionOutputs.hasMiter;
        const subRequiresCnc = subCncOps.length > 0 || subHasMiter45;
        const subRoute = buildSequencedRoute(
          {
            stations: subBaseStations,
            profile: null,
            preserveExplicitOrder: sp.preserveExplicitOrder ?? Boolean(sp.assemblyRoute?.length),
            coating: finishFromOpt,
            hasEdgeBanding: false,
            requiresCnc: subRequiresCnc,
            hasMiter: subHasMiter45,
            partId: subPartId,
          },
          rowIssues,
        );

        const subWCheck = validatePositiveCutDimensionMm(solvedCurve.finishedRadiusMm * 2, 'widthMm', subPartId);
        const subHCheck = validatePositiveCutDimensionMm(solvedCurve.heightMm, 'heightMm', subPartId);
        if (!subWCheck.ok || !subHCheck.ok) {
          if (!subWCheck.ok) rowIssues.push(subWCheck.issue);
          if (!subHCheck.ok) rowIssues.push(subHCheck.issue);
        } else {
          const subDims: Dimensions = { widthMm: subWCheck.valueMm, heightMm: subHCheck.valueMm };
          rowBom.push({
            studioRowId: row.studioRowId,
            partId: subPartId,
            partKey: 'subassembly',
            partName: row.label ?? `قوس منحنی ${solvedCurve.kind} (R=${solvedCurve.finishedRadiusMm})`,
            partKind: 'SUB_ASSEMBLY',
            materialRole: 'VISIBLE_FACADE',
            sheetNestable: false,
            materialCostExempt: true,
            finishedDims: subDims,
            cutDims: subDims,
            rawCutDims: {
              widthMm: solvedCurve.finishedRadiusMm * 2,
              heightMm: solvedCurve.heightMm,
            },
            thicknessMm: defaultThicknessMm,
            quantity: qty,
            materialId,
            materialType,
            grainDirection: grainFromOpt ?? 'NONE',
            edgeBandsMm: {},
            route: subRoute,
            requiresCnc: subRequiresCnc,
            hasMiter45: subHasMiter45,
            cncOps: subCncOps,
            ...(finishFromOpt ? { finish: finishFromOpt } : {}),
          });

          const subPieceIds: string[] = [];
          for (let q = 1; q <= qty; q++) {
            const pInstId = pieceInstanceId(subPartId, String(q));
            subPieceIds.push(pInstId);
            rowPieces.push({
              pieceInstanceId: pInstId,
              partId: subPartId,
              studioRowId: row.studioRowId,
              pieceIndex: q,
            });
          }

          const placementChildRecords: CurveChildPlacementRecord[] = [];

          const addCurveChild = (opts: {
            partKey: string;
            partName: string;
            rawWidthMm: number;
            rawHeightMm: number;
            thicknessMm: number;
            role: MaterialRole;
            materialId: string;
            materialType: string;
            grainDirection: SkinGrainDirection;
            requiresCnc: boolean;
            hasMiter45: boolean;
            baseStations: Station[];
            preserveExplicitOrder?: boolean;
            cncOps: Record<string, unknown>[];
            slotId: string;
            sheetId?: string;
            finishedRadiusMm?: number;
            staveMeta?: SegmentedStaveSpec;
            seamPartitionMeta?: CanonicalBomItem['seamPartitionMeta'];
            skipSheetLimitCheck?: boolean;
            placementMeta: {
              arcIndex: number;
              kind: CurveChildPlacementRecord['kind'];
              staveIndex?: number;
              layerIndex?: number;
              zMm?: number;
              thetaRad?: number;
              seamIds?: string[];
            };
          }) => {
            const pId = partId(orderId, row.studioRowId, opts.partKey);
            const wCheck = validatePositiveCutDimensionMm(opts.rawWidthMm, 'widthMm', pId);
            const hCheck = validatePositiveCutDimensionMm(opts.rawHeightMm, 'heightMm', pId);
            if (!wCheck.ok || !hCheck.ok) {
              if (!wCheck.ok) rowIssues.push(wCheck.issue);
              if (!hCheck.ok) rowIssues.push(hCheck.issue);
              return;
            }
            const cutDims: Dimensions = { widthMm: wCheck.valueMm, heightMm: hCheck.valueMm };
            const isVisibleSurfaceChild =
              opts.role === 'VISIBLE_FACADE' &&
              (opts.placementMeta.kind === 'SKIN_PIECE' || opts.placementMeta.kind === 'STAVE');
            const effectiveBaseStations = isVisibleSurfaceChild
              ? Array.from(new Set([...opts.baseStations, ...optionOutputs.routeStations]))
              : opts.baseStations;
            const effectiveCncOps = isVisibleSurfaceChild
              ? [...opts.cncOps, ...optionOutputs.cncOps]
              : opts.cncOps;
            const effectiveHasMiter45 =
              opts.hasMiter45 || (isVisibleSurfaceChild && optionOutputs.hasMiter);
            const effectiveRequiresCnc =
              opts.requiresCnc ||
              (isVisibleSurfaceChild && (optionOutputs.cncOps.length > 0 || optionOutputs.hasMiter));
            const effectiveGrainDirection: SkinGrainDirection =
              isVisibleSurfaceChild && opts.grainDirection === 'NONE' && grainFromOpt
                ? grainFromOpt
                : opts.grainDirection;
            const route = buildSequencedRoute(
              {
                stations: effectiveBaseStations,
                profile: null,
                preserveExplicitOrder: opts.preserveExplicitOrder ?? false,
                coating: isVisibleSurfaceChild ? finishFromOpt : undefined,
                hasEdgeBanding: false,
                requiresCnc: effectiveRequiresCnc,
                hasMiter: effectiveHasMiter45,
                partId: pId,
              },
              rowIssues,
            );

            rowBom.push({
              studioRowId: row.studioRowId,
              partId: pId,
              partKey: opts.partKey,
              partName: opts.partName,
              partKind: 'COMPONENT',
              materialRole: opts.role,
              sheetNestable: true,
              materialCostExempt: false,
              finishedDims: cutDims,
              cutDims,
              rawCutDims: { widthMm: opts.rawWidthMm, heightMm: opts.rawHeightMm },
              thicknessMm: opts.thicknessMm,
              quantity: qty,
              materialId: opts.materialId,
              materialType: opts.materialType,
              grainDirection: effectiveGrainDirection,
              edgeBandsMm: {},
              route,
              requiresCnc: effectiveRequiresCnc,
              hasMiter45: effectiveHasMiter45,
              cncOps: effectiveCncOps,
              ...(isVisibleSurfaceChild && finishFromOpt ? { finish: finishFromOpt } : {}),
              ...(opts.staveMeta ? { staveMeta: opts.staveMeta } : {}),
              ...(opts.seamPartitionMeta ? { seamPartitionMeta: opts.seamPartitionMeta } : {}),
            });

            const pieceIdsByQty: string[] = [];
            for (let q = 0; q < qty; q++) {
              const parentPieceInst = subPieceIds[q]!;
              const childInstId = pieceInstanceId(pId, String(q + 1));
              pieceIdsByQty.push(childInstId);
              const slotId = qty > 1 ? `inst-${q + 1}-${opts.slotId}` : opts.slotId;
              const binding: AssemblyBinding =
                bindingMode === 'STRICT_SLOT_BINDING'
                  ? { mode: 'STRICT_SLOT_BINDING', parentPieceId: parentPieceInst, slotId }
                  : { mode: 'DYNAMIC_POOL_BINDING', poolId: `pool-${orderId}-${row.studioRowId}`, parentPieceId: parentPieceInst };
              rowPieces.push({
                pieceInstanceId: childInstId,
                partId: pId,
                studioRowId: row.studioRowId,
                pieceIndex: q + 1,
                binding,
              });
              rowBindings.push({
                parentPartId: subPartId,
                parentPieceInstanceId: parentPieceInst,
                childPartId: pId,
                childPieceInstanceId: childInstId,
                bindingMode,
                slotId: bindingMode === 'STRICT_SLOT_BINDING' ? slotId : null,
              });
            }

            placementChildRecords.push({
              partKey: opts.partKey,
              partId: pId,
              pieceIdsByQty,
              cutDims,
              thicknessMm: opts.thicknessMm,
              role: opts.role,
              grainDirection: effectiveGrainDirection,
              ...opts.placementMeta,
            });

            dfmParts.push({
              partId: pId,
              cutDims,
              materialId: opts.materialId,
              ...(opts.skipSheetLimitCheck ? {} : { sheetId: opts.sheetId }),
              cncBedId,
              requiresCnc: effectiveRequiresCnc,
              grainLocked: effectiveGrainDirection !== 'NONE',
              ...(opts.finishedRadiusMm !== undefined ? { finishedRadiusMm: opts.finishedRadiusMm } : {}),
              thicknessMm: opts.thicknessMm,
            });
          };

          const curveSpec = effectiveCurveArchSpec;

          // Process EVERY arc independently (DOUBLE_EDGE supports 2 distinct arcs)
          for (const arc of solvedCurve.arcs) {
            const arcOverride = sp.arcOverrides?.[arc.arcIndex];
            const arcMaterialId = arcOverride?.materialId ?? materialId;
            const arcMaterialType = arcOverride?.materialType ?? materialType;
            const arcSheetId = arcOverride?.sheetId ?? sp.sheetId ?? projectSheetId;

            if (arc.method === 'SEGMENTED_FACETED' && arc.segmented) {
              const staveLayer = arc.layers[0];
              const staveMatId =
                arcOverride?.layerMaterialIds?.[0] ??
                arc.layerMaterialIds?.['0'] ??
                sp.layerMaterialIds?.[0] ??
                arcMaterialId;
              const staveMatType =
                arcOverride?.layerMaterialTypes?.[0] ??
                sp.layerMaterialTypes?.[0] ??
                arcMaterialType;
              const staveSheetId =
                arcOverride?.layerSheetIds?.[0] ??
                arc.layerSheetIds?.['0'] ??
                sp.layerSheetIds?.[0] ??
                arcSheetId;

              for (const stave of arc.segmented.staves) {
                const pKey = `arc${arc.arcIndex}-stave-${stave.staveIndex}`;
                addCurveChild({
                  partKey: pKey,
                  partName: `لت قوس ${arc.arcIndex + 1}-${stave.staveIndex + 1}`,
                  rawWidthMm: stave.rawCutBlankWidthMm,
                  rawHeightMm: solvedCurve.heightMm,
                  thicknessMm: arc.segmented.segmentThicknessMm,
                  role: staveLayer?.role ?? 'VISIBLE_FACADE',
                  materialId: staveMatId,
                  materialType: staveMatType,
                  grainDirection: stave.grainDirection,
                  requiresCnc: true,
                  hasMiter45: true,
                  baseStations: ['SAW', 'CNC', 'MITER', 'ASSM'],
                  preserveExplicitOrder: false,
                  cncOps: [{
                    type: 'STAVE_BEVEL',
                    arcIndex: arc.arcIndex,
                    staveIndex: stave.staveIndex,
                    leftBevelDeg: stave.leftBevelDeg,
                    rightBevelDeg: stave.rightBevelDeg,
                    assemblySequenceIndex: stave.assemblySequenceIndex,
                  }],
                  slotId: pKey,
                  sheetId: staveSheetId,
                  staveMeta: stave,
                  placementMeta: {
                    arcIndex: arc.arcIndex,
                    kind: 'STAVE',
                    staveIndex: stave.staveIndex,
                  },
                });
              }
            } else {
              const layerSheetLimits: Record<number, LayerSeamLimit> = {};
              const resolvedSheetIdsByLayer = new Map<number, string>();
              let layerLimitFailed = false;

              for (const layer of arc.layers) {
                const lMatId =
                  arcOverride?.layerMaterialIds?.[layer.layerIndex] ??
                  layer.materialId ??
                  sp.layerMaterialIds?.[layer.layerIndex] ??
                  arcMaterialId;
                const lSheetId =
                  arcOverride?.layerSheetIds?.[layer.layerIndex] ??
                  layer.sheetId ??
                  sp.layerSheetIds?.[layer.layerIndex] ??
                  arcSheetId;
                const lGrain: SkinGrainDirection = layer.grainDirection ?? arc.grainDirection ?? 'NONE';

                const resolvedSpan = resolveLayerUsefulSheetSpan(standards, {
                  sheetId: lSheetId,
                  materialId: lMatId,
                  thicknessMm: layer.thicknessMm,
                  curvatureDirection: arc.curvatureDirection,
                  grainDirection: lGrain,
                  partHeightMm: solvedCurve.heightMm,
                  partId: subPartId,
                });

                if (!resolvedSpan.ok) {
                  if (
                    resolvedSpan.issue.code === 'SHEET_LIMIT_MISSING' &&
                    sp.maxSheetSpanMmFallback !== undefined &&
                    isPositiveFiniteNumber(sp.maxSheetSpanMmFallback)
                  ) {
                    layerSheetLimits[layer.layerIndex] = {
                      usefulSheetSpanMm: sp.maxSheetSpanMmFallback,
                    };
                  } else {
                    rowIssues.push(resolvedSpan.issue);
                    layerLimitFailed = true;
                  }
                } else {
                  layerSheetLimits[layer.layerIndex] = {
                    usefulSheetSpanMm: resolvedSpan.value.usefulSpanMm,
                    sheetId: resolvedSpan.value.sheetId,
                  };
                  resolvedSheetIdsByLayer.set(layer.layerIndex, resolvedSpan.value.sheetId);
                }
              }

              if (!layerLimitFailed) {
                const seamRes = placeCurveSeams({
                  partId: subPartId,
                  arcIndex: arc.arcIndex,
                  layers: arc.layers,
                  studs: arc.studs,
                  layerSheetLimits,
                  policy: curveSpec.seams,
                  standardStudWidthMm: standards.standardStudWidthMm ?? 18,
                  minEdgeBearingMm: standards.minEdgeBearingMm ?? 18,
                  seamJointAllowancePerSideMm,
                });

                rowIssues.push(...seamRes.issues);
                if (seamRes.status !== 'BLOCKED') {
                  for (const lp of seamRes.layerPlacements) {
                    rowSeams.push({
                      partId: subPartId,
                      arcIndex: arc.arcIndex,
                      layerIndex: lp.layerIndex,
                      ...(lp.usefulSheetSpanMm !== undefined ? { usefulSheetSpanMm: lp.usefulSheetSpanMm } : {}),
                      ...(lp.seamJointAllowancePerSideMm !== undefined
                        ? { seamJointAllowancePerSideMm: lp.seamJointAllowancePerSideMm }
                        : {}),
                      seams: lp.seams.map(sm => ({ ...sm })),
                      ...(lp.minAchievedStaggerMm !== undefined
                        ? { minAchievedStaggerMm: lp.minAchievedStaggerMm }
                        : {}),
                      ...(lp.rawPieceLengthsMm ? { rawPieceLengthsMm: [...lp.rawPieceLengthsMm] } : {}),
                      ...(lp.pieceLengthsMm ? { pieceLengthsMm: [...lp.pieceLengthsMm] } : {}),
                      ...(lp.auxiliaryStuds.length
                        ? {
                            auxiliaryStuds: lp.auxiliaryStuds.map(st => ({
                              studId: st.studId,
                              thetaRad: st.thetaRad,
                              arcPositionMm: st.arcPositionMm,
                              widthMm: st.widthMm,
                              role: 'HIDDEN_SUBSTRUCTURE' as const,
                              sheetNestable: true as const,
                            })),
                          }
                        : {}),
                    });
                  }

                  for (const layer of arc.layers) {
                    const lp = seamRes.layerPlacements.find(p => p.layerIndex === layer.layerIndex);
                    const lMatId =
                      arcOverride?.layerMaterialIds?.[layer.layerIndex] ??
                      layer.materialId ??
                      sp.layerMaterialIds?.[layer.layerIndex] ??
                      arcMaterialId;
                    const lMatType =
                      arcOverride?.layerMaterialTypes?.[layer.layerIndex] ??
                      sp.layerMaterialTypes?.[layer.layerIndex] ??
                      arcMaterialType;
                    const lGrain: SkinGrainDirection = layer.grainDirection ?? arc.grainDirection ?? 'NONE';
                    const lSheetId = resolvedSheetIdsByLayer.get(layer.layerIndex);
                    const isKerfCore = arc.method === 'Kerf 16+3' && layer.thicknessMm === 16;
                    const requiresCnc = isKerfCore;
                    const cncOps = isKerfCore && arc.kerf
                      ? [{
                          type: 'KERF_GROOVE',
                          arcIndex: arc.arcIndex,
                          grooveCount: arc.kerf.grooveCount,
                          groovePitchMm: arc.kerf.groovePitchMm,
                          grooveDepthMm: arc.kerf.grooveDepthMm,
                          kerfWidthMm: arc.kerf.kerfWidthMm,
                        }]
                      : [];

                    if (isKerfCore && arc.kerf) {
                      rowMetrics.push(
                        buildCrossSectionMetrics({
                          partId: partId(orderId, row.studioRowId, `arc${arc.arcIndex}-layer-${layer.layerIndex}-piece-0`),
                          nominalThicknessMm: 16,
                          measuredThicknessMm: null,
                          frontGrooveDepthMm: arc.kerf.grooveDepthMm,
                          hingeCupDepthMm: 0,
                          slotClearanceMm: standards.slotClearanceMm,
                          kerfRemainingSkinMm: arc.kerf.remainingSkinMm,
                        }),
                      );
                    }

                    if (lp && lp.pieceLengthsMm.length > 0) {
                      for (let pieceIdx = 0; pieceIdx < lp.pieceLengthsMm.length; pieceIdx++) {
                        const pieceLenMm = lp.pieceLengthsMm[pieceIdx]!;
                        const rawLenMm = lp.rawPieceLengthsMm?.[pieceIdx] ?? pieceLenMm;
                        const pKey = `arc${arc.arcIndex}-layer-${layer.layerIndex}-piece-${pieceIdx}`;
                        const adjacentSeamIds: string[] = [];
                        if (pieceIdx > 0 && lp.seams[pieceIdx - 1]) {
                          adjacentSeamIds.push(lp.seams[pieceIdx - 1]!.seamId);
                        }
                        if (pieceIdx < lp.seams.length && lp.seams[pieceIdx]) {
                          adjacentSeamIds.push(lp.seams[pieceIdx]!.seamId);
                        }

                        addCurveChild({
                          partKey: pKey,
                          partName: `پوسته قوس ${arc.arcIndex + 1} لایه ${layer.layerIndex + 1} قطعه ${pieceIdx + 1}/${lp.pieceLengthsMm.length}`,
                          rawWidthMm: rawLenMm,
                          rawHeightMm: solvedCurve.heightMm,
                          thicknessMm: layer.thicknessMm,
                          role: layer.role,
                          materialId: lMatId,
                          materialType: lMatType,
                          grainDirection: lGrain,
                          requiresCnc,
                          hasMiter45: false,
                          baseStations: requiresCnc ? ['SAW', 'CNC', 'ASSM'] : ['SAW', 'ASSM'],
                          preserveExplicitOrder: false,
                          cncOps,
                          slotId: pKey,
                          sheetId: lSheetId,
                          finishedRadiusMm: arc.finishedRadiusMm,
                          skipSheetLimitCheck: true,
                          seamPartitionMeta: {
                            arcIndex: arc.arcIndex,
                            layerIndex: layer.layerIndex,
                            pieceIndex: pieceIdx,
                            pieceCount: lp.pieceLengthsMm.length,
                            seamIds: adjacentSeamIds,
                            usefulSheetSpanMm: lp.usefulSheetSpanMm,
                            seamJointAllowancePerSideMm: lp.seamJointAllowancePerSideMm,
                            rawPieceLengthMm: rawLenMm,
                          },
                          placementMeta: {
                            arcIndex: arc.arcIndex,
                            kind: 'SKIN_PIECE',
                            layerIndex: layer.layerIndex,
                            seamIds: adjacentSeamIds,
                          },
                        });
                      }
                    } else {
                      const rawLenMm = layer.rawCutLengthMm ?? layer.cutLengthMm;
                      const pKey = `arc${arc.arcIndex}-layer-${layer.layerIndex}-piece-0`;
                      addCurveChild({
                        partKey: pKey,
                        partName: `پوسته قوس ${arc.arcIndex + 1} لایه ${layer.layerIndex + 1} (${arc.method})`,
                        rawWidthMm: rawLenMm,
                        rawHeightMm: solvedCurve.heightMm,
                        thicknessMm: layer.thicknessMm,
                        role: layer.role,
                        materialId: lMatId,
                        materialType: lMatType,
                        grainDirection: lGrain,
                        requiresCnc,
                        hasMiter45: false,
                        baseStations: requiresCnc ? ['SAW', 'CNC', 'ASSM'] : ['SAW', 'ASSM'],
                        preserveExplicitOrder: false,
                        cncOps,
                        slotId: pKey,
                        sheetId: lSheetId,
                        finishedRadiusMm: arc.finishedRadiusMm,
                        skipSheetLimitCheck: true,
                        placementMeta: {
                          arcIndex: arc.arcIndex,
                          kind: 'SKIN_PIECE',
                          layerIndex: layer.layerIndex,
                        },
                      });
                    }
                  }

                  for (let aIdx = 0; aIdx < seamRes.auxiliaryStuds.length; aIdx++) {
                    const auxStud = seamRes.auxiliaryStuds[aIdx]!;
                    const pKey = `arc${arc.arcIndex}-aux-stud-${aIdx}-${auxStud.studId}`;
                    addCurveChild({
                      partKey: pKey,
                      partName: `استاد دوبل کمکی درز قوس ${arc.arcIndex + 1} (${auxStud.studId})`,
                      rawWidthMm: auxStud.widthMm,
                      rawHeightMm: auxStud.heightMm,
                      thicknessMm: defaultThicknessMm,
                      role: 'HIDDEN_SUBSTRUCTURE',
                      materialId: subMaterialId,
                      materialType: subMaterialType,
                      grainDirection: 'NONE',
                      requiresCnc: true,
                      hasMiter45: false,
                      baseStations: ['SAW', 'CNC', 'ASSM'],
                      preserveExplicitOrder: false,
                      cncOps: [{ type: 'AUX_DOUBLE_STUD', studId: auxStud.studId, arcIndex: arc.arcIndex }],
                      slotId: pKey,
                      sheetId: arcSheetId,
                      placementMeta: {
                        arcIndex: arc.arcIndex,
                        kind: 'AUX_STUD',
                        thetaRad: auxStud.thetaRad,
                      },
                    });
                  }
                }
              }
            }

            for (const rib of arc.ribs) {
              const pKey = rib.ribId.startsWith(`arc${arc.arcIndex}-`)
                ? rib.ribId
                : `arc${arc.arcIndex}-rib-${rib.ribId}`;
              addCurveChild({
                partKey: pKey,
                partName: `دنده قوس ${arc.arcIndex + 1} (${rib.ribId})`,
                rawWidthMm: rib.outerRadiusMm,
                rawHeightMm: rib.outerRadiusMm * 2,
                thicknessMm: defaultThicknessMm,
                role: 'HIDDEN_SUBSTRUCTURE',
                materialId: subMaterialId,
                materialType: subMaterialType,
                grainDirection: 'NONE',
                requiresCnc: true,
                hasMiter45: false,
                baseStations: ['CNC', 'ASSM'],
                preserveExplicitOrder: false,
                cncOps: [{ type: 'CURVED_RIB_CONTOUR', ribId: rib.ribId, outerRadiusMm: rib.outerRadiusMm, zMm: rib.zMm }],
                slotId: pKey,
                sheetId: arcSheetId,
                placementMeta: {
                  arcIndex: arc.arcIndex,
                  kind: 'RIB',
                  zMm: rib.zMm,
                },
              });
            }

            for (let sIdx = 0; sIdx < arc.studs.length; sIdx++) {
              const stud = arc.studs[sIdx]!;
              const pKey = `arc${arc.arcIndex}-stud-${sIdx}-${stud.studId}`;
              addCurveChild({
                partKey: pKey,
                partName: `استاد قوس ${arc.arcIndex + 1} (${stud.studId})`,
                rawWidthMm: stud.widthMm,
                rawHeightMm: stud.heightMm,
                thicknessMm: defaultThicknessMm,
                role: 'HIDDEN_SUBSTRUCTURE',
                materialId: subMaterialId,
                materialType: subMaterialType,
                grainDirection: 'NONE',
                requiresCnc: true,
                hasMiter45: false,
                baseStations: ['CNC', 'ASSM'],
                preserveExplicitOrder: false,
                cncOps: [{ type: 'VERTICAL_SLOTTED_STUD', studId: stud.studId, thetaRad: stud.thetaRad }],
                slotId: pKey,
                sheetId: arcSheetId,
                placementMeta: {
                  arcIndex: arc.arcIndex,
                  kind: 'STUD',
                  thetaRad: stud.thetaRad,
                },
              });
            }
          }

          rowBom.push(
            ...collectOptionBomAccessories({
              resolvedTree: curveTree,
              orderId,
              studioRowId: row.studioRowId,
              rowQuantity: qty,
              defaultMaterialId: materialId,
              defaultMaterialType: materialType,
              defaultThicknessMm: defaultThicknessMm,
            }),
          );

          rowPlacements3D = buildCurveArchPlacements3D({
            studioRowId: row.studioRowId,
            subPartId,
            subPieceIds,
            solvedCurve,
            childRecords: placementChildRecords,
          });

          rowCurves.push({
            partId: subPartId,
            kind: solvedCurve.kind,
            method: solvedCurve.method,
            curvatureDirection: solvedCurve.curvatureDirection,
            finishedRadiusMm: solvedCurve.finishedRadiusMm,
            sweepDeg: solvedCurve.sweepDeg,
            ribRadiusMm: solvedCurve.ribRadiusMm,
            layers: solvedCurve.layers.map(l => ({
              layerIndex: l.layerIndex,
              role: l.role,
              thicknessMm: l.thicknessMm,
              neutralAxisRadiusMm: l.neutralAxisRadiusMm,
              ...(l.rawDevelopedArcMm !== undefined ? { rawDevelopedArcMm: l.rawDevelopedArcMm } : {}),
              developedArcMm: l.developedArcMm,
              ...(l.straightStartMm !== undefined ? { straightStartMm: l.straightStartMm } : {}),
              ...(l.straightEndMm !== undefined ? { straightEndMm: l.straightEndMm } : {}),
              ...(l.trimAllowanceStartMm !== undefined ? { trimAllowanceStartMm: l.trimAllowanceStartMm } : {}),
              ...(l.trimAllowanceEndMm !== undefined ? { trimAllowanceEndMm: l.trimAllowanceEndMm } : {}),
              ...(l.rawCutLengthMm !== undefined ? { rawCutLengthMm: l.rawCutLengthMm } : {}),
              cutLengthMm: l.cutLengthMm,
              ...(l.bookmatchGroup ? { bookmatchGroup: l.bookmatchGroup } : {}),
              ...(l.grainSequence !== undefined ? { grainSequence: l.grainSequence } : {}),
            })),
            ...(solvedCurve.kerf ? { kerf: solvedCurve.kerf } : {}),
            ...(solvedCurve.segmented ? { segmented: solvedCurve.segmented } : {}),
            ...(solvedCurve.ribs.length
              ? {
                  ribs: solvedCurve.ribs.map(r => ({
                    ribId: r.ribId,
                    zMm: r.zMm,
                    outerRadiusMm: r.outerRadiusMm,
                    role: 'HIDDEN_SUBSTRUCTURE' as const,
                    sheetNestable: true as const,
                  })),
                }
              : {}),
            ...(solvedCurve.studs.length
              ? {
                  studs: solvedCurve.studs.map(st => ({
                    studId: st.studId,
                    thetaRad: st.thetaRad,
                    arcPositionMm: st.arcPositionMm,
                    widthMm: st.widthMm,
                    role: 'HIDDEN_SUBSTRUCTURE' as const,
                    sheetNestable: true as const,
                  })),
                }
              : {}),
            arcs: solvedCurve.arcs.map(a => ({
              arcIndex: a.arcIndex,
              method: a.method,
              curvatureDirection: a.curvatureDirection,
              finishedRadiusMm: a.finishedRadiusMm,
              sweepDeg: a.sweepDeg,
              ribRadiusMm: a.ribRadiusMm,
              leadingStraightMm: a.leadingStraightMm,
              trailingStraightMm: a.trailingStraightMm,
              ...(a.trimAllowanceStartMm !== undefined ? { trimAllowanceStartMm: a.trimAllowanceStartMm } : {}),
              ...(a.trimAllowanceEndMm !== undefined ? { trimAllowanceEndMm: a.trimAllowanceEndMm } : {}),
              ...(a.grainDirection !== undefined ? { grainDirection: a.grainDirection } : {}),
              layers: a.layers.map(l => ({
                layerIndex: l.layerIndex,
                role: l.role,
                thicknessMm: l.thicknessMm,
                neutralAxisRadiusMm: l.neutralAxisRadiusMm,
                ...(l.rawDevelopedArcMm !== undefined ? { rawDevelopedArcMm: l.rawDevelopedArcMm } : {}),
                developedArcMm: l.developedArcMm,
                ...(l.straightStartMm !== undefined ? { straightStartMm: l.straightStartMm } : {}),
                ...(l.straightEndMm !== undefined ? { straightEndMm: l.straightEndMm } : {}),
                ...(l.trimAllowanceStartMm !== undefined ? { trimAllowanceStartMm: l.trimAllowanceStartMm } : {}),
                ...(l.trimAllowanceEndMm !== undefined ? { trimAllowanceEndMm: l.trimAllowanceEndMm } : {}),
                ...(l.rawCutLengthMm !== undefined ? { rawCutLengthMm: l.rawCutLengthMm } : {}),
                cutLengthMm: l.cutLengthMm,
              })),
              ...(a.kerf ? { kerf: a.kerf } : {}),
              ...(a.segmented ? { segmented: a.segmented } : {}),
              ...(a.ribs.length
                ? {
                    ribs: a.ribs.map(r => ({
                      ribId: r.ribId,
                      zMm: r.zMm,
                      outerRadiusMm: r.outerRadiusMm,
                      role: 'HIDDEN_SUBSTRUCTURE' as const,
                      sheetNestable: true as const,
                    })),
                  }
                : {}),
              ...(a.studs.length
                ? {
                    studs: a.studs.map(st => ({
                      studId: st.studId,
                      thetaRad: st.thetaRad,
                      arcPositionMm: st.arcPositionMm,
                      widthMm: st.widthMm,
                      role: 'HIDDEN_SUBSTRUCTURE' as const,
                      sheetNestable: true as const,
                    })),
                  }
                : {}),
            })),
          });
        }

        const couplings = parseSlotCouplingsForRow(
          sp.slotCouplings,
          subPartId,
          subMaterialId,
          standards.slotClearanceMm,
        );
        rowSlotCouplingRecords.push(...couplings.records);
        rowSlotCouplings.push(...couplings.records);
        rowIssues.push(...couplings.issues);
      }
    }
  } else if (row.kind === 'COMPOSITE_PROJECT') {
    const parsedProj = studioCompositeProjectSpecSchema.safeParse(row.spec);
    const parentSubPartId = partId(orderId, row.studioRowId, 'composite-project');
    if (!parsedProj.success) {
      rowIssues.push({
        code: 'COMPOSITE_PROJECT_INVALID_SPEC',
        severity: 'BLOCKED',
        message: parsedProj.error.issues[0]?.message ?? `Row ${row.studioRowId} COMPOSITE_PROJECT spec is invalid.`,
        anchor: { partId: parentSubPartId, field: 'spec' },
      });
    } else {
      const proj: StudioCompositeProjectSpec = parsedProj.data;
      const qty = row.quantity;
      const bindingMode = proj.bindingMode ?? defaultBindingMode;
      const projMatId = proj.materialId ?? defaultMaterialId;
      const projMatType = proj.materialType ?? defaultMaterialType;

      const projRoute = buildSequencedRoute(
        {
          stations: (proj.assemblyRoute?.length ? proj.assemblyRoute : ['ASSM', 'QC_PACK']) as Station[],
          profile: null,
          preserveExplicitOrder: false,
          coating: proj.finish,
          hasEdgeBanding: false,
          requiresCnc: false,
          partId: parentSubPartId,
        },
        rowIssues,
      );

      const parentPieceIds: string[] = [];
      for (let q = 1; q <= qty; q++) {
        const pInst = pieceInstanceId(parentSubPartId, `proj-${q}`);
        parentPieceIds.push(pInst);
        rowPieces.push({
          pieceInstanceId: pInst,
          partId: parentSubPartId,
          studioRowId: row.studioRowId,
          pieceIndex: q,
        });
      }

      const stagedChildPlacements: Array<{ unitIndex: number; placement: AssemblyPlacement3D }> = [];
      let maxBoundX = 1;
      let maxBoundY = 1;
      let maxBoundZ = 1;
      const unitPieceId = (origId: string, q: number): string =>
        qty === 1 ? origId : `${origId}__u${q + 1}`;

      for (let sIdx = 0; sIdx < proj.subItems.length; sIdx++) {
        const sub = proj.subItems[sIdx]!;
        const t3d = sub.transform3D;
        const rotRad = (t3d.rotYDeg * Math.PI) / 180;
        const cosR = Math.cos(rotRad);
        const sinR = Math.sin(rotRad);

        const shiftVec = (p: { x: number; y: number; z: number }) => ({
          x: round2(t3d.xMm + p.x * cosR + p.z * sinR),
          y: round2(t3d.yMm + p.y),
          z: round2(t3d.zMm - p.x * sinR + p.z * cosR),
        });
        const rotateDir = (v: { x: number; y: number; z: number }) => ({
          x: round3(v.x * cosR + v.z * sinR),
          y: v.y,
          z: round3(-v.x * sinR + v.z * cosR),
        });

        if (sub.kind === 'ACCESSORY') {
          const accSpec = sub.spec as Record<string, unknown>;
          const accW = isPositiveFiniteNumber(accSpec.widthMm) ? accSpec.widthMm : 400;
          const accH = isPositiveFiniteNumber(accSpec.heightMm) ? accSpec.heightMm : 18;
          const accD = isPositiveFiniteNumber(accSpec.depthMm) ? accSpec.depthMm : 300;
          const accMode =
            accSpec.mode === 'HARDWARE_ACCESSORY' ? 'HARDWARE_ACCESSORY' : 'INDEPENDENT_PART';
          const accKind =
            accSpec.kind === 'CAPITAL' || accSpec.kind === 'STEMWARE_RACK' ? accSpec.kind : 'SHELF';
          const accPartId = partId(orderId, row.studioRowId, `sub-${sub.subItemId}`);

          const accBom = createAccessoryBomItem({
            studioRowId: row.studioRowId,
            partId: accPartId,
            partKey: `sub-${sub.subItemId}`,
            accessory: {
              id: sub.subItemId,
              bomKind: accMode,
              kind: accKind,
              mode: accMode,
              quantity: 1,
              sheetNestable: accMode === 'INDEPENDENT_PART',
              materialCostExempt: accMode === 'HARDWARE_ACCESSORY',
              widthMm: accW,
              heightMm: accD,
              depthMm: accD,
              thicknessMm: accH,
              ...(typeof accSpec.materialId === 'string' ? { materialId: accSpec.materialId } : {}),
              ...(typeof accSpec.materialType === 'string' ? { materialType: accSpec.materialType } : {}),
              ...(typeof accSpec.sku === 'string' ? { sku: accSpec.sku } : {}),
              ...(sub.label ? { label: sub.label } : {}),
            },
            rowQuantity: qty,
            defaultMaterialId: projMatId,
            defaultMaterialType: projMatType,
            defaultThicknessMm: accH,
          });
          accBom.assemblyGroupId = sub.assemblyGroupId ?? null;
          if (accBom.cncOps.length > 0) {
            appendCncExporterSupportIssues(accBom.partId, accBom.cncOps, standards, rowIssues);
          }
          rowBom.push(accBom);

          for (let q = 0; q < qty; q++) {
            const pInstId = parentPieceIds[q]!;
            const cInstId = pieceInstanceId(accPartId, String(q + 1));
            const slotId = `proj-${q + 1}-${sub.subItemId}`;
            const binding: AssemblyBinding =
              bindingMode === 'STRICT_SLOT_BINDING'
                ? { mode: 'STRICT_SLOT_BINDING', parentPieceId: pInstId, slotId }
                : { mode: 'DYNAMIC_POOL_BINDING', poolId: `pool-${orderId}-${row.studioRowId}`, parentPieceId: pInstId };

            if (accBom.sheetNestable) {
              rowPieces.push({
                pieceInstanceId: cInstId,
                partId: accPartId,
                studioRowId: row.studioRowId,
                pieceIndex: q + 1,
                binding,
              });
              rowBindings.push({
                parentPartId: parentSubPartId,
                parentPieceInstanceId: pInstId,
                childPartId: accPartId,
                childPieceInstanceId: cInstId,
                bindingMode,
                slotId: bindingMode === 'STRICT_SLOT_BINDING' ? slotId : null,
              });
            }

            const pos = shiftVec({ x: 0, y: accH / 2, z: 0 });
            const rotExp = rotateDir({ x: 0, y: 40, z: 0 });
            maxBoundX = Math.max(maxBoundX, Math.abs(pos.x) + accW / 2);
            maxBoundY = Math.max(maxBoundY, pos.y + accH / 2);
            maxBoundZ = Math.max(maxBoundZ, Math.abs(pos.z) + accD / 2);

            stagedChildPlacements.push({
              unitIndex: q,
              placement: {
                partId: accPartId,
                pieceInstanceId: cInstId,
                studioRowId: row.studioRowId,
                partKey: `sub-${sub.subItemId}`,
                partKind: 'COMPONENT',
                materialRole: 'VISIBLE_FACADE',
                originConvention: 'PART_CENTER',
                axisConvention: 'RIGHT_HANDED_Y_UP_MM',
                rotationOrder: 'XYZ',
                placementMode: 'ASSEMBLED',
                dimsMm: { widthMm: accW, heightMm: accH, depthMm: accD },
                positionMm: pos,
                rotationRad: { x: 0, y: round3(rotRad), z: 0 },
                frontFaceNormal: rotateDir({ x: 0, y: 0, z: 1 }),
                grainAxis: 'NONE',
                parentAssemblyId: pInstId,
                jointAnchors: [],
                explosionVector: { dx: rotExp.x, dy: rotExp.y, dz: rotExp.z },
              },
            });
          }
          continue;
        }

        const childRow: StudioRow = {
          studioRowId: `${row.studioRowId}__${sub.subItemId}`,
          quantity: 1,
          kind: sub.kind,
          options: sub.options,
          partEdges: sub.partEdges,
          spec: {
            ...(proj.materialId && sub.spec.materialId === undefined ? { materialId: proj.materialId } : {}),
            ...(proj.materialType && sub.spec.materialType === undefined ? { materialType: proj.materialType } : {}),
            ...(proj.finish && sub.spec.finish === undefined ? { finish: proj.finish } : {}),
            ...sub.spec,
          },
        };
        const childOut = compileSingleStudioRow(childRow, { orderId, standards, defaults, projectSettings });
        rowIssues.push(...childOut.rowIssues);
        dfmParts.push(...childOut.dfmParts);
        rowSlotCouplingRecords.push(...childOut.slotCouplings);
        rowCanvases.push(...childOut.compiledRow.resolvedFaceCanvases);
        rowCols.push(...childOut.compiledRow.columnGeometries);
        rowCurves.push(...childOut.compiledRow.curveDevelopments);
        rowSeams.push(...childOut.compiledRow.seamPlacements);
        rowSlotCouplings.push(...childOut.compiledRow.slotCouplings);
        rowMetrics.push(...childOut.compiledRow.cncCrossSectionMetrics);
        rowAssemblyGroups.push(...childOut.compiledRow.assemblyGroups);
        rowManufacturingBlanks.push(...childOut.compiledRow.manufacturingBlanks);
        rowFinishedPieces.push(...childOut.compiledRow.finishedPieces);
        rowSurfaceSummaries.push(...childOut.compiledRow.surfaceSummaries);

        const childPieceByPartId = new Map<string, CanonicalLogicalPiece[]>();
        for (const lp of childOut.compiledRow.logicalPieces) {
          const arr = childPieceByPartId.get(lp.partId) ?? [];
          arr.push(lp);
          childPieceByPartId.set(lp.partId, arr);
        }

        for (const cb of childOut.compiledRow.bomItems) {
          rowBom.push({
            ...cb,
            studioRowId: row.studioRowId,
            partKey: `${sub.subItemId}-${cb.partKey}`,
            quantity: cb.quantity * qty,
            ...(sub.assemblyGroupId !== undefined ? { assemblyGroupId: sub.assemblyGroupId } : {}),
          });

          const childLogical = childPieceByPartId.get(cb.partId) ?? [];
          for (let q = 0; q < qty; q++) {
            const pInstId = parentPieceIds[q]!;
            for (const lp of childLogical) {
              const repInstId = unitPieceId(lp.pieceInstanceId, q);
              const repPieceIndex = q * childLogical.length + lp.pieceIndex;
              if (lp.binding) {
                const remappedBinding: AssemblyBinding =
                  lp.binding.mode === 'STRICT_SLOT_BINDING'
                    ? {
                        ...lp.binding,
                        parentPieceId: unitPieceId(lp.binding.parentPieceId, q),
                      }
                    : {
                        ...lp.binding,
                        ...(lp.binding.parentPieceId !== undefined
                          ? { parentPieceId: unitPieceId(lp.binding.parentPieceId, q) }
                          : {}),
                      };
                rowPieces.push({
                  ...lp,
                  pieceInstanceId: repInstId,
                  pieceIndex: repPieceIndex,
                  studioRowId: row.studioRowId,
                  binding: remappedBinding,
                });
              } else {
                const slotId = qty === 1
                  ? `proj-${sub.subItemId}-${cb.partKey}`
                  : `proj-${q + 1}-${sub.subItemId}-${cb.partKey}`;
                const binding: AssemblyBinding =
                  bindingMode === 'STRICT_SLOT_BINDING'
                    ? { mode: 'STRICT_SLOT_BINDING', parentPieceId: pInstId, slotId }
                    : { mode: 'DYNAMIC_POOL_BINDING', poolId: `pool-${orderId}-${row.studioRowId}`, parentPieceId: pInstId };
                rowPieces.push({
                  ...lp,
                  pieceInstanceId: repInstId,
                  pieceIndex: repPieceIndex,
                  studioRowId: row.studioRowId,
                  binding,
                });
                rowBindings.push({
                  parentPartId: parentSubPartId,
                  parentPieceInstanceId: pInstId,
                  childPartId: cb.partId,
                  childPieceInstanceId: repInstId,
                  bindingMode,
                  slotId: bindingMode === 'STRICT_SLOT_BINDING' ? slotId : null,
                });
              }
            }
          }
        }

        for (let q = 0; q < qty; q++) {
          for (const cbBind of childOut.compiledRow.assemblyBindings) {
            rowBindings.push({
              ...cbBind,
              parentPieceInstanceId: unitPieceId(cbBind.parentPieceInstanceId, q),
              childPieceInstanceId: unitPieceId(cbBind.childPieceInstanceId, q),
            });
          }
        }

        for (const cp of childOut.compiledRow.placements3D) {
          if (
            cp.partKind === 'SUB_ASSEMBLY' &&
            (sub.kind === 'PARAMETRIC_ASSEMBLY' || sub.kind === 'LINEAR_TRIM')
          ) {
            continue;
          }
          const shiftedPos = shiftVec(cp.positionMm);
          const rotNormal = rotateDir(cp.frontFaceNormal);
          const rotExp = rotateDir({
            x: cp.explosionVector.dx,
            y: cp.explosionVector.dy,
            z: cp.explosionVector.dz,
          });
          const totalRotY = cp.rotationRad.y + rotRad;
          const absCos = Math.abs(Math.cos(totalRotY));
          const absSin = Math.abs(Math.sin(totalRotY));
          const halfBoundX = (cp.dimsMm.widthMm * absCos + cp.dimsMm.depthMm * absSin) / 2;
          const halfBoundZ = (cp.dimsMm.widthMm * absSin + cp.dimsMm.depthMm * absCos) / 2;
          maxBoundX = Math.max(maxBoundX, Math.abs(shiftedPos.x) + halfBoundX);
          maxBoundY = Math.max(maxBoundY, shiftedPos.y + cp.dimsMm.heightMm / 2);
          maxBoundZ = Math.max(maxBoundZ, Math.abs(shiftedPos.z) + halfBoundZ);

          for (let q = 0; q < qty; q++) {
            stagedChildPlacements.push({
              unitIndex: q,
              placement: {
                ...cp,
                pieceInstanceId: unitPieceId(cp.pieceInstanceId, q),
                studioRowId: row.studioRowId,
                positionMm: shiftedPos,
                rotationRad: {
                  x: cp.rotationRad.x,
                  y: round3(totalRotY),
                  z: cp.rotationRad.z,
                },
                frontFaceNormal: rotNormal,
                parentAssemblyId:
                  cp.partKind === 'COMPONENT'
                    ? parentPieceIds[q]!
                    : cp.parentAssemblyId
                      ? unitPieceId(cp.parentAssemblyId, q)
                      : parentPieceIds[q]!,
                explosionVector: { dx: rotExp.x, dy: rotExp.y, dz: rotExp.z },
              },
            });
          }
        }
      }

      const subW = roundToCutPrecisionMm(Math.max(100, maxBoundX * 2));
      const subH = roundToCutPrecisionMm(Math.max(100, maxBoundY));
      const subD = roundToCutPrecisionMm(Math.max(100, maxBoundZ * 2));

      rowBom.unshift({
        studioRowId: row.studioRowId,
        partId: parentSubPartId,
        partKey: 'composite-project',
        partName: proj.partName ?? row.label ?? `پروژه ترکیبی (${row.studioRowId})`,
        partKind: 'SUB_ASSEMBLY',
        bomKind: 'SUB_ASSEMBLY',
        materialRole: 'VISIBLE_FACADE',
        sheetNestable: false,
        materialCostExempt: true,
        finishedDims: { widthMm: subW, heightMm: subH },
        cutDims: { widthMm: subW, heightMm: subH },
        rawCutDims: { widthMm: subW, heightMm: subH },
        thicknessMm: defaultThicknessMm,
        quantity: qty,
        materialId: projMatId,
        materialType: projMatType,
        grainDirection: 'NONE',
        edgeBandsMm: {},
        route: projRoute,
        requiresCnc: false,
        hasMiter45: false,
        cncOps: [],
      });

      const unitGapMm = 80;
      const parentPlacements: AssemblyPlacement3D[] = parentPieceIds.map((pInstId, q) => ({
        partId: parentSubPartId,
        pieceInstanceId: pInstId,
        studioRowId: row.studioRowId,
        partKey: 'composite-project',
        partKind: 'SUB_ASSEMBLY',
        materialRole: 'VISIBLE_FACADE',
        originConvention: 'PART_CENTER',
        axisConvention: 'RIGHT_HANDED_Y_UP_MM',
        rotationOrder: 'XYZ',
        placementMode: 'ASSEMBLED',
        dimsMm: { widthMm: subW, heightMm: subH, depthMm: subD },
        positionMm: { x: round2(q * (subW + unitGapMm)), y: round2(subH / 2), z: 0 },
        rotationRad: { x: 0, y: 0, z: 0 },
        frontFaceNormal: { x: 0, y: 0, z: 1 },
        grainAxis: 'NONE',
        parentAssemblyId: null,
        jointAnchors: [],
        explosionVector: { dx: 0, dy: 0, dz: 0 },
      }));

      const childPlacements: AssemblyPlacement3D[] = stagedChildPlacements.map(({ unitIndex, placement }) => {
        if (unitIndex === 0) return placement;
        return {
          ...placement,
          positionMm: {
            ...placement.positionMm,
            x: round2(placement.positionMm.x + unitIndex * (subW + unitGapMm)),
          },
        };
      });

      rowPlacements3D = [...parentPlacements, ...childPlacements];
    }
  } else if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const parentSubPartId = partId(orderId, row.studioRowId, 'parametric-assembly');
    const verCheck = validateSchemaVersion(row.spec);
    if (!verCheck.ok) {
      rowIssues.push({
        ...verCheck.issue,
        anchor: { ...verCheck.issue.anchor, partId: parentSubPartId },
      });
    } else {
      const parsedAsm = parametricAssemblySpecSchema.safeParse(row.spec);
      if (!parsedAsm.success) {
        rowIssues.push({
          code: 'PARAMETRIC_INVALID_SPEC',
          severity: 'BLOCKED',
          message: parsedAsm.error.issues[0]?.message ?? `Row ${row.studioRowId} PARAMETRIC_ASSEMBLY spec is invalid.`,
          anchor: { partId: parentSubPartId, field: 'spec' },
        });
      } else {
        const solvedAsm = solveParametricAssembly(parsedAsm.data, {
          projectSettings,
          defaultThicknessMm,
          checkCollisions:
            parsedAsm.data.assemblyKind === 'CARCASS' || parsedAsm.data.constraints.length > 0,
        });
        const profile = solvedAsm.spec.furnitureConfig?.roomCalibration ? standards.roomCalibration : undefined;
        if(solvedAsm.spec.furnitureConfig?.roomCalibration && (!profile||JSON.stringify(roomCalibrationSchema.safeParse(solvedAsm.spec.furnitureConfig.roomCalibration).data)!==JSON.stringify(profile)))
          rowIssues.push({code:'INVALID_DIMENSIONS',severity:'BLOCKED',message:'کالیبراسیون یونیت را دوباره اعمال کن.',anchor:{partId:parentSubPartId,field:'roomCalibration'}});
        const web = profile?.web ?? standards.minRemainingWebMm;
        const cutter = profile?.cutter ?? projectToolDiameterMm;
        rowParametricAssembly = solvedAsm;
        rowIssues.push(...solvedAsm.issues);
        if (solvedAsm.parts.length === 0) {
          rowIssues.push({
            code: 'EMPTY_ASSEMBLY',
            severity: 'BLOCKED',
            message: 'برای تولید، حداقل یک قطعه به مونتاژ اضافه کنید.',
            anchor: { field: 'parts' },
          });
        }
        for (const conflict of solvedAsm.overrideConflicts) {
          if (conflict.field !== 'part') continue;
          rowIssues.push({
            code: 'PART_OVERRIDE_CONFLICT',
            severity: 'BLOCKED',
            message: conflict.reason,
            anchor: { partId: conflict.partId, field: 'overrideConflicts' },
          });
        }

        const qty = row.quantity;
        const asmMatId = parsedAsm.data.materialId ?? defaultMaterialId;
        const asmMatType = parsedAsm.data.materialType ?? defaultMaterialType;

        const parentRoute = buildSequencedRoute(
          {
            stations: ['ASSM', 'QC_PACK'],
            profile: null,
            preserveExplicitOrder: false,
            coating: parsedAsm.data.finish,
            hasEdgeBanding: false,
            requiresCnc: false,
            partId: parentSubPartId,
          },
          rowIssues,
        );

        const parentPieceIds: string[] = [];
        for (let q = 1; q <= qty; q++) {
          const pInst = pieceInstanceId(parentSubPartId, `asm-${q}`);
          parentPieceIds.push(pInst);
          rowPieces.push({
            pieceInstanceId: pInst,
            partId: parentSubPartId,
            studioRowId: row.studioRowId,
            pieceIndex: q,
          });
        }

        const subW = roundToCutPrecisionMm(solvedAsm.spec.overallDimsMm.lengthMm);
        const subH = roundToCutPrecisionMm(solvedAsm.spec.overallDimsMm.heightMm);
        const subD = roundToCutPrecisionMm(solvedAsm.spec.overallDimsMm.depthMm);

        // Parent SUB_ASSEMBLY is NEVER sheetNestable and NEVER billed as sheet material (`T01`)
        rowBom.push({
          studioRowId: row.studioRowId,
          partId: parentSubPartId,
          partKey: 'parametric-assembly',
          partName: parsedAsm.data.partName ?? row.label ?? `مجموعه پارامتریک (${row.studioRowId})`,
          partKind: 'SUB_ASSEMBLY',
          bomKind: 'SUB_ASSEMBLY',
          materialRole: 'VISIBLE_FACADE',
          sheetNestable: false,
          materialCostExempt: true,
          finishedDims: { widthMm: subW, heightMm: subH },
          cutDims: { widthMm: subW, heightMm: subH },
          rawCutDims: { widthMm: subW, heightMm: subH },
          thicknessMm: defaultThicknessMm,
          quantity: qty,
          materialId: asmMatId,
          materialType: asmMatType,
          grainDirection: 'NONE',
          edgeBandsMm: {},
          route: parentRoute,
          requiresCnc: false,
          hasMiter45: false,
          cncOps: [],
        });

        const unitGapMm = 80;
        for (let q = 0; q < qty; q++) {
          rowPlacements3D.push({
            partId: parentSubPartId,
            pieceInstanceId: parentPieceIds[q]!,
            studioRowId: row.studioRowId,
            partKey: 'parametric-assembly',
            partKind: 'SUB_ASSEMBLY',
            materialRole: 'VISIBLE_FACADE',
            originConvention: 'PART_CENTER',
            axisConvention: 'RIGHT_HANDED_Y_UP_MM',
            rotationOrder: 'XYZ',
            placementMode: 'ASSEMBLED',
            dimsMm: { widthMm: subW, heightMm: subH, depthMm: subD },
            positionMm: { x: round2(q * (subW + unitGapMm)), y: round2(subH / 2), z: 0 },
            rotationRad: { x: 0, y: 0, z: 0 },
            frontFaceNormal: { x: 0, y: 0, z: 1 },
            grainAxis: 'NONE',
            parentAssemblyId: null,
            jointAnchors: [],
            explosionVector: { dx: 0, dy: 0, dz: 0 },
          });
        }

        // Compile active child parts (note: `hiddenInScene` stays in BOM, pricing, and nesting per `E04`)
        try{linkedDoors(solvedAsm.spec.parts)}catch(e){
          rowIssues.push({code:'INVALID_DIMENSIONS',severity:'BLOCKED',message:(e as Error).message,anchor:{field:'roomMotion'}});
        }
        for (const sp of solvedAsm.parts) {
          if (sp.visibilityFlags.excludeFromBuild) continue;

          const childPartId = partId(orderId, row.studioRowId, sp.partId);
          if (sp.metadata?.reliefContourMm !== undefined) {
            rowIssues.push({
              severity: 'BLOCKED',
              code: 'RELIEF_TOOLPATH_REQUIRED',
              anchor: { partId: childPartId, field: 'metadata.reliefContourMm' },
              message: 'مسیر برش دور قطعهٔ برجسته هنوز برای تولید تأیید نشده است.',
            });
          }
          const hasExplicitPartMat = Boolean(sp.overrides?.materialId?.isOverridden);
          const isGlassPart = Boolean(sp.isGlass || sp.semanticRole === 'GLASS_INFILL');
          const isHardwarePart = Boolean(sp.isHardwareAccessory);
          const isConcealedMatPart =
            sp.visibilityFlags.concealedStructure && !isHardwarePart && !isGlassPart;
          const backAsmMatId =
            sp.semanticRole === 'BACK' ? parsedAsm.data.backPanel?.materialId : undefined;
          const backAsmMatType =
            sp.semanticRole === 'BACK' ? parsedAsm.data.backPanel?.materialType : undefined;

          const rawMatId = hasExplicitPartMat
            ? (sp.materialId ?? defaultSubMaterialId)
            : isConcealedMatPart
              ? (backAsmMatId ??
                  parsedAsm.data.substructureMaterialId ??
                  projectSettings?.concealedParts?.materialId ??
                  sp.materialId ??
                  defaults.substructureMaterialId ??
                  defaultSubMaterialId)
              : (sp.materialId ?? asmMatId);
          const matRes = resolveMaterialReference(rawMatId);
          const effectiveMatId = matRes.materialId || rawMatId;
          const effectiveMatType =
            (hasExplicitPartMat ? sp.materialType : undefined) ??
            (isConcealedMatPart
              ? (backAsmMatType ??
                  parsedAsm.data.substructureMaterialType ??
                  projectSettings?.concealedParts?.materialType ??
                  matRes.profile?.nameFa ??
                  sp.materialType ??
                  defaultSubMaterialType)
              : (sp.materialType ?? matRes.profile?.nameFa ?? asmMatType));

          const isGlass = Boolean(isGlassPart || matRes.profile?.materialKind === 'GLASS');
          const isHardware = isHardwarePart;
          if (!isHardware && matRes.profile) {
            const tIssue = validateMaterialThickness(matRes.profile, sp.effectiveThicknessMm, {
              toleranceMm: profile?.stockTolerance,
              partId: childPartId,
              materialId: effectiveMatId,
            });
            if (tIssue) rowIssues.push(profile?{...tIssue,message:sp.label+' · ضخامت '+sp.effectiveThicknessMm+' با '+matRes.profile.nameFa+' و اختلاف مجاز '+profile.stockTolerance+' سازگار نیست.'}:tIssue);
          }
          let sheetNestable = sp.sheetNestable ?? (!isGlass && !isHardware);
          const materialCostExempt = sp.materialCostExempt ?? isHardware;

          const finishedDims: Dimensions = {
            widthMm: sp.computedFinishedDimsMm.widthMm,
            heightMm: sp.computedFinishedDimsMm.heightMm,
          };
          let bendDevelopment:BendSheet|undefined;
          if(sp.metadata?.doorBend!==undefined){
            try{
              if(sp.semanticRole!=='DOOR'||sp.metadata.roomOutline||sp.metadata.roomYaw!==undefined||
                sp.metadata.roomFittings||sp.metadata.boardDrilling||sp.metadata.boardOffsets||
                Object.values(sp.faces).some(f=>f.surface||f.canvas||f.features?.length||f.cncOps?.length)||
                Object.values(sp.edgeBandsMm??{}).some(v=>Number(v)>0))
                throw Error('برای خم استوانه‌ای در صاف و بدون عملیات، نوار یا یراق انتخاب کن.');
              if((sp.metadata.doorBend as {crossRise?:number})?.crossRise!==undefined){
                const compound=compoundDoor(finishedDims.widthMm,finishedDims.heightMm,sp.effectiveThicknessMm,sp.metadata.doorBend,effectiveMatId);
                if(compound.approved){
                  finishedDims.widthMm=compound.approved.width;
                  finishedDims.heightMm=compound.approved.height;
                }else{
                  sheetNestable=false;
                  rowIssues.push({code:'INVALID_DIMENSIONS',severity:'BLOCKED',message:PRESS_REVIEW,anchor:{partId:childPartId,field:'doorBend.stock'}});
                }
              }else{
              bendDevelopment=developDoor(finishedDims.widthMm,sp.effectiveThicknessMm,sp.metadata.doorBend);
              finishedDims.widthMm=bendDevelopment.blankMm;
              }
            }catch(error){
              rowIssues.push({code:'INVALID_DIMENSIONS',severity:'BLOCKED',message:error instanceof Error?error.message:'خم نامعتبر است.',
                anchor:{partId:childPartId,field:'doorBend'}});
              continue;
            }
          }
          // Finished coordinates are independent from stock. Only straight edges can be inferred.
          const autoBands:EdgeBands = {};
          if(profile && !sp.metadata?.roomOutline && !sp.metadata?.doorBend) {
            if(['DOOR','DRAWER_FRONT'].includes(sp.semanticRole) && profile.faceEdge)
              Object.assign(autoBands,{L1:profile.faceEdge,L2:profile.faceEdge,W1:profile.faceEdge,W2:profile.faceEdge});
            if(['SIDE_LEFT','SIDE_RIGHT','DIVIDER','SHELF','TOP','BOTTOM'].includes(sp.semanticRole) && profile.bodyEdge)
              autoBands.W1=profile.bodyEdge;
          }
          const bandSpec=sp.edgeBandsMm ?? autoBands;
          const deductBands=profile ? profile.deduct : activeCalc?.edgeAndCutting.deductEdgeBandFromCut !== false;
          const paramIgnoreUnder = profile ? (deductBands ? 0 : 10000) :
            activeCalc && !activeCalc.edgeAndCutting.deductEdgeBandFromCut
              ? 999
              : (sp.ignoreUnderMm ?? activeCalc?.edgeAndCutting.deductEdgeBandMinMm ?? 0.5);
          const dimBreakdown = computePartDimensionBreakdown({
            finishedDims,
            edgeBandsMm: bandSpec,
            ignoreUnderMm: paramIgnoreUnder,
            pressOversizePerSideMm: sp.pressOversizePerSideMm ?? 0,
            cncTrimOversizePerSideMm: sp.cncTrimOversizePerSideMm ?? 0,
          });

          if (!dimBreakdown.ok) {
            rowIssues.push({
              code: 'INVALID_DIMENSIONS',
              severity: 'BLOCKED',
              message: dimBreakdown.message,
              anchor: { partId: childPartId, field: 'dimsMm' },
            });
            continue;
          }

          const childCncOps: Record<string, unknown>[] = [];
          let maxFrontDepthMm = 0;
          const isChildFacade = sp.semanticRole === 'DOOR' || sp.semanticRole === 'DRAWER_FRONT';
          const baseChildGrain: SkinGrainDirection = sp.grainDirection ?? 'NONE';
          const childGrain: SkinGrainDirection =
            activeCalc?.edgeAndCutting.grainPolicy === 'FREE_ALL'
              ? 'NONE'
              : activeCalc?.edgeAndCutting.grainPolicy === 'LOCK_VERTICAL_FACADES' && isChildFacade && baseChildGrain === 'NONE'
                ? 'LENGTHWISE'
                : baseChildGrain;

          for (const faceSpec of Object.values(sp.faces)) {
            if (faceSpec.cncOps && faceSpec.cncOps.length > 0) {
              childCncOps.push(...faceSpec.cncOps);
            }
            if (faceSpec.canvas || faceSpec.surface || (faceSpec.features && faceSpec.features.length > 0)) {
              const sPlan = solveSurfaceSpec({
                faceId: faceSpec.faceId,
                partId: childPartId,
                panelWidthMm: finishedDims.widthMm,
                panelHeightMm: finishedDims.heightMm,
                panelThicknessMm: sp.effectiveThicknessMm,
                minRemainingWebMm: web,
                ...(cutter !== undefined ? { toolDiameterMm: cutter } : {}),
                canvas: faceSpec.canvas,
                surface: faceSpec.surface,
                ...(faceSpec.features ? { faceFeatures: faceSpec.features as never } : {}),
              });
              rowIssues.push(...sPlan.issues);
              childCncOps.push(...sPlan.cncOps);
              maxFrontDepthMm = Math.max(maxFrontDepthMm, sPlan.maxFrontDepthMm);
              if (sPlan.innerFrame && sPlan.status !== 'BLOCKED') {
                rowCanvases.push({
                  faceId: sPlan.faceId,
                  faceWidthMm: sPlan.panelWidthMm,
                  faceHeightMm: sPlan.panelHeightMm,
                  innerFrame: sPlan.innerFrame,
                  dividers: sPlan.dividers,
                  zones: sPlan.zones,
                  partId: childPartId,
                  studioRowId: row.studioRowId,
                  materialId: effectiveMatId,
                  ...(sp.finish ? { finish: sp.finish } : {}),
                  grainDirection: childGrain,
                  cncOps: sPlan.cncOps,
                });
              }
              rowSurfaceSummaries.push({
                studioRowId: row.studioRowId,
                ...sPlan.summary,
              });
              for (const cons of sPlan.consumables) {
                const consKey = `consumable-${sp.partId}-${cons.id}`;
                rowBom.push(
                  createConsumableBomItem({
                    studioRowId: row.studioRowId,
                    partId: partId(orderId, row.studioRowId, consKey),
                    partKey: consKey,
                    consumable: cons,
                    quantity: qty,
                    faceId: sPlan.faceId,
                  }),
                );
              }
              for (const acc of sPlan.accessories) {
                const accKey = `accessory-${sp.partId}-${acc.id}`;
                rowBom.push(
                  createAccessoryBomItem({
                    studioRowId: row.studioRowId,
                    partId: partId(orderId, row.studioRowId, accKey),
                    partKey: accKey,
                    accessory: acc,
                    rowQuantity: qty,
                    defaultMaterialId: effectiveMatId,
                    defaultMaterialType: effectiveMatType,
                    defaultThicknessMm: sp.effectiveThicknessMm,
                    faceId: sPlan.faceId,
                  }),
                );
              }
              for (const glass of sPlan.glassInfills) {
                const glassKey = `glass-${sp.partId}-${glass.id}`;
                const glassRoute = buildSequencedRoute(
                  {
                    stations: ['GLASS', 'QC_PACK'],
                    profile: null,
                    preserveExplicitOrder: false,
                    hasEdgeBanding: false,
                    requiresCnc: false,
                    partId: partId(orderId, row.studioRowId, glassKey),
                  },
                  rowIssues,
                );
                rowBom.push({
                  studioRowId: row.studioRowId,
                  partId: partId(orderId, row.studioRowId, glassKey),
                  partKey: glassKey,
                  partName: glass.label,
                  partKind: 'COMPONENT',
                  bomKind: 'INDEPENDENT_PART',
                  materialRole: 'VISIBLE_FACADE',
                  sheetNestable: false,
                  materialCostExempt: false,
                  finishedDims: { widthMm: glass.widthMm, heightMm: glass.heightMm },
                  cutDims: { widthMm: glass.widthMm, heightMm: glass.heightMm },
                  rawCutDims: { widthMm: glass.widthMm, heightMm: glass.heightMm },
                  thicknessMm: glass.thicknessMm,
                  quantity: qty,
                  materialId: glass.materialId,
                  materialType: glass.materialType,
                  grainDirection: 'NONE',
                  edgeBandsMm: {},
                  route: glassRoute,
                  requiresCnc: false,
                  hasMiter45: false,
                  cncOps: [],
                });
              }
              for (const pvPart of sPlan.positiveVolumeBomParts) {
                const pvKey = `${sp.partId}-${pvPart.partKey}`;
                rowBom.push(
                  createPositiveVolumeBomItem({
                    studioRowId: row.studioRowId,
                    partId: partId(orderId, row.studioRowId, pvKey),
                    partKey: pvKey,
                    partSpec: pvPart,
                    rowQuantity: qty,
                    defaultMaterialId: effectiveMatId,
                    defaultMaterialType: effectiveMatType,
                    defaultGrainDirection: childGrain,
                    faceId: sPlan.faceId,
                    coating: sp.finish ?? parsedAsm.data.finish,
                    issues: rowIssues,
                  }),
                );
              }
            }
          }

          if (sp.metadata?.boardDrilling !== undefined) {
            const drilling = compileHardwareDrilling(sp.metadata.boardDrilling, {
              partId: childPartId, ...finishedDims, thicknessMm: sp.effectiveThicknessMm,
              role: sp.semanticRole, otherOps: childCncOps, frontDepthMm: maxFrontDepthMm,
              minRemainingWebMm: web, toolDiameterMm: profile ? undefined : projectToolDiameterMm,
            });
            rowIssues.push(...drilling.issues);
            childCncOps.push(...drilling.cncOps);
          }

          if (sp.metadata?.roomOutline !== undefined || sp.metadata?.roomFittings !== undefined) {
            const outline = sp.metadata.roomOutline;
            try {
              if(outline!==undefined && !validPanelOutline(outline,finishedDims.widthMm,finishedDims.heightMm))
                throw Error('مرز برش با ابعاد قطعه همخوان نیست.');
              if(outline && childCncOps.some(op=>op.type!=='CIRCULAR_HOLE'))
                throw Error('پروفیل بیرونی و ماشین‌کاری داخلی همزمان پشتیبانی نمی‌شوند.');
              const extra=compileFittings(sp.metadata.roomFittings,childCncOps,outline,childPartId,
                finishedDims.widthMm,finishedDims.heightMm,sp.effectiveThicknessMm,web??4,profile ? undefined : projectToolDiameterMm);
              childCncOps.push(...extra);
              if(outline)childCncOps.push({type:'PANEL_OUTLINE',opId:'outer',face:'FRONT',through:true,
                 depthMm:sp.effectiveThicknessMm,vertices:outline,...(sp.metadata.roomCurve?{curve:sp.metadata.roomCurve,chordToleranceMm:0.05}:{})});
            }catch(error){
              rowIssues.push({code:'INVALID_DIMENSIONS',severity:'BLOCKED',
                message:error instanceof Error&&error.name!=='ZodError'?error.message:'مشخصات یراق یا پروفیل معتبر نیست.',
                anchor:{partId:childPartId,field:'roomProfile'}});
            }
          }
          if(ctx.roomPlan?.utilities?.length)
            childCncOps.push(...serviceCuts(ctx.roomPlan,row.studioRowId,sp,solvedAsm.parts,childPartId,childCncOps,rowIssues,cutter,row.quantity??1));
          const appliedParamEdgeBands: EdgeBands =
            !deductBands
              ? bandSpec
              : dimBreakdown.value.allowances.edgeBandsMm;
          if(profile){
            const dx=deductBands?bandSpec.L1??0:0,dy=deductBands?bandSpec.W1??0:0;
            const core=dimBreakdown.value.rawCutDims;
            for(const op of childCncOps){
              const x=Number(op.centerXMm)-dx,y=Number(op.centerYMm)-dy;
              const beyond=op.type==='CIRCULAR_HOLE' &&
                Math.min(x,y,core.widthMm-x,core.heightMm-y)<=Number(op.diameterMm)/2;
              const tight=['RECT_CUTOUT','WINDOW_OPENING'].includes(String(op.type)) &&
                Number(op.cornerRadiusMm??0)>0 && Number(op.cornerRadiusMm)*2<profile.cutter;
              const a=op.type==="AXIS_BORE"?axisExtent(op):undefined;
              if(a&&(a.minX<=dx||a.minY<=dy||a.maxX>=dx+core.widthMm||a.maxY>=dy+core.heightMm))rowIssues.push({code:"INVALID_DIMENSIONS",severity:"BLOCKED",message:"مسیر سوراخ مایل از ورق خام خارج است.",anchor:{partId:childPartId,field:"roomCalibration"}});
              if(beyond||tight) rowIssues.push({code:'INVALID_DIMENSIONS',severity:'BLOCKED',
                message:beyond?'سوراخ از مرز خام پس از کسر نوار عبور می‌کند.':'شعاع گوشه از شعاع ابزار کمتر است.',
                anchor:{partId:childPartId,field:'roomCalibration'}});
            }
          }
          const hasEdgeBanding = hasActiveEdgeBand(appliedParamEdgeBands);
          const requiresCnc = Boolean(sp.requiresCnc) || childCncOps.length > 0 || maxFrontDepthMm > 0;
          const requiresVacuum = Boolean(sp.requiresVacuum);

          const baseStations: Station[] = isGlass
            ? ['GLASS', 'QC_PACK']
            : isHardware
              ? ['ASSM', 'QC_PACK']
              : [
                  'SAW',
                  ...(hasEdgeBanding ? (['EDGE'] as const) : []),
                  ...(requiresCnc ? (['CNC'] as const) : []),
                  ...(requiresVacuum ? (['VACUUM', 'TRIM'] as const) : []),
                  'ASSM',
                  'QC_PACK',
                ];

          const hasMiter45 =
            Boolean(sp.metadata?.hasMiter45) ||
            solvedAsm.spec.joints.some(
              j => j.kind === 'MITER' && (j.partAId === sp.partId || j.partBId === sp.partId),
            );

          const childRoute = buildSequencedRoute(
            {
              stations: baseStations,
              profile: null,
              preserveExplicitOrder: false,
              coating: sp.finish ?? parsedAsm.data.finish,
              hasEdgeBanding,
              requiresCnc,
              hasMiter: hasMiter45,
              partId: childPartId,
            },
            rowIssues,
          );

          const role: MaterialRole =
            sp.materialRole === 'LAMINATION_CORE'
              ? 'LAMINATION_CORE'
              : sp.visibilityFlags.concealedStructure
                ? 'HIDDEN_SUBSTRUCTURE'
                : (sp.materialRole ?? 'VISIBLE_FACADE');

          const paramEdgeConsum = computeEdgeBandConsumptionMm(appliedParamEdgeBands, finishedDims, activeCalc);
          if (!isHardware && paramEdgeConsum.belowMinPartSize) {
            rowIssues.push({
              code: 'EDGE_BAND_MIN_PART_SIZE',
              severity: 'WARNING',
              message: `Part "${sp.label}" min dimension (${Math.min(finishedDims.widthMm, finishedDims.heightMm)}mm) is below edgebander minimum (${activeCalc!.edgeAndCutting.minEdgeBandableDimMm}mm).`,
              anchor: { partId: childPartId, field: 'dimsMm' },
            });
          }

          rowBom.push({
            studioRowId: row.studioRowId,
            partId: childPartId,
            partKey: sp.partKey,
            partName: bendDevelopment ? sp.label+' · گستردهٔ خم' : sp.metadata?.doorBend?sp.label+' · خم دومحوره':sp.label,
            ...(bendDevelopment?{bendDevelopment}:{}),
            partKind: 'COMPONENT',
            bomKind: isHardware ? 'HARDWARE_ACCESSORY' : isGlass ? 'INDEPENDENT_PART' : 'SHEET_PART',
            materialRole: role,
            sheetNestable,
            materialCostExempt,
            finishedDims: dimBreakdown.value.finishedDims,
            cutDims: dimBreakdown.value.cutDims,
            rawCutDims: dimBreakdown.value.rawCutDims,
            thicknessMm: sp.effectiveThicknessMm,
            quantity: qty,
            materialId: effectiveMatId,
            materialType: effectiveMatType,
            grainDirection: childGrain,
            edgeBandsMm: appliedParamEdgeBands,
            ...(paramEdgeConsum.withWasteMm > 0
              ? { totalEdgeBandLengthMm: roundToCutPrecisionMm(paramEdgeConsum.withWasteMm) }
              : {}),
            route: childRoute,
            requiresCnc,
            hasMiter45,
            cncOps: childCncOps,
            cncOpsCanonicalHash: computeCncOpsCanonicalHash(childCncOps),
            ...(sp.finish ? { finish: sp.finish } : {}),
            ...(isHardware
              ? {
                  accessoryMeta: {
                    kind: sp.semanticRole === 'STEMWARE_RACK' ? 'STEMWARE_RACK' : 'SHELF',
                    mode: 'HARDWARE_ACCESSORY' as const,
                    ...(sp.sku ? { sku: sp.sku } : {}),
                  },
                }
              : {}),
          });

          if (sheetNestable || requiresCnc || requiresVacuum) {
            dfmParts.push({
              partId: childPartId,
              cutDims: dimBreakdown.value.cutDims,
              materialId: effectiveMatId,
              sheetId: sp.sheetId ?? parsedAsm.data.sheetId ?? projectSheetId,
              cncBedId: sp.cncBedId ?? parsedAsm.data.cncBedId ?? defaults.cncBedId,
              requiresCnc,
              grainLocked: childGrain !== 'NONE',
              thicknessMm: sp.effectiveThicknessMm,
              ...(maxFrontDepthMm > 0 ? { frontGrooveDepthMm: maxFrontDepthMm } : {}),
            });
          }

          if (requiresVacuum) {
            rowIssues.push(
              ...checkVacuumAndCncBeds({
                partId: childPartId,
                cutDims: dimBreakdown.value.cutDims,
                thicknessMm: sp.effectiveThicknessMm,
                requiresVacuum: true,
                requiresCnc: false,
                grainLocked: childGrain !== 'NONE',
                workshopStandards: standards,
              }),
            );
          }

          if (!isHardware && !isGlass) {
            const paramFinishStr = String(sp.finish ?? parsedAsm.data.finish ?? effectiveMatType ?? '');
            const requiresVeneerParam =
              childRoute.stations.includes('VENEER_PRESS') ||
              /VENEER|NATURAL_VENEER|روکش/i.test(paramFinishStr);
            const requiresPaintParam =
              childRoute.stations.includes('PAINT') ||
              /PAINT|POLYURETHANE|LACQUER|RAL|پلی.?اورتان|رنگ/i.test(String(sp.finish ?? parsedAsm.data.finish ?? ''));
            rowIssues.push(
              ...checkWorkshopMachineLimits({
                partId: childPartId,
                cutDims: dimBreakdown.value.cutDims,
                thicknessMm: sp.effectiveThicknessMm,
                grainLocked: childGrain !== 'NONE',
                cncBedId: sp.cncBedId ?? parsedAsm.data.cncBedId ?? defaults.cncBedId,
                requiresCnc,
                requiresVacuum: false,
                requiresVeneer: requiresVeneerParam,
                requiresPaint: requiresPaintParam,
                edgeBandsMm: appliedParamEdgeBands,
                workshopStandards: standards,
              }),
            );
          }

          rowMetrics.push(
            buildCrossSectionMetrics({
              partId: childPartId,
              nominalThicknessMm: sp.effectiveThicknessMm,
              measuredThicknessMm: null,
              frontGrooveDepthMm: maxFrontDepthMm,
              hingeCupDepthMm: 0,
              slotClearanceMm: standards.slotClearanceMm,
            }),
          );

          for (let q = 0; q < qty; q++) {
            const pInstId = parentPieceIds[q]!;
            const cInstId = pieceInstanceId(childPartId, String(q + 1));
            const slotId = `asm-${q + 1}-${sp.partId}`;
            const binding: AssemblyBinding =
              defaultBindingMode === 'STRICT_SLOT_BINDING'
                ? { mode: 'STRICT_SLOT_BINDING', parentPieceId: pInstId, slotId }
                : { mode: 'DYNAMIC_POOL_BINDING', poolId: `pool-${orderId}-${row.studioRowId}`, parentPieceId: pInstId };

            if (sheetNestable) {
              rowPieces.push({
                pieceInstanceId: cInstId,
                partId: childPartId,
                studioRowId: row.studioRowId,
                pieceIndex: q + 1,
                binding,
              });
              rowBindings.push({
                parentPartId: parentSubPartId,
                parentPieceInstanceId: pInstId,
                childPartId,
                childPieceInstanceId: cInstId,
                bindingMode: defaultBindingMode,
                slotId: defaultBindingMode === 'STRICT_SLOT_BINDING' ? slotId : null,
              });
            }

            rowPlacements3D.push({
              partId: childPartId,
              pieceInstanceId: cInstId,
              studioRowId: row.studioRowId,
              partKey: sp.partKey,
              partKind: 'COMPONENT',
              materialRole: role,
              originConvention: 'PART_CENTER',
              axisConvention: 'RIGHT_HANDED_Y_UP_MM',
              rotationOrder: 'XYZ',
              placementMode: 'ASSEMBLED',
              dimsMm: sp.worldBoxDimsMm,
              positionMm: {
                x: round2(sp.localTransformMm.xMm + q * (subW + unitGapMm)),
                y: round2(sp.localTransformMm.yMm),
                z: round2(sp.localTransformMm.zMm),
              },
              rotationRad: {
                x: round3(((sp.localTransformMm.rotXDeg ?? 0) * Math.PI) / 180),
                y: round3(((sp.localTransformMm.rotYDeg ?? 0) * Math.PI) / 180),
                z: round3(((sp.localTransformMm.rotZDeg ?? 0) * Math.PI) / 180),
              },
              frontFaceNormal: { x: 0, y: 0, z: 1 },
              grainAxis: childGrain === 'LENGTHWISE' ? 'Y' : childGrain === 'WIDTHWISE' ? 'X' : 'NONE',
              parentAssemblyId: pInstId,
              jointAnchors: cupAnchors(childCncOps, finishedDims, sp.effectiveThicknessMm),
              explosionVector: { dx: 0, dy: 0, dz: 0 },
            });
          }
        }
      }
    }
  } else if (row.kind === 'LINEAR_TRIM') {
    const parentSubPartId = partId(orderId, row.studioRowId, 'linear-trim');
    const parsedTrim = linearTrimSpecSchema.safeParse(row.spec);
    if (!parsedTrim.success) {
      rowIssues.push({
        code: 'TRIM_INVALID_SPEC',
        severity: 'BLOCKED',
        message:
          parsedTrim.error.issues[0]?.message ??
          `Row ${row.studioRowId} LINEAR_TRIM spec is invalid.`,
        anchor: { partId: parentSubPartId, field: 'spec' },
      });
    } else {
      const solvedTrim = solveLinearTrim(parsedTrim.data, {
        workshopStandards: standards,
        defaultMaterialId,
        defaultMaterialType,
        substructureMaterialId: defaultSubMaterialId,
        substructureMaterialType: defaultSubMaterialType,
      });
      rowLinearTrim = solvedTrim;

      for (const issue of solvedTrim.issues) {
        rowIssues.push({
          ...issue,
          anchor: issue.anchor.partId
            ? issue.anchor
            : { ...issue.anchor, partId: parentSubPartId },
        });
      }

      const qty = row.quantity;
      const trimMatId = solvedTrim.spec.materialId ?? defaultMaterialId;
      const trimMatType = solvedTrim.spec.materialType ?? defaultMaterialType;
      const parentRoute = buildSequencedRoute(
        {
          stations: ['ASSM', 'QC_PACK'],
          profile: null,
          preserveExplicitOrder: true,
          coating: solvedTrim.spec.coatingMode === 'PVC_MEMBRANE' ? 'PVC_MEMBRANE' : 'POLYURETHANE',
          hasEdgeBanding: false,
          requiresCnc: false,
          partId: parentSubPartId,
        },
        rowIssues,
      );

      const parentPieceIds: string[] = [];
      for (let q = 1; q <= qty; q++) {
        const pInst = pieceInstanceId(parentSubPartId, `trim-${q}`);
        parentPieceIds.push(pInst);
        rowPieces.push({
          pieceInstanceId: pInst,
          partId: parentSubPartId,
          studioRowId: row.studioRowId,
          pieceIndex: q,
        });
      }

      const parentLengthMm = Math.max(10, roundToCutPrecisionMm(solvedTrim.totalFinishedLengthMm));
      const parentHeightMm = Math.max(10, roundToCutPrecisionMm(solvedTrim.overallFaceHeightMm));
      const parentDepthMm = Math.max(
        10,
        roundToCutPrecisionMm(
          solvedTrim.spec.trimCategory === 'UNDER_LIGHT_COVER'
            ? (solvedTrim.spec.coverPanel?.depthMm ?? 320)
            : solvedTrim.spec.topCap.mode !== 'NONE'
              ? solvedTrim.spec.topCap.depthMm
              : solvedTrim.bodyDoubling.effectiveThicknessMm,
        ),
      );

      rowBom.push({
        studioRowId: row.studioRowId,
        partId: parentSubPartId,
        partKey: 'linear-trim',
        partName:
          row.label ??
          `${solvedTrim.spec.trimCategory === 'CROWN' ? 'تاج' : solvedTrim.spec.trimCategory === 'PLINTH' ? 'پاخور' : solvedTrim.spec.trimCategory === 'UNDER_LIGHT_COVER' ? 'زیرچراغی کفی‌پوش' : 'زیرچراغی تریشه‌ای'} (${row.studioRowId})`,
        partKind: 'SUB_ASSEMBLY',
        bomKind: 'SUB_ASSEMBLY',
        materialRole: 'VISIBLE_FACADE',
        sheetNestable: false,
        materialCostExempt: true,
        finishedDims: { widthMm: parentLengthMm, heightMm: parentHeightMm },
        cutDims: { widthMm: parentLengthMm, heightMm: parentHeightMm },
        rawCutDims: { widthMm: parentLengthMm, heightMm: parentHeightMm },
        thicknessMm: solvedTrim.bodyDoubling.effectiveThicknessMm,
        quantity: qty,
        materialId: trimMatId,
        materialType: trimMatType,
        grainDirection: 'NONE',
        edgeBandsMm: {},
        route: parentRoute,
        requiresCnc: false,
        hasMiter45: false,
        cncOps: [],
      });

      const unitGapMm = 80;
      for (let q = 0; q < qty; q++) {
        rowPlacements3D.push({
          partId: parentSubPartId,
          pieceInstanceId: parentPieceIds[q]!,
          studioRowId: row.studioRowId,
          partKey: 'linear-trim',
          partKind: 'SUB_ASSEMBLY',
          materialRole: 'VISIBLE_FACADE',
          originConvention: 'PART_CENTER',
          axisConvention: 'RIGHT_HANDED_Y_UP_MM',
          rotationOrder: 'XYZ',
          placementMode: 'ASSEMBLED',
          dimsMm: { widthMm: parentLengthMm, heightMm: parentHeightMm, depthMm: parentDepthMm },
          positionMm: {
            x: round2(q * (parentLengthMm + unitGapMm)),
            y: round2(parentHeightMm / 2),
            z: 0,
          },
          rotationRad: { x: 0, y: 0, z: 0 },
          frontFaceNormal: { x: 0, y: 0, z: 1 },
          grainAxis: 'NONE',
          parentAssemblyId: null,
          jointAnchors: [],
          explosionVector: { dx: 0, dy: 0, dz: 0 },
        });
      }

      const stickXStartByIndex = new Map<number, number>();
      let runningXMm = 0;
      for (const stick of solvedTrim.sticks) {
        stickXStartByIndex.set(stick.stickIndex, runningXMm);
        runningXMm += stick.finishedLengthMm + 10;
      }
      const totalSpanMm = Math.max(10, runningXMm - 10);

      for (const sp of solvedTrim.sheetParts) {
        const childPartId = partId(orderId, row.studioRowId, sp.partKey);
        const activeEdgeBand = sp.edgeBandMm && sp.edgeBandMm > 0 ? sp.edgeBandMm : 0;
        const hasEdgeBanding = activeEdgeBand > 0;
        const childEdgeBandsMm: EdgeBands = hasEdgeBanding
          ? sp.doubleSidedFinish
            ? {
                L1: activeEdgeBand,
                L2: activeEdgeBand,
                W1: activeEdgeBand,
                W2: activeEdgeBand,
              }
            : { L1: activeEdgeBand, L2: activeEdgeBand }
          : {};
        const childRouteStations: Station[] =
          solvedTrim.routeMode === 'ASSEMBLED_BEFORE_PAINT'
            ? [
                'SAW',
                ...(sp.requiresPlaner ? (['PLANER'] as const) : []),
                ...(sp.requiresMolder ? (['MOLDER'] as const) : []),
                ...(hasEdgeBanding ? (['EDGE'] as const) : []),
                ...(sp.requiresCnc ? (['CNC'] as const) : []),
                ...(sp.hasMiter45 ? (['MITER'] as const) : []),
                ...(sp.requiresGlue ? (['GLUE'] as const) : []),
                'ASSM',
                'SANDING',
                'PAINT',
                'QC_PACK',
              ]
            : sp.requiresVacuum
              ? [
                  'SAW',
                  ...(sp.requiresPlaner ? (['PLANER'] as const) : []),
                  ...(sp.requiresMolder ? (['MOLDER'] as const) : []),
                  ...(hasEdgeBanding ? (['EDGE'] as const) : []),
                  ...(sp.requiresCnc ? (['CNC'] as const) : []),
                  ...(sp.hasMiter45 ? (['MITER'] as const) : []),
                  ...(sp.requiresGlue ? (['GLUE'] as const) : []),
                  'VACUUM',
                  'TRIM',
                  'ASSM',
                  'QC_PACK',
                ]
              : [
                  'SAW',
                  ...(sp.requiresPlaner ? (['PLANER'] as const) : []),
                  ...(sp.requiresMolder ? (['MOLDER'] as const) : []),
                  ...(hasEdgeBanding ? (['EDGE'] as const) : []),
                  ...(sp.requiresCnc ? (['CNC'] as const) : []),
                  ...(sp.hasMiter45 ? (['MITER'] as const) : []),
                  ...(sp.requiresGlue ? (['GLUE'] as const) : []),
                  ...(sp.requiresPaint ? (['SANDING', 'PAINT'] as const) : []),
                  'ASSM',
                  'QC_PACK',
                ];

        const childRoute = buildSequencedRoute(
          {
            stations: childRouteStations,
            profile: null,
            preserveExplicitOrder: true,
            coating:
              solvedTrim.spec.coatingMode === 'PVC_MEMBRANE'
                ? 'PVC_MEMBRANE'
                : 'POLYURETHANE',
            hasEdgeBanding,
            requiresCnc: sp.requiresCnc,
            partId: childPartId,
          },
          rowIssues,
        );

        const finishedDims: Dimensions = {
          widthMm: roundToCutPrecisionMm(sp.finishedLengthMm),
          heightMm: roundToCutPrecisionMm(sp.finishedWidthMm),
        };
        const rawDims: Dimensions = {
          widthMm: roundToCutPrecisionMm(sp.rawCutLengthMm),
          heightMm: roundToCutPrecisionMm(sp.rawCutWidthMm),
        };

        const childTotalQty = Math.max(1, sp.quantity * qty);
        const childSheetNestable = sp.sheetNestable !== false;

        rowBom.push({
          studioRowId: row.studioRowId,
          partId: childPartId,
          partKey: sp.partKey,
          partName: sp.label,
          partKind: 'COMPONENT',
          bomKind: childSheetNestable ? 'SHEET_PART' : 'INDEPENDENT_PART',
          materialRole: sp.materialRole,
          sheetNestable: childSheetNestable,
          materialCostExempt: false,
          finishedDims,
          cutDims: rawDims,
          rawCutDims: rawDims,
          thicknessMm: sp.thicknessMm,
          quantity: childTotalQty,
          materialId: sp.materialId,
          materialType: sp.materialType,
          grainDirection: 'LENGTHWISE',
          edgeBandsMm: childEdgeBandsMm,
          route: childRoute,
          requiresCnc: sp.requiresCnc,
          hasMiter45: sp.hasMiter45,
          cncOps: sp.cncOps,
          cncOpsCanonicalHash: computeCncOpsCanonicalHash(sp.cncOps),
        });

        if (childSheetNestable) {
          dfmParts.push({
            partId: childPartId,
            cutDims: rawDims,
            materialId: sp.materialId,
            sheetId: solvedTrim.spec.sheetId ?? projectSheetId,
            cncBedId: solvedTrim.spec.cncBedId ?? defaults.cncBedId,
            requiresCnc: sp.requiresCnc,
            grainLocked: true,
            thicknessMm: sp.thicknessMm,
          });
        }

        if (sp.requiresVacuum) {
          rowIssues.push(
            ...checkVacuumAndCncBeds({
              partId: childPartId,
              cutDims: rawDims,
              thicknessMm: sp.thicknessMm,
              requiresVacuum: true,
              requiresCnc: false,
              grainLocked: true,
              workshopStandards: standards,
            }),
          );
        }

        if (childSheetNestable) {
          const trimCoatingStr = String(sp.materialType ?? '');
          const requiresVeneerTrim =
            childRoute.stations.includes('VENEER_PRESS') ||
            /VENEER|NATURAL_VENEER|روکش/i.test(trimCoatingStr);
          const requiresPaintTrim =
            childRoute.stations.includes('PAINT') ||
            /POLYURETHANE|PAINT|پلی.?اورتان|رنگ/i.test(trimCoatingStr);
          rowIssues.push(
            ...checkWorkshopMachineLimits({
              partId: childPartId,
              cutDims: rawDims,
              thicknessMm: sp.thicknessMm,
              grainLocked: true,
              cncBedId: solvedTrim.spec.cncBedId ?? defaults.cncBedId,
              requiresCnc: sp.requiresCnc,
              requiresVacuum: false,
              requiresVeneer: requiresVeneerTrim,
              requiresPaint: requiresPaintTrim,
              edgeBandsMm: childEdgeBandsMm,
              workshopStandards: standards,
            }),
          );
        }

        const stickStart = stickXStartByIndex.get(sp.stickIndex) ?? 0;
        const stickXCenter = round2(stickStart + sp.finishedLengthMm / 2 - totalSpanMm / 2);
        const yOffsetMm =
          sp.subRole === 'TOP_CAP'
            ? round2(solvedTrim.bodyCutHeightMm + sp.thicknessMm / 2)
            : sp.subRole === 'UNDER_CROWN'
              ? round2(-sp.thicknessMm / 2)
              : sp.subRole === 'COVER_PANEL'
                ? round2(sp.thicknessMm / 2)
                : round2(solvedTrim.bodyCutHeightMm / 2);
        const zOffsetMm =
          sp.subRole === 'BACKER'
            ? round2(-sp.finishedWidthMm / 2 - sp.thicknessMm / 2)
            : sp.subRole === 'TOP_CAP'
              ? round2((sp.finishedWidthMm - solvedTrim.bodyDoubling.effectiveThicknessMm) / 2 - (solvedTrim.spec.topCap.overhangFrontMm ?? 0) * 0.5)
              : 0;
        const rotXRad =
          sp.subRole === 'TOP_CAP' ||
          sp.subRole === 'UNDER_CROWN' ||
          sp.subRole === 'COVER_PANEL'
            ? round3(Math.PI / 2)
            : 0;

        for (let q = 0; q < qty; q++) {
          const pInstId = parentPieceIds[q]!;
          for (let k = 0; k < sp.quantity; k++) {
            const copyIdx = q * sp.quantity + k + 1;
            const cInstId = pieceInstanceId(childPartId, String(copyIdx));
            const slotId = `trim-${copyIdx}-${sp.partKey}`;
            const binding: AssemblyBinding =
              defaultBindingMode === 'STRICT_SLOT_BINDING'
                ? { mode: 'STRICT_SLOT_BINDING', parentPieceId: pInstId, slotId }
                : { mode: 'DYNAMIC_POOL_BINDING', poolId: `pool-${orderId}-${row.studioRowId}`, parentPieceId: pInstId };

            rowPieces.push({
              pieceInstanceId: cInstId,
              partId: childPartId,
              studioRowId: row.studioRowId,
              pieceIndex: copyIdx,
              binding,
            });
            rowBindings.push({
              parentPartId: parentSubPartId,
              parentPieceInstanceId: pInstId,
              childPartId,
              childPieceInstanceId: cInstId,
              bindingMode: defaultBindingMode,
              slotId: defaultBindingMode === 'STRICT_SLOT_BINDING' ? slotId : null,
            });

            rowPlacements3D.push({
              partId: childPartId,
              pieceInstanceId: cInstId,
              studioRowId: row.studioRowId,
              partKey: sp.partKey,
              partKind: 'COMPONENT',
              materialRole: sp.materialRole,
              originConvention: 'PART_CENTER',
              axisConvention: 'RIGHT_HANDED_Y_UP_MM',
              rotationOrder: 'XYZ',
              placementMode: 'ASSEMBLED',
              dimsMm: {
                widthMm: sp.finishedLengthMm,
                heightMm: sp.finishedWidthMm,
                depthMm: sp.thicknessMm,
              },
              positionMm: {
                x: round2(stickXCenter + q * (parentLengthMm + unitGapMm)),
                y: yOffsetMm,
                z: round2(zOffsetMm + k * (sp.thicknessMm + 2)),
              },
              rotationRad: { x: rotXRad, y: 0, z: 0 },
              frontFaceNormal: { x: 0, y: 0, z: 1 },
              grainAxis: 'X',
              parentAssemblyId: pInstId,
              jointAnchors: [],
              explosionVector: { dx: 0, dy: 0, dz: 0 },
            });
          }
        }
      }

      for (const cons of solvedTrim.consumables) {
        const consPartId = partId(orderId, row.studioRowId, cons.id);
        const consRoute = buildSequencedRoute(
          {
            stations: ['ASSM', 'QC_PACK'],
            profile: null,
            preserveExplicitOrder: true,
            coating: null,
            hasEdgeBanding: false,
            requiresCnc: false,
            partId: consPartId,
          },
          rowIssues,
        );
        const totalConsLengthMm = round2(cons.lengthMm * qty);
        rowBom.push({
          studioRowId: row.studioRowId,
          partId: consPartId,
          partKey: cons.id,
          partName: cons.labelFa,
          partKind: 'COMPONENT',
          bomKind: 'CONSUMABLE',
          materialRole: 'HIDDEN_SUBSTRUCTURE',
          sheetNestable: false,
          materialCostExempt: true,
          finishedDims: { widthMm: Math.max(10, cons.lengthMm), heightMm: 20 },
          cutDims: { widthMm: Math.max(10, cons.lengthMm), heightMm: 20 },
          rawCutDims: { widthMm: Math.max(10, cons.lengthMm), heightMm: 20 },
          thicknessMm: 10,
          quantity: qty,
          materialId: cons.id,
          materialType: cons.labelFa,
          grainDirection: 'NONE',
          edgeBandsMm: {},
          route: consRoute,
          requiresCnc: false,
          hasMiter45: false,
          cncOps: [],
          consumableMeta: {
            kind: cons.kind,
            variant: cons.variant,
            lengthMm: totalConsLengthMm,
            linearMeters: round3(totalConsLengthMm / 1000),
          },
        });
      }
    }
  }

  if (row.kind !== 'COMPOSITE_PROJECT') {
    for (const item of rowBom) {
      if (item.cncOps.length > 0) {
        appendCncExporterSupportIssues(item.partId, item.cncOps, standards, rowIssues);
      }
    }
  }

  applyRoutes(row.studioRowId,rowBom,ctx.production,rowIssues);
  const resolvedOptions = resolveRowScopedOptions(row, defaults, standards);
  const rowHash = computeRowEngineeringHash(row, {
    projectDefaults: defaults,
    workshopStandards: standards,
    ...(resolvedOptions !== undefined ? { resolvedOptions } : {}),
    compiledOutputs: {
      bomItems: rowBom,
      resolvedFaceCanvases: rowCanvases,
      columnGeometries: rowCols,
      curveDevelopments: rowCurves,
      seamPlacements: rowSeams,
      slotCouplings: rowSlotCouplings,
      ...(rowAssemblyGroups.length > 0 ? { assemblyGroups: rowAssemblyGroups } : {}),
      ...(rowManufacturingBlanks.length > 0 ? { manufacturingBlanks: rowManufacturingBlanks } : {}),
      ...(rowFinishedPieces.length > 0 ? { finishedPieces: rowFinishedPieces } : {}),
      ...(rowSurfaceSummaries.length > 0 ? { surfaceSummaries: rowSurfaceSummaries } : {}),
    },
  });

  const initialDfm = aggregateDfmIssues(rowIssues);
  return {
    compiledRow: {
      studioRowId: row.studioRowId,
      kind: row.kind,
      ...(row.label ? { label: row.label } : {}),
      rowEngineeringHash: rowHash,
      dfmStatus: initialDfm.status,
      dfmIssues: initialDfm.issues,
      cncCrossSectionMetrics: rowMetrics,
      placements3D: rowPlacements3D,
      bomItems: rowBom,
      logicalPieces: rowPieces,
      assemblyBindings: rowBindings,
      resolvedFaceCanvases: rowCanvases,
      columnGeometries: rowCols,
      curveDevelopments: rowCurves,
      seamPlacements: rowSeams,
      slotCouplings: rowSlotCouplings,
      assemblyGroups: rowAssemblyGroups,
      manufacturingBlanks: rowManufacturingBlanks,
      finishedPieces: rowFinishedPieces,
      surfaceSummaries: rowSurfaceSummaries,
      ...(rowParametricAssembly ? { parametricAssembly: rowParametricAssembly } : {}),
      ...(rowLinearTrim ? { linearTrim: rowLinearTrim } : {}),
    },
    dfmParts,
    slotCouplings: rowSlotCouplingRecords,
    rowIssues,
  };
}

function finalizeOrderPlan(opts: {
  roomPlan?:StudioRoomPlan;
  rows: StudioRow[];
  stock?: number;
  orderId: string;
  revision: number;
  standards: WorkshopStandards;
  rowOutputs: CompiledSingleRowOutput[];
  globalIssues: DfmIssue[];
}): CanonicalOrderPlan {
  const { orderId, revision, standards, rowOutputs, globalIssues } = opts;
  // Resolve dependent rows after the incremental cache. Never modify cached placements.
  const fault=opts.roomPlan&&serviceBounds(opts.roomPlan);
  if(fault)globalIssues.push({code:'INVALID_DIMENSIONS',severity:'BLOCKED',message:fault,anchor:{field:'utilities'}});
  const mounts = resolveBoardMounts(opts.rows, opts.stock);
  const supported = resolveSupportedUnits(opts.rows,rowOutputs.map(r=>r.compiledRow),mounts.placements,opts.stock);
  const allPriorIssues: DfmIssue[] = [
    ...Array.from(supported.errors, ([key,message]):DfmIssue => ({
      code:'INVALID_DIMENSIONS',severity:'BLOCKED',message,
      anchor:{partId:partId(orderId,key,'parametric-assembly'),field:'boardSupport'},
    })),
    ...Array.from(mounts.mates.insertions, ([key, mate]): DfmIssue => ({
      code: 'PART_COLLISION', severity: 'BLOCKED',
      message: `ورود ${mate.insertionMm} میلی‌متر در مونتاژ ثبت شده است. شیار پایه هنوز برای ساخت تعریف نشده است.`,
      anchor: { partId: partId(orderId,key,'panel'), field: 'boardMate' },
      suggestedFix: { action:'change', field:'boardMate', alternatives:[partId(orderId,key,'panel'),partId(orderId,mate.hostId,'panel')] },
    })),
    ...Array.from(mounts.mates.errors, ([key, message]): DfmIssue => ({
      code: 'INVALID_DIMENSIONS', severity: 'BLOCKED', message,
      anchor: { partId: partId(orderId,key,'panel'), field: 'boardMate' },
    })),
    ...mounts.mates.collisions.map(({a,b,message}): DfmIssue => ({
      code: 'PART_COLLISION', severity: 'BLOCKED', message,
      anchor: { partId: partId(orderId,a,'panel'), field: 'boardMate' },
      suggestedFix: { action:'change', field:'boardMate', alternatives:[partId(orderId,a,'panel'),partId(orderId,b,'panel')] },
    })),
    ...Array.from(mounts.issues, ([key, message]): DfmIssue => ({
      code: 'INVALID_DIMENSIONS', severity: 'BLOCKED', message,
      anchor: { partId: partId(orderId, key, 'panel'), field: 'boardMount' },
    })),
    ...globalIssues,
    ...rowOutputs.flatMap(ro => ro.rowIssues),
  ];
  const allDfmParts = rowOutputs.flatMap(ro => ro.dfmParts);
  const allSlotCouplings = rowOutputs.flatMap(ro => ro.slotCouplings);

  const dfm = evaluateDfm({
    workshopStandards: standards,
    parts: allDfmParts,
    slotCouplings: allSlotCouplings,
    priorIssues: allPriorIssues,
  });

  const compiledRows: CompiledStudioRow[] = rowOutputs.map(ro => {
    const cRow = ro.compiledRow;
    const rowPartIds = new Set(cRow.bomItems.map(b => b.partId));
    const rowFaceIds = new Set([
      ...cRow.resolvedFaceCanvases.map(fc => fc.faceId),
      ...cRow.bomItems.map(b => b.faceId).filter((x): x is string => Boolean(x)),
    ]);
    const rowPrefix = `${encodeURIComponent(orderId)}/${encodeURIComponent(cRow.studioRowId)}/`;
    const ownSet = new Set(ro.rowIssues);

    const matchedIssues = dfm.issues.filter(issue => {
      if (ownSet.has(issue)) return true;
      const pId = issue.anchor.partId;
      if (pId) {
        return rowPartIds.has(pId) || pId.startsWith(rowPrefix);
      }
      if (issue.anchor.faceId && rowFaceIds.has(issue.anchor.faceId)) {
        return true;
      }
      return false;
    });
    const rowDfm = aggregateDfmIssues(matchedIssues);
    const mount = mounts.placements.get(cRow.studioRowId);
    const shift = supported.shifts.get(cRow.studioRowId);
    const group = supported.groups.get(cRow.studioRowId);
    return {
      ...cRow,
      ...(mount || group ? {placements3D:cRow.placements3D.map(p => {
        if (mount && p.partKey==='panel') return {...p,...mount};
        const {x,y,z} = p.positionMm;
        return {...p,...(shift ? {positionMm:{x:x+shift.x,y:y+shift.y,z:z+shift.z}} : {}),
          ...(group && (p.partKey==='panel' || p.partKind==='SUB_ASSEMBLY') ? {parentAssemblyId:group} : {})};
      })} : {}),
      dfmStatus: rowDfm.status,
      dfmIssues: rowDfm.issues,
    };
  });

  const bomItems = compiledRows.flatMap(r => r.bomItems);
  const logicalPieces = compiledRows.flatMap(r => r.logicalPieces);
  const assemblyBindings = compiledRows.flatMap(r => r.assemblyBindings);
  const placements3D = compiledRows.flatMap(r => r.placements3D);

  const piecesByPartId = new Map<string, CanonicalLogicalPiece[]>();
  for (const lp of logicalPieces) {
    const arr = piecesByPartId.get(lp.partId) ?? [];
    arr.push(lp);
    piecesByPartId.set(lp.partId, arr);
  }

  const approvedPartsSnapshot: Part[] = bomItems
    .filter(item => item.partKind === 'SUB_ASSEMBLY' || !item.materialCostExempt)
    .map(item => {
      const pieces = (piecesByPartId.get(item.partId) ?? []).map(lp => ({
        pieceInstanceId: lp.pieceInstanceId,
        ...(lp.binding ? { binding: lp.binding } : {}),
      }));
      const safePieces = pieces.length > 0
        ? pieces
        : [{ pieceInstanceId: pieceInstanceId(item.partId, '1') }];

      if (item.partKind === 'SUB_ASSEMBLY') {
        return {
          kind: 'SUB_ASSEMBLY',
          partId: item.partId,
          studioRowId: item.studioRowId,
          pieces: safePieces,
          finishedDims: item.finishedDims,
          grainDirection: item.grainDirection,
          cncOps: item.cncOps,
          route: item.route,
          sheetNestable: false,
          materialCostExempt: true,
        };
      }

      return {
        kind: 'COMPONENT',
        partId: item.partId,
        studioRowId: item.studioRowId,
        pieces: safePieces,
        finishedDims: item.finishedDims,
        cutDims: item.cutDims,
        materialId: item.materialId,
        role: item.materialRole,
        thickness: {
          measurementStatus: 'NOMINAL_ONLY',
          nominalThicknessMm: item.thicknessMm,
          measuredThicknessMm: null,
        },
        sheetNestable: item.sheetNestable,
        materialCostExempt: false,
        grainDirection: item.grainDirection,
        cncOps: item.cncOps,
        route: item.route,
      };
    });

  const allAssemblyGroups = compiledRows.flatMap(r => r.assemblyGroups);
  const allManufacturingBlanks = compiledRows.flatMap(r => r.manufacturingBlanks);
  const allFinishedPieces = compiledRows.flatMap(r => r.finishedPieces);
  const allSurfaceSummaries = compiledRows.flatMap(r => r.surfaceSummaries);

  const manufacturingSnapshot: ManufacturingSnapshot = {
    ...emptyManufacturingSnapshot(),
    resolvedFaceCanvases: compiledRows.flatMap(r => r.resolvedFaceCanvases),
    columnGeometries: compiledRows.flatMap(r => r.columnGeometries),
    curveDevelopments: compiledRows.flatMap(r => r.curveDevelopments),
    seamPlacements: compiledRows.flatMap(r => r.seamPlacements),
    slotCouplings: compiledRows.flatMap(r => r.slotCouplings),
    dfm,
    ...(placements3D.length > 0 ? { placements3D } : {}),
    ...(allAssemblyGroups.length > 0 ? { assemblyGroups: allAssemblyGroups } : {}),
    ...(allManufacturingBlanks.length > 0 ? { manufacturingBlanks: allManufacturingBlanks } : {}),
    ...(allFinishedPieces.length > 0 ? { finishedPieces: allFinishedPieces } : {}),
    ...(allSurfaceSummaries.length > 0 ? { surfaceSummary: allSurfaceSummaries } : {}),
  };

  const stationSet = new Set<Station>();
  for (const item of bomItems) {
    for (const st of item.route.stations) {
      stationSet.add(st);
    }
  }
  const orderRoute = orderStationsByCanonicalCode(Array.from(stationSet));

  const nestingParts: CanonicalNestingPart[] = bomItems
    .filter(item => item.partKind !== 'SUB_ASSEMBLY' && item.sheetNestable && !item.materialCostExempt)
    .map(item => ({
      partId: item.partId,
      studioRowId: item.studioRowId,
      partName: item.partName,
      cutDims: item.cutDims,
      thicknessMm: item.thicknessMm,
      quantity: item.quantity,
      materialId: item.materialId,
      materialType: item.materialType,
      materialRole: item.materialRole,
      grainDirection: item.grainDirection,
      edgeBandsMm: item.edgeBandsMm,
      route: item.route,
      requiresCnc: item.requiresCnc,
      hasMiter45: item.hasMiter45,
      cncOps: item.cncOps,
    }));

  const cutlist = aggregateCutlistItems(bomItems);
  const bomSummary = summarizeColumnBom(bomItems);

  return {
    orderId,
    engineVersion,
    schemaVersion,
    revision,
    workshopStandards: standards,
    dfm,
    rows: compiledRows,
    bomItems,
    logicalPieces,
    assemblyBindings,
    approvedPartsSnapshot,
    manufacturingSnapshot,
    orderRoute,
    nestingParts,
    placements3D,
    cutlist,
    bomSummary,
  };
}

export function compileStudioDraftToOrderPlan(
  draftInput: StudioDraft,
  ctx: CompileStudioDraftContext,
): CanonicalOrderPlan {
  const parsedDraft = studioDraftSchema.parse(draftInput);
  const standards: WorkshopStandards = workshopStandardsSchema.parse(
    parsedDraft.workshopStandards ?? initialWorkshopStandards(),
  );
  const defaults = parsedDraft.projectDefaults ?? {};
  const orderId = identifier.parse(ctx.orderId);
  const revision = ctx.revision ?? (ctx.previousSnapshot ? ctx.previousSnapshot.revision + 1 : 1);

  const globalIssues: DfmIssue[] = [];
  const rowOutputs: CompiledSingleRowOutput[] = [];
  const seenRowIds = new Set<string>();

  if (parsedDraft.rows.length === 0) {
    globalIssues.push({
      code: 'INVALID_DIMENSIONS',
      severity: 'BLOCKED',
      message: 'StudioDraft must contain at least one row to compile.',
      anchor: { field: 'rows' },
    });
  }

  for (const row of parsedDraft.rows) {
    if (seenRowIds.has(row.studioRowId)) {
      globalIssues.push({
        code: 'DUPLICATE_STUDIO_ROW_ID',
        severity: 'BLOCKED',
        message: `Duplicate studioRowId "${row.studioRowId}" in StudioDraft.`,
        anchor: { field: 'studioRowId' },
      });
      continue;
    }
    seenRowIds.add(row.studioRowId);
    rowOutputs.push(
      compileSingleStudioRow(row, {
        orderId,
        standards,
        defaults,
        projectSettings: parsedDraft.projectSettings,roomPlan:parsedDraft.roomPlan,production:parsedDraft.production,
      }),
    );
  }

  return finalizeOrderPlan({roomPlan:parsedDraft.roomPlan,
    rows: parsedDraft.rows, stock: defaults.thicknessMm,
    orderId,
    revision,
    standards,
    rowOutputs,
    globalIssues,
  });
}

export function createIncrementalCompileCache(orderId: string): IncrementalCompileCache {
  return {
    orderId,
    entries: new Map<string, IncrementalCompileCacheEntry>(),
    inputHashes: new Map<string, string>(),
    definedDatumsByRow: new Map<string, string[]>(),
    referencedDatumsByRow: new Map<string, string[]>(),
  };
}

export function compileStudioDraftIncremental(
  draftInput: StudioDraft,
  ctx: CompileStudioDraftContext,
  cache: IncrementalCompileCache,
): { plan: CanonicalOrderPlan; recomputedRowIds: string[]; reusedRowIds: string[] } {
  const parsedTop = studioDraftTopLevelSchema.parse(draftInput);
  const standards: WorkshopStandards = workshopStandardsSchema.parse(
    parsedTop.workshopStandards ?? initialWorkshopStandards(),
  );
  const defaults = parsedTop.projectDefaults ?? {};
  const projectSettings = parsedTop.projectSettings;
  const orderId = identifier.parse(ctx.orderId);
  const revision = ctx.revision ?? (ctx.previousSnapshot ? ctx.previousSnapshot.revision + 1 : 1);

  if (cache.orderId !== orderId) {
    cache.orderId = orderId;
    cache.entries.clear();
    cache.inputHashes?.clear();
    cache.definedDatumsByRow?.clear();
    cache.referencedDatumsByRow?.clear();
    cache.lastStandardsHash = undefined;
    cache.lastProjectDefaultsHash = undefined;
    cache.lastProjectSettingsHash = undefined;
    cache.relevantStandardsHashByKind = undefined;
  }
  if (!cache.inputHashes) cache.inputHashes = new Map<string, string>();
  if (!cache.definedDatumsByRow) cache.definedDatumsByRow = new Map<string, string[]>();
  if (!cache.referencedDatumsByRow) cache.referencedDatumsByRow = new Map<string, string[]>();

  const standardsHash = canonicalPayloadHash(standards);
  const defaultsHash = canonicalPayloadHash(defaults);
  const roomInputs={layout:parsedTop.roomPlan?.utilities?.length?parsedTop.roomPlan:null,routes:parsedTop.production?.routes??[],calibration:standards.roomCalibration};
  const projectSettingsHash = canonicalPayloadHash({projectSettings,roomInputs});

  if (
    !cache.relevantStandardsHashByKind ||
    cache.lastStandardsHash !== standardsHash ||
    cache.lastProjectDefaultsHash !== defaultsHash ||
    cache.lastProjectSettingsHash !== projectSettingsHash
  ) {
    const kinds: StudioRowKind[] = [
      'FLAT_PANEL',
      'COLUMN',
      'CURVE_ARCH',
      'COMPOSITE_PROJECT',
      'PARAMETRIC_ASSEMBLY',
      'LINEAR_TRIM',
    ];
    const nextByKind: Partial<Record<StudioRowKind, string>> = {};
    for (const k of kinds) {
      nextByKind[k] = canonicalPayloadHash({roomInputs,
        standards: extractRelevantStandardsForRowKind(k, standards),
        defaults: extractRelevantProjectDefaultsForRowKind(k, defaults),
        ...(projectSettings !== undefined ? { projectSettings } : {}),
      });
    }
    cache.relevantStandardsHashByKind = nextByKind;
    cache.lastStandardsHash = standardsHash;
    cache.lastProjectDefaultsHash = defaultsHash;
    cache.lastProjectSettingsHash = projectSettingsHash;
  }

  const globalIssues: DfmIssue[] = [];
  const seenRowIds = new Set<string>();
  const rowMeta: Array<{
    row: StudioRow;
    rawRowJson: string;
    inputHash: string;
    relevantStandardsHash: string;
    datums: { defined: string[]; referenced: string[] };
    cached: IncrementalCompileCacheEntry | undefined;
    directlyChanged: boolean;
  }> = [];

  if (parsedTop.rows.length === 0) {
    globalIssues.push({
      code: 'INVALID_DIMENSIONS',
      severity: 'BLOCKED',
      message: 'StudioDraft must contain at least one row to compile.',
      anchor: { field: 'rows' },
    });
  }

  const dirtyDatums = new Set<string>();

  for (const rawRow of parsedTop.rows) {
    const rawObj = rawRow && typeof rawRow === 'object' ? (rawRow as Record<string, unknown>) : null;
    const candidateId = rawObj && typeof rawObj.studioRowId === 'string' ? rawObj.studioRowId.trim() : '';
    const cached = candidateId ? cache.entries.get(candidateId) : undefined;
    const rawRowJson = JSON.stringify(rawRow) ?? '';

    let parsedRow: StudioRow;
    let usedFastPath = false;

    if (
      cached &&
      cached.parsedRow &&
      cached.rawRowJson === rawRowJson &&
      cache.inputHashes.has(cached.parsedRow.studioRowId)
    ) {
      parsedRow = cached.parsedRow;
      usedFastPath = true;
    } else {
      parsedRow = studioRowSchema.parse(rawRow);
    }

    if (seenRowIds.has(parsedRow.studioRowId)) {
      globalIssues.push({
        code: 'DUPLICATE_STUDIO_ROW_ID',
        severity: 'BLOCKED',
        message: `Duplicate studioRowId "${parsedRow.studioRowId}" in StudioDraft.`,
        anchor: { field: 'studioRowId' },
      });
      continue;
    }
    seenRowIds.add(parsedRow.studioRowId);

    const relevantStandardsHash =
      cache.relevantStandardsHashByKind[parsedRow.kind] ??
      canonicalPayloadHash({
        standards: extractRelevantStandardsForRowKind(parsedRow.kind, standards),
        defaults: extractRelevantProjectDefaultsForRowKind(parsedRow.kind, defaults),
        ...(projectSettings !== undefined ? { projectSettings } : {}),
      });

    if (usedFastPath && cached) {
      const prevInputHash = cache.inputHashes.get(parsedRow.studioRowId)!;
      const directlyChanged = cached.relevantStandardsHash !== relevantStandardsHash;
      const datums = {
        defined: cache.definedDatumsByRow.get(parsedRow.studioRowId) ?? [],
        referenced: cache.referencedDatumsByRow.get(parsedRow.studioRowId) ?? [],
      };
      if (directlyChanged) {
        for (const d of datums.defined) dirtyDatums.add(d);
      }
      rowMeta.push({
        row: parsedRow,
        rawRowJson,
        inputHash: prevInputHash,
        relevantStandardsHash,
        datums,
        cached,
        directlyChanged,
      });
    } else {
      const resolvedOptions = resolveRowScopedOptions(parsedRow, defaults, standards);
      const inputHash = computeRowEngineeringHash(parsedRow, {
        projectDefaults: defaults,
        workshopStandards: standards,
        ...(resolvedOptions !== undefined ? { resolvedOptions } : {}),
      });
      const datums = extractRowDatumRefs(parsedRow);
      const prevInputHash = cache.inputHashes.get(parsedRow.studioRowId);
      const directlyChanged =
        !cached ||
        cached.relevantStandardsHash !== relevantStandardsHash ||
        prevInputHash !== inputHash;

      if (directlyChanged) {
        for (const d of datums.defined) dirtyDatums.add(d);
        for (const prevD of cache.definedDatumsByRow.get(parsedRow.studioRowId) ?? []) {
          dirtyDatums.add(prevD);
        }
      }

      rowMeta.push({
        row: parsedRow,
        rawRowJson,
        inputHash,
        relevantStandardsHash,
        datums,
        cached,
        directlyChanged,
      });
    }
  }

  // Prune removed rows from cache and collect datums of removed rows
  for (const existingRowId of Array.from(cache.entries.keys())) {
    if (!seenRowIds.has(existingRowId)) {
      for (const d of cache.definedDatumsByRow.get(existingRowId) ?? []) {
        dirtyDatums.add(d);
      }
      cache.entries.delete(existingRowId);
      cache.inputHashes.delete(existingRowId);
      cache.definedDatumsByRow.delete(existingRowId);
      cache.referencedDatumsByRow.delete(existingRowId);
    }
  }

  const recomputedRowIds: string[] = [];
  const reusedRowIds: string[] = [];
  const rowOutputs: CompiledSingleRowOutput[] = [];

  for (const meta of rowMeta) {
    const hasDirtyDependency = meta.datums.referenced.some(ref => dirtyDatums.has(ref));
    if (!meta.directlyChanged && !hasDirtyDependency && meta.cached) {
      reusedRowIds.push(meta.row.studioRowId);
      if (meta.cached.rawRowJson !== meta.rawRowJson) {
        meta.cached.rawRowJson = meta.rawRowJson;
        meta.cached.parsedRow = meta.row;
      }
      rowOutputs.push({
        compiledRow: { ...meta.cached.compiledRow },
        dfmParts: meta.cached.dfmParts,
        slotCouplings: meta.cached.slotCouplings,
        rowIssues: meta.cached.rowIssues,
      });
    } else {
      recomputedRowIds.push(meta.row.studioRowId);
      const out = compileSingleStudioRow(meta.row, {
        roomPlan:parsedTop.roomPlan,production:parsedTop.production,
        orderId,
        standards,
        defaults,
        projectSettings,
      });
      cache.entries.set(meta.row.studioRowId, {
        rowEngineeringHash: out.compiledRow.rowEngineeringHash,
        relevantStandardsHash: meta.relevantStandardsHash,
        compiledRow: out.compiledRow,
        dfmParts: out.dfmParts,
        slotCouplings: out.slotCouplings,
        rowIssues: out.rowIssues,
        rawRowJson: meta.rawRowJson,
        parsedRow: meta.row,
      });
      cache.inputHashes.set(meta.row.studioRowId, meta.inputHash);
      cache.definedDatumsByRow.set(meta.row.studioRowId, meta.datums.defined);
      cache.referencedDatumsByRow.set(meta.row.studioRowId, meta.datums.referenced);
      rowOutputs.push(out);
    }
  }

  const plan = finalizeOrderPlan({roomPlan:parsedTop.roomPlan,
    rows: rowMeta.map(m => m.row), stock: defaults.thicknessMm,
    orderId,
    revision,
    standards,
    rowOutputs,
    globalIssues,
  });

  return { plan, recomputedRowIds, reusedRowIds };
}

export function computeBomTotalRawSheetAreaSqM(bomItems: readonly CanonicalBomItem[]): number {
  let areaUm2 = 0;
  for (const item of bomItems) {
    if (item.partKind === 'SUB_ASSEMBLY' || !item.sheetNestable || item.materialCostExempt) {
      continue;
    }
    const wUm = Math.round(item.rawCutDims.widthMm * 1000);
    const hUm = Math.round(item.rawCutDims.heightMm * 1000);
    areaUm2 += wUm * hUm * item.quantity;
  }
  return Math.round((areaUm2 / 1e12) * 1000000) / 1000000;
}
