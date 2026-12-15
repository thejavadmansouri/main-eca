/**
 * Edge & Flush Geometry Tests for roomGeometry.js, kitchenLayoutEngine.js, and designValidation.js
 * Covers Spec Phase 1d (Bugs 18-21, 23, 26, PRE-1)
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WALL_THICKNESS_MM,
  WALL_BACK_INNER_Y_MM,
  MM_TO_M,
  planToScene,
  freeWallPolygon,
  wallMountBottomMm,
  computeWallRects,
  columnRect,
  openingRect,
} from '../src/utils/roomGeometry.js';
import {
  computeKitchenLayout,
  computeRoomWallGeometry,
  WALL_THICKNESS_MM as ENGINE_WALL_T,
  WALL_BACK_INNER_Y_MM as ENGINE_INNER_Y,
} from '../src/utils/kitchenLayoutEngine.js';
import { validateWallLayout } from '../src/utils/designValidation.js';

function rectsOverlapArea(a, b) {
  const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return ox > 0 && oy > 0 ? ox * oy : 0;
}

function rectContains(outer, inner, eps = 1e-9) {
  return (
    inner.x >= outer.x - eps &&
    inner.y >= outer.y - eps &&
    inner.x + inner.width <= outer.x + outer.width + eps &&
    inner.y + inner.height <= outer.y + outer.height + eps
  );
}

test('constants & re-exports match single source of truth (40mm wall, -320mm innerY)', () => {
  assert.equal(WALL_THICKNESS_MM, 40);
  assert.equal(WALL_BACK_INNER_Y_MM, -320);
  assert.equal(ENGINE_WALL_T, WALL_THICKNESS_MM);
  assert.equal(ENGINE_INNER_Y, WALL_BACK_INNER_Y_MM);
  assert.equal(computeRoomWallGeometry, computeWallRects);
  assert.equal(MM_TO_M, 0.001);
});

test('straight, L, and U walls: rects do not overlap, union covers corners, innerLengthMm equals input', () => {
  // Straight
  const straight = computeWallRects({ effectiveShape: 'straight', backSpanMm: 3600 });
  assert.equal(straight.back.innerLengthMm, 3600);
  assert.equal(straight.back.rect.x, -1800);
  assert.equal(straight.back.rect.y, -360);
  assert.equal(straight.back.rect.width, 3600);
  assert.equal(straight.back.rect.height, 40);
  assert.equal(straight.left, null);
  assert.equal(straight.right, null);

  // L-shape
  const lWalls = computeWallRects({ effectiveShape: 'l_shape', backSpanMm: 4000, leftSpanMm: 2600 });
  assert.equal(lWalls.back.innerLengthMm, 4000);
  assert.equal(lWalls.left.innerLengthMm, 2600);
  assert.equal(lWalls.right, null);
  assert.equal(rectsOverlapArea(lWalls.back.rect, lWalls.left.rect), 0, 'back and left rects must not overlap');
  // Union covers left corner [-2040, -2000] x [-360, -320] via back wall
  assert.ok(
    rectContains(lWalls.back.rect, { x: -2040, y: -360, width: 40, height: 40 }),
    'back rect must cover left corner',
  );
  assert.equal(lWalls.left.rect.x, -2040);
  assert.equal(lWalls.left.rect.y, -320);
  assert.equal(lWalls.left.rect.width, 40);
  assert.equal(lWalls.left.rect.height, 2600);

  // U-shape
  const uWalls = computeWallRects({
    effectiveShape: 'u_shape',
    backSpanMm: 3200,
    leftSpanMm: 2400,
    rightSpanMm: 2100,
  });
  assert.equal(uWalls.back.innerLengthMm, 3200);
  assert.equal(uWalls.left.innerLengthMm, 2400);
  assert.equal(uWalls.right.innerLengthMm, 2100);
  assert.equal(rectsOverlapArea(uWalls.back.rect, uWalls.left.rect), 0);
  assert.equal(rectsOverlapArea(uWalls.back.rect, uWalls.right.rect), 0);
  assert.equal(rectsOverlapArea(uWalls.left.rect, uWalls.right.rect), 0);
  // Union covers both corners
  assert.ok(rectContains(uWalls.back.rect, { x: -1640, y: -360, width: 40, height: 40 }));
  assert.ok(rectContains(uWalls.back.rect, { x: 1600, y: -360, width: 40, height: 40 }));
  assert.equal(uWalls.right.rect.x, 1600);
  assert.equal(uWalls.right.rect.y, -320);
  assert.equal(uWalls.right.rect.width, 40);
  assert.equal(uWalls.right.rect.height, 2100);
});

test('columnRect clamps offset/width on 1000mm wall and sits flush with 0mm protrusion on back, left, right', () => {
  const layout = {
    effectiveShape: 'u_shape',
    backSpanMm: 1000,
    leftSpanMm: 1000,
    rightSpanMm: 1000,
    room: { ceilingHeightMm: 2700 },
  };

  // Back wall: offset=800, width=350 on 1000mm wall -> clamped to offset=650, width=350
  const backCol = columnRect(
    { id: 'cb', wallSide: 'back', offsetMm: 800, widthMm: 350, depthMm: 300 },
    layout,
  );
  assert.equal(backCol.offsetMm, 650);
  assert.equal(backCol.widthMm, 350);
  assert.equal(backCol.depthMm, 300);
  assert.equal(backCol.heightMm, 2700);
  assert.equal(backCol.rect.x, 150); // -500 + 650
  assert.equal(backCol.rect.x + backCol.rect.width, 500); // stays inside [-500, 500]
  assert.equal(backCol.rect.y, WALL_BACK_INNER_Y_MM); // flush, 0mm protrusion
  assert.equal(backCol.rect.height, 300);

  // Left wall: offset=800, width=350 on 1000mm wall -> clamped to offset=650
  const leftCol = columnRect(
    { id: 'cl', wallSide: 'left', offsetMm: 800, widthMm: 350, depthMm: 280 },
    layout,
  );
  assert.equal(leftCol.offsetMm, 650);
  assert.equal(leftCol.widthMm, 350);
  assert.equal(leftCol.rect.x, -500); // flush with left inner face -half
  assert.equal(leftCol.rect.width, 280);
  assert.equal(leftCol.rect.y, WALL_BACK_INNER_Y_MM + 650);
  assert.equal(leftCol.rect.y + leftCol.rect.height, WALL_BACK_INNER_Y_MM + 1000);

  // Right wall: offset=800, width=350 on 1000mm wall -> clamped to offset=650
  const rightCol = columnRect(
    { id: 'cr', wallSide: 'right', offsetMm: 800, widthMm: 350, depthMm: 280 },
    layout,
  );
  assert.equal(rightCol.offsetMm, 650);
  assert.equal(rightCol.widthMm, 350);
  assert.equal(rightCol.rect.x + rightCol.rect.width, 500); // flush with right inner face +half
  assert.equal(rightCol.rect.width, 280);
  assert.equal(rightCol.rect.y, WALL_BACK_INNER_Y_MM + 650);
  assert.equal(rightCol.rect.y + rightCol.rect.height, WALL_BACK_INNER_Y_MM + 1000);

  // Min dimensions (50mm width/depth, 100mm height) and ceiling clamp
  const tinyCol = columnRect(
    { id: 'ct', wallSide: 'back', offsetMm: -50, widthMm: 15, depthMm: 20, heightMm: 50 },
    layout,
  );
  assert.equal(tinyCol.offsetMm, 0);
  assert.equal(tinyCol.widthMm, 50);
  assert.equal(tinyCol.depthMm, 50);
  assert.equal(tinyCol.heightMm, 100);

  const tallCol = columnRect(
    { id: 'ch', wallSide: 'back', offsetMm: 0, widthMm: 1500, depthMm: 5000, heightMm: 4000 },
    layout,
  );
  assert.equal(tallCol.offsetMm, 0);
  assert.equal(tallCol.widthMm, 1000);
  assert.equal(tallCol.depthMm, 1000);
  assert.equal(tallCol.heightMm, 2700);

  const deepSideCol = columnRect(
    { id: 'cd', wallSide: 'left', offsetMm: 0, widthMm: 200, depthMm: 2500 },
    layout,
  );
  assert.equal(deepSideCol.depthMm, 1000, 'side column depth must clamp to backSpanMm');
  assert.equal(deepSideCol.rect.x + deepSideCol.rect.width, 500);
});

test('openingRect lies strictly inside wall thickness on back, left, right and preserves door/window bottomMm', () => {
  const layout = {
    effectiveShape: 'u_shape',
    backSpanMm: 3000,
    leftSpanMm: 2000,
    rightSpanMm: 2000,
    room: { ceilingHeightMm: 2800 },
  };
  const walls = computeWallRects(layout);

  const backWin = openingRect(
    { id: 'w1', kind: 'window', wallSide: 'back', offsetMm: 2500, widthMm: 1200 },
    layout,
  );
  assert.equal(backWin.offsetMm, 1800);
  assert.equal(backWin.widthMm, 1200);
  assert.equal(backWin.bottomMm, 1100);
  assert.equal(backWin.heightMm, 1100);
  assert.ok(rectContains(walls.back.rect, backWin.rect), 'back window rect must lie inside back wall thickness');

  const leftDoor = openingRect(
    { id: 'd1', kind: 'door', wallSide: 'left', offsetMm: 500, widthMm: 900, sillMm: 500 },
    layout,
  );
  assert.equal(leftDoor.bottomMm, 0, 'door bottomMm must always be 0');
  assert.equal(leftDoor.heightMm, 2100);
  assert.ok(rectContains(walls.left.rect, leftDoor.rect), 'left door rect must lie inside left wall thickness');

  const rightWin = openingRect(
    { id: 'w2', kind: 'window', wallSide: 'right', offsetMm: 400, widthMm: 1000, sillMm: 0, heightMm: 2200 },
    layout,
  );
  assert.equal(rightWin.bottomMm, 0, 'window with sillMm=0 keeps bottomMm=0');
  assert.equal(rightWin.heightMm, 2200);
  assert.ok(rectContains(walls.right.rect, rightWin.rect), 'right window rect must lie inside right wall thickness');
});

test('planToScene round-trips and 3D extruded wall/column/opening box bounds match 2D rects within 1e-9', () => {
  const pt = planToScene(1234.5, WALL_BACK_INNER_Y_MM);
  assert.ok(Math.abs(pt.x - 1.2345) < 1e-9);
  assert.ok(Math.abs(pt.z - -0.32) < 1e-9);
  assert.ok(Math.abs(pt.x / MM_TO_M - 1234.5) < 1e-9);
  assert.ok(Math.abs(pt.z / MM_TO_M - WALL_BACK_INNER_Y_MM) < 1e-9);

  const layout = computeKitchenLayout([], {
    shape: 'u_shape',
    backWallMm: 3600,
    leftWallMm: 2400,
    rightWallMm: 2200,
    columns: [{ id: 'c1', wallSide: 'left', offsetMm: 1900, widthMm: 400, depthMm: 300 }],
    openings: [{ id: 'o1', kind: 'window', wallSide: 'right', offsetMm: 1600, widthMm: 900 }],
  });

  const rectsToCheck = [
    layout.wallGeometry.back.rect,
    layout.wallGeometry.left.rect,
    layout.wallGeometry.right.rect,
    layout.room.columns[0].rect,
    layout.room.openings[0].rect,
  ];

  for (const r of rectsToCheck) {
    const center = planToScene(r.x + r.width / 2, r.y + r.height / 2);
    const halfW = (r.width * MM_TO_M) / 2;
    const halfD = (r.height * MM_TO_M) / 2;
    const min3d = { x: center.x - halfW, z: center.z - halfD };
    const max3d = { x: center.x + halfW, z: center.z + halfD };
    const expectedMin = planToScene(r.x, r.y);
    const expectedMax = planToScene(r.x + r.width, r.y + r.height);
    assert.ok(Math.abs(min3d.x - expectedMin.x) < 1e-9);
    assert.ok(Math.abs(min3d.z - expectedMin.z) < 1e-9);
    assert.ok(Math.abs(max3d.x - expectedMax.x) < 1e-9);
    assert.ok(Math.abs(max3d.z - expectedMax.z) < 1e-9);
  }
});

test('freeWallPolygon defaults thickness to WALL_THICKNESS_MM (40mm)', () => {
  const poly = freeWallPolygon({ x1: 0, y1: 0, x2: 1000, y2: 0 });
  assert.equal(poly.length, 4);
  const ys = poly.map((p) => p.y);
  assert.ok(Math.abs(Math.max(...ys) - Math.min(...ys) - WALL_THICKNESS_MM) < 1e-9);

  const custom = freeWallPolygon({ x1: 0, y1: 0, x2: 1000, y2: 0, thicknessMm: 120 });
  const cys = custom.map((p) => p.y);
  assert.ok(Math.abs(Math.max(...cys) - Math.min(...cys) - 120) < 1e-9);
});

test('wallMountBottomMm and designValidation COLUMN_COLLISION (Bugs 23, 26)', () => {
  assert.equal(wallMountBottomMm({}, {}), 1450);
  assert.equal(wallMountBottomMm({}, { wallMountHeightMm: 1520 }), 1520);
  assert.equal(wallMountBottomMm({ mountHeightMm: 1600 }, { wallMountHeightMm: 1520 }), 1600);

  // Column collision gets COLUMN_COLLISION and Persian title 'تداخل با ستون'
  const res = validateWallLayout(
    [
      {
        id: 'u1',
        title: 'زمینی ۸۰۰',
        category: 'base',
        unitType: 'base_standard',
        wallSide: 'back',
        width: 800,
        height: 850,
        depth: 560,
      },
    ],
    {
      shape: 'straight',
      backWallMm: 3000,
      ceilingHeightMm: 2800,
      columns: [{ id: 'col1', wallSide: 'back', offsetMm: 100, widthMm: 350, depthMm: 350, label: 'ستون شمالی' }],
    },
  );
  const colIssue = res.issues.find((i) => i.code === 'COLUMN_COLLISION');
  assert.ok(colIssue, 'column collision must emit COLUMN_COLLISION');
  assert.equal(colIssue.title, 'تداخل با ستون');
  assert.equal(colIssue.meta.columnId, 'col1');
  assert.equal(res.issues.filter((i) => i.code === 'OPENING_COLLISION').length, 0);

  // Custom mountHeightMm triggers WALL_UNIT_ABOVE_CEILING when unit.mountHeightMm + height > ceiling
  const highWall = validateWallLayout(
    [
      {
        id: 'w1',
        title: 'هوایی مرتفع',
        category: 'wall',
        unitType: 'wall_standard',
        wallSide: 'back',
        width: 800,
        height: 720,
        depth: 340,
        mountHeightMm: 2200,
      },
    ],
    { shape: 'straight', backWallMm: 3000, ceilingHeightMm: 2800 },
  );
  assert.ok(
    highWall.issues.some((i) => i.code === 'WALL_UNIT_ABOVE_CEILING' && i.severity === 'blocker'),
    'custom mountHeightMm must be used for ceiling check',
  );
});

test('NEW-1: U-shape countertop/plinth/crown segments group by wallSide without interleaving left and right runs', () => {
  const layout = computeKitchenLayout(
    [
      { id: 'b1', category: 'base', unitType: 'base_standard', wallSide: 'back', width: 800, height: 850, depth: 560 },
      { id: 'l1', category: 'base', unitType: 'base_standard', wallSide: 'left', width: 600, height: 850, depth: 560 },
      { id: 'l2', category: 'base', unitType: 'base_standard', wallSide: 'left', width: 600, height: 850, depth: 560 },
      { id: 'r1', category: 'base', unitType: 'base_standard', wallSide: 'right', width: 600, height: 850, depth: 560 },
      { id: 'r2', category: 'base', unitType: 'base_standard', wallSide: 'right', width: 600, height: 850, depth: 560 },
    ],
    { shape: 'u_shape', backWallMm: 3000, leftWallMm: 2800, rightWallMm: 2800, countertopEnabled: true, plinthEnabled: true },
  );
  const leftRuns = layout.countertopSegments.filter((s) => s.wallSide === 'left');
  const rightRuns = layout.countertopSegments.filter((s) => s.wallSide === 'right');
  assert.equal(leftRuns.length, 1, 'left wall contiguous units must form 1 countertop segment');
  assert.equal(leftRuns[0].units.length, 2);
  assert.equal(rightRuns.length, 1, 'right wall contiguous units must form 1 countertop segment');
  assert.equal(rightRuns[0].units.length, 2);
});
