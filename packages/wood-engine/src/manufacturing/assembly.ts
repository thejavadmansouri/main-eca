import { z } from 'zod';
import { dimensionsSchema, identifier } from '../validation/geometry-validation.js';
import { materialRoleSchema, thicknessSchema } from '../offcut-matching/index.js';
import { routeSchema } from '../routing/index.js';

// Keys come from persistent source rows / BOM slots, never array positions or dimensions.
function key(value: string) {
  return encodeURIComponent(identifier.parse(value));
}
export function partId(orderId: string, rowKey: string, partKey: string): string {
  return [key(orderId), key(rowKey), key(partKey)].join('/');
}
export function pieceInstanceId(parentPartId: string, instanceKey: string): string {
  return parentPartId + '#' + key(instanceKey);
}

export const assemblyBindingSchema = z.discriminatedUnion('mode', [
  z.strictObject({
    mode: z.literal('STRICT_SLOT_BINDING'), parentPieceId: identifier, slotId: identifier,
  }),
  z.strictObject({
    mode: z.literal('DYNAMIC_POOL_BINDING'), poolId: identifier, parentPieceId: identifier.optional(),
  }),
]);
export type AssemblyBinding = z.infer<typeof assemblyBindingSchema>;
export const pieceInstanceSchema = z.strictObject({
  pieceInstanceId: identifier, binding: assemblyBindingSchema.optional(),
});
export type PieceInstance = z.infer<typeof pieceInstanceSchema>;
const shared = {
  partId: identifier,
  studioRowId: identifier.optional(),
  pieces: z.array(pieceInstanceSchema).min(1),
  finishedDims: dimensionsSchema,
  grainDirection: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE']).optional(),
  cncOps: z.array(z.record(z.string(), z.unknown())).optional(),
  route: routeSchema.optional(),
};
export const partSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...shared, kind: z.literal('COMPONENT'),
    sheetNestable: z.boolean(), materialCostExempt: z.literal(false),
    materialId: identifier, role: materialRoleSchema, thickness: thicknessSchema,
    cutDims: dimensionsSchema,
  }),
  z.strictObject({
    ...shared, kind: z.literal('SUB_ASSEMBLY'),
    sheetNestable: z.literal(false), materialCostExempt: z.literal(true),
  }),
]);
export type Part = z.infer<typeof partSchema>;

export const approvedPartsSnapshotSchema = z.array(partSchema).min(1).superRefine((parts, ctx) => {
  const partIds = new Set<string>();
  const pieces = new Map<string, Part['kind']>();
  const slots = new Set<string>();
  const parents = new Map<string, string>();
  const issue = (message: string) => ctx.addIssue({ code: 'custom', message });
  for (const part of parts) {
    if (partIds.has(part.partId)) issue('Duplicate part ID');
    partIds.add(part.partId);
    for (const { pieceInstanceId: id, binding } of part.pieces) {
      if (pieces.has(id)) issue('Duplicate physical piece ID');
      pieces.set(id, part.kind);
      if (binding?.parentPieceId) parents.set(id, binding.parentPieceId);
      if (binding?.mode === 'STRICT_SLOT_BINDING') {
        const slot = JSON.stringify([binding.parentPieceId, binding.slotId]);
        if (slots.has(slot)) issue('A physical assembly slot cannot be filled twice');
        slots.add(slot);
      }
    }
  }
  const done = new Set<string>();
  for (const [id, parent] of parents) {
    if (pieces.get(parent) !== 'SUB_ASSEMBLY') issue('Unknown assembly parent for ' + id);
    const chain = new Set<string>();
    let cursor: string | undefined = id;
    while (cursor && !done.has(cursor)) {
      if (chain.has(cursor)) {
        issue('Assembly cycle at ' + cursor);
        break;
      }
      chain.add(cursor);
      cursor = parents.get(cursor);
    }
    for (const member of chain) done.add(member);
  }
});
