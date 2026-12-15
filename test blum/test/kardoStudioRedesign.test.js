/**
 * Comprehensive Unit & Integration Test Suite for Kardo Design Studio 7-Point Redesign:
 *   1. Resizable Inspector (260-560px, zero 296px lock, presets, localStorage), Apple HIG unification, & Island Utility (+ Z elevation)
 *   2. Live 3D Popup Editor Modal (`UnitLive3DPreview`, `role="dialog"`, zero emojis/input[type=number], 2D/3D double-click + elevation right-click)
 *   3. Pure Immersive Fullscreen (<= 3 iconic rows, hover tooltips, Escape, `KARDO_STEP2_FULLSCREEN_STATE` bridge sync)
 *   4. Free Back Panel (grooved/rebated/inset/overlay, 4/8/16/18mm, backMaterialId, serviceVoidMm), 360deg rotation, 6 faces & deep Door controls
 *   5. Precision CNC Geometric Shape Builder (Positive & Negative volumes -> Cutlist, Nesting & DXF CIRCLE/ARC/LINE)
 *   6. Per-Unit Production Package SSOT parity (`buildUnitProductionPackage` === `registerWallUnitToOrder`)
 *   7. Multi-Angle Wall Chain (presets, +-135deg, step-by-step builder, SVG preview points, store add/append/clear & DXF)
 */

import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

import {
  CNC_FACE_TARGETS,
  CNC_SHAPE_TYPES,
  buildCncShapeGeometry,
  cncPrimitivesToDxfEntities,
  resolveUnitCncShapesForProduction,
} from '../src/utils/cncShapeBuilderEngine.js';
import {
  STATION_LABELS_FA,
  buildUnitProductionPackage,
} from '../src/utils/unitProductionSsot.js';
import {
  MULTI_WALL_PRESETS,
  WALL_TURN_PRESETS,
  buildMultiWallPreviewPoints,
} from '../src/utils/multiWallEngine.js';
import { buildCadBlueprintDxfString } from '../src/utils/cadDraftingEngine.js';
import { generateDoorDxfString } from '../src/utils/exportDxf.js';
import { generateSingleSheetDxfString } from '../src/utils/exportNestingDxf.js';
import { computeCncParams } from '../src/utils/nestingCnc.js';
import { KARDO_BRIDGE_EVENTS, createKardoWizardBridgeClient } from '../src/utils/kardoWizardBridge.js';
import { roomUtilityScenePos } from '../src/utils/renderer3dFactory.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(rootDir, '..');

let viteServer;
async function getUseDoorStore() {
  if (!viteServer) {
    viteServer = await createServer({
      root: rootDir,
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'custom',
      logLevel: 'silent',
    });
  }
  const mod = await viteServer.ssrLoadModule('/src/store/useDoorStore.js');
  return mod.useDoorStore;
}

after(async () => {
  if (viteServer) {
    await viteServer.close();
  }
});

