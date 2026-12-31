import { normalizePolyarc } from '@warehouse-os/wood-engine';
import { saveLocalFreeEntryProject, loadLocalFreeEntryProject } from '@/lib/studio-free-entry-api';
import { archGeometry, fromClipboard } from './arch-profile';
import { expect, it } from 'vitest';
import { solveParametricAssembly, compileStudioDraftToOrderPlan } from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { buildDesign, savedDesign, rebuildDesign, makeBody } from './guided-design';
import { attachFront, positionProfile, type Attachment } from './face-attachment';

const body = { width: 1800, height: 900, depth: 600, thickness: 16, materialId: 'raw_mdf_16' };
const arch: Attachment = {
  op: 'through',
  x: 'center',
  y: 'center',
  width: 1320,
  height: 820,
  gap: 20,
  depth: 6,
  points: [
    { xMm: 0, yMm: 0 },
    { xMm: 1, yMm: 0 },
    { xMm: 1, yMm: 0.7 },
    { xMm: 0.5, yMm: 1 },
    { xMm: 0, yMm: 0.7 },
  ],
};
it('centres a profile, then seats against the selected edges', () => {
  expect(positionProfile(arch, 1800, 900)).toMatchObject({ x: 240, y: 40 });
  expect(positionProfile({ ...arch, x: 'right', y: 'bottom' }, 1800, 900)).toMatchObject({
    x: 460,
    y: 20,
  });
  expect(() => positionProfile(arch, 1200, 900)).toThrow();
});
it.each(['through', 'pocket', 'relief'] as const)('builds a flush front and %s with one host', (op) => {
  const spec = attachFront(makeBody(body), 16, { ...arch, op });
  const front = spec.parts.find((p) => p.partId === 'guide-front')!;
  expect(front.localTransformMm.zMm - 8).toBe(300);
  const solved = solveParametricAssembly(spec);
  expect(solved.issues.filter((i) => i.severity === 'BLOCKED')).toEqual([]);
  if (op === 'relief') {
    expect(spec.parts.find((p) => p.partId === 'guide-relief')!.localTransformMm.zMm - 3).toBe(316);
  } else {
    const draft = createEmptyFreeEntryDraft('guide-check');
    draft.rows.push({ studioRowId: 'bar', kind: 'PARAMETRIC_ASSEMBLY', spec: { ...spec }, quantity: 1 });
    const plan = compileStudioDraftToOrderPlan(draft, { orderId: draft.orderId! });
    expect(plan.bomItems.flatMap(part=>part.cncOps)).toContainEqual(expect.objectContaining({
      type:'CUSTOM_POLYGON',opId:'guide-profile',face:'FRONT'
    }));
    expect(front.faces.FRONT!.surface?.faceFeatures?.[0]).toMatchObject({ through: op === 'through' });
  }
});
it('rejects invalid depth without mutating the host', () => {
  const base = makeBody(body);
  expect(() => attachFront(base, 16, { ...arch, op: 'pocket', depth: 16 })).toThrow();
  expect(base.parts).toHaveLength(4);
});
it('rebuilds after reload with proportional dimensions and no drift', () => {
  const design = { body, front: true, attachment: arch, proportional: { width: 1800, height: 900 } };
  const spec = JSON.parse(JSON.stringify(buildDesign(design)));
  const next = { ...savedDesign(spec)!, body: { ...body, width: 2100, height: 1200 } };
  const result = rebuildDesign(spec, next);
  const cut = result.parts.find((p) => p.partId === 'guide-front')!.faces.FRONT!.surface!
    .faceFeatures![0]!;
  if (cut.kind !== 'CUSTOM_POLYGON') throw Error('missing contour');
  expect(cut.vertices[0]!.xMm).toBeCloseTo(280);
  expect(rebuildDesign({ ...result }, next)).toEqual(result);
  expect(result.joints.map((j) => j.jointId)).toEqual(
    spec.joints.map((j: { jointId: string }) => j.jointId),
  );
  spec.parts[0].locked = true;
  expect(() => rebuildDesign(spec, next)).toThrow();
});
it('keeps the previous valid design if a fixed profile no longer fits', () => {
  const design = { body, front: true, attachment: arch };
  const spec = buildDesign(design);
  expect(() => rebuildDesign({ ...spec }, { ...design, body: { ...body, width: 1000 } })).toThrow();
  expect(spec.overallDimsMm.lengthMm).toBe(1800);
});
it('stores the drawn arch and rebuilds its actual CNC operation after local reopen', () => {
  const source = archGeometry(1320, 820, 330);
  const attachment = fromClipboard({
    ...normalizePolyarc(source),
    nameFa: 'arch',
    sourceTabTitle: '2',
    archDepth: 6,
  });
  expect(attachment.points.length).toBeGreaterThan(50);
  expect(attachment.height).toBeCloseTo(820);
  const design = { body, front: true, attachment };
  const draft = createEmptyFreeEntryDraft('guide-save');
  draft.rows.push({
    studioRowId: 'counter',
    kind: 'PARAMETRIC_ASSEMBLY',
    spec: { ...buildDesign(design) },
    quantity: 1,
  });
  saveLocalFreeEntryProject({
    id: draft.orderId!,
    title: 'Test',
    projectTitle: 'Test',
    isFreeEntry: true,
    revision: 1,
    updatedAt: new Date().toISOString(),
    draft,
  });
  const restored = loadLocalFreeEntryProject(draft.orderId!)!.draft;
  const original = restored.rows[0]!.spec;
  expect(savedDesign(original)).toEqual(design);
  expect(rebuildDesign(original, design)).toEqual(original);
  const plan = compileStudioDraftToOrderPlan(restored, { orderId: restored.orderId! });
  expect(plan.bomItems.flatMap(part=>part.cncOps)).toContainEqual(expect.objectContaining({
      type:'CUSTOM_POLYGON',opId:'guide-profile',face:'FRONT'
    }));
  const raised = { ...design, attachment: { ...attachment, op: 'relief' as const } };
  restored.rows[0]!.spec = { ...rebuildDesign(original, raised) };
  const relief = compileStudioDraftToOrderPlan(restored, { orderId: restored.orderId! });
  expect(relief.dfm.issues).toContainEqual(expect.objectContaining({code:'RELIEF_TOOLPATH_REQUIRED',severity:'BLOCKED'}));
  expect(() => archGeometry(300, 200, 180)).toThrow();
});
