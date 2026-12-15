/**
 * کلاینت API کاردو (Kardo ERP Bridge Client)
 *
 * قراردادهای زنده‌تأییدشده روی کیت کاردو (پورت پیش‌فرض 3000):
 *   POST /auth/login         { username, password } → { access_token, user }
 *   GET  /products?page&limit → { data[], meta }
 *   GET  /warehouses          → array
 *   GET  /suppliers?page&limit→ array
 *   GET  /categories?page&limit → array
 *   POST /purchases           { idempotencyKey, warehouseId, supplierId, lines[] }
 *
 * CORS کاردو مسیرهای localhost و 127.0.0.1 را باز گذاشته، پس این کلاینت
 * مستقیماً از مرورگر کار می‌کند و هیچ تغییری در سمت کاردو لازم نیست.
 */

/* ───────────── تنظیمات ذخیره‌شده در localStorage ───────────── */

const SETTINGS_KEY = 'kardo_bridge_settings';
const LEGACY_API_URL_KEY = 'kardo_api_base_url';
const TOKEN_KEY = 'kardo_bridge_token';

let runtimeAuthProvider = null;

/**
 * ثبت ارائه‌دهندهٔ احراز هویت/تنظیمات درون‌حافظه (برای حالت embedded Step 2 بدون دست‌کاری localStorage)
 * @param {(() => ({ token?: string|null, baseUrl?: string|null, warehouseId?: string|null } | null)) | null} fn
 */
export function setRuntimeAuthProvider(fn) {
  runtimeAuthProvider = typeof fn === 'function' ? fn : null;
}

export function getRuntimeAuthContext() {
  if (!runtimeAuthProvider) return null;
  try {
    const ctx = runtimeAuthProvider();
    return ctx && typeof ctx === 'object' ? ctx : null;
  } catch {
    return null;
  }
}

export const DEFAULT_SETTINGS = {
  baseUrl: 'http://localhost:3000',
  username: 'admin',
  warehouseId: '',
  supplierId: '',
  warehouseName: '',
  supplierName: '',
};

export function loadSettings() {
  const runtime = getRuntimeAuthContext();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const sharedUrl = localStorage.getItem(LEGACY_API_URL_KEY);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      baseUrl: runtime
        ? (runtime.baseUrl || parsed?.baseUrl || sharedUrl || DEFAULT_SETTINGS.baseUrl)
        : (parsed?.baseUrl || sharedUrl || DEFAULT_SETTINGS.baseUrl),
      warehouseId: runtime
        ? String(runtime.warehouseId || '')
        : (parsed?.warehouseId || DEFAULT_SETTINGS.warehouseId),
    };
  } catch {
    return {
      ...DEFAULT_SETTINGS,
      ...(runtime?.baseUrl ? { baseUrl: runtime.baseUrl } : {}),
      ...(runtime ? { warehouseId: String(runtime.warehouseId || '') } : {}),
    };
  }
}

export function saveSettings(settings) {
  if (getRuntimeAuthContext() !== null) return;
  const cleanedUrl = String(settings?.baseUrl || DEFAULT_SETTINGS.baseUrl).trim().replace(/\/+$/, '') || DEFAULT_SETTINGS.baseUrl;
  const normalized = { ...DEFAULT_SETTINGS, ...settings, baseUrl: cleanedUrl };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(normalized));
    localStorage.setItem(LEGACY_API_URL_KEY, cleanedUrl);
  } catch {
    // ignore storage errors
  }
}

export function loadToken() {
  const runtime = getRuntimeAuthContext();
  if (runtime !== null) {
    return runtime.token || null;
  }
  try {
    return localStorage.getItem(TOKEN_KEY) || null;
  } catch {
    return null;
  }
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

/* ───────────── هسته درخواست ───────────── */

class KardoApiError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.name = 'KardoApiError';
    this.status = status;
    this.payload = payload;
  }
}

/**
 * درخواست HTTP با توکن و خطای فارسی
 * @param {string} path   مثل '/products'
 * @param {object} options { method, body, token, baseUrl, timeoutMs }
 */
