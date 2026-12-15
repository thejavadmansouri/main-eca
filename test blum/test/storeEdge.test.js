import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

let viteServer = null;
async function getViteServer() {
  if (!viteServer) {
    viteServer = await createServer({
      root: rootDir,
      server: { middlewareMode: true },
      appType: 'custom',
      logLevel: 'silent',
    });
  }
  return viteServer;
}

after(async () => {
  if (viteServer) {
    await viteServer.close();
    viteServer = null;
  }
});

// ── Bug 34: nudgeWallUnitGap preserves exact mm without rounding to 50 ──
test('Bug 34 (nudgeWallUnitGap): exact delta mm preserved and clamped to [0, 2000]', async () => {
  const server = await getViteServer();
  const { useDoorStore } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  useDoorStore.getState().resetAll();

  const targetId = useDoorStore.getState().wallUnits[0].id;
  useDoorStore.getState().updateWallUnit(targetId, { gapBeforeMm: 13 });

  useDoorStore.getState().nudgeWallUnitGap(targetId, 50);
  assert.equal(useDoorStore.getState().wallUnits.find((u) => u.id === targetId).gapBeforeMm, 63);

  useDoorStore.getState().nudgeWallUnitGap(targetId, -7);
  assert.equal(useDoorStore.getState().wallUnits.find((u) => u.id === targetId).gapBeforeMm, 56);

  useDoorStore.getState().nudgeWallUnitGap(targetId, 17);
  assert.equal(useDoorStore.getState().wallUnits.find((u) => u.id === targetId).gapBeforeMm, 73);

  // Lower clamp to 0
  useDoorStore.getState().nudgeWallUnitGap(targetId, -500);
  assert.equal(useDoorStore.getState().wallUnits.find((u) => u.id === targetId).gapBeforeMm, 0);

  // Upper clamp to 2000
  useDoorStore.getState().nudgeWallUnitGap(targetId, 2500);
  assert.equal(useDoorStore.getState().wallUnits.find((u) => u.id === targetId).gapBeforeMm, 2000);
});

// ── Bug 42: L & U-shape backsplash order parts per countertop segment across all walls ──
test('Bug 42 (syncKitchenToOrder): generates backsplash parts per countertop segment on back, left, and right walls', async () => {
  const server = await getViteServer();
  const { useDoorStore } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  useDoorStore.getState().resetAll();
  useDoorStore.getState().clearOrder();

  // U-shape kitchen: back has two base segments split by a tall unit; left & right each have contiguous base runs
  useDoorStore.setState({
    roomConfig: {
      ...useDoorStore.getState().roomConfig,
      shape: 'u_shape',
      backWallMm: 4200,
      leftWallMm: 2800,
      rightWallMm: 2800,
      countertopEnabled: true,
      backsplashEnabled: true,
    },
    wallUnits: [
      { id: 'b1', templateId: 'ut_base_standard', unitType: 'base_standard', category: 'base', title: 'زمینی پشت ۱', width: 800, height: 850, depth: 560, wallSide: 'back' },
      { id: 't1', templateId: 'ut_tall_oven', unitType: 'tall_oven', category: 'tall', title: 'قدی فر', width: 600, height: 2150, depth: 580, wallSide: 'back' },
      { id: 'b2', templateId: 'ut_base_sink', unitType: 'base_sink', category: 'base', title: 'زیرسینک', width: 900, height: 850, depth: 560, wallSide: 'back' },
      { id: 'l1', templateId: 'ut_base_standard', unitType: 'base_standard', category: 'base', title: 'زمینی چپ ۱', width: 700, height: 850, depth: 560, wallSide: 'left' },
      { id: 'l2', templateId: 'ut_base_drawers', unitType: 'base_drawers', category: 'base', title: 'کشو چپ ۲', width: 600, height: 850, depth: 560, wallSide: 'left' },
      { id: 'r1', templateId: 'ut_base_standard', unitType: 'base_standard', category: 'base', title: 'زمینی راست ۱', width: 800, height: 850, depth: 560, wallSide: 'right' },
      { id: 'r2', templateId: 'ut_base_standard', unitType: 'base_standard', category: 'base', title: 'زمینی راست ۲', width: 500, height: 850, depth: 560, wallSide: 'right' },
    ],
  });

  useDoorStore.getState().syncKitchenToOrder();
  const surfaceItem = useDoorStore.getState().orderList.find((o) => o.id === 'kitchen_room_surfaces');
  assert.ok(surfaceItem, 'kitchen_room_surfaces order item must be created');

  const ctParts = surfaceItem.parts.filter((p) => p.surfaceKind === 'countertop');
  const bsParts = surfaceItem.parts.filter((p) => p.surfaceKind === 'backsplash');

  // 2 back segments (split by tall unit) + 1 left segment (1300mm) + 1 right segment (1300mm) = 4 segments
  assert.equal(ctParts.length, 4, 'expected 4 countertop segments (2 back + 1 left + 1 right)');
  assert.equal(bsParts.length, 4, 'expected 1 backsplash part per countertop segment across all walls');
  ctParts.forEach((p) => {
    assert.equal(p.width, 580, 'countertop width must match maxDepth + COUNTERTOP_FRONT_OVERHANG_MM (560 + 20)');
  });

  const bsByWall = {
    back: bsParts.filter((p) => p.wallSide === 'back').map((p) => p.length).sort((a, b) => a - b),
    left: bsParts.filter((p) => p.wallSide === 'left').map((p) => p.length),
    right: bsParts.filter((p) => p.wallSide === 'right').map((p) => p.length),
  };
  assert.deepEqual(bsByWall.back, [800, 900], 'back backsplash must not cross tall unit');
  assert.deepEqual(bsByWall.left, [1300], 'left wall backsplash length must match left base run');
  assert.deepEqual(bsByWall.right, [1300], 'right wall backsplash length must match right base run');

  // Disabling backsplash omits all backsplash parts
  useDoorStore.getState().setRoomConfig({ backsplashEnabled: false });
  useDoorStore.getState().syncKitchenToOrder();
  const surfaceNoBs = useDoorStore.getState().orderList.find((o) => o.id === 'kitchen_room_surfaces');
  assert.equal(
    surfaceNoBs.parts.filter((p) => p.surfaceKind === 'backsplash').length,
    0,
    'backsplashEnabled=false must produce zero backsplash parts',
  );
});

