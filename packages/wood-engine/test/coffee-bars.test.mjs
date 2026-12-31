import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as w from '@warehouse-os/wood-engine';
import examples from '../examples/coffee-bars.cjs';

for (const [name, partCount, sheetCount, radius, dimensions] of [
  ['c1', 88, 74, 490, [1200, 2520, 620]],
  ['c2', 151, 120, 596, [2400, 2500, 600]],
  ['c3', 83, 81, 471, [1100, 2150, 540]],
]) {
  test(name + ' preserves editable parts, placements and the machined arch', () => {
    const source = examples.createCoffeeBar(name, 'free-' + name);
    const draft = w.studioDraftSchema.parse(JSON.parse(JSON.stringify(source)));
    assert.deepEqual(draft, source);
    assert.equal(draft.projectTitle, name);
    const n = draft.projectTitle,
      s = draft.rows[0].spec;
    const row = w.compileStudioDraftToOrderPlan(draft, { orderId: draft.orderId, revision: 1 }).rows[0];
    assert.equal(row.dfmStatus, 'OK');
    const places = row.placements3D.filter((p) => p.partKind === 'COMPONENT');
    assert.equal(s.parts.length, places.length);
    const { lengthMm: L, depthMm: D, heightMm: H } = s.overallDimsMm;
    assert.deepEqual([L, H, D], dimensions);
    assert.equal(places.length, partCount);
    assert.equal(row.bomItems.filter((b) => b.sheetNestable).length, sheetCount);
    assert.equal(s.parts.filter((p) => p.isGlass).length, n === 'c2' ? 2 : 0);
    const boxes = [];
    for (const a of places) {
      const part = s.parts.find((p) => p.partKey === a.partKey);
      const b = row.bomItems.find((b) => b.partKey === a.partKey);
      assert(b && b.thicknessMm === part.dimsMm.thicknessMm);
      const { x, y, z } = a.positionMm,
        { widthMm: l, heightMm: h, depthMm: d } = a.dimsMm;
      // Curved trim is specified by its developed length, not a rectangular envelope.
      if (part.metadata?.archSoffit) continue;
      const p = [x - l / 2 + L / 2, y - h / 2, z - d / 2],
        v = [x + l / 2 + L / 2, y + h / 2, z + d / 2];
      v[2] += D / 2;
      p[2] += D / 2;
      assert(p.every((t) => t >= 0) && v[0] <= L && v[1] <= H && v[2] <= D, a.partKey + ' out of bounds');
      for (const prev of boxes)
        if (p.every((min, i) => Math.min(prev.v[i], v[i]) - Math.max(prev.p[i], min) > 0.01))
          throw Error('collision ' + prev.k + ' ' + a.partKey);
      boxes.push({ p, v, k: a.partKey });
    }
    const fascia = row.bomItems.find((b) => b.partKey === n + '-arch'),
      op = fascia.cncOps[0],
      r = radius;
    assert.equal(op.type, 'PANEL_OUTLINE');
    assert.equal(op.depthMm, fascia.thicknessMm);
    assert(w.validPanelOutline(op.vertices, fascia.finishedDims.widthMm, fascia.finishedDims.heightMm));
    assert.equal(Math.max(...op.vertices.map((v) => v.yMm).slice(1, -3)), r);
    const area = op.vertices.reduce((sum, p, i, v) => {
      let q = v[(i + 1) % v.length];
      return sum + (p.xMm * q.yMm - q.xMm * p.yMm) / 2;
    }, 0);
    assert(
      Math.abs(area - (fascia.finishedDims.widthMm * fascia.finishedDims.heightMm - (Math.PI * r * r) / 2)) <
        32,
    );
  });
}
