import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as engine from '@warehouse-os/wood-engine';

const require = createRequire(import.meta.url);
const seams = { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' };

test('Golden Benchmark: concave semicircle R=300 5+3 -> rib 308mm, backing 959.76mm, face 947.19mm, delta 12.57mm', () => {
  const res = engine.solveCurveArch({
    kind: 'CONCAVE_ARCH',
    heightMm: 800,
    seams,
    arc: {
      finishedRadiusMm: 300,
      curveStartMm: 0,
      curveEndMm: 500,
      sweepDeg: 180,
      skin: { method: '5+3' },
    },
  });

  assert.equal(res.status, 'OK');
  assert.equal(res.curvatureDirection, 'CONCAVE');
  assert.equal(res.ribRadiusMm, 308);
  assert.equal(res.layers.length, 2);

  const faceLayer = res.layers[0];
  const backingLayer = res.layers[1];
  assert.equal(faceLayer.thicknessMm, 3);
  assert.equal(faceLayer.neutralAxisRadiusMm, 301.5);
  assert.ok(Math.abs(faceLayer.developedArcMm - 947.19) <= 0.02);

  assert.equal(backingLayer.thicknessMm, 5);
  assert.equal(backingLayer.neutralAxisRadiusMm, 305.5);
  assert.ok(Math.abs(backingLayer.developedArcMm - 959.76) <= 0.02);

  const delta = Math.round((backingLayer.developedArcMm - faceLayer.developedArcMm) * 100) / 100;
  assert.ok(Math.abs(delta - 12.57) <= 0.02);

  // Ribs spaced at 400mm over 800mm height -> z = 0, 400, 800
  assert.equal(res.ribs.length, 3);
  assert.deepEqual(res.ribs.map(r => r.zMm), [0, 400, 800]);
  assert.equal(res.ribs[0].outerRadiusMm, 308);
  assert.equal(res.ribs[0].role, 'HIDDEN_SUBSTRUCTURE');
  assert.equal(res.ribs[0].sheetNestable, true);
  assert.equal(res.ribs[0].finish, 'RAW');

  // Vertical slotted studs at 220mm along rib arc (967.61mm) -> 0, 220, 440, 660, 880, 967.61
  assert.equal(res.studs.length, 6);
  assert.equal(res.studs[0].ribArcMm, 0);
  assert.equal(res.studs[1].ribArcMm, 220);
  assert.equal(res.studs[2].ribArcMm, 440);
  assert.equal(res.studs[1].role, 'HIDDEN_SUBSTRUCTURE');
  assert.equal(res.studs[1].sheetNestable, true);
  assert.equal(res.studs[1].layerArcPositionsMm.length, 2);
  // Inner face layer arc at stud 1 must be strictly less than rib arc 220mm
  assert.ok(res.studs[1].layerArcPositionsMm[0].arcPositionMm < 220);
});

test('5+3 adhesive, veneer, trim allowance, and convex directionality + RADIUS_BELOW_SKIN_STACK', () => {
  const convex = engine.developCurveSkin({
    finishedRadiusMm: 200,
    sweepDeg: 90,
    curvatureDirection: 'CONVEX',
    skin: { method: '5+3' },
    adhesiveMm: 0.2,
    veneerMm: 0.6,
    trimAllowanceMm: 5,
    straightTangentMm: 100,
  });
  assert.equal(convex.status, 'OK');
  // r0 = 200 - 0.6 - 1.5 = 197.9; r1 = 200 - 0.6 - 3 - 0.2 - 2.5 = 193.7; rib = 200 - 0.6 - 3 - 0.2 - 5 = 191.2
  assert.equal(convex.layers[0].neutralAxisRadiusMm, 197.9);
  assert.equal(convex.layers[1].neutralAxisRadiusMm, 193.7);
  assert.equal(convex.ribRadiusMm, 191.2);
  assert.equal(
    convex.layers[0].totalDevelopedLengthMm,
    Math.round((convex.layers[0].developedArcMm + 100) * 100) / 100,
  );
  assert.equal(
    convex.layers[0].cutLengthMm,
    Math.round((convex.layers[0].totalDevelopedLengthMm + 10) * 100) / 100,
  );

  const tooTight = engine.developCurveSkin({
    finishedRadiusMm: 7,
    sweepDeg: 180,
    curvatureDirection: 'CONVEX',
    skin: { method: '5+3' },
  });
  assert.equal(tooTight.status, 'BLOCKED');
  assert.equal(tooTight.issues[0].code, 'RADIUS_BELOW_SKIN_STACK');
});

test('3+3+3 develops 3 independent 3mm layers with distinct radii and arc lengths', () => {
  const res = engine.solveCurveArch({
    kind: 'HALF_CYLINDER',
    heightMm: 1000,
    seams,
    arc: {
      finishedRadiusMm: 300,
      curveStartMm: 0,
      curveEndMm: 500,
      sweepDeg: 180,
      skin: { method: '3+3+3' },
    },
  });
  assert.equal(res.status, 'OK');
  assert.equal(res.curvatureDirection, 'CONVEX');
  assert.equal(res.layers.length, 3);
  assert.equal(res.layers[0].neutralAxisRadiusMm, 298.5);
  assert.equal(res.layers[1].neutralAxisRadiusMm, 295.5);
  assert.equal(res.layers[2].neutralAxisRadiusMm, 292.5);
  assert.equal(res.ribRadiusMm, 291);
  assert.ok(res.layers[0].developedArcMm > res.layers[1].developedArcMm);
  assert.ok(res.layers[1].developedArcMm > res.layers[2].developedArcMm);
});

test('Kerf 16+3 computes groove depth, pitch, count, X coords, and rejects KERF_PITCH_TOO_TIGHT', () => {
  const res = engine.solveCurveArch({
    kind: 'QUARTER_CYLINDER',
    heightMm: 1200,
    seams,
    arc: {
      finishedRadiusMm: 250,
      curveStartMm: 0,
      curveEndMm: 400,
      sweepDeg: 90,
      skin: { method: 'Kerf 16+3' },
    },
  });
  assert.equal(res.status, 'OK');
  assert.equal(res.layers.length, 2);
  assert.equal(res.layers[0].thicknessMm, 3);
  assert.equal(res.layers[1].thicknessMm, 16);
  assert.equal(res.kerf.remainingSkinMm, 1.5);
  assert.equal(res.kerf.kerfWidthMm, 3.2);
  assert.equal(res.kerf.grooveDepthMm, 14.5);
  assert.equal(res.kerf.grooveCount, res.kerf.grooveXCoordsMm.length);
  assert.ok(res.kerf.groovePitchMm > res.kerf.kerfWidthMm);
  assert.ok(res.kerf.grooveXCoordsMm[0] > 0);
  assert.ok(res.kerf.grooveXCoordsMm[res.kerf.grooveCount - 1] < res.layers[1].developedArcMm);

  const pitchTooTight = engine.developCurveSkin({
    finishedRadiusMm: 10,
    sweepDeg: 180,
    curvatureDirection: 'CONCAVE',
    skin: { method: 'Kerf 16+3', kerfWidthMm: 3.2, remainingSkinMm: 1.5 },
  });
  assert.equal(pitchTooTight.status, 'BLOCKED');
  assert.equal(pitchTooTight.issues[0].code, 'KERF_PITCH_TOO_TIGHT');
});

test('SEGMENTED_FACETED computes convex & concave stave widths, miter angles, and polygon vertices', () => {
  const convex = engine.developCurveSkin({
    finishedRadiusMm: 300,
    sweepDeg: 90,
    curvatureDirection: 'CONVEX',
    skin: { method: 'SEGMENTED_FACETED', segmentCount: 6, segmentThicknessMm: 18 },
  });
  assert.equal(convex.status, 'OK');
  // deltaTheta = 15 deg, miter = 7.5 deg; outer = 2 * 300 * tan(7.5 deg) = 78.99mm
  assert.equal(convex.segmented.miterAngleDeg, 7.5);
  assert.equal(convex.segmented.vertices.length, 7);
  assert.equal(convex.segmented.outerStaveWidthMm, Math.round(2 * 300 * Math.tan(Math.PI / 24) * 100) / 100);
  assert.equal(convex.segmented.innerStaveWidthMm, Math.round(2 * 282 * Math.tan(Math.PI / 24) * 100) / 100);
  const v0 = convex.segmented.vertices[0];
  const v1 = convex.segmented.vertices[1];
  const chord = Math.hypot(v1.xMm - v0.xMm, v1.yMm - v0.yMm);
  assert.ok(Math.abs(chord - convex.segmented.outerStaveWidthMm) <= 0.02);

  const concave = engine.developCurveSkin({
    finishedRadiusMm: 300,
    sweepDeg: 90,
    curvatureDirection: 'CONCAVE',
    skin: { method: 'SEGMENTED_FACETED', segmentCount: 6, segmentThicknessMm: 18 },
  });
  assert.equal(concave.status, 'OK');
  assert.equal(concave.segmented.innerStaveWidthMm, Math.round(2 * 300 * Math.tan(Math.PI / 24) * 100) / 100);
  assert.equal(concave.segmented.outerStaveWidthMm, Math.round(2 * 318 * Math.tan(Math.PI / 24) * 100) / 100);
});

test('All 6 curve forms, DOUBLE_EDGE mirror/override, and curveStartMm/totalPanelLengthMm tangent legs', () => {
  for (const kind of ['SINGLE_EDGE', 'CONCAVE_ARCH', 'HALF_CYLINDER', 'QUARTER_CYLINDER', 'VERTICAL_ARCH']) {
    const res = engine.solveCurveArch({
      kind,
      heightMm: 900,
      seams,
      arc: {
        finishedRadiusMm: 250,
        curveStartMm: 100,
        curveEndMm: 400,
        totalPanelLengthMm: 600,
        sweepDeg: 90,
        skin: { method: '5+3' },
      },
    });
    assert.equal(res.status, 'OK');
    assert.equal(res.arcs[0].leadingStraightMm, 100);
    assert.equal(res.arcs[0].trailingStraightMm, 200);
    assert.equal(
      res.layers[0].totalDevelopedLengthMm,
      Math.round((res.layers[0].developedArcMm + 300) * 100) / 100,
    );
  }

  const doubleMirrored = engine.solveCurveArch({
    kind: 'DOUBLE_EDGE',
    heightMm: 1000,
    seams,
    arc: {
      finishedRadiusMm: 200,
      curveStartMm: 0,
      curveEndMm: 300,
      sweepDeg: 90,
      skin: { method: '5+3' },
    },
  });
  assert.equal(doubleMirrored.status, 'OK');
  assert.equal(doubleMirrored.arcs.length, 2);
  assert.equal(doubleMirrored.arcs[0].layers[0].developedArcMm, doubleMirrored.arcs[1].layers[0].developedArcMm);
});

test('Material-to-slot coupling and post-approval revalidateSlotCouplings invalidation', () => {
  const verified = engine.computeSlotCoupling({
    jointId: 'slot-1',
    partId: 'order/1/rib-0',
    allocatedMaterialId: 'mdf-18',
    allocatedOffcutId: 'offcut-a',
    thickness: { measurementStatus: 'CALIPER_VERIFIED', nominalThicknessMm: 18, measuredThicknessMm: 17.9 },
  });
  assert.equal(verified.issues.length, 0);
  assert.equal(verified.coupling.computedSlotWidthMm, 18.2);
  assert.equal(verified.coupling.state, 'VALID');

  const unverified = engine.computeSlotCoupling({
    jointId: 'slot-2',
    partId: 'order/1/rib-1',
    allocatedMaterialId: 'mdf-18',
    thickness: { measurementStatus: 'UNVERIFIED', nominalThicknessMm: 18, measuredThicknessMm: null },
  });
  assert.equal(unverified.issues[0].code, 'SLOT_THICKNESS_UNVERIFIED');
  assert.equal(unverified.issues[0].severity, 'BLOCKED');
  assert.equal(unverified.coupling.computedSlotWidthMm, null);

  const nominal = engine.computeSlotCoupling({
    jointId: 'slot-3',
    partId: 'order/1/rib-2',
    allocatedMaterialId: 'mdf-18',
    thickness: { measurementStatus: 'NOMINAL_ONLY', nominalThicknessMm: 18, measuredThicknessMm: null },
  });
  assert.equal(nominal.issues[0].severity, 'WARNING');

  // Revalidate after offcut swap changes measured thickness 17.9 -> 18.3
  const frozenInput = Object.freeze([Object.freeze(verified.coupling)]);
  const reval = engine.revalidateSlotCouplings(frozenInput, [{
    jointId: 'slot-1',
    allocatedMaterialId: 'mdf-18',
    allocatedOffcutId: 'offcut-b',
    thickness: { measurementStatus: 'CALIPER_VERIFIED', nominalThicknessMm: 18, measuredThicknessMm: 18.3 },
  }]);
  assert.deepEqual(reval.invalidatedJointIds, ['slot-1']);
  assert.equal(reval.slotCouplings[0].state, 'REVALIDATION_REQUIRED');
  assert.equal(reval.slotCouplings[0].computedSlotWidthMm, 18.6);
  assert.equal(reval.issues[0].code, 'SLOT_REVALIDATION_REQUIRED');
  assert.equal(reval.issues[0].severity, 'BLOCKED');
});

test('ESM and CJS exports produce identical solveCurveArch output', () => {
  const cjsEngine = require('../dist/cjs/index.js');
  const spec = {
    kind: 'CONCAVE_ARCH',
    heightMm: 800,
    seams,
    arc: {
      finishedRadiusMm: 300,
      curveStartMm: 0,
      curveEndMm: 500,
      sweepDeg: 180,
      skin: { method: '5+3' },
    },
  };
  assert.deepEqual(cjsEngine.solveCurveArch(spec), engine.solveCurveArch(spec));
});
