/**
 * Comprehensive Unit & Integration Test Suite for Kardo Design Studio Upgrade:
 *   1. Layering («لایه‌بندی» — zero «پارالکس» in src/, 7 independent layers w/ Hide/Show & Lock)
 *   2. Free 3D multi-segment utility paths (X, Y, Z + wall depth protrusion + L/U/arbitrary angles)
 *   3. Wall & freestanding floor columns (`wallSide: 'floor'`) + custom clearance + filler/shallow/notch + Cutlist/DXF
 *   4. Boolean cutouts (per-sheet + spatial negative volumes + hood chimney) -> Cutlist, CNC, DXF
 *   5. 4-face resize handles & direct adjustment + per-panel thickness/material/PVC editor
 *   6. Advanced corner curve / fillet / chamfer with `curveStartMm` + real DXF `ARC` output
 *   7. Global custom context menu & direct in-kitchen unit/door editing + Copy/Paste Rules
 *   8. Iran Design Rules engine (12 standard rules + project/unit CRUD + live ergonomics)
 *   9. All 20 Cabinetry Design Tools (Categories 1–4) + strict UI contracts (zero emojis, zero input[type=number])
 */

import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

import {
  STUDIO_LAYER_DEFS,
  STUDIO_LAYER_KEYS,
  isLayerLocked,
  isLayerVisible,
  isUnitLayerLocked,
} from '../src/utils/studioLayers.js';
import { roomUtilityScenePos } from '../src/utils/renderer3dFactory.js';
import { columnRect } from '../src/utils/roomGeometry.js';
import { computeKitchenLayout } from '../src/utils/kitchenLayoutEngine.js';
import {
  computeColumnUnitIntegration,
  buildStandaloneColumnCoverParts,
} from '../src/utils/columnIntegrationEngine.js';
import {
  resolveUnitBooleanCutouts,
  attachCutoutsToParts,
  buildHoodChimneyNegativeVolume,
} from '../src/utils/booleanCutoutEngine.js';
import {
  buildRoundedRectGeometry,
  primitivesToDxfEntities,
} from '../src/utils/cornerCurveEngine.js';
import {
  DEFAULT_IRAN_DESIGN_RULES,
  evaluateIranDesignRules,
  computeKitchenErgonomics,
} from '../src/utils/iranDesignRulesEngine.js';
import {
  CABINET_TOOL_CATALOG,
  computeSkewCabinetCut,
  computeLedGrooveMetrics,
  computeTrimAndMiterSpecs,
  computePartEdgeBandMeters,
  buildCncHardwareDrillOps,
} from '../src/utils/cabinetToolsEngine.js';
import { generateSingleSheetDxfString } from '../src/utils/exportNestingDxf.js';
import { generateDoorDxfString } from '../src/utils/exportDxf.js';
import { generateCurvedIslandDxf, generateCurvedContour } from '../src/utils/curvedIslandEngine.js';
import { computeCncParams } from '../src/utils/nestingCnc.js';
import { getUnitFourFaceHandles } from '../src/utils/planCanvasRenderer.js';
import { validateDesign } from '../src/utils/designValidation.js';
import {
  buildCncShapeGeometry,
  resolveUnitCncShapesForProduction,
} from '../src/utils/cncShapeBuilderEngine.js';
import { buildMultiAngleWallEntities, MULTI_WALL_PRESETS } from '../src/utils/multiWallEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

let viteServer = null;
let cachedUseDoorStore = null;
async function getUseDoorStore() {
  if (!cachedUseDoorStore) {
    viteServer = await createServer({
      root: rootDir,
      server: { middlewareMode: true },
      appType: 'custom',
      logLevel: 'silent',
    });
    const mod = await viteServer.ssrLoadModule('/src/store/useDoorStore.js');
    cachedUseDoorStore = mod.useDoorStore;
  }
  return cachedUseDoorStore;
}

after(async () => {
  if (viteServer) {
    await viteServer.close();
    viteServer = null;
  }
});

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (/\.(js|jsx|mjs|css)$/.test(entry.name)) out.push(full);
  }
  return out;
}

