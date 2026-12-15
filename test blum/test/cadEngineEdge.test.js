import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WALL_THICKNESS_MM,
  WALL_BACK_INNER_Y_MM,
  freeWallPolygon,
} from '../src/utils/roomGeometry.js';
import { computeKitchenLayout } from '../src/utils/kitchenLayoutEngine.js';
import {
  CAD_MIN_RADIUS_MM,
  MIN_CIRCLE_RADIUS_MM,
  applyGripDrag,
  buildCadBlueprintDxfString,
  cadEntityToKitchenUnit,
  computeEntityMetrics,
  computeThreePointArc,
  dist2D,
  elevToWorld,
  extractSnapTargets,
  extractWallElevationSnapTargets,
  findBestSnapPoint,
  offsetCadEntity,
  parseCadCommandOrValue,
  rotateCadEntity90,
  syncCadDraftedCncOps,
  worldToElev,
} from '../src/utils/cadDraftingEngine.js';

function parseDxfEntities(dxfText) {
  const lines = dxfText.split('\n');
  const entitiesStart = lines.indexOf('ENTITIES');
  assert.ok(entitiesStart >= 0, 'DXF must contain ENTITIES section');
  const entities = [];
  let cur = null;
  for (let i = entitiesStart + 1; i < lines.length - 1; i += 2) {
    const code = lines[i].trim();
    const val = lines[i + 1].trim();
    if (code === '0') {
      if (cur) entities.push(cur);
      if (val === 'ENDSEC' || val === 'EOF') break;
      cur = { type: val, pairs: [] };
    } else if (cur) {
      cur.pairs.push([code, val]);
    }
  }
  return entities;
}

function dxfVal(ent, code) {
  const pair = ent.pairs.find(([c]) => c === String(code));
  return pair ? pair[1] : undefined;
}

function dxfAllVals(ent, code) {
  return ent.pairs.filter(([c]) => c === String(code)).map(([, v]) => Number(v));
}

/* ─── Bug 9: Wall default thickness uses WALL_THICKNESS_MM (40mm) ─── */

test('Bug 9: computeEntityMetrics و free wall DXF از WALL_THICKNESS_MM (40mm) استفاده می‌کنند', () => {
  assert.equal(WALL_THICKNESS_MM, 40);
  const wall = { id: 'w1', type: 'wall', x1: 0, y1: 0, x2: 1000, y2: 0, layer: 'walls' };
  const m = computeEntityMetrics(wall);
  assert.equal(m.lengthMm, 1000);
  // 1000mm * 40mm / 1e6 = 0.04 m2 (NOT 0.14 m2 from old 140mm default)
  assert.equal(m.areaM2, 0.04);

  const thickWall = { ...wall, thicknessMm: 200 };
  assert.equal(computeEntityMetrics(thickWall).areaM2, 0.2);
});

/* ─── Bug 8: Circle min radius, hole-vs-part rule, 32-pt contour & real centerY ─── */

test('Bug 8: ثابت CAD_MIN_RADIUS_MM = 1 در applyGripDrag و offsetCadEntity اعمال می‌شود', () => {
  assert.equal(CAD_MIN_RADIUS_MM, 1);
  assert.equal(MIN_CIRCLE_RADIUS_MM, 1);

  const circle = { id: 'c1', type: 'circle', cx: 100, cy: 100, r: 50, layer: 'OUTLINE' };
  const dragged = applyGripDrag(circle, 1, { x: 100.2, y: 100 });
  assert.equal(dragged.r, 1);

  const draggedCenter = applyGripDrag(circle, 0, { x: 250, y: 300 });
  assert.equal(draggedCenter.cx, 250);
  assert.equal(draggedCenter.cy, 300);

  const smallCircle = { id: 'c2', type: 'circle', cx: 0, cy: 0, r: 5, layer: 'OUTLINE' };
  assert.equal(offsetCadEntity(smallCircle, 4.5, { x: 0, y: 0 }), null);
  const offsetOk = offsetCadEntity(smallCircle, 4, { x: 0, y: 0 });
  assert.equal(offsetOk.r, 1);
});

test('Bug 8: syncCadDraftedCncOps دایره r<=25 را فقط وقتی داخل قطعه است سوراخ CNC وگرنه قطعه برش در نظر می‌گیرد', () => {
  const panel = { id: 'p1', type: 'rect', x: 0, y: 0, width: 600, height: 800, layer: 'OUTLINE' };
  const holeInsideOutline = { id: 'h1', type: 'circle', cx: 100, cy: 100, r: 17.5, layer: 'OUTLINE' };
  const holeInsideDrill = { id: 'h2', type: 'circle', cx: 200, cy: 100, r: 5, layer: 'DRILL_35' };
  const standaloneSmall = { id: 's1', type: 'circle', cx: 1200, cy: 100, r: 20, layer: 'OUTLINE' };
  const standaloneDrill = { id: 's2', type: 'circle', cx: 1500, cy: 100, r: 17.5, layer: 'DRILL_35' };
  const bigCircleInside = { id: 'b1', type: 'circle', cx: 350, cy: 400, r: 30, layer: 'OUTLINE' };

  const parts = syncCadDraftedCncOps([
    panel,
    holeInsideOutline,
    holeInsideDrill,
    standaloneSmall,
    standaloneDrill,
    bigCircleInside,
  ]);

  const panelPart = parts.find((p) => p.entityId === 'p1');
  assert.ok(panelPart, 'مستطیل اصلی باید در قطعات باشد');
  assert.equal(panelPart.holes.length, 2, 'هر دو دایره r<=25 داخل مستطیل باید سوراخ CNC شوند');
  assert.equal(panelPart.hasCNC, true);

  assert.equal(parts.find((p) => p.entityId === 'h1'), undefined, 'سوراخ داخلی نباید قطعه مستقل شود');
  assert.equal(parts.find((p) => p.entityId === 'h2'), undefined, 'سوراخ DRILL_35 داخلی نباید قطعه مستقل شود');

  const smallPart1 = parts.find((p) => p.entityId === 's1');
  assert.ok(smallPart1, 'دایره کوچک مستقل (r<=25) باید به‌عنوان قطعه برش حفظ شود');
  assert.equal(smallPart1.width, 40);
  assert.equal(smallPart1.length, 40);
  assert.ok(smallPart1.contour.length >= 32);

  const smallPart2 = parts.find((p) => p.entityId === 's2');
  assert.ok(smallPart2, 'دایره کوچک مستقل روی DRILL_35 بدون قطعه میزبان باید قطعه برش باشد');
  assert.equal(smallPart2.width, 35);

  const bigPart = parts.find((p) => p.entityId === 'b1');
  assert.ok(bigPart, 'دایره با r>25 باید قطعه مستقل بماند و سوراخ نشود');

  // Circle-in-circle: r <= 25 inside a r > 25 circle counts as a hole; corner outside radius does NOT
  const disc = { id: 'd1', type: 'circle', cx: 500, cy: 500, r: 100, layer: 'OUTLINE' };
  const centerHole = { id: 'ch1', type: 'circle', cx: 500, cy: 500, r: 15, layer: 'OUTLINE' };
  const cornerOutside = { id: 'co1', type: 'circle', cx: 590, cy: 590, r: 8, layer: 'OUTLINE' };
  const discParts = syncCadDraftedCncOps([disc, centerHole, cornerOutside]);
  const discRes = discParts.find((p) => p.entityId === 'd1');
  assert.equal(discRes.holes.length, 1);
  assert.equal(discRes.holes[0].id, 'ch1');
  assert.ok(discParts.find((p) => p.entityId === 'co1'), 'دایره خارج از شعاع دایره میزبان نباید سوراخ آن شود');
});

