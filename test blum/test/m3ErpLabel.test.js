import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';

import { summarizeNestingResultForPersist, queryKardoOrderStatus } from '../src/utils/productionPackage.js';
import {
  setRuntimeAuthProvider,
  loadToken,
  loadSettings,
  request as kardoRequest,
} from '../src/io/kardoApi.js';
import {
  normalizeIranPhone,
  buildPartDesignSnapshot,
  buildCreateWoodOrderPayload,
  submitOrderToKardo,
  fetchOrderStatusFromKardo,
} from '../src/utils/kardoApiBridge.js';
import { stockRowsToSheetPool, fetchWarehouseOptions } from '../src/io/kardoStock.js';
import {
  doesOffcutMatchPart,
  optimizeUsingOffcutsFirst,
  optimizeMultiMaterial,
  fetchKardoOffcuts,
  createKardoOffcut,
  claimKardoOffcut,
  consumeKardoOffcut,
  getInventoryOffcuts,
  saveOffcutToInventory,
  hydrateEmbeddedOffcuts,
  mergeInventoryOffcuts,
  OFFCUT_STORAGE_KEY,
} from '../src/utils/offcutInventory.js';
import {
  buildHardwareLines,
  buildSheetIssueLines,
  describePayload,
} from '../src/io/kardoMapper.js';
import { generateProjectWorkbook } from '../src/io/excelExport.js';
import {
  calculateProjectPricing,
  convertCurrencyAmount,
  currencyUnitLabel,
} from '../src/utils/pricingEngine.js';
import {
  normalizeLabelEdges,
  resolvePieceBarcodeForLabel,
  resolveOffcutBarcodeForLabel,
  buildCncPartSvg,
  buildPartLabelHtml,
  buildOffcutLabelsHtml,
  printLabelDirectToKardo,
} from '../src/utils/printLabel5x5.js';

