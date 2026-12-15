import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildCreateWoodOrderPayload,
  buildDesignerOrderPayload,
} from '../src/utils/kardoApiBridge.js';
import { calculateProjectPricing } from '../src/utils/pricingEngine.js';
import { doesOffcutMatchPart } from '../src/utils/offcutInventory.js';
import { stockRowsToSheetPool } from '../src/io/kardoStock.js';
import { buildSheetIssueLines } from '../src/io/kardoMapper.js';
import { normalizeEdgesFromKardoContract } from '../src/utils/kardoWizardBridge.js';
import { normalizeLabelEdges } from '../src/utils/printLabel5x5.js';
import {
  setRuntimeAuthProvider,
  loadToken,
  loadSettings,
  request as kardoRequest,
} from '../src/io/kardoApi.js';

test('Gate 2: buildCreateWoodOrderPayload نباید pricing دارای currencyUnit=RIAL را دوباره ۱۰ برابر کند', () => {
  const orderList = [
    {
      id: 'ord-1',
      title: 'کابینت زمینی',
      quantity: 1,
      totalPrice: 1_000_000,
      parts: [{ name: 'دیواره', length: 720, width: 560, thickness: 16, count: 1 }],
    },
  ];
  const pricingToman = calculateProjectPricing(orderList, null, null, { currencyUnit: 'TOMAN' });
  const pricingRial = calculateProjectPricing(orderList, null, null, { currencyUnit: 'RIAL' });

  const dtoFromToman = buildCreateWoodOrderPayload(
    orderList,
    { customerName: 'علی', customerPhone: '09121112233' },
    pricingToman,
    'RIAL',
  );
  const dtoFromRial = buildCreateWoodOrderPayload(
    orderList,
    { customerName: 'علی', customerPhone: '09121112233' },
    pricingRial,
    'RIAL',
  );

  assert.equal(
    dtoFromRial.salePrice,
    dtoFromToman.salePrice,
    'pricing در واحد RIAL نباید دوباره ×۱۰ شود (مغایرت ۱۰۰×)',
  );
});

test('Gate 2: buildDesignerOrderPayload در حالت مهمان باید واحد تومان یا budgetTomans را صریح ارسال کند تا در بک‌اند RIAL ده برابر کم‌تر ثبت نشود', () => {
  const orderList = [
    {
      id: 'ord-1',
      title: 'کابینت',
      quantity: 1,
      totalPrice: 2_500_000, // ۲.۵ میلیون تومان
      parts: [{ name: 'کف', length: 764, width: 560, thickness: 16, count: 1 }],
    },
  ];

  const payload = buildDesignerOrderPayload(orderList, {
    clientName: 'مشتری مهمان',
    clientPhone: '09121112233',
  });

  const hasExplicitTomanCurrency =
    payload.currencyUnit === 'TOMAN' || Number(payload.budgetTomans) === 2_500_000;
  assert.equal(
    hasExplicitTomanCurrency,
    true,
    'buildDesignerOrderPayload باید currencyUnit: "TOMAN" یا budgetTomans بفرستد تا سرور RIAL دچار خطای ۱۰× نشود',
  );
});

test('Gate 2: doesOffcutMatchPart نباید قطعه با جنس ناشناخته را با پرتی white_16 مچ کند یا رگه متعامد را بپذیرد', () => {
  const offcutWhiteWidthwise = {
    id: 'ofc-1',
    width: 600,
    height: 800,
    materialId: 'white_16',
    thicknessMm: 16,
    grainDirection: 'WIDTHWISE',
  };

  const partCustomMaterial = {
    id: 'p-custom',
    width: 500,
    height: 700,
    material: 'چوب راش خاص',
    thickness: 16,
  };
  assert.equal(
    doesOffcutMatchPart(offcutWhiteWidthwise, partCustomMaterial),
    false,
    'قطعه بدون تطابق متریال نباید با پرتی سفید ۱۶ جفت شود',
  );

  const partLengthwise = {
    id: 'p-grain',
    width: 500,
    height: 700,
    materialId: 'white_16',
    thickness: 16,
    grainDirection: 'LENGTHWISE',
  };
  assert.equal(
    doesOffcutMatchPart(offcutWhiteWidthwise, partLengthwise),
    false,
    'قطعه با رگه LENGTHWISE قفل‌شده نباید روی پرتی با رگه WIDTHWISE قرار گیرد',
  );
});