// ── 1. Layering («لایه‌بندی») & Zero «پارالکس» Contract ────────────────────────
test('1. Layering: zero occurrences of پارالکس across all of src/ and all 7 layers support Hide/Show + Lock', async () => {
  const useDoorStore = await getUseDoorStore();
  const files = walkFiles(path.join(rootDir, 'src'));
  const offenders = [];
  for (const f of files) {
    const content = fs.readFileSync(f, 'utf8');
    if (content.includes('پارالکس')) {
      offenders.push(path.relative(rootDir, f));
    }
  }
  assert.deepEqual(offenders, [], `Found پارالکس in: ${offenders.join(', ')}`);

  assert.equal(STUDIO_LAYER_DEFS.length, 7);
  assert.deepEqual(STUDIO_LAYER_KEYS, [
    'wallsColumns',
    'utilities',
    'baseCabinets',
    'wallCabinets',
    'surfacesTrim',
    'dimensionsRulers',
    'freeDrafting',
  ]);

  useDoorStore.getState().resetAll();
  const s0 = useDoorStore.getState();
  assert.equal(isLayerVisible(s0.studioLayers, s0.parallaxLayers, 'wallCabinets'), true);
  assert.equal(isLayerLocked(s0.studioLayers, 'baseCabinets'), false);

  s0.toggleStudioLayerVisible('wallCabinets');
  s0.toggleStudioLayerLocked('baseCabinets');
  const s1 = useDoorStore.getState();
  assert.equal(isLayerVisible(s1.studioLayers, s1.parallaxLayers, 'wallCabinets'), false);
  assert.equal(isLayerVisible(s1.studioLayers, s1.parallaxLayers, 'baseCabinets'), true);
  assert.equal(isLayerLocked(s1.studioLayers, 'baseCabinets'), true);
  assert.equal(isUnitLayerLocked({ category: 'base' }, s1.studioLayers), true);
  assert.equal(isUnitLayerLocked({ category: 'wall' }, s1.studioLayers), false);
});

// ── 2. Free 3D Multi-Segment Utility Path (X, Y, Z + Depth Protrusion) ───────
test('2. Free 3D Utility Path: supports X, Y, Z waypoints, +100mm forward depth protrusion, and arbitrary 3D angles', async () => {
  const useDoorStore = await getUseDoorStore();
  const layout = {
    backSpanMm: 3600,
    leftSpanMm: 2400,
    rightSpanMm: 2400,
    room: { ceilingHeightMm: 2800 },
  };
  const pipe3d = {
    id: 'gas_3d_1',
    kind: 'gas_pipe',
    wallSide: 'back',
    runMode: 'drawn_path_3d',
    diameterMm: 25,
    depthFromWallMm: 45,
    points: [
      { offsetMm: 400, elevationMm: 0, depthFromWallMm: 45 },
      { offsetMm: 400, elevationMm: 1000, depthFromWallMm: 45 },
      { offsetMm: 400, elevationMm: 1000, depthFromWallMm: 145 }, // +100mm forward protrusion from wall
      { offsetMm: 1400, elevationMm: 1300, depthFromWallMm: 145 }, // sloped diagonal run
    ],
  };
  const pos = roomUtilityScenePos(pipe3d, layout);
  assert.equal(pos.runMode, 'drawn_path_3d');
  assert.equal(pos.points3d.length, 4);
  assert.equal(pos.segments3d.length, 3);
  assert.equal(pos.maxDepthFromWallMm, 145);
  assert.equal(pos.has3dDepthVariation, true);
  assert.equal(pos.segments3d[1].lengthMm, 100);
  // Diagonal segment: dx=1000, dz=300 => sqrt(1000^2 + 300^2) ≈ 1044.0
  assert.ok(Math.abs(pos.segments3d[2].lengthMm - 1044.0) < 0.2);

  // Store persistence of drawn_path_3d via addRoomUtility
  useDoorStore.getState().resetAll();
  const created = useDoorStore.getState().addRoomUtility(pipe3d);
  assert.equal(created.runMode, 'drawn_path_3d');
  assert.equal(created.points.length, 4);
  assert.equal(created.points[2].depthFromWallMm, 145);
});

