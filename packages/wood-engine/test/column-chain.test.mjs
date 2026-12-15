import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as engine from '@warehouse-os/wood-engine';

const require = createRequire(import.meta.url);
const cjsEngine = require('../dist/cjs/index.js');

function makeCalibratedStandards() {
  const std = engine.initialWorkshopStandards();
  const verified = {};
  for (const key of engine.CALIBRATION_KEYS) {
    verified[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
      verifiedBy: 'qa-m1',
      verifiedAt: '2026-12-14T12:00:00Z',
    };
  }
  return {
    ...std,
    sheetLimits: {
      sheet_std: {
        widthMm: 2800,
        heightMm: 2070,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['oak_18', 'walnut_16', 'sub_mdf_16'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
    },
    cncBedLimits: {
      cnc_main: {
        widthMm: 3000,
        heightMm: 1500,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
    },
    materialLimits: {
      oak_18: {
        minRadiusMm: 250,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      walnut_16: {
        minRadiusMm: 250,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.1,
        veneerMm: 0.6,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
    },
    calibration: { standards: verified },
  };
}

test('M1: 2-stave L column with 45-deg miter resolves orthogonal 2D/3D chain kinematics', () => {
  const res = engine.solveRedesignedColumn({
    kind: 'STAVE_CHAIN',
    dimensionBasis: 'FINISHED_FACE',
    widthDistribution: 'AUTO_FROM_FORM',
    form: 'L_2',
    heightMm: 2400,
    staves: [
      {
        id: 'L-front',
        quantity: 1,
        widthMm: 450,
        heightMm: 2400,
        thicknessMm: 18,
        role: 'VISIBLE_FACADE',
        miterEdges: {
          left: { kind: 'NONE', angleDeg: 0 },
          right: { kind: 'MITER_45', angleDeg: 45 },
        },
      },
      {
        id: 'L-side',
        quantity: 1,
        widthMm: 300,
        heightMm: 2400,
        thicknessMm: 18,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
        miterEdges: {
          left: { kind: 'MITER_45', angleDeg: 45 },
          right: { kind: 'NONE', angleDeg: 0 },
        },
      },
    ],
  });

  assert.equal(res.status, 'OK');
  assert.equal(res.isClosedLoop, false);
  assert.equal(res.staves.length, 2);
  assert.equal(res.staves[0].finishedWidthMm, 450);
  assert.equal(res.staves[0].rawCutWidthMm, 450);
  assert.equal(res.staves[0].rightBevelDeg, 45);
  assert.equal(res.staves[0].bevelOrientation, 'OUTER');

  assert.equal(res.staves[1].finishedWidthMm, 300);
  assert.equal(res.staves[1].rawCutWidthMm, 300);
  assert.equal(res.staves[1].leftBevelDeg, 45);
  assert.equal(res.staves[1].bevelOrientation, 'OUTER');

  // Orthogonal normals in 2D and 3D (dot product === 0)
  const n0 = res.staves[0].normal3D;
  const n1 = res.staves[1].normal3D;
  assert.ok(Math.abs(n0.x * n1.x + n0.z * n1.z) < 1e-6);
  assert.deepEqual(n0, { x: 0, y: 0, z: 1 });
  assert.deepEqual(n1, { x: 1, y: 0, z: 0 });
  assert.equal(res.boundingDims.widthMm, 450);
  assert.equal(res.boundingDims.depthMm, 300);
  assert.equal(res.unrolledSpanMm, 750);
});

test('M1: U-3 (400+800+400) in ASSEMBLY_OUTER 800x400 with MITER vs BUTT and EQUAL_SPLIT', () => {
  const baseU = {
    kind: 'STAVE_CHAIN',
    dimensionBasis: 'ASSEMBLY_OUTER',
    widthDistribution: 'AUTO_FROM_FORM',
    form: 'U_3',
    outerWidthMm: 800,
    outerDepthMm: 400,
    heightMm: 2400,
    staves: [
      {
        id: 'U-left',
        quantity: 1,
        widthMm: 100,
        heightMm: 2400,
        thicknessMm: 18,
        role: 'VISIBLE_FACADE',
        miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } },
      },
      {
        id: 'U-front',
        quantity: 1,
        widthMm: 100,
        heightMm: 2400,
        thicknessMm: 18,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
        miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
      },
      {
        id: 'U-right',
        quantity: 1,
        widthMm: 100,
        heightMm: 2400,
        thicknessMm: 18,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
        miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } },
      },
    ],
  };

  const miterU = engine.solveRedesignedColumn(baseU);
  assert.equal(miterU.status, 'OK');
  assert.deepEqual(
    miterU.staves.map(s => s.finishedWidthMm),
    [400, 800, 400],
  );
  assert.deepEqual(
    miterU.staves.map(s => s.rawCutWidthMm),
    [400, 800, 400],
  );
  assert.equal(miterU.unrolledSpanMm, 1600);
  // Stave 0 and Stave 2 face opposite directions (dot === -1), Stave 1 orthogonal (dot === 0)
  assert.ok(Math.abs(miterU.staves[0].normal3D.z - 1) < 1e-4);
  assert.ok(Math.abs(miterU.staves[1].normal3D.x - 1) < 1e-4);
  assert.ok(Math.abs(miterU.staves[2].normal3D.z + 1) < 1e-4);

  // BUTT-jointed U_3 deducts mating thickness from front stave so outer box remains exact 800x400
  const buttU = engine.solveRedesignedColumn({
    ...baseU,
    staves: [
      {
        ...baseU.staves[0],
        miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'NONE', angleDeg: 0 } },
      },
      {
        ...baseU.staves[1],
        jointToPrev: { kind: 'BUTT', angleDeg: 90, deductFrom: 'CURR' },
        miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'NONE', angleDeg: 0 } },
      },
      {
        ...baseU.staves[2],
        jointToPrev: { kind: 'BUTT', angleDeg: 90, deductFrom: 'PREV' },
        miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'NONE', angleDeg: 0 } },
      },
    ],
  });
  assert.equal(buttU.status, 'OK');
  assert.deepEqual(buttU.staves.map(s => s.finishedWidthMm), [400, 800, 400]);
  assert.deepEqual(buttU.staves.map(s => s.rawCutWidthMm), [400, 764, 400]);

  // EQUAL_SPLIT divides target total span (400 + 800 + 400 = 1600 -> 533.33mm each)
  const eqU = engine.solveRedesignedColumn({
    ...baseU,
    widthDistribution: 'EQUAL_SPLIT',
  });
  assert.equal(eqU.status, 'OK');
  for (const s of eqU.staves) {
    assert.ok(Math.abs(s.finishedWidthMm - 1600 / 3) < 0.02);
  }
});

