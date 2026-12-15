import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildUnitFromTemplate,
  computePolyboardFrontDimensions,
} from '../src/utils/unitTemplateEngine.js';
import { calculateCabinetParts } from '../src/utils/cutlistCalculator.js';
import { selectBlumHingeCranking } from '../src/utils/blumHardwareEngine.js';
import {
  evaluatePartRouting,
  generateProductionRoute,
  mapRouteToCanonicalStationCodes,
  resolvePartProfile,
} from '../src/utils/workflowGenerator.js';
import { getPartRoute } from '../src/utils/routingEngine.js';
import { parseDxfFile } from '../src/io/dxfImport.js';
import {
  parseCadCommandOrValue,
  syncCadDraftedCncOps,
} from '../src/utils/cadDraftingEngine.js';
import {
  buildKardoStep2Payload,
  buildLockedNestingPlan,
} from '../src/utils/kardoWizardBridge.js';
import { buildDefaultCatalogs } from '../src/utils/catalogDefaults.js';

function makeDxf(entitiesLines = []) {
  return ['0', 'SECTION', '2', 'ENTITIES', ...entitiesLines, '0', 'ENDSEC', '0', 'EOF'].join('\n');
}

function dxfRect(x, y, w, h, layer = 'OUTLINE') {
  return [
    '0', 'LWPOLYLINE',
    '8', layer,
    '70', '1',
    '10', String(x), '20', String(y),
    '10', String(x + w), '20', String(y),
    '10', String(x + w), '20', String(y + h),
    '10', String(x), '20', String(y + h),
  ];
}

function dxfLine(x1, y1, x2, y2, layer = '0') {
  return [
    '0', 'LINE',
    '8', layer,
    '10', String(x1), '20', String(y1),
    '11', String(x2), '21', String(y2),
  ];
}

function dxfCircle(cx, cy, r, layer = '0') {
  return [
    '0', 'CIRCLE',
    '8', layer,
    '10', String(cx), '20', String(cy),
    '40', String(r),
  ];
}

/* ─── ۱. ریاضیات اورلی Polyboard و انتخاب خودکار خم لولای بلوم ─── */

test('Polyboard Overlay: محاسبه دقیق full_overlay، half_overlay، inset و custom + خم لولای بلوم', () => {
  const full = computePolyboardFrontDimensions({
    outerW: 800,
    outerH: 750,
    thickness: 18,
    overlayMode: 'full_overlay',
    insetGapMm: 2,
    centerGapMm: 3,
    doorCount: 2,
  });
  assert.equal(full.innerW, 764);
  assert.equal(full.innerH, 714);
  assert.equal(full.totalFrontW, 796); // 800 - 2*2
  assert.equal(full.totalFrontH, 746); // 750 - 2*2
  assert.equal(full.singleDoorW, 396.5); // (796 - 3) / 2
  assert.equal(full.hingeCranking.cranking, 'straight');
  assert.equal(full.hingeCranking.crankingMm, 0);
  assert.equal(full.hingeCranking.id, 'hw_hinge');

  const half = computePolyboardFrontDimensions({
    outerW: 800,
    outerH: 750,
    thickness: 18,
    overlayMode: 'half_overlay',
    insetGapMm: 2,
    centerGapMm: 3,
    doorCount: 2,
  });
  assert.equal(half.effectiveOverlays.left, 8); // 18/2 - 2/2
  assert.equal(half.effectiveOverlays.right, 8);
  assert.equal(half.totalFrontW, 780); // 764 + 8 + 8
  assert.equal(half.singleDoorW, 388.5);
  assert.equal(half.hingeCranking.cranking, 'half_cranked');
  assert.equal(half.hingeCranking.crankingMm, 9.5);
  assert.equal(half.hingeCranking.id, 'hw_hinge_half');

  const inset = computePolyboardFrontDimensions({
    outerW: 800,
    outerH: 750,
    thickness: 18,
    overlayMode: 'inset',
    insetGapMm: 2,
    centerGapMm: 3,
    doorCount: 2,
  });
  assert.equal(inset.totalFrontW, 760); // 764 - 4
  assert.equal(inset.totalFrontH, 710); // 714 - 4
  assert.equal(inset.singleDoorW, 378.5);
  assert.equal(inset.hingeCranking.cranking, 'full_cranked');
  assert.equal(inset.hingeCranking.crankingMm, 18);
  assert.equal(inset.hingeCranking.id, 'hw_hinge_inset');

  const custom = computePolyboardFrontDimensions({
    outerW: 800,
    outerH: 750,
    thickness: 18,
    overlayMode: 'custom',
    overlayLeftMm: 12,
    overlayRightMm: 6,
    overlayTopMm: 14,
    overlayBottomMm: 10,
    centerGapMm: 4,
    doorCount: 2,
  });
  assert.equal(custom.totalFrontW, 782); // 764 + 12 + 6
  assert.equal(custom.totalFrontH, 738); // 714 + 14 + 10
  assert.equal(custom.singleDoorW, 389); // (782 - 4) / 2

  assert.equal(selectBlumHingeCranking('full_overlay').code, '71B3550');
  assert.equal(selectBlumHingeCranking('half_overlay').code, '71B3650');
  assert.equal(selectBlumHingeCranking('inset').code, '71B3750');
});

