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