test('M1: Closed 4-sided BOX_4 generates bulkheads and exact orthogonal walls', () => {
  const res = engine.solveRedesignedColumn({
    kind: 'STAVE_CHAIN',
    dimensionBasis: 'ASSEMBLY_OUTER',
    widthDistribution: 'AUTO_FROM_FORM',
    form: 'BOX_4',
    outerWidthMm: 500,
    outerDepthMm: 400,
    heightMm: 2000,
    closedLoop: true,
    generateBulkheads: true,
    staves: [
      {
        id: 'front',
        quantity: 1,
        widthMm: 500,
        heightMm: 2000,
        thicknessMm: 18,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
        miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
      },
      {
        id: 'right',
        quantity: 1,
        widthMm: 400,
        heightMm: 2000,
        thicknessMm: 18,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
        miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
      },
      {
        id: 'back',
        quantity: 1,
        widthMm: 500,
        heightMm: 2000,
        thicknessMm: 18,
        role: 'HIDDEN_WALL',
        jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
        miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
      },
      {
        id: 'left',
        quantity: 1,
        widthMm: 400,
        heightMm: 2000,
        thicknessMm: 18,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
        miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
      },
    ],
  });

  assert.equal(res.status, 'OK');
  assert.equal(res.isClosedLoop, true);
  assert.equal(res.closureGapMm, 0);
  assert.equal(res.boundingDims.widthMm, 500);
  assert.equal(res.boundingDims.depthMm, 400);
  assert.equal(res.bulkheads.length, 5); // 2000/500 = 4 intervals -> 5 bulkheads
  assert.equal(res.bulkheads[0].widthMm, 463); // 500 - 36 - 1
  assert.equal(res.bulkheads[0].depthMm, 363); // 400 - 36 - 1
});

