import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CABINET_SHAPES_LIBRARY,
  CABINET_SHAPE_CATEGORIES,
  applyVertexFillet,
  checkCncExporterSupport,
  compileStudioDraftToOrderPlan,
  computePolyarcBounds,
  computePolyarcMetrics,
  convertShapeDocumentToStudioRow,
  convertStudioRowToShapeDocument,
  evalPolyarcSegment,
  exportShapeDocumentDxf,
  extractShapeDocumentFromStudioRow,
  mirrorPolyarc,
  normalizePolyarc,
  parseStudioDraftSafe,
  scalePolyarcToBox,
  shapeDocumentSpecSchema,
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

const unitRectGeom = () => ({
  nodes: [
    { xMm: -0.5, yMm: -0.5 },
    { xMm: 0.5, yMm: -0.5 },
    { xMm: 0.5, yMm: 0.5 },
    { xMm: -0.5, yMm: 0.5 },
  ],
  segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: 0 }, { bulge: 0 }],
  closed: true,
});

const unitCircleGeom = () => {
  const k = -0.41421356;
  return {
    nodes: [
      { xMm: -0.5, yMm: 0 },
      { xMm: 0, yMm: -0.5 },
      { xMm: 0.5, yMm: 0 },
      { xMm: 0, yMm: 0.5 },
    ],
    segments: [{ bulge: k }, { bulge: k }, { bulge: k }, { bulge: k }],
    closed: true,
  };
};

test('35mm blind hinge pockets preserve diameter, depth, face, layer IDs, and web DFM guards', () => {
  const doc = {
    id: 'door-hinge-doc',
    titleFa: 'درب لولادار ۳۵ میل',
    kind: 'DOOR_PANEL',
    widthMm: 450,
    depthMm: 18,
    heightMm: 720,
    fixedOverallWidth: true,
    lockLeftCabinet: false,
    lockRightCabinet: false,
    canvasShapeName: 'درب ساده',
    canvasGeom: scalePolyarcToBox(unitRectGeom(), 450, 720),
    materialId: 'mdf_walnut_18',
    materialType: 'ام‌دی‌اف گردو ۱۸ میل',
    finish: 'POLYURETHANE',
    layerId: 'design-layer-doors',
    layers: [
      {
        id: 'hinge-cup-top',
        nameFa: 'گازور ۳۵ میل بالا',
        op: 'SUBTRACT',
        visible: true,
        locked: false,
        xMm: -202.5,
        yMm: 260,
        widthMm: 35,
        heightMm: 35,
        rotDeg: 0,
        depthMode: 'BLIND',
        blindDepthMm: 12.5,
        skinMethod: '5+3',
        normGeom: unitCircleGeom(),
        face: 'BACK',
      },
      {
        id: 'hinge-cup-bot',
        nameFa: 'گازور ۳۵ میل پایین',
        op: 'SUBTRACT',
        visible: true,
        locked: false,
        xMm: -202.5,
        yMm: -260,
        widthMm: 35,
        heightMm: 35,
        rotDeg: 0,
        depthMode: 'BLIND',
        blindDepthMm: 12.5,
        skinMethod: '5+3',
        normGeom: unitCircleGeom(),
        face: 'BACK',
      },
    ],
  };

  const row = convertShapeDocumentToStudioRow(doc, { rowId: 'door-hinge-row' });
  assert.equal(row.kind, 'FLAT_PANEL');
  assert.equal(row.layerId, 'design-layer-doors');
  assert.equal(row.spec.widthMm, 450);
  assert.equal(row.spec.heightMm, 720);
  assert.equal(row.spec.thicknessMm, 18);
  assert.equal(row.spec.materialId, 'mdf_walnut_18');
  assert.equal(row.spec.materialType, 'ام‌دی‌اف گردو ۱۸ میل');
  assert.equal(row.spec.finish, 'POLYURETHANE');

  const feats = row.spec.surface.faceFeatures;
  assert.equal(feats.length, 2);
  assert.equal(feats[0].id, 'hinge-cup-top');
  assert.equal(feats[0].kind, 'CIRCULAR_HOLE');
  assert.equal(feats[0].diameterMm, 35);
  assert.equal(feats[0].through, false);
  assert.equal(feats[0].depthMm, 12.5);
  assert.equal(feats[0].face, 'BACK');
  assert.equal(feats[0].xMm, 22.5);
  assert.equal(feats[0].yMm, 620);

  const plan = compileStudioDraftToOrderPlan(
    { draftVersion: 2, orderId: 'ORD-HINGE-35', rows: [row] },
    { orderId: 'ORD-HINGE-35' },
  );
  assert.notEqual(plan.dfm.status, 'BLOCKED');
  const bomItem = plan.rows[0].bomItems.find(b => b.partKey === 'panel');
  assert.ok(bomItem);
  assert.equal(bomItem.requiresCnc, true);
  assert.equal(bomItem.materialId, 'mdf_walnut_18');
  const holeOps = bomItem.cncOps.filter(op => op.type === 'CIRCULAR_HOLE');
  assert.equal(holeOps.length, 2);
  assert.equal(holeOps[0].opId, 'hinge-cup-top');
  assert.equal(holeOps[0].diameterMm, 35);
  assert.equal(holeOps[0].depthMm, 12.5);
  assert.equal(holeOps[0].through, false);
  assert.equal(plan.rows[0].cncCrossSectionMetrics[0].remainingWebMm, 5.5);
  assert.equal(checkCncExporterSupport(bomItem.cncOps, []).exportable, true);

  // Over-deep 35mm hinge pocket (15.5mm in 18mm board => 2.5mm web < 4mm) must BLOCK
  const tooDeepRow = convertShapeDocumentToStudioRow({
    ...doc,
    layers: [{ ...doc.layers[0], blindDepthMm: 15.5 }],
  });
  const blockedPlan = compileStudioDraftToOrderPlan(
    { draftVersion: 2, orderId: 'ORD-HINGE-DEEP', rows: [tooDeepRow] },
    { orderId: 'ORD-HINGE-DEEP' },
  );
  assert.equal(blockedPlan.dfm.status, 'BLOCKED');
  assert.ok(blockedPlan.dfm.issues.some(i => i.code === 'REMAINING_WEB_BELOW_MIN'));
});

