import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '@warehouse-os/wood-engine';

function setup() {
  const blank = engine.createBlankFurnitureAssembly(18, 'mdf_18_standard');
  assert.deepEqual(blank.parts, []);
  const cfg = { ...blank.furnitureConfig, customParts: ['a', 'b'].map((id, i) =>
    ({ id, label: id, widthMm: 300, heightMm: 250, yMm: 200 + 300 * i })) };
  const { spec } = engine.buildParametricFurnitureAssembly(cfg, blank);
  const [a, b] = spec.parts;
  spec.constraints = [{ constraintId: 'align', kind: 'ALIGN', axis: 'X', targetVar: 'xMm',
    targetPartId: a.partId, referencePartId: b.partId, enabled: true }];
  spec.joints = [{ jointId: 'manual', kind: 'FREE', partAId: a.partId, partBId: b.partId,
    edgeOrFaceA: 'top', edgeOrFaceB: 'bottom', deductFrom: 'NEITHER', clearanceMm: 0 }];
  return { cfg, spec, a };
}

test('M2 blank to custom assembly preserves IDs, joints, locks and current inherited dimensions', () => {
  const { cfg, spec, a } = setup();
  a.layerId = 'manual';
  a.locked = true;
  a.overrides = { widthMm: { value: 310, baseValue: 300, provenance: 'override', isOverridden: true } };
  a.dimsMm.widthMm = 310;
  const next = engine.buildParametricFurnitureAssembly({ ...cfg, totalLengthMm: 1250,
    customParts: [{ ...cfg.customParts[0], widthMm: 400, thicknessMm: 22 }, cfg.customParts[1]] }, spec).spec;
  const part = next.parts[0];
  assert.equal(part.partId, a.partId);
  assert.equal(part.layerId, 'manual');
  assert.equal(part.locked, true);
  assert.equal(part.dimsMm.widthMm, 310);
  assert.equal(part.dimsMm.thicknessMm, 22);
  assert.equal(engine.resetToInherited(part, 'widthMm').dimsMm.widthMm, 400);
  assert.deepEqual(next.constraints, spec.constraints);
  assert.deepEqual(next.joints, spec.joints);
  assert.throws(() => engine.buildParametricFurnitureAssembly({ ...cfg, customParts: [cfg.customParts[0], cfg.customParts[0]] }), /Duplicate/);
});

test('M2 duplicate keeps instance-specific references across reorder, resize and thickness changes', () => {
  const { cfg, spec } = setup();
  const copy = engine.duplicateParametricAssembly(spec, 'new').spec;
  const next = engine.buildParametricFurnitureAssembly({
    ...cfg, totalLengthMm: 1450, includeTop: true, includeBottom: true,
    customParts: [...cfg.customParts].reverse(),
  }, copy, { units: { boardThicknessMm: 22 } }).spec;
  assert.deepEqual(next.parts.slice(-2).map(p => p.partId), copy.parts.map(p => p.partId).reverse());
  assert.equal(next.parts.find(p => p.partKey === 'bottom-panel').dimsMm.thicknessMm, 22);
  assert.deepEqual(next.constraints, copy.constraints);
  assert.deepEqual(next.joints, copy.joints);
  assert.equal(next.overrideConflicts?.length ?? 0, 0);
});

test('M2 composite reference removal blocks production across JSON restore and cache reuse until acknowledged', () => {
  const { cfg, spec } = setup();
  const ctx = { orderId: 'm2' };
  const cache = engine.createIncrementalCompileCache(ctx.orderId);
  function compile(assembly, reused = false) {
    const draft = JSON.parse(JSON.stringify({ draftVersion: 2, projectDefaults: {}, rows: [{
      studioRowId: 'project', kind: 'COMPOSITE_PROJECT', quantity: 1, spec: { partName: 'project', subItems: [{
        subItemId: 'unit', kind: 'PARAMETRIC_ASSEMBLY', spec: assembly,
        transform3D: { xMm: 300, yMm: 0, zMm: 50, rotYDeg: 90 },
      }] },
    }] }));
    const full = engine.compileStudioDraftToOrderPlan(draft, ctx);
    const inc = engine.compileStudioDraftIncremental(draft, ctx, cache);
    assert.deepEqual(inc.reusedRowIds, reused ? ['project'] : []);
    assert.deepEqual(inc.plan.bomItems, full.bomItems);
    assert.deepEqual(inc.plan.rows[0].placements3D, full.rows[0].placements3D);
    assert.deepEqual(inc.plan.dfm, full.dfm);
    return full;
  }
  const parts = plan => plan.bomItems.filter(item => item.partKind === 'COMPONENT');
  assert.ok(compile(engine.createBlankFurnitureAssembly()).dfm.issues.some(i => i.code === 'EMPTY_ASSEMBLY' && i.severity === 'BLOCKED'));
  assert.equal(parts(compile(spec)).length, 2);
  const changed = { ...cfg, customParts: [cfg.customParts[0]] };
  const removed = engine.buildParametricFurnitureAssembly(changed, spec).spec;
  assert.deepEqual(removed.constraints, []);
  assert.deepEqual(removed.joints, []);
  const reopened = engine.buildParametricFurnitureAssembly(changed, JSON.parse(JSON.stringify(removed))).spec;
  assert.equal(parts(compile(reopened)).length, 1);
  const blocked = plan => plan.dfm.issues.some(i => i.code === 'PART_OVERRIDE_CONFLICT' && i.severity === 'BLOCKED');
  assert.ok(blocked(compile(reopened, true)));
  const resolved = engine.resolvePartOverrideConflict(reopened, reopened.overrideConflicts[0].conflictId, 'remove');
  assert.ok(!blocked(compile(resolved)));
});
