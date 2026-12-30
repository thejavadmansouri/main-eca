import { expect, it } from 'vitest';
import { solveParametricAssembly } from '@warehouse-os/wood-engine';
import { kitchenSpec, readKitchen, kitchenUpdate, type Kitchen } from './kitchen-layout';
const base: Kitchen = {
  height: 840,
  depth: 560,
  thickness: 16,
  gap: 2,
  upper: true,
  upperHeight: 720,
  upperDepth: 320,
  clearance: 550,
  counter: true,
  units: [
    { id: 1, width: 600, shelves: 1, front: 'single' },
    { id: 2, width: 800, shelves: 2, front: 'pair' },
  ],
};
it('keeps separate IDs, 2 mm gaps and correct upper-cabinet clearance', () => {
  const spec = kitchenSpec(base);
  expect(spec.parts).toHaveLength(29);
  expect(new Set(spec.parts.map((p) => p.partKey)).size).toBe(29);
  const door = spec.parts.find((p) => p.partKey === 'wall-2-door-0')!;
  expect(door.dimsMm.widthMm).toBe(397);
  expect(door.localTransformMm.yMm).toBe(1766);
  expect(spec.overallDimsMm).toEqual({ lengthMm: 1400, heightMm: 2126, depthMm: 576 });
  const solved = solveParametricAssembly(spec);
  for (const p of solved.parts) {
    const expected=spec.parts.find(q=>q.partId===p.partId)!;
    expect(p.computedFinishedDimsMm.widthMm,p.partKey).toBeCloseTo(expected.dimsMm.widthMm);
    expect(p.localTransformMm.xMm,p.partKey).toBeCloseTo(expected.localTransformMm.xMm);
  }
  expect(solved.issues.filter((i) => i.severity === 'BLOCKED')).toEqual([]);
  expect(readKitchen(JSON.parse(JSON.stringify(spec)))).toEqual(base);
});
it('keeps stable IDs across reordering and protects advanced edits', () => {
  const spec = kitchenSpec(base);
  const next = { ...base, units: [...base.units].reverse() };
  const changed = kitchenUpdate({ ...spec }, next);
  expect(changed.parts.map((p) => p.partId).sort()).toEqual(spec.parts.map((p) => p.partId).sort());
  spec.parts[0]!.locked = true;
  expect(() => kitchenUpdate({ ...spec }, next)).toThrow();
});
it('rejects an impossible shelf stack', () => {
  expect(() => kitchenSpec({ ...base, height: 40 })).toThrow();
});