function withMockBrowser({ storage = {}, fetchImpl = null } = {}, fn) {
  const prevWindow = globalThis.window;
  const prevLocalStorage = globalThis.localStorage;
  const prevFetch = globalThis.fetch;

  const storeMap = new Map(Object.entries(storage));
  const localStorageMock = {
    getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => { storeMap.set(k, String(v)); },
    removeItem: (k) => { storeMap.delete(k); },
    clear: () => { storeMap.clear(); },
  };

  globalThis.localStorage = localStorageMock;
  globalThis.window = { localStorage: localStorageMock };
  if (fetchImpl) globalThis.fetch = fetchImpl;

  const restore = () => {
    globalThis.window = prevWindow;
    globalThis.localStorage = prevLocalStorage;
    globalThis.fetch = prevFetch;
  };

  try {
    const out = fn({ storeMap, localStorageMock });
    if (out && typeof out.then === 'function') {
      return out.finally(restore);
    }
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

/* ── 1. Store nesting summary persistence ── */
test('summarizeNestingResultForPersist خلاصه ایمن nestingResult را بدون فیلد زائد نگه می‌دارد', () => {
  const full = {
    source: 'all',
    grandTotalSheets: 2,
    grandTotalOffcutsUsed: 1,
    grandTotalNewOffcuts: 1,
    grandTotalParts: 4,
    groups: [
      {
        materialId: 'white_16',
        label: 'سفید ۱۶',
        thickness: 16,
        sheetWidth: 2440,
        sheetHeight: 1220,
        totalSheets: 2,
        totalNewSheets: 1,
        totalUsedOffcuts: 1,
        overallEfficiency: 84.5,
        consumedOffcutIds: ['ofc-1'],
        hugeBlob: { circularLike: 'drop-me' },
        sheets: [
          {
            sheetNumber: 1,
            isOffcut: false,
            width: 2440,
            height: 1220,
            efficiency: 84.5,
            parts: [{ id: 'p1', name: 'دیواره', x: 10, y: 10, width: 560, height: 720, rotated: false, materialId: 'white_16' }],
            offcuts: [{ code: 'R1', x: 600, y: 10, width: 500, height: 720 }],
          },
        ],
      },
    ],
  };

  const summary = summarizeNestingResultForPersist(full);
  assert.equal(summary.grandTotalSheets, 2);
  assert.equal(summary.groups.length, 1);
  assert.equal(summary.groups[0].hugeBlob, undefined);
  assert.deepEqual(summary.groups[0].consumedOffcutIds, ['ofc-1']);
  assert.equal(summary.groups[0].sheets[0].parts[0].name, 'دیواره');
});

/* ── 2. Order Sync DTO, Currency Conversion & Anti-Spoofing ── */
test('buildPartDesignSnapshot و buildCreateWoodOrderPayload مطابق CreateWoodOrderDto هستند و TECH_APPROVED نمی‌سازند', () => {
  const orderList = [
    {
      id: 'u1',
      itemType: 'unit_template',
      templateId: 'ut_base_standard',
      title: 'کابینت زمینی ۶۰۰',
      quantity: 2,
      totalPrice: 5000000, // ۵ میلیون تومان
      parts: [
        {
          id: 'door-1',
          name: 'درب شیکر',
          length: 716,
          width: 296,
          thickness: 18,
          count: 1,
          materialId: 'oak_18',
          material: 'بلوط ۱۸',
          grainDirection: 'vertical',
          isDoor: true,
          isCnc: true,
          style: 'shaker',
          edges: [
            { side: 'L', bandLabel: 'PVC ۲میل' },
            { side: 'R', bandLabel: 'PVC ۲میل' },
            { side: 'T', bandLabel: 'PVC ۲میل' },
            { side: 'B', bandLabel: 'PVC ۲میل' },
          ],
          grooves: [{ id: 'g1', path: [{ x: 60, y: 60 }, { x: 236, y: 60 }], depth: 7 }],
          holes: [{ id: 'h1', x: 22, y: 100, d: 35, depth: 12 }],
          // تلاش برای تزریق فیلد جعلی که باید نادیده گرفته شود
          cncOps: [{ depthSource: 'TECH_APPROVED', approvedBy: 'hacker' }],
        },
      ],
    },
  ];

  const snapshot = buildPartDesignSnapshot(orderList[0].parts[0], orderList[0]);
  assert.equal(typeof snapshot.templateVersion, 'string');
  assert.equal(snapshot.templateVersion, '1');
  assert.ok(snapshot.cncOps.length >= 2);
  snapshot.cncOps.forEach((op) => {
    assert.notEqual(op.depthSource, 'TECH_APPROVED');
    assert.equal(op.depthSource, 'SUGGESTED');
    assert.equal(op.approvedBy, undefined);
    assert.equal(op.approvedAt, undefined);
    assert.equal(op.machineProfileId, undefined);
  });

  const dtoRial = buildCreateWoodOrderPayload(
    orderList,
    {
      customerName: 'علی رضایی',
      customerPhone: '+98 912 345 6789',
      projectTitle: 'آشپزخانه رضایی',
      salePrice: 12000000,
      depositRequired: 6000000,
    },
    null,
    'RIAL',
  );

  assert.match(dtoRial.clientRequestId, /^[0-9a-f-]{36}$/i);
  assert.equal(dtoRial.currencyUnit, undefined, 'نباید currencyUnit غیرمجاز ارسال شود');
  assert.equal(dtoRial.customerPhone, '09123456789');
  assert.equal(dtoRial.initialMaterials.technicalReadinessStatus, 'READY_DESIGN');
  assert.equal(dtoRial.salePrice, 120000000, 'تومان به ریال ×۱۰ تبدیل می‌شود');
  assert.equal(dtoRial.depositRequired, 60000000);
  assert.equal(dtoRial.cuttingRows.length, 1);
  assert.equal(dtoRial.cuttingRows[0].quantity, 2);
  assert.equal(dtoRial.cuttingRows[0].edgeL1, 'PVC ۲میل');
});

test('normalizeIranPhone ارقام فارسی و +98 را نرمال‌سازی می‌کند', () => {
  assert.equal(normalizeIranPhone('۰۹۱۲۳۴۵۶۷۸۹'), '09123456789');
  assert.equal(normalizeIranPhone('+989123456789'), '09123456789');
  assert.equal(normalizeIranPhone('123'), null);
});

test('submitOrderToKardo مسیر اصلی POST /wood-industry/orders و حالت مهمان با تلفن معتبر را رعایت می‌کند', async () => {
  const calls = [];
  const mockFetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
    if (url.endsWith('/shop-settings')) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ storedUnit: 'RIAL', panelUnit: 'TOMAN' }) };
    }
    if (url.endsWith('/wood-industry/orders') && init.method === 'POST') {
      return {
        ok: true,
        status: 201,
        text: async () => JSON.stringify({
          id: 'ord-uuid-1',
          code: '59C01K',
          intakeStage: 'READY_TO_QUOTE',
          trackingToken: 'trk9988',
          status: 'DRAFT',
          projectTitle: 'آشپزخانه تست',
        }),
      };
    }
    if (url.endsWith('/wood-industry/orders') && (!init.method || init.method === 'GET')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify([{ id: 'ord-uuid-1', code: '59C01K' }]),
      };
    }
    if (url.endsWith('/wood-industry/orders/ord-uuid-1')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          id: 'ord-uuid-1',
          code: '59C01K',
          intakeStage: 'QUOTED',
          trackingToken: 'trk9988',
          projectTitle: 'آشپزخانه تست',
        }),
      };
    }
    if (url.endsWith('/wood-industry/public/designer-orders')) {
      return {
        ok: true,
        status: 201,
        json: async () => ({ code: 'DSGN-1405-0012', stage: 'NEW', title: 'پروژه مهمان' }),
      };
    }
    return { ok: false, status: 404, text: async () => '{}', json: async () => ({}) };
  };

  await withMockBrowser({ storage: { kardo_bridge_token: 'jwt-test' }, fetchImpl: mockFetch }, async () => {
    const sampleOrders = [
      { id: 'o1', title: 'کابینت', quantity: 1, totalPrice: 1000000, parts: [{ name: 'کف', length: 560, width: 568, thickness: 16, count: 1 }] },
    ];
    const res = await submitOrderToKardo(sampleOrders, {
      customerName: 'مشتری تست',
      customerPhone: '09121112233',
      projectTitle: 'آشپزخانه تست',
    }, 'http://localhost:3000');

    assert.equal(res.code, '59C01K');
    assert.equal(res.intakeStage, 'READY_TO_QUOTE');
    assert.equal(res.trackingToken, 'trk9988');

    const postCall = calls.find((c) => c.url.endsWith('/wood-industry/orders') && c.method === 'POST');
    assert.ok(postCall);
    assert.equal(postCall.body.currencyUnit, undefined);
    assert.equal(postCall.body.salePrice, 10000000);

    // استعلام وضعیت با کد واقعی ۶ کاراکتری از productionPackage و kardoApiBridge
    const queried = await queryKardoOrderStatus('59C01K', 'http://localhost:3000');
    assert.equal(queried.code, '59C01K');
    assert.equal(queried.intakeStage, 'QUOTED');

    // حالت مهمان بدون تلفن معتبر باید رد شود
    await assert.rejects(
      () => submitOrderToKardo(sampleOrders, { guestMode: true, clientPhone: '123' }, 'http://localhost:3000'),
      /شماره تماس/,
    );

    // حالت مهمان با تلفن معتبر به designer-orders می‌رود
    const guestRes = await submitOrderToKardo(sampleOrders, { guestMode: true, clientPhone: '۰۹۱۲۳۴۵۶۷۸۹' }, 'http://localhost:3000');
    assert.equal(guestRes.code, 'DSGN-1405-0012');

    // بدون توکن و بدون guestMode باید AUTH_REQUIRED بدهد
    globalThis.localStorage.removeItem('kardo_bridge_token');
    await assert.rejects(
      () => submitOrderToKardo(sampleOrders, { customerName: 'x', customerPhone: '09123456789' }, 'http://localhost:3000'),
      (err) => err.code === 'AUTH_REQUIRED',
    );
  });

  // اطمینان از export شدن fetchOrderStatusFromKardo
  assert.equal(typeof fetchOrderStatusFromKardo, 'function');
});