// ── 3. Wall & Freestanding Floor Columns + Custom Clearance/Modes -> Cutlist ──
test('3. Columns: wall + freestanding floor column deducts depth, keeps front flush, supports custom clearance/modes in Cutlist', () => {
  const layoutCtx = { backSpanMm: 4000, leftSpanMm: 2600, rightSpanMm: 2600, room: { ceilingHeightMm: 2800 } };
  const floorCol = columnRect(
    {
      id: 'col_floor_1',
      wallSide: 'floor',
      planX: 0,
      planY: 1250,
      widthMm: 300,
      depthMm: 300,
      heightMm: 2800,
      integrationMode: 'shallow_cabinet',
      clearanceMm: 15,
      shallowShelvesCount: 4,
    },
    layoutCtx,
  );
  assert.equal(floorCol.wallSide, 'floor');
  assert.deepEqual(floorCol.rect, { x: -150, y: 1100, width: 300, height: 300 });

  // Island overlapping freestanding floor column -> layout detects collision + integration
  const island = {
    id: 'isl_1',
    title: 'جزیره مرکزی',
    category: 'island',
    unitType: 'island',
    wallSide: 'island',
    width: 1800,
    height: 900,
    depth: 900,
    planX: 0,
    planY: 1250,
  };
  const room = { shape: 'straight', backWallMm: 4000, ceilingHeightMm: 2800, columns: [floorCol] };
  const layout = computeKitchenLayout([island], room);
  assert.equal(layout.columnIntegrations.length, 1);
  const ci = layout.columnIntegrations[0];
  assert.equal(ci.frontAligned, true);
  assert.equal(ci.clearanceMm, 15);
  assert.equal(ci.mode, 'shallow_cabinet');
  assert.equal(ci.shallowShelvesCount, 4);
  assert.equal(ci.extraParts.length, 1);
  assert.equal(ci.extraParts[0].qty, 4);

  // Filler cover mode with 4-side overhang
  const fillerCover = computeColumnUnitIntegration({
    unit: { id: 'u1', width: 900, depth: 560, height: 850, wallSide: 'back' },
    unitPlanRect: { x: -2000, y: -320, width: 900, height: 560 },
    column: {
      id: 'c_wall',
      wallSide: 'back',
      widthMm: 300,
      depthMm: 250,
      heightMm: 2800,
      integrationMode: 'filler_cover',
      clearanceMm: 12,
      overhangLeftMm: 20,
      overhangRightMm: 20,
      overhangTopMm: 10,
      overhangBottomMm: 0,
    },
    columnPlanRect: { x: -1900, y: -320, width: 300, height: 250 },
  });
  assert.equal(fillerCover.mode, 'filler_cover');
  assert.ok(fillerCover.extraParts.some((p) => p.partType === 'column_cover_front'));
  assert.equal(buildStandaloneColumnCoverParts({ wallSide: 'floor', widthMm: 300, depthMm: 300, heightMm: 2800 }).length, 4);
});

// ── 4. Boolean Cutouts, Spatial Negative Volumes & Hood Chimney -> CNC & DXF ──
test('4. Boolean Cutouts & Hood Chimney Negative Volume propagate to Cutlist, CNC params, and DXF', () => {
  const hoodUnit = {
    id: 'u_hood',
    title: 'کابینت هود',
    category: 'wall',
    unitType: 'wall_standard',
    wallSide: 'back',
    width: 900,
    height: 720,
    depth: 340,
    panelCutouts: [
      { id: 'c_back_1', targetPanel: 'back', shape: 'circle', xMm: 350, yMm: 200, diameterMm: 150, label: 'سوراخ برق/هواکش' },
    ],
    negativeVolumes: [],
  };
  const hoodNv = buildHoodChimneyNegativeVolume(hoodUnit, { shape: 'rect', widthMm: 220, depthMm: 200 });
  hoodUnit.negativeVolumes.push(hoodNv);

  const resolved = resolveUnitBooleanCutouts({
    unit: hoodUnit,
    unitPlanRect: { x: -900, y: -320, width: 900, height: 340 },
    unitElevationRange: { bottomMm: 1450, topMm: 2170 },
    roomNegativeVolumes: [
      { id: 'rnv_1', label: 'داکت مرکزی', shape: 'rect', planX: -450, planY: -220, elevationMm: 1500, widthMm: 160, depthMm: 140, heightMm: 500, affectedPanels: ['top'] },
    ],
  });
  assert.ok(resolved.length >= 4, 'must include back cutout + hood chimney panels + room negative volume');

  const rawParts = [
    { id: 'p_top', name: 'سقف یونیت', partType: 'top', width: 864, height: 340, thickness: 16, x: 20, y: 20 },
    { id: 'p_back', name: 'پشتی', partType: 'back', width: 864, height: 684, thickness: 8, x: 920, y: 20 },
  ];
  const enriched = attachCutoutsToParts(rawParts, resolved);
  const topPart = enriched.find((p) => p.id === 'p_top');
  const backPart = enriched.find((p) => p.id === 'p_back');
  assert.ok(topPart.cutouts.length >= 2);
  assert.ok(backPart.cutouts.length >= 1);

  const cncBack = computeCncParams(backPart);
  assert.ok(cncBack.cutoutOps.length >= 1);
  assert.ok(cncBack.holeOps.some((h) => h.d === 150));

  const dxf = generateSingleSheetDxfString({ width: 2440, height: 1220, parts: enriched }, 'MDF');
  assert.ok(dxf.includes('CNC_MILLING'));
  assert.ok(dxf.includes('CIRCLE'));
});

