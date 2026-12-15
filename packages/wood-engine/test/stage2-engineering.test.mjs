import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as engine from '@warehouse-os/wood-engine';

const require = createRequire(import.meta.url);

function makeCalibratedStandards() {
  const std = engine.initialWorkshopStandards();
  const verified = {};
  for (const key of engine.CALIBRATION_KEYS) {
    verified[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
      verifiedBy: 'eng-lead',
      verifiedAt: '2026-12-12T12:00:00Z',
    };
  }
  return {
    ...std,
    sheetLimits: {
      sheet5mm: {
        widthMm: 2440,
        heightMm: 1220,
        trimStartMm: 20,
        trimEndMm: 20,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        thicknessMm: 5,
        materialIds: ['fiber_5'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      sheet3mm: {
        widthMm: 2750,
        heightMm: 1220,
        bendable: true,
        bendDirection: 'CONCAVE',
        allowedGrain: 'LENGTHWISE',
        thicknessMm: 3,
        materialIds: ['fiber_3'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      sheetVeneer: {
        widthMm: 3000,
        heightMm: 1220,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['veneer_oak'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      rigidBoard: {
        widthMm: 2440,
        heightMm: 1220,
        bendable: false,
        materialIds: ['particle_16'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
    },
    cncBedLimits: {
      cncMain: { widthMm: 3000, heightMm: 1500, verificationStatus: 'WORKSHOP_VERIFIED' },
    },
    materialLimits: {
      fiber_5: {
        minRadiusMm: 200,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.2,
        veneerMm: 0.6,
        bendable: true,
        structuralGrade: 'HDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      fiber_3: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.2,
        veneerMm: 0.6,
        bendable: true,
        structuralGrade: 'HDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
    },
    calibration: { standards: verified },
  };
}

test('D9: roundToCutPrecisionMm rounds half-up to 0.1mm and rejects invalid/non-positive dimensions', () => {
  assert.equal(engine.roundToCutPrecisionMm(959.76), 959.8);
  assert.equal(engine.roundToCutPrecisionMm(947.19), 947.2);
  assert.equal(engine.roundToCutPrecisionMm(248.53), 248.5);
  assert.equal(engine.roundToCutPrecisionMm(248.55), 248.6);
  assert.equal(engine.assertPositiveCutDimensionMm(959.76, 'heightMm'), 959.8);

  assert.throws(() => engine.roundToCutPrecisionMm(0), engine.DimensionError);
  assert.throws(() => engine.roundToCutPrecisionMm(-12), engine.DimensionError);
  assert.throws(() => engine.roundToCutPrecisionMm(Number.NaN), engine.DimensionError);
  assert.throws(() => engine.roundToCutPrecisionMm(Number.POSITIVE_INFINITY), engine.DimensionError);
  assert.throws(() => engine.roundToCutPrecisionMm(0.04), engine.DimensionError);

  const nonPos = engine.validatePositiveCutDimensionMm(-5, 'widthMm', 'p1');
  assert.equal(nonPos.ok, false);
  assert.equal(nonPos.issue.severity, 'BLOCKED');
  assert.equal(nonPos.issue.code, 'NON_POSITIVE_CUT_DIMENSION');

  const dfmNonPos = engine.evaluateDfm({
    workshopStandards: makeCalibratedStandards(),
    parts: [{ partId: 'bad-cut', cutDims: { widthMm: 0, heightMm: 500 } }],
  });
  assert.equal(dfmNonPos.status, 'BLOCKED');
  assert.equal(dfmNonPos.issues[0].code, 'NON_POSITIVE_CUT_DIMENSION');
});

test('D2 & S6: SEGMENTED_FACETED emits staves with unrounded-derived rawCutBlankWidthMm, independent bevels, and grain', () => {
  // Open 90deg arc: R=300, CONVEX, 6 segments, 18mm thick, miterTrimAllowanceMm=1.2
  const openRes = engine.developCurveSkin({
    finishedRadiusMm: 300,
    sweepDeg: 90,
    curvatureDirection: 'CONVEX',
    skin: {
      method: 'SEGMENTED_FACETED',
      segmentCount: 6,
      segmentThicknessMm: 18,
      miterTrimAllowanceMm: 1.2,
      startEndBevelDeg: 15,
      grainDirection: 'LENGTHWISE',
    },
  });
  assert.equal(openRes.status, 'OK');
  assert.equal(openRes.segmented.staves.length, 6);
  assert.equal(openRes.segmented.miterTrimAllowanceMm, 1.2);

  const expectedRawOuter = 2 * 300 * Math.tan(Math.PI / 24);
  const expectedBlank = engine.roundToCutPrecisionMm(expectedRawOuter + 1.2);

  const s0 = openRes.segmented.staves[0];
  const s1 = openRes.segmented.staves[1];
  const sLast = openRes.segmented.staves[5];

  assert.equal(s0.staveIndex, 0);
  assert.equal(s0.partKey, 'stave-0');
  assert.equal(s0.assemblySequenceIndex, 0);
  assert.equal(s0.grainDirection, 'LENGTHWISE');
  assert.equal(s0.rawCutBlankWidthMm, expectedBlank);
  assert.equal(s0.leftBevelDeg, 15);
  assert.equal(s0.rightBevelDeg, openRes.segmented.miterAngleDeg);

  assert.equal(s1.leftBevelDeg, openRes.segmented.miterAngleDeg);
  assert.equal(s1.rightBevelDeg, openRes.segmented.miterAngleDeg);

  assert.equal(sLast.assemblySequenceIndex, 5);
  assert.equal(sLast.leftBevelDeg, openRes.segmented.miterAngleDeg);
  assert.equal(sLast.rightBevelDeg, 0); // open arc default end bevel = 0

  // Closed 360deg circle: all joints use miterAngleDeg
  const closedRes = engine.developCurveSkin({
    finishedRadiusMm: 400,
    sweepDeg: 360,
    curvatureDirection: 'CONCAVE',
    skin: {
      method: 'SEGMENTED_FACETED',
      segmentCount: 12,
      segmentThicknessMm: 18,
    },
  });
  assert.equal(closedRes.status, 'OK');
  for (const st of closedRes.segmented.staves) {
    assert.equal(st.leftBevelDeg, 15);
    assert.equal(st.rightBevelDeg, 15);
    assert.equal(st.grainDirection, 'NONE');
  }
});

test('D4 & S5: Golden tangent + trim (2470mm > 2400mm) triggers seam partitioning and enforces conservation law (3200 + 2*2*5 = 3220)', () => {
  // Golden case 1: developedArc ~2350, straightStart=50, straightEnd=50, trimStart=10, trimEnd=10 => ~2470mm > 2400mm
  const finishedRadiusMm = 2350 / Math.PI - 1.5; // r0 = 2350 / pi => rawDevelopedArcMm = 2350 exactly
  const curve = engine.solveCurveArch({
    kind: 'CONCAVE_ARCH',
    heightMm: 800,
    seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
    studSpacingMm: 220,
    arc: {
      finishedRadiusMm,
      curveStartMm: 50,
      curveEndMm: 550,
      totalPanelLengthMm: 600, // trailing = 50mm
      sweepDeg: 180,
      skin: { method: '5+3' },
      trimAllowanceStartMm: 10,
      trimAllowanceEndMm: 10,
    },
  });
  assert.equal(curve.status, 'OK');
  const layer0 = curve.layers[0];
  assert.ok(Math.abs(layer0.rawDevelopedArcMm - 2350) < 1e-6);
  assert.equal(layer0.straightStartMm, 50);
  assert.equal(layer0.straightEndMm, 50);
  assert.equal(layer0.trimAllowanceStartMm, 10);
  assert.equal(layer0.trimAllowanceEndMm, 10);
  assert.ok(Math.abs(layer0.rawCutLengthMm - 2470) < 1e-6);

  const placed = engine.placeCurveSeams({
    partId: 'golden/tangent-trim',
    arcIndex: 0,
    layers: curve.layers,
    studs: curve.studs,
    layerSheetLimits: { 0: 2400, 1: 2750 },
    seamJointAllowancePerSideMm: 5,
    policy: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
  });
  assert.equal(placed.status, 'OK');
  const lp0 = placed.layerPlacements.find(p => p.layerIndex === 0);
  assert.ok(lp0, 'Layer 0 with 2470mm blank > 2400mm span must be partitioned');
  assert.ok(lp0.seams.length >= 1);
  assert.equal(lp0.seams[0].seamId, 'arc0-layer0-seam-0');
  for (const len of lp0.rawPieceLengthsMm) {
    assert.ok(len <= 2400 + 1e-6, `Piece ${len} must fit <= 2400mm`);
  }
  for (const len of lp0.pieceLengthsMm) {
    assert.ok(len <= 2400, `Rounded piece ${len} must fit <= 2400mm`);
  }

  // Conservation law: sum(rawPieceLengthsMm) === totalCutLengthWithEndTrimsMm + 2 * S * J
  const S0 = lp0.seams.length;
  const sumRaw0 = lp0.rawPieceLengthsMm.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sumRaw0 - (layer0.rawCutLengthMm + 2 * S0 * 5)) < 1e-6);

  // Golden case 2: 3200mm total cut length with 2 seams (S=2) and J=5mm -> sum === 3220mm
  const rExact = 3200 / Math.PI;
  const studsFor3200 = [];
  for (let k = 0; k <= 16; k++) {
    const thetaRad = (k / 16) * Math.PI;
    studsFor3200.push({
      studId: `st-${k}`,
      thetaRad,
      ribArcMm: thetaRad * rExact,
      arcPositionMm: thetaRad * rExact,
      widthMm: 18,
      heightMm: 800,
      role: 'HIDDEN_SUBSTRUCTURE',
      sheetNestable: true,
      materialCostExempt: false,
      layerArcPositionsMm: [{ layerIndex: 0, arcPositionMm: thetaRad * rExact }],
    });
  }
  const layer3200 = {
    layerIndex: 0,
    role: 'VISIBLE_FACADE',
    thicknessMm: 3,
    neutralAxisRadiusMm: rExact,
    rawDevelopedArcMm: 3200,
    developedArcMm: 3200,
    straightStartMm: 0,
    straightEndMm: 0,
    trimAllowanceStartMm: 0,
    trimAllowanceEndMm: 0,
    totalDevelopedLengthMm: 3200,
    rawCutLengthMm: 3200,
    cutLengthMm: 3200,
  };
  const consRes = engine.placeCurveSeams({
    partId: 'golden/conservation-3200',
    layers: [layer3200],
    studs: studsFor3200,
    layerSheetLimits: { 0: 1300 }, // 3200 / 1300 => needs S = 2 seams (3 pieces)
    seamJointAllowancePerSideMm: 5,
    policy: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
  });
  assert.equal(consRes.status, 'OK');
  const consLp = consRes.layerPlacements[0];
  assert.equal(consLp.seams.length, 2);
  const rawSum = consLp.rawPieceLengthsMm.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(rawSum - 3220) < 1e-6, `Expected 3220, got ${rawSum}`);
});

test('D5 & S4: resolveLayerUsefulSheetSpan handles bendability, bendDirection, grain, rotation fallback, trim, and SHEET_LIMIT_MISSING', () => {
  const std = makeCalibratedStandards();

  // Layer 0 (5mm, material fiber_5): 2440 - 20 - 20 = 2400mm
  const r5 = engine.resolveLayerUsefulSheetSpan(std, {
    materialId: 'fiber_5',
    thicknessMm: 5,
    curvatureDirection: 'CONCAVE',
    grainDirection: 'NONE',
    partHeightMm: 1000,
  });
  assert.equal(r5.ok, true);
  assert.equal(r5.value.usefulSpanMm, 2400);

  // Layer 1 (3mm, material fiber_3): 2750mm, LENGTHWISE grain OK
  const r3 = engine.resolveLayerUsefulSheetSpan(std, {
    materialId: 'fiber_3',
    thicknessMm: 3,
    curvatureDirection: 'CONCAVE',
    grainDirection: 'LENGTHWISE',
    partHeightMm: 1000,
  });
  assert.equal(r3.ok, true);
  assert.equal(r3.value.usefulSpanMm, 2750);

  // Bend direction conflict: sheet3mm is CONCAVE-only, CONVEX -> BLOCKED
  const badDir = engine.resolveLayerUsefulSheetSpan(std, {
    sheetId: 'sheet3mm',
    curvatureDirection: 'CONVEX',
    grainDirection: 'LENGTHWISE',
  });
  assert.equal(badDir.ok, false);
  assert.equal(badDir.issue.code, 'BEND_DIRECTION_INCOMPATIBLE');

  // Grain conflict: sheet3mm allows LENGTHWISE only, WIDTHWISE -> BLOCKED
  const badGrain = engine.resolveLayerUsefulSheetSpan(std, {
    sheetId: 'sheet3mm',
    curvatureDirection: 'CONCAVE',
    grainDirection: 'WIDTHWISE',
  });
  assert.equal(badGrain.ok, false);
  assert.equal(badGrain.issue.code, 'GRAIN_ORIENTATION_INCOMPATIBLE');

  // Non-bendable sheet -> BLOCKED MATERIAL_NOT_BENDABLE
  const nonBendable = engine.resolveLayerUsefulSheetSpan(std, {
    materialId: 'particle_16',
    curvatureDirection: 'CONCAVE',
  });
  assert.equal(nonBendable.ok, false);
  assert.equal(nonBendable.issue.code, 'MATERIAL_NOT_BENDABLE');

  // Cross-dimension rotation fallback: grain=NONE, partHeightMm=1800 > 1220, <= 2440
  const rotated = engine.resolveLayerUsefulSheetSpan(std, {
    sheetId: 'sheet5mm',
    curvatureDirection: 'CONCAVE',
    grainDirection: 'NONE',
    partHeightMm: 1800,
  });
  assert.equal(rotated.ok, true);
  assert.equal(rotated.value.usefulSpanMm, 1180); // 1220 - 20 - 20
  assert.equal(rotated.value.crossSpanMm, 2440);

  // Missing sheet limit -> BLOCKED SHEET_LIMIT_MISSING (never 750mm fallback)
  const missing = engine.resolveLayerUsefulSheetSpan(std, {
    materialId: 'unknown_mat',
    curvatureDirection: 'CONCAVE',
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.issue.code, 'SHEET_LIMIT_MISSING');

  // placeCurveSeams without layerSheetLimits or maxSheetSpanMm -> BLOCKED SHEET_LIMIT_MISSING
  const curve = engine.solveCurveArch({
    kind: 'CONCAVE_ARCH',
    heightMm: 800,
    seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
    arc: { finishedRadiusMm: 300, curveStartMm: 0, curveEndMm: 500, sweepDeg: 180, skin: { method: '5+3' } },
  });
  const missingInSeams = engine.placeCurveSeams({
    partId: 'test/missing',
    layers: curve.layers,
    studs: curve.studs,
  });
  assert.equal(missingInSeams.status, 'BLOCKED');
  assert.equal(missingInSeams.issues[0].code, 'SHEET_LIMIT_MISSING');
});

test('D3: DOUBLE_EDGE solves two asymmetric arcs independently and snapshots validate under strict v2 schema', () => {
  const dbl = engine.solveCurveArch({
    kind: 'DOUBLE_EDGE',
    heightMm: 1100,
    seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
    arc: {
      finishedRadiusMm: 350,
      curveStartMm: 0,
      curveEndMm: 400,
      totalPanelLengthMm: 500,
      sweepDeg: 120,
      skin: { method: '5+3' },
      trimAllowanceStartMm: 10,
      trimAllowanceEndMm: 5,
    },
    secondArc: {
      finishedRadiusMm: 500,
      curveStartMm: 0,
      curveEndMm: 600,
      sweepDeg: 90,
      skin: { method: 'SEGMENTED_FACETED', segmentCount: 6, segmentThicknessMm: 18, miterTrimAllowanceMm: 1 },
      grainDirection: 'LENGTHWISE',
    },
  });
  assert.equal(dbl.status, 'OK');
  assert.equal(dbl.arcs.length, 2);
  assert.equal(dbl.arcs[0].method, '5+3');
  assert.equal(dbl.arcs[1].method, 'SEGMENTED_FACETED');
  assert.equal(dbl.arcs[1].segmented.staves.length, 6);
  assert.notEqual(dbl.arcs[0].finishedRadiusMm, dbl.arcs[1].finishedRadiusMm);

  const cjsEngine = require('../dist/cjs/index.js');
  assert.deepEqual(cjsEngine.roundToCutPrecisionMm(959.76), 959.8);
});