/* ── 3. kardoStock locationId / locationName / baseUrl ── */
test('stockRowsToSheetPool مقدار locationId و locationName را حفظ می‌کند و fetchWarehouseOptions از baseUrl تنظیمات استفاده می‌کند', async () => {
  const { rows, entries } = stockRowsToSheetPool([
    {
      id: 'stk-1',
      quantity: 4,
      product: { id: 'prd-w16', sku: 'KAI-MAT-WHITE_16', name: 'ام‌دی‌اف سفید ۱۶' },
      location: { id: 'loc-a1', name: 'قفسه A1', warehouse: { id: 'wh-1', name: 'انبار مرکزی' } },
    },
  ]);

  assert.equal(rows[0].id, 'stk-1');
  assert.equal(rows[0].productId, 'prd-w16');
  assert.equal(rows[0].locationId, 'loc-a1');
  assert.equal(rows[0].locationName, 'قفسه A1');
  assert.equal(entries[0].erp.locationId, 'loc-a1');
  assert.equal(entries[0].erp.productId, 'prd-w16');

  let calledUrl = '';
  await withMockBrowser({
    storage: {
      kardo_bridge_settings: JSON.stringify({ baseUrl: 'http://127.0.0.1:3999' }),
      kardo_bridge_token: 'tok',
    },
    fetchImpl: async (url) => {
      calledUrl = url;
      return { ok: true, status: 200, text: async () => JSON.stringify([{ id: 'wh-1', name: 'مرکزی' }]) };
    },
  }, async () => {
    const whs = await fetchWarehouseOptions();
    assert.equal(whs.length, 1);
    assert.equal(calledUrl, 'http://127.0.0.1:3999/warehouses');
  });
});

