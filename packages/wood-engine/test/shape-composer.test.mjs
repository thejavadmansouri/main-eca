import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CABINET_SHAPES_LIBRARY,
  CABINET_SHAPE_CATEGORIES,
  applyVertexFillet,
  compileStudioDraftToOrderPlan,
  computePolyarcBounds,
  computePolyarcMetrics,
  convertShapeDocumentToStudioRow,
  evalPolyarcSegment,
  exportShapeDocumentDxf,
  mirrorPolyarc,
  normalizePolyarc,
  scalePolyarcToBox,
  solveShapeDocument,
  splitPolyarcSegment,
} from '../dist/esm/index.js';

test('CABINET_SHAPES_LIBRARY has exactly 60 valid standard cabinetry shapes', () => {
  assert.equal(CABINET_SHAPES_LIBRARY.length, 60);
  const ids = new Set(CABINET_SHAPES_LIBRARY.map(s => s.id));
  assert.equal(ids.size, 60);

  const validCats = new Set(CABINET_SHAPE_CATEGORIES.filter(c => c.id !== 'ALL').map(c => c.id));
  const forbidden = ['لوبیایی', 'سبدی', 'شبح', 'منفجر', 'ارگانیک', 'هلال ماه'];

  for (const shape of CABINET_SHAPES_LIBRARY) {
    assert.ok(validCats.has(shape.category), `Invalid category for ${shape.id}`);
    assert.ok(shape.defaultWidthMm > 0 && shape.defaultHeightMm > 0);
    for (const term of forbidden) {
      assert.ok(!shape.nameFa.includes(term), `Forbidden term ${term} in ${shape.nameFa}`);
    }
    const scaled = scalePolyarcToBox(shape.geom, shape.defaultWidthMm, shape.defaultHeightMm);
    const bounds = computePolyarcBounds(scaled);
    assert.ok(bounds.widthMm > 10 && bounds.heightMm > 10, `Degenerate bounds for ${shape.id}`);
    const metrics = computePolyarcMetrics(scaled);
    assert.ok(Number.isFinite(metrics.perimeterMm) && metrics.perimeterMm > 20);
  }
});

test('Polyarc geometry math: eval, split, mirror, normalize, vertex fillet', () => {
  const semi = evalPolyarcSegment({ xMm: 0, yMm: 0 }, { xMm: 200, yMm: 0 }, 1);
  assert.equal(semi.isArc, true);
  assert.ok(Math.abs(semi.radiusMm - 100) < 0.01);
  assert.ok(Math.abs(semi.sagittaMm - 100) < 0.01);
  assert.ok(Math.abs(semi.sweepDeg - 180) < 0.01);
  assert.ok(Math.abs(semi.midPt.yMm - 100) < 0.01);

  const line = evalPolyarcSegment({ xMm: 0, yMm: 0 }, { xMm: 100, yMm: 0 }, 0);
  assert.equal(line.isArc, false);
  assert.equal(line.lengthMm, 100);
  assert.equal(line.radiusMm, Infinity);

  const major = evalPolyarcSegment({ xMm: 0, yMm: 0 }, { xMm: 200, yMm: 0 }, 1.6);
  assert.ok(major.sweepDeg > 180);

  const rect = {
    nodes: [
      { xMm: 0, yMm: 0 },
      { xMm: 400, yMm: 0 },
      { xMm: 400, yMm: 300 },
      { xMm: 0, yMm: 300 },
    ],
    segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: 0 }, { bulge: 0 }],
    closed: true,
  };
  const split = splitPolyarcSegment(rect, 0);
  assert.equal(split.nodes.length, 5);
  assert.equal(split.segments.length, 5);

  const filleted = applyVertexFillet(rect, 1, 60, false);
  assert.equal(filleted.nodes.length, 5);
  assert.ok(filleted.segments.some(s => s.bulge < -0.1));

  const concaveFillet = applyVertexFillet(rect, 1, 60, true);
  assert.ok(concaveFillet.segments.some(s => s.bulge > 0.1));

  const mirrored = mirrorPolyarc(filleted, 'H');
  assert.equal(mirrored.nodes.length, filleted.nodes.length);

  const norm = normalizePolyarc(rect);
  assert.ok(Math.abs(norm.widthMm - 400) < 0.5);
  assert.ok(Math.abs(norm.heightMm - 300) < 0.5);
});

