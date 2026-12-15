import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeKitchenLayout } from '../src/utils/kitchenLayoutEngine.js';
import { unitPlanRect } from '../src/utils/roomGeometry.js';
import { createCamera2D, worldToScreen } from '../src/utils/canvas2dCamera.js';
import { drawPlan, CANVAS_FONT_FAMILY, roomUtilityPlanPos } from '../src/utils/planCanvasRenderer.js';

function createRecordingCtx() {
  const ops = [];
  const state = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    textAlign: 'start',
    textBaseline: 'alphabetic',
    lineCap: 'butt',
    lineJoin: 'miter',
  };

  const ctx = {
    ops,
    get font() { return state.font; },
    set font(v) { state.font = v; ops.push({ op: 'font', value: v }); },
    get fillStyle() { return state.fillStyle; },
    set fillStyle(v) { state.fillStyle = v; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(v) { state.strokeStyle = v; },
    get lineWidth() { return state.lineWidth; },
    set lineWidth(v) { state.lineWidth = v; },
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(v) { state.globalAlpha = v; },
    get textAlign() { return state.textAlign; },
    set textAlign(v) { state.textAlign = v; },
    get textBaseline() { return state.textBaseline; },
    set textBaseline(v) { state.textBaseline = v; },
    get lineCap() { return state.lineCap; },
    set lineCap(v) { state.lineCap = v; },
    get lineJoin() { return state.lineJoin; },
    set lineJoin(v) { state.lineJoin = v; },
    save() { ops.push({ op: 'save' }); },
    restore() { ops.push({ op: 'restore' }); },
    setTransform(a, b, c, d, e, f) { ops.push({ op: 'setTransform', args: [a, b, c, d, e, f] }); },
    beginPath() { ops.push({ op: 'beginPath' }); },
    closePath() { ops.push({ op: 'closePath' }); },
    moveTo(x, y) { ops.push({ op: 'moveTo', x, y }); },
    lineTo(x, y) { ops.push({ op: 'lineTo', x, y }); },
    quadraticCurveTo(cpx, cpy, x, y) { ops.push({ op: 'quadraticCurveTo', cpx, cpy, x, y }); },
    arc(x, y, r, s, e, ccw) { ops.push({ op: 'arc', x, y, r, s, e, ccw }); },
    rect(x, y, w, h) { ops.push({ op: 'rect', x, y, w, h }); },
    clip() { ops.push({ op: 'clip' }); },
    fill() { ops.push({ op: 'fill', fillStyle: state.fillStyle }); },
    stroke() { ops.push({ op: 'stroke', strokeStyle: state.strokeStyle }); },
    fillRect(x, y, w, h) { ops.push({ op: 'fillRect', x, y, w, h, fillStyle: state.fillStyle }); },
    strokeRect(x, y, w, h) { ops.push({ op: 'strokeRect', x, y, w, h, strokeStyle: state.strokeStyle }); },
    setLineDash(dash) { ops.push({ op: 'setLineDash', dash }); },
    translate(x, y) { ops.push({ op: 'translate', x, y }); },
    rotate(rad) { ops.push({ op: 'rotate', rad }); },
    fillText(text, x, y) { ops.push({ op: 'fillText', text, x, y, font: state.font }); },
    strokeText(text, x, y) { ops.push({ op: 'strokeText', text, x, y, font: state.font }); },
    measureText(text) { return { width: String(text || '').length * 7 }; },
  };
  return ctx;
}

function hasRectCall(ops, opName, expectedRect, eps = 1e-6) {
  return ops.some(
    (item) =>
      item.op === opName &&
      Math.abs(item.x - expectedRect.x) <= eps &&
      Math.abs(item.y - expectedRect.y) <= eps &&
      Math.abs(item.w - expectedRect.w) <= eps &&
      Math.abs(item.h - expectedRect.h) <= eps,
  );
}