/* ── 4. Offcut Inventory grain lock, strict material/thickness & API sync ── */
test('offcutInventory: تطابق سختگیرانه متریال/ضخامت و قفل چرخش بر اساس grainDirection', () => {
  const offcutNoMat = { id: 'o1', width: 1000, height: 1000, thicknessMm: 16 };
  const offcutOak18 = { id: 'o2', width: 1000, height: 1000, materialId: 'oak_18', thicknessMm: 18 };
  const offcutWhite16 = { id: 'o3', width: 800, height: 600, materialId: 'white_16', thicknessMm: 16 };
  const partWhite16 = { id: 'p1', width: 700, height: 500, materialId: 'white_16', thickness: 16, grainDirection: 'LENGTHWISE' };

  assert.equal(doesOffcutMatchPart(offcutNoMat, partWhite16), false, 'پرتی بدون materialId نباید مچ شود');
  assert.equal(doesOffcutMatchPart(offcutOak18, partWhite16), false, 'پرتی با متریال/ضخامت متفاوت نباید مچ شود');
  assert.equal(doesOffcutMatchPart(offcutWhite16, partWhite16), true);

  // قطعه ۷۰۰×۵۰۰ با رگه LENGTHWISE نباید برای جا شدن در پرتی ۵۵۰×۸۰۰ بچرخد
  const rotatedOnlyOffcut = { id: 'o4', width: 550, height: 800, materialId: 'white_16', thicknessMm: 16 };
  assert.equal(doesOffcutMatchPart(rotatedOnlyOffcut, partWhite16), false, 'چرخش قطعه دارای رگه ممنوع است');

  const multi = optimizeMultiMaterial(
    [{ id: 'p1', name: 'درب رگه‌دار', width: 700, height: 500, length: 500, count: 1, materialId: 'white_16', thickness: 16, grainDirection: 'LENGTHWISE' }],
    { inventoryOffcuts: [offcutNoMat, rotatedOnlyOffcut], deductPvc: false },
  );
  assert.equal(multi.grandTotalOffcutsUsed, 0, 'نباید پرتی نامتطابق یا چرخیده مصرف شود');

  const direct = optimizeUsingOffcutsFirst(
    [{ id: 'p1', name: 'درب', width: 700, height: 500, count: 1, materialId: 'white_16', thickness: 16, grainDirection: 'VERTICAL' }],
    [rotatedOnlyOffcut],
    { rotationMode: 'smart' },
  );
  assert.equal(direct.totalUsedOffcuts, 0);
});