test('Bug 8: cadEntityToKitchenUnit برای دایره حداقل ۳۲ نقطه دارد و centerY واقعی را حفظ می‌کند', () => {
  const smallCircle = { id: 'c_small', type: 'circle', cx: 150, cy: 120, r: 10 };
  const unitSmall = cadEntityToKitchenUnit(smallCircle);
  assert.ok(unitSmall.curvedConfig.freeformPoints.length >= 32, 'باید حداقل ۳۲ نقطه در کانتور دایره باشد');
  assert.equal(unitSmall.planX, 150);
  assert.equal(unitSmall.planY, 120, 'planY نباید به >= 600 اجبار شود');

  const negCircle = { id: 'c_neg', type: 'circle', cx: -300, cy: -50, r: 400 };
  const unitNeg = cadEntityToKitchenUnit(negCircle);
  assert.ok(unitNeg.curvedConfig.freeformPoints.length >= 32);
  assert.equal(unitNeg.planX, -300);
  assert.equal(unitNeg.planY, -50);
});

/* ─── Bugs 11 & 12: DXF ARC, Free Wall closed LWPOLYLINE, Columns & Openings from 1a .rect ─── */

test('Bugs 11 & 12: خروجی DXF شامل ARC واقعی، دیوار آزاد با LWPOLYLINE بسته (ضخامت ۴۰mm) و ستون/بازشوی دقیق 1a است', () => {
  const freeWall = { id: 'fw1', type: 'wall', x1: 0, y1: 500, x2: 1000, y2: 500, layer: 'walls' };
  const arcCcw = { id: 'a1', type: 'arc', x1: 100, y1: 0, mx: 0, my: 100, x2: -100, y2: 0, layer: 'curves' };
  const arcCw = { id: 'a2', type: 'arc', x1: 100, y1: 0, mx: 0, my: -100, x2: -100, y2: 0, layer: 'curves' };
  const arcCollinear = { id: 'a3', type: 'arc', x1: 0, y1: 0, mx: 50, my: 0, x2: 100, y2: 0, layer: 'curves' };

  const room = {
    shape: 'l_shape',
    backWallMm: 4000,
    leftWallMm: 3000,
    columns: [{ id: 'col1', wallSide: 'back', offsetMm: 3800, widthMm: 350, depthMm: 300, label: 'COL-CLAMP' }],
    openings: [{ id: 'op1', kind: 'window', wallSide: 'left', offsetMm: 500, widthMm: 1200 }],
  };
  const layout = computeKitchenLayout([], room);
  const dxf = buildCadBlueprintDxfString([freeWall, arcCcw, arcCw, arcCollinear], [], room);
  const entities = parseDxfEntities(dxf);

  // Bug 11: Real ARC entities exported with correct center, radius & CCW angles
  const arcs = entities.filter((e) => e.type === 'ARC');
  assert.equal(arcs.length, 2, 'دو کمان غیرهم‌خط باید به‌صورت ARC واقعی صادر شوند');
  assert.ok(Math.abs(Number(dxfVal(arcs[0], 10)) - 0) < 1e-6);
  assert.ok(Math.abs(Number(dxfVal(arcs[0], 20)) - 0) < 1e-6);
  assert.ok(Math.abs(Number(dxfVal(arcs[0], 40)) - 100) < 1e-6);
  assert.ok(Math.abs(Number(dxfVal(arcs[0], 50)) - 180) < 1e-6);
  assert.ok(Math.abs(Number(dxfVal(arcs[0], 51)) - 0) < 1e-6);
  assert.ok(Math.abs(Number(dxfVal(arcs[1], 50)) - 0) < 1e-6);
  assert.ok(Math.abs(Number(dxfVal(arcs[1], 51)) - 180) < 1e-6);

  // Collinear arc falls back to LINE on CAD_CURVES
  const curveLines = entities.filter((e) => e.type === 'LINE' && dxfVal(e, 8) === 'CAD_CURVES');
  assert.equal(curveLines.length, 1);

  // Bug 12: Free wall exported as closed LWPOLYLINE of freeWallPolygon (4 vertices, thickness=40mm)
  const expectedPoly = freeWallPolygon(freeWall);
  assert.equal(expectedPoly.length, 4);
  const wallPolys = entities.filter((e) => e.type === 'LWPOLYLINE' && dxfVal(e, 8) === 'CAD_WALLS');
  const freeWallDxf = wallPolys.find((p) => {
    const ys = dxfAllVals(p, 20);
    return ys.some((y) => Math.abs(y - (-480)) < 1e-6) && ys.some((y) => Math.abs(y - (-520)) < 1e-6);
  });
  assert.ok(freeWallDxf, 'دیوار آزاد باید به‌صورت LWPOLYLINE بسته با ضخامت ۴۰mm (y: 480..520) صادر شود');
  assert.equal(dxfVal(freeWallDxf, 70), '1');
  assert.equal(dxfVal(freeWallDxf, 90), '4');

  // Columns & openings match 1a computed .rect exactly
  const colRect = layout.room.columns[0].rect;
  const colPoly = entities.find((e) => e.type === 'LWPOLYLINE' && dxfVal(e, 8) === 'CAD_COLUMNS');
  assert.ok(colPoly);
  assert.deepEqual(dxfAllVals(colPoly, 10), [
    colRect.x,
    colRect.x + colRect.width,
    colRect.x + colRect.width,
    colRect.x,
  ]);
  assert.deepEqual(dxfAllVals(colPoly, 20), [
    -colRect.y,
    -colRect.y,
    -(colRect.y + colRect.height),
    -(colRect.y + colRect.height),
  ]);

  const opRect = layout.room.openings[0].rect;
  const opPoly = entities.find((e) => e.type === 'LWPOLYLINE' && dxfVal(e, 8) === 'CAD_OPENINGS');
  assert.ok(opPoly);
  assert.deepEqual(dxfAllVals(opPoly, 10), [
    opRect.x,
    opRect.x + opRect.width,
    opRect.x + opRect.width,
    opRect.x,
  ]);
  assert.deepEqual(dxfAllVals(opPoly, 20), [
    -opRect.y,
    -opRect.y,
    -(opRect.y + opRect.height),
    -(opRect.y + opRect.height),
  ]);
});

