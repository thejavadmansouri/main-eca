import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as engine from '@warehouse-os/wood-engine';

const require = createRequire(import.meta.url);

test('REGULAR 8-sided 600mm golden benchmark: INSCRIBED 248.53mm, CIRCUMSCRIBED 229.61mm, bulkheads & bevels', () => {
  const base = {
    kind: 'REGULAR',
    heightMm: 2400,
    thicknessMm: 18,
    sideCount: 8,
    diameterMm: 600,
    bookmatchGroup: 'col-oak-1',
    grainSequence: 0,
    hiddenFaces: ['face-4'],
  };

  const inscribed = engine.solvePolygonColumn({ ...base, diameterType: 'INSCRIBED' });
  assert.equal(inscribed.status, 'OK');
  assert.equal(inscribed.faceWidthMm, 248.53);
  assert.equal(inscribed.staves.length, 8);
  assert.equal(inscribed.staves[0].widthMm, 248.53);
  assert.equal(inscribed.staves[0].leftBevelDeg, 22.5);
  assert.equal(inscribed.staves[0].rightBevelDeg, 22.5);
  assert.equal(inscribed.staves[0].role, 'VISIBLE_FACADE');
  assert.equal(inscribed.staves[4].role, 'HIDDEN_WALL');
  assert.equal(inscribed.staves[3].bookmatchGroup, 'col-oak-1');
  assert.equal(inscribed.staves[3].grainSequence, 3);
  // 2400 / 500 = 4.8 -> 5 intervals -> 6 bulkheads (0, 480, 960, 1440, 1920, 2400)
  assert.equal(inscribed.bulkheads.length, 6);
  assert.equal(inscribed.bulkheads[0].zMm, 0);
  assert.equal(inscribed.bulkheads[5].zMm, 2400);
  assert.equal(inscribed.bulkheads[0].role, 'HIDDEN_SUBSTRUCTURE');
  assert.equal(inscribed.bulkheads[0].sheetNestable, true);
  assert.equal(inscribed.bulkheads[0].materialCostExempt, false);
  assert.equal(inscribed.bulkheads[0].finish, 'RAW');
  assert.deepEqual(inscribed.bulkheads[0].edgeBands, {});

  const circumscribed = engine.solvePolygonColumn({ ...base, diameterType: 'CIRCUMSCRIBED' });
  assert.equal(circumscribed.status, 'OK');
  assert.equal(circumscribed.faceWidthMm, 229.61);
  assert.equal(circumscribed.staves[0].widthMm, 229.61);
});

test('REGULAR odd side counts (3, 5, 7) and inward collapse rejection', () => {
  for (const sideCount of [3, 5, 7]) {
    const res = engine.solvePolygonColumn({
      kind: 'REGULAR',
      heightMm: 1000,
      thicknessMm: 18,
      sideCount,
      diameterMm: 600,
      diameterType: 'INSCRIBED',
    });
    assert.equal(res.status, 'OK');
    assert.equal(res.staves.length, sideCount);
    const expectedWidth = Math.round(600 * Math.tan(Math.PI / sideCount) * 100) / 100;
    assert.equal(res.faceWidthMm, expectedWidth);
    assert.equal(res.edges[0].edgeBevelDeg, Math.round((180 / sideCount) * 10000) / 10000);
  }

  const collapsed = engine.solvePolygonColumn({
    kind: 'REGULAR',
    heightMm: 1000,
    thicknessMm: 100,
    sideCount: 4,
    diameterMm: 200,
    diameterType: 'INSCRIBED',
  });
  assert.equal(collapsed.status, 'BLOCKED');
  assert.equal(collapsed.issues[0].code, 'POLYGON_INWARD_OFFSET_COLLAPSED');
});

