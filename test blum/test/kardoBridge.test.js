/**
 * تست‌های پل کاردو — قرارداد کامل قطعات (نوار لبه، رگه، یراق، مسیر تولید)
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

import {
  normalizePartEdges,
  buildPartsPayload,
  buildDesignerOrderPayload,
} from '../src/utils/kardoApiBridge.js';
import {
  buildLockedNestingPlan,
  buildKardoStep2Payload,
  captureStudioSnapshot,
  convertTestBlumPartToKardo,
  extractStudioSnapshotRestore,
  normalizeHardwareScope,
  detectKardoEmbed,
  setInMemoryBridgeAuth,
  clearInMemoryBridgeAuth,
} from '../src/utils/kardoWizardBridge.js';
import { optimizeCutList } from '../src/utils/nestingEngine.js';
import { buildUnitFromTemplate } from '../src/utils/unitTemplateEngine.js';
import { evaluatePartRouting } from '../src/utils/workflowGenerator.js';
import { optimizeMultiMaterial } from '../src/utils/offcutInventory.js';

test('normalizePartEdges — شکل آرایهٔ موتور یونیت', () => {
  const edges = normalizePartEdges([
    { side: 'L', bandLabel: 'PVC ۲میل' },
    { side: 'R', bandLabel: 'PVC ۲میل' },
    { side: 'T', bandLabel: 'PVC ۱میل' },
    { side: 'B', bandLabel: 'PVC ۱میل' },
  ]);
  assert.deepEqual(edges, {
    L1: 'PVC ۲میل',
    L2: 'PVC ۲میل',
    W1: 'PVC ۱میل',
    W2: 'PVC ۱میل',
  });
});

test('normalizePartEdges — شکل بولین ماشین‌حساب لیست برش', () => {
  const edges = normalizePartEdges({ top: true, bottom: false, left: true, right: false });
  assert.deepEqual(edges, { L1: 'PVC', L2: '', W1: 'PVC', W2: '' });
});

test('normalizePartEdges — بدون نوار لبه', () => {
  assert.deepEqual(normalizePartEdges(null), { L1: '', L2: '', W1: '', W2: '' });
  assert.deepEqual(normalizePartEdges([]), { L1: '', L2: '', W1: '', W2: '' });
});

test('buildPartsPayload — تعداد قطعه ضربدر تعداد سفارش می‌شود', () => {
  const parts = buildPartsPayload([
    {
      title: 'کابینت زمینی',
      quantity: 2,
      parts: [
        {
          name: 'دیواره',
          length: 720,
          width: 560,
          thickness: 16,
          count: 2,
          materialId: 'white_16',
          grainDirection: 'vertical',
          edges: [{ side: 'T', bandLabel: 'PVC ۱میل' }],
          _hingeCount: 0,
          holes: [1, 2, 3],
          grooves: [],
          isCnc: false,
          productionRoute: [
            { stationId: 'cut', title: 'برش', active: true },
            { stationId: 'edge', title: 'نوار لبه', active: true },
            { stationId: 'cnc', title: 'CNC', active: false },
          ],
        },
      ],
    },
  ]);

  assert.equal(parts.length, 1);
  assert.equal(parts[0].quantity, 4); // ۲×۲
  assert.equal(parts[0].unitName, 'کابینت زمینی');
  assert.equal(parts[0].thicknessMm, 16);
  assert.equal(parts[0].materialType, 'white_16');
  assert.equal(parts[0].grainDirection, 'vertical');
  assert.equal(parts[0].edgeW1, 'PVC ۱میل');
  assert.deepEqual(parts[0].hardware, {
    hingeCount: 0,
    holes: 3,
    grooves: 0,
    barcode: null,
    isCnc: false,
  });
  // فقط ایستگاه‌های فعال
  assert.deepEqual(parts[0].productionRoute, ['برش', 'نوار لبه']);
});

test('buildDesignerOrderPayload — parts و units هر دو در پی‌لود هستند', () => {
  const payload = buildDesignerOrderPayload(
    [
      {
        id: 'o1',
        title: 'کابینت زمینی ۸۰۰',
        itemType: 'cabinet',
        quantity: 1,
        totalArea: 2.5,
        totalPrice: 5000000,
        parts: [
          {
            name: 'دیواره',
            length: 720,
            width: 560,
            thickness: 16,
            count: 2,
            materialId: 'white_16',
            edges: [{ side: 'L', bandLabel: 'PVC' }],
          },
        ],
      },
    ],
    { projectTitle: 'تست', estimatedBudget: 5000000 },
  );

  assert.ok(Array.isArray(payload.units) && payload.units.length === 1, 'units برای سازگاری عقب‌رو');
  assert.ok(Array.isArray(payload.parts) && payload.parts.length === 1, 'parts کامل قطعات');
  assert.equal(payload.parts[0].name, 'دیواره');
  assert.equal(payload.parts[0].edgeL1, 'PVC');
  assert.equal(payload.productType, 'CABINET');
});

test('رگرسیون Bug #4: buildLockedNestingPlan شمارنده pieceIndex متمایز و متادیتای کامل قطعات چندتعدادی را حفظ می‌کند', () => {
  const doorWorkflow = [
    { id: 'step-1-saw', stationCode: 'SAW', title: 'برش ورق', active: true, done: false },
    { id: 'step-2-cnc', stationCode: 'CNC', title: 'ماشین‌کاری CNC', active: true, done: false },
    { id: 'step-3-qc_pack', stationCode: 'QC_PACK', title: 'بسته‌بندی', active: true, done: false },
  ];
  const doorEdges = [{ side: 'L', bandLabel: 'PVC 2mm', thickness: 2 }];

  const fromGroups = buildLockedNestingPlan({
    lockedAt: '2026-12-09T20:00:00.000Z',
    groups: [
      {
        materialId: 'oak_18',
        label: 'بلوط ۱۸ میل',
        thickness: 18,
        sheetWidth: 2440,
        sheetHeight: 1220,
        sheets: [
          {
            sheetNumber: 1,
            width: 2440,
            height: 1220,
            efficiency: 72,
            parts: [
              {
                id: 'door-a',
                baseId: 'door-a',
                partId: 'door-a',
                name: 'درب شیکر',
                x: 10,
                y: 10,
                width: 396,
                height: 716,
                finishedWidth: 400,
                finishedHeight: 720,
                rotated: false,
                edges: doorEdges,
                workflow: doorWorkflow,
                canonicalStationCodes: ['SAW', 'CNC', 'QC_PACK'],
                isDoor: true,
                isCnc: true,
                cncReasons: ['قاب شیکر CNC'],
              },
              {
                id: 'door-a',
                baseId: 'door-a',
                partId: 'door-a',
                name: 'درب شیکر',
                x: 410,
                y: 10,
                width: 396,
                height: 716,
                finishedWidth: 400,
                finishedHeight: 720,
                rotated: false,
                edges: doorEdges,
                workflow: doorWorkflow,
                canonicalStationCodes: ['SAW', 'CNC', 'QC_PACK'],
                isDoor: true,
                isCnc: true,
                cncReasons: ['قاب شیکر CNC'],
              },
            ],
          },
          {
            sheetNumber: 2,
            width: 2440,
            height: 1220,
            efficiency: 40,
            placements: [
              {
                id: 'door-a',
                baseId: 'door-a',
                name: 'درب شیکر',
                x: 10,
                y: 10,
                width: 716,
                height: 396,
                finishedWidth: 400,
                finishedHeight: 720,
                rotated: true,
                edges: doorEdges,
                workflow: doorWorkflow,
                isDoor: true,
                isCnc: true,
                cncReasons: ['قاب شیکر CNC'],
              },
            ],
          },
        ],
      },
    ],
  });

  assert.equal(fromGroups.sheets.length, 2);
  const [p1, p2] = fromGroups.sheets[0].parts;
  const [p3] = fromGroups.sheets[1].parts;

  assert.equal(p1.pieceIndex, 1);
  assert.equal(p2.pieceIndex, 2);
  assert.equal(p3.pieceIndex, 3);
  for (const p of [p1, p2, p3]) {
    assert.equal(p.baseId, 'door-a');
    assert.equal(p.partId, 'door-a');
    assert.equal(p.finishedWidth, 400);
    assert.equal(p.finishedHeight, 720);
    assert.deepEqual(p.edges, doorEdges);
    assert.deepEqual(p.workflow, doorWorkflow);
    assert.deepEqual(p.canonicalStationCodes, ['SAW', 'CNC', 'QC_PACK']);
    assert.equal(p.isDoor, true);
    assert.equal(p.isCnc, true);
    assert.deepEqual(p.cncReasons, ['قاب شیکر CNC']);
  }

  // تست سرتاسری از خروجی optimizeMultiMaterial به buildLockedNestingPlan
  const multiNest = optimizeMultiMaterial([
    {
      id: 'panel-door',
      name: 'درب کمد',
      width: 450,
      height: 720,
      thickness: 18,
      count: 2,
      materialId: 'oak_18',
      edges: doorEdges,
      isDoor: true,
      isCnc: true,
      cncReasons: ['طرح CNC درب'],
      canonicalStationCodes: ['SAW', 'EDGE', 'CNC', 'QC_PACK'],
    },
  ]);
  const lockedFromEngine = buildLockedNestingPlan(multiNest);
  const placed = lockedFromEngine.sheets.flatMap((s) => s.parts);
  assert.equal(placed.length, 2);
  assert.deepEqual(
    placed.map((p) => p.pieceIndex).sort((a, b) => a - b),
    [1, 2],
  );
  assert.ok(placed.every((p) => p.baseId === 'panel-door' && p.partId === 'panel-door'));
  assert.ok(placed.every((p) => p.isDoor === true && p.isCnc === true));
  assert.ok(placed.every((p) => Array.isArray(p.cncReasons) && p.cncReasons.includes('طرح CNC درب')));
});

test('رگرسیون Bug #6: پشتیبانی کامل از hardwareScope=ON_SITE بدون ریست به WORKSHOP و با حذف ASSM کارگاهی', () => {
  assert.equal(normalizeHardwareScope('ON_SITE'), 'ON_SITE');
  assert.equal(normalizeHardwareScope(' on_site '), 'ON_SITE');
  assert.equal(normalizeHardwareScope('INSTALLER'), 'INSTALLER');
  assert.equal(normalizeHardwareScope('NONE'), 'NONE');
  assert.equal(normalizeHardwareScope('WORKSHOP'), 'WORKSHOP');
  assert.equal(normalizeHardwareScope('INVALID_SCOPE'), null);

  // موتور مسیریابی قطعه: ON_SITE و INSTALLER باید ASSM را حذف و QC_PACK را حفظ کنند
  const onSiteRoute = evaluatePartRouting({
    name: 'دیواره بدنه',
    width: 560,
    length: 720,
    thickness: 16,
    materialId: 'white_16',
    hardwareScope: 'ON_SITE',
  });
  assert.equal(onSiteRoute.canonicalStationCodes.includes('ASSM'), false);
  assert.equal(onSiteRoute.canonicalStationCodes.includes('QC_PACK'), true);

  const installerRoute = evaluatePartRouting({
    name: 'دیواره بدنه',
    width: 560,
    length: 720,
    thickness: 16,
    materialId: 'white_16',
    hardwareScope: 'INSTALLER',
  });
  assert.equal(installerRoute.canonicalStationCodes.includes('ASSM'), false);
  assert.equal(installerRoute.canonicalStationCodes.includes('QC_PACK'), true);

  // موتور قالب یونیت: ON_SITE حفظ می‌شود، یراق همچنان صادر می‌شود ولی ASSM کارگاهی حذف است
  const builtOnSite = buildUnitFromTemplate('ut_base_standard', {
    width: 800,
    height: 850,
    depth: 560,
    hardwareScope: 'ON_SITE',
  });
  assert.equal(builtOnSite.hardwareScope, 'ON_SITE');
  assert.equal(builtOnSite.config.hardwareScope, 'ON_SITE');
  assert.ok(builtOnSite.hardwareList.length > 0, 'در حالت ON_SITE یراق‌آلات باید حفظ شوند');
  assert.ok(
    builtOnSite.parts.every((p) => !p.canonicalStationCodes.includes('ASSM')),
    'هیچ قطعه‌ای در حالت ON_SITE نباید ایستگاه ASSM کارگاهی داشته باشد',
  );

  // پی‌لود گام ۲ پل کاردو با hardwareScope=ON_SITE
  const step2 = buildKardoStep2Payload(
    {
      hardwareScope: 'ON_SITE',
      orderList: [
        {
          id: 'u-onsite',
          title: 'کابینت زمینی ۸۰۰',
          quantity: 1,
          parts: builtOnSite.parts,
          hardwareList: builtOnSite.hardwareList,
        },
      ],
    },
    { hardwareScope: 'ON_SITE' },
  );
  assert.ok(step2.parts.length > 0);
  assert.ok(
    step2.parts.every((p) => !p.canonicalStationCodes.includes('ASSM')),
    'خروجی parts در buildKardoStep2Payload با ON_SITE نباید ASSM داشته باشد',
  );
  assert.ok(
    step2.customUnits.every((u) => !u.canonicalStationCodes.includes('ASSM')),
    'خروجی customUnits در buildKardoStep2Payload با ON_SITE نباید ASSM داشته باشد',
  );
  assert.ok(step2.hardwareLines.length > 0, 'در حالت ON_SITE خطوط یراق حذف نمی‌شوند');
});

test('رگرسیون Bug #10: پیام KARDO_STEP2_TOGGLE_FULLSCREEN در TopNavbar کانال را از detectKardoEmbed می‌خواند و ارسال می‌کند', () => {
  clearInMemoryBridgeAuth();
  const parsed = detectKardoEmbed('?embed=kardo-wizard&channel=kardo-ch-99&hardwareScope=ON_SITE');
  assert.equal(parsed.isEmbedded, true);
  assert.equal(parsed.channel, 'kardo-ch-99');
  assert.equal(parsed.hardwareScope, 'ON_SITE');

  setInMemoryBridgeAuth({ channel: 'mem-ch-77', initialized: true });
  const fromMemory = detectKardoEmbed('');
  assert.equal(fromMemory.channel, 'mem-ch-77');
  assert.equal(fromMemory.isEmbedded, true);
  clearInMemoryBridgeAuth();

  const topNavbarSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/TopNavbar.jsx'),
    'utf8',
  );
  assert.match(topNavbarSrc, /detectKardoEmbed/);
  assert.match(
    topNavbarSrc,
    /KARDO_STEP2_TOGGLE_FULLSCREEN[\s\S]{0,120}\bchannel\b/,
    'TopNavbar باید channel را همراه با پیام KARDO_STEP2_TOGGLE_FULLSCREEN ارسال کند',
  );
});

let viteServer = null;
after(async () => {
  if (viteServer) {
    await viteServer.close();
    viteServer = null;
  }
});

test('رگرسیون Bug #6 (useDoorStore): setHardwareScope("ON_SITE") مقدار را حفظ کرده و ASSM را از قطعات سفارش حذف می‌کند', async () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = path.resolve(__dirname, '..');
  viteServer = await createServer({
    root: rootDir,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  });
  const { useDoorStore } = await viteServer.ssrLoadModule('/src/store/useDoorStore.js');
  useDoorStore.getState().resetAll();
  useDoorStore.getState().clearOrder();

  useDoorStore.getState().setParams({ mode: 'cabinet', cabWidth: 800, cabHeight: 720, cabDepth: 560 });
  useDoorStore.getState().addToOrder();
  useDoorStore.getState().setHardwareScope('ON_SITE');

  const st = useDoorStore.getState();
  assert.equal(st.hardwareScope, 'ON_SITE');
  assert.ok(st.orderList.length > 0);
  const allParts = st.orderList.flatMap((o) => o.parts || []);
  assert.ok(allParts.length > 0);
  assert.ok(
    allParts.every((p) => p.hardwareScope === 'ON_SITE' && !p.canonicalStationCodes.includes('ASSM')),
    'پس از setHardwareScope("ON_SITE") همه قطعات باید hardwareScope=ON_SITE و بدون ASSM باشند',
  );

  // بررسی rehydrate / merge
  const persistOpts = useDoorStore.persist.getOptions();
  const merged = persistOpts.merge({ hardwareScope: 'ON_SITE' }, st);
  assert.equal(merged.hardwareScope, 'ON_SITE');

  useDoorStore.getState().resetAll();
  useDoorStore.getState().clearOrder();
});

test('captureStudioSnapshot + extractStudioSnapshotRestore: حفظ کامل یونیت انتخاب‌شده، ابعاد، آپشن‌ها و مرحله بدون catalogs/history', () => {
  const sampleStoreState = {
    mode: 'cabinet',
    activeTab: 'wall_layout',
    selectedWallUnitId: 'unit-99',
    activeUnitEditScope: 'door',
    wallUnits: [
      {
        id: 'unit-99',
        title: 'زمینی ۳ کشو',
        width: 900,
        height: 850,
        depth: 580,
        frontType: 'drawers',
        drawerCount: 3,
        doorModelCode: 'DL 2094',
        ralCode: 'RAL 7035',
      },
    ],
    roomConfig: { shape: 'l_shape', backWallMm: 4200, leftWallMm: 2800 },
    cabType: 'base',
    cabWidth: 900,
    cabHeight: 850,
    cabDepth: 580,
    cabThickness: 18,
    frontType: 'drawers',
    drawerCount: 3,
    shelvesCount: 2,
    backConstruction: 'grooved',
    width: 450,
    height: 720,
    thickness: 18,
    style: 'shaker',
    doorModelCode: 'DL 2094',
    ralCode: 'RAL 7035',
    handleType: 'profile_j',
    patternParams: { shaker: { frameWidth: 68 } },
    orderList: [],
    catalogs: { materials: [{ id: 'heavy' }] },
    studioHistoryPast: [{ wallUnits: [] }],
    readyDesigns: [{ id: 'heavy-design' }],
  };
  const sampleUiState = {
    wallViewMode: '3d',
    inspectorSection: 'selection',
    popupEditorUnitId: 'unit-99',
    wireframeMode: true,
    showDimensions: true,
  };

  const snap = captureStudioSnapshot(sampleStoreState, sampleUiState);
  assert.equal(snap.version, 1);
  assert.equal('catalogs' in snap.store, false);
  assert.equal('studioHistoryPast' in snap.store, false);
  assert.equal('readyDesigns' in snap.store, false);

  const restored = extractStudioSnapshotRestore(snap);
  assert.equal(restored.ok, true);
  assert.equal(restored.storePatch.selectedWallUnitId, 'unit-99');
  assert.equal(restored.storePatch.activeUnitEditScope, 'door');
  assert.equal(restored.storePatch.cabWidth, 900);
  assert.equal(restored.storePatch.cabDepth, 580);
  assert.equal(restored.storePatch.frontType, 'drawers');
  assert.equal(restored.storePatch.drawerCount, 3);
  assert.equal(restored.storePatch.shelvesCount, 2);
  assert.equal(restored.storePatch.style, 'shaker');
  assert.equal(restored.storePatch.doorModelCode, 'DL 2094');
  assert.equal(restored.storePatch.ralCode, 'RAL 7035');
  assert.equal(restored.storePatch.handleType, 'profile_j');
  assert.equal(restored.storePatch.backConstruction, 'grooved');
  assert.deepEqual(restored.storePatch.patternParams, { shaker: { frameWidth: 68 } });
  assert.equal(restored.storePatch.wallUnits.length, 1);
  assert.equal(restored.storePatch.wallUnits[0].id, 'unit-99');
  assert.equal(restored.uiPatch.wallViewMode, '3d');
  assert.equal(restored.uiPatch.inspectorSection, 'selection');
  assert.equal(restored.uiPatch.popupEditorUnitId, 'unit-99');
  assert.equal(restored.uiPatch.wireframeMode, true);

  const payload = buildKardoStep2Payload(sampleStoreState, { uiState: sampleUiState });
  assert.ok(payload.studioSnapshot);
  assert.equal(payload.studioSnapshot.store.selectedWallUnitId, 'unit-99');
  assert.equal(payload.studioSnapshot.ui.wallViewMode, '3d');
});

test('1C Bridge: TRIM, preserveExplicitOrder و حذف SUB_ASSEMBLY از چیدمان و متراژ متریال', () => {
  const veneerEval = evaluatePartRouting({
    name: 'صفحه روکش بلوط',
    material: 'روکش بلوط طبیعی',
    finish: 'wood_coating',
    requiresVeneerPress: true,
    hasEdge: true,
    cncOps: [{ type: 'GROOVE' }],
  });
  assert.equal(veneerEval.canonicalStationCodes.includes('TRIM'), true);
  assert.ok(
    veneerEval.canonicalStationCodes.indexOf('TRIM') <
      veneerEval.canonicalStationCodes.indexOf('QC_PACK'),
  );

  const explicitEval = evaluatePartRouting({
    name: 'قوس مونتاژشده',
    preserveExplicitOrder: true,
    customWorkflowSteps: ['ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK'],
  });
  assert.equal(explicitEval.preserveExplicitOrder, true);
  assert.deepEqual(explicitEval.canonicalStationCodes, [
    'ASSM',
    'VENEER_PRESS',
    'TRIM',
    'PAINT',
    'QC_PACK',
  ]);

  const bridged = convertTestBlumPartToKardo(
    {
      id: 'sub-arch-1',
      name: 'قوس مونتاژشده',
      partKind: 'SUB_ASSEMBLY',
      width: 600,
      length: 800,
      thickness: 16,
      preserveExplicitOrder: true,
      customWorkflowSteps: ['ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK'],
    },
    { id: 'u1', title: 'قوس' },
    0,
  );
  assert.equal(bridged.customUnit.partKind, 'SUB_ASSEMBLY');
  assert.equal(bridged.customUnit.sheetNestable, false);
  assert.equal(bridged.customUnit.materialCostExempt, true);
  assert.equal(bridged.customUnit.preserveExplicitOrder, true);
  assert.deepEqual(bridged.customUnit.canonicalStationCodes, [
    'ASSM',
    'VENEER_PRESS',
    'TRIM',
    'PAINT',
    'QC_PACK',
  ]);

  const comp = {
    id: 'stud-1',
    name: 'استاد قوس',
    width: 100,
    length: 800,
    thickness: 16,
    count: 2,
    material: 'MDF خام ۱۶ میل',
    edges: { left: true },
    partKind: 'COMPONENT',
  };
  const sub = {
    id: 'arch-sub-1',
    name: 'قوس کامل',
    width: 1200,
    length: 2000,
    thickness: 16,
    count: 1,
    material: 'MDF خام ۱۶ میل',
    edges: { top: true, bottom: true, left: true, right: true },
    partKind: 'SUB_ASSEMBLY',
    sheetNestable: false,
    materialCostExempt: true,
  };
  const cutRes = optimizeCutList([comp, sub], { sheetWidth: 2440, sheetHeight: 1220 });
  const placedNames = cutRes.sheets.flatMap((s) => s.parts.map((p) => p.name));
  assert.ok(placedNames.includes('استاد قوس'));
  assert.equal(placedNames.includes('قوس کامل'), false);

  const pkg = buildKardoStep2Payload({
    orderList: [{ id: 'u1', title: 'قوس', quantity: 1, parts: [comp, sub] }],
  });
  assert.equal(pkg.suggestedMetrics.pvcMeters, 2);
});