/* ─── Bug 14: rotateCadEntity90 for arc (true arc center) & circle (no-op) ─── */

test('Bug 14: rotateCadEntity90 کمان را حول مرکز واقعی قوس می‌چرخاند و دایره را بدون تغییر برمی‌گرداند', () => {
  // Quarter-circle centered at (0, 0) with r = 100 (midpoint of endpoints is (50, 50) != (0, 0))
  const quarterArc = {
    id: 'arc1',
    type: 'arc',
    x1: 100,
    y1: 0,
    mx: 100 * Math.SQRT1_2,
    my: 100 * Math.SQRT1_2,
    x2: 0,
    y2: 100,
  };
  const rotated = rotateCadEntity90(quarterArc);
  assert.ok(Math.abs(rotated.x1 - 0) < 1e-6);
  assert.ok(Math.abs(rotated.y1 - 100) < 1e-6);
  assert.ok(Math.abs(rotated.mx - (-100 * Math.SQRT1_2)) < 1e-6);
  assert.ok(Math.abs(rotated.my - (100 * Math.SQRT1_2)) < 1e-6);
  assert.ok(Math.abs(rotated.x2 - (-100)) < 1e-6);
  assert.ok(Math.abs(rotated.y2 - 0) < 1e-6);

  const rotatedInfo = computeThreePointArc(
    { x: rotated.x1, y: rotated.y1 },
    { x: rotated.mx, y: rotated.my },
    { x: rotated.x2, y: rotated.y2 },
  );
  assert.ok(Math.abs(rotatedInfo.cx) < 1e-6, 'مرکز واقعی کمان باید روی (0,0) ثابت بماند');
  assert.ok(Math.abs(rotatedInfo.cy) < 1e-6);
  assert.ok(Math.abs(rotatedInfo.r - 100) < 1e-6);

  const circle = { id: 'c1', type: 'circle', cx: 250, cy: -120, r: 80 };
  const rotCircle = rotateCadEntity90(circle);
  assert.deepEqual(rotCircle, circle);
  assert.notEqual(rotCircle, circle, 'دایره باید کپی تمیز بدون جهش برگرداند');
});

/* ─── Bug 15: extractSnapTargets has no 48-segment cap and includes column/opening corners ─── */

test('Bug 15: extractSnapTargets بدون سقف ۴۸ پاره‌خط تقاطع‌ها را پیدا می‌کند و گوشه ستون/بازشو دارد', () => {
  // 55 vertical lines crossed by 2 horizontal lines (57 segments > 48 cap)
  const lines = [];
  for (let i = 0; i < 55; i++) {
    lines.push({ id: `v${i}`, type: 'line', x1: i * 100, y1: -50, x2: i * 100, y2: 250 });
  }
  lines.push({ id: 'h1', type: 'line', x1: -100, y1: 100, x2: 6000, y2: 100 });

  const layout = computeKitchenLayout([], {
    shape: 'l_shape',
    backWallMm: 4000,
    leftWallMm: 3000,
    columns: [{ id: 'col1', wallSide: 'back', offsetMm: 500, widthMm: 300, depthMm: 250 }],
    openings: [{ id: 'op1', kind: 'door', wallSide: 'left', offsetMm: 400, widthMm: 900 }],
  });

  const targets = extractSnapTargets(lines, layout);

  // Intersection at segment #54 (x = 5400, y = 100) must be found (past the old 48-segment cap!)
  const lateInter = targets.find(
    (t) => t.type === 'inter' && Math.abs(t.x - 5400) < 1e-6 && Math.abs(t.y - 100) < 1e-6,
  );
  assert.ok(lateInter, 'تقاطع پاره‌خط ۵۵ام باید در خروجی اسنپ باشد (بدون سقف ۴۸)');

  // All 4 corners of column & opening must exist as endpoint snap targets
  const colRect = layout.room.columns[0].rect;
  const colCorners = [
    [colRect.x, colRect.y],
    [colRect.x + colRect.width, colRect.y],
    [colRect.x + colRect.width, colRect.y + colRect.height],
    [colRect.x, colRect.y + colRect.height],
  ];
  for (const [cx, cy] of colCorners) {
    assert.ok(
      targets.some((t) => t.type === 'end' && Math.abs(t.x - cx) < 1e-6 && Math.abs(t.y - cy) < 1e-6),
      `گوشه ستون (${cx}, ${cy}) باید در اسنپ باشد`,
    );
  }

  const opRect = layout.room.openings[0].rect;
  const opCorners = [
    [opRect.x, opRect.y],
    [opRect.x + opRect.width, opRect.y],
    [opRect.x + opRect.width, opRect.y + opRect.height],
    [opRect.x, opRect.y + opRect.height],
  ];
  for (const [ox, oy] of opCorners) {
    assert.ok(
      targets.some((t) => t.type === 'end' && Math.abs(t.x - ox) < 1e-6 && Math.abs(t.y - oy) < 1e-6),
      `گوشه بازشو (${ox}, ${oy}) باید در اسنپ باشد`,
    );
  }
});