test('offcutInventory: آداپتور همگام‌سازی /wood-industry/offcuts و claim/consume', async () => {
  const hits = [];
  const mockFetch = async (url, init = {}) => {
    hits.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
    if (url.includes('/wood-industry/offcuts?')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify([
          { id: 'srv-1', barcode: 'OFC-1405-001', materialType: 'white_16', lengthMm: 900, widthMm: 500, thicknessMm: 16, grainDirection: 'NONE', status: 'AVAILABLE' },
        ]),
      };
    }
    if (url.endsWith('/wood-industry/offcuts') && init.method === 'POST') {
      return {
        ok: true,
        status: 201,
        text: async () => JSON.stringify({ id: 'srv-2', barcode: 'OFC-1405-002', materialType: 'white_16', lengthMm: 700, widthMm: 450, thicknessMm: 16, status: 'AVAILABLE' }),
      };
    }
    if (url.endsWith('/claim') || url.endsWith('/consume')) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'srv-1', status: 'CONSUMED' }) };
    }
    return { ok: false, status: 404, text: async () => '{}' };
  };

  await withMockBrowser({ storage: { kardo_bridge_token: 'jwt-ok' }, fetchImpl: mockFetch }, async () => {
    const synced = await fetchKardoOffcuts({}, { baseUrl: 'http://localhost:3000' });
    assert.equal(synced.synced, true);
    assert.equal(synced.offcuts[0].barcode, 'OFC-1405-001');

    const created = await createKardoOffcut({ width: 700, height: 450, materialId: 'white_16' }, { baseUrl: 'http://localhost:3000' });
    assert.equal(created.synced, true);
    assert.equal(created.item.barcode, 'OFC-1405-002');

    await claimKardoOffcut('srv-1', { barcode: 'OFC-1405-001', consumedInOrderId: 'ord-1' }, { baseUrl: 'http://localhost:3000' });
    await consumeKardoOffcut('srv-1', { barcode: 'OFC-1405-001', consumedInOrderId: 'ord-1' }, { baseUrl: 'http://localhost:3000' });
    assert.ok(hits.some((h) => h.url.endsWith('/wood-industry/offcuts/srv-1/claim')));
    assert.ok(hits.some((h) => h.url.endsWith('/wood-industry/offcuts/srv-1/consume')));
  });
});