test('rotated cuts (45deg, 30deg arch, 90deg) compile accurately into CNC features without loss', () => {
  const arch = CABINET_SHAPES_LIBRARY.find(s => s.id === 'arch_semi');
  assert.ok(arch);

  const doc = {
    id: 'rotated-cuts-doc',
    titleFa: 'پانل برش زاویه‌دار',
    kind: 'DOOR_PANEL',
    widthMm: 700,
    depthMm: 22,
    heightMm: 1000,
    fixedOverallWidth: true,
    lockLeftCabinet: false,
    lockRightCabinet: false,
    canvasShapeName: 'پنل ساده',
    canvasGeom: scalePolyarcToBox(unitRectGeom(), 700, 1000),
    layers: [
      {
        id: 'cut-rot-45',
        nameFa: 'برش مستطیل ۴۵ درجه',
        op: 'SUBTRACT',
        visible: true,
        locked: false,
        xMm: 0,
        yMm: 200,
        widthMm: 200,
        heightMm: 80,
        rotDeg: 45,
        depthMode: 'THROUGH',
        skinMethod: '5+3',
        normGeom: unitRectGeom(),
      },
      {
        id: 'pocket-arch-30',
        nameFa: 'شیار طاق ۳۰ درجه',
        op: 'SUBTRACT',
        visible: true,
        locked: true,
        xMm: 0,
        yMm: -200,
        widthMm: 220,
        heightMm: 140,
        rotDeg: 30,
        depthMode: 'BLIND',
        blindDepthMm: 8,
        skinMethod: '5+3',
        normGeom: arch.geom,
      },
      {
        id: 'cut-rot-90',
        nameFa: 'برش عمودی ۹۰ درجه',
        op: 'SUBTRACT',
        visible: true,
        locked: false,
        xMm: 200,
        yMm: 0,
        widthMm: 180,
        heightMm: 60,
        rotDeg: 90,
        depthMode: 'THROUGH',
        skinMethod: '5+3',
        normGeom: unitRectGeom(),
      },
    ],
  };

  const row = convertShapeDocumentToStudioRow(doc);
  const feats = row.spec.surface.faceFeatures;
  assert.equal(feats.length, 3);

  const f45 = feats.find(f => f.id === 'cut-rot-45');
  assert.equal(f45.kind, 'CUSTOM_POLYGON');
  assert.equal(f45.through, true);
  assert.equal(f45.vertices.length, 4);
  // First vertex of unitRectGeom (-100, -40) rotated +45deg around (0, 200) shifted by (+350, +500):
  // x' = -100*cos45 - (-40)*sin45 = -42.426 => +350 = 307.574
  // y' = -100*sin45 + (-40)*cos45 = -98.995 => +200+500 = 601.005
  assert.ok(Math.abs(f45.vertices[0].xMm - 307.574) < 0.05);
  assert.ok(Math.abs(f45.vertices[0].yMm - 601.005) < 0.05);

  const f30 = feats.find(f => f.id === 'pocket-arch-30');
  assert.equal(f30.kind, 'CUSTOM_POLYGON');
  assert.equal(f30.through, false);
  assert.equal(f30.depthMm, 8);
  assert.equal(f30.locked, true);
  assert.ok(f30.vertices.length > 6);

  const f90 = feats.find(f => f.id === 'cut-rot-90');
  assert.equal(f90.kind, 'RECT_CUTOUT');
  assert.equal(f90.widthMm, 60);
  assert.equal(f90.heightMm, 180);

  const plan = compileStudioDraftToOrderPlan(
    { draftVersion: 2, orderId: 'ORD-ROT-CUTS', rows: [row] },
    { orderId: 'ORD-ROT-CUTS' },
  );
  assert.notEqual(plan.dfm.status, 'BLOCKED');
  const bomItem = plan.rows[0].bomItems.find(b => b.partKey === 'panel');
  assert.ok(bomItem.cncOps.some(op => op.opId === 'cut-rot-45' && op.type === 'CUSTOM_POLYGON'));
  assert.ok(bomItem.cncOps.some(op => op.opId === 'pocket-arch-30' && op.type === 'CUSTOM_POLYGON' && op.depthMm === 8));
  assert.ok(bomItem.cncOps.some(op => op.opId === 'cut-rot-90' && op.type === 'RECT_CUTOUT'));
});