test('Polyboard BOM: انتخاب خودکار یراق لولای نیم‌خم و تمام‌خم بلوم در لیست یراق یونیت', () => {
  const catalogs = buildDefaultCatalogs();
  const unitHalf = buildUnitFromTemplate('ut_base_standard', {
    width: 800,
    height: 850,
    depth: 560,
    thickness: 18,
    overlayMode: 'half_overlay',
  }, catalogs);
  const halfHinge = unitHalf.hardwareList.find((h) => h.id === 'hw_hinge_half');
  assert.ok(halfHinge, 'باید hw_hinge_half برای نیم‌روبند انتخاب شود');
  assert.equal(halfHinge.crankingMm, 9.5);

  const unitInset = buildUnitFromTemplate('ut_base_standard', {
    width: 800,
    height: 850,
    depth: 560,
    thickness: 18,
    overlayMode: 'inset',
  }, catalogs);
  const insetHinge = unitInset.hardwareList.find((h) => h.id === 'hw_hinge_inset');
  assert.ok(insetHinge, 'باید hw_hinge_inset برای توکار انتخاب شود');
  assert.equal(insetHinge.crankingMm, 18);
});

/* ─── ۲. اولویت اتصال بدنه Polyboard و ساختار فیبر پشت (تغییر خودکار CNC) ─── */

test('Polyboard Carcass Priority: تفاوت over_sides/under_sides در برابر between_sides + عقب‌نشینی طبقه', () => {
  const between = buildUnitFromTemplate('ut_base_standard', {
    width: 800,
    height: 850,
    depth: 560,
    thickness: 18,
    plinthHeight: 100,
    topConstruction: 'full_top',
    topPriority: 'between_sides',
    bottomPriority: 'between_sides',
    shelfSetbackMm: 10,
  });
  const overUnder = buildUnitFromTemplate('ut_base_standard', {
    width: 800,
    height: 850,
    depth: 560,
    thickness: 18,
    plinthHeight: 100,
    topConstruction: 'full_top',
    topPriority: 'over_sides',
    bottomPriority: 'under_sides',
    shelfSetbackMm: 30,
  });

  const gBetween = between.parts.find((p) => p.name.includes('Gables'));
  const gOverUnder = overUnder.parts.find((p) => p.name.includes('Gables'));
  assert.equal(gBetween.length, 750);
  assert.equal(gOverUnder.length, 750 - 36); // کسر سقف و کف از ارتفاع دیواره

  const dBetween = between.parts.find((p) => p.name.includes('Deck') && !p.name.includes('Top'));
  const dUnder = overUnder.parts.find((p) => p.name.includes('Deck') && !p.name.includes('Top'));
  assert.equal(dBetween.width, 764);
  assert.equal(dUnder.width, 800);

  const tBetween = between.parts.find((p) => p.name.includes('Top Deck'));
  const tOver = overUnder.parts.find((p) => p.name.includes('Top Deck'));
  assert.equal(tBetween.width, 764);
  assert.equal(tOver.width, 800);

  const s1 = between.parts.find((p) => p.name.includes('Shelves'));
  const s2 = overUnder.parts.find((p) => p.name.includes('Shelves'));
  assert.equal(s1.length - s2.length, 20, 'افزایش shelfSetbackMm به میزان ۲۰mm باید عمق طبقه را ۲۰mm کم کند');
});