/* ─── Bug 16: parseCadCommandOrValue absolute vs @relative coordinates ─── */

test('Bug 16: parseCadCommandOrValue مختصات 800,560 را مطلق و @800,560 را نسبی به basePt محاسبه می‌کند', () => {
  const basePt = { x: 100, y: 200 };

  assert.deepEqual(
    parseCadCommandOrValue('800,560', { activeTool: 'line', basePt }),
    { kind: 'point', x: 800, y: 560 },
  );
  assert.deepEqual(
    parseCadCommandOrValue('@800,560', { activeTool: 'line', basePt }),
    { kind: 'point', x: 900, y: 760 },
  );
  assert.equal(parseCadCommandOrValue('@800,560', { activeTool: 'line' }), null);

  assert.deepEqual(
    parseCadCommandOrValue('-150,250', { activeTool: 'line', basePt }),
    { kind: 'point', x: -150, y: 250 },
  );
  assert.deepEqual(
    parseCadCommandOrValue('@-50,-20', { activeTool: 'line', basePt }),
    { kind: 'point', x: 50, y: 180 },
  );

  // Persian digits + Persian comma
  assert.deepEqual(
    parseCadCommandOrValue('۸۰۰،۵۶۰', { activeTool: 'line', basePt }),
    { kind: 'point', x: 800, y: 560 },
  );
  assert.deepEqual(
    parseCadCommandOrValue('@۸۰۰،۵۶۰', { activeTool: 'line', basePt }),
    { kind: 'point', x: 900, y: 760 },
  );
});

/* ─── Bug 17: cadEntityToKitchenUnit rect wall detection & gapBeforeMm offset ─── */

test('Bug 17: cadEntityToKitchenUnit برای rect آفست دیوار (gapBeforeMm) و تشخیص دیوار چپ/راست با فاصله ۶۰۰mm را رعایت می‌کند', () => {
  // Small U-shape room (backSpan = 2000 -> half = 1000, so |centerX| < 1200!)
  const room = {
    shape: 'u_shape',
    backWallMm: 2000,
    leftWallMm: 2400,
    rightWallMm: 2400,
  };
  const layout = computeKitchenLayout([], room);

  // Back wall unit offset 450mm from left corner (-1000 + 450 = -550)
  const backRect = { id: 'r_back', type: 'rect', x: -550, y: WALL_BACK_INNER_Y_MM, width: 800, height: 560 };
  const backUnit = cadEntityToKitchenUnit(backRect, 'base_standard', layout);
  assert.equal(backUnit.wallSide, 'back');
  assert.equal(backUnit.width, 800);
  assert.equal(backUnit.depth, 560);
  assert.equal(backUnit.wallOffsetMm, 450);
  assert.equal(backUnit.gapBeforeMm, 450);
  assert.equal(computeKitchenLayout([backUnit], room).floorPlacements[0].offsetFromWallStartMm, 450);

  // Corner back wall unit (x = -1000, y = -320): tie on distance -> stays on back wall
  const cornerRect = { id: 'r_corner', type: 'rect', x: -1000, y: WALL_BACK_INNER_Y_MM, width: 600, height: 560 };
  const cornerUnit = cadEntityToKitchenUnit(cornerRect, 'base_standard', layout);
  assert.equal(cornerUnit.wallSide, 'back');
  assert.equal(cornerUnit.gapBeforeMm, 0);

  // Left wall unit in small room (y = 280 <= 400 and |centerX| = 720 <= 1200 -> old rule failed!)
  // sideFloorStartLeftMm = 320, so gapBeforeMm = 600 - 320 = 280 -> placed at exact offset 600 (y = 280)!
  const leftRect = { id: 'r_left', type: 'rect', x: -1000, y: 280, width: 560, height: 700 };
  const leftUnit = cadEntityToKitchenUnit(leftRect, 'base_standard', layout);
  assert.equal(leftUnit.wallSide, 'left');
  assert.equal(leftUnit.width, 700);
  assert.equal(leftUnit.depth, 560);
  assert.equal(leftUnit.wallOffsetMm, 600);
  assert.equal(leftUnit.gapBeforeMm, 280);
  assert.equal(computeKitchenLayout([leftUnit], room).floorPlacements[0].offsetFromWallStartMm, 600);

  // Right wall unit within 600mm of right wall inner face (x + width = 1000 - 150 = 850 -> dist = 150 <= 600)
  const rightRect = { id: 'r_right', type: 'rect', x: 290, y: 380, width: 560, height: 650 };
  const rightUnit = cadEntityToKitchenUnit(rightRect, 'base_standard', layout);
  assert.equal(rightUnit.wallSide, 'right');
  assert.equal(rightUnit.width, 650);
  assert.equal(rightUnit.depth, 560);
  assert.equal(rightUnit.wallOffsetMm, 700);
  assert.equal(rightUnit.gapBeforeMm, 380);
  assert.equal(computeKitchenLayout([rightUnit], room).floorPlacements[0].offsetFromWallStartMm, 700);

  // Back wall conversion when an existing back unit is already placed (occupies 100..700mm on a 3000mm wall)
  const room3000 = { shape: 'u_shape', backWallMm: 3000, leftWallMm: 2600, rightWallMm: 2600 };
  const existingBack = { id: 'u_exist', category: 'base', wallSide: 'back', width: 600, height: 850, depth: 560, gapBeforeMm: 100 };
  const layoutWithExisting = computeKitchenLayout([existingBack], room3000);
  // Target offset 1100mm from left corner (-1500 + 1100 = -400) -> gapBeforeMm = 1100 - 700 = 400
  const secondBackRect = { id: 'r_back2', type: 'rect', x: -400, y: WALL_BACK_INNER_Y_MM, width: 800, height: 560 };
  const secondBackUnit = cadEntityToKitchenUnit(secondBackRect, 'base_standard', layoutWithExisting);
  assert.equal(secondBackUnit.wallSide, 'back');
  assert.equal(secondBackUnit.wallOffsetMm, 1100);
  assert.equal(secondBackUnit.gapBeforeMm, 400);
  const placedTwo = computeKitchenLayout([existingBack, secondBackUnit], room3000);
  assert.equal(placedTwo.floorPlacements[1].offsetFromWallStartMm, 1100);

  // Far from both side walls (> 600mm in a wide room) stays on back wall
  const wideLayout = computeKitchenLayout([], { shape: 'u_shape', backWallMm: 5000, leftWallMm: 3000, rightWallMm: 3000 });
  const midRect = { id: 'r_mid', type: 'rect', x: -300, y: 500, width: 600, height: 560 };
  const midUnit = cadEntityToKitchenUnit(midRect, 'base_standard', wideLayout);
  assert.equal(midUnit.wallSide, 'back');
  assert.equal(midUnit.gapBeforeMm, 2200); // -300 - (-2500)
});

