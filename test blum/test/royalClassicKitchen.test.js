/**
 * Comprehensive verification suite for FK-00 Royal Classic Membrane Kitchen:
 *   - Material & PBR mapping (`granite_brown_gold` stone + `hw_carved_capital`)
 *   - Flagship `FK-00` catalog record (`royal_ivory_granite`, 11 units, U-shape room + classic crown + island sink utilities)
 *   - Workshop engineering templates (`ut_classic_mantle_hood`, `ut_island_royal_classic`) -> Cutlist, CNC, Hardware & SSOT routing
 *   - Store `applyCatalogDesign` + `syncKitchenToOrder` end-to-end
 *   - UI component contracts (zero pictographic emojis, zero <input type="number">, zero پارالکس)
 */

import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

import { MATERIALS_CATALOG } from '../src/utils/materialsConfig.js';
import { resolvePbr } from '../src/utils/pbrMaterials.js';
import {
  getCategoryReadyDesigns,
  clearCategoryReadyDesignsCache,
} from '../src/utils/designCatalogEngine.js';
import { buildUnitFromTemplate } from '../src/utils/unitTemplateEngine.js';
import { buildUnitProductionPackage } from '../src/utils/unitProductionSsot.js';
import { buildDefaultCatalogs } from '../src/utils/catalogDefaults.js';
import { validateDesign } from '../src/utils/designValidation.js';
import { computeKitchenLayout } from '../src/utils/kitchenLayoutEngine.js';
import { unitPlanRect } from '../src/utils/roomGeometry.js';
import { roomUtilityScenePos } from '../src/utils/renderer3dFactory.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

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

test('1. Granite Brown Gold & Fluted Cream Tile PBR stone mappings and carved capital hardware exist', () => {
  assert.ok(MATERIALS_CATALOG.granite_brown_gold);
  assert.equal(MATERIALS_CATALOG.granite_brown_gold.color, '#7c5a3c');
  const pbr = resolvePbr('granite_brown_gold');
  assert.equal(pbr.known, true);
  assert.equal(pbr.kind, 'stone');

  assert.ok(MATERIALS_CATALOG.fluted_cream_tile);
  const bsPbr = resolvePbr('fluted_cream_tile');
  assert.equal(bsPbr.known, true);
  assert.equal(bsPbr.kind, 'stone');

  const cats = buildDefaultCatalogs();
  assert.ok(cats.hardware.some((h) => h.id === 'hw_carved_capital'));
});