// ── Bug 43: Edge-band pricing lookup by unit bandId / bandLabel with catalog average fallback ──
test('Bug 43 (edge-band cost): uses selected bandId/bandLabel from catalogs.bands and falls back to catalog average', async () => {
  const server = await getViteServer();
  const { useDoorStore, resolveEdgeBandRatePerMeter } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  useDoorStore.getState().resetAll();
  useDoorStore.getState().clearOrder();

  const catalogs = useDoorStore.getState().catalogs;
  const expectedAvg = catalogs.bands.reduce((a, b) => a + b.pricePerMeter, 0) / catalogs.bands.length;

  assert.equal(resolveEdgeBandRatePerMeter({ bandId: 'pvc_w2' }, catalogs, 16000), 28000);
  assert.equal(resolveEdgeBandRatePerMeter({ bandId: 'mel_w' }, catalogs, 16000), 9000);
  assert.equal(resolveEdgeBandRatePerMeter({ bandLabel: 'PVC بلوط ۱ میل' }, catalogs, 16000), 21000);
  assert.equal(resolveEdgeBandRatePerMeter({}, catalogs, 16000), expectedAvg);
  assert.equal(resolveEdgeBandRatePerMeter({ bandId: 'nonexistent' }, catalogs, 16000), expectedAvg);

  const item2mm = useDoorStore.getState().addUnitFromTemplate('ut_base_standard', {
    width: 800,
    height: 850,
    depth: 560,
    bandId: 'pvc_w2',
  });
  const itemMel = useDoorStore.getState().addUnitFromTemplate('ut_base_standard', {
    width: 800,
    height: 850,
    depth: 560,
    bandId: 'mel_w',
  });
  const itemDefault = useDoorStore.getState().addUnitFromTemplate('ut_base_standard', {
    width: 800,
    height: 850,
    depth: 560,
  });

  const pvcMeters = item2mm.totalPvc1mm + item2mm.totalPvc2mm;
  assert.ok(pvcMeters > 0, 'unit must have positive PVC meters');
  assert.ok(item2mm.unitPrice > itemMel.unitPrice, '2mm PVC band (28000) must cost more than melamine band (9000)');

  const expectedDiff = Math.round(pvcMeters * (28000 - 9000));
  assert.ok(
    Math.abs((item2mm.unitPrice - itemMel.unitPrice) - expectedDiff) <= 2,
    `price delta (${item2mm.unitPrice - itemMel.unitPrice}) should match pvcMeters * rate diff (${expectedDiff})`,
  );

  // Default (no bandId/bandLabel) uses catalog average (between 9000 and 28000)
  assert.ok(itemDefault.unitPrice > itemMel.unitPrice && itemDefault.unitPrice < item2mm.unitPrice);

  // Verify SimpleKitchenSidebar delegates to resolveEdgeBandRatePerMeter
  const sidebarSrc = fs.readFileSync(path.join(rootDir, 'src/components/SimpleKitchenSidebar.jsx'), 'utf8');
  assert.ok(
    sidebarSrc.includes('resolveEdgeBandRatePerMeter'),
    'SimpleKitchenSidebar must use resolveEdgeBandRatePerMeter instead of hardcoded catalog average',
  );
});