test('drawPlan: null-safe when ctx or cam is missing (jsdom guard)', () => {
  assert.doesNotThrow(() => drawPlan(null, {}, null));
  const ctx = createRecordingCtx();
  assert.doesNotThrow(() => drawPlan(ctx, {}, null));
  assert.equal(ctx.ops.length, 0);
});

test('drawPlan: back wall, column, opening, and unit rects match worldToScreen(SSOT) within 1e-6', () => {
  const room = {
    shape: 'l_shape',
    backWallMm: 3600,
    leftWallMm: 2400,
    ceilingHeightMm: 2800,
    columns: [
      { id: 'col_1', wallSide: 'back', offsetMm: 500, widthMm: 300, depthMm: 250, label: 'ستون' },
    ],
    openings: [
      { id: 'op_1', kind: 'window', wallSide: 'left', offsetMm: 400, widthMm: 900, sillMm: 1100, heightMm: 1100 },
    ],
  };
  const units = [
    {
      id: 'u_back',
      title: 'زمینی ۶۰',
      category: 'base',
      wallSide: 'back',
      width: 600,
      depth: 560,
      height: 850,
      utilities: [{ id: 'ut_g', kind: 'gas_pipe', offsetFromLeftMm: 60, sizeMm: 40, depthMm: 40 }],
    },
    {
      id: 'u_left',
      title: 'زمینی چپ',
      category: 'base',
      wallSide: 'left',
      width: 800,
      depth: 560,
      height: 850,
    },
    {
      id: 'u_isl',
      title: 'جزیره',
      category: 'island',
      wallSide: 'island',
      width: 1600,
      depth: 900,
      planX: 200,
      planY: 1300,
    },
  ];

  const layout = computeKitchenLayout(units, room);
  const cam = createCamera2D({
    viewportW: 1280,
    viewportH: 720,
    baseVbW: 5000,
    baseVbH: 3600,
    zoom: 1.25,
    panX: 80,
    panY: -40,
  });

  const ctx = createRecordingCtx();
  drawPlan(
    ctx,
    {
      layout,
      cadEntities: [
        { id: 'w1', type: 'wall', x1: 0, y1: 600, x2: 1200, y2: 600, thicknessMm: 40, layer: 'walls' },
        { id: 'c1', type: 'circle', cx: 300, cy: 900, r: 120, layer: 'curves' },
      ],
      selectedUnitId: 'u_back',
      selectedCadId: 'w1',
      showUpperUnits: true,
      cadDraftMode: true,
      activeTool: 'line',
      draftState: { tool: 'line', layer: 'panels', p1: { x: 0, y: 0 } },
      cursorSnap: { x: 1000, y: 0, snapType: 'end', snapLabel: 'انتها' },
      liveInputBuf: '3930',
    },
    cam,
    { dpr: 2 },
  );

  // DPR transform applied
  assert.ok(
    ctx.ops.some((o) => o.op === 'setTransform' && o.args[0] === 2 && o.args[3] === 2),
    'DPR transform should be applied via setTransform(dpr,0,0,dpr,0,0)',
  );

  // Back wall rect corners match worldToScreen within 1e-6
  const backRect = layout.wallGeometry.back.rect;
  const b0 = worldToScreen(backRect.x, backRect.y, cam);
  const b1 = worldToScreen(backRect.x + backRect.width, backRect.y + backRect.height, cam);
  assert.ok(
    hasRectCall(ctx.ops, 'strokeRect', { x: b0.x, y: b0.y, w: b1.x - b0.x, h: b1.y - b0.y }),
    'back wall strokeRect must match worldToScreen(layout.wallGeometry.back.rect) within 1e-6',
  );

  // Column rect corners match worldToScreen within 1e-6
  const colRect = layout.room.columns[0].rect;
  const c0 = worldToScreen(colRect.x, colRect.y, cam);
  const c1 = worldToScreen(colRect.x + colRect.width, colRect.y + colRect.height, cam);
  assert.ok(
    hasRectCall(ctx.ops, 'strokeRect', { x: c0.x, y: c0.y, w: c1.x - c0.x, h: c1.y - c0.y }),
    'column strokeRect must match worldToScreen(layout.room.columns[0].rect) within 1e-6',
  );

  // Opening rect corners match worldToScreen within 1e-6
  const opRect = layout.room.openings[0].rect;
  const o0 = worldToScreen(opRect.x, opRect.y, cam);
  const o1 = worldToScreen(opRect.x + opRect.width, opRect.y + opRect.height, cam);
  assert.ok(
    hasRectCall(ctx.ops, 'strokeRect', { x: o0.x, y: o0.y, w: o1.x - o0.x, h: o1.y - o0.y }),
    'opening strokeRect must match worldToScreen(layout.room.openings[0].rect) within 1e-6',
  );

  // Floor & island unit boxes match unitPlanRect SSOT within 1e-6
  for (const placed of layout.floorPlacements) {
    const ur = unitPlanRect(placed, layout, 'floor');
    const u0 = worldToScreen(ur.x, ur.y, cam);
    const u1 = worldToScreen(ur.x + ur.width, ur.y + ur.height, cam);
    assert.ok(
      hasRectCall(ctx.ops, 'strokeRect', { x: u0.x, y: u0.y, w: u1.x - u0.x, h: u1.y - u0.y }),
      `unit ${placed.id} rect must come from unitPlanRect`,
    );
  }
  const islRect = unitPlanRect(layout.islandPlacements[0], layout, 'island');
  const i0 = worldToScreen(islRect.x, islRect.y, cam);
  const i1 = worldToScreen(islRect.x + islRect.width, islRect.y + islRect.height, cam);
  assert.ok(
    hasRectCall(ctx.ops, 'strokeRect', { x: i0.x, y: i0.y, w: i1.x - i0.x, h: i1.y - i0.y }),
    'island rect must come from unitPlanRect',
  );

  // Fonts use B Nazanin with Vazirmatn fallback, and dynamic input HUD renders liveInputBuf
  const textCalls = ctx.ops.filter((o) => o.op === 'fillText');
  assert.ok(textCalls.length > 0, 'expected canvas text labels to be drawn');
  for (const tc of textCalls) {
    assert.ok(
      tc.font.includes('B Nazanin') && tc.font.includes('Vazirmatn'),
      `font must include B Nazanin and Vazirmatn fallback, got: ${tc.font}`,
    );
  }
  assert.ok(CANVAS_FONT_FAMILY.includes('B Nazanin'));
  assert.ok(
    textCalls.some((tc) => String(tc.text).includes('3930 mm')),
    'live dynamic numeric input HUD pill must render liveInputBuf',
  );
});