/* ── 5. Hardware Deduplication, Excel Quantity & Currency ── */
test('kardoMapper, pricingEngine و excelExport یراق را دوباره‌شماری نمی‌کنند و تعداد یونیت در اکسل ضرب می‌شود', () => {
  const orderList = [
    {
      id: 'item-1',
      title: 'کابینت دو درب',
      quantity: 3,
      totalArea: 4.5,
      totalHinges: 12, // ۴ لولا × ۳ یونیت (همان مقادیر hardwareList)
      totalDrawers: 6, // ۲ کشو × ۳ یونیت
      unitPrice: 2000000,
      totalPrice: 6000000,
      hardwareList: [
        { id: 'hw_hinge_blum', label: 'لولا آرام‌بند بلوم', qty: 4, unit: 'عدد', price: 50000 },
        { id: 'hw_slide_tandem', label: 'ریل تاندم بلوم', qty: 2, unit: 'جفت', price: 250000 },
      ],
      parts: [
        { name: 'دیواره', length: 720, width: 560, thickness: 16, count: 2, material: 'سفید ۱۶', materialId: 'white_16' },
      ],
    },
  ];

  // ۱. kardoMapper: نباید ۴×۳=۱۲ به علاوه ۱۲=۲۴ شود!
  const hwLines = buildHardwareLines(orderList);
  const totalHingesMapped = hwLines.filter((h) => h.name.includes('لولا')).reduce((s, h) => s + h.quantity, 0);
  const totalSlidesMapped = hwLines.filter((h) => h.name.includes('ریل')).reduce((s, h) => s + h.quantity, 0);
  assert.equal(totalHingesMapped, 12);
  assert.equal(totalSlidesMapped, 6);

  // ۲. pricingEngine: نباید دوباره‌شماری کند
  const pricing = calculateProjectPricing(orderList);
  assert.equal(pricing.metrics.totalHinges, 12);
  assert.equal(pricing.metrics.totalDrawers, 6);

  // ۳. تبدیل ارز ریال/تومان
  assert.equal(convertCurrencyAmount(50000, 'TOMAN', 'RIAL'), 500000);
  assert.equal(convertCurrencyAmount(500000, 'RIAL', 'TOMAN'), 50000);
  assert.equal(currencyUnitLabel('RIAL'), 'ریال');
  assert.equal(currencyUnitLabel('TOMAN'), 'تومان');

  const descRial = describePayload({ summary: { totalLines: 1, materialCount: 1, hardwareCount: 0, totalAmount: 1000000, unitCount: 1 }, currencyUnit: 'RIAL' });
  assert.ok(descRial.includes('ریال'));

  // ۴. excelExport: شیت ۱ ضرب تعداد یونیت (۲×۳=۶) و شیت ۴ بدون دوباره‌شماری
  const bytes = generateProjectWorkbook(orderList, null, null, { currencyUnit: 'RIAL' });
  const wb = XLSX.read(bytes, { type: 'array' });
  const cutRows = XLSX.utils.sheet_to_json(wb.Sheets['لیست برش'], { header: 1 });
  assert.equal(cutRows[1][5], 6, 'تعداد قطعه در شیت ۱ باید در item.quantity ضرب شود');

  const hwSheet = XLSX.utils.sheet_to_json(wb.Sheets['یراق'], { header: 1 });
  assert.equal(hwSheet.length, 3, 'فقط هدر + ۲ ردیف یراق بدون ردیف تکراری');
  assert.equal(hwSheet[1][3], 12);
  assert.equal(hwSheet[2][3], 6);
  assert.ok(String(hwSheet[0][4]).includes('ریال'));

  // ۵. buildSheetIssueLines باید locationId و productId را از موجودی انبار مپ کند و SKU با یا بدون _ و qty=0 را درست هندل کند
  const issueLines = buildSheetIssueLines({
    orderList,
    stockRows: [
      { product: { id: 'prd-empty', sku: 'KAI-MAT-WHITE_16' }, location: { id: 'loc-0', name: 'خالی' }, quantity: 0 },
      { product: { id: 'prd-w16', sku: 'KAI-MAT-WHITE_16' }, location: { id: 'loc-1', name: 'A1' }, quantity: 10 },
    ],
  });
  assert.equal(issueLines[0].sku, 'KAI-MAT-WHITE_16');
  assert.equal(issueLines[0].productId, 'prd-w16');
  assert.equal(issueLines[0].locationId, 'loc-1');
});