test('RECT_CHAMFERED asymmetric 80x120 chamfers, overlap BLOCKED, and inward collapse BLOCKED', () => {
  const c = { dxMm: 80, dyMm: 120 };
  const zero = { dxMm: 0, dyMm: 0 };
  const res = engine.solvePolygonColumn({
    kind: 'RECT_CHAMFERED',
    heightMm: 1200,
    thicknessMm: 18,
    widthMm: 600,
    depthMm: 400,
    chamfers: { tl: c, tr: zero, br: c, bl: zero },
    faceRoles: { 'face-1': 'HIDDEN_WALL' },
  });
  assert.equal(res.status, 'OK');
  // 2 chamfered corners + 2 square corners -> 6 edges
  assert.equal(res.edges.length, 6);
  assert.equal(res.edges[1].role, 'HIDDEN_WALL');
  // Chamfer length = hypot(80, 120) = 144.22mm
  const chamferEdge = res.edges.find(e => Math.abs(e.lengthMm - 144.22) <= 0.01);
  assert.ok(chamferEdge);
  assert.equal(res.bulkheads.length, 4); // 1200 / 500 -> 3 intervals -> 4 discs

  const overlap = engine.solvePolygonColumn({
    kind: 'RECT_CHAMFERED',
    heightMm: 1000,
    thicknessMm: 18,
    widthMm: 300,
    depthMm: 400,
    chamfers: {
      tl: { dxMm: 160, dyMm: 100 },
      tr: { dxMm: 150, dyMm: 100 },
      br: zero,
      bl: zero,
    },
  });
  assert.equal(overlap.status, 'BLOCKED');
  assert.equal(overlap.issues[0].code, 'CHAMFER_SUM_EXCEEDS_EDGE');

  const innerCollapse = engine.solvePolygonColumn({
    kind: 'RECT_CHAMFERED',
    heightMm: 1000,
    thicknessMm: 210,
    widthMm: 500,
    depthMm: 400,
    chamfers: { tl: zero, tr: zero, br: zero, bl: zero },
  });
  assert.equal(innerCollapse.status, 'BLOCKED');
  assert.equal(innerCollapse.issues[0].code, 'POLYGON_INWARD_OFFSET_COLLAPSED');
});

test('CUSTOM_POLYGON closure, self-intersection, miter feasibility, inward collapse, and implicit triangle', () => {
  // Phase 0 implicit 3-vertex triangle
  const tri = engine.solvePolygonColumn({
    kind: 'CUSTOM_POLYGON',
    heightMm: 1000,
    thicknessMm: 18,
    vertices: [
      { xMm: 0, yMm: 0 },
      { xMm: 500, yMm: 0 },
      { xMm: 10, yMm: 500 },
    ],
  });
  assert.equal(tri.status, 'OK');
  assert.equal(tri.edges.length, 3);
  assert.equal(tri.innerVertices.length, 3);

  // Explicit closedLoop within 0.1mm deduplicates cleanly
  const explicitClosed = engine.solvePolygonColumn({
    kind: 'CUSTOM_POLYGON',
    heightMm: 1000,
    thicknessMm: 18,
    closedLoop: true,
    vertices: [
      { xMm: 0, yMm: 0 },
      { xMm: 400, yMm: 0 },
      { xMm: 400, yMm: 400 },
      { xMm: 0, yMm: 400 },
      { xMm: 0.05, yMm: 0 },
    ],
  });
  assert.equal(explicitClosed.status, 'OK');
  assert.equal(explicitClosed.edges.length, 4);

  // Closure gap > 0.1mm -> BLOCKED POLYGON_CLOSURE_ERROR
  const badClosure = engine.solvePolygonColumn({
    kind: 'CUSTOM_POLYGON',
    heightMm: 1000,
    thicknessMm: 18,
    closedLoop: true,
    vertices: [
      { xMm: 0, yMm: 0 },
      { xMm: 400, yMm: 0 },
      { xMm: 400, yMm: 400 },
      { xMm: 1.5, yMm: 0 },
    ],
  });
  assert.equal(badClosure.status, 'BLOCKED');
  assert.equal(badClosure.issues[0].code, 'POLYGON_CLOSURE_ERROR');

  // Self-intersecting bowtie -> BLOCKED POLYGON_SELF_INTERSECTING
  const bowtie = engine.solvePolygonColumn({
    kind: 'CUSTOM_POLYGON',
    heightMm: 1000,
    thicknessMm: 18,
    vertices: [
      { xMm: 0, yMm: 0 },
      { xMm: 400, yMm: 400 },
      { xMm: 400, yMm: 0 },
      { xMm: 0, yMm: 400 },
    ],
  });
  assert.equal(bowtie.status, 'BLOCKED');
  assert.equal(bowtie.issues[0].code, 'POLYGON_SELF_INTERSECTING');

  // Acute spike < 15 deg -> BLOCKED MITER_ANGLE_INFEASIBLE
  const needle = engine.solvePolygonColumn({
    kind: 'CUSTOM_POLYGON',
    heightMm: 1000,
    thicknessMm: 5,
    vertices: [
      { xMm: 0, yMm: 0 },
      { xMm: 1000, yMm: 0 },
      { xMm: 1000, yMm: 100 },
    ],
  });
  assert.equal(needle.status, 'BLOCKED');
  assert.equal(needle.issues[0].code, 'MITER_ANGLE_INFEASIBLE');

  // Inward offset collapsed on narrow concave/thin shape
  const narrow = engine.solvePolygonColumn({
    kind: 'CUSTOM_POLYGON',
    heightMm: 1000,
    thicknessMm: 55,
    vertices: [
      { xMm: 0, yMm: 0 },
      { xMm: 500, yMm: 0 },
      { xMm: 500, yMm: 100 },
      { xMm: 0, yMm: 100 },
    ],
  });
  assert.equal(narrow.status, 'BLOCKED');
  assert.equal(narrow.issues[0].code, 'POLYGON_INWARD_OFFSET_COLLAPSED');
});

