import test from 'node:test';
import assert from 'node:assert/strict';
import {
  solveCurveArch,
  placeCurveSeams,
  evaluateOffcutFit,
  doesOffcutMatchMaterial,
  extractDecorCodes,
} from '@warehouse-os/wood-engine';

test('Gate 2 regression: placeCurveSeams finds valid 3-layer staggered seams on 360deg R=700 cylinder', () => {
  const curve = solveCurveArch({
    kind: 'HALF_CYLINDER',
    heightMm: 2200,
    arc: {
      finishedRadiusMm: 700,
      curveStartMm: 0,
      curveEndMm: 500,
      sweepDeg: 360,
      skin: { method: '3+3+3' },
    },
    seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
  });
  assert.equal(curve.status, 'OK');

  // Valid 3-layer placement exists (e.g. stud indices [1,7,13], [3,9,15], [5,11,17], stagger >= 440mm, max span <= 1500mm)
  const seams = placeCurveSeams({
    partId: 'cyl-360-r700',
    layers: curve.layers,
    studs: curve.studs,
    maxSheetSpanMm: 1500,
    policy: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
  });
  assert.equal(seams.status, 'OK');
  assert.equal(seams.layerPlacements.length, 3);
  assert.ok((seams.minAchievedStaggerMm ?? 0) >= 300);
});

test('Gate 2 regression: extractDecorCodes and offcut matchers do not confuse A12 with A12-B', () => {
  assert.deepEqual([...extractDecorCodes('A12-B')], ['a12b']);

  const offcut = {
    id: 'off-a12b',
    materialType: 'MDF روکش دار',
    colorCode: 'A12-B',
    coreMaterial: 'MDF',
    lengthMm: 1000,
    widthMm: 600,
    thicknessMm: 16,
    measurementStatus: 'NOMINAL_ONLY',
    status: 'AVAILABLE',
  };

  const fit = evaluateOffcutFit(offcut, {
    materialType: 'MDF روکش دار',
    colorCode: 'A12',
    thicknessMm: 16,
    lengthMm: 400,
    widthMm: 300,
  });
  assert.equal(fit.ok, false);
  assert.ok(fit.failedChecks.includes('colorCode'));

  const webMatch = doesOffcutMatchMaterial(offcut, 'custom', 'MDF روکش دار A12', 16);
  assert.equal(webMatch, false);
});

test('Gate 2 regression: evaluateOffcutFit and doesOffcutMatchMaterial agree when RAL code is in materialType vs colorCode', () => {
  const offcut = {
    id: 'off-ral7035',
    materialType: 'MDF رنگی',
    colorCode: 'RAL 7035',
    coreMaterial: 'MDF',
    lengthMm: 1000,
    widthMm: 600,
    thicknessMm: 16,
    measurementStatus: 'NOMINAL_ONLY',
    status: 'AVAILABLE',
  };
  const req = {
    materialType: 'MDF رنگی RAL-7035',
    colorCode: 'RAL-7035',
    thicknessMm: 16,
    lengthMm: 400,
    widthMm: 300,
  };

  const fit = evaluateOffcutFit(offcut, req);
  const webMatch = doesOffcutMatchMaterial(offcut, 'custom', req.materialType, 16);
  assert.equal(fit.ok, true);
  assert.equal(webMatch, true);
  assert.equal(fit.ok, webMatch);
});

test('Gate 2 regression: extractDecorCodes ignores thickness units like MDF 16mm and preserves parity with MDF 16 میل', () => {
  assert.deepEqual([...extractDecorCodes('MDF 16mm سفید')], []);

  const offcut = {
    id: 'off-mdf16',
    materialType: 'MDF 16 میل سفید',
    colorCode: 'سفید',
    coreMaterial: 'MDF',
    lengthMm: 1000,
    widthMm: 600,
    thicknessMm: 16,
    measurementStatus: 'NOMINAL_ONLY',
    status: 'AVAILABLE',
  };
  const req = {
    materialType: 'MDF 16mm سفید',
    colorCode: 'سفید',
    thicknessMm: 16,
    lengthMm: 400,
    widthMm: 300,
  };

  const fit = evaluateOffcutFit(offcut, req);
  const webMatch = doesOffcutMatchMaterial(offcut, 'white_16', req.materialType, 16);
  assert.equal(fit.ok, true);
  assert.equal(webMatch, true);
  assert.equal(fit.ok, webMatch);
});