// ── 1. Resizable Inspector, HIG CSS Tokens, Strict UI Contracts & Island Utility
test('1. Inspector resizability (no 296px lock), Apple HIG CSS tokens, strict zero-emoji/number-input & Island Utility', async () => {
  const indexCss = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');
  assert.equal(/296px/.test(indexCss), false, 'index.css must not lock inspector width to 296px');
  for (const cls of [
    '.studio-inspector-tabs',
    '.hig-card',
    '.studio-btn-primary',
    '.studio-app[data-fullscreen="true"]',
    '[data-tooltip]:hover::after',
    '.studio-fs-exit-fab',
  ]) {
    assert.ok(indexCss.includes(cls), `index.css must define ${cls}`);
  }

  const sidebarSrc = fs.readFileSync(path.join(rootDir, 'src/components/SimpleKitchenSidebar.jsx'), 'utf8');
  const doorControlsSrc = fs.readFileSync(path.join(rootDir, 'src/components/DoorControls.jsx'), 'utf8');
  assert.equal(/width:\s*300/.test(sidebarSrc), false, 'SimpleKitchenSidebar must use fluid 100% width');
  assert.equal(/width:\s*330/.test(doorControlsSrc), false, 'DoorControls must use fluid 100% width');

  const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.jsx'), 'utf8');
  assert.ok(appSrc.includes('kardo_inspector_width_px'));
  assert.ok(appSrc.includes('باریک') && appSrc.includes('متوسط') && appSrc.includes('پهن'));

  const toolbarSrc = fs.readFileSync(path.join(rootDir, 'src/components/WallLayoutToolbar.jsx'), 'utf8');
  assert.ok(toolbarSrc.includes('+ تأسیسات داخل جزیره'));
  assert.ok(toolbarSrc.includes('buildMultiWallPreviewPoints'));

  // Test strict UI rules across touched components
  const PICTOGRAPHIC_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{2712}\u{2714}\u{2716}-\u{27BF}\u{23F0}-\u{23FF}\u{2B05}-\u{2B07}]/gu;
  for (const rel of [
    'src/components/UnitPopupEditorModal.jsx',
    'src/components/UnitLive3DPreview.jsx',
    'src/components/UnitCncShapes3D.jsx',
    'src/components/WallLayoutToolbar.jsx',
    'src/components/KitchenPlan2D.jsx',
    'src/components/TopNavbar.jsx',
    'src/components/ThemeBar.jsx',
    'src/components/SimpleKitchenSidebar.jsx',
    'src/components/DoorControls.jsx',
  ]) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.deepEqual([...src.matchAll(PICTOGRAPHIC_EMOJI_RE)], [], `Zero pictographic emojis in ${rel}`);
    assert.equal(/type=["']number["']/.test(src), false, `Zero <input type="number"> in ${rel}`);
    assert.equal(/پارالکس/.test(src), false, `Zero پارالکس in ${rel}`);
  }

  // Test addIslandUtility in store + 2D/3D scene placement
  const useDoorStore = await getUseDoorStore();
  useDoorStore.getState().resetAll();
  const added = useDoorStore.getState().addIslandUtility({
    kind: 'water_pipe',
    subKind: 'cold_water',
    elevationMm: 620,
  });
  assert.ok(added?.id);
  assert.equal(added.isIslandUtility, true);
  assert.equal(added.wallSide, 'floor');
  assert.equal(added.elevationMm, 620);

  const layout = {
    room: useDoorStore.getState().roomConfig,
    backSpanMm: 4200,
    leftSpanMm: 3000,
    rightSpanMm: 3000,
  };
  const pos3d = roomUtilityScenePos(added, layout);
  assert.ok(pos3d);
  assert.equal(pos3d.side, 'floor');
  assert.ok(pos3d.planRect && pos3d.planRect.width > 0);
});

// ── 2. Live 3D Unit Popup Editor + Double-click & Elevation Context Menu Wiring
test('2. UnitPopupEditorModal integrates UnitLive3DPreview, role="dialog", and 2D/3D double-click + elevation right-click', () => {
  const popupSrc = fs.readFileSync(path.join(rootDir, 'src/components/UnitPopupEditorModal.jsx'), 'utf8');
  assert.ok(popupSrc.includes('UnitLive3DPreview'));
  assert.ok(popupSrc.includes('role="dialog"'));
  assert.ok(popupSrc.includes('aria-modal="true"'));
  assert.ok(popupSrc.includes('PlusChoobDoorPicker'));
  assert.ok(popupSrc.includes('RalColorSection'));
  assert.ok(popupSrc.includes('buildUnitProductionPackage'));

  const plan2dSrc = fs.readFileSync(path.join(rootDir, 'src/components/KitchenPlan2D.jsx'), 'utf8');
  assert.ok(plan2dSrc.includes('hitTestElevationUnits'));
  assert.ok(plan2dSrc.includes('onOpenUnitPopup'));
  assert.ok(plan2dSrc.includes('onDoubleClick'));

  const layout3dSrc = fs.readFileSync(path.join(rootDir, 'src/components/KitchenWallLayout3D.jsx'), 'utf8');
  assert.ok(layout3dSrc.includes('UnitCncShapes3D'));
  assert.ok(layout3dSrc.includes('onOpenUnitPopup'));
  assert.ok(layout3dSrc.includes('onDoubleClick'));
});