test('M1: 6-stave customer sample (100,150,200,200,150,100) exact convex vs re-entrant miters, 2D plan, and 3D transforms', () => {
  const sample6Spec = {
    kind: 'STAVE_CHAIN',
    dimensionBasis: 'FINISHED_FACE',
    widthDistribution: 'AUTO_FROM_FORM',
    form: 'STEPPED_N',
    heightMm: 2400,
    finish: 'VENEER',
    staves: [
      {
        id: 'stave-1',
        label: 'لت ۱',
        quantity: 1,
        widthMm: 100,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE',
        miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } },
        assemblyGroupId: 'group-A',
        integrityMode: 'CONNECTED_TO_END',
        miterTiming: 'AFTER_COATING',
      },
      {
        id: 'stave-2',
        label: 'لت ۲',
        quantity: 1,
        widthMm: 150,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: -90, deductFrom: 'NEITHER' },
        miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
        assemblyGroupId: 'group-A',
        integrityMode: 'CONNECTED_TO_END',
        miterTiming: 'AFTER_COATING',
      },
      {
        id: 'stave-3',
        label: 'لت ۳',
        quantity: 1,
        widthMm: 200,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
        miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
        assemblyGroupId: 'group-A',
        integrityMode: 'CONNECTED_TO_END',
        miterTiming: 'AFTER_COATING',
      },
      {
        id: 'stave-4',
        label: 'لت ۴',
        quantity: 1,
        widthMm: 200,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: 0, deductFrom: 'NEITHER' },
        miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
        assemblyGroupId: 'group-A',
        integrityMode: 'CONNECTED_TO_END',
        miterTiming: 'AFTER_COATING',
      },
      {
        id: 'stave-5',
        label: 'لت ۵',
        quantity: 1,
        widthMm: 150,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
        miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
        assemblyGroupId: 'group-A',
        integrityMode: 'CONNECTED_TO_END',
        miterTiming: 'AFTER_COATING',
      },
      {
        id: 'stave-6',
        label: 'لت ۶',
        quantity: 1,
        widthMm: 100,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: -90, deductFrom: 'NEITHER' },
        miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } },
        assemblyGroupId: 'group-A',
        integrityMode: 'CONNECTED_TO_END',
        miterTiming: 'AFTER_COATING',
      },
    ],
  };

  const res = engine.solveRedesignedColumn(sample6Spec);
  assert.equal(res.status, 'OK');
  assert.equal(res.staves.length, 6);

  // Visible finished widths: 100, 150, 200, 200, 150, 100 -> 900mm unrolled
  assert.deepEqual(res.staves.map(s => s.finishedWidthMm), [100, 150, 200, 200, 150, 100]);
  assert.equal(res.unrolledSpanMm, 900);

  // Re-entrant corners add +16mm per inside mitered edge; convex corners add 0
  assert.deepEqual(res.staves.map(s => s.rawCutWidthMm), [116, 166, 200, 200, 166, 116]);
  assert.equal(res.staves[0].rightBevelOrientation, 'RE_ENTRANT');
  assert.equal(res.staves[1].leftBevelOrientation, 'RE_ENTRANT');
  assert.equal(res.staves[1].rightBevelOrientation, 'OUTER');
  assert.equal(res.staves[2].bevelOrientation, 'OUTER');
  assert.equal(res.staves[4].rightBevelOrientation, 'RE_ENTRANT');
  assert.equal(res.staves[5].leftBevelOrientation, 'RE_ENTRANT');

  // Exact plan envelope & vertices
  assert.equal(res.boundingDims.widthMm, 600);
  assert.equal(res.boundingDims.depthMm, 150);
  assert.equal(res.fullBoundingDims.widthMm, 600);
  assert.equal(res.fullBoundingDims.depthMm, 166);
  assert.deepEqual(res.outerVertices, [
    { xMm: 0, yMm: 0 },
    { xMm: 100, yMm: 0 },
    { xMm: 100, yMm: -150 },
    { xMm: 300, yMm: -150 },
    { xMm: 500, yMm: -150 },
    { xMm: 500, yMm: 0 },
    { xMm: 600, yMm: 0 },
  ]);

  // 3D normals match stepped U-wrap (front, -X cheek, front, front, +X cheek, front)
  assert.deepEqual(res.staves[0].normal3D, { x: 0, y: 0, z: 1 });
  assert.deepEqual(res.staves[1].normal3D, { x: -1, y: 0, z: 0 });
  assert.deepEqual(res.staves[2].normal3D, { x: 0, y: 0, z: 1 });
  assert.deepEqual(res.staves[3].normal3D, { x: 0, y: 0, z: 1 });
  assert.deepEqual(res.staves[4].normal3D, { x: 1, y: 0, z: 0 });
  assert.deepEqual(res.staves[5].normal3D, { x: 0, y: 0, z: 1 });

  // Symmetrical left/right wings and cheeks in 3D X
  assert.equal(res.staves[0].position3D.x, -res.staves[5].position3D.x);
  assert.equal(res.staves[1].position3D.x, -res.staves[4].position3D.x);
  assert.equal(res.staves[2].position3D.x, -res.staves[3].position3D.x);
  // Protruding front (stave 3/4) sits closer to viewer (+Z) than wings (stave 1/6)
  assert.ok(res.staves[2].position3D.z > res.staves[0].position3D.z);

  // offsetZMm perpendicular step translation works deterministically
  const steppedOffset = engine.solveRedesignedColumn({
    kind: 'STAVE_CHAIN',
    dimensionBasis: 'FINISHED_FACE',
    widthDistribution: 'AUTO_FROM_FORM',
    heightMm: 2400,
    staves: [
      {
        id: 's1',
        quantity: 1,
        widthMm: 200,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE',
        miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'NONE', angleDeg: 0 } },
      },
      {
        id: 's2',
        quantity: 1,
        widthMm: 200,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'NONE', angleDeg: 0, deductFrom: 'NEITHER', offsetZMm: 50 },
        miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'NONE', angleDeg: 0 } },
      },
    ],
  });
  assert.equal(steppedOffset.status, 'OK');
  assert.equal(steppedOffset.boundingDims.widthMm, 400);
  assert.equal(steppedOffset.boundingDims.depthMm, 50);
  assert.ok(steppedOffset.staves[1].position3D.z > steppedOffset.staves[0].position3D.z);
});