test('Polyboard Back Construction: حالت grooved شیار CNC می‌دهد ولی overlay_nailed شیار CNC روی دیواره‌ها حذف می‌کند و فیبر هرگز EDGE/CNC نمی‌گیرد', () => {
  const groovedUnit = buildUnitFromTemplate('ut_base_standard', {
    width: 800,
    height: 850,
    depth: 560,
    thickness: 18,
    topConstruction: 'full_top',
    backConstruction: 'grooved',
    backThickness: 3,
    backGrooveDepthMm: 8,
    doorStyle: 'flat',
    cncBoring: false,
  });
  const gGrooved = groovedUnit.parts.find((p) => p.name.includes('Gables'));
  const backGrooved = groovedUnit.parts.find((p) => p.role === 'back_panel');
  const doorFlat = groovedUnit.parts.find((p) => p.isDoor);

  assert.equal(gGrooved.grooves.length, 1);
  assert.equal(gGrooved.hasCNC, true);
  assert.ok(gGrooved.cncReasons.includes('شیار فیبر پشت'));
  assert.ok(gGrooved.canonicalStationCodes.includes('CNC'));

  // فیبر ۳ میل بدون نوار و بدون CNC
  assert.deepEqual(backGrooved.edges, []);
  assert.equal(backGrooved.hasCNC, false);
  assert.equal(backGrooved.canonicalStationCodes.includes('EDGE'), false);
  assert.equal(backGrooved.canonicalStationCodes.includes('CNC'), false);
  assert.deepEqual(backGrooved.canonicalStationCodes, ['SAW', 'ASSM', 'QC_PACK']);
  // ابعاد فیبر بر اساس عمق شیار ۸ میل دقیق محاسبه شده باشد: innerW(764) + 2*8 - 2 = 778
  assert.equal(backGrooved.width, 778);

  // درب ساده فلت بدون سوراخکاری CNC نباید CNC بگیرد
  assert.equal(doorFlat.hasCNC, false);
  assert.equal(doorFlat.canonicalStationCodes.includes('CNC'), false);

  // حالت روکوب پشت بدنه (overlay_nailed): هیچ شیار CNC روی دیواره‌ها و کف و سقف وجود ندارد!
  const nailedUnit = buildUnitFromTemplate('ut_base_standard', {
    width: 800,
    height: 850,
    depth: 560,
    thickness: 18,
    topConstruction: 'full_top',
    backConstruction: 'overlay_nailed',
    backThickness: 3,
    doorStyle: 'flat',
    cncBoring: false,
  });
  const gNailed = nailedUnit.parts.find((p) => p.name.includes('Gables'));
  const deckNailed = nailedUnit.parts.find((p) => p.name.includes('Deck') && !p.name.includes('Top'));
  const backNailed = nailedUnit.parts.find((p) => p.role === 'back_panel');

  assert.equal(gNailed.grooves.length, 0);
  assert.equal(gNailed.hasCNC, false);
  assert.deepEqual(gNailed.cncReasons, []);
  assert.equal(gNailed.canonicalStationCodes.includes('CNC'), false);
  assert.equal(deckNailed.grooves.length, 0);
  assert.equal(deckNailed.hasCNC, false);
  assert.equal(backNailed.width, 796); // W - 4
  assert.equal(backNailed.hasCNC, false);
  assert.equal(backNailed.canonicalStationCodes.includes('EDGE'), false);

  // بررسی cutlistCalculator در حالت overlay_nailed
  const calcNailed = calculateCabinetParts({
    cabWidth: 600,
    cabHeight: 850,
    cabDepth: 560,
    cabThickness: 18,
    plinthHeight: 100,
    cabType: 'base',
    overlayMode: 'inset',
    frontType: 'door_single',
    backConstruction: 'overlay_nailed',
    style: 'flat',
  });
  const calcGable = calcNailed.parts.find((p) => p.name.includes('Gables'));
  assert.equal(calcGable.hasCNC, false);
  assert.equal(calcNailed.hardware.hingeCranking.crankingMm, 18);
});