test('drawPlan: room-level utilities render at exact SSOT coordinates across back, left, right, and floor', () => {
  const room = {
    shape: 'u_shape',
    backWallMm: 4000,
    leftWallMm: 2600,
    rightWallMm: 2400,
    ceilingHeightMm: 2800,
    utilities: [
      { id: 'ut_w', kind: 'water_pipe', wallSide: 'back', offsetMm: 800 },
      { id: 'ut_g', kind: 'gas_pipe', wallSide: 'left', offsetMm: 600 },
      { id: 'ut_e', kind: 'outlet', wallSide: 'right', offsetMm: 900 },
      { id: 'ut_h', kind: 'hood_vent', wallSide: 'back', offsetMm: 2000 },
      { id: 'ut_p', kind: 'package', wallSide: 'left', offsetMm: 5000 }, // clamps to 2600
      { id: 'ut_d', kind: 'drain', wallSide: 'floor', planX: 150, planY: 1400 },
    ],
  };
  const layout = computeKitchenLayout([], room);
  const cam = createCamera2D({
    viewportW: 1280,
    viewportH: 720,
    baseVbW: 5400,
    baseVbH: 3800,
    zoom: 1.5,
  });

  // Verify exact SSOT plan positions (matching 3D roomUtilityScenePos)
  const backPos = roomUtilityPlanPos(room.utilities[0], layout);
  assert.deepEqual(backPos, { side: 'back', planX: -1200, planY: -295, offsetMm: 800 });

  const leftPos = roomUtilityPlanPos(room.utilities[1], layout);
  assert.deepEqual(leftPos, { side: 'left', planX: -1975, planY: 280, offsetMm: 600 });

  const rightPos = roomUtilityPlanPos(room.utilities[2], layout);
  assert.deepEqual(rightPos, { side: 'right', planX: 1975, planY: 580, offsetMm: 900 });

  const clampedLeftPos = roomUtilityPlanPos(room.utilities[4], layout);
  assert.deepEqual(clampedLeftPos, { side: 'left', planX: -1975, planY: 2280, offsetMm: 2600 });

  const floorPos = roomUtilityPlanPos(room.utilities[5], layout);
  assert.deepEqual(floorPos, { side: 'floor', planX: 150, planY: 1400, offsetMm: 0 });

  // Straight room skips utilities on non-existent side walls
  const straightLayout = computeKitchenLayout([], { shape: 'straight', backWallMm: 3000 });
  assert.equal(roomUtilityPlanPos({ kind: 'gas_pipe', wallSide: 'left', offsetMm: 400 }, straightLayout), null);

  // Draw and assert screen centers match worldToScreen within 1e-6
  const ctx = createRecordingCtx();
  assert.doesNotThrow(() => drawPlan(ctx, { layout }, cam, { dpr: 1 }));

  const hasArcAt = (pos) => {
    const sp = worldToScreen(pos.planX, pos.planY, cam);
    return ctx.ops.some(
      (o) => o.op === 'arc' && Math.abs(o.x - sp.x) <= 1e-6 && Math.abs(o.y - sp.y) <= 1e-6,
    );
  };
  assert.ok(hasArcAt(backPos), 'back water_pipe arc must draw at worldToScreen(backPos)');
  assert.ok(hasArcAt(leftPos), 'left gas_pipe arc must draw at worldToScreen(leftPos)');
  assert.ok(hasArcAt(floorPos), 'floor drain arc must draw at worldToScreen(floorPos)');

  const textCalls = ctx.ops.filter((o) => o.op === 'fillText');
  for (const tc of textCalls) {
    assert.ok(
      tc.font.includes('B Nazanin') && tc.font.includes('Vazirmatn'),
      `utility text font must use B Nazanin + Vazirmatn, got: ${tc.font}`,
    );
  }
  assert.ok(textCalls.some((tc) => String(tc.text).includes('آب')));
  assert.ok(textCalls.some((tc) => String(tc.text).includes('گاز')));
  assert.ok(textCalls.some((tc) => String(tc.text).includes('پریز')));
  assert.ok(textCalls.some((tc) => String(tc.text).includes('هود')));
  assert.ok(textCalls.some((tc) => String(tc.text).includes('پکیج')));
  assert.ok(textCalls.some((tc) => String(tc.text).includes('فاضلاب')));

  // Null-safe when utilities is undefined or empty
  const emptyLayout = computeKitchenLayout([], { shape: 'straight', backWallMm: 3000 });
  delete emptyLayout.room.utilities;
  assert.doesNotThrow(() => drawPlan(createRecordingCtx(), { layout: emptyLayout }, cam));
});

test('KitchenPlan2D: capture-phase keydown guards modal dialogs and focused interactive controls', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const src = fs.readFileSync(path.resolve(dir, '../src/components/KitchenPlan2D.jsx'), 'utf8');
  assert.ok(src.includes('[role="dialog"],[aria-modal="true"]'), 'must bail out when modal dialog is open');
  assert.ok(src.includes('button,a[href],summary,[role="button"],[role="tab"],[role="menuitem"]'), 'must detect focused interactive controls');
  assert.ok(src.includes("window.addEventListener('keydown', onKeyDown, true)"), 'must register keydown in capture phase');
});