// ── Bug 44: resetAll clears cadEntities + history and never sets stale 'wall_u_3'; quota warning once ──
test('Bug 44 (resetAll + quota warning): clears CAD entities/history, resets selectedWallUnitId cleanly, warns once on quota error', async () => {
  const server = await getViteServer();
  const { useDoorStore, DEFAULT_WALL_UNITS } = await server.ssrLoadModule('/src/store/useDoorStore.js');

  useDoorStore.setState({ selectedWallUnitId: 'wall_u_3' });
  useDoorStore.getState().addCadEntity({ type: 'line', x1: 0, y1: 0, x2: 500, y2: 0 });
  useDoorStore.getState().addCadEntity({ type: 'circle', cx: 100, cy: 100, r: 50 });
  useDoorStore.getState().undoCad();

  assert.ok(useDoorStore.getState().cadEntities.length > 0);
  assert.ok(useDoorStore.getState().cadHistoryPast.length > 0);
  assert.ok(useDoorStore.getState().cadHistoryFuture.length > 0);

  useDoorStore.getState().resetAll();
  const st = useDoorStore.getState();

  assert.equal(st.selectedWallUnitId, DEFAULT_WALL_UNITS[0]?.id || null);
  assert.notEqual(st.selectedWallUnitId, 'wall_u_3');
  assert.deepEqual(st.cadEntities, []);
  assert.deepEqual(st.cadHistoryPast, []);
  assert.deepEqual(st.cadHistoryFuture, []);

  // Storage quota warning fires once per session instead of swallowing silently or spamming
  const prevWindow = globalThis.window;
  const prevWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  globalThis.window = {
    location: { search: '' },
    localStorage: {
      getItem: () => null,
      setItem: () => {
        const err = new Error('Storage quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      },
      removeItem: () => {},
    },
  };
  try {
    const storage = useDoorStore.persist.getOptions().storage;
    storage.setItem('test_key', { state: { a: 1 }, version: 0 });
    storage.setItem('test_key', { state: { a: 2 }, version: 0 });
  } finally {
    console.warn = prevWarn;
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
  assert.equal(warnings.length, 1, 'safeZustandStorage.setItem must log console.warn exactly once per session on quota error');
});

// ── Clamping addRoomColumn and addRoomOpening inside target wall span ──
test('addRoomColumn & addRoomOpening clamp default offsetMm and widthMm inside target wall span', async () => {
  const server = await getViteServer();
  const { useDoorStore } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  useDoorStore.getState().resetAll();

  useDoorStore.getState().setRoomConfig({
    shape: 'u_shape',
    backWallMm: 1000,
    leftWallMm: 1200,
    rightWallMm: 900,
    columns: [],
    openings: [],
  });

  useDoorStore.getState().addRoomColumn('back');
  useDoorStore.getState().addRoomColumn('left');
  useDoorStore.getState().addRoomColumn('right');

  const cols = useDoorStore.getState().roomConfig.columns;
  assert.equal(cols.length, 3);
  assert.equal(cols[0].offsetMm + cols[0].widthMm <= 1000, true, 'back column must fit in 1000mm wall');
  assert.equal(cols[0].offsetMm, 650);
  assert.equal(cols[1].offsetMm + cols[1].widthMm <= 1200, true, 'left column must fit in 1200mm wall');
  assert.equal(cols[2].offsetMm + cols[2].widthMm <= 900, true, 'right column must fit in 900mm wall');

  useDoorStore.getState().setRoomConfig({ backWallMm: 1500, openings: [] });
  useDoorStore.getState().addRoomOpening('window', 'back');
  const win = useDoorStore.getState().roomConfig.openings[0];
  assert.equal(win.offsetMm, 300);
  assert.equal(win.widthMm, 1200);
  assert.equal(win.offsetMm + win.widthMm <= 1500, true);

  useDoorStore.getState().setRoomConfig({ backWallMm: 800, openings: [] });
  useDoorStore.getState().addRoomOpening('door', 'back');
  const door = useDoorStore.getState().roomConfig.openings[0];
  assert.equal(door.offsetMm, 0);
  assert.equal(door.widthMm, 800);
});

// ── Bug 17 wiring: convertCadEntityToUnit passes live roomLayout ──
test('convertCadEntityToUnit passes live roomLayout for wall detection and gap offset', async () => {
  const server = await getViteServer();
  const { useDoorStore } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  useDoorStore.getState().resetAll();

  // Non-default 2600mm L-room (half=1300) so fallback 4200mm would miscompute both wallSide and gapBeforeMm
  useDoorStore.setState({
    wallUnits: [],
    roomConfig: {
      ...useDoorStore.getState().roomConfig,
      shape: 'l_shape',
      backWallMm: 2600,
      leftWallMm: 2400,
    },
    cadEntities: [],
  });

  const backRect = useDoorStore.getState().addCadEntity({
    type: 'rect',
    x: -1000,
    y: -320,
    width: 600,
    height: 560,
  });
  const backUnit = useDoorStore.getState().convertCadEntityToUnit(backRect.id, 'base_standard');
  assert.ok(backUnit);
  assert.equal(backUnit.wallSide, 'back');
  assert.equal(backUnit.gapBeforeMm, 300, 'offset must use live 2600mm room (-1000 - (-1300) = 300), not 4200mm fallback');

  const leftRect = useDoorStore.getState().addCadEntity({
    type: 'rect',
    x: -1300,
    y: 280,
    width: 560,
    height: 800,
  });
  const leftUnit = useDoorStore.getState().convertCadEntityToUnit(leftRect.id, 'base_standard');
  assert.ok(leftUnit);
  assert.equal(leftUnit.wallSide, 'left', 'rect near x=-1300 must detect left wall via live roomLayout');
  assert.equal(leftUnit.gapBeforeMm, 280, 'left wall gapBeforeMm must account for sideFloorStartLeftMm (600 - 320 = 280)');
});

// ── Phase 3 Step 3A: Global Studio Undo/Redo + Coalescing + Skew Wall From Triangle ──
test('Phase 3A (undoStudio / redoStudio): spans room columns, wall units, CAD entities; clears on resetAll; excluded from partialize; caps at 40', async () => {
  const server = await getViteServer();
  const { useDoorStore, setStudioHistoryNow } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  let fakeTime = 10000;
  setStudioHistoryNow(() => fakeTime);
  try {
    useDoorStore.getState().resetAll();
    const initialUnitCount = useDoorStore.getState().wallUnits.length;

    assert.equal(useDoorStore.getState().studioHistoryPast.length, 0);
    assert.equal(useDoorStore.getState().studioHistoryFuture.length, 0);

    // 1. Add room column
    fakeTime += 1000;
    useDoorStore.getState().addRoomColumn('back');
    assert.equal(useDoorStore.getState().roomConfig.columns.length, 1);
    assert.equal(useDoorStore.getState().studioHistoryPast.length, 1);

    // 2. Add wall unit
    fakeTime += 1000;
    useDoorStore.getState().addWallUnit('base_standard');
    assert.equal(useDoorStore.getState().wallUnits.length, initialUnitCount + 1);
    assert.equal(useDoorStore.getState().studioHistoryPast.length, 2);

    // 3. Add CAD entity (must push exactly 1 studio snapshot, no double-push)
    fakeTime += 1000;
    const line = useDoorStore.getState().addCadEntity({ type: 'line', x1: 0, y1: 0, x2: 1000, y2: 0 });
    assert.ok(line?.id);
    assert.equal(useDoorStore.getState().cadEntities.length, 1);
    assert.equal(useDoorStore.getState().studioHistoryPast.length, 3);

    // Partialize must exclude studioHistoryPast & studioHistoryFuture
    const persisted = useDoorStore.persist.getOptions().partialize(useDoorStore.getState());
    assert.equal('studioHistoryPast' in persisted, false, 'studioHistoryPast must not be persisted');
    assert.equal('studioHistoryFuture' in persisted, false, 'studioHistoryFuture must not be persisted');

    // Undo 3 times across all 3 domains
    useDoorStore.getState().undoStudio();
    assert.equal(useDoorStore.getState().cadEntities.length, 0);
    assert.equal(useDoorStore.getState().wallUnits.length, initialUnitCount + 1);
    assert.equal(useDoorStore.getState().roomConfig.columns.length, 1);
    assert.equal(useDoorStore.getState().studioHistoryFuture.length, 1);

    useDoorStore.getState().undoStudio();
    assert.equal(useDoorStore.getState().wallUnits.length, initialUnitCount);
    assert.equal(useDoorStore.getState().roomConfig.columns.length, 1);
    assert.equal(useDoorStore.getState().studioHistoryFuture.length, 2);

    useDoorStore.getState().undoStudio();
    assert.equal(useDoorStore.getState().roomConfig.columns.length, 0);
    assert.equal(useDoorStore.getState().studioHistoryPast.length, 0);
    assert.equal(useDoorStore.getState().studioHistoryFuture.length, 3);

    // Redo 3 times
    useDoorStore.getState().redoStudio();
    assert.equal(useDoorStore.getState().roomConfig.columns.length, 1);
    useDoorStore.getState().redoStudio();
    assert.equal(useDoorStore.getState().wallUnits.length, initialUnitCount + 1);
    useDoorStore.getState().redoStudio();
    assert.equal(useDoorStore.getState().cadEntities.length, 1);
    assert.equal(useDoorStore.getState().studioHistoryFuture.length, 0);

    // Undo once, then a new mutation must clear studioHistoryFuture
    useDoorStore.getState().undoStudio();
    assert.equal(useDoorStore.getState().studioHistoryFuture.length, 1);
    fakeTime += 1000;
    useDoorStore.getState().updateRoomConfig({ backWallMm: 4800 });
    assert.equal(useDoorStore.getState().roomConfig.backWallMm, 4800);
    assert.equal(useDoorStore.getState().studioHistoryFuture.length, 0);

    // { recordHistory: false } must not push to studioHistoryPast
    const pastLenBefore = useDoorStore.getState().studioHistoryPast.length;
    fakeTime += 1000;
    useDoorStore.getState().setRoomConfig({ backWallMm: 4900 }, { recordHistory: false });
    assert.equal(useDoorStore.getState().roomConfig.backWallMm, 4900);
    assert.equal(useDoorStore.getState().studioHistoryPast.length, pastLenBefore);

    // Backward-compatible undoCad / redoCad still work
    useDoorStore.getState().addCadEntity({ type: 'circle', cx: 100, cy: 100, r: 50 });
    assert.equal(useDoorStore.getState().cadEntities.length, 1);
    useDoorStore.getState().undoCad();
    assert.equal(useDoorStore.getState().cadEntities.length, 0);
    useDoorStore.getState().redoCad();
    assert.equal(useDoorStore.getState().cadEntities.length, 1);

    // resetAll clears studioHistoryPast & studioHistoryFuture
    useDoorStore.getState().resetAll();
    assert.deepEqual(useDoorStore.getState().studioHistoryPast, []);
    assert.deepEqual(useDoorStore.getState().studioHistoryFuture, []);

    // newProject clears studioHistoryPast & studioHistoryFuture (even if opts.patch is supplied)
    fakeTime += 1000;
    useDoorStore.getState().addRoomColumn('back');
    assert.equal(useDoorStore.getState().studioHistoryPast.length, 1);
    useDoorStore.getState().newProject();
    assert.deepEqual(useDoorStore.getState().studioHistoryPast, []);
    assert.deepEqual(useDoorStore.getState().studioHistoryFuture, []);

    // 40-snapshot cap
    for (let i = 0; i < 45; i++) {
      fakeTime += 1000;
      useDoorStore.getState().addCadEntity({ type: 'line', x1: i, y1: 0, x2: i + 100, y2: 0 });
    }
    assert.equal(useDoorStore.getState().studioHistoryPast.length, 40, 'studioHistoryPast must cap at 40 snapshots');
  } finally {
    setStudioHistoryNow(null);
  }
});

test('Phase 3A (history coalescing): 10 rapid updateWallUnit calls within 400ms coalesce into 1 undo step', async () => {
  const server = await getViteServer();
  const { useDoorStore, setStudioHistoryNow } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  let fakeTime = 50000;
  setStudioHistoryNow(() => fakeTime);
  try {
    useDoorStore.getState().resetAll();
    const target = useDoorStore.getState().wallUnits[0];
    const originalWidth = target.width;

    for (let i = 0; i < 10; i++) {
      fakeTime += 25; // 25ms apart -> well within 400ms coalescing window
      useDoorStore.getState().updateWallUnit(target.id, { width: 600 + i * 10 });
    }

    assert.equal(useDoorStore.getState().wallUnits.find((u) => u.id === target.id).width, 690);
    assert.equal(useDoorStore.getState().studioHistoryPast.length, 1, '10 rapid edits on same action+target must coalesce to 1 snapshot');

    // 1 undo restores exact original width
    useDoorStore.getState().undoStudio();
    assert.equal(useDoorStore.getState().wallUnits.find((u) => u.id === target.id).width, originalWidth);

    // 1 redo restores final width (690)
    useDoorStore.getState().redoStudio();
    assert.equal(useDoorStore.getState().wallUnits.find((u) => u.id === target.id).width, 690);

    // After > 400ms, another edit pushes a fresh snapshot
    fakeTime += 500;
    useDoorStore.getState().updateWallUnit(target.id, { width: 750 });
    assert.equal(useDoorStore.getState().studioHistoryPast.length, 2);
  } finally {
    setStudioHistoryNow(null);
  }
});

test('Phase 3A (#89 full-layout undo coverage): duplicate, applyCatalogDesign, clearCadEntities/setImportedBlueprint, updateWallUnitWidth x5 coalescing', async () => {
  const server = await getViteServer();
  const { useDoorStore, setStudioHistoryNow } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  let fakeTime = 80000;
  setStudioHistoryNow(() => fakeTime);
  try {
    useDoorStore.getState().resetAll();
    const initialUnits = useDoorStore.getState().wallUnits;
    const initialCount = initialUnits.length;
    const firstId = initialUnits[0].id;
    const origWidth = initialUnits[0].width;

    // 1. duplicateWallUnit -> undoStudio
    fakeTime += 1000;
    const dup = useDoorStore.getState().duplicateWallUnit(firstId);
    assert.ok(dup?.id);
    assert.equal(useDoorStore.getState().wallUnits.length, initialCount + 1);
    useDoorStore.getState().undoStudio();
    assert.equal(useDoorStore.getState().wallUnits.length, initialCount);

    // 2. applyCatalogDesign (kitchen scope replacing units + roomConfig) -> undoStudio restores both
    fakeTime += 1000;
    const prevBackWall = useDoorStore.getState().roomConfig.backWallMm;
    useDoorStore.getState().applyCatalogDesign({
      scope: 'kitchen',
      roomConfig: { shape: 'l_shape', backWallMm: 5100, leftWallMm: 3100 },
      units: [
        { id: 'cat_u1', unitType: 'base_standard', category: 'base', title: 'کاتالوگ ۱', width: 900, height: 850, depth: 560, wallSide: 'back' },
      ],
    });
    assert.equal(useDoorStore.getState().wallUnits.length, 1);
    assert.equal(useDoorStore.getState().roomConfig.backWallMm, 5100);
    useDoorStore.getState().undoStudio();
    assert.equal(useDoorStore.getState().wallUnits.length, initialCount);
    assert.equal(useDoorStore.getState().roomConfig.backWallMm, prevBackWall);

    // 3. setImportedBlueprint + clearCadEntities -> undoStudio restores cadEntities
    fakeTime += 1000;
    const cadEnt = useDoorStore.getState().addCadEntity({ type: 'line', x1: 0, y1: 0, x2: 400, y2: 0 });
    assert.equal(useDoorStore.getState().cadEntities.length, 1);
    fakeTime += 1000;
    const pastBeforeBp = useDoorStore.getState().studioHistoryPast.length;
    useDoorStore.getState().setImportedBlueprint({ fileName: 'plan.dxf', mode: 'dxf' });
    assert.equal(useDoorStore.getState().studioHistoryPast.length, pastBeforeBp + 1);
    fakeTime += 1000;
    useDoorStore.getState().clearCadEntities();
    assert.equal(useDoorStore.getState().cadEntities.length, 0);
    useDoorStore.getState().undoStudio();
    assert.equal(useDoorStore.getState().cadEntities.length, 1);
    assert.equal(useDoorStore.getState().cadEntities[0].id, cadEnt.id);

    // 4. updateWallUnitWidth x5 rapid (within 400ms) -> 1 undoStudio restores original width
    useDoorStore.getState().resetAll();
    const targetId = useDoorStore.getState().wallUnits[0].id;
    for (let i = 0; i < 5; i++) {
      fakeTime += 30;
      useDoorStore.getState().updateWallUnitWidth(targetId, 500 + i * 25);
    }
    assert.equal(useDoorStore.getState().wallUnits.find((u) => u.id === targetId).width, 600);
    assert.equal(useDoorStore.getState().studioHistoryPast.length, 1, '5 rapid updateWallUnitWidth calls must coalesce to 1 snapshot');
    useDoorStore.getState().undoStudio();
    assert.equal(useDoorStore.getState().wallUnits.find((u) => u.id === targetId).width, origWidth);

    // 5. addUnitToCurrentKitchen (kitchen scope with 2 units) pushes exactly 1 undo step
    useDoorStore.getState().resetAll();
    fakeTime += 1000;
    useDoorStore.getState().addUnitToCurrentKitchen({
      scope: 'kitchen',
      units: [
        { unitType: 'base_standard', width: 600, height: 850, depth: 560 },
        { unitType: 'base_drawers', width: 600, height: 850, depth: 560 },
      ],
    });
    assert.equal(useDoorStore.getState().wallUnits.length, initialCount + 2);
    assert.equal(useDoorStore.getState().studioHistoryPast.length, 1, 'kitchen-scope addUnitToCurrentKitchen must push 1 snapshot');
    useDoorStore.getState().undoStudio();
    assert.equal(useDoorStore.getState().wallUnits.length, initialCount);
  } finally {
    setStudioHistoryNow(null);
  }
});

test('Phase 3A (addSkewWallFromTriangle): right 3-4-5, obtuse 1000/1000/1450, and invalid 1000/1000/2500 -> null', async () => {
  const server = await getViteServer();
  const { useDoorStore } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  useDoorStore.getState().resetAll();

  // 1. Right angle: 3000 / 4000 / 5000
  const right = useDoorStore.getState().addSkewWallFromTriangle({
    aMm: 3000,
    bMm: 4000,
    diagMm: 5000,
  });
  assert.ok(right && right.entity);
  assert.ok(Math.abs(right.angleDeg - 90) < 1e-9);
  assert.ok(Math.abs(right.skewDeg) < 1e-9);
  assert.equal(right.entity.type, 'wall');
  assert.equal(right.entity.layer, 'walls');
  assert.equal(right.entity.thicknessMm, 40);
  assert.equal(right.entity.x1, 0);
  assert.equal(right.entity.y1, -320);
  assert.ok(Math.abs(right.entity.x2 - 0) < 1e-9);
  assert.ok(Math.abs(right.entity.y2 - (-320 + 4000)) < 1e-9);
  assert.equal(useDoorStore.getState().cadEntities.length, 1);
  assert.equal(useDoorStore.getState().studioHistoryPast.length, 1);

  // 2. Obtuse skew corner: 1000 / 1000 / 1450 with custom origin & length
  const obtuse = useDoorStore.getState().addSkewWallFromTriangle({
    aMm: 1000,
    bMm: 1000,
    diagMm: 1450,
    originX: -1500,
    originY: -320,
    thicknessMm: 50,
    wallLengthMm: 2200,
  });
  assert.ok(obtuse && obtuse.entity);
  const expectedRad = Math.acos((1000 ** 2 + 1000 ** 2 - 1450 ** 2) / (2 * 1000 * 1000));
  assert.ok(Math.abs(obtuse.angleRad - expectedRad) < 1e-9);
  assert.ok(obtuse.angleDeg > 90 && obtuse.skewDeg > 0);
  assert.equal(obtuse.entity.thicknessMm, 50);
  assert.ok(Math.abs(obtuse.entity.x2 - (-1500 + 2200 * Math.cos(expectedRad))) < 1e-9);
  assert.ok(Math.abs(obtuse.entity.y2 - (-320 + 2200 * Math.sin(expectedRad))) < 1e-9);
  assert.equal(useDoorStore.getState().cadEntities.length, 2);

  // 3. Invalid triangle: 1000 / 1000 / 2500 -> null (no entity or history added)
  const pastBefore = useDoorStore.getState().studioHistoryPast.length;
  const invalid = useDoorStore.getState().addSkewWallFromTriangle({
    aMm: 1000,
    bMm: 1000,
    diagMm: 2500,
  });
  assert.equal(invalid, null);
  assert.equal(useDoorStore.getState().cadEntities.length, 2);
  assert.equal(useDoorStore.getState().studioHistoryPast.length, pastBefore);

  // Undo removes the obtuse skew wall cleanly
  useDoorStore.getState().undoStudio();
  assert.equal(useDoorStore.getState().cadEntities.length, 1);
  assert.equal(useDoorStore.getState().cadEntities[0].id, right.entity.id);
});

// ── Phase 4 Step 4A: Room-level utilities CRUD + clamping + coalescing + undo/redo + hydration ──
test('Phase 4A (room utilities): addRoomUtility all 6 kinds + clamping, updateRoomUtility 400ms coalescing, removeRoomUtility, undoStudio/redoStudio, resetAll & hydration', async () => {
  const server = await getViteServer();
  const { useDoorStore, setStudioHistoryNow } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  let fakeTime = 120000;
  setStudioHistoryNow(() => fakeTime);
  try {
    useDoorStore.getState().resetAll();
    assert.deepEqual(useDoorStore.getState().roomConfig.utilities, []);

    useDoorStore.getState().setRoomConfig({
      shape: 'u_shape',
      backWallMm: 2000,
      leftWallMm: 1500,
      rightWallMm: 1200,
    });

    // 1. Add all 6 utility kinds + verify wall-span clamping & floor coordinates
    const kinds = ['water_pipe', 'gas_pipe', 'outlet', 'hood_vent', 'package', 'drain'];
    const created = [];
    for (let i = 0; i < kinds.length; i++) {
      fakeTime += 1000;
      const k = kinds[i];
      const opts =
        k === 'drain'
          ? { wallSide: 'floor', planX: 250, planY: 1350 }
          : k === 'gas_pipe'
            ? { wallSide: 'left', offsetMm: 9999 } // exceeds 1500 -> clamps to 1500
            : k === 'outlet'
              ? { wallSide: 'right', offsetMm: -200 } // < 0 -> clamps to 0
              : { wallSide: 'back', offsetMm: 500 + i * 200 };
      const item = useDoorStore.getState().addRoomUtility(k, opts);
      assert.ok(item && item.id);
      assert.equal(item.kind, k);
      created.push(item);
    }

    assert.equal(useDoorStore.getState().roomConfig.utilities.length, 6);
    assert.equal(created[1].wallSide, 'left');
    assert.equal(created[1].offsetMm, 1500, 'left wall utility offsetMm must clamp to leftWallMm');
    assert.equal(created[2].wallSide, 'right');
    assert.equal(created[2].offsetMm, 0, 'negative offsetMm must clamp to 0');
    assert.equal(created[5].wallSide, 'floor');
    assert.equal(created[5].planX, 250);
    assert.equal(created[5].planY, 1350);

    // Preserving utilities across setRoomConfig / updateRoomConfig
    fakeTime += 1000;
    useDoorStore.getState().updateRoomConfig({ ceilingHeightMm: 3000 });
    assert.equal(useDoorStore.getState().roomConfig.utilities.length, 6);

    // 2. updateRoomUtility: 6 rapid edits within 400ms coalesce into 1 undo step + clamp offsetMm
    const waterId = created[0].id;
    const origWaterOffset = created[0].offsetMm;
    const pastBeforeUpdates = useDoorStore.getState().studioHistoryPast.length;
    for (let i = 0; i < 6; i++) {
      fakeTime += 25;
      useDoorStore.getState().updateRoomUtility(waterId, { offsetMm: 600 + i * 400 }); // last is 2600 -> clamped to 2000
    }
    const updatedWater = useDoorStore.getState().roomConfig.utilities.find((u) => u.id === waterId);
    assert.equal(updatedWater.offsetMm, 2000, 'updateRoomUtility must clamp offsetMm to wall span');
    assert.equal(useDoorStore.getState().studioHistoryPast.length, pastBeforeUpdates + 1, 'rapid updateRoomUtility calls must coalesce into 1 snapshot');

    // 1 undo restores original offset; 1 redo restores clamped 2000
    useDoorStore.getState().undoStudio();
    assert.equal(useDoorStore.getState().roomConfig.utilities.find((u) => u.id === waterId).offsetMm, origWaterOffset);
    useDoorStore.getState().redoStudio();
    assert.equal(useDoorStore.getState().roomConfig.utilities.find((u) => u.id === waterId).offsetMm, 2000);

    // 3. removeRoomUtility: no-op on missing id, single undo step on valid id
    const pastBeforeMissing = useDoorStore.getState().studioHistoryPast.length;
    useDoorStore.getState().removeRoomUtility('nonexistent_ut_id');
    assert.equal(useDoorStore.getState().studioHistoryPast.length, pastBeforeMissing);

    fakeTime += 1000;
    useDoorStore.getState().removeRoomUtility(waterId);
    assert.equal(useDoorStore.getState().roomConfig.utilities.length, 5);
    assert.equal(useDoorStore.getState().studioHistoryPast.length, pastBeforeMissing + 1);
    useDoorStore.getState().undoStudio();
    assert.equal(useDoorStore.getState().roomConfig.utilities.length, 6);

    // 4. resetAll clears roomConfig.utilities
    useDoorStore.getState().resetAll();
    assert.deepEqual(useDoorStore.getState().roomConfig.utilities, []);

    // 5. Hydrating older persisted project without roomConfig.utilities defaults to []
    const mergeFn = useDoorStore.persist.getOptions().merge;
    const hydrated = mergeFn({ roomConfig: { shape: 'straight', backWallMm: 3600 } }, useDoorStore.getState());
    assert.deepEqual(hydrated.roomConfig.utilities, []);
  } finally {
    setStudioHistoryNow(null);
  }
});

// ── Wave A: Parallax layers, rich pipe utilities, applyRoomUtilityPolicies + undo, designValidation ──
test('Wave A: Parallax layer state, rich pipe utility clamping/sync, and non-persistence', async () => {
  const server = await getViteServer();
  const { useDoorStore } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  useDoorStore.getState().resetAll();

  // 1. Parallax stages & toggles
  assert.equal(useDoorStore.getState().parallaxStage, 'all');
  assert.deepEqual(useDoorStore.getState().parallaxLayers, {
    walls: true,
    utilities: true,
    units: true,
    xrayUnits: false,
  });

  useDoorStore.getState().setParallaxStage('walls');
  assert.equal(useDoorStore.getState().parallaxStage, 'walls');
  assert.deepEqual(useDoorStore.getState().parallaxLayers, {
    walls: true,
    utilities: false,
    units: false,
    xrayUnits: false,
  });

  useDoorStore.getState().setParallaxStage('utilities');
  assert.equal(useDoorStore.getState().parallaxStage, 'utilities');
  assert.deepEqual(useDoorStore.getState().parallaxLayers, {
    walls: true,
    utilities: true,
    units: true,
    xrayUnits: true,
  });

  useDoorStore.getState().toggleParallaxLayer('xrayUnits');
  assert.equal(useDoorStore.getState().parallaxLayers.xrayUnits, false);

  useDoorStore.getState().setParallaxStage('units');
  assert.equal(useDoorStore.getState().parallaxStage, 'units');
  assert.deepEqual(useDoorStore.getState().parallaxLayers, {
    walls: true,
    utilities: true,
    units: true,
    xrayUnits: false,
  });

  // Must NOT be persisted in partialize
  const partialize = useDoorStore.persist.getOptions().partialize;
  const persisted = partialize(useDoorStore.getState());
  assert.equal('parallaxStage' in persisted, false);
  assert.equal('parallaxLayers' in persisted, false);

  // 2. Rich pipe properties + clamping + diameter/depth sync
  useDoorStore.getState().setRoomConfig({
    shape: 'straight',
    backWallMm: 2400,
    ceilingHeightMm: 2700,
  });
  const riser = useDoorStore.getState().addRoomUtility('gas_pipe', {
    subKind: 'gas_riser',
    wallSide: 'back',
    offsetMm: 600,
    endOffsetMm: 9999,
    diameterMm: 25,
    depthFromWallMm: 35,
    clearanceMm: 25,
    hasValve: true,
    valveElevationMm: 5000,
    collisionPolicy: 'split_filler',
  });
  assert.equal(riser.subKind, 'gas_riser');
  assert.equal(riser.runMode, 'vertical_full');
  assert.equal(riser.diameterMm, 25);
  assert.equal(riser.sizeMm, 25);
  assert.equal(riser.depthFromWallMm, 35);
  assert.equal(riser.depthMm, 35);
  assert.equal(riser.clearanceMm, 25);
  assert.equal(riser.hasValve, true);
  assert.equal(riser.valveElevationMm, 2700, 'valveElevationMm clamped to ceiling');
  assert.equal(riser.endOffsetMm, 2400, 'endOffsetMm clamped to wall span');
  assert.equal(riser.startElevationMm, 0);
  assert.equal(riser.endElevationMm, 2700);
  assert.equal(riser.collisionPolicy, 'split_filler');

  // Update via legacy sizeMm / depthMm keeps diameterMm / depthFromWallMm synced, min 1mm
  useDoorStore.getState().updateRoomUtility(riser.id, {
    sizeMm: 1,
    depthMm: 2,
    clearanceMm: -10,
    runMode: 'vertical_segment',
    startElevationMm: -50,
    endElevationMm: 4000,
    collisionPolicy: 'back_notch',
  });
  const updated = useDoorStore.getState().roomConfig.utilities.find((u) => u.id === riser.id);
  assert.equal(updated.diameterMm, 1);
  assert.equal(updated.sizeMm, 1);
  assert.equal(updated.depthFromWallMm, 2);
  assert.equal(updated.depthMm, 2);
  assert.equal(updated.clearanceMm, 0);
  assert.equal(updated.runMode, 'vertical_segment');
  assert.equal(updated.startElevationMm, 0);
  assert.equal(updated.endElevationMm, 2700);
  assert.equal(updated.collisionPolicy, 'back_notch');

  // resetAll restores parallax defaults
  useDoorStore.getState().setParallaxStage('walls');
  useDoorStore.getState().resetAll();
  assert.equal(useDoorStore.getState().parallaxStage, 'all');
  assert.deepEqual(useDoorStore.getState().parallaxLayers, {
    walls: true,
    utilities: true,
    units: true,
    xrayUnits: false,
  });
});

test('Wave A: applyRoomUtilityPolicies commits 1 undoStudio step and resolves designValidation warnings while preserving GAS_VALVE_TRAPPED blocker', async () => {
  const server = await getViteServer();
  const { useDoorStore } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  const { validateWallLayout } = await server.ssrLoadModule('/src/utils/designValidation.js');
  useDoorStore.getState().resetAll();

  useDoorStore.getState().setRoomConfig({
    shape: 'straight',
    backWallMm: 3000,
    ceilingHeightMm: 2800,
  });

  // Two 600mm floor units flush on back wall (seam at 600mm) + a drawer unit covering 1200..2000mm
  useDoorStore.setState({
    wallUnits: [
      { id: 'u_left', category: 'base', unitType: 'base_standard', title: 'زمینی چپ', wallSide: 'back', width: 600, height: 850, depth: 560, gapBeforeMm: 0 },
      { id: 'u_right', category: 'base', unitType: 'base_standard', title: 'زمینی راست', wallSide: 'back', width: 600, height: 850, depth: 560, gapBeforeMm: 0 },
      { id: 'u_drawer', category: 'base', unitType: 'base_drawer', title: 'کشو دار', wallSide: 'back', width: 800, height: 850, depth: 560, drawerCount: 3, gapBeforeMm: 0 },
    ],
    studioHistoryPast: [],
    studioHistoryFuture: [],
  });

  // 1. Full-height gas pipe right on seam (600mm) with split_filler policy
  const seamGas = useDoorStore.getState().addRoomUtility('gas_pipe', {
    subKind: 'gas_riser',
    runMode: 'vertical_full',
    wallSide: 'back',
    offsetMm: 600,
    diameterMm: 30,
    depthFromWallMm: 45,
    clearanceMm: 25,
    hasValve: false,
    collisionPolicy: 'split_filler',
  });

  // 2. Gas pipe with valve inside the drawer unit (offset 1600mm)
  useDoorStore.getState().addRoomUtility('gas_pipe', {
    subKind: 'gas_riser',
    runMode: 'vertical_full',
    wallSide: 'back',
    offsetMm: 1600,
    diameterMm: 30,
    depthFromWallMm: 45,
    clearanceMm: 25,
    hasValve: true,
    valveElevationMm: 500,
    collisionPolicy: 'through_cabinet',
  });

  // Before applying policies: expect UTILITY_SEAM_COLLISION warning + UTILITY_BODY_INTERSECTION warning + GAS_VALVE_TRAPPED blocker
  const beforeVal = validateWallLayout(useDoorStore.getState().wallUnits, useDoorStore.getState().roomConfig);
  assert.ok(beforeVal.issues.some((i) => i.code === 'UTILITY_SEAM_COLLISION' && i.severity === 'warning'));
  assert.ok(beforeVal.issues.some((i) => i.code === 'UTILITY_BODY_INTERSECTION' && i.severity === 'warning'));
  assert.ok(beforeVal.issues.some((i) => i.code === 'GAS_VALVE_TRAPPED' && i.severity === 'blocker'));

  // Apply policies -> single undoStudio step
  const pastBefore = useDoorStore.getState().studioHistoryPast.length;
  const patchRes = useDoorStore.getState().applyRoomUtilityPolicies();
  assert.ok(patchRes.appliedCount >= 2);
  assert.equal(useDoorStore.getState().studioHistoryPast.length, pastBefore + 1);

  const rightAfter = useDoorStore.getState().wallUnits.find((u) => u.id === 'u_right');
  assert.ok(rightAfter.gapBeforeMm >= 80, 'split_filler must open gap >= diameter + 2*clearance (80mm)');
  assert.equal(rightAfter.utilitySeamFiller?.utilityId, seamGas.id);

  // After applying policies: seam warning resolved, body notch added, GAS_VALVE_TRAPPED blocker STILL present
  const afterVal = validateWallLayout(useDoorStore.getState().wallUnits, useDoorStore.getState().roomConfig);
  assert.equal(afterVal.issues.some((i) => i.code === 'UTILITY_SEAM_COLLISION'), false);
  assert.ok(afterVal.issues.some((i) => i.code === 'GAS_VALVE_TRAPPED' && i.severity === 'blocker'));

  // 1 undo restores original flush gapBeforeMm = 0
  useDoorStore.getState().undoStudio();
  assert.equal(useDoorStore.getState().wallUnits.find((u) => u.id === 'u_right').gapBeforeMm, 0);
  useDoorStore.getState().redoStudio();
  assert.ok(useDoorStore.getState().wallUnits.find((u) => u.id === 'u_right').gapBeforeMm >= 80);

  useDoorStore.getState().resetAll();
});

// ── Wave D: drawn_path points, subKind presets, package widthMm, utilityDims, canvas2dView & draw tools ──
test('Wave D: drawn_path points (wall & floor), subKind presets (cold/hot water, drain, gas, package_boiler), and package widthMm sync', async () => {
  const server = await getViteServer();
  const { useDoorStore } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  useDoorStore.getState().resetAll();

  useDoorStore.getState().setRoomConfig({
    shape: 'u_shape',
    backWallMm: 3000,
    leftWallMm: 2200,
    rightWallMm: 2000,
    ceilingHeightMm: 2800,
  });

  // 1. Wall drawn_path L-shaped cold_water pipe with clamping + 0.1 mm rounding
  const coldPipe = useDoorStore.getState().addRoomUtility('water_pipe', {
    subKind: 'cold_water',
    runMode: 'drawn_path',
    wallSide: 'back',
    points: [
      { offsetMm: 400.24, elevationMm: 500.66 },
      { offsetMm: 400.24, elevationMm: 1200.5 },
      { offsetMm: 3500, elevationMm: 3200 }, // clamped to 3000, 2800
    ],
  });
  assert.equal(coldPipe.runMode, 'drawn_path');
  assert.equal(coldPipe.diameterMm, 25);
  assert.equal(coldPipe.sizeMm, 25);
  assert.ok(coldPipe.label.startsWith('لوله آب سرد'));
  assert.deepEqual(coldPipe.points, [
    { offsetMm: 400.2, elevationMm: 500.7 },
    { offsetMm: 400.2, elevationMm: 1200.5 },
    { offsetMm: 3000, elevationMm: 2800 },
  ]);
  assert.equal(coldPipe.offsetMm, 400.2);
  assert.equal(coldPipe.endOffsetMm, 3000);
  assert.equal(coldPipe.startElevationMm, 500.7);
  assert.equal(coldPipe.endElevationMm, 2800);
  assert.equal(coldPipe.elevationMm, 500.7);
  assert.equal(coldPipe.heightMm, 2299.3);

  // 2. Hot water & gas_pipe subKind presets
  const hotPipe = useDoorStore.getState().addRoomUtility('water_pipe', {
    subKind: 'hot_water',
    wallSide: 'left',
    offsetMm: 500,
  });
  assert.equal(hotPipe.diameterMm, 25);
  assert.ok(hotPipe.label.startsWith('لوله آب گرم'));

  const gasSub = useDoorStore.getState().addRoomUtility('gas_pipe', {
    subKind: 'gas_pipe',
    wallSide: 'right',
    offsetMm: 700,
  });
  assert.equal(gasSub.diameterMm, 25);
  assert.ok(gasSub.label.startsWith('لوله گاز'));

  // 3. Floor drawn_path drain_pipe
  const floorDrain = useDoorStore.getState().addRoomUtility('drain', {
    subKind: 'drain_pipe',
    runMode: 'drawn_path',
    wallSide: 'floor',
    points: [
      { planX: -400.14, planY: 1100.26 },
      { planX: 200.54, planY: 1500.86 },
    ],
  });
  assert.equal(floorDrain.diameterMm, 63);
  assert.ok(floorDrain.label.startsWith('لوله فاضلاب'));
  assert.deepEqual(floorDrain.points, [
    { planX: -400.1, planY: 1100.3 },
    { planX: 200.5, planY: 1500.9 },
  ]);
  assert.equal(floorDrain.planX, -99.8);
  assert.equal(floorDrain.planY, 1300.6);

  // 4. Package boiler preset + explicit widthMm / heightMm / depthFromWallMm sync
  const pkgDefault = useDoorStore.getState().addRoomUtility('package', {
    subKind: 'package_boiler',
    wallSide: 'back',
    offsetMm: 1400,
  });
  assert.equal(pkgDefault.widthMm, 420);
  assert.equal(pkgDefault.sizeMm, 420);
  assert.equal(pkgDefault.diameterMm, 420);
  assert.equal(pkgDefault.heightMm, 720);
  assert.equal(pkgDefault.depthFromWallMm, 320);
  assert.equal(pkgDefault.elevationMm, 1350);
  assert.ok(pkgDefault.label.startsWith('پکیج دیواری'));

  useDoorStore.getState().updateRoomUtility(pkgDefault.id, {
    widthMm: 440,
    heightMm: 750,
    depthFromWallMm: 330,
  });
  const pkgUpdated = useDoorStore.getState().roomConfig.utilities.find((u) => u.id === pkgDefault.id);
  assert.equal(pkgUpdated.widthMm, 440);
  assert.equal(pkgUpdated.sizeMm, 440);
  assert.equal(pkgUpdated.diameterMm, 440);
  assert.equal(pkgUpdated.heightMm, 750);
  assert.equal(pkgUpdated.depthFromWallMm, 330);
  assert.equal(pkgUpdated.depthMm, 330);

  useDoorStore.getState().resetAll();
});

test('Wave D: utilityDims CRUD + undoStudio/redoStudio, canvas2dView shape clamping, activeUtilityDrawTool, and resetAll', async () => {
  const server = await getViteServer();
  const { useDoorStore } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  useDoorStore.getState().resetAll();

  assert.deepEqual(useDoorStore.getState().roomConfig.utilityDims, []);
  assert.equal(useDoorStore.getState().canvas2dView, 'plan');
  assert.equal(useDoorStore.getState().activeUtilityDrawTool, null);

  // 1. addUtilityDim / removeUtilityDim / clearUtilityDims + undo/redo
  const d1 = useDoorStore.getState().addUtilityDim({
    view: 'plan',
    x1: 100.14,
    y1: 200.26,
    x2: 125.14,
    y2: 200.26,
    offset: 180,
    label: '25mm',
  });
  const d2 = useDoorStore.getState().addUtilityDim({
    view: 'elev_back',
    x1: 500,
    y1: -1050,
    x2: 940,
    y2: -1050,
  });
  assert.equal(useDoorStore.getState().roomConfig.utilityDims.length, 2);
  assert.equal(useDoorStore.getState().roomConfig.utilityDims[0].id, d1);
  assert.equal(useDoorStore.getState().roomConfig.utilityDims[0].x1, 100.1);
  assert.equal(useDoorStore.getState().roomConfig.utilityDims[1].offset, 220);

  // Undo removes d2; redo restores d2
  useDoorStore.getState().undoStudio();
  assert.equal(useDoorStore.getState().roomConfig.utilityDims.length, 1);
  useDoorStore.getState().redoStudio();
  assert.equal(useDoorStore.getState().roomConfig.utilityDims.length, 2);

  // clearUtilityDims('plan') keeps elev_back dim
  useDoorStore.getState().clearUtilityDims('plan');
  assert.equal(useDoorStore.getState().roomConfig.utilityDims.length, 1);
  assert.equal(useDoorStore.getState().roomConfig.utilityDims[0].id, d2);

  // removeUtilityDim(d2) clears last dim; undo restores it
  useDoorStore.getState().removeUtilityDim(d2);
  assert.equal(useDoorStore.getState().roomConfig.utilityDims.length, 0);
  useDoorStore.getState().undoStudio();
  assert.equal(useDoorStore.getState().roomConfig.utilityDims.length, 1);

  // clearUtilityDims() clears all
  useDoorStore.getState().clearUtilityDims();
  assert.equal(useDoorStore.getState().roomConfig.utilityDims.length, 0);

  // 2. setCanvas2dView clamping by room shape
  useDoorStore.getState().setRoomConfig({ shape: 'straight' });
  useDoorStore.getState().setCanvas2dView('elev_left');
  assert.equal(useDoorStore.getState().canvas2dView, 'elev_back');
  useDoorStore.getState().setCanvas2dView('elev_right');
  assert.equal(useDoorStore.getState().canvas2dView, 'elev_back');

  useDoorStore.getState().setRoomConfig({ shape: 'l_shape' });
  useDoorStore.getState().setCanvas2dView('elev_left');
  assert.equal(useDoorStore.getState().canvas2dView, 'elev_left');
  useDoorStore.getState().setCanvas2dView('elev_right');
  assert.equal(useDoorStore.getState().canvas2dView, 'elev_back');

  useDoorStore.getState().setRoomConfig({ shape: 'u_shape' });
  useDoorStore.getState().setCanvas2dView('elev_right');
  assert.equal(useDoorStore.getState().canvas2dView, 'elev_right');

  // Switching shape back to l_shape auto-clamps elev_right -> elev_back
  useDoorStore.getState().setRoomConfig({ shape: 'l_shape' });
  assert.equal(useDoorStore.getState().canvas2dView, 'elev_back');

  // 3. setActiveUtilityDrawTool ensures utilities layer visible
  useDoorStore.getState().setParallaxStage('walls');
  assert.equal(useDoorStore.getState().parallaxLayers.utilities, false);
  useDoorStore.getState().setActiveUtilityDrawTool('gas_pipe');
  assert.equal(useDoorStore.getState().activeUtilityDrawTool, 'gas_pipe');
  assert.equal(useDoorStore.getState().parallaxLayers.utilities, true);
  useDoorStore.getState().setActiveUtilityDrawTool('invalid_tool_xyz');
  assert.equal(useDoorStore.getState().activeUtilityDrawTool, 'gas_pipe');
  useDoorStore.getState().setActiveUtilityDrawTool(null);
  assert.equal(useDoorStore.getState().activeUtilityDrawTool, null);

  // Ephemeral UI state NOT in partialize
  const partialize = useDoorStore.persist.getOptions().partialize;
  const persisted = partialize(useDoorStore.getState());
  assert.equal('canvas2dView' in persisted, false);
  assert.equal('activeUtilityDrawTool' in persisted, false);
  assert.ok(Array.isArray(persisted.roomConfig.utilityDims));

  // 4. resetAll clears canvas2dView, activeUtilityDrawTool, and roomConfig.utilityDims
  useDoorStore.getState().setCanvas2dView('elev_back');
  useDoorStore.getState().setActiveUtilityDrawTool('package');
  useDoorStore.getState().addUtilityDim({ view: 'elev_back', x1: 0, y1: 0, x2: 100, y2: 0 });
  useDoorStore.getState().resetAll();
  assert.equal(useDoorStore.getState().canvas2dView, 'plan');
  assert.equal(useDoorStore.getState().activeUtilityDrawTool, null);
  assert.deepEqual(useDoorStore.getState().roomConfig.utilityDims, []);
});

test('changeRoomShape: U -> L / Straight with move_back, move_left, delete, and undoStudio', async () => {
  const server = await getViteServer();
  const { useDoorStore } = await server.ssrLoadModule('/src/store/useDoorStore.js');
  const { computeKitchenLayout } = await server.ssrLoadModule('/src/utils/kitchenLayoutEngine.js');

  const seedUShape = () => {
    useDoorStore.getState().resetAll();
    useDoorStore.setState({
      roomConfig: {
        ...useDoorStore.getState().roomConfig,
        shape: 'u_shape',
        backWallMm: 4200,
        leftWallMm: 2800,
        rightWallMm: 2800,
      },
      wallUnits: [
        { id: 'u_back', unitType: 'base_standard', category: 'base', title: 'پشت', width: 600, height: 850, depth: 560, wallSide: 'back' },
        { id: 'u_left', unitType: 'base_standard', category: 'base', title: 'چپ', width: 600, height: 850, depth: 560, wallSide: 'left' },
        { id: 'u_right', unitType: 'base_standard', category: 'base', title: 'راست', width: 600, height: 850, depth: 560, wallSide: 'right', linkedOrderId: 'ord_r1' },
      ],
      selectedWallUnitId: 'u_right',
      orderList: [
        { id: 'ord_r1', recipeConfig: { id: 'u_right' }, parts: [] },
        { id: 'ord_keep', recipeConfig: { id: 'u_back' }, parts: [] },
      ],
      studioHistoryPast: [],
      studioHistoryFuture: [],
    });
  };

  // 1. U -> L with move_back
  seedUShape();
  useDoorStore.getState().changeRoomShape('l_shape', 'move_back');
  let st = useDoorStore.getState();
  assert.equal(st.roomConfig.shape, 'l_shape');
  assert.equal(st.wallUnits.find((u) => u.id === 'u_right').wallSide, 'back');
  let layout = computeKitchenLayout(st.wallUnits, st.roomConfig);
  assert.equal(layout.effectiveShape, 'l_shape');
  assert.equal(layout.wallGeometry.right, null);

  // undoStudio restores u_shape and right wallSide atomically
  useDoorStore.getState().undoStudio();
  st = useDoorStore.getState();
  assert.equal(st.roomConfig.shape, 'u_shape');
  assert.equal(st.wallUnits.find((u) => u.id === 'u_right').wallSide, 'right');

  // 2. U -> L with move_left
  seedUShape();
  useDoorStore.getState().changeRoomShape('l_shape', 'move_left');
  st = useDoorStore.getState();
  assert.equal(st.roomConfig.shape, 'l_shape');
  assert.equal(st.wallUnits.find((u) => u.id === 'u_right').wallSide, 'left');
  layout = computeKitchenLayout(st.wallUnits, st.roomConfig);
  assert.equal(layout.effectiveShape, 'l_shape');
  assert.equal(layout.wallGeometry.right, null);

  // 3. U -> L with delete (removes right unit, clears selectedWallUnitId & linked order, undo restores)
  seedUShape();
  useDoorStore.getState().changeRoomShape('l_shape', 'delete');
  st = useDoorStore.getState();
  assert.equal(st.roomConfig.shape, 'l_shape');
  assert.equal(st.wallUnits.some((u) => u.id === 'u_right'), false);
  assert.notEqual(st.selectedWallUnitId, 'u_right');
  assert.equal(st.orderList.some((o) => o.id === 'ord_r1'), false);
  assert.equal(st.orderList.some((o) => o.id === 'ord_keep'), true);
  layout = computeKitchenLayout(st.wallUnits, st.roomConfig);
  assert.equal(layout.effectiveShape, 'l_shape');

  useDoorStore.getState().undoStudio();
  st = useDoorStore.getState();
  assert.equal(st.roomConfig.shape, 'u_shape');
  assert.equal(st.wallUnits.some((u) => u.id === 'u_right'), true);

  // 4. U -> straight with move_back & canvas2dView clamping
  seedUShape();
  useDoorStore.getState().setCanvas2dView('elev_right');
  assert.equal(useDoorStore.getState().canvas2dView, 'elev_right');
  useDoorStore.getState().changeRoomShape('straight', 'move_back');
  st = useDoorStore.getState();
  assert.equal(st.roomConfig.shape, 'straight');
  assert.equal(st.canvas2dView, 'elev_back');
  assert.equal(st.wallUnits.find((u) => u.id === 'u_left').wallSide, 'back');
  assert.equal(st.wallUnits.find((u) => u.id === 'u_right').wallSide, 'back');
  layout = computeKitchenLayout(st.wallUnits, st.roomConfig);
  assert.equal(layout.effectiveShape, 'straight');
  assert.equal(layout.wallGeometry.left, null);
  assert.equal(layout.wallGeometry.right, null);
});

// ── Bugs 32 & 33: Zero <input type="number"> anywhere under src/ ──
test('Bugs 32 & 33: zero <input type="number"> remain under test blum/src', () => {
  const srcRoot = path.join(rootDir, 'src');
  const matches = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) {
        const text = fs.readFileSync(full, 'utf8');
        if (/type\s*=\s*["']number["']/.test(text)) {
          matches.push(path.relative(rootDir, full));
        }
      }
    }
  };
  walk(srcRoot);
  assert.deepEqual(matches, [], `Found remaining type="number" inputs in: ${matches.join(', ')}`);
});
