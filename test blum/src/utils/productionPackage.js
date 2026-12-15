/**
 * مولد پکیج تولید (Production Package Generator)
 *
 * خروجی: یک فایل JSON شامل تمام داده‌های مورد نیاز کارگاه:
 *   - سفارش‌ها و قطعات (Cut List)
 *   - مسیر تولید هر قطعه (Routing) — از productionRoute ذخیره‌شده در هر قطعه
 *   - یراق‌آلات و ملزومات
 *   - وضعیت فعلی ایستگاه‌ها (اگر از قبل علامت خورده باشند)
 *
 * این فایل مستقل از کاردو است — کارگاه می‌تواند آفلاین از آن استفاده کند.
 * اگر سفارش در کاردو ثبت شده باشد، وضعیت آن هم قابل استعلام است.
 *
 * عمداً از routingEngine.js import نمی‌کند (که وابستگی به Vite/JSX دارد) —
 * به‌جایش از productionRoute ذخیره‌شده روی هر قطعه در unitTemplateEngine استفاده می‌کند.
 */

export const PACKAGE_SCHEMA = 'kardo.production.v1';
export const PACKAGE_VERSION = 1;

/**
 * ساخت پکیج کامل تولید
 * @param {object} store وضعیت کامل store (get() از zustand)
 */
export function buildProductionPackage(store) {
  const { orderList, cutPartsStatus, stationPartsStatus, wallUnits, roomConfig } = store;

  // ردیف‌های تولید — از productionRoute ذخیره‌شده روی هر قطعه
  const productionRows = [];
  (orderList || []).forEach((orderItem) => {
    const qty = Math.max(1, orderItem.quantity || 1);
    (orderItem.parts || []).forEach((part, partIndex) => {
      const partQty = Math.max(1, part.count || 1) * qty;
      const partKey = part.id || `${orderItem.id}__${part.name || 'part'}__${partIndex}`;
      const route = part.productionRoute || [];
      const activeStations = route.filter((st) => st.active).map((st) => st.id);

      const stationDone = {};
      activeStations.forEach((sid) => {
        stationDone[sid] =
          sid === 'cut'
            ? Boolean(cutPartsStatus?.[partKey]?.isCut || cutPartsStatus?.[part.id]?.isCut)
            : Boolean(stationPartsStatus?.[partKey]?.[sid] || stationPartsStatus?.[part.id]?.[sid]);
      });

      productionRows.push({
        partKey,
        partName: part.name || '',
        orderTitle: orderItem.title || '',
        orderItemId: orderItem.id,
        quantity: partQty,
        dimensions: {
          lengthMm: Math.round(part.length || 0),
          widthMm: Math.round(part.width || 0),
          thicknessMm: Math.round(part.thickness || 0),
        },
        materialId: part.materialId || '',
        material: part.material || '',
        grainDirection: part.grainDirection || 'vertical',
        edges: part.edges || {},
        holes: (part.holes || []).length,
        grooves: (part.grooves || []).length,
        isCnc: Boolean(part.isCnc),
        route: activeStations,
        routeDetails: route.filter((r) => r.active).map((r) => ({
          stationId: r.stationId || r.code || '',
          code: r.code || '',
          title: r.title || '',
        })),
        stationDone,
        barcode: part.barcode || null,
        notes: part.notes || null,
      });
    });
  });

  // خلاصهٔ ایستگاه‌ها — از productionSummary هر سفارش
  const stationMap = new Map();
  (orderList || []).forEach((item) => {
    (item.productionSummary || []).forEach((st) => {
      const prev = stationMap.get(st.id) || { id: st.id, code: st.code || '', title: st.title, totalParts: 0 };
      prev.totalParts += st.partsCount || 0;
      stationMap.set(st.id, prev);
    });
  });

  // وضعیت هر ایستگاه از stationPartsStatus/cutPartsStatus
  stationMap.forEach((st) => {
    let done = 0;
    productionRows.forEach((row) => {
      if (row.route.includes(st.id) && row.stationDone[st.id]) {
        done += row.quantity;
      }
    });
    st.doneParts = done;
    st.percent = st.totalParts > 0 ? Math.round((done / st.totalParts) * 100) : 0;
  });

  const stationSummary = [...stationMap.values()];

  // موجودی ورق از انبار محلی (شامل ورق‌های ERP)
  let offcutPool = [];
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      offcutPool = JSON.parse(window.localStorage.getItem('cabinet_studio_offcuts') || '[]');
    }
  } catch {
    // بی‌صدا
  }

  // نستینگ (اگر محاسبه شده باشد)
  const nestingResult = store.nestingResult || null;
  const nestingSummary = nestingResult?.groups
    ? {
        groups: nestingResult.groups.map((g) => ({
          materialId: g.materialId,
          materialLabel: g.label || g.materialId,
          totalSheets: g.sheets?.length ?? 0,
          totalParts: g.totalPartsCount ?? 0,
          efficiency: g.efficiency || 0,
          sheets: (g.sheets || []).map((sheet) => ({
            sheetNumber: sheet.sheetNumber,
            isOffcut: Boolean(sheet.isOffcut),
            sheetWidth: sheet.width,
            sheetHeight: sheet.height,
            parts: (sheet.parts || []).map((p) => ({
              name: p.name,
              x: Math.round(p.x),
              y: Math.round(p.y),
              width: Math.round(p.width),
              height: Math.round(p.height),
              rotated: Boolean(p.rotated),
            })),
            offcuts: (sheet.offcuts || []).map((o) => ({
              x: Math.round(o.x),
              y: Math.round(o.y),
              width: Math.round(o.width),
              height: Math.round(o.height),
            })),
          })),
        })),
      }
    : null;

  return {
    schema: PACKAGE_SCHEMA,
    version: PACKAGE_VERSION,
    generatedAt: new Date().toISOString(),
    source: 'Kardo AI (Test Blum)',
    counts: {
      orders: (orderList || []).length,
      wallUnits: (wallUnits || []).length,
      productionParts: productionRows.length,
      stations: stationSummary.length,
      offcutPool: offcutPool.length,
    },
    room: roomConfig,
    stationSummary,
    productionRows,
    orderItems: orderList,
    hardwareAndAccessories: buildAggregatedBom(orderList),
    nestingSummary,
    offcutPool,
  };
}