test('2. FK-00 Royal Classic Membrane Kitchen is #1 in full_kitchen with 23 aligned units, zero blockers/warnings, and >=1050mm walkways', () => {
  clearCategoryReadyDesignsCache();
  const list = getCategoryReadyDesigns('full_kitchen');
  assert.equal(list.length, 500);
  const fk00 = list[0];
  assert.equal(fk00.code, 'FK-00');
  assert.equal(fk00.id, 'fk_royal_classic_membrane_island');
  assert.equal(fk00.paletteId, 'royal_ivory_granite');
  assert.equal(fk00.doorStyle, 'raised_panel');
  assert.equal(fk00.handleStyle, 'knob');
  assert.equal(fk00.scope, 'kitchen');
  assert.equal(fk00.units.length, 23);

  assert.equal(fk00.roomConfig.shape, 'u_shape');
  assert.equal(fk00.roomConfig.crownEnabled, true);
  assert.equal(fk00.roomConfig.crownStyle, 'classic');
  assert.equal(fk00.roomConfig.classicDecorEnabled, true);
  assert.equal(fk00.roomConfig.countertopMaterialId, 'granite_brown_gold');
  assert.equal(fk00.roomConfig.backsplashMaterialId, 'fluted_cream_tile');
  assert.ok(Array.isArray(fk00.roomConfig.utilities) && fk00.roomConfig.utilities.length >= 2);
  assert.ok(fk00.roomConfig.utilities.some((u) => u.isIslandUtility));

  assert.ok(fk00.units.some((u) => u.templateId === 'ut_classic_mantle_hood'));
  assert.ok(fk00.units.some((u) => u.templateId === 'ut_island_royal_classic'));
  assert.ok(fk00.units.some((u) => u.hasGasHob));
  assert.ok(fk00.units.some((u) => u.unitType === 'wall_glass'));
  assert.ok(fk00.units.some((u) => u.unitType === 'fridge_box'));

  const validation = validateDesign({ wallUnits: fk00.units, room: fk00.roomConfig, orderList: [] });
  assert.equal(
    validation.summary.blockers,
    0,
    `Expected 0 blockers, got: ${validation.issues.filter((i) => i.severity === 'blocker').map((i) => i.code).join(', ')}`,
  );
  assert.equal(
    validation.summary.warnings,
    0,
    `Expected 0 warnings, got: ${validation.issues.filter((i) => i.severity === 'warning').map((i) => i.code).join(', ')}`,
  );

  assert.equal(validation.ergonomics.hasSink, true);
  assert.equal(validation.ergonomics.hasStove, true);
  assert.equal(validation.ergonomics.hasFridge, true);
  assert.equal(validation.ergonomics.triangleStatus, 'optimal');
  assert.ok(validation.ergonomics.sinkToStoveMm >= 600);
  assert.ok(validation.ergonomics.stoveToFridgeMm >= 300);

  const layout = computeKitchenLayout(fk00.units, fk00.roomConfig);
  assert.ok(layout.remainingBackWallMm <= 50, `remainingBackWallMm=${layout.remainingBackWallMm}`);
  assert.ok(layout.remainingLeftWallMm <= 50, `remainingLeftWallMm=${layout.remainingLeftWallMm}`);
  assert.ok(layout.remainingRightWallMm <= 50, `remainingRightWallMm=${layout.remainingRightWallMm}`);

  const island = layout.islandPlacements[0];
  const islRect = unitPlanRect(island, layout, 'island');
  const backInnerY = -320 + 580;
  const leftInnerX = -layout.backSpanMm / 2 + 580;
  const rightInnerX = layout.backSpanMm / 2 - 580;
  const backWalkway = islRect.y - backInnerY;
  const leftWalkway = islRect.x - leftInnerX;
  const rightWalkway = rightInnerX - (islRect.x + islRect.width);
  assert.ok(backWalkway >= 1050, `backWalkway=${backWalkway}`);
  assert.ok(leftWalkway >= 1050, `leftWalkway=${leftWalkway}`);
  assert.ok(rightWalkway >= 1050, `rightWalkway=${rightWalkway}`);

  for (const ut of fk00.roomConfig.utilities) {
    const pos = roomUtilityScenePos(ut, layout);
    assert.ok(pos);
    if (ut.wallSide === 'floor') {
      assert.ok(pos.topMm <= 600, `floor utility ${ut.id} topMm=${pos.topMm} must stay below countertop`);
    }
  }
});