test('M1: RAW_CUT back-computation, MANUAL_WITH_LOCKS delta distribution, and zero silent clamping BLOCKED cases', () => {
  // RAW_CUT inverse of the 6-stave re-entrant cut widths recovers [100, 150, 200, 200, 150, 100]
  const rawCutRes = engine.solveRedesignedColumn({
    kind: 'STAVE_CHAIN',
    dimensionBasis: 'RAW_CUT',
    widthDistribution: 'AUTO_FROM_FORM',
    heightMm: 2400,
    staves: [
      { id: 'r1', quantity: 1, widthMm: 116, heightMm: 2400, thicknessMm: 16, role: 'VISIBLE_FACADE' },
      {
        id: 'r2',
        quantity: 1,
        widthMm: 166,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: -90, deductFrom: 'NEITHER' },
      },
      {
        id: 'r3',
        quantity: 1,
        widthMm: 200,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
      },
      {
        id: 'r4',
        quantity: 1,
        widthMm: 200,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: 0, deductFrom: 'NEITHER' },
      },
      {
        id: 'r5',
        quantity: 1,
        widthMm: 166,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
      },
      {
        id: 'r6',
        quantity: 1,
        widthMm: 116,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: -90, deductFrom: 'NEITHER' },
      },
    ],
  });
  assert.equal(rawCutRes.status, 'OK');
  assert.deepEqual(rawCutRes.staves.map(s => s.finishedWidthMm), [100, 150, 200, 200, 150, 100]);

  // RAW_CUT too small to accommodate re-entrant bevel allowance -> BLOCKED
  const rawBlocked = engine.solveRedesignedColumn({
    kind: 'STAVE_CHAIN',
    dimensionBasis: 'RAW_CUT',
    widthDistribution: 'AUTO_FROM_FORM',
    heightMm: 2400,
    staves: [
      { id: 'a', quantity: 1, widthMm: 15, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE' },
      {
        id: 'b',
        quantity: 1,
        widthMm: 100,
        heightMm: 2400,
        thicknessMm: 18,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'MITER', angleDeg: -90, deductFrom: 'NEITHER' },
      },
    ],
  });
  assert.equal(rawBlocked.status, 'BLOCKED');
  assert.equal(rawBlocked.issues[0].code, 'JOINT_DEDUCTION_NON_POSITIVE');

  // MANUAL_WITH_LOCKS preserves locked stave and distributes delta across unlocked staves
  const lockedOk = engine.solveRedesignedColumn({
    kind: 'STAVE_CHAIN',
    dimensionBasis: 'FINISHED_FACE',
    widthDistribution: 'MANUAL_WITH_LOCKS',
    outerWidthMm: 700,
    heightMm: 2400,
    staves: [
      { id: 'm1', quantity: 1, widthMm: 200, lockedWidth: true, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE' },
      { id: 'm2', quantity: 1, widthMm: 150, lockedWidth: false, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 0, deductFrom: 'NEITHER' } },
      { id: 'm3', quantity: 1, widthMm: 250, lockedWidth: false, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 0, deductFrom: 'NEITHER' } },
    ],
  });
  assert.equal(lockedOk.status, 'OK');
  assert.deepEqual(lockedOk.staves.map(s => s.finishedWidthMm), [200, 200, 300]);

  // MANUAL_WITH_LOCKS zero silent clamping when unlocked stave hits <= 0
  const lockedBlocked = engine.solveRedesignedColumn({
    kind: 'STAVE_CHAIN',
    dimensionBasis: 'FINISHED_FACE',
    widthDistribution: 'MANUAL_WITH_LOCKS',
    outerWidthMm: 280,
    heightMm: 2400,
    staves: [
      { id: 'm1', quantity: 1, widthMm: 100, lockedWidth: true, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE' },
      { id: 'm2', quantity: 1, widthMm: 50, lockedWidth: false, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE' },
      { id: 'm3', quantity: 1, widthMm: 250, lockedWidth: false, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE' },
    ],
  });
  assert.equal(lockedBlocked.status, 'BLOCKED');
  assert.equal(lockedBlocked.issues[0].code, 'MANUAL_LOCK_WIDTH_EXHAUSTED');
});

test('M1: BLOCKED validation for closure error, self-intersection, bevel feasibility, bulkhead collapse, and duplicate counts', () => {
  // 1. Closure error
  const badClosure = engine.solveRedesignedColumn({
    kind: 'STAVE_CHAIN',
    dimensionBasis: 'FINISHED_FACE',
    widthDistribution: 'AUTO_FROM_FORM',
    closedLoop: true,
    heightMm: 2000,
    staves: [
      { id: 'c1', quantity: 1, widthMm: 400, heightMm: 2000, thicknessMm: 18, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' } },
      { id: 'c2', quantity: 1, widthMm: 400, heightMm: 2000, thicknessMm: 18, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' } },
      { id: 'c3', quantity: 1, widthMm: 390, heightMm: 2000, thicknessMm: 18, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' } },
      { id: 'c4', quantity: 1, widthMm: 400, heightMm: 2000, thicknessMm: 18, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' } },
    ],
  });
  assert.equal(badClosure.status, 'BLOCKED');
  assert.equal(badClosure.issues[0].code, 'POLYGON_CLOSURE_ERROR');

  // 2. Self-intersecting crossing chain
  const selfInt = engine.solveRedesignedColumn({
    kind: 'STAVE_CHAIN',
    dimensionBasis: 'FINISHED_FACE',
    widthDistribution: 'AUTO_FROM_FORM',
    heightMm: 2000,
    staves: [
      { id: 'x1', quantity: 1, widthMm: 300, heightMm: 2000, thicknessMm: 18, role: 'VISIBLE_FACADE' },
      { id: 'x2', quantity: 1, widthMm: 300, heightMm: 2000, thicknessMm: 18, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 135, deductFrom: 'NEITHER' } },
      { id: 'x3', quantity: 1, widthMm: 300, heightMm: 2000, thicknessMm: 18, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 135, deductFrom: 'NEITHER' } },
    ],
  });
  assert.equal(selfInt.status, 'BLOCKED');
  assert.equal(selfInt.issues[0].code, 'POLYGON_SELF_INTERSECTING');

  // 3. Infeasible miter angle (< 15 deg or > 345 deg interior)
  const badBevel = engine.solveRedesignedColumn({
    kind: 'STAVE_CHAIN',
    dimensionBasis: 'FINISHED_FACE',
    widthDistribution: 'AUTO_FROM_FORM',
    heightMm: 2000,
    staves: [
      { id: 'b1', quantity: 1, widthMm: 300, heightMm: 2000, thicknessMm: 18, role: 'VISIBLE_FACADE' },
      { id: 'b2', quantity: 1, widthMm: 300, heightMm: 2000, thicknessMm: 18, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 170, deductFrom: 'NEITHER' } },
    ],
  });
  assert.equal(badBevel.status, 'BLOCKED');
  assert.equal(badBevel.issues[0].code, 'MITER_ANGLE_INFEASIBLE');

  // 4. Bulkhead collapse
  const collapsedBh = engine.solveRedesignedColumn({
    kind: 'STAVE_CHAIN',
    dimensionBasis: 'FINISHED_FACE',
    widthDistribution: 'AUTO_FROM_FORM',
    closedLoop: true,
    generateBulkheads: true,
    bulkheadClearanceMm: 2,
    heightMm: 2000,
    staves: [
      { id: 'k1', quantity: 1, widthMm: 40, heightMm: 2000, thicknessMm: 20, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' } },
      { id: 'k2', quantity: 1, widthMm: 40, heightMm: 2000, thicknessMm: 20, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' } },
      { id: 'k3', quantity: 1, widthMm: 40, heightMm: 2000, thicknessMm: 20, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' } },
      { id: 'k4', quantity: 1, widthMm: 40, heightMm: 2000, thicknessMm: 20, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' } },
    ],
  });
  assert.equal(collapsedBh.status, 'BLOCKED');
  assert.equal(collapsedBh.issues[0].code, 'BULKHEAD_COLLAPSE');

  // 5. Rejects duplicate columnCount or staveCount fields
  const withStaveCount = engine.columnChainSpecSchema.safeParse({
    kind: 'STAVE_CHAIN',
    staveCount: 1,
    staves: [{ id: 's1', quantity: 1, widthMm: 100, heightMm: 2000, thicknessMm: 16 }],
  });
  assert.equal(withStaveCount.success, false);
});

test('M1 E2E: studio-draft compile -> Snapshot v3 round-trip -> BOM/cutlist -> Nesting -> 3D placements & ESM/CJS parity', () => {
  const std = makeCalibratedStandards();
  const mkFace = (faceId, profile, depthMm = 4) => ({
    faceId,
    margins: { top: 20, bottom: 20, left: 20, right: 20 },
    offsetX: 0,
    offsetY: 0,
    mirror: 'NONE',
    symmetric: true,
    split: 'VERTICAL',
    dividerMm: 0,
    zones: [{ id: `${faceId}-z1`, size: { unit: 'FLEX', weight: 1 }, profile, depthMm }],
  });

  const draft = {
    draftVersion: 2,
    draftId: 'draft-m1-chain-e2e',
    workshopStandards: std,
    projectDefaults: {
      materialId: 'oak_18',
      materialType: 'ام‌دی‌اف بلوط ۱۸',
      substructureMaterialId: 'sub_mdf_16',
      substructureMaterialType: 'زیرساخت ۱۶',
      thicknessMm: 18,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
    },
    rows: [
      {
        studioRowId: 'Row-L-2',
        rowOrder: 0,
        label: 'ستون L دو لته',
        quantity: 2,
        kind: 'COLUMN',
        spec: {
          finish: 'POLYURETHANE',
          columnSpec: {
            kind: 'STAVE_CHAIN',
            dimensionBasis: 'FINISHED_FACE',
            widthDistribution: 'AUTO_FROM_FORM',
            form: 'L_2',
            heightMm: 2200,
            staves: [
              {
                id: 'l-1',
                quantity: 1,
                widthMm: 400,
                heightMm: 2200,
                thicknessMm: 18,
                role: 'VISIBLE_FACADE',
                miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } },
              },
              {
                id: 'l-2',
                quantity: 1,
                widthMm: 300,
                heightMm: 2200,
                thicknessMm: 18,
                role: 'VISIBLE_FACADE',
                jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
                miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } },
              },
            ],
          },
        },
      },
      {
        studioRowId: 'Row-U-3',
        rowOrder: 1,
        label: 'ستون U سه‌لته ۴۰+۸۰+۴۰',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'COMPOSITE_STRIPS',
            dimensionBasis: 'ASSEMBLY_OUTER',
            widthDistribution: 'AUTO_FROM_FORM',
            form: 'U_3',
            outerWidthMm: 800,
            outerDepthMm: 400,
            heightMm: 2400,
            staves: [
              { id: 'u-1', quantity: 1, widthMm: 100, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE' },
              {
                id: 'u-2',
                quantity: 1,
                widthMm: 100,
                heightMm: 2400,
                thicknessMm: 18,
                role: 'VISIBLE_FACADE',
                jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
              },
              {
                id: 'u-3',
                quantity: 1,
                widthMm: 100,
                heightMm: 2400,
                thicknessMm: 18,
                role: 'VISIBLE_FACADE',
                jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
              },
            ],
          },
        },
      },
      {
        studioRowId: 'Row-Sample-6',
        rowOrder: 2,
        label: 'ستون ۶ لته سفارشی کارفرما',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          finish: 'VENEER',
          miterTiming: 'AFTER_COATING',
          columnSpec: {
            kind: 'STAVE_CHAIN',
            dimensionBasis: 'FINISHED_FACE',
            widthDistribution: 'AUTO_FROM_FORM',
            form: 'STEPPED_N',
            heightMm: 2400,
            staves: [
              {
                id: 's6-1',
                quantity: 1,
                widthMm: 100,
                heightMm: 2400,
                thicknessMm: 16,
                role: 'VISIBLE_FACADE',
                materialId: 'walnut_16',
                finish: 'VENEER',
                canvas: mkFace('s6-1', 'FLAT', 0),
                miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } },
              },
              {
                id: 's6-2',
                quantity: 1,
                widthMm: 150,
                heightMm: 2400,
                thicknessMm: 16,
                role: 'VISIBLE_FACADE',
                materialId: 'walnut_16',
                finish: 'VENEER',
                jointToPrev: { kind: 'MITER', angleDeg: -90, deductFrom: 'NEITHER' },
                canvas: mkFace('s6-2', 'FLUTED', 4),
                miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
              },
              {
                id: 's6-3',
                quantity: 1,
                widthMm: 200,
                heightMm: 2400,
                thicknessMm: 16,
                role: 'VISIBLE_FACADE',
                materialId: 'walnut_16',
                finish: 'VENEER',
                jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
                canvas: mkFace('s6-3', 'SHAKER', 4),
                miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
              },
              {
                id: 's6-4',
                quantity: 1,
                widthMm: 200,
                heightMm: 2400,
                thicknessMm: 16,
                role: 'VISIBLE_FACADE',
                materialId: 'walnut_16',
                finish: 'VENEER',
                jointToPrev: { kind: 'MITER', angleDeg: 0, deductFrom: 'NEITHER' },
                canvas: mkFace('s6-4', 'SHAKER', 4),
                miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
              },
              {
                id: 's6-5',
                quantity: 1,
                widthMm: 150,
                heightMm: 2400,
                thicknessMm: 16,
                role: 'VISIBLE_FACADE',
                materialId: 'walnut_16',
                finish: 'VENEER',
                jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
                canvas: mkFace('s6-5', 'FLUTED', 4),
                miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
              },
              {
                id: 's6-6',
                quantity: 1,
                widthMm: 100,
                heightMm: 2400,
                thicknessMm: 16,
                role: 'VISIBLE_FACADE',
                materialId: 'walnut_16',
                finish: 'VENEER',
                jointToPrev: { kind: 'MITER', angleDeg: -90, deductFrom: 'NEITHER' },
                canvas: mkFace('s6-6', 'FLAT', 0),
                miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } },
              },
            ],
          },
        },
      },
    ],
  };

  const plan = engine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-M1-CHAIN' });
  assert.equal(plan.dfm.status, 'OK', `Unexpected DFM issues: ${JSON.stringify(plan.dfm.issues)}`);
  assert.equal(plan.schemaVersion, 3);
  assert.equal(plan.rows.length, 3);

  // Row 0 (L-2 qty 2)
  const lRow = plan.rows[0];
  const lStaves = lRow.bomItems.filter(b => b.partKind === 'COMPONENT');
  assert.equal(lStaves.length, 2);
  assert.equal(lStaves[0].quantity, 2);
  assert.equal(lStaves[0].cutDims.widthMm, 400);
  assert.equal(lStaves[1].cutDims.widthMm, 300);
  assert.equal(lRow.placements3D.filter(p => p.partKind === 'SUB_ASSEMBLY').length, 2);
  assert.equal(lRow.placements3D.filter(p => p.partKind === 'COMPONENT').length, 4);

  // Row 1 (U-3 400+800+400)
  const uRow = plan.rows[1];
  const uStaves = uRow.bomItems.filter(b => b.partKind === 'COMPONENT');
  assert.deepEqual(uStaves.map(s => s.cutDims.widthMm), [400, 800, 400]);

  // Row 2 (6-stave customer sample)
  const s6Row = plan.rows[2];
  const s6Staves = s6Row.bomItems.filter(b => b.partKind === 'COMPONENT');
  assert.equal(s6Staves.length, 6);
  assert.deepEqual(s6Staves.map(s => s.finishedDims.widthMm), [100, 150, 200, 200, 150, 100]);
  assert.deepEqual(s6Staves.map(s => s.cutDims.widthMm), [116, 166, 200, 200, 166, 116]);

  // VENEER + AFTER_COATING puts VENEER_PRESS -> ... -> MITER -> ASSM
  const s6Route = s6Staves[1].route.stations;
  assert.ok(s6Route.includes('VENEER_PRESS'));
  assert.ok(s6Route.includes('MITER'));
  assert.ok(s6Route.includes('ASSM'));
  assert.ok(s6Route.indexOf('VENEER_PRESS') < s6Route.indexOf('MITER'));
  assert.ok(s6Route.indexOf('MITER') < s6Route.indexOf('ASSM'));

  // 3D placements for 6-stave follow true chain (not 2*PI/n)
  const s6Comps = s6Row.placements3D.filter(p => p.partKind === 'COMPONENT');
  assert.equal(s6Comps.length, 6);
  assert.deepEqual(s6Comps[1].frontFaceNormal, { x: -1, y: 0, z: 0 });
  assert.deepEqual(s6Comps[4].frontFaceNormal, { x: 1, y: 0, z: 0 });

  // Nesting excludes SUB_ASSEMBLY and includes all 11 component stave entries (2 + 3 + 6)
  const nestingParts = engine.canonicalizeOrderPlanForNesting(plan);
  assert.equal(nestingParts.length, 11);

  // Snapshot v3 round-trip
  const snap = engine.createOrderSnapshot(plan.orderId, {
    workshopStandardsSnapshot: plan.workshopStandards,
    approvedPartsSnapshot: plan.approvedPartsSnapshot,
    manufacturingSnapshot: plan.manufacturingSnapshot,
  });
  const readBack = engine.readOrderSnapshot(JSON.stringify(snap));
  assert.equal(readBack.kind, 'APPROVED');
  assert.equal(readBack.schemaVersion, 3);
  assert.equal(readBack.snapshot.manufacturingSnapshot.columnGeometries.length, 3);
  assert.equal(readBack.snapshot.manufacturingSnapshot.placements3D.length, plan.placements3D.length);

  // ESM / CJS parity
  const cjsPlan = cjsEngine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-M1-CHAIN' });
  assert.deepEqual(cjsPlan, plan);
  assert.equal(cjsEngine.canonicalPayloadHash(cjsPlan), engine.canonicalPayloadHash(plan));
});