/* ── 6. 50x50 B&W Thermal Labels & TSPL Parity ── */
test('printLabel5x5: لیبل ۵۰×۵۰ تک‌رنگ سیاه‌وسفید، QR خام، آرایه/شیء نوار لبه و نقشه SVG CNC', async () => {
  // نرمال‌سازی نوار لبه از هر دو فرمت آرایه و شیء
  assert.deepEqual(
    normalizeLabelEdges({ edges: [{ side: 'L', bandLabel: 'PVC 2mm' }, { side: 'T', bandLabel: 'PVC 1mm' }] }),
    { L1: 'PVC 2mm', L2: null, W1: 'PVC 1mm', W2: null },
  );
  assert.deepEqual(
    normalizeLabelEdges({ edges: { left: true, right: false, top: true, bottom: true } }),
    { L1: 'PVC', L2: null, W1: 'PVC', W2: 'PVC' },
  );

  // QR فقط بارکد خام قطعه و پرتی است — هرگز URL یا JSON نیست
  assert.equal(resolvePieceBarcodeForLabel({ pieceBarcode: '59C01K-007', name: 'درب' }), '59C01K-007');
  assert.equal(resolveOffcutBarcodeForLabel({ barcode: 'OFC-1405-001', width: 500, height: 300 }), 'OFC-1405-001');

  const cncPart = {
    id: 'p-cnc',
    name: 'درب شیکر',
    pieceBarcode: '59C01K-007',
    width: 396,
    length: 716,
    thickness: 18,
    grainDirection: 'VERTICAL',
    isCnc: true,
    edges: [{ side: 'L', bandLabel: 'PVC 2mm' }, { side: 'R', bandLabel: 'PVC 2mm' }],
    grooves: [{ path: [{ x: 60, y: 60 }, { x: 336, y: 60 }] }],
    holes: [{ x: 22, y: 100, d: 35 }],
  };

  const svg = buildCncPartSvg(cncPart);
  assert.ok(svg.includes('<svg') && svg.includes('data-testid="cnc-part-drawing"'));
  assert.ok(!svg.includes('#fefce8') && !svg.includes('#0284c7'));

  const html = await buildPartLabelHtml({
    part: cncPart,
    orderName: 'پروژه تست',
    orderCode: '59C01K',
    partIndex: 7,
    totalParts: 24,
  });

  assert.ok(html.includes('size: 50mm 50mm'));
  assert.ok(html.includes('data-qr-payload="59C01K-007"'));
  assert.ok(!html.includes('/station?'), 'نباید URL مرورگر در QR باشد');
  assert.ok(!html.includes('#fefce8') && !html.includes('#fafafa') && !html.includes('#eee') && !html.includes('#999'));
  assert.ok(html.includes('data-edge-side="L1" data-edge-banded="true"'));
  assert.ok(html.includes('data-edge-side="W1" data-edge-banded="false"'));
  assert.ok(html.includes('data-testid="cnc-part-drawing"'));

  const offcutHtml = await buildOffcutLabelsHtml([
    { barcode: 'OFC-1405-001', width: 900, height: 450, thicknessMm: 16, materialId: 'white_16' },
  ]);
  assert.ok(offcutHtml.includes('data-qr-payload="OFC-1405-001"'));
  assert.ok(!offcutHtml.includes('OFFCUT|'));
  assert.ok(!offcutHtml.includes('#fefce8'));

  // چاپ مستقیم TSPL
  let directDto = null;
  await withMockBrowser({
    storage: { kardo_bridge_token: 'jwt-lbl' },
    fetchImpl: async (url, init = {}) => {
      if (url.endsWith('/labels/workshop/print-direct')) {
        directDto = JSON.parse(init.body);
        return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) };
      }
      return { ok: false, status: 404, text: async () => '{}' };
    },
  }, async () => {
    await printLabelDirectToKardo(
      { kind: 'PART_PIECE', partId: 'part-1', pieceIndex: 2, barcode: '59C01K-002' },
      { baseUrl: 'http://localhost:3000' },
    );
    assert.equal(directDto.widthMm, 50);
    assert.equal(directDto.heightMm, 50);
    assert.equal(directDto.qrOnly, true);
    assert.equal(directDto.barcode, '59C01K-002');
  });
});

test('setRuntimeAuthProvider توکن، آدرس API و انبار درون‌حافظه را بدون دست‌کاری localStorage اعمال می‌کند', async () => {
  let seenAuth = '';
  let seenUrl = '';
  await withMockBrowser({
    storage: {},
    fetchImpl: async (url, init = {}) => {
      seenUrl = url;
      seenAuth = init.headers?.Authorization || '';
      return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) };
    },
  }, async () => {
    setRuntimeAuthProvider(() => ({
      token: 'mem-jwt-step2',
      baseUrl: 'http://127.0.0.1:3123',
      warehouseId: 'wh-step2',
    }));
    try {
      assert.equal(loadToken(), 'mem-jwt-step2');
      assert.equal(loadSettings().baseUrl, 'http://127.0.0.1:3123');
      assert.equal(loadSettings().warehouseId, 'wh-step2');
      assert.equal(globalThis.localStorage.getItem('kardo_bridge_token'), null);
      await kardoRequest('/warehouses');
      assert.equal(seenUrl, 'http://127.0.0.1:3123/warehouses');
      assert.equal(seenAuth, 'Bearer mem-jwt-step2');
    } finally {
      setRuntimeAuthProvider(null);
    }
    assert.equal(loadToken(), null);
  });
});