// ── 3. Pure Immersive Fullscreen & Bridge FULLSCREEN_STATE Sync
test('3. Pure immersive fullscreen preserves persistent host toggle button, Escape close, and FULLSCREEN_STATE bridge', () => {
  assert.equal(KARDO_BRIDGE_EVENTS.FULLSCREEN_STATE, 'KARDO_STEP2_FULLSCREEN_STATE');

  let receivedFs = null;
  const posted = [];
  const fakeParent = { postMessage: (msg, origin) => posted.push({ msg, origin }) };
  const client = createKardoWizardBridgeClient({
    channel: 'kardo-ch-test',
    targetWindow: fakeParent,
    currentOrigin: 'http://localhost:3001',
    onFullscreenChange: (payload) => {
      receivedFs = payload;
    },
  });
  client.handleMessage({
    source: fakeParent,
    origin: 'http://localhost:3001',
    data: {
      channel: 'kardo-ch-test',
      type: KARDO_BRIDGE_EVENTS.FULLSCREEN_STATE,
      payload: { fullscreen: true },
    },
  });
  assert.deepEqual(receivedFs, { fullscreen: true });
  client.destroy();

  const hostFile = path.join(repoRoot, 'apps/web/src/components/wood/test-blum/TestBlumStep2Container.tsx');
  const hostSrc = fs.readFileSync(hostFile, 'utf8');
  const toggleMatches = hostSrc.match(/data-testid="studio-fullscreen-toggle"/g) || [];
  assert.equal(toggleMatches.length, 1, 'Host must keep a single persistent studio-fullscreen-toggle element');
  assert.ok(hostSrc.includes('KARDO_STEP2_FULLSCREEN_STATE'));

  const topbarSrc = fs.readFileSync(path.join(rootDir, 'src/components/TopNavbar.jsx'), 'utf8');
  const plan2dSrc = fs.readFileSync(path.join(rootDir, 'src/components/KitchenPlan2D.jsx'), 'utf8');
  assert.ok(topbarSrc.includes('data-tooltip'));
  assert.ok(plan2dSrc.includes('studio-canvas-bars'));
});

// ── 4. Free Back Panel, 360° Rotation, 6 Faces Overrides & Deep Door Controls
test('4. Free Back Panel, 360° rotation, 6-face overrides, and PlusChoob/RAL/Swing/Corners work cleanly in store & SSOT', async () => {
  const useDoorStore = await getUseDoorStore();
  useDoorStore.getState().resetAll();
  const unit = useDoorStore.getState().wallUnits[0];
  assert.ok(unit);

  useDoorStore.getState().updateWallUnitDetails(unit.id, {
    rotationDeg: 225,
    backConstruction: 'overlay',
    backThicknessMm: 18,
    backMaterialId: 'oak_18',
    serviceVoidMm: 35,
  });

  useDoorStore.getState().updateUnitPanelOverride(unit.id, 'left_side', {
    widthMm: 580,
    heightMm: 750,
    thicknessMm: 25,
    bevelDeg: 45,
    edges: { top: 2, right: 0, bottom: 2, left: 1 },
  });

  useDoorStore.getState().updateWallUnitDoor(unit.id, {
    doorModelCode: 'PC-104',
    doorStyle: 'shaker',
    ralCode: 'RAL 7016',
    ralNameFa: 'خاکستری آنتراسیت',
    doorColorHex: '#383e42',
    grainDirection: 'horizontal',
    frameWidth: 75,
  });
  useDoorStore.getState().setUnitDoorSwing(unit.id, 'lift_blum');
  useDoorStore.getState().updateUnitCorners(unit.id, 'doorCorners', {
    tr: { type: 'fillet', radiusMm: 45, curveStartMm: 60 },
  });

  const updated = useDoorStore.getState().wallUnits.find((u) => u.id === unit.id);
  assert.equal(updated.rotationDeg, 225);
  assert.equal(updated.backConstruction, 'overlay_nailed');
  assert.equal(updated.backThicknessMm, 18);
  assert.equal(updated.backMaterialId, 'oak_18');
  assert.equal(updated.serviceVoidMm, 35);
  assert.equal(updated.panelOverrides.left_side.widthMm, 580);
  assert.equal(updated.panelOverrides.left_side.bevelDeg, 45);
  assert.equal(updated.panelOverrides.left_side.miter45, true);
  assert.equal(updated.doorModelCode, 'PC-104');
  assert.equal(updated.ralCode, 'RAL 7016');
  assert.equal(updated.doorColorHex, '#383e42');
  assert.equal(updated.grainDirection, 'horizontal');
  assert.equal(updated.doorSwing, 'lift_blum');
  assert.equal(updated.doorCorners.tr.curveStartMm, 60);

  const pkg = buildUnitProductionPackage(updated, {
    catalogs: useDoorStore.getState().catalogs,
    roomConfig: useDoorStore.getState().roomConfig,
  });
  const backPart = pkg.parts.find(
    (p) => (p.partType === 'back' || p.role === 'back_panel') && !String(p.name || '').includes('کف باکس کشو'),
  );
  assert.ok(backPart);
  assert.equal(backPart._t, 18);
  assert.equal(backPart.materialId, 'oak_18');

  const leftSidePart = pkg.parts.find((p) => p.partType === 'left_side');
  assert.ok(leftSidePart, 'Changing left_side must split combined gables so left_side is distinct');
  assert.equal(leftSidePart._w, 580);
  assert.equal(leftSidePart._h, 750);
  assert.equal(leftSidePart._t, 25);
  assert.ok(leftSidePart.hasCNC);
});