test('CUSTOMER_CUTLIST preserves dimensions verbatim and expands 3 columns x 13 parts = 39 pieces', () => {
  const spec = {
    kind: 'COMPOSITE_STRIPS',
    mode: 'CUSTOMER_CUTLIST',
    strips: [
      { id: 'front', widthMm: 900, heightMm: 750, quantity: 1, thicknessMm: 18 },
      { id: 'side', widthMm: 100, heightMm: 750, quantity: 4, thicknessMm: 18 },
      { id: 'inner', widthMm: 100, heightMm: 750, quantity: 4, thicknessMm: 18 },
      { id: 'return', widthMm: 84, heightMm: 750, quantity: 4, thicknessMm: 18 },
    ],
  };

  const res = engine.solveCompositeColumn(spec, { columnCount: 3 });
  assert.equal(res.status, 'OK');
  assert.equal(res.bulkheads.length, 0);
  assert.equal(res.summary.partsPerColumn, 13);
  assert.equal(res.summary.totalComponentPieces, 39);
  assert.equal(res.summary.subAssemblyInstances, 3);
  assert.equal(res.componentPieces.length, 39);
  assert.equal(res.subAssemblies.length, 3);
  assert.equal(res.subAssemblies[0].sheetNestable, false);
  assert.equal(res.subAssemblies[0].materialCostExempt, true);

  // Exact verbatim preservation
  assert.equal(res.bomParts[0].widthMm, 900);
  assert.equal(res.bomParts[0].heightMm, 750);
  assert.equal(res.bomParts[0].thicknessMm, 18);
  assert.equal(res.bomParts[3].widthMm, 84);
});