test('Deterministic Routing: پرداخت کاتالوگی هرگز به فیبر بدون لبه نوار یا به بدنه ساده CNC تزریق نمی‌کند', () => {
  const catalogs = buildDefaultCatalogs();
  const fiberPart = {
    name: 'فیبر ۳ میل پشت',
    role: 'back_panel',
    thickness: 3,
    length: 700,
    width: 560,
    edges: [],
    finishId: 'finish_melamine',
  };
  const fiberRoute = getPartRoute(fiberPart, catalogs);
  assert.equal(fiberRoute.hasCNC, false);
  assert.equal(fiberRoute.canonicalStationCodes.includes('EDGE'), false);
  assert.equal(fiberRoute.canonicalStationCodes.includes('CNC'), false);
  assert.deepEqual(fiberRoute.canonicalStationCodes, ['SAW', 'ASSM', 'QC_PACK']);

  const plainSide = {
    name: 'دیواره ساده بدنه',
    role: 'carcass',
    thickness: 16,
    length: 720,
    width: 560,
    edges: [{ side: 'L', bandLabel: 'PVC ۱میل' }],
    grooves: [],
    holes: [],
    finishId: 'finish_melamine',
  };
  const plainRoute = getPartRoute(plainSide, catalogs);
  assert.equal(plainRoute.hasCNC, false);
  assert.deepEqual(plainRoute.canonicalStationCodes, ['SAW', 'EDGE', 'ASSM', 'QC_PACK']);
});

/* ─── ۳. تشخیص هوشمند DXF و مسیر تولید خودکار ─── */

test('Smart DXF Auto-CNC: فیبر ۳ میل بدون EDGE+CNC، بدنه ساده بدون CNC، شیار/لولا۳۵/پین/پاکت/کانتور غیرمستطیلی با CNC و دلیل فارسی', () => {
  // ۱. فیبر ۳ میل ساده
  const dxfFiber = makeDxf(dxfRect(0, 0, 580, 710, 'OUTLINE'));
  const parsedFiber = parseDxfFile(dxfFiber, { thickness: 3 });
  assert.equal(parsedFiber.parts.length, 1);
  assert.equal(parsedFiber.parts[0].role, 'back_panel');
  assert.equal(parsedFiber.parts[0].hasCNC, false);
  assert.deepEqual(parsedFiber.parts[0].canonicalStationCodes, ['SAW', 'ASSM', 'QC_PACK']);

  // ۲. قطعه بدنه مستطیلی ساده بدون شیار/سوراخ → بدون CNC
  const dxfPlain = makeDxf(dxfRect(0, 0, 560, 720, 'OUTLINE'));
  const parsedPlain = parseDxfFile(dxfPlain, { thickness: 18 });
  assert.equal(parsedPlain.parts.length, 1);
  assert.equal(parsedPlain.parts[0].hasCNC, false);
  assert.deepEqual(parsedPlain.parts[0].cncReasons, []);
  assert.equal(parsedPlain.parts[0].canonicalStationCodes.includes('CNC'), false);

  // ۳. قطعه با شیار داخلی (خط باز داخلی) → شیار CNC
  const dxfGrooved = makeDxf([
    ...dxfRect(0, 0, 560, 720, 'OUTLINE'),
    ...dxfLine(16, 10, 16, 710, '0'),
  ]);
  const parsedGrooved = parseDxfFile(dxfGrooved, { thickness: 18 });
  assert.equal(parsedGrooved.parts[0].hasCNC, true);
  assert.equal(parsedGrooved.parts[0].grooves.length, 1);
  assert.ok(parsedGrooved.parts[0].cncReasons.includes('شیار CNC'));
  assert.ok(parsedGrooved.parts[0].canonicalStationCodes.includes('CNC'));

  // ۴. درب با دو سوراخ گازور ⌀35mm + پین طبقه ⌀5mm
  const dxfHinge = makeDxf([
    ...dxfRect(0, 0, 450, 720, 'OUTLINE'),
    ...dxfCircle(22.5, 100, 17.5, 'DRILL'),
    ...dxfCircle(22.5, 620, 17.5, 'DRILL'),
    ...dxfCircle(37, 360, 2.5, '0'),
  ]);
  const parsedHinge = parseDxfFile(dxfHinge, { thickness: 18 });
  const hPart = parsedHinge.parts[0];
  assert.equal(hPart.hasCNC, true);
  assert.equal(hPart.holes.length, 3);
  assert.ok(hPart.cncReasons.includes('جای لولا ۳۵ میلی‌متر'));
  assert.ok(hPart.cncReasons.includes('سوراخ‌کاری CNC'));
  assert.ok(hPart.canonicalStationCodes.includes('CNC'));
  assert.ok(hPart.cncOps.length >= 3);

  // ۵. قطعه با پاکت داخلی بسته در لایه POCKET
  const dxfPocket = makeDxf([
    ...dxfRect(0, 0, 450, 720, 'OUTLINE'),
    ...dxfRect(65, 65, 320, 590, 'POCKET'),
  ]);
  const parsedPocket = parseDxfFile(dxfPocket, { thickness: 18 });
  assert.equal(parsedPocket.parts.length, 1);
  assert.equal(parsedPocket.parts[0].hasCNC, true);
  assert.equal(parsedPocket.parts[0].pockets.length, 1);
  assert.ok(parsedPocket.parts[0].cncReasons.some((r) => r.includes('پاکت') || r.includes('برش داخلی')));

  // ۶. کانتور غیرمستطیلی (L شکل / برش خورده ۶ گوشه)
  const dxfNotched = makeDxf([
    '0', 'LWPOLYLINE', '8', 'OUTLINE', '70', '1',
    '10', '0', '20', '0',
    '10', '600', '20', '0',
    '10', '600', '20', '500',
    '10', '450', '20', '500',
    '10', '450', '20', '700',
    '10', '0', '20', '700',
  ]);
  const parsedNotched = parseDxfFile(dxfNotched, { thickness: 18 });
  assert.equal(parsedNotched.parts[0].isNonRectangular, true);
  assert.equal(parsedNotched.parts[0].hasCNC, true);
  assert.ok(parsedNotched.parts[0].cncReasons.includes('کانتور غیرمستطیلی'));
  assert.ok(parsedNotched.parts[0].canonicalStationCodes.includes('CNC'));
});