/* ─── Wave A: < 50 mm Ruler precision, sub-mm grid/free snap, and utility pipe OSNAP ─── */

test('Wave A: اندازه‌گیری خط‌کش و خط زیر ۵۰ میلی‌متر (1, 16, 18.5, 32, 49) با دقت ۰.۱mm حفظ می‌شود', () => {
  for (const expected of [1, 16, 18.5, 32, 49]) {
    const dim = { id: `d_${expected}`, type: 'dim', x1: 0, y1: 0, x2: expected, y2: 0 };
    const line = { id: `l_${expected}`, type: 'line', x1: 100, y1: 50, x2: 100, y2: 50 + expected };
    assert.equal(computeEntityMetrics(dim).lengthMm, expected);
    assert.equal(computeEntityMetrics(line).lengthMm, expected);
  }
  const diag = { id: 'd_diag', type: 'dim', x1: 0, y1: 0, x2: 10, y2: 10 };
  assert.equal(computeEntityMetrics(diag).lengthMm, 14.1);
});

test('Wave A: findBestSnapPoint از gridStepMm دلخواه (1/10/50) و حالت آزاد با دقت ۰.۱mm پشتیبانی می‌کند', () => {
  assert.deepEqual(
    findBestSnapPoint({ x: 18.46, y: 32.14 }, [], { osnapEnabled: false, gridSnapEnabled: false }),
    { x: 18.5, y: 32.1, snapType: 'free', snapLabel: null },
  );
  assert.deepEqual(
    findBestSnapPoint({ x: 18.6, y: 32.4 }, [], { osnapEnabled: false, gridSnapEnabled: true, gridStepMm: 1 }),
    { x: 19, y: 32, snapType: 'grid', snapLabel: null },
  );
  assert.deepEqual(
    findBestSnapPoint({ x: 18.6, y: 32.4 }, [], { osnapEnabled: false, gridSnapEnabled: true, gridStepMm: 10 }),
    { x: 20, y: 30, snapType: 'grid', snapLabel: null },
  );
  assert.deepEqual(
    findBestSnapPoint({ x: 18.6, y: 32.4 }, [], { osnapEnabled: false, gridSnapEnabled: true, gridStepMm: 50 }),
    { x: 0, y: 50, snapType: 'grid', snapLabel: null },
  );
});

test('Wave A: parseCadCommandOrValue فواصل زیر ۵۰mm مثل 16, 18.5, 3, 42 را بدون سقف حداقل می‌پذیرد', () => {
  assert.deepEqual(parseCadCommandOrValue('18.5'), { kind: 'distance', value: 18.5 });
  assert.deepEqual(parseCadCommandOrValue('۱۸٫۵'), { kind: 'distance', value: 18.5 });
  assert.deepEqual(
    parseCadCommandOrValue('18.5', { activeTool: 'dim', basePt: { x: 0, y: 0 }, cursorPt: { x: 100, y: 0 } }),
    { kind: 'point', x: 18.5, y: 0 },
  );
  for (const raw of ['3', '16', '18.5', '42']) {
    const val = Number(raw);
    const pt = parseCadCommandOrValue(raw, { activeTool: 'line', basePt: { x: 10, y: 20 }, cursorPt: { x: 10, y: 120 } });
    assert.deepEqual(pt, { kind: 'point', x: 10, y: 20 + val });
    assert.deepEqual(parseCadCommandOrValue(raw, { activeTool: 'offset' }), { kind: 'distance', value: val });
  }
});