test('ایزوله‌سازی حافظه در حالت embed=kardo-wizard مانع بازنویسی localStorage standalone می‌شود', () => {
  const prevWindow = globalThis.window;
  const prevLocalStorage = globalThis.localStorage;
  const standalonePayload = JSON.stringify([{ id: 'standalone-1', width: 800, height: 400, materialId: 'white_16' }]);
  const storeMap = new Map([[OFFCUT_STORAGE_KEY, standalonePayload]]);
  const localStorageMock = {
    getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => { storeMap.set(k, String(v)); },
    removeItem: (k) => { storeMap.delete(k); },
    clear: () => { storeMap.clear(); },
  };
  globalThis.localStorage = localStorageMock;
  globalThis.window = {
    localStorage: localStorageMock,
    location: { search: '?embed=kardo-wizard&channel=test-chan' },
  };
  try {
    assert.deepEqual(getInventoryOffcuts(), []);
    saveOffcutToInventory({ width: 500, height: 300 }, 'oak_18');
    assert.equal(getInventoryOffcuts().length, 1);

    const hydrated = hydrateEmbeddedOffcuts([
      { id: 'srv-emb-1', barcode: 'OFC-EMB-001', materialType: 'white_16', lengthMm: 900, widthMm: 450, thicknessMm: 16, status: 'AVAILABLE' },
      { id: 'srv-emb-sold', barcode: 'OFC-EMB-002', materialType: 'white_16', lengthMm: 900, widthMm: 450, status: 'CONSUMED' },
    ]);
    assert.equal(typeof mergeInventoryOffcuts, 'function');
    assert.ok(hydrated.some((o) => o.barcode === 'OFC-EMB-001'));
    assert.ok(!hydrated.some((o) => o.barcode === 'OFC-EMB-002'));
    assert.ok(getInventoryOffcuts().some((o) => o.barcode === 'OFC-EMB-001'));
    assert.equal(storeMap.get(OFFCUT_STORAGE_KEY), standalonePayload, 'پرتی‌های standalone در localStorage نباید تغییر کنند');
  } finally {
    globalThis.window = prevWindow;
    globalThis.localStorage = prevLocalStorage;
  }

  const storeSrc = fs.readFileSync(path.resolve('src/store/useDoorStore.js'), 'utf8');
  assert.ok(storeSrc.includes('createJSONStorage'));
  assert.ok(storeSrc.includes('isEmbeddedKardoWizardMode'));
});

/* ── 7. Static regression guards on ERP & UI components ── */
test('عدم استفاده از POST /purchases، window.confirm، DO-2026-0007 و خریدار جعلی در کامپوننت‌ها', () => {
  const bridgeSrc = fs.readFileSync(path.resolve('src/components/KardoBridgePanel.jsx'), 'utf8');
  assert.ok(!bridgeSrc.includes('/purchases'), 'KardoBridgePanel نباید به /purchases ارسال کند');
  assert.ok(!bridgeSrc.includes('/inventory/out'), 'KardoBridgePanel نباید به /inventory/out ارسال کند');
  assert.ok(!bridgeSrc.includes('window.confirm'), 'KardoBridgePanel نباید window.confirm داشته باشد');
  assert.ok(bridgeSrc.includes('issueOrderSheets'));

  const boardSrc = fs.readFileSync(path.resolve('src/components/ProductionBoard.jsx'), 'utf8');
  assert.ok(!boardSrc.includes('DO-2026-0007'));
  assert.ok(!boardSrc.includes('alert('));

  const stockPanelSrc = fs.readFileSync(path.resolve('src/components/KardoSheetStockPanel.jsx'), 'utf8');
  assert.ok(stockPanelSrc.includes('row.locationName'));

  const invoiceSrc = fs.readFileSync(path.resolve('src/components/InvoiceModal.jsx'), 'utf8');
  assert.ok(!invoiceSrc.includes('خریدار محترم پروژه'));
  assert.ok(!invoiceSrc.includes('تهران / کارگاه'));

  const storeSrc = fs.readFileSync(path.resolve('src/store/useDoorStore.js'), 'utf8');
  assert.ok(storeSrc.includes('summarizeNestingResultForPersist(state.nestingResult)'));
  assert.ok(storeSrc.includes('shopCurrency: state.shopCurrency'));
});