test('solveShapeDocument: COFFEE_BAR arch subtraction trims shelves and generates soffit skin', () => {
  const arch = CABINET_SHAPES_LIBRARY.find(s => s.id === 'arch_three_center');
  assert.ok(arch);

  const res = solveShapeDocument({
    id: 'doc-cb',
    titleFa: 'کافی‌بار',
    kind: 'COFFEE_BAR',
    widthMm: 1600,
    depthMm: 450,
    heightMm: 2100,
    fixedOverallWidth: true,
    lockLeftCabinet: false,
    lockRightCabinet: false,
    canvasShapeName: arch.nameFa,
    canvasGeom: scalePolyarcToBox(arch.geom, 1200, 900),
    layers: [
      {
        id: 'l-1',
        nameFa: arch.nameFa,
        op: 'SUBTRACT',
        visible: true,
        locked: false,
        xMm: 0,
        yMm: -200,
        widthMm: 1200,
        heightMm: 900,
        rotDeg: 0,
        depthMode: 'THROUGH',
        skinMethod: '5+3',
        normGeom: arch.geom,
      },
    ],
  });

  assert.ok(res.coffeeBarShelves && res.coffeeBarShelves.length === 3);
  assert.ok(res.coffeeBarShelves.some(s => s.trimmedWidthMm < s.originalWidthMm));
  assert.ok(res.skinBom.length >= 2);
  assert.ok(res.netAreaM2 < res.totalAreaM2);
});

test('solveShapeDocument: ISLAND deep subtract reduces drawer unit depth and blocks DFM', () => {
  const cut = CABINET_SHAPES_LIBRARY.find(s => s.id === 'cab_island_end');
  assert.ok(cut);

  const res = solveShapeDocument({
    id: 'doc-isl',
    titleFa: 'جزیره آشپزخانه',
    kind: 'ISLAND',
    widthMm: 2200,
    depthMm: 900,
    heightMm: 900,
    fixedOverallWidth: true,
    lockLeftCabinet: false,
    lockRightCabinet: false,
    canvasShapeName: cut.nameFa,
    canvasGeom: scalePolyarcToBox(cut.geom, 900, 480),
    layers: [
      {
        id: 'l-1',
        nameFa: cut.nameFa,
        op: 'SUBTRACT',
        visible: true,
        locked: false,
        xMm: 0,
        yMm: -250,
        widthMm: 900,
        heightMm: 520,
        rotDeg: 0,
        depthMode: 'THROUGH',
        skinMethod: '3+3+3',
        normGeom: cut.geom,
      },
    ],
  });

  assert.equal(res.status, 'BLOCKED');
  assert.ok(res.issues.some(i => i.code === 'DRAWER_DEPTH_INSUFFICIENT'));
  assert.ok(res.islandUnits.some(u => u.trimmedDepthMm < u.originalDepthMm));
});