test('Wave A: extractSnapTargets نقاط مرکز، لبه (لبه به لبه ۲۵mm)، نوک جلو و امتداد افقی تأسیسات اتاق را تولید می‌کند', () => {
  const layout = computeKitchenLayout([], {
    shape: 'l_shape',
    backWallMm: 4000,
    leftWallMm: 2600,
    utilities: [
      {
        id: 'ut_gas_25',
        kind: 'gas_pipe',
        wallSide: 'back',
        offsetMm: 1000,
        diameterMm: 25,
        depthFromWallMm: 30,
        runMode: 'vertical_full',
        label: 'لوله گاز ۲۵mm',
      },
      {
        id: 'ut_horiz_seg',
        kind: 'water_pipe',
        wallSide: 'left',
        offsetMm: 400,
        endOffsetMm: 1400,
        diameterMm: 20,
        depthFromWallMm: 24,
        runMode: 'horizontal_segment',
        label: 'لوله آب افقی',
      },
      {
        id: 'ut_missing_right',
        kind: 'gas_pipe',
        wallSide: 'right',
        offsetMm: 800,
        diameterMm: 30,
        depthFromWallMm: 30,
        label: 'تأسیسات دیوار ناموجود',
      },
      {
        id: 'ut_floor_drain',
        kind: 'drain',
        wallSide: 'floor',
        planX: 200,
        planY: 1100,
        diameterMm: 100,
        label: 'کفشور',
      },
    ],
  });

  const targets = extractSnapTargets([], layout);

  // 25mm gas pipe on back wall (x = -2000 + 1000 = -1000, centerDepth = 15 -> y = -305)
  const gasCenter = targets.find(
    (t) => t.type === 'center' && Math.abs(t.x - (-1000)) < 1e-6 && Math.abs(t.y - (WALL_BACK_INNER_Y_MM + 15)) < 1e-6,
  );
  assert.ok(gasCenter, 'مرکز لوله گاز باید در اسنپ باشد');

  const gasEdges = targets.filter(
    (t) =>
      t.type === 'end' &&
      t.label === 'لبه لوله' &&
      Math.abs(t.y - (WALL_BACK_INNER_Y_MM + 15)) < 1e-6 &&
      Math.abs(t.x - (-1000)) <= 20,
  );
  assert.equal(gasEdges.length, 2, 'دو لبه بیرونی لوله باید در اسنپ باشد');
  assert.equal(dist2D(gasEdges[0], gasEdges[1]), 25, 'فاصله لبه تا لبه لوله ۲۵mm باید دقیقاً ۲۵mm باشد');

  // Front tip of 25mm gas pipe at depthFromWallMm = 30
  const gasFront = targets.find(
    (t) => t.type === 'end' && Math.abs(t.x - (-1000)) < 1e-6 && Math.abs(t.y - (WALL_BACK_INNER_Y_MM + 30)) < 1e-6,
  );
  assert.ok(gasFront, 'نوک جلویی لوله در عمق depthFromWallMm باید در اسنپ باشد');

  // Horizontal segment on left wall: start (400) and end (1400) at x = -2000 + 12 = -1988
  const leftStart = targets.find(
    (t) => t.type === 'end' && Math.abs(t.x - (-1988)) < 1e-6 && Math.abs(t.y - (WALL_BACK_INNER_Y_MM + 400)) < 1e-6,
  );
  const leftEnd = targets.find(
    (t) => t.type === 'end' && Math.abs(t.x - (-1988)) < 1e-6 && Math.abs(t.y - (WALL_BACK_INNER_Y_MM + 1400)) < 1e-6,
  );
  assert.ok(leftStart && leftEnd, 'ابتدا و انتهای لوله افقی دیوار چپ باید در اسنپ باشد');

  // Missing right wall in L-shape must be skipped
  const missingRight = targets.find((t) => t.label === 'تأسیسات دیوار ناموجود');
  assert.equal(missingRight, undefined, 'تأسیسات دیوار ناموجود نباید اسنپ تولید کند');

  // Floor drain center & outer edge (+50mm)
  const drainCenter = targets.find((t) => t.type === 'center' && t.x === 200 && t.y === 1100);
  const drainEdge = targets.find((t) => t.type === 'end' && t.x === 250 && t.y === 1100);
  assert.ok(drainCenter && drainEdge, 'مرکز و لبه کفشور باید در اسنپ باشد');
});

/* ─── Wave D: Elevation Coords, Wall Elevation OSNAP, and Box/Drawn-Path Plan OSNAP ─── */

test('Wave D: elevToWorld و worldToElev تبدیل دوطرفه دقیق کف (y=0) و سقف (y=-H) را انجام می‌دهند', () => {
  assert.deepEqual(elevToWorld(0, 0), { x: 0, y: 0 });
  assert.deepEqual(elevToWorld(1550, 2800), { x: 1550, y: -2800 });
  assert.deepEqual(worldToElev(0, 0), { offsetMm: 0, elevationMm: 0 });
  assert.deepEqual(worldToElev(1550, -2800), { offsetMm: 1550, elevationMm: 2800 });

  const pt = elevToWorld(420.5, 1350.2);
  assert.deepEqual(worldToElev(pt.x, pt.y), { offsetMm: 420.5, elevationMm: 1350.2 });
});