// ── 5. CNC Geometric Shape Builder (All 5 Shapes & Positive/Negative -> Nesting & Real DXF)
test('5. Precision CNC Geometric Shape Builder emits real DXF CIRCLE/ARC/LINE & Nesting/Cutlist parts for positive/negative volumes', () => {
  assert.equal(CNC_SHAPE_TYPES.length, 5);
  assert.equal(CNC_FACE_TARGETS.length, 7);

  const unit = {
    id: 'cnc_test_unit',
    unitType: 'base_standard',
    title: 'یونیت تست CNC',
    width: 600,
    height: 850,
    depth: 560,
    cncShapes: [
      {
        id: 'sh_circle_neg',
        shape: 'circle',
        targetFace: 'door',
        operation: 'negative',
        xMm: 250,
        yMm: 300,
        radiusMm: 75,
        depthMm: 12,
        throughCut: false,
      },
      {
        id: 'sh_arc_pos',
        shape: 'arc_sector',
        targetFace: 'door',
        operation: 'positive',
        xMm: 300,
        yMm: 450,
        radiusMm: 100,
        startAngleDeg: 0,
        sweepAngleDeg: 180,
        depthMm: 16,
      },
      {
        id: 'sh_poly_pos',
        shape: 'regular_polygon',
        targetFace: 'countertop',
        operation: 'positive',
        xMm: 220,
        yMm: 220,
        radiusMm: 90,
        sides: 6,
        depthMm: 18,
      },
    ],
  };

  for (const st of CNC_SHAPE_TYPES) {
    const geom = buildCncShapeGeometry({
      shape: st.id,
      xMm: 200,
      yMm: 200,
      radiusMm: 80,
      widthMm: 180,
      heightMm: 110,
      cornerRadiusMm: 20,
      startAngleDeg: 15,
      sweepAngleDeg: 160,
      sides: 5,
    });
    assert.ok(geom.points.length >= 4, `Geometry for ${st.id} must have >=4 points`);
    assert.ok(geom.primitives.length >= 1, `Geometry for ${st.id} must have primitives`);
  }

  const prod = resolveUnitCncShapesForProduction(unit);
  assert.equal(prod.negativeCutouts.length, 1);
  assert.equal(prod.positiveParts.length, 2);
  assert.equal(prod.negativeCutouts[0].pocketDepthMm, 12);
  assert.ok(Array.isArray(prod.positiveParts[0].cncPrimitives));

  // Verify standalone DXF primitives conversion
  const entStr = cncPrimitivesToDxfEntities(prod.positiveParts[0].cncPrimitives, 'CUT_OUTER', {
    offsetX: 0,
    offsetY: 0,
  });
  assert.ok(entStr.includes('ARC'));
  assert.ok(entStr.includes('LINE'));

  // Verify Nesting CNC & DXF sheet export
  const cnc = computeCncParams({
    id: 'door_with_shape',
    width: 597,
    height: 747,
    thickness: 18,
    cutouts: prod.negativeCutouts,
  });
  assert.equal(cnc.cutoutOps.length, 1);
  assert.equal(cnc.cutoutOps[0].pocketDepthMm, 12);

  const dxfSheet = generateSingleSheetDxfString({
    sheetNumber: 1,
    width: 2440,
    height: 1220,
    trim: 10,
    efficiency: 70,
    parts: [
      {
        id: 'p_door',
        label: 'درب',
        x: 50,
        y: 50,
        width: 597,
        height: 747,
        cutouts: prod.negativeCutouts,
      },
      {
        ...prod.positiveParts[0],
        x: 700,
        y: 50,
        width: prod.positiveParts[0].w,
        height: prod.positiveParts[0].h,
      },
    ],
  });
  assert.ok(dxfSheet.includes('CIRCLE'));
  assert.ok(dxfSheet.includes('ARC'));

  // Verify Door DXF export also includes door cncShapes
  const doorDxf = generateDoorDxfString({
    width: 597,
    height: 747,
    style: 'flat',
    cncShapes: [unit.cncShapes[0]],
  });
  assert.ok(doorDxf.includes('CIRCLE'));
});

