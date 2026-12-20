import { z } from 'zod';
import {
  identifier,
  nonNegativeMm,
  positiveMm,
} from '../../validation/geometry-validation.js';
import { faceCanvasSchema } from '../face-canvas.js';
import { faceFeatureOpSchema } from './face-features.js';
import { positiveVolumeOpSchema } from './positive-volumes.js';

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
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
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
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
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
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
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
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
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
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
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
  positiveVolumes: z.array(positiveVolumeOpSchema).optional(),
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
