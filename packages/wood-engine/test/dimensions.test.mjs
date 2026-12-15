import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { calculateCutDimensions, dimensionInputSchema, resolvePartDimensions } from '@warehouse-os/wood-engine';

const require = createRequire(import.meta.url);
const cjs = require('@warehouse-os/wood-engine/dimensions');
const fixtures = require('./dimensions.json');

for (const { name, input, cutDims } of fixtures) {
  test('ESM/CJS – ' + name, () => {
    const result = calculateCutDimensions(dimensionInputSchema.parse(input));
    assert.deepEqual(result.cutDims, cutDims);
    assert.deepEqual(result.finishedDims, input.finishedDims);
    assert.deepEqual(cjs.calculateCutDimensions(input), result);
    assert.deepEqual(calculateCutDimensions(result), result);
  });
}

const finishedDims = { widthMm: 400, heightMm: 716 };
test('legacy CNC sizes always mean per side', () => {
  for (const cncOversizeMm of [3, 5, 10, 20]) {
    const { cutDims } = calculateCutDimensions({ finishedDims, cncOversizeMm });
    assert.equal(cutDims.widthMm, 400 + 2 * cncOversizeMm);
    assert.equal(cutDims.heightMm, 716 + 2 * cncOversizeMm);
  }
});

test('reject invalid dimensions, deductions and allowances, including before oversize', () => {
  const cases = [
    ...[0, -1, NaN, Infinity, -Infinity, 0.001, Number.MAX_VALUE].flatMap(bad => [
      { finishedDims: { ...finishedDims, widthMm: bad } },
      { finishedDims: { ...finishedDims, heightMm: bad } },
    ]),
    { edgeBandsMm: { L1: 200, L2: 200 }, pressOversizePerSideMm: 10 },
    { edgeBandsMm: { W1: 717 } }, { edgeBandsMm: { L1: NaN } },
    { edgeBandsMm: { top: 2 } }, { edgeBandsMm: { L1: -1 } },
    { pressOversizePerSideMm: Infinity }, { cncTrimOversizePerSideMm: -1 },
    { cncOversizeMm: NaN }, { ignoreUnderMm: -1 },
  ];
  for (const candidate of cases) {
    const result = calculateCutDimensions({ finishedDims, ...candidate });
    assert.equal(result.status, 'BLOCKED');
    assert.equal(result.cutDims, null);
    assert.ok(result.issues[0].code && result.issues[0].anchor.field);
  }
});

test('a pre-deducted draft is preserved exactly, even when standards change', () => {
  const stored = { width: 399.46, height: 714.85, edgeDeducted: true,
    finishedWidth: 400, finishedHeight: 716, cncOversizeMm: 20 };
  const out = resolvePartDimensions(stored, { L1: 5 });
  assert.deepEqual(out.cutDims, { widthMm: 399.46, heightMm: 714.85 });
  assert.deepEqual(out.finishedDims, finishedDims);
  assert.equal(resolvePartDimensions({ ...stored, width: 0 }, {}).status, 'BLOCKED');
});
