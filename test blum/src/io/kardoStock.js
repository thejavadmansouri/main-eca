/**
 * پل موجودی ورق از انبار کاردو (ERP Sheet Stock Bridge)
 *
 * سناریو: به‌جای ورق مجازی، ورق‌های واقعی انبار کاردو وارد استخر نستینگ
 * می‌شوند تا چیدمان روی موجودی واقعی انجام شود.
 *
 * قرارداد با کاردو (همه واقعی، بدون endpoint ساخته‌شده):
 *   GET /inventory/stock?warehouseId=&search=&page=&limit=
 *     → { data: [{ id, quantity, product: { sku, name, unit }, location: { name, warehouse } }], meta }
 *
 * قرارداد SKU ورق (طبق io/kardoMapper.js):
 *   KAI-MAT-<MATERIALID>   مثلاً KAI-MAT-WHITE_16
 *
 * ورق‌های واردشده به‌صورت قطعه‌به‌قطعه (یکی به ازای هر عدد موجودی) با شناسهٔ
 * پایدار `erp-<rowId>-<n>` در انبار محلی نستینگ ذخیره می‌شوند تا:
 *   ۱. موتور نستینگ بدون هیچ تغییری آن‌ها را مصرف کند
 *   ۲. بعد از نستینگ، مصرف/باقی‌مانده قابل گزارش به سند خرید کاردو باشد
 */

import { request, loadSettings, loadToken, listWarehouses } from './kardoApi.js';
import { MATERIALS_CATALOG } from '../utils/materialsConfig.js';

export const SHEET_SKU_PREFIX = 'KAI-MAT-';
export const ERP_ENTRY_PREFIX = 'erp-';

export function isSheetSku(sku) {
  return String(sku || '').toUpperCase().startsWith(SHEET_SKU_PREFIX);
}

/** KAI-MAT-WHITE_16 (یا KAI-MAT-WHITE16) → 'white_16' */
export function materialIdFromSku(sku) {
  const clean = String(sku || '').toUpperCase();
  if (!clean.startsWith(SHEET_SKU_PREFIX)) return null;
  const rest = clean.slice(SHEET_SKU_PREFIX.length).toLowerCase();
  if (!rest) return null;
  if (MATERIALS_CATALOG[rest]) return rest;
  const withUnderscore = rest.replace(/^([a-z]+)(\d+)$/, '$1_$2');
  if (withUnderscore !== rest && MATERIALS_CATALOG[withUnderscore]) return withUnderscore;
  return rest;
}

function materialSpec(materialId, overrides = null) {
  const cat = overrides && typeof overrides === 'object' ? overrides : null;
  return (
    (cat && cat[materialId]) ||
    MATERIALS_CATALOG[materialId] ||
    null
  );
}

/**
 * تبدیل ردیف‌های موجودی کاردو به قطعات استخر نستینگ
 * @param {Array} rows  خروجی /inventory/stock (فیلترشده به ورق‌ها)
 * @param {object} opts { catalogMaterials, baseUrl }
 * @returns {{ entries: Array, skipped: Array<{reason, row}>, rows: Array }}
 */