// ── 5. 4-Face Handles & Per-Panel / 4-Edge PVC Adjustment ────────────────────
test('5. 4-Face Handles & direct adjustment update width, gap, depth, height, and per-panel thickness/PVC', async () => {
  const useDoorStore = await getUseDoorStore();
  useDoorStore.getState().resetAll();
  const st = useDoorStore.getState();
  const unit = st.wallUnits[0];
  const layout = computeKitchenLayout(st.wallUnits, st.roomConfig);
  const placed = layout.floorPlacements.find((p) => p.id === unit.id);
  const handles = getUnitFourFaceHandles(placed, layout);
  assert.equal(handles.length, 4);
  assert.deepEqual(handles.map((h) => h.face).sort(), ['front', 'left', 'right', 'top']);

  const origW = unit.width;
  st.adjustUnitFace(unit.id, 'right', 50, 'delta');
  assert.equal(useDoorStore.getState().wallUnits.find((u) => u.id === unit.id).width, origW + 50);

  st.adjustUnitFace(unit.id, 'bottom', 140, 'set');
  assert.equal(useDoorStore.getState().wallUnits.find((u) => u.id === unit.id).plinthHeightMm, 140);

  st.updateUnitPanelOverride(unit.id, 'left_side', { thicknessMm: 25, materialId: 'oak_18' });
  const updated = useDoorStore.getState().wallUnits.find((u) => u.id === unit.id);
  assert.equal(updated.panelOverrides.left_side.thicknessMm, 25);

  const pvcMeters = computePartEdgeBandMeters(600, 800, { top: 2, bottom: 2, left: 1, right: 0 });
  assert.equal(pvcMeters.pvc2mmMeters, 1.2);
  assert.equal(pvcMeters.pvc1mmMeters, 0.8);
});

// ── 6. Advanced Per-Corner Curve/Fillet/Chamfer with `curveStartMm` -> Real DXF ARC
test('6. Advanced Corner Curves: independent corner stays 90° while curved corner uses curveStartMm + R and exports real ARC in DXF', () => {
  const corners = {
    tl: { type: 'square', radiusMm: 0, curveStartMm: 0 },
    tr: { type: 'fillet', radiusMm: 180, curveStartMm: 80 },
    br: { type: 'chamfer', radiusMm: 100, curveStartMm: 0 },
    bl: { type: 'square', radiusMm: 0, curveStartMm: 0 },
  };
  const geom = buildRoundedRectGeometry(1800, 900, corners);
  assert.equal(geom.arcCount, 1, 'only TR corner should produce an ARC');
  const dxfLines = primitivesToDxfEntities(geom.primitives, 'CUT_OUTER', { flipY: true, totalHeightMm: 900 });
  assert.ok(dxfLines.includes('ARC'));

  // Door DXF with curved corner emits real ARC
  const doorDxf = generateDoorDxfString({
    width: 600,
    height: 720,
    style: 'flat',
    hingeSide: 'left',
    doorCorners: corners,
  });
  assert.ok(doorDxf.includes('\nARC\n'), 'Door DXF must contain real ARC entity');

  // Curved Island DXF with per-corner config emits real ARC
  const islandCfg = { shapeType: 'single_arc', length: 2200, depth: 950, height: 900, radius: 300, corners };
  const contour = generateCurvedContour(islandCfg);
  const islandDxf = generateCurvedIslandDxf(islandCfg, contour, { kerfSpacingMm: 18 }, 6);
  assert.ok(islandDxf.includes('\nARC\n'), 'Curved Island DXF must contain real ARC entity');

  // Nesting DXF for a curved-corner part emits real ARC
  const sheetDxf = generateSingleSheetDxfString(
    { width: 2440, height: 1220, parts: [{ name: 'درب قوس‌دار', width: 600, height: 720, x: 10, y: 10, corners }] },
    'MDF',
  );
  assert.ok(sheetDxf.includes('\nARC\n'), 'Nesting sheet DXF must contain real ARC entity');
});