test('Gate 2: stockRowsToSheetPool باید locationName مسطح را حفظ کند و buildSheetIssueLines ردیف موجودی غیرصفر را ترجیح دهد', () => {
  const { rows } = stockRowsToSheetPool([
    {
      id: 'stk-flat',
      quantity: 5,
      product: { id: 'prd-1', sku: 'KAI-MAT-WHITE_16', name: 'ام‌دی‌اف سفید ۱۶' },
      locationId: 'loc-1',
      locationName: 'قفسه B2',
    },
  ]);
  assert.equal(rows[0].locationId, 'loc-1');
  assert.equal(rows[0].locationName, 'قفسه B2');

  const issueLines = buildSheetIssueLines({
    orderList: [
      {
        id: 'o1',
        title: 'یونیت',
        quantity: 1,
        parts: [{ name: 'بدنه', length: 720, width: 560, thickness: 16, count: 1, materialId: 'white_16' }],
      },
    ],
    stockRows: [
      { product: { id: 'prd-empty', sku: 'KAI-MAT-WHITE16' }, location: { id: 'loc-0', name: 'خالی' }, quantity: 0 },
      { product: { id: 'prd-ok', sku: 'KAI-MAT-WHITE16' }, location: { id: 'loc-1', name: 'اصلی' }, quantity: 10 },
    ],
  });
  assert.equal(issueLines[0].locationId, 'loc-1');
  assert.equal(issueLines[0].availableQuantity, 10);
});

test('Gate 2: normalizeEdgesFromKardoContract و normalizeLabelEdges نباید مقدار «ندارد» را به‌عنوان نوار PVC فعال علامت‌گذاری کنند', () => {
  const blumEdges = normalizeEdgesFromKardoContract({ edgeL1: 'ندارد', edgeW1: 'PVC 2mm' });
  const labelEdges = normalizeLabelEdges({ edges: blumEdges });
  assert.equal(labelEdges.L1, null);
  assert.equal(labelEdges.W1, 'PVC 2mm');
});

test('Gate 2: وقتی setRuntimeAuthProvider در حالت embedded با token=null فعال است، نباید توکن یا warehouseId قدیمی standalone از localStorage نشت کند', async () => {
  const prevWindow = globalThis.window;
  const prevLocalStorage = globalThis.localStorage;
  const prevFetch = globalThis.fetch;

  const storeMap = new Map([
    ['kardo_bridge_token', 'stale-standalone-jwt'],
    ['kardo_bridge_settings', JSON.stringify({ baseUrl: 'http://stale-standalone:3000', warehouseId: 'wh-standalone' })],
  ]);
  const localStorageMock = {
    getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => { storeMap.set(k, String(v)); },
    removeItem: (k) => { storeMap.delete(k); },
    clear: () => { storeMap.clear(); },
  };
  globalThis.localStorage = localStorageMock;
  globalThis.window = { localStorage: localStorageMock };

  let seenAuth = null;
  let seenUrl = '';
  globalThis.fetch = async (url, init = {}) => {
    seenUrl = url;
    seenAuth = init.headers?.Authorization ?? null;
    return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) };
  };

  setRuntimeAuthProvider(() => ({
    token: null,
    baseUrl: 'http://127.0.0.1:3123',
    warehouseId: '',
  }));

  try {
    assert.equal(
      loadToken(),
      null,
      'در حالت embedded با authToken=null نباید توکن standalone از localStorage خوانده شود',
    );
    assert.equal(
      loadSettings().warehouseId,
      '',
      'در حالت embedded نباید warehouseId قدیمی standalone از localStorage جایگزین شود',
    );
    await kardoRequest('/wood-industry/offcuts');
    assert.equal(seenUrl, 'http://127.0.0.1:3123/wood-industry/offcuts');
    assert.equal(
      seenAuth,
      null,
      'درخواست embedded مهمان نباید Authorization با توکن standalone localStorage ارسال کند',
    );
  } finally {
    setRuntimeAuthProvider(null);
    globalThis.window = prevWindow;
    globalThis.localStorage = prevLocalStorage;
    globalThis.fetch = prevFetch;
  }
});
