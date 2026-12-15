/**
 * Unit tests for spanning pipe geometry (roomUtilityScenePos) and
 * utility collision / policy resolution (utilityCollisionEngine) — Wave A.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { roomUtilityScenePos, wallOffsetToLocalX } from '../src/utils/renderer3dFactory.js';
import {
  analyzeUtilityCollisions,
  computeUtilityLayoutPatch,
} from '../src/utils/utilityCollisionEngine.js';
import { computeKitchenLayout } from '../src/utils/kitchenLayoutEngine.js';
import { WALL_BACK_INNER_Y_MM } from '../src/utils/roomGeometry.js';

test('roomUtilityScenePos supports vertical_full, horizontal_full, vertical_segment, horizontal_segment, and point', () => {
  const layout = {
    backSpanMm: 3600,
    leftSpanMm: 2400,
    rightSpanMm: 2200,
    room: { ceilingHeightMm: 2800 },
  };

  // vertical_full (including subKind='gas_riser' default)
  const riser = roomUtilityScenePos(
    { id: 'u_riser', kind: 'gas_pipe', subKind: 'gas_riser', wallSide: 'back', offsetMm: 600, diameterMm: 25, depthFromWallMm: 45, clearanceMm: 25, hasValve: true, valveElevationMm: 1050 },
    layout,
  );
  assert.equal(riser.runMode, 'vertical_full');
  assert.equal(riser.bottomMm, 0);
  assert.equal(riser.topMm, 2800);
  assert.equal(riser.heightMm, 2800);
  assert.ok(Math.abs(riser.y - 1.4) < 1e-9);
  assert.equal(riser.diameterMm, 25);
  assert.equal(riser.sizeMm, 25);
  assert.equal(riser.depthFromWallMm, 45);
  assert.equal(riser.clearanceMm, 25);
  assert.equal(riser.startOffsetMm, 587.5);
  assert.equal(riser.endOffsetMm, 612.5);
  assert.equal(riser.collisionPolicy, 'split_filler');
  assert.equal(riser.hasValve, true);
  assert.equal(riser.valveElevationMm, 1050);

  // horizontal_full: spans [0, backSpan] with scene center at backSpan/2 -> planX = 0
  const horizFull = roomUtilityScenePos(
    { id: 'u_hf', kind: 'water_pipe', runMode: 'horizontal_full', wallSide: 'back', offsetMm: 200, elevationMm: 550, diameterMm: 20 },
    layout,
  );
  assert.equal(horizFull.startOffsetMm, 0);
  assert.equal(horizFull.endOffsetMm, 3600);
  assert.equal(horizFull.runLengthMm, 3600);
  assert.equal(horizFull.centerOffsetMm, 1800);
  assert.equal(horizFull.planX, 0);
  assert.equal(horizFull.bottomMm, 540);
  assert.equal(horizFull.topMm, 560);
  assert.equal(horizFull.heightMm, 20);
  assert.ok(Math.abs(horizFull.y - 0.55) < 1e-9);

  // vertical_segment: [400, 1900]
  const vertSeg = roomUtilityScenePos(
    { id: 'u_vs', kind: 'water_pipe', runMode: 'vertical_segment', wallSide: 'left', offsetMm: 900, startElevationMm: 1900, endElevationMm: 400, diameterMm: 16 },
    layout,
  );
  assert.equal(vertSeg.bottomMm, 400);
  assert.equal(vertSeg.topMm, 1900);
  assert.equal(vertSeg.heightMm, 1500);
  assert.ok(Math.abs(vertSeg.y - 1.15) < 1e-9);
  assert.equal(vertSeg.diameterMm, 16);

  // horizontal_segment on left wall: [500, 1700], centerOffset=1100 -> planY = -320 + 1100 = 780
  const horizSeg = roomUtilityScenePos(
    { id: 'u_hs', kind: 'gas_pipe', runMode: 'horizontal_segment', wallSide: 'left', offsetMm: 1700, endOffsetMm: 500, elevationMm: 1200, diameterMm: 22 },
    layout,
  );
  assert.equal(horizSeg.startOffsetMm, 500);
  assert.equal(horizSeg.endOffsetMm, 1700);
  assert.equal(horizSeg.runLengthMm, 1200);
  assert.equal(horizSeg.centerOffsetMm, 1100);
  assert.equal(horizSeg.planY, WALL_BACK_INNER_Y_MM + 1100);

  // point mode with tiny 1mm diameter min preserved
  const pt = roomUtilityScenePos(
    { id: 'u_pt', kind: 'outlet', runMode: 'point', wallSide: 'back', offsetMm: 1000, elevationMm: 1100, diameterMm: 1, heightMm: 90 },
    layout,
  );
  assert.equal(pt.diameterMm, 1);
  assert.equal(pt.bottomMm, 1100);
  assert.equal(pt.topMm, 1190);
});

test('full-height gas pipe between two 600mm units (offsetMm=600) under split_filler opens exact gap + filler + countertop notch', () => {
  const wallUnits = [
    { id: 'u1', title: 'زمینی چپ', category: 'base', unitType: 'base_standard', wallSide: 'back', width: 600, height: 850, depth: 560, gapBeforeMm: 0 },
    { id: 'u2', title: 'زمینی راست', category: 'base', unitType: 'base_standard', wallSide: 'back', width: 600, height: 850, depth: 560, gapBeforeMm: 0 },
  ];
  const room = {
    shape: 'straight',
    backWallMm: 3000,
    ceilingHeightMm: 2800,
    utilities: [
      {
        id: 'gas_1',
        kind: 'gas_pipe',
        label: 'لوله گاز اصلی',
        wallSide: 'back',
        runMode: 'vertical_full',
        offsetMm: 600,
        diameterMm: 30,
        depthFromWallMm: 45,
        clearanceMm: 25,
        hasValve: true,
        collisionPolicy: 'split_filler',
      },
    ],
  };

  const layout = computeKitchenLayout(wallUnits, room);
  const hits = analyzeUtilityCollisions(layout, wallUnits);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].hitType, 'between_units');
  assert.equal(hits[0].leftUnitId, 'u1');
  assert.equal(hits[0].rightUnitId, 'u2');
  assert.equal(hits[0].requiredGapMm, 80); // 30 + 2*25

  const { nextWallUnits, appliedCount } = computeUtilityLayoutPatch(layout, wallUnits);
  assert.equal(appliedCount, 1);
  // Original array untouched (immutable)
  assert.equal(wallUnits[1].gapBeforeMm, 0);
  assert.equal(nextWallUnits[1].gapBeforeMm, 80);
  assert.deepEqual(nextWallUnits[1].utilitySeamFiller, {
    utilityId: 'gas_1',
    widthMm: 80,
    kind: 'gas_pipe',
    label: 'لوله گاز اصلی',
    hasAccessPanel: true,
  });
  assert.deepEqual(nextWallUnits[1].countertopPipeNotch, {
    wallSide: 'back',
    offsetMm: 600,
    widthMm: 80,
    depthMm: 70, // 45 + 25
  });

  // Re-analyzing after patch resolves the collision cleanly (idempotent)
  const nextLayout = computeKitchenLayout(nextWallUnits, room);
  assert.equal(analyzeUtilityCollisions(nextLayout, nextWallUnits).length, 0);
});

test('full-height gas pipe between two 600mm units under back_notch keeps front flush and adds left_back/right_back rabbets', () => {
  const wallUnits = [
    { id: 'u1', title: 'زمینی ۱', category: 'base', unitType: 'base_standard', wallSide: 'back', width: 600, height: 850, depth: 560, gapBeforeMm: 0 },
    { id: 'u2', title: 'زمینی ۲', category: 'base', unitType: 'base_standard', wallSide: 'back', width: 600, height: 850, depth: 560, gapBeforeMm: 0 },
  ];
  const room = {
    shape: 'straight',
    backWallMm: 3000,
    ceilingHeightMm: 2800,
    utilities: [
      {
        id: 'pipe_2',
        kind: 'water_pipe',
        label: 'لوله آب',
        wallSide: 'back',
        runMode: 'vertical_full',
        offsetMm: 600,
        diameterMm: 30,
        depthFromWallMm: 40,
        clearanceMm: 15,
        collisionPolicy: 'back_notch',
      },
    ],
  };

  const layout = computeKitchenLayout(wallUnits, room);
  const { nextWallUnits, appliedCount } = computeUtilityLayoutPatch(layout, wallUnits);
  assert.equal(appliedCount, 1);
  assert.equal(nextWallUnits[0].gapBeforeMm, 0);
  assert.equal(nextWallUnits[1].gapBeforeMm, 0, 'front seam must stay flush under back_notch');
  assert.equal(nextWallUnits[1].utilitySeamFiller, undefined);

  const leftNotch = nextWallUnits[0].utilityNotches.find((n) => n.side === 'right_back');
  const rightNotch = nextWallUnits[1].utilityNotches.find((n) => n.side === 'left_back');
  assert.ok(leftNotch, 'left unit gets right_back rabbet');
  assert.ok(rightNotch, 'right unit gets left_back rabbet');
  assert.equal(leftNotch.widthMm, 30); // ceil((30 + 30) / 2)
  assert.equal(leftNotch.depthMm, 55); // 40 + 15
  assert.equal(rightNotch.widthMm, 30);
  assert.equal(rightNotch.depthMm, 55);

  // Re-analyzing after patch resolves the collision cleanly
  const nextLayout = computeKitchenLayout(nextWallUnits, room);
  assert.equal(analyzeUtilityCollisions(nextLayout, nextWallUnits).length, 0);
});

test('gas pipe with valve inside a drawer unit flags trappedGasValve=true and adds through_deck_and_back notch', () => {
  const wallUnits = [
    {
      id: 'd1',
      title: 'کابینت کشودار ۶۰۰',
      category: 'base',
      unitType: 'base_drawers',
      drawerCount: 3,
      wallSide: 'back',
      width: 600,
      height: 850,
      depth: 560,
      gapBeforeMm: 0,
    },
  ];
  const room = {
    shape: 'straight',
    backWallMm: 3000,
    ceilingHeightMm: 2800,
    utilities: [
      {
        id: 'gas_trapped',
        kind: 'gas_pipe',
        label: 'شیر گاز',
        wallSide: 'back',
        runMode: 'vertical_full',
        offsetMm: 300,
        diameterMm: 25,
        depthFromWallMm: 50,
        clearanceMm: 25,
        hasValve: true,
        collisionPolicy: 'through_cabinet',
      },
    ],
  };

  const layout = computeKitchenLayout(wallUnits, room);
  const hits = analyzeUtilityCollisions(layout, wallUnits);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].hitType, 'inside_unit');
  assert.equal(hits[0].unitId, 'd1');
  assert.equal(hits[0].localOffsetFromLeftMm, 300);
  assert.equal(hits[0].trappedGasValve, true);
  assert.equal(hits[0].cutoutWidthMm, 75); // 25 + 2*25
  assert.equal(hits[0].cutoutDepthMm, 75); // 50 + 25

  const { nextWallUnits, appliedCount } = computeUtilityLayoutPatch(layout, wallUnits);
  assert.equal(appliedCount, 1);
  const notch = nextWallUnits[0].utilityNotches.find((n) => n.side === 'through_deck_and_back');
  assert.ok(notch);
  assert.equal(notch.localOffsetMm, 300);
  assert.equal(notch.widthMm, 75);
  assert.equal(notch.depthMm, 75);
  assert.equal(notch.trappedGasValve, true);

  // Even after notch is applied, trappedGasValve remains flagged as a safety blocker
  const nextLayout = computeKitchenLayout(nextWallUnits, room);
  const postHits = analyzeUtilityCollisions(nextLayout, nextWallUnits);
  assert.equal(postHits.length, 1);
  assert.equal(postHits[0].trappedGasValve, true);
});

test('Wave D: drawn_path multi-segment gas, cold/hot water & drain pipes across back, left, right, floor + wallOffsetToLocalX', () => {
  const layout = {
    backSpanMm: 3600,
    leftSpanMm: 2400,
    rightSpanMm: 2200,
    room: { ceilingHeightMm: 2800 },
  };

  // Back wall L-shaped gas pipe: vertical 0..1200 at offset=200, then horizontal 200..1800 at elev=1200
  const gasPath = roomUtilityScenePos(
    {
      id: 'gp_l',
      kind: 'gas_pipe',
      wallSide: 'back',
      runMode: 'drawn_path',
      diameterMm: 25,
      depthFromWallMm: 40,
      points: [
        { offsetMm: 200, elevationMm: 0 },
        { offsetMm: 200, elevationMm: 1200 },
        { offsetMm: 1800, elevationMm: 1200 },
      ],
    },
    layout,
  );
  assert.equal(gasPath.runMode, 'drawn_path');
  assert.equal(gasPath.segments.length, 2);
  assert.equal(gasPath.segments[0].lengthMm, 1200);
  assert.equal(gasPath.segments[1].lengthMm, 1600);
  assert.equal(gasPath.totalLengthMm, 2800);
  assert.equal(gasPath.runLengthMm, 2800);
  assert.equal(gasPath.startOffsetMm, 187.5);
  assert.equal(gasPath.endOffsetMm, 1812.5);
  assert.equal(gasPath.centerOffsetMm, 1000);
  assert.equal(gasPath.bottomMm, 0);
  assert.equal(gasPath.topMm, 1212.5);
  assert.equal(gasPath.planX, -800); // -1800 + 1000
  assert.equal(gasPath.planY, WALL_BACK_INNER_Y_MM + 25);
  assert.equal(gasPath.wallFaceLocalZ, -0.025);

  // Left wall cold water drawn_path + wallOffsetToLocalX sign check
  const leftWater = roomUtilityScenePos(
    {
      id: 'cw_l',
      kind: 'water_pipe',
      subKind: 'cold_water',
      wallSide: 'left',
      runMode: 'drawn_path',
      diameterMm: 20,
      points: [
        { offsetMm: 300, elevationMm: 500 },
        { offsetMm: 1100, elevationMm: 500 },
      ],
    },
    layout,
  );
  assert.equal(leftWater.centerOffsetMm, 700);
  assert.equal(leftWater.totalLengthMm, 800);
  assert.ok(Math.abs(leftWater.rotY - Math.PI / 2) < 1e-9);
  // Under rotY = +PI/2, worldZ = pos.z - lx -> lx must negate positive offset delta!
  const lxLeft = wallOffsetToLocalX('left', 1100, leftWater.anchorOffsetMm);
  assert.ok(Math.abs(lxLeft - -0.4) < 1e-9);
  const worldZLeft = leftWater.z - lxLeft;
  assert.ok(Math.abs(worldZLeft - (WALL_BACK_INNER_Y_MM + 1100) * 0.001) < 1e-9);

  // Right wall hot water drawn_path + wallOffsetToLocalX sign check
  const rightWater = roomUtilityScenePos(
    {
      id: 'hw_r',
      kind: 'water_pipe',
      subKind: 'hot_water',
      wallSide: 'right',
      runMode: 'drawn_path',
      diameterMm: 20,
      points: [
        { offsetMm: 400, elevationMm: 600 },
        { offsetMm: 1000, elevationMm: 1400 },
      ],
    },
    layout,
  );
  assert.equal(rightWater.totalLengthMm, 1000); // 600-800-1000 right triangle!
  const lxRight = wallOffsetToLocalX('right', 1000, rightWater.anchorOffsetMm);
  assert.ok(Math.abs(lxRight - 0.3) < 1e-9);
  const worldZRight = rightWater.z + lxRight;
  assert.ok(Math.abs(worldZRight - (WALL_BACK_INNER_Y_MM + 1000) * 0.001) < 1e-9);

  // Back wall wallOffsetToLocalX
  assert.ok(Math.abs(wallOffsetToLocalX('back', 1500, 1000) - 0.5) < 1e-9);

  // Floor drain drawn_path
  const floorDrain = roomUtilityScenePos(
    {
      id: 'dr_f',
      kind: 'drain',
      wallSide: 'floor',
      runMode: 'drawn_path',
      diameterMm: 63,
      points: [
        { planX: -400, planY: 600 },
        { planX: 200, planY: 600 },
        { planX: 200, planY: 1400 },
      ],
    },
    layout,
  );
  assert.equal(floorDrain.segments.length, 2);
  assert.equal(floorDrain.totalLengthMm, 1400);
  assert.equal(floorDrain.planX, -100);
  assert.equal(floorDrain.planY, 1000);
  assert.equal(floorDrain.rotY, 0);
});

test('Wave D: package box (440x750x330) computes planRect, elevRect, corner/floor/ceiling distances, and wall-cabinet collisions', () => {
  const wallUnits = [
    { id: 'w1', title: 'هوایی ۱', category: 'wall', unitType: 'wall_standard', wallSide: 'back', width: 800, height: 720, depth: 340, gapBeforeMm: 0 },
    { id: 'w2', title: 'هوایی ۲', category: 'wall', unitType: 'wall_standard', wallSide: 'back', width: 800, height: 720, depth: 340, gapBeforeMm: 0 },
  ];
  const pkg = {
    id: 'pkg_1',
    kind: 'package',
    label: 'پکیج دیواری',
    wallSide: 'back',
    offsetMm: 1100,
    widthMm: 440,
    heightMm: 750,
    depthFromWallMm: 330,
    elevationMm: 1350,
    clearanceMm: 20,
    collisionPolicy: 'through_cabinet',
  };
  const room = { shape: 'straight', backWallMm: 3600, ceilingHeightMm: 2800, utilities: [pkg] };
  const layout = computeKitchenLayout(wallUnits, room);
  const pos = roomUtilityScenePos(pkg, layout);

  assert.equal(pos.widthMm, 440);
  assert.equal(pos.sizeMm, 440);
  assert.ok(Math.abs(pos.widthM - 0.44) < 1e-9);
  assert.equal(pos.depthFromWallMm, 330);
  assert.equal(pos.heightMm, 750);
  assert.equal(pos.startOffsetMm, 880);
  assert.equal(pos.endOffsetMm, 1320);
  assert.deepEqual(pos.planRect, {
    x: -1800 + 880,
    y: WALL_BACK_INNER_Y_MM,
    width: 440,
    height: 330,
  });
  assert.deepEqual(pos.elevRect, {
    leftMm: 880,
    rightMm: 1320,
    bottomMm: 1350,
    topMm: 2100,
    widthMm: 440,
    heightMm: 750,
  });
  assert.equal(pos.wallSpanMm, 3600);
  assert.equal(pos.ceilingMm, 2800);
  assert.equal(pos.leftFromCornerMm, 880);
  assert.equal(pos.rightToCornerMm, 2280);
  assert.equal(pos.bottomFromFloorMm, 1350);
  assert.equal(pos.topToCeilingMm, 700);

  // Wall cabinet w2 spans [800..1600] x [1450..2170] -> collides with package [880..1320] x [1350..2100]
  const hits = analyzeUtilityCollisions(layout, wallUnits);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].hitType, 'inside_unit');
  assert.equal(hits[0].unitId, 'w2');
  assert.equal(hits[0].cutoutWidthMm, 480); // 440 + 2*20
  assert.equal(hits[0].cutoutDepthMm, 350); // 330 + 20
});

test('Wave D: L-shaped drawn_path checks individual segment envelopes without false-positive coarse bbox hits', () => {
  const wallUnits = [
    { id: 'b1', title: 'زمینی ۱', category: 'base', unitType: 'base_standard', wallSide: 'back', width: 600, height: 850, depth: 560, gapBeforeMm: 0 },
    { id: 'b2', title: 'زمینی ۲', category: 'base', unitType: 'base_standard', wallSide: 'back', width: 600, height: 850, depth: 560, gapBeforeMm: 0 },
    { id: 't3', title: 'کمد قدی', category: 'tall', unitType: 'tall_pantry', wallSide: 'back', width: 600, height: 2200, depth: 560, gapBeforeMm: 0 },
  ];
  const room = {
    shape: 'straight',
    backWallMm: 3000,
    ceilingHeightMm: 2800,
    utilities: [
      {
        id: 'l_pipe',
        kind: 'water_pipe',
        label: 'لوله L شکل',
        wallSide: 'back',
        runMode: 'drawn_path',
        diameterMm: 25,
        depthFromWallMm: 40,
        clearanceMm: 15,
        collisionPolicy: 'through_cabinet',
        // Vertical up inside b1 (offset=200, elev 0..1200), then horizontal ABOVE b2 (elev=1200 > 850) into tall t3 (1200..1800)
        points: [
          { offsetMm: 200, elevationMm: 0 },
          { offsetMm: 200, elevationMm: 1200 },
          { offsetMm: 1600, elevationMm: 1200 },
        ],
      },
    ],
  };

  const layout = computeKitchenLayout(wallUnits, room);
  const hits = analyzeUtilityCollisions(layout, wallUnits);
  const hitUnitIds = hits.map((h) => h.unitId).sort();
  // Must hit b1 (vertical leg) and t3 (horizontal leg at 1200mm), and MUST NOT falsely hit b2 (height 850mm < 1200mm)!
  assert.deepEqual(hitUnitIds, ['b1', 't3']);

  const { nextWallUnits, appliedCount } = computeUtilityLayoutPatch(layout, wallUnits);
  assert.equal(appliedCount, 2);
  assert.ok(nextWallUnits[0].utilityNotches?.length === 1);
  assert.equal(nextWallUnits[1].utilityNotches, undefined, 'b2 must remain untouched (no false-positive bbox hit)');
  assert.ok(nextWallUnits[2].utilityNotches?.length === 1);
});