export async function request(path, options = {}) {
  const runtime = getRuntimeAuthContext();
  const baseUrl = (options.baseUrl || runtime?.baseUrl || loadSettings().baseUrl || DEFAULT_SETTINGS.baseUrl).replace(/\/$/, '');
  const url = baseUrl + path;
  const token =
    options.token !== undefined
      ? options.token
      : runtime !== null
        ? (runtime.token || null)
        : loadToken();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 20000);

  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const res = await fetch(url, {
      method: options.method || (options.body ? 'POST' : 'GET'),
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    const text = await res.text();
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = { raw: text };
    }

    if (!res.ok) {
      throw new KardoApiError(faHttpError(res.status, payload), res.status, payload);
    }
    return payload;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new KardoApiError('اتصال به کاردو زمان‌بر شد — بررسی کنید سرور بالاست', 0, null);
    }
    if (err instanceof KardoApiError) throw err;
    throw new KardoApiError(
      'اتصال به کاردو برقرار نشد — آیا start.bat را اجرا کرده‌اید؟',
      0,
      { original: String(err.message || err) }
    );
  } finally {
    clearTimeout(timeout);
  }
}

function faHttpError(status, payload) {
  const msg = payload?.message;
  const detail = Array.isArray(msg) ? msg.join('، ') : msg;
  const map = {
    400: 'داده ارسالی نامعتبر است',
    401: 'نام کاربری یا رمز اشتباه است / توکن منقضی شده',
    403: 'دسترسی کافی ندارید',
    404: 'مسیر یا رکورد پیدا نشد',
    409: 'این رکورد قبلاً ثبت شده (تکراری)',
    500: 'خطای داخلی کاردو',
    503: 'سرور کاردو در دسترس نیست',
  };
  return `${map[status] || `خطای ${status}`}${detail ? ' — ' + detail : ''}`;
}

/* ───────────── عملیات سطح بالا ───────────── */

/** ورود و ذخیره توکن */
export async function login({ username, password, baseUrl }) {
  const data = await request('/auth/login', {
    method: 'POST',
    body: { username, password },
    baseUrl,
    token: null, // ورود بدون توکن
  });
  if (data?.access_token) {
    localStorage.setItem(TOKEN_KEY, data.access_token);
  }
  return data;
}

/** بررسی اعتبار توکن فعلی */
export async function whoAmI(baseUrl) {
  return request('/auth/me', { baseUrl });
}

/** لیست انبارها (برای انتخاب مقصد) */
export async function listWarehouses(baseUrl) {
  const data = await request('/warehouses', { baseUrl });
  return Array.isArray(data) ? data : data?.data || [];
}

/** لیست تأمین‌کننده‌ها */
export async function listSuppliers(baseUrl, search = '') {
  const q = search ? `?page=1&limit=20&search=${encodeURIComponent(search)}` : '?page=1&limit=50';
  const data = await request('/suppliers' + q, { baseUrl });
  return Array.isArray(data) ? data : data?.data || [];
}

/** جستجوی کالا بر اساس SKU (برای جلوگیری از تکرار) */
export async function findProductBySku(sku, baseUrl) {
  const data = await request(`/products?page=1&limit=1&search=${encodeURIComponent(sku)}`, { baseUrl });
  const list = data?.data || [];
  return list.find((p) => p.sku === sku) || null;
}

/** ساخت کالای جدید */
export async function createProduct(payload, baseUrl) {
  return request('/products', { method: 'POST', body: payload, baseUrl });
}

/** ثبت سند خرید (منسوخ — برای مصرف کارگاه از issueOrderSheets استفاده کنید) */
export async function createPurchase(payload, baseUrl) {
  return request('/purchases', { method: 'POST', body: payload, baseUrl });
}

/** تنظیمات فروشگاه و واحد پول رسمی کاردو (ShopSettings) */
export async function getShopSettings(baseUrl, token) {
  try {
    const data = await request('/shop-settings', { method: 'GET', baseUrl, token });
    return {
      storedUnit: data?.storedUnit === 'TOMAN' ? 'TOMAN' : 'RIAL',
      panelUnit: data?.panelUnit === 'RIAL' ? 'RIAL' : 'TOMAN',
      siteUnit: data?.siteUnit === 'RIAL' ? 'RIAL' : 'TOMAN',
      ...data,
    };
  } catch {
    return { storedUnit: 'RIAL', panelUnit: 'TOMAN', siteUnit: 'TOMAN' };
  }
}

/** لیست سفارش‌های تولید کارگاه */
export async function listWoodOrders(params = {}, baseUrl, token) {
  const qs = new URLSearchParams();
  if (params.customerName) qs.set('customerName', params.customerName);
  if (params.customerId) qs.set('customerId', params.customerId);
  if (params.intakeStage) qs.set('intakeStage', params.intakeStage);
  const q = qs.toString();
  const data = await request(`/wood-industry/orders${q ? `?${q}` : ''}`, { method: 'GET', baseUrl, token });
  return Array.isArray(data) ? data : data?.data || [];
}