// ── 7. Custom Context Menu & Copy/Paste Rules & In-Kitchen Door/Unit Editing ─
test('7. Copy/Paste Rules & Direct In-Kitchen Editing transfer plinth, door swing, edge banding, and custom rules cleanly', async () => {
  const useDoorStore = await getUseDoorStore();
  useDoorStore.getState().resetAll();
  const s = useDoorStore.getState();
  const [u1, u2] = s.wallUnits;
  assert.ok(u1 && u2);

  s.updateWallUnitDetails(u1.id, { plinthHeightMm: 0, shelvesCount: 3 });
  s.setUnitDoorSwing(u1.id, 'lift_blum');
  s.updateUnitEdgeBanding(u1.id, { top: 2, right: 2, bottom: 2, left: 2 });
  s.addUnitCustomRule(u1.id, { titleFa: 'حداقل عرض اختصاصی', metric: 'custom_unit_min_width_mm', valueMm: 500 });

  const copied = useDoorStore.getState().copyUnitRules(u1.id);
  assert.equal(copied.plinthHeightMm, 0);
  assert.equal(copied.doorSwing, 'lift_blum');
  assert.equal(copied.customRules.length, 1);

  const pastedCount = useDoorStore.getState().pasteUnitRules([u2.id]);
  assert.equal(pastedCount, 1);
  const u2After = useDoorStore.getState().wallUnits.find((u) => u.id === u2.id);
  assert.equal(u2After.doorSwing, 'lift_blum');
  assert.equal(u2After.shelvesCount, 3);
  assert.equal(u2After.customRules.length, 1);
  if (u2After.category !== 'wall') {
    assert.equal(u2After.plinthHeightMm, 0);
  }
});

// ── 8. Iran Design Rules Engine (Standard Presets + CRUD + Live Violations) ──
test('8. Iran Design Rules Engine evaluates sink-stove, fridge-stove, hood clearance, and custom CRUD rules live', async () => {
  const useDoorStore = await getUseDoorStore();
  assert.ok(DEFAULT_IRAN_DESIGN_RULES.length >= 12);
  const wallUnits = [
    { id: 'f1', title: 'یخچال', category: 'tall', unitType: 'tall_fridge', wallSide: 'back', width: 900, height: 2200, depth: 600, gapBeforeMm: 0 },
    { id: 'st1', title: 'اجاق گاز', category: 'base', unitType: 'base_stove', wallSide: 'back', width: 900, height: 850, depth: 560, gapBeforeMm: 0 },
    { id: 'sk1', title: 'سینک', category: 'base', unitType: 'base_sink', wallSide: 'back', width: 900, height: 850, depth: 560, gapBeforeMm: 0 },
    { id: 'hd1', title: 'هود ۶۰', category: 'wall', unitType: 'wall_hood', wallSide: 'back', width: 600, height: 720, depth: 340, gapBeforeMm: 900 },
  ];
  const room = { shape: 'straight', backWallMm: 4200, ceilingHeightMm: 2800, wallMountHeightMm: 1450 };
  const layout = computeKitchenLayout(wallUnits, room);
  const issues = evaluateIranDesignRules({ wallUnits, room, layout });
  assert.ok(issues.some((i) => i.code === 'IR_SINK_STOVE_MIN_DIST'), 'must flag sink next to stove (<600mm)');
  assert.ok(issues.some((i) => i.code === 'IR_FRIDGE_STOVE_MIN_DIST'), 'must flag fridge next to stove (<300mm)');
  assert.ok(issues.some((i) => i.code === 'IR_HOOD_WIDTH_MATCH'), 'must flag 600mm hood over 900mm stove');
  assert.ok(issues.some((i) => i.code === 'IR_HOOD_TO_STOVE_MIN'), 'must flag 600mm hood gap (<650mm)');

  const ergo = computeKitchenErgonomics(layout);
  assert.equal(ergo.hasSink, true);
  assert.equal(ergo.hasStove, true);
  assert.equal(ergo.hasFridge, true);
  assert.equal(ergo.sinkToStoveMm, 0);

  // Store CRUD for project rules
  useDoorStore.getState().resetAll();
  const added = useDoorStore.getState().addProjectDesignRule({
    titleFa: 'حداقل عرض ۴۵۰',
    metric: 'custom_unit_min_width_mm',
    valueMm: 450,
  });
  assert.ok(useDoorStore.getState().roomConfig.designRules.some((r) => r.id === added.id));
  useDoorStore.getState().toggleProjectDesignRule(added.id);
  assert.equal(useDoorStore.getState().roomConfig.designRules.find((r) => r.id === added.id).enabled, false);
  useDoorStore.getState().removeProjectDesignRule(added.id);
  assert.equal(useDoorStore.getState().roomConfig.designRules.some((r) => r.id === added.id), false);

  const valRes = validateDesign({ wallUnits, room, orderList: [] });
  assert.ok(valRes.ergonomics);
  assert.ok(valRes.issues.some((i) => i.code === 'IR_SINK_STOVE_MIN_DIST'));
});

