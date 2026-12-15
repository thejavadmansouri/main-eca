import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateCutDimensions } from '@warehouse-os/wood-engine';
import { applyEdgeDeduction } from '../src/utils/applyEdgeDeduction.js';

const fixtures = JSON.parse(readFileSync(new URL('../../packages/wood-engine/test/dimensions.json', import.meta.url), 'utf8'));
for (const { name, input, cutDims } of fixtures) {
  test('designer ESM – ' + name, () => {
    const { finishedDims, edgeBandsMm = {}, ...allowances } = input;
    assert.deepEqual(calculateCutDimensions(input).cutDims, cutDims);
    const ids = { L1: 'L', L2: 'R', W1: 'T', W2: 'B' };
    const edges = Object.entries(edgeBandsMm).map(([edge, thickness]) => ({ side: ids[edge], thickness }));
    const [cut] = applyEdgeDeduction([{
      width: finishedDims.widthMm, length: finishedDims.heightMm, edges, ...allowances,
    }]);
    assert.deepEqual({ widthMm: cut.width, heightMm: cut.height }, cutDims);
    assert.equal(cut.length, finishedDims.heightMm);
    assert.deepEqual(applyEdgeDeduction([cut]), [cut]);
  });
}

test('invalid input cannot be nested', () => {
  assert.throws(() => applyEdgeDeduction([{ width: 0, length: 720 }]), { status: 'BLOCKED' });
});
