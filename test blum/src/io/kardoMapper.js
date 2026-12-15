/**
 * نگاشت داده کاردو AI → اسناد کاردو ERP (Kardo Mapper)
 *
 * ورودی: سفارشات پروژه + نتیجه نستینگ + کاتالوگ کارگاه
 * خروجی: payload آماده برای POST /purchases
 *
 * منطق کارگاهی:
 *   • متریال‌ها (ورق‌ها) → یک خط به ازای هر متریال، تعداد = ورق مصرفی نستینگ
 *   • یراق‌ها → خط به ازای هر نوع یراق، تعداد = مجموع از hardwareList قالب‌ها
 *   • نام و SKU پایدار تا اجرای دوباره کالای تکراری نسازد
 */

import {
  convertCurrencyAmount,
  currencyUnitLabel,
  normalizeCurrencyUnit,
} from '../utils/pricingEngine.js';

/** SKU پایدار و قابل‌تشخیص برای متریال */
export function materialSku(materialId) {
  return `KAI-MAT-${String(materialId).toUpperCase().replace(/[^A-Z0-9_]/g, '')}`;
}

/** SKU پایدار برای یراق */
export function hardwareSku(hardwareId) {
  return `KAI-HW-${String(hardwareId).toUpperCase().replace(/[^A-Z0-9_]/g, '')}`;
}

/**
 * جمع‌بندی متریال مصرفی از نتیجه نستینگ
 * @returns {Array<{sku, name, unit, quantity, unitPrice, materialId}>}
 */
export function buildMaterialLines(orderList = [], nestingResult = null, catalogs = null, options = {}) {
  const mats = new Map();
  const matById = new Map((catalogs?.materials || []).map((m) => [m.id, m]));
  const currencyUnit = normalizeCurrencyUnit(options?.currencyUnit || 'TOMAN');

  // ۱. اگر نتیجه نستینگ داریم: تعداد ورق‌های واقعی
  const groups = nestingResult?.groups || [];
  if (groups.length) {
    groups.forEach((g) => {
      const matId = g.materialId || g.material;
      const def = matById.get(matId);
      const sheets = g.totalNewSheets ?? g.sheets?.length ?? 0;
      if (!sheets) return;
      const sheetW = g.sheetWidth || def?.sheetWidth || 2440;
      const sheetH = g.sheetHeight || def?.sheetHeight || 1220;
      const thicknessMm = Number(g.thickness || def?.thickness || 16);
      const sheetArea = (sheetW * sheetH) / 1_000_000;
      const rawUnitPrice = Math.round((def?.pricePerSqm || 0) * sheetArea);
      mats.set(matId, {
        sku: materialSku(matId),
        name: `ورق ${def?.label || g.label || matId} — ${sheetW}×${sheetH}`,
        unit: 'ورق',
        quantity: sheets,
        unitPrice: convertCurrencyAmount(rawUnitPrice, 'TOMAN', currencyUnit),
        currencyUnit,
        materialId: matId,
        lengthMm: Math.round(sheetW),
        widthMm: Math.round(sheetH),
        thicknessMm,
        note: `${sheets} ورق × ${sheetArea.toFixed(2)} m² | مصرف پروژه`,
      });
    });
  }

  // ۲. اگر نستینگ نبود: برآورد از مساحت قطعات
  if (!mats.size) {
    const areaByMat = new Map();
    orderList.forEach((item) => {
      const qty = Math.max(1, Number(item.quantity) || 1);
      (item.parts || []).forEach((p) => {
        const matId = p.materialId || item.materialId || 'white_16';
        const pieces = (Number(p.count) || 1) * qty;
        const area = ((Number(p.length ?? p.height) || 0) * (Number(p.width) || 0) * pieces) / 1_000_000;
        areaByMat.set(matId, (areaByMat.get(matId) || 0) + area);
      });
    });
    areaByMat.forEach((area, matId) => {
      const def = matById.get(matId);
      const sheetW = def?.sheetWidth || 2440;
      const sheetH = def?.sheetHeight || 1220;
      const thicknessMm = Number(def?.thickness || 16);
      const sheetArea = (sheetW * sheetH) / 1_000_000;
      const sheets = Math.max(1, Math.ceil(area / (sheetArea * 0.8))); // ۸۰٪ راندمان فرضی
      const rawUnitPrice = Math.round((def?.pricePerSqm || 0) * sheetArea);
      mats.set(matId, {
        sku: materialSku(matId),
        name: `ورق ${def?.label || matId}`,
        unit: 'ورق',
        quantity: sheets,
        unitPrice: convertCurrencyAmount(rawUnitPrice, 'TOMAN', currencyUnit),
        currencyUnit,
        materialId: matId,
        lengthMm: Math.round(sheetW),
        widthMm: Math.round(sheetH),
        thicknessMm,
        note: `برآورد ${sheets} ورق از ${area.toFixed(2)} m² قطعات`,
      });
    });
  }

  return [...mats.values()];
}