test('Wave D: extractWallElevationSnapTargets نقاط پکیج، لوله ۲۵mm، آب سرد/گرم، شیر، سقف/کف و کابینت هوایی را اسنپ می‌کند', () => {
  const units = [
    { id: 'u_base', category: 'base', wallSide: 'back', width: 900, height: 850, depth: 560, gapBeforeMm: 0 },
    {
      id: 'u_wall',
      category: 'wall',
      wallSide: 'back',
      width: 800,
      height: 720,
      depth: 340,
      gapBeforeMm: 200,
      mountFromFloorMm: 1480,
    },
  ];
  const layout = computeKitchenLayout(units, {
    shape: 'l_shape',
    backWallMm: 4000,
    leftWallMm: 2600,
    ceilingHeightMm: 2800,
    columns: [{ id: 'col_b', wallSide: 'back', offsetMm: 3600, widthMm: 300, depthMm: 250 }],
    openings: [{ id: 'win_b', kind: 'window', wallSide: 'back', offsetMm: 1800, widthMm: 1200, heightMm: 1100, sillMm: 1000 }],
    utilities: [
      {
        id: 'ut_pkg',
        kind: 'package',
        wallSide: 'back',
        offsetMm: 1400,
        widthMm: 440,
        heightMm: 750,
        depthFromWallMm: 330,
        elevationMm: 1350,
        label: 'پکیج دیواری',
      },
      {
        id: 'ut_gas_l',
        kind: 'gas_pipe',
        wallSide: 'back',
        runMode: 'drawn_path',
        diameterMm: 25,
        depthFromWallMm: 40,
        offsetMm: 1550,
        hasValve: true,
        valveElevationMm: 1050,
        points: [
          { offsetMm: 1550, elevationMm: 0 },
          { offsetMm: 1550, elevationMm: 2400 },
          { offsetMm: 2200, elevationMm: 2400 },
        ],
        label: 'لوله گاز L',
      },
      {
        id: 'ut_cold',
        kind: 'water_pipe',
        subKind: 'cold_water',
        wallSide: 'back',
        runMode: 'vertical_segment',
        offsetMm: 600,
        startElevationMm: 0,
        endElevationMm: 600,
        diameterMm: 25,
        label: 'لوله آب سرد',
      },
      {
        id: 'ut_hot',
        kind: 'water_pipe',
        subKind: 'hot_water',
        wallSide: 'back',
        runMode: 'vertical_segment',
        offsetMm: 750,
        startElevationMm: 0,
        endElevationMm: 600,
        diameterMm: 25,
        label: 'لوله آب گرم',
      },
    ],
  });

  const pinnedDims = [
    { id: 'ud1', view: 'elev_back', x1: 1180, y1: -1350, x2: 1620, y2: -1350 },
    { id: 'ud_other', view: 'elev_left', x1: 100, y1: -500, x2: 300, y2: -500 },
  ];

  const elevSnap = extractWallElevationSnapTargets('back', layout, pinnedDims);
  assert.ok(Array.isArray(elevSnap.points) && elevSnap.points.length > 0);
  assert.ok(Array.isArray(elevSnap.segments) && elevSnap.segments.length > 0);

  const hasPt = (off, elev, predicate = () => true) => {
    const w = elevToWorld(off, elev);
    return elevSnap.points.some(
      (p) => Math.abs(p.x - w.x) < 1e-5 && Math.abs(p.y - w.y) < 1e-5 && predicate(p),
    );
  };

  // Wall corners: floor & ceiling
  assert.ok(hasPt(0, 0, (p) => p.label === 'کف چپ'));
  assert.ok(hasPt(4000, 0, (p) => p.label === 'کف راست'));
  assert.ok(hasPt(0, 2800, (p) => p.label === 'سقف چپ'));
  assert.ok(hasPt(4000, 2800, (p) => p.label === 'سقف راست'));

  // Column & Window corners
  assert.ok(hasPt(3600, 0) && hasPt(3900, 2800), 'گوشه‌های ستون باید در اسنپ نمای دیوار باشد');
  assert.ok(hasPt(1800, 1000) && hasPt(3000, 2100), 'گوشه‌های پنجره باید در اسنپ نمای دیوار باشد');

  // Package 440x750 centered at 1400 -> [1180..1620] x [1350..2100]
  assert.ok(hasPt(1180, 1350), 'گوشه پایین-چپ پکیج');
  assert.ok(hasPt(1620, 1350), 'گوشه پایین-راست پکیج');
  assert.ok(hasPt(1180, 2100), 'گوشه بالا-چپ پکیج');
  assert.ok(hasPt(1620, 2100), 'گوشه بالا-راست پکیج');
  assert.ok(hasPt(1400, 2100, (p) => p.label === 'دودکش پکیج'), 'دودکش بالای پکیج');
  // 4 bottom manifold stubs at 20%, 40%, 60%, 80% of 440mm width
  for (const frac of [0.2, 0.4, 0.6, 0.8]) {
    assert.ok(
      hasPt(1180 + 440 * frac, 1350, (p) => p.label === 'انشعاب پکیج'),
      `انشعاب پایین پکیج در ${frac * 100}%`,
    );
  }

  // 25mm drawn_path gas pipe outer edges (±12.5mm) & shutoff valve (1550, 1050)
  const gasLeftEdge = findBestSnapPoint(elevToWorld(1538, 0), elevSnap, {
    osnapEnabled: true,
    gridSnapEnabled: false,
    toleranceMm: 3,
  });
  const gasRightEdge = findBestSnapPoint(elevToWorld(1562, 0), elevSnap, {
    osnapEnabled: true,
    gridSnapEnabled: false,
    toleranceMm: 3,
  });
  assert.equal(gasLeftEdge.x, 1537.5);
  assert.equal(gasRightEdge.x, 1562.5);
  assert.equal(dist2D(gasLeftEdge, gasRightEdge), 25, 'قطر بیرونی لوله ۲۵mm باید دقیقاً ۲۵mm اندازه‌گیری شود');
  assert.ok(hasPt(2200, 2412.5, (p) => p.label === 'لبه لوله'), 'لبه بیرونی شاخه افقی لوله L');
  assert.ok(hasPt(1550, 1050, (p) => p.label === 'شیر قطع‌کن'), 'مرکز شیر قطع‌کن گاز');

  // Cold-to-hot water spacing: center-to-center 150mm, outer-edge clear gap 125mm
  const coldOuterRight = findBestSnapPoint(elevToWorld(612, 600), elevSnap.points, {
    osnapEnabled: true,
    gridSnapEnabled: false,
    toleranceMm: 3,
  });
  const hotOuterLeft = findBestSnapPoint(elevToWorld(738, 600), elevSnap.points, {
    osnapEnabled: true,
    gridSnapEnabled: false,
    toleranceMm: 3,
  });
  assert.equal(coldOuterRight.x, 612.5);
  assert.equal(hotOuterLeft.x, 737.5);
  assert.equal(dist2D(coldOuterRight, hotOuterLeft), 125, 'فاصله آزاد بین لبه آب سرد و گرم باید ۱۲۵mm باشد');

  // Base unit (0..900 x 0..850) & Wall cabinet (200..1000 x 1480..2200)
  assert.ok(hasPt(900, 850), 'گوشه بالای کابینت زمینی / کانترتاپ');
  assert.ok(hasPt(200, 1480) && hasPt(1000, 2200), 'گوشه‌های کابینت هوایی');

  // includeUnits: false excludes cabinet corners
  const noUnitsSnap = extractWallElevationSnapTargets('back', layout, [], { includeUnits: false });
  assert.equal(
    noUnitsSnap.points.some((p) => p.label === 'گوشه یونیت هوایی' || p.label === 'گوشه یونیت زمینی'),
    false,
  );

  // Pinned utilityDim on elev_back included, elev_left excluded
  assert.ok(hasPt(1180, 1350, (p) => p.label === 'اندازه تأسیسات'));
  assert.equal(hasPt(100, 500, (p) => p.label === 'اندازه تأسیسات'), false);
});

