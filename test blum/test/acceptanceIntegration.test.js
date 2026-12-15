import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';

import { buildUnitFromTemplate } from '../src/utils/unitTemplateEngine.js';
import { applyEdgeDeduction } from '../src/utils/applyEdgeDeduction.js';
import { calculateCabinetParts } from '../src/utils/cutlistCalculator.js';
import { GuillotineSheet, optimizeCutList } from '../src/utils/nestingEngine.js';
import { optimizeMultiMaterial } from '../src/utils/offcutInventory.js';
import { generateSheetGcodeString } from '../src/utils/exportNestingGcode.js';
import { generateSingleSheetDxfString } from '../src/utils/exportNestingDxf.js';
import { buildPartLabelHtml } from '../src/utils/printLabel5x5.js';
import { buildCreateWoodOrderPayload } from '../src/utils/kardoApiBridge.js';
import { buildHardwareLines } from '../src/io/kardoMapper.js';
import { generateProjectWorkbook } from '../src/io/excelExport.js';
import { calculateProjectPricing } from '../src/utils/pricingEngine.js';

function parseDxfEntities(dxfText) {
  const lines = dxfText.split(/\r?\n/);
  const entities = [];
  let inEntities = false;
  let current = null;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = lines[i].trim();
    const val = lines[i + 1].trim();
    if (code === '0' && val === 'SECTION') continue;
    if (code === '2' && val === 'ENTITIES') {
      inEntities = true;
      continue;
    }
    if (inEntities && code === '0' && val === 'ENDSEC') {
      if (current) entities.push(current);
      break;
    }
    if (!inEntities) continue;
    if (code === '0') {
      if (current) entities.push(current);
      current = { type: val };
    } else if (current) {
      current[code] = val;
    }
  }
  return entities;
}

function assertNoOverlaps(placedParts, sheetW, sheetH, trim = 0) {
  for (const p of placedParts) {
    assert.ok(p.x >= trim - 0.01, `${p.name} x(${p.x}) < trim(${trim})`);
    assert.ok(p.y >= trim - 0.01, `${p.name} y(${p.y}) < trim(${trim})`);
    assert.ok(p.x + p.width <= sheetW - trim + 0.01, `${p.name} exceeds sheet width`);
    assert.ok(p.y + p.height <= sheetH - trim + 0.01, `${p.name} exceeds sheet height`);
  }
  for (let i = 0; i < placedParts.length; i++) {
    for (let j = i + 1; j < placedParts.length; j++) {
      const a = placedParts[i];
      const b = placedParts[j];
      const overlapX = a.x < b.x + b.width - 0.01 && a.x + a.width > b.x + 0.01;
      const overlapY = a.y < b.y + b.height - 0.01 && a.y + a.height > b.y + 0.01;
      assert.equal(overlapX && overlapY, false, `هم‌پوشانی بین ${a.name} و ${b.name}`);
    }
  }
}

