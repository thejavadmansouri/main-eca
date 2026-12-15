/**
 * پل ارتباطی کاردو AI با بک‌اند Warehouse OS (NestJS API روی پورت ۳۰۰۰)
 * کاملاً اختیاری — در حالت آفلاین هیچ تاثیری بر عملکرد کلاینت ندارد.
 */

import {
  createWoodOrder,
  getShopSettings,
  getWoodOrder,
  listWoodOrders,
  loadToken,
  makeUuid,
} from '../io/kardoApi.js';
import {
  convertCurrencyAmount,
  normalizeCurrencyUnit,
} from './pricingEngine.js';

const STORAGE_URL_KEY = 'kardo_api_base_url';
const BRIDGE_SETTINGS_KEY = 'kardo_bridge_settings';
const STORAGE_HISTORY_KEY = 'kardo_synced_orders_history';
export const DEFAULT_KARDO_API_URL = 'http://localhost:3000';

export function getKardoApiUrl() {
  try {
    const direct = localStorage.getItem(STORAGE_URL_KEY);
    if (direct) return direct;
    const rawBridge = localStorage.getItem(BRIDGE_SETTINGS_KEY);
    if (rawBridge) {
      const parsed = JSON.parse(rawBridge);
      if (parsed?.baseUrl) return parsed.baseUrl;
    }
    return DEFAULT_KARDO_API_URL;
  } catch {
    return DEFAULT_KARDO_API_URL;
  }
}

export function setKardoApiUrl(url) {
  const cleaned = String(url || DEFAULT_KARDO_API_URL).trim().replace(/\/+$/, '') || DEFAULT_KARDO_API_URL;
  try {
    localStorage.setItem(STORAGE_URL_KEY, cleaned);
    const rawBridge = localStorage.getItem(BRIDGE_SETTINGS_KEY);
    const prevBridge = rawBridge ? JSON.parse(rawBridge) : {};
    localStorage.setItem(BRIDGE_SETTINGS_KEY, JSON.stringify({ ...prevBridge, baseUrl: cleaned }));
  } catch {
    // ignore storage errors
  }
  return cleaned;
}