test('solveShapeDocument: HOOD fixedOverallWidth deducts unlocked side cabinets and respects locks', () => {
  const hood = CABINET_SHAPES_LIBRARY.find(s => s.id === 'hood_semi');
  assert.ok(hood);

  const unlocked = solveShapeDocument({
    id: 'doc-hood-1',
    titleFa: 'باکس بالای گاز',
    kind: 'HOOD',
    widthMm: 2100,
    depthMm: 360,
    heightMm: 900,
    fixedOverallWidth: true,
    lockLeftCabinet: false,
    lockRightCabinet: false,
    canvasShapeName: hood.nameFa,
    canvasGeom: scalePolyarcToBox(hood.geom, 1100, 340),
    layers: [
      {
        id: 'l-1',
        nameFa: hood.nameFa,
        op: 'ADD',
        visible: true,
        locked: false,
        xMm: 0,
        yMm: -250,
        widthMm: 1100,
        heightMm: 340,
        rotDeg: 0,
        depthMode: 'THROUGH',
        skinMethod: 'Kerf 16+3',
        normGeom: hood.geom,
      },
    ],
  });
  assert.equal(unlocked.hoodLayout.leftCabinetWidthMm, 500);
  assert.equal(unlocked.hoodLayout.rightCabinetWidthMm, 500);

  const leftLocked = solveShapeDocument({
    id: 'doc-hood-2',
    titleFa: 'باکس بالای گاز',
    kind: 'HOOD',
    widthMm: 2100,
    depthMm: 360,
    heightMm: 900,
    fixedOverallWidth: true,
    lockLeftCabinet: true,
    lockRightCabinet: false,
    canvasShapeName: hood.nameFa,
    canvasGeom: scalePolyarcToBox(hood.geom, 1100, 340),
    layers: [
      {
        id: 'l-1',
        nameFa: hood.nameFa,
        op: 'ADD',
        visible: true,
        locked: false,
        xMm: 0,
        yMm: -250,
        widthMm: 1100,
        heightMm: 340,
        rotDeg: 0,
        depthMode: 'THROUGH',
        skinMethod: 'Kerf 16+3',
        normGeom: hood.geom,
      },
    ],
  });
  assert.equal(leftLocked.hoodLayout.leftCabinetWidthMm, 600);
  assert.equal(leftLocked.hoodLayout.rightCabinetWidthMm, 400);
});

test('exportShapeDocumentDxf emits real LWPOLYLINE with bulge group code 42', () => {
  const arch = CABINET_SHAPES_LIBRARY.find(s => s.id === 'arch_semi');
  const dxf = exportShapeDocumentDxf({
    id: 'doc-dxf',
    titleFa: 'درب قوسی',
    kind: 'SHAPE_CANVAS',
    widthMm: 1100,
    depthMm: 18,
    heightMm: 700,
    fixedOverallWidth: true,
    lockLeftCabinet: false,
    lockRightCabinet: false,
    canvasShapeName: arch.nameFa,
    canvasGeom: scalePolyarcToBox(arch.geom, 1100, 700),
    layers: [],
  });
  assert.ok(dxf.includes('LWPOLYLINE'));
  assert.ok(dxf.includes('\n42\n'));
  assert.ok(dxf.endsWith('EOF'));
});

test('convertShapeDocumentToStudioRow compiles cleanly through compileStudioDraftToOrderPlan', () => {
  const hood = CABINET_SHAPES_LIBRARY.find(s => s.id === 'hood_semi');
  const row = convertShapeDocumentToStudioRow({
    id: 'doc-comp',
    titleFa: 'هلال هود سفارشی',
    kind: 'HOOD',
    widthMm: 2100,
    depthMm: 360,
    heightMm: 900,
    fixedOverallWidth: true,
    lockLeftCabinet: false,
    lockRightCabinet: false,
    canvasShapeName: hood.nameFa,
    canvasGeom: scalePolyarcToBox(hood.geom, 960, 340),
    layers: [
      {
        id: 'l-1',
        nameFa: hood.nameFa,
        op: 'ADD',
        visible: true,
        locked: false,
        xMm: 0,
        yMm: -250,
        widthMm: 960,
        heightMm: 340,
        rotDeg: 0,
        depthMode: 'THROUGH',
        skinMethod: '5+3',
        normGeom: hood.geom,
      },
    ],
  }, { rowId: 'shape-hood-test', rowOrder: 0, thicknessMm: 18 });

  const plan = compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      orderId: 'SHAPE-TEST-1',
      rows: [row],
    },
    { orderId: 'SHAPE-TEST-1' },
  );
  assert.equal(plan.rows.length, 1);
  assert.equal(plan.rows[0].kind, 'CURVE_ARCH');
});