test('PARAMETRIC_ASSEMBLY joint deductions, closed-loop bulkheads vs open 2-strip no bulkheads', () => {
  // Open 2-strip L-joint -> no bulkheads
  const openRes = engine.solveCompositeColumn({
    kind: 'COMPOSITE_STRIPS',
    mode: 'PARAMETRIC_ASSEMBLY',
    strips: [{ id: 's', widthMm: 400, heightMm: 716, quantity: 2, thicknessMm: 18 }],
    joints: [{
      from: { stripId: 's', occurrence: 0, edge: 'L1' },
      to: { stripId: 's', occurrence: 1, edge: 'L1' },
      kind: 'BUTT',
      angleDeg: 90,
      deductFrom: 'TO',
    }],
  });
  assert.equal(openRes.status, 'OK');
  assert.equal(openRes.isClosedLoop, false);
  assert.equal(openRes.bulkheads.length, 0);
  assert.equal(openRes.bomParts[0].widthMm, 400);
  assert.equal(openRes.bomParts[1].widthMm, 382);

  // Closed 4-sided rectangular column (400 x 300 outer, 18mm walls) -> auto-generates bulkheads
  const closedRes = engine.solveCompositeColumn({
    kind: 'COMPOSITE_STRIPS',
    mode: 'PARAMETRIC_ASSEMBLY',
    heightMm: 1000,
    strips: [
      { id: 'fb', widthMm: 400, heightMm: 1000, quantity: 2, thicknessMm: 18 },
      { id: 'lr', widthMm: 300, heightMm: 1000, quantity: 2, thicknessMm: 18 },
    ],
    joints: [
      { from: { stripId: 'fb', occurrence: 0, edge: 'L1' }, to: { stripId: 'lr', occurrence: 0, edge: 'L1' }, kind: 'BUTT', angleDeg: 90, deductFrom: 'TO' },
      { from: { stripId: 'fb', occurrence: 1, edge: 'L1' }, to: { stripId: 'lr', occurrence: 0, edge: 'L2' }, kind: 'BUTT', angleDeg: 90, deductFrom: 'TO' },
      { from: { stripId: 'fb', occurrence: 1, edge: 'L2' }, to: { stripId: 'lr', occurrence: 1, edge: 'L1' }, kind: 'BUTT', angleDeg: 90, deductFrom: 'TO' },
      { from: { stripId: 'fb', occurrence: 0, edge: 'L2' }, to: { stripId: 'lr', occurrence: 1, edge: 'L2' }, kind: 'BUTT', angleDeg: 90, deductFrom: 'TO' },
    ],
  });
  assert.equal(closedRes.status, 'OK');
  assert.equal(closedRes.isClosedLoop, true);
  assert.equal(closedRes.bomParts.find(p => p.partKey === 'lr#0').widthMm, 264);
  assert.equal(closedRes.bulkheads.length, 3); // z = 0, 500, 1000
  assert.equal(closedRes.bulkheads[0].widthMm, 363); // (400 - 36) - 2*0.5
  assert.equal(closedRes.bulkheads[0].depthMm, 263); // 264 - 2*0.5
  assert.equal(closedRes.bulkheads[0].role, 'HIDDEN_SUBSTRUCTURE');
  assert.equal(closedRes.bulkheads[0].sheetNestable, true);
  assert.equal(closedRes.bulkheads[0].finish, 'RAW');
  assert.equal(closedRes.chainKinematics?.length, 4);
  assert.deepEqual(closedRes.chainKinematics[0].normal3D, { x: 0, y: 0, z: 1 });
  assert.deepEqual(closedRes.chainKinematics[1].normal3D, { x: 1, y: 0, z: 0 });
  assert.deepEqual(closedRes.chainKinematics[2].normal3D, { x: 0, y: 0, z: -1 });
  assert.deepEqual(closedRes.chainKinematics[3].normal3D, { x: -1, y: 0, z: 0 });

  // Non-positive deduction -> BLOCKED JOINT_DEDUCTION_NON_POSITIVE
  const tooThin = engine.solveCompositeColumn({
    kind: 'COMPOSITE_STRIPS',
    mode: 'PARAMETRIC_ASSEMBLY',
    strips: [
      { id: 'a', widthMm: 30, heightMm: 500, quantity: 1, thicknessMm: 20 },
      { id: 'b', widthMm: 100, heightMm: 500, quantity: 2, thicknessMm: 20 },
    ],
    joints: [
      { from: { stripId: 'b', occurrence: 0, edge: 'L1' }, to: { stripId: 'a', occurrence: 0, edge: 'L1' }, kind: 'BUTT', angleDeg: 90, deductFrom: 'TO' },
      { from: { stripId: 'b', occurrence: 1, edge: 'L1' }, to: { stripId: 'a', occurrence: 0, edge: 'L2' }, kind: 'BUTT', angleDeg: 90, deductFrom: 'TO' },
    ],
  });
  assert.equal(tooThin.status, 'BLOCKED');
  assert.equal(tooThin.issues[0].code, 'JOINT_DEDUCTION_NON_POSITIVE');
});

test('solveColumnSpec dispatch and ESM/CJS parity', () => {
  const cjsEngine = require('../dist/cjs/index.js');
  const spec = {
    kind: 'REGULAR',
    heightMm: 2400,
    thicknessMm: 18,
    sideCount: 8,
    diameterMm: 600,
    diameterType: 'INSCRIBED',
  };
  assert.deepEqual(cjsEngine.solveColumnSpec(spec), engine.solveColumnSpec(spec));
});
