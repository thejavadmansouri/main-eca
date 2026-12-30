import { z } from 'zod';
import { optionValueSchema, type OptionValue } from '../../options/types.js';
import {
  identifier,
  edgeCodeSchema,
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
  'PARAMETRIC_ASSEMBLY',
  'LINEAR_TRIM',
]);
export type CompositeProjectSubItemKind = z.infer<typeof compositeProjectSubItemKindSchema>;

const childOptions = z.record(z.string(), optionValueSchema(z.custom<unknown>(() => true)) as z.ZodType<OptionValue<unknown>>);

export const compositeProjectSubItemSchema = z.strictObject({
  subItemId: identifier,
  options: childOptions.optional(),
  partEdges: z.partialRecord(edgeCodeSchema, childOptions).optional(),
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

export type CompositeSnapMode =
  | 'ATTACH_RIGHT'
  | 'ATTACH_LEFT'
  | 'ATTACH_FRONT'
  | 'ATTACH_BACK'
  | 'STACK_ON_TOP'
  | 'ALIGN_BOTTOM'
  | 'ALIGN_TOP'
  | 'ALIGN_FRONT'
  | 'ALIGN_BACK'
  | 'TURN_L_90_RIGHT'
  | 'TURN_L_90_LEFT';

export interface CompositeSubItemBox {
  subItemId: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

const roundSnap2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Computes world-space axis-aligned bounding boxes for each sub-item in a
 * compiled `COMPOSITE_PROJECT` row from its `placements3D`.
 */
export function computeCompositeSubItemBoxes(params: {
  studioRowId: string;
  subItems: readonly CompositeProjectSubItem[];
  placements3D: ReadonlyArray<{
    partId: string;
    partKey: string;
    partKind: string;
    dimsMm: { widthMm: number; heightMm: number; depthMm: number };
    positionMm: { x: number; y: number; z: number };
    rotationRad: { x: number; y: number; z: number };
  }>;
}): Map<string, CompositeSubItemBox> {
  const result = new Map<string, CompositeSubItemBox>();
  for (const sub of params.subItems) {
    const encodedRowPrefix = encodeURIComponent(`${params.studioRowId}__${sub.subItemId}`);
    const accKey = `sub-${sub.subItemId}`;
    const matching = params.placements3D.filter(p => {
      if (p.partKind !== 'COMPONENT') return false;
      if (sub.kind === 'ACCESSORY') {
        return p.partKey === accKey || p.partId.endsWith(`/${accKey}`);
      }
      const seg = p.partId.split('/')[1] ?? '';
      return seg === encodedRowPrefix;
    });
    if (matching.length === 0) {
      const t = sub.transform3D ?? { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 };
      result.set(sub.subItemId, {
        subItemId: sub.subItemId,
        minX: t.xMm - 100,
        maxX: t.xMm + 100,
        minY: t.yMm,
        maxY: t.yMm + 100,
        minZ: t.zMm - 100,
        maxZ: t.zMm + 100,
      });
      continue;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (const p of matching) {
      const cosY = Math.abs(Math.cos(p.rotationRad.y));
      const sinY = Math.abs(Math.sin(p.rotationRad.y));
      const halfW = (p.dimsMm.widthMm * cosY + p.dimsMm.depthMm * sinY) / 2;
      const halfD = (p.dimsMm.widthMm * sinY + p.dimsMm.depthMm * cosY) / 2;
      const halfH = p.dimsMm.heightMm / 2;
      minX = Math.min(minX, p.positionMm.x - halfW);
      maxX = Math.max(maxX, p.positionMm.x + halfW);
      minY = Math.min(minY, p.positionMm.y - halfH);
      maxY = Math.max(maxY, p.positionMm.y + halfH);
      minZ = Math.min(minZ, p.positionMm.z - halfD);
      maxZ = Math.max(maxZ, p.positionMm.z + halfD);
    }

    result.set(sub.subItemId, {
      subItemId: sub.subItemId,
      minX: roundSnap2(minX),
      maxX: roundSnap2(maxX),
      minY: roundSnap2(minY),
      maxY: roundSnap2(maxY),
      minZ: roundSnap2(minZ),
      maxZ: roundSnap2(maxZ),
    });
  }
  return result;
}

/**
 * Computes the updated `Transform3D` that snaps `target` relative to `anchor`.
 */
export function computeCompositeSnapTransform(params: {
  targetBox: CompositeSubItemBox;
  anchorBox: CompositeSubItemBox;
  targetTransform: Transform3D;
  mode: CompositeSnapMode;
}): Transform3D {
  const { targetBox, anchorBox, targetTransform, mode } = params;
  const cur: Transform3D = {
    xMm: targetTransform.xMm ?? 0,
    yMm: targetTransform.yMm ?? 0,
    zMm: targetTransform.zMm ?? 0,
    rotYDeg: targetTransform.rotYDeg ?? 0,
  };
  const targetW = targetBox.maxX - targetBox.minX;
  const targetD = targetBox.maxZ - targetBox.minZ;

  switch (mode) {
    case 'ATTACH_RIGHT':
      return {
        ...cur,
        xMm: roundSnap2(cur.xMm + (anchorBox.maxX - targetBox.minX)),
        yMm: roundSnap2(cur.yMm + (anchorBox.minY - targetBox.minY)),
        zMm: roundSnap2(cur.zMm + (anchorBox.maxZ - targetBox.maxZ)),
      };
    case 'ATTACH_LEFT':
      return {
        ...cur,
        xMm: roundSnap2(cur.xMm + (anchorBox.minX - targetBox.maxX)),
        yMm: roundSnap2(cur.yMm + (anchorBox.minY - targetBox.minY)),
        zMm: roundSnap2(cur.zMm + (anchorBox.maxZ - targetBox.maxZ)),
      };
    case 'ATTACH_FRONT':
      return {
        ...cur,
        zMm: roundSnap2(cur.zMm + (anchorBox.maxZ - targetBox.minZ)),
      };
    case 'ATTACH_BACK':
      return {
        ...cur,
        zMm: roundSnap2(cur.zMm + (anchorBox.minZ - targetBox.maxZ)),
      };
    case 'STACK_ON_TOP':
      return {
        ...cur,
        yMm: roundSnap2(cur.yMm + (anchorBox.maxY - targetBox.minY)),
      };
    case 'ALIGN_BOTTOM':
      return {
        ...cur,
        yMm: roundSnap2(cur.yMm + (anchorBox.minY - targetBox.minY)),
      };
    case 'ALIGN_TOP':
      return {
        ...cur,
        yMm: roundSnap2(cur.yMm + (anchorBox.maxY - targetBox.maxY)),
      };
    case 'ALIGN_FRONT':
      return {
        ...cur,
        zMm: roundSnap2(cur.zMm + (anchorBox.maxZ - targetBox.maxZ)),
      };
    case 'ALIGN_BACK':
      return {
        ...cur,
        zMm: roundSnap2(cur.zMm + (anchorBox.minZ - targetBox.minZ)),
      };
    case 'TURN_L_90_RIGHT': {
      const nextRot = (cur.rotYDeg + 90) % 360;
      const newSpanX = targetD;
      const newSpanZ = targetW;
      return {
        xMm: roundSnap2(anchorBox.maxX - newSpanX / 2),
        yMm: roundSnap2(cur.yMm + (anchorBox.minY - targetBox.minY)),
        zMm: roundSnap2(anchorBox.maxZ + newSpanZ / 2),
        rotYDeg: nextRot,
      };
    }
    case 'TURN_L_90_LEFT': {
      const nextRot = (cur.rotYDeg - 90 + 360) % 360;
      const newSpanX = targetD;
      const newSpanZ = targetW;
      return {
        xMm: roundSnap2(anchorBox.minX + newSpanX / 2),
        yMm: roundSnap2(cur.yMm + (anchorBox.minY - targetBox.minY)),
        zMm: roundSnap2(anchorBox.maxZ + newSpanZ / 2),
        rotYDeg: nextRot,
      };
    }
  }
}