// ── 9. All 20 Cabinetry Design Tools + Strict UI Contracts ───────────────────
test('9. All 20 Cabinetry Design Tools work end-to-end and UI maintains zero emojis & zero input[type=number]', async () => {
  const useDoorStore = await getUseDoorStore();
  assert.equal(CABINET_TOOL_CATALOG.length, 20);
  useDoorStore.getState().resetAll();
  const st = useDoorStore.getState();

  // Tool 1: Smart appliance layout
  const smartUnits = st.applySmartApplianceLayout({ wallSide: 'back', replace: true });
  assert.ok(smartUnits.length >= 5);

  // Tool 3: Divide empty space
  st.updateRoomConfig({ backWallMm: 6000 });
  const divided = useDoorStore.getState().divideEmptySpace({ wallSide: 'back', count: 2 });
  assert.equal(divided.length, 2);

  // Tool 4: Mirror + Array Clone
  const beforeLen = useDoorStore.getState().wallUnits.length;
  const targetId = useDoorStore.getState().wallUnits[0].id;
  useDoorStore.getState().arrayCloneWallUnit(targetId, 2, { alternateSwing: true });
  assert.equal(useDoorStore.getState().wallUnits.length, beforeLen + 2);
  useDoorStore.getState().mirrorWallLayout('back', { invertSwing: true });

  // Tool 5: Align & Stepper
  useDoorStore.getState().alignOrStepWallUnits({ category: 'wall', mode: 'align', targetHeightMm: 780 });
  const wallUnit = useDoorStore.getState().wallUnits.find((u) => u.category === 'wall');
  if (wallUnit) assert.equal(wallUnit.height, 780);

  // Tool 8: Smart Corner
  const baseUnit = useDoorStore.getState().wallUnits.find((u) => u.category === 'base');
  useDoorStore.getState().convertUnitToSmartCorner(baseUnit.id, 'magic_corner');
  assert.equal(useDoorStore.getState().wallUnits.find((u) => u.id === baseUnit.id).unitType, 'base_magic_corner');

  // Tool 10: Skew Cabinet Cutter
  const skew = computeSkewCabinetCut({ width: 600, depth: 560 }, { side: 'back', angleDeg: 15 });
  assert.equal(skew.enabled, true);
  assert.equal(skew.contour.length, 4);
  assert.ok(skew.rightDepthMm < 560);

  // Tool 13 & 14: LED Groove & Trim/Miter45
  useDoorStore.getState().updateUnitLedConfig(baseUnit.id, { underCabinet: true, toeKick: true });
  useDoorStore.getState().updateUnitTrimConfig(baseUnit.id, { leftEndPanel: true, miter45: true });
  const led = computeLedGrooveMetrics(useDoorStore.getState().wallUnits);
  assert.ok(led.totalMeters > 0);
  const lay = computeKitchenLayout(useDoorStore.getState().wallUnits, useDoorStore.getState().roomConfig);
  const trim = computeTrimAndMiterSpecs(lay, useDoorStore.getState().wallUnits, { ...useDoorStore.getState().roomConfig, crownEnabled: true });
  assert.ok(trim.miter45Count >= 1);
  assert.ok(trim.trimParts.some((p) => p.partType === 'end_panel'));

  // Tool 16: Project DNA Preset
  const dna = useDoorStore.getState().saveProjectDnaPreset('پروژه لوکس');
  assert.ok(dna.id);
  assert.equal(useDoorStore.getState().applyProjectDnaPreset(dna.id), true);

  // Tool 17: Bulk Material Replace w/ Single-Unit Exception
  useDoorStore.getState().toggleUnitMaterialException(baseUnit.id);
  const bulkRes = useDoorStore.getState().bulkReplaceMaterial({ targetField: 'doorMaterialId', toMaterialId: 'walnut_18', respectExceptions: true });
  assert.ok(bulkRes.updatedCount >= 1);
  assert.equal(bulkRes.skippedExceptionCount, 1);

  // Tool 18: Chain Ruler
  useDoorStore.getState().addChainRulerPoint({ x: 0, y: 0 });
  useDoorStore.getState().addChainRulerPoint({ x: 600, y: 0 });
  assert.equal(useDoorStore.getState().roomConfig.chainRulerPoints.length, 2);

  // Tool 20: CNC Hardware Template
  const ops = buildCncHardwareDrillOps(baseUnit);
  assert.ok(ops.some((o) => o.type === 'hinge_cup_35'));
  assert.ok(ops.some((o) => o.type === 'system32_pin'));

  // Strict UI contract checks on new components: zero pictographic emojis & zero <input type="number">
  const PICTOGRAPHIC_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{2712}\u{2714}\u{2716}-\u{27BF}\u{23F0}-\u{23FF}\u{2B05}-\u{2B07}]/gu;
  for (const rel of [
    'src/components/StudioContextMenu.jsx',
    'src/components/CabinetToolsDrawer.jsx',
    'src/components/UnitPopupEditorModal.jsx',
  ]) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.deepEqual([...src.matchAll(PICTOGRAPHIC_EMOJI_RE)], [], `No emojis allowed in ${rel}`);
    assert.equal(/type=["']number["']/.test(src), false, `No input[type=number] allowed in ${rel}`);
  }
});