export function stockRowsToSheetPool(rows = [], opts = {}) {
  const entries = [];
  const skipped = [];
  const cleanRows = [];
  const trimMm = Math.max(0, Math.min(50, Number(opts.trimMm) || 0));

  (rows || []).forEach((row) => {
    const sku = row?.product?.sku;
    const materialId = materialIdFromSku(sku);
    if (!materialId) {
      skipped.push({ reason: 'SKU ورق نیست', row });
      return;
    }
    const spec = materialSpec(materialId, opts.catalogMaterials);
    if (!spec || !spec.sheetWidth || !spec.sheetHeight) {
      skipped.push({ reason: 'متریال ورق در کاتالوگ نستینگ نیست', row });
      return;
    }
    const qty = Math.max(0, Math.floor(Number(row.quantity) || 0));
    if (qty === 0) {
      skipped.push({ reason: 'موجودی صفر', row });
      return;
    }

    const resolvedLocationId = row.location?.id ?? row.locationId ?? null;
    const resolvedLocationName = row.location?.name ?? row.locationName ?? null;
    const resolvedWarehouseId = row.location?.warehouse?.id ?? row.warehouseId ?? null;
    const resolvedWarehouseName = row.location?.warehouse?.name ?? row.warehouseName ?? null;

    cleanRows.push({
      id: row.id,
      rowId: row.id,
      productId: row.product?.id || row.productId || null,
      sku,
      productName: row.product?.name || sku,
      materialId,
      materialLabel: spec.label,
      sheetWidth: spec.sheetWidth,
      sheetHeight: spec.sheetHeight,
      thicknessMm: spec.thickness || 16,
      quantity: qty,
      locationId: resolvedLocationId,
      locationName: resolvedLocationName,
      warehouseId: resolvedWarehouseId,
      warehouseName: resolvedWarehouseName,
    });

    for (let i = 1; i <= qty; i++) {
      entries.push({
        id: `${ERP_ENTRY_PREFIX}${row.id}-${i}`,
        width: Math.round(spec.sheetWidth - trimMm * 2),
        height: Math.round(spec.sheetHeight - trimMm * 2),
        materialId,
        thicknessMm: spec.thickness || 16,
        sourceLabel: `ورق ERP — ${spec.label} (${row.product?.name || sku})`,
        createdAt: new Date().toLocaleDateString('fa-IR'),
        erp: {
          rowId: row.id,
          productId: row.product?.id || row.productId || null,
          sku,
          productName: row.product?.name || sku,
          locationId: resolvedLocationId,
          locationName: resolvedLocationName,
          warehouseId: resolvedWarehouseId,
          warehouseName: resolvedWarehouseName,
        },
      });
    }
  });

  return { entries, skipped, rows: cleanRows };
}

/** جداسازی قطعات ERP از بقیهٔ انبار محلی (برای نمایش و پاک‌سازی) */
export function getErpEntries(allOffcuts = []) {
  return (allOffcuts || []).filter(
    (item) => String(item?.id || '').startsWith(ERP_ENTRY_PREFIX),
  );
}

/** ادغام بدون تکرار: قطعه‌ای که قبلاً از همان ردیف ERP وارد شده، دوباره وارد نمی‌شود */
export function mergeErpEntriesIntoInventory(entries = [], existing = null) {
  const current = Array.isArray(existing) ? existing : readInventorySafe();
  const existingIds = new Set(current.map((item) => item.id));
  const fresh = (entries || []).filter((e) => e.id && !existingIds.has(e.id));
  return { merged: [...fresh, ...current], added: fresh.length, skippedDuplicates: entries.length - fresh.length };
}

function readInventorySafe() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    return JSON.parse(window.localStorage.getItem('cabinet_studio_offcuts')) || [];
  } catch {
    return [];
  }
}

/**
 * خواندن موجودی ورق از کاردو — فقط endpoint واقعی /inventory/stock
 * @param {object} opts { baseUrl?, token?, warehouseId?, search? }
 */
export async function fetchSheetStock(opts = {}) {
  const settings = loadSettings();
  const baseUrl = opts.baseUrl || settings.baseUrl;
  const token = opts.token ?? loadToken();
  const warehouseId = opts.warehouseId ?? settings.warehouseId;
  const search = opts.search ?? SHEET_SKU_PREFIX;

  const data = await request(
    `/inventory/stock?page=1&limit=200&warehouseId=${encodeURIComponent(
      warehouseId || '',
    )}&search=${encodeURIComponent(search)}`,
    { baseUrl, token, method: 'GET' },
  );

  const rows = Array.isArray(data?.data) ? data.data : [];
  return { rows, meta: data?.meta || null, baseUrl };
}

/** فهرست انبارها برای انتخاب مقصد (reuse کلاینت موجود) */
export function fetchWarehouseOptions(baseUrl = null) {
  return listWarehouses(baseUrl || loadSettings().baseUrl);
}