test('ADD, SUBTRACT, FRAME, INTERSECT, INDEPENDENT, SHAPE_CANVAS & materials compile and round-trip losslessly on save/reload', () => {
  const arch = CABINET_SHAPES_LIBRARY.find(s => s.id === 'arch_pointed');
  assert.ok(arch);

  const doc = {
    id: 'panel-all-ops',
    titleFa: 'درب ترکیبی کامل',
    kind: 'DOOR_PANEL',
    widthMm: 600,
    depthMm: 18,
    heightMm: 900,
    fixedOverallWidth: true,
    lockLeftCabinet: false,
    lockRightCabinet: false,
    canvasShapeName: 'درب ترکیبی',
    canvasGeom: scalePolyarcToBox(unitRectGeom(), 600, 900),
    materialId: 'mdf_oak_18',
    materialType: 'ام‌دی‌اف بلوط ۱۸ میل',
    finish: 'NATURAL_VENEER_FLAT',
    role: 'VISIBLE_FACADE',
    productCategory: 'DOOR',
    layerId: 'layer-facades',
    layers: [
      {
        id: 'lyr-hinge-35',
        nameFa: 'جای لولا ۳۵',
        op: 'SUBTRACT',
        visible: true,
        locked: false,
        xMm: -277.5,
        yMm: 340,
        widthMm: 35,
        heightMm: 35,
        rotDeg: 0,
        depthMode: 'BLIND',
        blindDepthMm: 12.5,
        skinMethod: '5+3',
        normGeom: unitCircleGeom(),
        face: 'BACK',
      },
      {
        id: 'lyr-frame-glass',
        nameFa: 'قاب شیشه خور',
        op: 'FRAME',
        visible: true,
        locked: false,
        xMm: 0,
        yMm: -120,
        widthMm: 300,
        heightMm: 360,
        rotDeg: 0,
        depthMode: 'THROUGH',
        skinMethod: '5+3',
        normGeom: unitRectGeom(),
      },
      {
        id: 'lyr-add-pad',
        nameFa: 'پد برجسته مورب',
        op: 'ADD',
        visible: true,
        locked: false,
        xMm: 0,
        yMm: 240,
        widthMm: 220,
        heightMm: 110,
        rotDeg: 15,
        depthMode: 'BLIND',
        blindDepthMm: 12,
        skinMethod: '5+3',
        normGeom: unitRectGeom(),
        materialId: 'mdf_gold_12',
        materialType: 'ام‌دی‌اف طلایی ۱۲ میل',
      },
      {
        id: 'lyr-intersect-arch',
        nameFa: 'اشتراک قوس',
        op: 'INTERSECT',
        visible: false,
        locked: true,
        xMm: 0,
        yMm: 0,
        widthMm: 400,
        heightMm: 500,
        rotDeg: 12,
        depthMode: 'THROUGH',
        skinMethod: '3+3+3',
        normGeom: arch.geom,
      },
      {
        id: 'lyr-indep-trim',
        nameFa: 'قطعه مستقل',
        op: 'INDEPENDENT',
        visible: true,
        locked: false,
        xMm: 50,
        yMm: -50,
        widthMm: 120,
        heightMm: 80,
        rotDeg: 5,
        depthMode: 'BLIND',
        blindDepthMm: 6,
        skinMethod: 'Kerf 16+3',
        normGeom: arch.geom,
      },
    ],
  };

  const row = convertShapeDocumentToStudioRow(doc, { rowId: 'row-all-ops', rowOrder: 2 });
  const draft = {
    draftVersion: 2,
    orderId: 'ORD-SAVE-RELOAD',
    rows: [row],
  };

  // Simulate full JSON save & reload persistence cycle
  const savedJson = JSON.stringify(draft);
  const reloadedRes = parseStudioDraftSafe(JSON.parse(savedJson));
  assert.equal(reloadedRes.ok, true);

  const reloadedRow = reloadedRes.draft.rows[0];
  const restoredDoc = convertStudioRowToShapeDocument(reloadedRow);
  assert.deepEqual(restoredDoc, doc);

  const plan = compileStudioDraftToOrderPlan(reloadedRes.draft, { orderId: 'ORD-SAVE-RELOAD' });
  assert.notEqual(plan.dfm.status, 'BLOCKED');
  const bom = plan.rows[0].bomItems;
  const mainPanel = bom.find(b => b.partKey === 'panel');
  const glassInfill = bom.find(b => b.partKey === 'glass-glass-lyr-frame-glass');
  const addPad = bom.find(b => b.partKey === 'pos-pad-lyr-add-pad');
  assert.ok(mainPanel && glassInfill && addPad);
  assert.equal(mainPanel.materialId, 'mdf_oak_18');
  assert.equal(mainPanel.thicknessMm, 18);
  assert.equal(glassInfill.finishedDims.widthMm, 296);
  assert.equal(glassInfill.finishedDims.heightMm, 356);
  assert.equal(addPad.materialId, 'mdf_gold_12');
  assert.equal(addPad.thicknessMm, 12);
  assert.equal(addPad.finishedDims.widthMm, 220);
  assert.equal(addPad.finishedDims.heightMm, 110);

  // SHAPE_CANVAS non-rectangular panel preserves thickness & bulges across save/reload
  const semi = CABINET_SHAPES_LIBRARY.find(s => s.id === 'arch_semi');
  const canvasDoc = shapeDocumentSpecSchema.parse({
    id: 'shape-canvas-panel',
    titleFa: 'درب طاق‌دار بوم',
    kind: 'SHAPE_CANVAS',
    widthMm: 1400,
    depthMm: 25,
    heightMm: 900,
    canvasShapeName: semi.nameFa,
    canvasGeom: scalePolyarcToBox(semi.geom, 750, 520),
    layers: [],
  });
  const canvasRow = convertShapeDocumentToStudioRow(canvasDoc);
  assert.equal(canvasRow.kind, 'FLAT_PANEL');
  assert.equal(canvasRow.spec.thicknessMm, 25);
  assert.equal(canvasRow.spec.requiresCnc, true);
  assert.deepEqual(convertStudioRowToShapeDocument(JSON.parse(JSON.stringify(canvasRow))), canvasDoc);

  // StudioRow edits sync back into ShapeDocumentSpec while keeping untouched layers lossless
  const editedRow = JSON.parse(JSON.stringify(reloadedRow));
  editedRow.label = 'درب ویرایش‌شده';
  editedRow.spec.widthMm = 650;
  editedRow.spec.materialId = 'mdf_matte_white';
  editedRow.spec.surface.faceFeatures.push({
    id: 'added-hole-35',
    kind: 'CIRCULAR_HOLE',
    refEdgeX: 'LEFT',
    refEdgeY: 'BOTTOM',
    xMm: 325,
    yMm: 450,
    diameterMm: 35,
    face: 'FRONT',
    through: false,
    depthMm: 12,
  });
  const syncedDoc = convertStudioRowToShapeDocument(editedRow);
  assert.equal(syncedDoc.titleFa, 'درب ویرایش‌شده');
  assert.equal(syncedDoc.widthMm, 650);
  assert.equal(syncedDoc.materialId, 'mdf_matte_white');
  assert.ok(syncedDoc.layers.some(l => l.id === 'added-hole-35' && l.widthMm === 35 && l.blindDepthMm === 12));
  assert.deepEqual(syncedDoc.layers.find(l => l.id === 'lyr-intersect-arch'), doc.layers[3]);
});