/**
 * جمع‌بندی یراق مصرفی از سفارشات بدون دوباره‌شماری
 * @returns {Array<{sku, name, unit, quantity, unitPrice, hardwareId}>}
 */
export function buildHardwareLines(orderList = [], catalogs = null, options = {}) {
  const items = new Map();
  const hwById = new Map((catalogs?.hardware || []).map((h) => [h.id, h]));
  const currencyUnit = normalizeCurrencyUnit(options?.currencyUnit || 'TOMAN');

  orderList.forEach((item) => {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const hwList = Array.isArray(item.hardwareList) ? item.hardwareList : [];
    let hasHingeEntry = false;
    let hasSlideEntry = false;

    // مسیر جدید: hardwareList از قالب یونیت
    hwList.forEach((h) => {
      const key = h?.id || h?.code || h?.label;
      if (!key) return;
      const keyLow = String(key).toLowerCase();
      const lbl = String(h?.label || '');
      if (keyLow.includes('hinge') || lbl.includes('لولا')) hasHingeEntry = true;
      if (keyLow.includes('slide') || keyLow.includes('runner') || lbl.includes('ریل')) hasSlideEntry = true;

      const rawPrice = h.price ?? hwById.get(key)?.price ?? 0;
      const unitPrice = convertCurrencyAmount(rawPrice, 'TOMAN', currencyUnit);
      const prev = items.get(key) || {
        sku: hardwareSku(key),
        name: h.label || hwById.get(key)?.label || key,
        code: h.code || '',
        unit: h.unit || hwById.get(key)?.unit || 'عدد',
        quantity: 0,
        unitPrice,
        currencyUnit,
        hardwareId: key,
        orderTitle: item.title || '',
      };
      const perUnitQty = h.qty !== undefined && h.qty !== null ? Number(h.qty) : 1;
      prev.quantity += perUnitQty * qty;
      items.set(key, prev);
    });

    // مسیر قدیمی: فقط در صورتی که hardwareList شامل لولا یا ریل نباشد
    if (!hasHingeEntry && Number(item.totalHinges) > 0) {
      const rawPrice = hwById.get('hw_hinge')?.price ?? 48000;
      const prev = items.get('hw_hinge') || {
        sku: hardwareSku('hw_hinge'),
        name: 'لولا',
        code: '',
        unit: 'عدد',
        quantity: 0,
        unitPrice: convertCurrencyAmount(rawPrice, 'TOMAN', currencyUnit),
        currencyUnit,
        hardwareId: 'hw_hinge',
        orderTitle: item.title || '',
      };
      prev.quantity += Number(item.totalHinges);
      items.set('hw_hinge', prev);
    }
    if (!hasSlideEntry && Number(item.totalDrawers) > 0) {
      const rawPrice = hwById.get('hw_slide')?.price ?? 240000;
      const prev = items.get('hw_slide') || {
        sku: hardwareSku('hw_slide'),
        name: 'ریل پاکشو کشو',
        code: '',
        unit: 'جفت',
        quantity: 0,
        unitPrice: convertCurrencyAmount(rawPrice, 'TOMAN', currencyUnit),
        currencyUnit,
        hardwareId: 'hw_slide',
        orderTitle: item.title || '',
      };
      prev.quantity += Number(item.totalDrawers);
      items.set('hw_slide', prev);
    }
  });

  return [...items.values()].filter((x) => x.quantity > 0);
}

/**
 * ساخت ردیف‌های حواله مصرف ورق برای endpoint واقعی POST /wood-industry/orders/:id/sheets
 */