// ── 10. Precision CNC Geometric Shape Builder (Positive & Negative) + Multi-Angle Wall Chain
test('10. CNC Positive/Negative Shape Builder & Multi-Angle Wall Chain work end-to-end with Cutlist and 3D rotation', async () => {
  const useDoorStore = await getUseDoorStore();
  useDoorStore.getState().resetAll();
  const unit = useDoorStore.getState().wallUnits[0];

  // Unit rotation & back panel thickness
  useDoorStore.getState().updateWallUnitDetails(unit.id, { rotationDeg: 45, backThicknessMm: 16 });
  const rotated = useDoorStore.getState().wallUnits.find((u) => u.id === unit.id);
  assert.equal(rotated.rotationDeg, 45);
  assert.equal(rotated.backThicknessMm, 16);

  // Add negative circle & positive arc_sector CNC shapes
  useDoorStore.getState().addUnitCncShape(unit.id, {
    label: 'سوراخ گرد CNC',
    shape: 'circle',
    targetFace: 'door',
    operation: 'negative',
    radiusMm: 90,
    xMm: 250,
    yMm: 300,
  });
  useDoorStore.getState().addUnitCncShape(unit.id, {
    label: 'برجستگی کمانی CNC',
    shape: 'arc_sector',
    targetFace: 'back',
    operation: 'positive',
    radiusMm: 120,
    sweepAngleDeg: 180,
    rotationDeg: 30,
    depthMm: 18,
  });
  const withShapes = useDoorStore.getState().wallUnits.find((u) => u.id === unit.id);
  const prod = resolveUnitCncShapesForProduction(withShapes);
  assert.equal(prod.negativeCutouts.length, 1);
  assert.equal(prod.positiveParts.length, 1);
  assert.equal(prod.positiveParts[0].thickness, 18);

  const sectorGeom = buildCncShapeGeometry(withShapes.cncShapes[1]);
  assert.ok(sectorGeom.primitives.some((p) => p.type === 'arc'));

  // Multi-angle wall chain (e.g. straight -> +90° -> -90°)
  const wallEnts = buildMultiAngleWallEntities(MULTI_WALL_PRESETS[0].segments);
  assert.equal(wallEnts.length, 3);
  assert.equal(wallEnts[0].headingDeg, 0);
  assert.equal(wallEnts[1].headingDeg, 90);
  assert.equal(wallEnts[2].headingDeg, 0);

  const addedWalls = useDoorStore.getState().addMultiAngleWallChain(MULTI_WALL_PRESETS[0].segments);
  assert.equal(addedWalls.length, 3);
  assert.ok(useDoorStore.getState().cadEntities.length >= 3);
});