/** جمع‌بندی BOM یراق + ملزومات از همهٔ سفارش‌ها */
function buildAggregatedBom(orderList = []) {
  const hw = new Map();
  const acc = new Map();
  (orderList || []).forEach((item) => {
    const qty = item.quantity || 1;
    (item.hardwareList || []).forEach((h) => {
      const prev = hw.get(h.id) || { id: h.id, label: h.label, unit: h.unit || 'عدد', qty: 0 };
      prev.qty += (h.qty || 0) * qty;
      hw.set(h.id, prev);
    });
    (item.accessoriesList || []).forEach((a) => {
      const prev = acc.get(a.name) || { name: a.name, unit: a.unit || 'عدد', qty: 0 };
      prev.qty += (a.qty || 0) * qty;
      acc.set(a.name, prev);
    });
  });
  return {
    hardware: [...hw.values()],
    accessories: [...acc.values()],
  };
}

export function summarizeNestingResultForPersist(nestingResult) {
  if (!nestingResult || typeof nestingResult !== 'object') return null;
  const compactSheet = (sheet) => ({
    sheetNumber: sheet.sheetNumber,
    isOffcut: Boolean(sheet.isOffcut),
    ...(sheet.offcutId ? { offcutId: sheet.offcutId } : {}),
    width: Math.round(Number(sheet.width) || 0),
    height: Math.round(Number(sheet.height) || 0),
    efficiency: Number(sheet.efficiency) || 0,
    usedAreaM2: sheet.usedAreaM2 ?? null,
    parts: Array.isArray(sheet.parts)
      ? sheet.parts.map((p) => ({
          id: p.id || null,
          ...(p.partId ? { partId: p.partId } : {}),
          ...(p.baseId ? { baseId: p.baseId } : {}),
          ...(Number(p.pieceIndex) > 0 ? { pieceIndex: Number(p.pieceIndex) } : {}),
          name: p.name || '',
          x: Math.round(Number(p.x) || 0),
          y: Math.round(Number(p.y) || 0),
          width: Math.round(Number(p.width) || 0),
          height: Math.round(Number(p.height) || 0),
          ...(Number(p.finishedWidth) > 0 ? { finishedWidth: Math.round(Number(p.finishedWidth)) } : {}),
          ...(Number(p.finishedHeight) > 0 ? { finishedHeight: Math.round(Number(p.finishedHeight)) } : {}),
          rotated: Boolean(p.rotated),
          materialId: p.materialId || null,
          ...(p.edges !== undefined ? { edges: p.edges } : {}),
          ...(Array.isArray(p.workflow) ? { workflow: p.workflow } : {}),
          ...(Array.isArray(p.canonicalStationCodes) ? { canonicalStationCodes: p.canonicalStationCodes } : {}),
          ...(p.isDoor !== undefined ? { isDoor: Boolean(p.isDoor) } : {}),
          ...(p.isCnc !== undefined ? { isCnc: Boolean(p.isCnc) } : {}),
          ...(Array.isArray(p.cncReasons) ? { cncReasons: p.cncReasons } : {}),
        }))
      : [],
    offcuts: Array.isArray(sheet.offcuts)
      ? sheet.offcuts.map((o) => ({
          code: o.code || null,
          x: Math.round(Number(o.x) || 0),
          y: Math.round(Number(o.y) || 0),
          width: Math.round(Number(o.width) || 0),
          height: Math.round(Number(o.height) || 0),
        }))
      : [],
  });

  if (Array.isArray(nestingResult.groups)) {
    return {
      source: nestingResult.source || 'all',
      ...(nestingResult.lockedAt ? { lockedAt: nestingResult.lockedAt } : {}),
      ...(nestingResult.sawState ? { sawState: { ...nestingResult.sawState } } : {}),
      grandTotalSheets: Number(nestingResult.grandTotalSheets) || 0,
      grandTotalOffcutsUsed: Number(nestingResult.grandTotalOffcutsUsed) || 0,
      grandTotalNewOffcuts: Number(nestingResult.grandTotalNewOffcuts) || 0,
      grandTotalParts: Number(nestingResult.grandTotalParts) || 0,
      groups: nestingResult.groups.map((g) => ({
        materialId: g.materialId,
        label: g.label || g.materialId,
        thickness: g.thickness || 16,
        sheetSize: g.sheetSize || `${g.sheetWidth || 2440} × ${g.sheetHeight || 1220}`,
        sheetWidth: g.sheetWidth || 2440,
        sheetHeight: g.sheetHeight || 1220,
        partsCount: g.partsCount || 0,
        totalSheets: g.totalSheets ?? g.sheets?.length ?? 0,
        totalNewSheets: g.totalNewSheets ?? g.sheets?.length ?? 0,
        totalUsedOffcuts: g.totalUsedOffcuts || 0,
        overallEfficiency: g.overallEfficiency || 0,
        consumedOffcutIds: Array.isArray(g.consumedOffcutIds) ? g.consumedOffcutIds : [],
        sheets: Array.isArray(g.sheets) ? g.sheets.map(compactSheet) : [],
      })),
    };
  }

  if (Array.isArray(nestingResult.sheets)) {
    return {
      source: nestingResult.source || 'current',
      ...(nestingResult.lockedAt ? { lockedAt: nestingResult.lockedAt } : {}),
      ...(nestingResult.sawState ? { sawState: { ...nestingResult.sawState } } : {}),
      totalSheets: nestingResult.totalSheets ?? nestingResult.sheets.length,
      totalNewSheets: nestingResult.totalNewSheets ?? nestingResult.sheets.length,
      overallEfficiency: nestingResult.overallEfficiency || 0,
      sheets: nestingResult.sheets.map(compactSheet),
    };
  }

  return null;
}

/**
 * استعلام وضعیت سفارش از کاردو — پشتیبانی از سفارش رسمی تولید (/wood-industry/orders) و کد مهمان
 */
export async function queryKardoOrderStatus(code, baseUrl, opts = {}) {
  if (typeof window === 'undefined' && !opts.allowNode) {
    throw new Error('استعلام از کاردو فقط در مرورگر ممکن است.');
  }
  const { fetchOrderStatusFromKardo } = await import('./kardoApiBridge.js');
  return fetchOrderStatusFromKardo(code, { baseUrl, ...opts });
}