test('Wave D: extractSnapTargets در پلان ۲D باکس پکیج (widthMm×depthFromWallMm) و لوله drawn_path دیواری و کفی را اسنپ می‌کند', () => {
  const layout = computeKitchenLayout([], {
    shape: 'l_shape',
    backWallMm: 4000,
    leftWallMm: 2600,
    utilities: [
      {
        id: 'ut_pkg_plan',
        kind: 'package',
        wallSide: 'back',
        offsetMm: 1000,
        widthMm: 440,
        depthFromWallMm: 330,
        label: 'پکیج دیواری',
      },
      {
        id: 'ut_wall_path',
        kind: 'gas_pipe',
        wallSide: 'back',
        runMode: 'drawn_path',
        diameterMm: 25,
        depthFromWallMm: 40,
        points: [
          { offsetMm: 1800, elevationMm: 0 },
          { offsetMm: 1800, elevationMm: 1800 },
          { offsetMm: 2600, elevationMm: 1800 },
        ],
        label: 'مسیر گاز دیواری',
      },
      {
        id: 'ut_floor_path',
        kind: 'drain',
        wallSide: 'floor',
        runMode: 'drawn_path',
        diameterMm: 50,
        points: [
          { planX: -200, planY: 900 },
          { planX: 400, planY: 900 },
          { planX: 400, planY: 1400 },
        ],
        label: 'مسیر فاضلاب کف',
      },
    ],
  });

  const targets = extractSnapTargets([], layout);
  const hasPlanPt = (x, y, type) =>
    targets.some(
      (t) =>
        (!type || t.type === type) &&
        Math.abs(t.x - x) < 1e-5 &&
        Math.abs(t.y - y) < 1e-5,
    );

  // Package on back wall (half = 2000, innerY = -320): offset 1000 ± 220 => x in [-1220, -780], y in [-320, 10]
  assert.ok(hasPlanPt(-1220, WALL_BACK_INNER_Y_MM, 'end'), 'گوشه پشت-چپ پکیج در پلان');
  assert.ok(hasPlanPt(-780, WALL_BACK_INNER_Y_MM, 'end'), 'گوشه پشت-راست پکیج در پلان');
  assert.ok(hasPlanPt(-780, WALL_BACK_INNER_Y_MM + 330, 'end'), 'گوشه جلو-راست پکیج در پلان');
  assert.ok(hasPlanPt(-1220, WALL_BACK_INNER_Y_MM + 330, 'end'), 'گوشه جلو-چپ پکیج در پلان');
  assert.ok(hasPlanPt(-1000, WALL_BACK_INNER_Y_MM + 330, 'mid'), 'میانه لبه جلوی پکیج در پلان');
  assert.ok(hasPlanPt(-1000, WALL_BACK_INNER_Y_MM + 165, 'center'), 'مرکز پکیج در پلان');

  // Wall drawn_path projected at centerDepth = 20 (y = -300): x from -200 to +600, mid at +200, outer edges y = -300 ± 12.5
  assert.ok(hasPlanPt(-200, WALL_BACK_INNER_Y_MM + 20, 'end'), 'زانو شروع مسیر گاز دیواری');
  assert.ok(hasPlanPt(600, WALL_BACK_INNER_Y_MM + 20, 'end'), 'زانو پایان مسیر گاز دیواری');
  assert.ok(hasPlanPt(200, WALL_BACK_INNER_Y_MM + 20, 'mid'), 'میانه شاخه مسیر گاز دیواری');
  assert.ok(hasPlanPt(-200, WALL_BACK_INNER_Y_MM + 20 + 12.5, 'end'), 'لبه بیرونی جلوی لوله گاز ۲۵mm');
  assert.ok(hasPlanPt(-200, WALL_BACK_INNER_Y_MM + 20 - 12.5, 'end'), 'لبه بیرونی پشت لوله گاز ۲۵mm');

  // Floor drawn_path: vertices (-200,900), (400,900), (400,1400), midpoints (100,900) & (400,1150), outer edges ±25mm
  assert.ok(hasPlanPt(-200, 900, 'end'));
  assert.ok(hasPlanPt(400, 900, 'end'));
  assert.ok(hasPlanPt(400, 1400, 'end'));
  assert.ok(hasPlanPt(100, 900, 'mid'));
  assert.ok(hasPlanPt(400, 1150, 'mid'));
  assert.ok(hasPlanPt(-200, 925, 'end') && hasPlanPt(-200, 875, 'end'), 'لبه‌های بیرونی لوله ۵۰mm کفی');
  assert.ok(hasPlanPt(425, 1400, 'end') && hasPlanPt(375, 1400, 'end'), 'لبه‌های بیرونی شاخه عمودی لوله کفی');
});