export function getSyncHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveSyncHistoryEntry(entry) {
  try {
    const prev = getSyncHistory();
    const next = [entry, ...prev].slice(0, 20);
    localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

/**
 * بررسی اتصال به سرور کاردو (API)
 */
export async function checkKardoApiHealth(baseUrl = getKardoApiUrl()) {
  const url = String(baseUrl).replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`${url}/wood-industry/public/designer-orders/__health__`, {
      method: 'GET',
      signal: controller.signal,
    });
    // پاسخ ۴۰۴ استاندارد NestJS یعنی سرور و ماژول wood-industry فعال است
    if (res.ok || res.status === 404) {
      return { ok: true, status: res.status };
    }
    return { ok: false, status: res.status, error: `پاسخ غیرمنتظره سرور (${res.status})` };
  } catch (err) {
    return {
      ok: false,
      error: err?.name === 'AbortError' ? 'زمان انتظار اتصال تمام شد' : 'سرور کاردو در دسترس نیست',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * نرمال‌سازی نوار لبهٔ قطعه به چهار ضلع استاندارد کاردو (L1/L2/W1/W2)
 * پشتیبانی از دو شکل رایج:
 *   - [{ side: 'L'|'T'|'R'|'B', bandLabel }]  (موتور یونیت)
 *   - { top, bottom, left, right }            (ماشین‌حساب لیست برش)
 */
export function normalizePartEdges(edges, defaultLabel = 'PVC') {
  const out = { L1: '', L2: '', W1: '', W2: '' };
  if (!edges) return out;

  if (Array.isArray(edges)) {
    edges.forEach((e) => {
      const side = String(e?.side || '').toUpperCase();
      const label = String(e?.bandLabel || defaultLabel);
      if (!label) return;
      if (side === 'L') out.L1 = label;
      else if (side === 'R') out.L2 = label;
      else if (side === 'T') out.W1 = label;
      else if (side === 'B') out.W2 = label;
    });
    return out;
  }

  if (typeof edges === 'object') {
    const label = defaultLabel;
    if (edges.left) out.L1 = label;
    if (edges.right) out.L2 = label;
    if (edges.top) out.W1 = label;
    if (edges.bottom) out.W2 = label;
  }
  return out;
}

/**
 * ساخت آرایهٔ قطعات کامل (لیست برش قطعه‌به‌قطعه) برای ارسال به کاردو
 * شامل نوار لبه، جهت رگه، ضخامت، جنس، یراق و مسیر تولید — چیزی که کارگاه واقعاً لازم دارد
 */
export function buildPartsPayload(orderList = []) {
  const parts = [];

  (orderList || []).forEach((item) => {
    const qty = Math.max(1, Number(item.quantity) || 1);
    (item.parts || []).forEach((part) => {
      const rawLength = Number(part.length ?? part.height ?? 0);
      const rawWidth = Number(part.width ?? 0);
      // قطعهٔ بدون ابعاد معتبر به کارگاه نمی‌رود
      if (!(rawLength > 0) || !(rawWidth > 0)) return;
      const lengthMm = Math.round(rawLength);
      const widthMm = Math.round(rawWidth);
      const edges = normalizePartEdges(part.edges);
      const route = Array.isArray(part.productionRoute)
        ? part.productionRoute.filter((st) => st?.active !== false).map((st) => st.title || st.stationId || st.code || '')
        : [];

      parts.push({
        name: String(part.name || 'قطعه'),
        unitName: String(item.title || ''),
        lengthMm,
        widthMm,
        thicknessMm: Math.max(1, Math.round(Number(part.thickness) || 18)),
        quantity: Math.max(1, Math.round((Number(part.count) || 1) * qty)),
        materialType: String(part.material || part.materialId || ''),
        grainDirection: part.grainDirection || 'vertical',
        edgeL1: edges.L1,
        edgeL2: edges.L2,
        edgeW1: edges.W1,
        edgeW2: edges.W2,
        notes: part.notes || '',
        hardware: {
          hingeCount: Number(part._hingeCount) || 0,
          holes: Array.isArray(part.holes) ? part.holes.length : 0,
          grooves: Array.isArray(part.grooves) ? part.grooves.length : 0,
          barcode: part.barcode || null,
          isCnc: Boolean(part.isCnc),
        },
        productionRoute: route.filter(Boolean),
      });
    });
  });

  return parts;
}

/**
 * ساخت پی‌لود سازگار با CreateDesignerOrderDto در کاردو API
 */
export function buildDesignerOrderPayload(orderList = [], meta = {}) {
  const units = [];
  let totalArea = 0;
  let totalPrice = 0;
  let totalHinges = 0;
  let hasDoors = false;
  let hasCabinets = false;

  orderList.forEach((item) => {
    const qty = Math.max(1, Number(item.quantity) || 1);
    totalArea += Number(item.totalArea) || 0;
    totalPrice += Number(item.totalPrice) || 0;
    totalHinges += Number(item.totalHinges) || 0;
    if (item.itemType === 'door') hasDoors = true;
    if (item.itemType === 'cabinet') hasCabinets = true;

    if (Array.isArray(item.parts) && item.parts.length > 0) {
      item.parts.forEach((p) => {
        units.push({
          name: String(p.name || item.title || 'قطعه'),
          lengthMm: Math.max(1, Math.round(Number(p.length ?? p.height ?? item.height ?? 100))),
          widthMm: Math.max(1, Math.round(Number(p.width ?? item.width ?? 100))),
          count: Math.max(1, Math.round((Number(p.count) || 1) * qty)),
        });
      });
    } else {
      units.push({
        name: String(item.title || 'آیتم سفارشی'),
        lengthMm: Math.max(1, Math.round(Number(item.height ?? 720))),
        widthMm: Math.max(1, Math.round(Number(item.width ?? 450))),
        count: qty,
      });
    }
  });

  const productType = hasCabinets ? 'CABINET' : hasDoors ? 'DOOR' : 'CUSTOM';
  const parts = buildPartsPayload(orderList);
  const summaryNote = [
    `ارسال از کاردو AI (${orderList.length} ردیف سفارش، ${units.length} ردیف قطعه)`,
    `متراژ کل: ${totalArea.toFixed(2)} m²`,
    totalHinges > 0 ? `تعداد لولا: ${totalHinges}` : null,
    meta.notes ? `توضیحات: ${meta.notes}` : null,
  ]
    .filter(Boolean)
    .join(' | ');

  const budgetToman = Math.round(Number(meta.budgetTomans ?? meta.estimatedBudget ?? totalPrice));

  return {
    designerName: meta.designerName || 'کاربر کاردو AI',
    designerPhone: meta.designerPhone || undefined,
    designerStudio: meta.designerStudio || 'Kardo AI Studio',
    clientName: meta.clientName || 'مشتری پروژه',
    clientPhone: meta.clientPhone || undefined,
    projectTitle: meta.projectTitle || `پروژه کاردو AI (${new Date().toLocaleDateString('fa-IR')})`,
    productType,
    address: meta.address || undefined,
    units,
    parts,
    notes: summaryNote,
    estimatedBudget: budgetToman,
    budgetTomans: budgetToman,
    currencyUnit: 'TOMAN',
  };
}

/**
 * نرمال‌سازی شماره تماس ایران (تبدیل ارقام فارسی/عربی و +98 به 09xxxxxxxxx)
 */
export function normalizeIranPhone(raw) {
  if (!raw) return null;
  let digits = String(raw)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^\d+]/g, '');
  if (digits.startsWith('+98')) digits = '0' + digits.slice(3);
  else if (digits.startsWith('0098')) digits = '0' + digits.slice(4);
  else if (digits.startsWith('98') && digits.length === 12) digits = '0' + digits.slice(2);
  else if (digits.startsWith('9') && digits.length === 10) digits = '0' + digits;
  if (/^09\d{9}$/.test(digits)) return digits;
  if (/^0\d{9,10}$/.test(digits)) return digits;
  return null;
}

/**
 * تبدیل قطعه به designSnapshot معتبر کاردو (بدون جعل TECH_APPROVED)
 */
export function buildPartDesignSnapshot(part = {}, item = {}) {
  const widthMm = Math.max(1, Math.round(Number(part.width ?? item.width ?? 100)));
  const heightMm = Math.max(1, Math.round(Number(part.length ?? part.height ?? item.height ?? 100)));
  const thicknessMm = Math.max(1, Math.round(Number(part.thickness ?? item.thickness ?? 18)));
  const partKey = String(part.id || `${item.id || 'item'}:${part.name || 'part'}`);

  const primitives = [
    { id: 'outline', kind: 'rect', layer: 'OUTLINE', x: 0, y: 0, w: widthMm, h: heightMm },
  ];

  const cncOps = [];
  const grooves = Array.isArray(part.grooves) ? part.grooves : [];
  grooves.forEach((g, idx) => {
    const gId = g.id || `groove_${idx + 1}`;
    if (Array.isArray(g.path) && g.path.length >= 2) {
      primitives.push({
        id: gId,
        kind: 'polyline',
        layer: 'GROOVE',
        role: 'groove',
        points: g.path.map((pt) => [Math.round(Number(pt.x) || 0), Math.round(Number(pt.y) || 0)]),
        closed: Boolean(g.closed),
      });
    }
    const depthMm = Number(g.depth ?? g.depthMm ?? 0);
    cncOps.push({
      id: `op_${gId}`,
      partKey,
      face: 'FRONT',
      type: 'GROOVE',
      label: g.label || 'شیار CNC',
      geometryIds: [gId],
      depthMm: depthMm > 0 ? depthMm : undefined,
      depthSource: depthMm > 0 ? 'SUGGESTED' : 'UNSET',
      toolFamily: g.toolFamily || (part.style === 'fluted' ? 'V_BIT' : 'END_MILL'),
    });
  });

  const holes = Array.isArray(part.holes) ? part.holes : [];
  holes.forEach((h, idx) => {
    const hId = h.id || `hole_${idx + 1}`;
    const d = Number(h.d ?? h.diameter ?? 35);
    primitives.push({
      id: hId,
      kind: 'circle',
      layer: 'HOLE',
      role: 'hole',
      cx: Math.round(Number(h.x) || 0),
      cy: Math.round(Number(h.y) || 0),
      r: Number((d / 2).toFixed(2)),
    });
    const depthMm = Number(h.depth ?? h.depthMm ?? 0);
    cncOps.push({
      id: `op_${hId}`,
      partKey,
      face: 'BACK',
      type: 'DRILL',
      label: d >= 30 ? 'سوراخ گازور ۳۵' : `سوراخ ⌀${d}`,
      geometryIds: [hId],
      depthMm: depthMm > 0 ? depthMm : undefined,
      depthSource: depthMm > 0 ? 'SUGGESTED' : 'UNSET',
      toolFamily: 'END_MILL',
    });
  });

  // اگر قطعه CNC تعریف شده ولی عملیات صریح نداشت، یک عملیات پیشنهادی ایجاد کن (بدون TECH_APPROVED)
  if ((part.isCnc || (part.style && part.style !== 'flat')) && cncOps.length === 0) {
    const suggestedDepth = Number(part.cncDepthMm ?? 0);
    cncOps.push({
      id: 'op_cnc_1',
      partKey,
      face: 'FRONT',
      type: 'ENGRAVE',
      label: part.style ? `طرح ${part.style}` : 'ماشین‌کاری CNC',
      geometryIds: [],
      ...(suggestedDepth > 0 ? { depthMm: suggestedDepth } : {}),
      depthSource: suggestedDepth > 0 ? 'SUGGESTED' : 'UNSET',
      toolFamily: part.toolFamily || 'V_BIT',
    });
  }

  // پاک‌سازی امنیتی: هرگز TECH_APPROVED یا تاییدیه سرور سمت کلاینت ساخته نشود
  const sanitizedOps = cncOps.map((op) => ({
    id: op.id,
    partKey: op.partKey,
    face: op.face,
    type: op.type,
    label: op.label,
    ...(op.geometryIds?.length ? { geometryIds: op.geometryIds } : {}),
    ...(op.depthMm > 0 ? { depthMm: op.depthMm } : {}),
    depthSource: op.depthMm > 0 ? 'SUGGESTED' : 'UNSET',
    toolFamily: op.toolFamily,
  }));

  const edges = normalizePartEdges(part.edges);
  const routeSteps = Array.isArray(part.productionRoute)
    ? part.productionRoute
        .filter((st) => st?.active !== false)
        .map((st) => ({
          stationCode: String(st.code || st.stationId || st.id || '').toUpperCase(),
          title: st.title || '',
          active: true,
        }))
        .filter((s) => s.stationCode)
    : [];

  return {
    templateCode: String(item.templateId || item.unitType || 'CUSTOM'),
    templateVersion: String(part.templateVersion || item.templateVersion || '1'),
    partKey,
    partName: String(part.name || item.title || 'قطعه'),
    paramsSignature: `${widthMm}x${heightMm}x${thicknessMm}:${part.style || 'flat'}`,
    geometry: {
      widthMm,
      heightMm,
      primitives,
    },
    cncOps: sanitizedOps,
    material: {
      code: String(part.materialId || item.materialId || 'white_16'),
      thicknessMm,
      grain: String(part.grainDirection || 'NONE').toUpperCase(),
      edges: {
        L1: edges.L1 || null,
        L2: edges.L2 || null,
        W1: edges.W1 || null,
        W2: edges.W2 || null,
      },
    },
    ...(routeSteps.length ? { route: { steps: routeSteps } } : {}),
  };
}

/**
 * ساخت پی‌لود دقیقاً منطبق با CreateWoodOrderDto (بدون فیلدهای غیرمجاز مثل currencyUnit)
 */
export function buildCreateWoodOrderPayload(orderList = [], meta = {}, pricing = null, storedUnit = 'RIAL') {
  const unit = normalizeCurrencyUnit(storedUnit);
  const pricingUnit = normalizeCurrencyUnit(pricing?.currencyUnit || 'TOMAN');
  const metaUnit = normalizeCurrencyUnit(meta?.currencyUnit || 'TOMAN');
  const convFromToman = (val) => convertCurrencyAmount(val, 'TOMAN', unit);
  const convFromPricing = (val) => convertCurrencyAmount(val, pricingUnit, unit);
  const convFromMeta = (val) => convertCurrencyAmount(val, metaUnit, unit);

  let hasDoors = false;
  let hasCabinets = false;
  let totalOrderPriceToman = 0;
  const cuttingRows = [];

  (orderList || []).forEach((item) => {
    const itemQty = Math.max(1, Number(item.quantity) || 1);
    totalOrderPriceToman += Number(item.totalPrice) || 0;
    if (item.itemType === 'door') hasDoors = true;
    if (item.itemType === 'cabinet' || item.itemType === 'unit_template') hasCabinets = true;

    const parts = Array.isArray(item.parts) && item.parts.length > 0 ? item.parts : [item];
    parts.forEach((part) => {
      const lengthMm = Math.round(Number(part.length ?? part.height ?? item.height ?? 0));
      const widthMm = Math.round(Number(part.width ?? item.width ?? 0));
      if (!(lengthMm > 0) || !(widthMm > 0)) return;
      const thicknessMm = Math.max(1, Number(part.thickness ?? item.thickness ?? 18));
      const quantity = Math.max(1, Math.round((Number(part.count) || 1) * itemQty));
      const edges = normalizePartEdges(part.edges);
      const designSnapshot = buildPartDesignSnapshot(part, item);

      cuttingRows.push({
        partName: String(part.name || item.title || 'قطعه'),
        materialType: String(part.material || part.materialId || item.materialId || 'MDF 16'),
        lengthMm,
        widthMm,
        thicknessMm,
        quantity,
        grainDirection: String(part.grainDirection || 'NONE'),
        ...(edges.L1 ? { edgeL1: edges.L1 } : {}),
        ...(edges.L2 ? { edgeL2: edges.L2 } : {}),
        ...(edges.W1 ? { edgeW1: edges.W1 } : {}),
        ...(edges.W2 ? { edgeW2: edges.W2 } : {}),
        ...(part.notes ? { notes: String(part.notes) } : {}),
        designSnapshot,
      });
    });
  });

  const productType = meta.productType || (hasCabinets ? 'CABINET' : hasDoors ? 'DOOR' : 'CUSTOM');
  const rawCustomerName = String(meta.customerName || meta.clientName || '').trim();
  const rawPhone = meta.customerPhone || meta.clientPhone || '';
  const normalizedPhone = normalizeIranPhone(rawPhone);

  const totalMaterialCost =
    pricing?.totalSheetMaterialsCost !== undefined
      ? convFromPricing(pricing.totalSheetMaterialsCost)
      : convFromToman(Math.round(totalOrderPriceToman * 0.55));
  const totalLaborCost =
    pricing?.servicesBreakdown?.totalServicesCost !== undefined
      ? convFromPricing(pricing.servicesBreakdown.totalServicesCost)
      : convFromToman(Math.round(totalOrderPriceToman * 0.25));
  const totalCost =
    pricing?.workshopAnalysis?.totalInternalCost !== undefined
      ? convFromPricing(pricing.workshopAnalysis.totalInternalCost)
      : totalMaterialCost + totalLaborCost;
  const salePrice =
    meta.salePrice !== undefined
      ? convFromMeta(Number(meta.salePrice))
      : pricing?.customerInvoice?.finalPayableTotal !== undefined
        ? convFromPricing(pricing.customerInvoice.finalPayableTotal)
        : convFromToman(totalOrderPriceToman);
  const depositRequired =
    meta.depositRequired !== undefined
      ? convFromMeta(Number(meta.depositRequired))
      : pricing?.customerInvoice?.advancePaymentAmount !== undefined
        ? convFromPricing(pricing.customerInvoice.advancePaymentAmount)
        : Math.round(salePrice * 0.5);

  const payload = {
    clientRequestId: meta.clientRequestId || makeUuid(),
    ...(meta.customerId ? { customerId: String(meta.customerId).trim() } : {}),
    ...(rawCustomerName ? { customerName: rawCustomerName } : {}),
    ...(normalizedPhone ? { customerPhone: normalizedPhone } : {}),
    projectTitle: String(
      meta.projectTitle || `پروژه کاردو AI (${new Date().toLocaleDateString('fa-IR')})`
    ).trim(),
    productType,
    ...(meta.warehouseId ? { warehouseId: String(meta.warehouseId).trim() } : {}),
    ...(meta.deliveryDestination ? { deliveryDestination: meta.deliveryDestination } : {}),
    ...(meta.deliveryAddress || meta.address
      ? { deliveryAddress: String(meta.deliveryAddress || meta.address).trim() }
      : {}),
    ...(meta.notes ? { notes: String(meta.notes).trim() } : {}),
    initialMaterials: {
      technicalReadinessStatus: 'READY_DESIGN',
      productType,
      ...(meta.initialMaterials || {}),
    },
    cuttingRows,
    totalMaterialCost: Math.max(0, totalMaterialCost),
    totalLaborCost: Math.max(0, totalLaborCost),
    totalCost: Math.max(0, totalCost),
    salePrice: Math.max(0, salePrice),
    depositRequired: Math.max(0, depositRequired),
    isProforma: meta.isProforma ?? true,
  };

  return payload;
}

/**
 * ارسال سفارش به سرور کاردو:
 *   - مسیر اصلی (پیش‌فرض): POST /wood-industry/orders با توکن احراز هویت و تبدیل ارز به storedUnit
 *   - مسیر مهمان (فقط با guestMode: true): POST /wood-industry/public/designer-orders با شماره تماس معتبر
 */
export async function submitOrderToKardo(orderList = [], meta = {}, baseUrl = getKardoApiUrl()) {
  if (!orderList.length) {
    throw new Error('لیست سفارش خالی است.');
  }

  const url = setKardoApiUrl(baseUrl);

  // مسیر مهمان فقط وقتی صریحاً انتخاب شده باشد
  if (meta.guestMode === true) {
    const normalizedPhone = normalizeIranPhone(meta.clientPhone || meta.customerPhone);
    if (!normalizedPhone) {
      throw new Error('در حالت مهمان، وارد کردن شماره تماس معتبر مشتری (مثل 09123456789) الزامی است.');
    }
    const payload = buildDesignerOrderPayload(orderList, {
      ...meta,
      clientPhone: normalizedPhone,
    });
    const res = await fetch(`${url}/wood-industry/public/designer-orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = Array.isArray(data?.message) ? data.message.join('، ') : data?.message;
      throw new Error(msg || `خطای سرور کاردو (${res.status})`);
    }
    saveSyncHistoryEntry({
      code: data.code,
      leadId: data.leadId,
      title: data.title || payload.projectTitle,
      intakeStage: data.stage || 'ثبت آنلاین',
      sentAt: new Date().toISOString(),
      unitsCount: payload.units.length,
      budget: payload.estimatedBudget,
      mode: 'guest',
    });
    return data;
  }

  // مسیر اصلی احراز هویت‌شده: POST /wood-industry/orders
  const token = meta.token !== undefined ? meta.token : loadToken();
  if (!token) {
    const err = new Error('برای ثبت سفارش رسمی در کاردو ابتدا وارد حساب کاربری شوید یا حالت مهمان را فعال کنید.');
    err.code = 'AUTH_REQUIRED';
    throw err;
  }

  const customerId = String(meta.customerId || '').trim();
  const customerName = String(meta.customerName || meta.clientName || '').trim();
  const normalizedPhone = normalizeIranPhone(meta.customerPhone || meta.clientPhone);
  if (!customerId && (!customerName || !normalizedPhone)) {
    throw new Error('نام مشتری و شماره تماس معتبر (مثلاً 09123456789) یا شناسه مشتری الزامی است.');
  }

  const shopSettings = meta.storedUnit
    ? { storedUnit: normalizeCurrencyUnit(meta.storedUnit) }
    : await getShopSettings(url, token);
  const storedUnit = normalizeCurrencyUnit(shopSettings?.storedUnit || 'RIAL');

  const payload = buildCreateWoodOrderPayload(
    orderList,
    {
      ...meta,
      customerId: customerId || undefined,
      customerName,
      customerPhone: normalizedPhone,
    },
    meta.pricing || null,
    storedUnit,
  );

  const data = await createWoodOrder(payload, url, token);

  saveSyncHistoryEntry({
    id: data.id,
    code: data.code,
    intakeStage: data.intakeStage || 'READY_TO_QUOTE',
    trackingToken: data.trackingToken || null,
    status: data.status || 'DRAFT',
    title: data.projectTitle || payload.projectTitle,
    sentAt: new Date().toISOString(),
    unitsCount: payload.cuttingRows.length,
    salePrice: data.salePrice ?? payload.salePrice,
    storedUnit,
    mode: 'production',
  });

  return data;
}

/**
 * استعلام وضعیت سفارش از کاردو (پشتیبانی از کد سفارش ۶کاراکتری / ID / کد مهمان DSGN-...)
 */
export async function fetchOrderStatusFromKardo(idOrCode, opts = {}) {
  const clean = String(idOrCode || '').trim();
  if (!clean) throw new Error('کد یا شناسه سفارش وارد نشده است.');
  const baseUrl = String(opts.baseUrl || getKardoApiUrl()).replace(/\/+$/, '');

  if (opts.guestMode || /^DSGN-/i.test(clean)) {
    const data = await fetchDesignerOrderByCode(clean, baseUrl);
    return {
      ...data,
      intakeStage: data.intakeStage || data.stage || 'ثبت‌شده',
      stage: data.stage || data.intakeStage || 'ثبت‌شده',
    };
  }

  const token = opts.token !== undefined ? opts.token : loadToken();
  if (!token) {
    throw new Error('برای استعلام سفارش رسمی از کاردو ابتدا وارد شوید.');
  }

  const history = getSyncHistory();
  const fromHistory = history.find(
    (h) => h?.id === clean || String(h?.code || '').toUpperCase() === clean.toUpperCase()
  );
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean);

  let orderId = fromHistory?.id || (isUuid ? clean : null);
  if (!orderId) {
    const orders = await listWoodOrders({}, baseUrl, token);
    const matched = (orders || []).find(
      (o) => String(o?.code || '').toUpperCase() === clean.toUpperCase() || o?.id === clean
    );
    if (!matched) {
      throw new Error(`سفارش با کد ${clean} یافت نشد.`);
    }
    orderId = matched.id;
  }

  const order = await getWoodOrder(orderId, baseUrl, token);
  return {
    ...order,
    stage: order.intakeStage || order.status || 'DRAFT',
    title: order.projectTitle || order.product?.name || order.code,
  };
}

/**
 * استعلام وضعیت سفارش ارسال‌شده با کد پیگیری
 */
export async function fetchDesignerOrderByCode(code, baseUrl = getKardoApiUrl()) {
  const url = String(baseUrl).replace(/\/+$/, '');
  const res = await fetch(`${url}/wood-industry/public/designer-orders/${encodeURIComponent(code.trim())}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || `کد پیگیری ${code} یافت نشد.`);
  }
  return data;
}

/**
 * تبدیل سفارش طراحی آنلاین به سفارش تولید رسمی کاردو
 * نیازمند توکن ورود (عملیات تولید محافظت‌شده است — نه public)
 */
export async function promoteDesignerOrderToKardo(code, opts = {}) {
  const url = String(opts.baseUrl || getKardoApiUrl()).replace(/\/+$/, '');
  const headers = { 'Content-Type': 'application/json' };
  // توکن از آپشن یا localStorage (کلید مشترک با kardoApi.js)
  let token = opts.token;
  if (!token) {
    try {
      token = localStorage.getItem('kardo_bridge_token') || '';
    } catch {
      token = '';
    }
  }
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(
    `${url}/wood-industry/designer-orders/${encodeURIComponent(String(code).trim())}/promote`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...(opts.materialType ? { materialType: opts.materialType } : {}),
        ...(opts.thicknessMm ? { thicknessMm: Number(opts.thicknessMm) } : {}),
      }),
    },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message.join('، ') : data?.message;
    throw new Error(msg || 'تبدیل سفارش طراحی به تولید ناموفق بود.');
  }
  return data;
}