// ── 6. Per-Unit Production Tab SSOT Parity with Order Cart
test('6. buildUnitProductionPackage SSOT matches registerWallUnitToOrder with canonical Persian station routing', async () => {
  assert.equal(STATION_LABELS_FA.SAW, 'برش');
  assert.equal(STATION_LABELS_FA.EDGE, 'نوارلبه');

  const useDoorStore = await getUseDoorStore();
  useDoorStore.getState().resetAll();
  const unit = useDoorStore.getState().wallUnits[0];
  useDoorStore.getState().addUnitCncShape(unit.id, {
    shape: 'rounded_rect',
    targetFace: 'door',
    operation: 'positive',
    xMm: 240,
    yMm: 300,
    widthMm: 160,
    heightMm: 120,
    cornerRadiusMm: 20,
    depthMm: 14,
  });

  const targetUnit = useDoorStore.getState().wallUnits.find((u) => u.id === unit.id);
  const ssot = buildUnitProductionPackage(targetUnit, {
    catalogs: useDoorStore.getState().catalogs,
    roomConfig: useDoorStore.getState().roomConfig,
  });
  const saved = useDoorStore.getState().registerWallUnitToOrder(targetUnit);
  const cartItem = useDoorStore.getState().orderList.find((o) => o.id === saved?.id);
  assert.ok(cartItem);
  assert.equal(cartItem.parts.length, ssot.parts.length);
  for (let i = 0; i < ssot.parts.length; i++) {
    assert.equal(cartItem.parts[i].width, ssot.parts[i].width);
    assert.equal(cartItem.parts[i].length, ssot.parts[i].length);
    assert.deepEqual(cartItem.parts[i].canonicalStationCodes, ssot.parts[i].canonicalStationCodes);
  }
  assert.ok(ssot.parts.some((p) => p.stationFlowLabels.includes('برش')));
  assert.ok(ssot.parts.some((p) => p.partType === 'cnc_positive_volume'));
});

// ── 7. Multi-Angle Wall Chain Presets, ±135°, Preview SVG & DXF
test('7. Multi-Angle Wall Chain supports +-135deg, live preview bounds, store add/append/clear & DXF export', async () => {
  assert.ok(WALL_TURN_PRESETS.some((p) => p.deg === 135));
  assert.ok(WALL_TURN_PRESETS.some((p) => p.deg === -135));
  assert.ok(MULTI_WALL_PRESETS.some((p) => p.id === 'double_l_90'));

  const preview = buildMultiWallPreviewPoints([
    { lengthMm: 2000, turnDeg: 0 },
    { lengthMm: 1500, turnDeg: 90 },
    { lengthMm: 1000, turnDeg: -45 },
  ]);
  assert.equal(preview.points.length, 4);
  assert.equal(preview.totalLengthMm, 4500);
  assert.ok(preview.bbox.maxY > preview.bbox.minY);

  const useDoorStore = await getUseDoorStore();
  useDoorStore.getState().resetAll();
  const initialWalls = useDoorStore.getState().addMultiAngleWallChain([
    { lengthMm: 2200, turnDeg: 0 },
    { lengthMm: 1400, turnDeg: 90 },
  ]);
  assert.equal(initialWalls.length, 2);

  const appended = useDoorStore.getState().appendSegmentToMultiWallChain({
    lengthMm: 1100,
    turnDeg: 90,
  });
  assert.ok(appended);
  assert.equal(appended.headingDeg, 180);
  assert.equal(appended.x1, initialWalls[1].x2);
  assert.equal(appended.y1, initialWalls[1].y2);

  const dxf = buildCadBlueprintDxfString(
    useDoorStore.getState().cadEntities,
    useDoorStore.getState().wallUnits,
    useDoorStore.getState().roomConfig,
  );
  assert.ok(dxf.includes('LWPOLYLINE') || dxf.includes('LINE'));

  useDoorStore.getState().clearMultiAngleWallChains();
  const remainingMulti = useDoorStore.getState().cadEntities.filter((e) => e.isMultiWallChain);
  assert.equal(remainingMulti.length, 0);
});