export function buildSheetIssueLines({
  orderList = [],
  nestingResult = null,
  catalogs = null,
  stockRows = [],
} = {}) {
  const materialLines = buildMaterialLines(orderList, nestingResult, catalogs);
  const normSku = (s) => String(s || '').toUpperCase().replace(/_/g, '');
  const inStockRows = (stockRows || []).filter((r) => Number(r?.quantity ?? r?.qty ?? 0) > 0);
  return materialLines.map((line) => {
    const exactMatch = inStockRows.find((r) => {
      const rSku = String(r?.product?.sku || r?.sku || '').toUpperCase();
      return rSku === line.sku || (r.materialId && r.materialId === line.materialId);
    });
    const normalizedMatch = !exactMatch
      ? inStockRows.find((r) => normSku(r?.product?.sku || r?.sku) === normSku(line.sku))
      : null;
    const matchedStock = exactMatch || normalizedMatch || null;
    return {
      materialId: line.materialId,
      sku: line.sku,
      name: line.name,
      quantity: Math.max(1, Math.round(Number(line.quantity) || 1)),
      lengthMm: Math.max(1, Math.round(Number(line.lengthMm) || 2440)),
      widthMm: Math.max(1, Math.round(Number(line.widthMm) || 1220)),
      thicknessMm: Math.max(1, Number(line.thicknessMm) || 16),
      productId: matchedStock?.product?.id || matchedStock?.productId || null,
      locationId: matchedStock?.location?.id || matchedStock?.locationId || null,
      locationName: matchedStock?.location?.name || matchedStock?.locationName || null,
      availableQuantity: matchedStock ? Number(matchedStock.quantity ?? matchedStock.qty) || 0 : null,
      note: line.note,
    };
  });
}

/**
 * ساخت payload کامل سند خرید کاردو
 * @param {object} params { orderList, nestingResult, catalogs, settings }
 */
export function buildPurchasePayload({ orderList = [], nestingResult = null, catalogs = null, settings = {}, currencyUnit = 'TOMAN' }) {
  const unit = normalizeCurrencyUnit(currencyUnit || settings?.currencyUnit || 'TOMAN');
  const materialLines = buildMaterialLines(orderList, nestingResult, catalogs, { currencyUnit: unit });
  const hardwareLines = buildHardwareLines(orderList, catalogs, { currencyUnit: unit });
  const all = [...materialLines, ...hardwareLines];

  const projectTitles = orderList.map((o) => o.title).slice(0, 3).join('، ');
  const unitCount = orderList.reduce((a, o) => a + (o.quantity || 1), 0);

  return {
    currencyUnit: unit,
    // شناسه یکتا برای جلوگیری از تکرار
    idempotencyKey: settings.idempotencyKey || '',
    warehouseId: settings.warehouseId || '',
    supplierId: settings.supplierId || '',
    invoiceDate: new Date().toISOString(),
    note: `مصرف متریال پروژه کاردو AI — ${unitCount} یونیت (${projectTitles}${orderList.length > 3 ? '…' : ''})`,
    lines: all.map((l) => ({
      sku: l.sku,
      name: l.name,
      unit: l.unit,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      note: l.note || '',
    })),
    summary: {
      materialCount: materialLines.length,
      hardwareCount: hardwareLines.length,
      totalLines: all.length,
      totalAmount: all.reduce((a, l) => a + l.quantity * l.unitPrice, 0),
      unitCount,
      currencyUnit: unit,
    },
  };
}

/**
 * تبدیل خطوط mapper به قرارداد واقعی POST /purchases کاردو
 * (کاردو productId می‌خواهد، نه sku — پس این تابع بعد از ensureProducts استفاده می‌شود)
 */
export function toKardoPurchaseBody(payload, productIdBySku, extra = {}) {
  return {
    idempotencyKey: payload.idempotencyKey,
    warehouseId: payload.warehouseId,
    supplierId: payload.supplierId || extra.supplierId,
    invoiceDate: payload.invoiceDate,
    note: payload.note,
    confirmPriceWarnings: true,
    lines: payload.lines
      .filter((l) => productIdBySku[l.sku])
      .map((l) => ({
        productId: productIdBySku[l.sku],
        quantity: l.quantity,
        unitPrice: l.unitPrice,
      })),
  };
}

/** پیش‌نمایش متنی برای UI — بدون تماس با شبکه */
export function describePayload(payload, currencyUnit = null) {
  if (!payload) return '';
  const { summary } = payload;
  const unit = normalizeCurrencyUnit(currencyUnit || payload.currencyUnit || summary?.currencyUnit || 'TOMAN');
  const money = (n) => Number(n || 0).toLocaleString('fa-IR');
  return [
    `${summary.totalLines} خط (${summary.materialCount} متریال + ${summary.hardwareCount} یراق)`,
    `مبلغ تخمینی: ${money(summary.totalAmount)} ${currencyUnitLabel(unit)}`,
    `برای ${summary.unitCount} یونیت`,
  ].join(' | ');
}
