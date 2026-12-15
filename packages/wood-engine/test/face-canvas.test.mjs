import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as engine from '@warehouse-os/wood-engine';

const require = createRequire(import.meta.url);

function baseCanvas(overrides = {}) {
  return {
    faceId: 'front-face',
    margins: { top: 200, bottom: 50, left: 60, right: 60 },
    offsetX: 0,
    offsetY: 0,
    mirror: 'NONE',
    symmetric: false,
    split: 'VERTICAL',
    dividerMm: 60,
    zones: [],
    ...overrides,
  };
}

test('Golden Benchmark: 900x750 vertical split FLEX -> 780x220, and FIXED_MM lock on resize 750->850 -> 220 & 320', () => {
  const canvas = baseCanvas({
    zones: [
      { id: 'z1', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER' },
      { id: 'z2', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER' },
    ],
  });

  const initial = engine.solveFaceCanvas(canvas, { widthMm: 900, heightMm: 750 });
  assert.equal(initial.status, 'OK');
  assert.deepEqual(initial.issues, []);
  assert.deepEqual(initial.innerFrame, { xMm: 60, yMm: 200, widthMm: 780, heightMm: 500 });
  assert.deepEqual(initial.dividers, [
    { axis: 'HORIZONTAL', xMm: 60, yMm: 420, widthMm: 780, heightMm: 60 },
  ]);
  assert.deepEqual(initial.zones, [
    { id: 'z1', profile: 'SHAKER', xMm: 60, yMm: 200, widthMm: 780, heightMm: 220, lockMode: 'UNLOCKED' },
    { id: 'z2', profile: 'SHAKER', xMm: 60, yMm: 480, widthMm: 780, heightMm: 220, lockMode: 'UNLOCKED' },
  ]);

  const lockedCanvas = baseCanvas({
    zones: [
      {
        id: 'z1',
        size: { unit: 'FLEX', weight: 1, lockMode: 'FIXED_MM', lockedSizeMm: 220 },
        profile: 'SHAKER',
      },
      { id: 'z2', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER' },
    ],
  });

  const resized = engine.solveFaceCanvas(lockedCanvas, { widthMm: 900, heightMm: 850 });
  assert.equal(resized.status, 'OK');
  assert.deepEqual(resized.innerFrame, { xMm: 60, yMm: 200, widthMm: 780, heightMm: 600 });
  assert.equal(resized.zones[0].heightMm, 220);
  assert.equal(resized.zones[0].lockMode, 'FIXED_MM');
  assert.equal(resized.zones[1].heightMm, 320);
  assert.equal(resized.zones[1].yMm, 480);
  assert.deepEqual(resized.dividers, [
    { axis: 'HORIZONTAL', xMm: 60, yMm: 420, widthMm: 780, heightMm: 60 },
  ]);

  // Verify solved result satisfies Snapshot v2 resolvedFaceCanvasSchema
  engine.resolvedFaceCanvasSchema.parse({
    faceId: resized.faceId,
    faceWidthMm: resized.faceWidthMm,
    faceHeightMm: resized.faceHeightMm,
    innerFrame: resized.innerFrame,
    dividers: resized.dividers,
    zones: resized.zones,
  });
});

test('FIXED_PERCENT vs FIXED_MM on PERCENT zones during height resize', () => {
  const fixedPercentCanvas = baseCanvas({
    zones: [
      { id: 'top', size: { unit: 'PERCENT', value: 50, lockMode: 'FIXED_PERCENT' }, profile: 'FLAT' },
      { id: 'bottom', size: { unit: 'FLEX', weight: 1 }, profile: 'GLASS' },
    ],
  });

  const at750 = engine.solveFaceCanvas(fixedPercentCanvas, { widthMm: 900, heightMm: 750 });
  assert.equal(at750.status, 'OK');
  assert.equal(at750.zones[0].heightMm, 220);
  assert.equal(at750.zones[0].lockMode, 'FIXED_PERCENT');
  assert.equal(at750.zones[1].heightMm, 220);

  const at850 = engine.solveFaceCanvas(fixedPercentCanvas, { widthMm: 900, heightMm: 850 });
  assert.equal(at850.status, 'OK');
  assert.equal(at850.zones[0].heightMm, 270);
  assert.equal(at850.zones[1].heightMm, 270);

  const percentFixedMmCanvas = baseCanvas({
    zones: [
      {
        id: 'top',
        size: { unit: 'PERCENT', value: 50, lockMode: 'FIXED_MM', lockedSizeMm: 220 },
        profile: 'FLAT',
      },
      { id: 'bottom', size: { unit: 'FLEX', weight: 1 }, profile: 'GLASS' },
    ],
  });
  const at850FixedMm = engine.solveFaceCanvas(percentFixedMmCanvas, { widthMm: 900, heightMm: 850 });
  assert.equal(at850FixedMm.status, 'OK');
  assert.equal(at850FixedMm.zones[0].heightMm, 220);
  assert.equal(at850FixedMm.zones[0].lockMode, 'FIXED_MM');
  assert.equal(at850FixedMm.zones[1].heightMm, 320);
});

test('HORIZONTAL split, weighted FLEX, legacy MM/PERCENT locked, and deterministic micrometer distribution', () => {
  const canvas = baseCanvas({
    margins: { top: 50, bottom: 50, left: 40, right: 40 },
    split: 'HORIZONTAL',
    dividerMm: 20,
    zones: [
      { id: 'z1', size: { unit: 'MM', value: 100, locked: true }, profile: 'FLAT' },
      { id: 'z2', size: { unit: 'FLEX', weight: 1 }, profile: 'FLUTED' },
      { id: 'z3', size: { unit: 'FLEX', weight: 2 }, profile: 'SHAKER' },
    ],
  });

  // innerWidth = 600 - 80 = 520; dividers = 2 * 20 = 40; usable = 480; remaining = 380 -> 126.667 + 253.333 = 380
  const res = engine.solveFaceCanvas(canvas, { widthMm: 600, heightMm: 800 });
  assert.equal(res.status, 'OK');
  assert.equal(res.innerFrame.widthMm, 520);
  assert.equal(res.zones[0].widthMm, 100);
  assert.equal(res.zones[0].lockMode, 'FIXED_MM');
  assert.equal(res.zones[1].widthMm + res.zones[2].widthMm, 380);
  assert.equal(res.zones[1].widthMm, 126.667);
  assert.equal(res.zones[2].widthMm, 253.333);
  assert.equal(res.dividers.length, 2);
  assert.deepEqual(res.dividers[0], { axis: 'VERTICAL', xMm: 140, yMm: 50, widthMm: 20, heightMm: 700 });
  assert.deepEqual(res.dividers[1], { axis: 'VERTICAL', xMm: 286.667, yMm: 50, widthMm: 20, heightMm: 700 });
});

test('Recursive nested zones resolve exact coordinates and dividers across depths', () => {
  const canvas = baseCanvas({
    margins: { top: 50, bottom: 50, left: 50, right: 50 },
    split: 'VERTICAL',
    dividerMm: 40,
    zones: [
      {
        id: 'upper',
        size: { unit: 'MM', value: 300, locked: true },
        profile: 'DOUBLE_FRAME',
        depthMm: 6,
        split: 'HORIZONTAL',
        dividerMm: 20,
        zones: [
          { id: 'upper-left', size: { unit: 'FLEX', weight: 1 }, profile: 'GLASS' },
          {
            id: 'upper-right',
            size: { unit: 'FLEX', weight: 1 },
            profile: 'ARCH',
            split: 'VERTICAL',
            dividerMm: 10,
            zones: [
              { id: 'ur-1', size: { unit: 'MM', value: 90, locked: false }, profile: 'FLAT' },
              { id: 'ur-2', size: { unit: 'FLEX', weight: 1 }, profile: 'LIGHT_LINER' },
            ],
          },
        ],
      },
      { id: 'lower', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' },
    ],
  });

  // face 700x900 -> inner (50, 50, 600, 800). usable Y = 760 -> upper h=300 (y=50..350), div (350..390), lower h=460 (y=390..850)
  // upper split H div=20 -> usable X = 580 -> upper-left (50, 50, 290, 300), upper-right (360, 50, 290, 300)
  // upper-right split V div=10 -> usable Y = 290 -> ur-1 (360, 50, 290, 90), ur-2 (360, 150, 290, 200)
  const res = engine.solveFaceCanvas(canvas, { widthMm: 700, heightMm: 900 });
  assert.equal(res.status, 'OK');
  const upper = res.zones[0];
  assert.equal(upper.heightMm, 300);
  assert.equal(upper.depthMm, 6);
  assert.equal(upper.zones.length, 2);
  assert.deepEqual(upper.zones[0], {
    id: 'upper-left',
    profile: 'GLASS',
    xMm: 50,
    yMm: 50,
    widthMm: 290,
    heightMm: 300,
    lockMode: 'UNLOCKED',
  });
  const ur = upper.zones[1];
  assert.equal(ur.xMm, 360);
  assert.equal(ur.widthMm, 290);
  assert.deepEqual(ur.zones[0], {
    id: 'ur-1',
    profile: 'FLAT',
    xMm: 360,
    yMm: 50,
    widthMm: 290,
    heightMm: 90,
    lockMode: 'UNLOCKED',
  });
  assert.deepEqual(ur.zones[1], {
    id: 'ur-2',
    profile: 'LIGHT_LINER',
    xMm: 360,
    yMm: 150,
    widthMm: 290,
    heightMm: 200,
    lockMode: 'UNLOCKED',
  });
  assert.equal(res.dividers.length, 3);
});

test('offset, datumAlign, mirror reflection, and symmetric warning behavior', () => {
  const mirrored = baseCanvas({
    margins: { top: 20, bottom: 40, left: 10, right: 30 },
    offsetX: 5,
    datumAlign: { datumId: 'hinge-datum', axis: 'Y', offsetMm: 10 },
    mirror: 'BOTH',
    symmetric: true,
    dividerMm: 0,
    zones: [
      { id: 'z1', size: { unit: 'MM', value: 100, locked: true }, profile: 'FLAT' },
      { id: 'z2', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER' },
    ],
  });

  // face 500x400: innerW = 460, innerH = 340
  // before mirror: frame x = 15, y = 30
  // after BOTH mirror: frame x = 500 - (15 + 460) = 25, y = 400 - (30 + 340) = 30
  // z1 before mirror: y = 30, h = 100 -> after Y mirror: y = 400 - (30 + 100) = 270
  // z2 before mirror: y = 130, h = 240 -> after Y mirror: y = 400 - (130 + 240) = 30
  const res = engine.solveFaceCanvas(mirrored, { widthMm: 500, heightMm: 400 });
  assert.equal(res.status, 'WARNING');
  assert.equal(res.issues[0].code, 'CANVAS_SYMMETRY_ASYMMETRIC_MARGINS');
  assert.deepEqual(res.innerFrame, { xMm: 25, yMm: 30, widthMm: 460, heightMm: 340 });
  assert.equal(res.zones[0].xMm, 25);
  assert.equal(res.zones[0].yMm, 270);
  assert.equal(res.zones[1].xMm, 25);
  assert.equal(res.zones[1].yMm, 30);
  assert.deepEqual(res.datumAlign, { datumId: 'hinge-datum', axis: 'Y', offsetMm: 10 });

  const cleanSymmetric = baseCanvas({
    margins: { top: 50, bottom: 50, left: 50, right: 50 },
    symmetric: true,
    dividerMm: 0,
    zones: [{ id: 'z', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' }],
  });
  assert.equal(engine.solveFaceCanvas(cleanSymmetric, { widthMm: 500, heightMm: 500 }).status, 'OK');
});

test('Infeasible layouts return BLOCKED with exact codes and zero silent clamping', () => {
  // 1. Margins exceed face
  const marginsFail = engine.solveFaceCanvas(
    baseCanvas({ margins: { top: 200, bottom: 200, left: 50, right: 50 } }),
    { widthMm: 500, heightMm: 400 },
  );
  assert.equal(marginsFail.status, 'BLOCKED');
  assert.equal(marginsFail.innerFrame, null);
  assert.equal(marginsFail.issues[0].code, 'CANVAS_MARGINS_EXCEED_FACE');

  // 2. Dividers exceed span
  const dividersFail = engine.solveFaceCanvas(
    baseCanvas({
      margins: { top: 50, bottom: 50, left: 50, right: 50 },
      dividerMm: 200,
      zones: [
        { id: 'a', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' },
        { id: 'b', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' },
        { id: 'c', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' },
      ],
    }),
    { widthMm: 500, heightMm: 500 }, // innerH = 400, dividers = 2*200 = 400 >= 400
  );
  assert.equal(dividersFail.status, 'BLOCKED');
  assert.equal(dividersFail.issues[0].code, 'CANVAS_DIVIDERS_EXCEED_SPAN');

  // 3. Zones overflow (fixed > usableSpan)
  const fixedOverflow = engine.solveFaceCanvas(
    baseCanvas({
      margins: { top: 50, bottom: 50, left: 50, right: 50 },
      dividerMm: 20,
      zones: [
        { id: 'a', size: { unit: 'MM', value: 250, locked: true }, profile: 'FLAT' },
        { id: 'b', size: { unit: 'MM', value: 200, locked: true }, profile: 'FLAT' },
      ],
    }),
    { widthMm: 500, heightMm: 500 }, // usable = 380, fixed = 450
  );
  assert.equal(fixedOverflow.status, 'BLOCKED');
  assert.equal(fixedOverflow.issues[0].code, 'CANVAS_ZONES_OVERFLOW');

  // 4. Zones overflow (FLEX receives 0 remaining)
  const flexZero = engine.solveFaceCanvas(
    baseCanvas({
      margins: { top: 50, bottom: 50, left: 50, right: 50 },
      dividerMm: 20,
      zones: [
        { id: 'a', size: { unit: 'MM', value: 380, locked: true }, profile: 'FLAT' },
        { id: 'b', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' },
      ],
    }),
    { widthMm: 500, heightMm: 500 },
  );
  assert.equal(flexZero.status, 'BLOCKED');
  assert.equal(flexZero.issues[0].code, 'CANVAS_ZONES_OVERFLOW');
  assert.equal(flexZero.issues[0].anchor.zoneId, 'b');

  // 5. Out of bounds via offsetX / datumAlign
  const outRight = engine.solveFaceCanvas(
    baseCanvas({
      margins: { top: 50, bottom: 50, left: 50, right: 50 },
      offsetX: 51,
      zones: [{ id: 'a', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' }],
    }),
    { widthMm: 500, heightMm: 500 },
  );
  assert.equal(outRight.status, 'BLOCKED');
  assert.equal(outRight.issues[0].code, 'CANVAS_OUT_OF_BOUNDS');

  const outNegative = engine.solveFaceCanvas(
    baseCanvas({
      margins: { top: 50, bottom: 50, left: 50, right: 50 },
      datumAlign: { datumId: 'd', axis: 'Y', offsetMm: -51 },
      zones: [{ id: 'a', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' }],
    }),
    { widthMm: 500, heightMm: 500 },
  );
  assert.equal(outNegative.status, 'BLOCKED');
  assert.equal(outNegative.issues[0].code, 'CANVAS_OUT_OF_BOUNDS');

  // 6. Nested overflow propagates BLOCKED with child zone anchor
  const nestedOverflow = engine.solveFaceCanvas(
    baseCanvas({
      margins: { top: 50, bottom: 50, left: 50, right: 50 },
      dividerMm: 0,
      zones: [{
        id: 'parent',
        size: { unit: 'MM', value: 200, locked: true },
        profile: 'SHAKER',
        split: 'HORIZONTAL',
        dividerMm: 20,
        zones: [
          { id: 'child-1', size: { unit: 'MM', value: 390, locked: true }, profile: 'FLAT' },
          { id: 'child-2', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' },
        ],
      }],
    }),
    { widthMm: 500, heightMm: 500 }, // parent width=400, usable=380, child-1=390
  );
  assert.equal(nestedOverflow.status, 'BLOCKED');
  assert.equal(nestedOverflow.issues[0].code, 'CANVAS_ZONES_OVERFLOW');
});

test('ESM and CJS exports produce identical solveFaceCanvas output', () => {
  const cjsEngine = require('../dist/cjs/index.js');
  const canvas = baseCanvas({
    zones: [
      { id: 'z1', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER' },
      { id: 'z2', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER' },
    ],
  });
  assert.deepEqual(
    cjsEngine.solveFaceCanvas(canvas, { widthMm: 900, heightMm: 750 }),
    engine.solveFaceCanvas(canvas, { widthMm: 900, heightMm: 750 }),
  );
});