/* ─── ۴. دستورات دقیق AutoCAD و همگام‌سازی زنده CNC در CAD ─── */

test('AutoCAD Precision Drafting: پارسر دستورات دقیق (D35، G 16,8، L 600، لایه‌ها) و همگام‌سازی زنده CNC و مسیر تولید', () => {
  const diam = parseCadCommandOrValue('D 35');
  assert.equal(diam.kind, 'diameter');
  assert.equal(diam.value, 35);
  assert.equal(diam.radius, 17.5);

  const grooveCmd = parseCadCommandOrValue('G 16,8');
  assert.deepEqual(grooveCmd, { kind: 'groove_spec', offsetMm: 16, depthMm: 8 });

  const layerCmd = parseCadCommandOrValue('DRILL_35');
  assert.deepEqual(layerCmd, { kind: 'layer', layer: 'DRILL_35' });

  const lenCmd = parseCadCommandOrValue('L 600', { basePt: { x: 0, y: 0 }, cursorPt: { x: 100, y: 0 } });
  assert.deepEqual(lenCmd, { kind: 'point', x: 600, y: 0 });

  // مستطیل ساده روی لایه OUTLINE بدون CNC
  const panel = { id: 'p1', type: 'rect', x: 0, y: 0, width: 560, height: 720, layer: 'OUTLINE' };
  const [plainSynced] = syncCadDraftedCncOps([panel]);
  assert.equal(plainSynced.hasCNC, false);
  assert.equal(plainSynced.canonicalStationCodes.includes('CNC'), false);

  // افزودن شیار روی GROOVE و جای لولا روی DRILL_35 داخل همان قطعه → مسیر زنده به CNC به‌روزرسانی می‌شود
  const grooveEnt = { id: 'g1', type: 'line', x1: 16, y1: 10, x2: 16, y2: 710, layer: 'GROOVE', depthMm: 8, grooveWidthMm: 4 };
  const drillEnt = { id: 'h1', type: 'circle', cx: 22.5, cy: 100, r: 17.5, layer: 'DRILL_35', depthMm: 12.5 };
  const [cncSynced] = syncCadDraftedCncOps([panel, grooveEnt, drillEnt]);
  assert.equal(cncSynced.hasCNC, true);
  assert.equal(cncSynced.grooves.length, 1);
  assert.equal(cncSynced.holes.length, 1);
  assert.equal(cncSynced.cncOps.length, 2);
  assert.ok(cncSynced.cncReasons.includes('شیار CNC'));
  assert.ok(cncSynced.cncReasons.includes('جای لولا ۳۵ میلی‌متر'));
  assert.ok(cncSynced.canonicalStationCodes.includes('CNC'));
});