/** جزئیات یک سفارش تولید کارگاه */
export async function getWoodOrder(id, baseUrl, token) {
  return request(`/wood-industry/orders/${encodeURIComponent(String(id).trim())}`, {
    method: 'GET',
    baseUrl,
    token,
  });
}

/** ثبت سفارش رسمی تولید (CreateWoodOrderDto) */
export async function createWoodOrder(payload, baseUrl, token) {
  return request('/wood-industry/orders', { method: 'POST', body: payload, baseUrl, token });
}

/** حواله‌های ورق صادرشده برای یک سفارش */
export async function listOrderSheets(orderId, baseUrl, token) {
  return request(`/wood-industry/orders/${encodeURIComponent(String(orderId).trim())}/sheets`, {
    method: 'GET',
    baseUrl,
    token,
  });
}

/** صدور و کسر واقعی ورق انبار برای سفارش تولید (IssueSheetsDto) */
export async function issueOrderSheets(orderId, payload, baseUrl, token) {
  return request(`/wood-industry/orders/${encodeURIComponent(String(orderId).trim())}/sheets`, {
    method: 'POST',
    body: payload,
    baseUrl,
    token,
  });
}

/** خواندن موجودی انبار */
export async function listInventoryStock({ warehouseId = '', search = '', page = 1, limit = 200 } = {}, baseUrl, token) {
  const qs = new URLSearchParams({
    page: String(page),
    limit: String(limit),
    warehouseId: warehouseId || '',
    search: search || '',
  });
  return request(`/inventory/stock?${qs.toString()}`, { method: 'GET', baseUrl, token });
}

/** لیست پرتی‌های مفید کارگاه */
export async function listWorkshopOffcuts({ materialType = '', status = '', barcode = '' } = {}, baseUrl, token) {
  const qs = new URLSearchParams();
  if (materialType) qs.set('materialType', materialType);
  if (status) qs.set('status', status);
  if (barcode) qs.set('barcode', barcode);
  const q = qs.toString();
  const data = await request(`/wood-industry/offcuts${q ? `?${q}` : ''}`, { method: 'GET', baseUrl, token });
  return Array.isArray(data) ? data : data?.data || [];
}

/** ثبت پرتی مفید جدید در سرور کاردو */
export async function createWorkshopOffcut(payload, baseUrl, token) {
  return request('/wood-industry/offcuts', { method: 'POST', body: payload, baseUrl, token });
}

/** رزرو اتمیک پرتی برای سفارش */
export async function claimWorkshopOffcut(id, payload, baseUrl, token) {
  return request(`/wood-industry/offcuts/${encodeURIComponent(String(id).trim())}/claim`, {
    method: 'POST',
    body: payload,
    baseUrl,
    token,
  });
}

/** مصرف قطعی پرتی برای سفارش */
export async function consumeWorkshopOffcut(id, payload, baseUrl, token) {
  return request(`/wood-industry/offcuts/${encodeURIComponent(String(id).trim())}/consume`, {
    method: 'POST',
    body: payload,
    baseUrl,
    token,
  });
}

/** چاپ مستقیم لیبل حرارتی TSPL در کاردو */
export async function printWorkshopLabelDirect(payload, baseUrl, token) {
  return request('/labels/workshop/print-direct', { method: 'POST', body: payload, baseUrl, token });
}

/** سلامت اتصال: تلاش ورود با اعتبار ذخیره‌شده */
export async function testConnection({ baseUrl, username, password }) {
  // ۱. سرور جواب می‌دهد؟
  await request('/auth/login', {
    method: 'POST',
    body: { username: username || 'x', password: password || 'x' },
    baseUrl,
    token: null,
    timeoutMs: 8000,
  }).catch((e) => {
    // 401 یعنی سرور بالاست ولی اعتبار غلط — برای تست اتصال کافی است
    if (e.status === 401) return null;
    throw e;
  });
  return { ok: true };
}

/** تولید UUID v4 معتبر (برای clientRequestId و requestId) */
export function makeUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** شناسه یکتای درخواست — جلوگیری از ساخت سند تکراری در کاردو */
export function makeIdempotencyKey() {
  return makeUuid();
}

export { KardoApiError };