test('3. ut_classic_mantle_hood & ut_island_royal_classic generate realistic CNC parts, granite sink slab & balanced area', () => {
  const catalogs = buildDefaultCatalogs();

  const hood = buildUnitFromTemplate(
    'ut_classic_mantle_hood',
    {
      width: 1200,
      height: 800,
      depth: 420,
      mountHeightMm: 1550,
      doorStyle: 'raised_panel',
      doorMaterialId: 'raw_18',
      hoodStyle: 'classic_mantle',
    },
    catalogs,
  );
  assert.ok(hood.parts.some((p) => (p.name || '').includes('هود شومینه‌ای کلاسیک')));
  assert.ok(hood.parts.some((p) => (p.name || '').includes('ستون شیاردار چپ و راست')));
  assert.ok(hood.parts.some((p) => (p.name || '').includes('تاج پله‌ای بالای هود')));
  assert.ok(hood.hardwareList.some((h) => h.id === 'hw_carved_capital' && h.qty >= 2));

  const island = buildUnitFromTemplate(
    'ut_island_royal_classic',
    {
      width: 2200,
      height: 882,
      depth: 960,
      doorStyle: 'raised_panel',
      doorMaterialId: 'raw_18',
      countertopMaterialId: 'granite_brown_gold',
      islandStyle: 'royal_classic',
      hasIslandSink: true,
    },
    catalogs,
  );
  const graniteSlab = island.parts.find((p) => (p.name || '').includes('صفحه گرانیت'));
  assert.ok(graniteSlab);
  assert.equal(graniteSlab.materialId, 'granite_brown_gold');
  assert.equal(graniteSlab.hasSinkCutout, true);
  assert.ok(island.parts.some((p) => p.materialId === 'pvc_16'));
  assert.ok(island.parts.some((p) => (p.name || '').includes('ستون شیاردار کنج جزیره')));
  assert.ok(island.hardwareList.some((h) => h.id === 'hw_carved_capital' && h.qty === 4));
  assert.ok(island.zones?.[0]?.carcassDepth <= 600, `carcassDepth=${island.zones?.[0]?.carcassDepth}`);

  const totalAreaM2 = island.parts.reduce(
    (sum, p) => sum + ((Number(p.length) || 0) * (Number(p.width) || 0) * (Number(p.count) || 1)) / 1e6,
    0,
  );
  assert.ok(totalAreaM2 >= 10 && totalAreaM2 <= 18, `expected realistic island totalAreaM2 in [10,18], got ${totalAreaM2.toFixed(2)}`);

  const pkg = buildUnitProductionPackage(
    {
      id: 'test_royal_isl',
      templateId: 'ut_island_royal_classic',
      unitType: 'island',
      category: 'island',
      width: 2200,
      height: 882,
      depth: 960,
      doorStyle: 'raised_panel',
      islandStyle: 'royal_classic',
      hasIslandSink: true,
      countertopMaterialId: 'granite_brown_gold',
    },
    { catalogs },
  );
  assert.ok(pkg.parts.length >= 10);
  assert.ok(pkg.parts.some((p) => p.stationFlowLabels.includes('برش')));
  assert.ok(pkg.parts.some((p) => p.stationFlowLabels.includes('CNC')));
});

test('4. Store applyCatalogDesign(FK-00) clears cadEntities, solid wall_standard does not leak glass, & UI contracts hold', async () => {
  const useDoorStore = await getUseDoorStore();
  useDoorStore.getState().resetAll();
  useDoorStore.getState().addCadEntity({ type: 'wall', x1: 0, y1: 0, x2: 1200, y2: 0 });
  assert.ok(useDoorStore.getState().cadEntities.length >= 1);

  const list = getCategoryReadyDesigns('full_kitchen');
  const fk00 = list[0];

  useDoorStore.getState().applyCatalogDesign(fk00);
  const st = useDoorStore.getState();
  assert.equal(st.wallUnits.length, 23);
  assert.equal(st.cadEntities.length, 0, 'applyCatalogDesign(kitchen) must clear prior cadEntities');
  assert.equal(st.roomConfig.crownStyle, 'classic');
  assert.equal(st.roomConfig.countertopMaterialId, 'granite_brown_gold');
  assert.equal(st.roomConfig.classicDecorEnabled, true);

  st.syncKitchenToOrder();
  const afterSync = useDoorStore.getState();
  assert.ok(afterSync.orderList.length >= 1);

  const layoutSrc = fs.readFileSync(path.join(rootDir, 'src/components/KitchenWallLayout3D.jsx'), 'utf8');
  assert.equal(/const\s+isGlass\s*=\s*frontType\s*===\s*'glass'\s*;/.test(layoutSrc), true, 'solid units must not turn into glass via kitchen visualTraits.glassPanes');

  const PICTOGRAPHIC_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{2712}\u{2714}\u{2716}-\u{27BF}\u{23F0}-\u{23FF}\u{2B05}-\u{2B07}]/gu;
  for (const rel of [
    'src/components/ClassicJoinery3D.jsx',
    'src/components/ZoneUnit3D.jsx',
    'src/components/KitchenWallLayout3D.jsx',
    'src/components/DesignRealThumb.jsx',
  ]) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.deepEqual([...src.matchAll(PICTOGRAPHIC_EMOJI_RE)], [], `Zero pictographic emojis in ${rel}`);
    assert.equal(/type=["']number["']/.test(src), false, `Zero <input type="number"> in ${rel}`);
    assert.equal(/پارالکس/.test(src), false, `Zero پارالکس in ${rel}`);
  }
});