test('Stage 2 Acceptance: سرتاسری قالب یونیت -> کسر نوار -> چیدمان بدون هم‌پوشانی -> G-Code/DXF -> لیبل ۵۰×۵۰ -> پی‌لود کاردو و اکسل', async () => {
  // ── ۱. ساخت یونیت پایه با موتور قالب و بررسی کسر نوار قطعات افقی ──
  const unit = buildUnitFromTemplate('ut_base_standard', {
    width: 800,
    height: 850,
    depth: 560,
    thickness: 18,
    topConstruction: 'full_top',
    shelvesCount: 1,
    doorStyle: 'fluted',
    materialId: 'white_16',
    doorMaterialId: 'oak_18',
  });

  const bottomW = 800 - 2 * 18; // 764mm
  const deductedParts = applyEdgeDeduction(unit.parts, { enabled: true, defaultThickness: 2 });

  const deck = deductedParts.find((p) => p.name.includes('Deck') && !p.name.includes('Top'));
  const topDeck = deductedParts.find((p) => p.name.includes('Top Deck'));
  const shelf = deductedParts.find((p) => p.name.includes('Shelves'));

  assert.ok(deck && topDeck && shelf, 'Deck، Top Deck و Shelf باید تولید شوند');
  assert.equal(deck.width, bottomW, 'عرض داخلی کف نباید با نوار جلو کسر شود');
  assert.equal(deck.height, 559, 'نوار جلو ۱میل باید فقط از عمق کف کسر شود');
  assert.equal(topDeck.width, bottomW);
  assert.equal(topDeck.height, 559);
  assert.equal(shelf.width, bottomW - 4);
  assert.equal(shelf.height, 560 - 40 - 1);

  // ── ۲. ماشین‌حساب لیست برش: کسر نوار دیواره‌ها و حذف فیبر ۴میل از مساحت بدنه ──
  const calc = calculateCabinetParts({
    cabWidth: 600,
    cabHeight: 820,
    cabDepth: 560,
    cabThickness: 18,
    plinthHeight: 100,
    cabType: 'base',
    cabDoorType: 'full_overlay',
    frontType: 'door_single',
    shelvesCount: 1,
  });

  const gable = calc.parts.find((p) => p.name.includes('Gables'));
  assert.deepEqual(gable.edges, { top: 1, bottom: 1, left: 2, right: 0 });
  const [deductedGable] = applyEdgeDeduction([gable], { enabled: true, defaultThickness: 2 });
  assert.equal(deductedGable.width, 558); // 560 - 2
  assert.equal(deductedGable.height, 718); // 720 - 1 - 1

  const backPanel = calc.parts.find((p) => p.materialId === 'fiber_4' || p.role === 'back_panel');
  assert.ok(backPanel);
  const manualCarcassArea = calc.parts
    .filter((p) => !p.isDoor && p.materialId !== 'fiber_4' && p.role !== 'back_panel')
    .reduce((sum, p) => sum + ((p.length * p.width) / 1_000_000) * p.count, 0);
  assert.equal(calc.totalCarcassArea, Math.round(manualCarcassArea * 100) / 100);

  // ── ۳. چیدمان ورق: قفل رگه، بدون هم‌پوشانی و mergeFreeRects سختگیرانه ──
  const multiNest = optimizeMultiMaterial(
    [
      ...unit.parts,
      {
        id: 'locked-tall-door',
        name: 'درب قدی رگه‌قفل',
        width: 400,
        height: 1820,
        length: 1820,
        thickness: 18,
        count: 1,
        materialId: 'oak_18',
        grainDirection: 'LENGTHWISE',
      },
    ],
    {
      sheetSizeKey: '3660x1830',
      trim: 10,
      kerf: 4,
      deductPvc: true,
      rotationMode: 'smart',
    },
  );
  assert.ok(multiNest.grandTotalSheets >= 1);
  for (const grp of multiNest.groups) {
    for (const sh of grp.sheets) {
      assertNoOverlaps(sh.parts, sh.width, sh.height, sh.trim ?? 10);
    }
  }

  // قفل رگه حتی در صورت forceAllowRotation: true نباید بچرخد
  const grainLockedRes = optimizeCutList(
    [{ id: 'g-lock', name: 'درب رگه قفل', width: 400, height: 1820, count: 1, grainDirection: 'VERTICAL' }],
    { sheetWidth: 3660, sheetHeight: 1830, trim: 10, kerf: 4, rotationMode: 'smart', forceAllowRotation: true },
  );
  assert.equal(grainLockedRes.totalSheets, 0);
  assert.equal(grainLockedRes.unplaced.length, 1);

  // بررسی mergeFreeRects با تلرانس ۰.۰۱mm
  const mergeSheet = new GuillotineSheet(2000, 1000, 4, 0);
  mergeSheet.freeRects = [
    { x: 0, y: 0, width: 200, height: 300 },
    { x: 204, y: 0, width: 100, height: 300 },
    { x: 310, y: 0, width: 100, height: 300 }, // شکاف ۱۰ > ۴+۰.۰۱
  ];
  mergeSheet.mergeFreeRects();
  assert.equal(mergeSheet.freeRects.length, 2);
  assert.equal(mergeSheet.freeRects[0].width, 304);

  // ── ۴. خروجی G-Code (بدون آفست مضاعف + effectiveZSafe در مبدأ کف) و DXF Y-up ──
  const cncSheet = {
    sheetNumber: 1,
    width: 3660,
    height: 1830,
    trim: 10,
    parts: [
      {
        name: 'درب شیار چرخیده',
        x: 120,
        y: 80,
        width: 716,
        height: 396,
        originalWidth: 396,
        originalHeight: 716,
        rotated: true,
        thickness: 18,
        isDoor: true,
        isCnc: true,
        style: 'fluted',
        fluteSpacing: 50,
      },
      {
        name: 'پنل خم شیاردار',
        x: 900,
        y: 80,
        width: 400,
        height: 700,
        originalWidth: 700,
        originalHeight: 400,
        rotated: true,
        thickness: 18,
        isCnc: true,
        features: { hasCNC: true, cncType: 'cnc_kerf' },
        kerfSpacingMm: 50,
      },
    ],
  };

  // yMin قطعه اول = 1830 - 80 - 396 = 1354
  const gcodeComp = generateSheetGcodeString(cncSheet, 'بلوط ۱۸', {
    profileId: 'mach3',
    bitDiameter: 6,
    useControllerComp: true,
    rampType: 'none',
  });
  assert.match(gcodeComp, /\bG41 D1\b/);
  assert.match(gcodeComp, /G1 X120\.000 Y1354\.000/);
  assert.ok(!/X117\.000/.test(gcodeComp), 'G41 نباید همزمان با halfBit جمع شود');

  const gcodeBed = generateSheetGcodeString(cncSheet, 'بلوط ۱۸', {
    profileId: 'mach3',
    zOrigin: 'bed',
    rampType: 'helical',
  });
  assert.match(gcodeBed, /G0 Z26\.000/);
  assert.ok(!/G0 Z8\.000/.test(gcodeBed));

  const dxf = generateSingleSheetDxfString(cncSheet, 'بلوط ۱۸');
  const dxfEntities = parseDxfEntities(dxf);
  const cutOuter = dxfEntities.filter((e) => e.type === 'LINE' && e['8'] === 'CUT_OUTER');
  // قطعه اول در Y-up: py = 1830 - 80 - 396 = 1354
  assert.ok(cutOuter.some((e) => Number(e['10']) === 120 && Number(e['20']) === 1354));
  const milling = dxfEntities.filter((e) => e.type === 'LINE' && e['8'] === 'CNC_MILLING');
  assert.ok(
    milling.some((e) => Number(e['10']) === 130 && Number(e['11']) === 826 && Number(e['20']) === Number(e['21'])),
    'شیار fluted قطعه چرخیده باید در راستای افقی (x=130..826) باشد',
  );
  assert.ok(
    milling.some((e) => Number(e['10']) >= 905 && Number(e['11']) <= 1295 && Number(e['20']) === Number(e['21'])),
    'شیار cnc_kerf قطعه چرخیده باید در راستای افقی باشد',
  );

  // ── ۵. لیبل حرارتی ۵۰×۵۰ تک‌رنگ، QR خام و آرایه نوار لبه ──
  const doorPart = unit.parts.find((p) => p.isDoor);
  assert.ok(doorPart);
  const labelHtml = await buildPartLabelHtml({
    part: { ...doorPart, pieceBarcode: '72A09K-003' },
    orderName: 'آشپزخانه تست یکپارچه',
    orderCode: '72A09K',
    partIndex: 3,
    totalParts: unit.parts.length,
  });
  assert.ok(labelHtml.includes('size: 50mm 50mm'));
  const qrMatch = labelHtml.match(/data-qr-payload="([^"]*)"/);
  assert.ok(qrMatch, 'ویژگی data-qr-payload باید در HTML لیبل وجود داشته باشد');
  const qrPayload = qrMatch[1];
  assert.equal(qrPayload, '72A09K-003');
  assert.ok(!qrPayload.includes('http://') && !qrPayload.includes('https://') && !qrPayload.includes('/station') && !qrPayload.includes('{'));
  assert.ok(!/#(?:fefce8|fafafa|0284c7|eee|999)/i.test(labelHtml), 'لیبل باید کاملاً سیاه‌وسفید باشد');
  assert.ok(labelHtml.includes('data-edge-side="L1" data-edge-banded="true"'));
  assert.ok(labelHtml.includes('data-edge-side="W2" data-edge-banded="true"'));

  // ── ۶. پی‌لود کاردو API + بدون دوباره‌شماری یراق در kardoMapper و excelExport ──
  const expectedUnitHinges = unit.hardwareList
    .filter((h) => h.label.includes('لولا') || h.id.includes('hinge'))
    .reduce((s, h) => s + Number(h.qty || 0), 0);

  const unitOrderItem = {
    id: 'ord-unit-1',
    itemType: 'unit_template',
    templateId: 'ut_base_standard',
    title: 'کابینت زمینی ۸۰۰',
    quantity: 2,
    totalArea: unit.totals?.areaM2 ?? 3.082,
    totalHinges: expectedUnitHinges * 2,
    totalDrawers: 0,
    unitPrice: 4000000,
    totalPrice: 8000000,
    hardwareList: unit.hardwareList,
    parts: unit.parts,
  };

  const pricing = calculateProjectPricing([unitOrderItem]);
  const dto = buildCreateWoodOrderPayload(
    [unitOrderItem],
    {
      customerName: 'مشتری یکپارچه',
      customerPhone: '۰۹۱۲۳۴۵۶۷۸۹',
      projectTitle: 'پروژه یکپارچه تست',
    },
    pricing,
    'RIAL',
  );

  assert.equal(dto.currencyUnit, undefined);
  assert.equal(dto.customerPhone, '09123456789');
  assert.equal(dto.salePrice, Math.round(pricing.customerInvoice.finalPayableTotal * 10));
  assert.ok(!JSON.stringify(dto).includes('TECH_APPROVED'));
  assert.ok(!JSON.stringify(dto).includes('DO-2026-0007'));
  assert.equal(dto.cuttingRows.length, unit.parts.length);

  const mappedHw = buildHardwareLines([unitOrderItem]);
  const mappedHinges = mappedHw
    .filter((h) => h.hardwareId?.includes('hinge') || h.name.includes('لولا') || h.name.includes('hinge'))
    .reduce((s, h) => s + h.quantity, 0);
  assert.equal(mappedHinges, expectedUnitHinges * 2, 'kardoMapper نباید یراق را دوباره‌شماری کند');

  const wbBytes = generateProjectWorkbook([unitOrderItem], multiNest, pricing, { currencyUnit: 'RIAL' });
  const wb = XLSX.read(wbBytes, { type: 'array' });
  const hwRows = XLSX.utils.sheet_to_json(wb.Sheets['یراق'], { header: 1 });
  assert.equal(hwRows.length, 1 + unit.hardwareList.length, 'هر یراق فقط یک ردیف در شیت اکسل دارد');
});