test('backward compatibility: legacy StudioRows without shapeDocument reconstruct and compile cleanly', () => {
  const legacyRow = {
    studioRowId: 'legacy-door-1',
    rowOrder: 0,
    label: 'درب قدیمی',
    quantity: 1,
    kind: 'FLAT_PANEL',
    layerId: 'legacy-layer-1',
    spec: {
      productCategory: 'DOOR',
      partName: 'درب قدیمی',
      widthMm: 500,
      heightMm: 800,
      thicknessMm: 18,
      materialId: 'mdf_white_18',
      materialType: 'ام‌دی‌اف سفید ۱۸ میل',
      surface: {
        faceFeatures: [
          {
            id: 'leg-hinge-35',
            kind: 'CIRCULAR_HOLE',
            refEdgeX: 'LEFT',
            refEdgeY: 'BOTTOM',
            xMm: 22.5,
            yMm: 100,
            diameterMm: 35,
            face: 'BACK',
            through: false,
            depthMm: 12.5,
            label: 'لولا ۳۵',
          },
          {
            id: 'leg-win-1',
            kind: 'WINDOW_OPENING',
            refEdgeX: 'LEFT',
            refEdgeY: 'BOTTOM',
            xMm: 100,
            yMm: 200,
            centered: false,
            widthMm: 300,
            heightMm: 400,
            cornerRadiusMm: 10,
            face: 'FRONT',
            through: true,
          },
        ],
        positiveVolumes: [
          {
            id: 'leg-pad-1',
            kind: 'RAISED_PAD',
            refEdgeX: 'LEFT',
            refEdgeY: 'BOTTOM',
            xMm: 250,
            yMm: 700,
            centered: true,
            widthMm: 200,
            heightMm: 80,
            thicknessMm: 16,
            cornerRadiusMm: 0,
            face: 'FRONT',
            mountMethod: 'GLUE_PRESS',
          },
        ],
      },
    },
  };

  assert.equal(extractShapeDocumentFromStudioRow(legacyRow), null);

  const parsedDraft = parseStudioDraftSafe({
    draftVersion: 2,
    orderId: 'ORD-LEGACY-1',
    rows: [legacyRow],
  });
  assert.equal(parsedDraft.ok, true);

  const reconstructed = convertStudioRowToShapeDocument(parsedDraft.draft.rows[0]);
  shapeDocumentSpecSchema.parse(reconstructed);
  assert.equal(reconstructed.widthMm, 500);
  assert.equal(reconstructed.heightMm, 800);
  assert.equal(reconstructed.depthMm, 18);
  assert.equal(reconstructed.materialId, 'mdf_white_18');
  assert.equal(reconstructed.layerId, 'legacy-layer-1');
  assert.equal(reconstructed.layers.length, 3);
  assert.deepEqual(
    reconstructed.layers.map(l => ({ id: l.id, op: l.op, depthMode: l.depthMode })),
    [
      { id: 'leg-hinge-35', op: 'SUBTRACT', depthMode: 'BLIND' },
      { id: 'leg-win-1', op: 'FRAME', depthMode: 'THROUGH' },
      { id: 'leg-pad-1', op: 'ADD', depthMode: 'BLIND' },
    ],
  );

  const plan = compileStudioDraftToOrderPlan(parsedDraft.draft, { orderId: 'ORD-LEGACY-1' });
  assert.notEqual(plan.dfm.status, 'BLOCKED');
  assert.equal(plan.rows[0].bomItems.length, 2);

  // Re-converting reconstructed ShapeDocumentSpec preserves features and materials
  const roundTrippedLegacy = convertShapeDocumentToStudioRow(reconstructed);
  assert.equal(roundTrippedLegacy.spec.materialId, 'mdf_white_18');
  assert.equal(roundTrippedLegacy.layerId, 'legacy-layer-1');
  assert.equal(roundTrippedLegacy.spec.surface.faceFeatures.length, 2);
  assert.equal(roundTrippedLegacy.spec.surface.positiveVolumes.length, 1);
});