/* ─── ۵. پل نقشه برش واحد قفل‌شده (LockedNestingPlanV1) و ایستگاه‌های استاندارد کاردو ─── */

test('Kardo Bridge LockedNestingPlanV1: ارسال lockedNestingPlan و customWorkflowSteps استاندارد با cncOps و cncReasons', () => {
  const unit = buildUnitFromTemplate('ut_base_standard', {
    width: 800,
    height: 850,
    depth: 560,
    thickness: 18,
    backConstruction: 'overlay_nailed',
    doorStyle: 'flat',
    cncBoring: false,
  });

  const fakeNesting = {
    source: 'all',
    lockedAt: '2026-12-09T12:00:00.000Z',
    sawState: {
      sheetWidthMm: 3660,
      sheetHeightMm: 1830,
      kerfMm: 4,
      trimMm: 10,
      deductPvc: true,
    },
    grandTotalSheets: 1,
    groups: [
      {
        materialId: 'white_16',
        label: 'ام‌دی‌اف سفید ۱۶',
        thickness: 16,
        sheetWidth: 3660,
        sheetHeight: 1830,
        totalNewSheets: 1,
        sheets: [
          {
            sheetNumber: 1,
            width: 3660,
            height: 1830,
            efficiency: 78.5,
            isOffcut: false,
            parts: [{ id: 'p1', name: 'دیواره طرفین', x: 10, y: 10, width: 560, height: 750, rotated: false }],
            offcuts: [{ code: 'OF-1', x: 580, y: 10, width: 1000, height: 1810 }],
          },
        ],
      },
    ],
  };

  const payload = buildKardoStep2Payload({
    orderList: [
      {
        id: 'ord_1',
        title: 'کابینت زمینی ۸۰۰',
        itemType: 'unit_template',
        quantity: 1,
        parts: unit.parts,
        hardwareList: unit.hardwareList,
      },
    ],
    nestingResult: fakeNesting,
    catalogs: buildDefaultCatalogs(),
  });

  assert.ok(payload.lockedNestingPlan, 'lockedNestingPlan باید در پی‌لود وجود داشته باشد');
  assert.equal(payload.lockedNestingPlan.version, 1);
  assert.equal(payload.lockedNestingPlan.source, 'studio_3d');
  assert.equal(payload.lockedNestingPlan.lockedAt, '2026-12-09T12:00:00.000Z');
  assert.deepEqual(payload.lockedNestingPlan.sawState, {
    sheetWidthMm: 3660,
    sheetHeightMm: 1830,
    kerfMm: 4,
    trimMm: 10,
    deductPvc: true,
  });
  assert.equal(payload.lockedNestingPlan.sheets.length, 1);
  assert.equal(payload.lockedNestingPlan.sheets[0].parts[0].name, 'دیواره طرفین');

  // بررسی اینکه فیبر پشت بدون EDGE و بدون CNC به کاردو می‌رود
  const fiberRaw = payload.parts.find((p) => p.role === 'back_panel');
  assert.ok(fiberRaw);
  assert.equal(fiberRaw.isCnc, false);
  assert.deepEqual(fiberRaw.customWorkflowSteps.map((s) => s.stationCode), ['SAW', 'ASSM', 'QC_PACK']);
  assert.deepEqual(fiberRaw.cncReasons, []);

  // بررسی اینکه buildLockedNestingPlan بدون nestingResult مقدار null برمی‌گرداند
  assert.equal(buildLockedNestingPlan(null), null);

  // بررسی resolvePartProfile و generateProductionRoute برای قطعه دارای CNC
  const carvedRoute = evaluatePartRouting({
    name: 'درب شیکر',
    role: 'door',
    isDoor: true,
    style: 'shaker',
    thickness: 18,
  });
  assert.equal(carvedRoute.hasCNC, true);
  assert.ok(carvedRoute.canonicalStationCodes.includes('CNC'));
  assert.ok(carvedRoute.cncReasons.length > 0);
  assert.deepEqual(
    mapRouteToCanonicalStationCodes(generateProductionRoute({ name: 'فیبر', role: 'back_panel', thickness: 3, edges: [] })),
    ['SAW', 'ASSM', 'QC_PACK'],
  );
  assert.equal(resolvePartProfile({ name: 'بدنه ساده', role: 'carcass', grooves: [], holes: [] }).hasCNC, false);
});
