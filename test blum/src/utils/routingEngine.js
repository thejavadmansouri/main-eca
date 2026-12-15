/**
 * موتور نقشه تولید سفارش (Order Production Map Engine)
 *
 * لایه‌ی بالای workflowGenerator موجود: همان resolvePartProfile/generateProductionRoute
 * را بازاستفاده می‌کند اما خروجی را به سطح «سفارش» می‌برد:
 *   ۱. ماتریس قطعه × ایستگاه (چه قطعه‌ای کجای زنجیره تولید است)
 *   ۲. برگه هر ایستگاه (Station Sheet): کدام قطعات، چه کاری، چه جزئیات مهندسی
 *   ۳. درصد پیشرفت هر ایستگاه برای کانبان ProductionBoard
 *
 * ایستگاه‌ها از کاتالوگ قابل‌ویرایش کارگاه می‌آیند (catalogDefaults.DEFAULT_STATIONS)
 * اما کلیدها (cut/banding/cnc/sanding/primer/paint/vacuum/assembly) ثابت می‌مانند تا
 * با workflowGenerator سازگار باشند.
 */

import {
  generateProductionRoute,
  resolvePartProfile,
  mapRouteToCanonicalStationCodes,
} from './workflowGenerator.js';
import { DEFAULT_STATIONS } from './catalogDefaults.js';

/**
 * نگاشت شناسه‌های قدیمی موتور workflowGenerator به ایستگاه‌های کاتالوگ —
 * تا ستون‌های ماتریس تولید یکپارچه باشند.
 */
const LEGACY_STATION_MAP = {
  veneer_press: 'veneer_press',
  pvc_edge: 'banding',
  pvc: 'banding',
  sand_rough: 'sanding',
  sand_fine: 'sanding',
  sand_wood: 'sanding',
  sand_arch: 'sanding',
  vacuum_glue: 'glue',
  glue: 'glue',
  sealer_killer: 'primer',
  membrane_press: 'vacuum',
  bend_press: 'vacuum',
  paint_final: 'paint',
  glass_fit: 'glass',
  alu_frame_assembly: 'glass',
  miter_45: 'cnc', // فارسی‌بر زیرمجموعه ماشین‌کاری CNC
  cnc_kerf: 'cnc', // شیارکشی پشت ورق برای خم‌کاری زیرمجموعه CNC
  qc_assembly: 'assembly',
  qc: 'assembly',
};

const mapStationId = (sid) => LEGACY_STATION_MAP[sid] || sid;

/**
 * پیمایش همه قطعات سفارش به شکل یکنواخت —
 * هر آیتم orderList آرایه parts دارد؛ اگر خالی بود خود آیتم یک قطعه در نظر گرفته می‌شود.
 */
export function iterateOrderParts(orderList = []) {
  const flat = [];
  orderList.forEach((item) => {
    const parts = Array.isArray(item.parts) && item.parts.length ? item.parts : [item];
    parts.forEach((part, pIdx) => {
      flat.push({
        orderItem: item,
        orderItemId: item.id,
        orderTitle: item.title,
        part: { ...part, orderItemId: item.id, orderId: item.id },
        partIndex: pIdx,
        quantity: part.count || 1,
      });
    });
  });
  return flat;
}

/**
 * تولید مسیر کامل تولید یک قطعه با احترام به:
 *   ۱. ویرایش دستی کاربر (customStationsOverride در workflowGenerator)
 *   ۲. پرداخت قطعه از کاتالوگ پرداخت‌ها (finishId → routeStations)
 *   ۳. رول پیش‌فرض feature-driven خود workflowGenerator
 *
 * خروجی: آرایه ایستگاه‌ها به شکل {stationId, label, color, note, details}
 */
export function getPartRoute(rawPart, catalogs = null) {
  // مسیر پایه از موتور موجود
  const baseRoute = generateProductionRoute(rawPart);
  const profile = resolvePartProfile(rawPart);

  // اگر کاربر پرداخت کاتالوگی انتخاب کرده و فیلدهای خام نداشته، زنجیره پرداخت را اعمال می‌کنیم
  const finishId = rawPart.finishId;
  const finishes = catalogs?.finishes || [];
  const finishDef = finishId && finishes.find((f) => f.id === finishId);

  let stationIds = baseRoute.map((st) => st.id);

  if (finishDef && Array.isArray(finishDef.routeStations) && !rawPart.customStationsOverride) {
    // ادغام: برش همیشه اول، مونتاژ همیشه آخر، وسط = زنجیره پرداخت کاتالوگ (با احترام قطعی به قوانین مهندسی قطعه)
    const isBackPanel = profile.role === 'back_panel' || profile.material === 'hdf_back';
    const allowBanding = !isBackPanel && !profile.skipPvc && (profile.features?.pvcEdgesCount || 0) > 0;
    const allowCnc = Boolean(profile.features?.hasCNC);
    const middle = isBackPanel
      ? []
      : finishDef.routeStations.filter((sid) => {
          if (sid === 'cut' || sid === 'assembly') return false;
          if (sid === 'banding' && !allowBanding) return false;
          if (sid === 'cnc' && !allowCnc) return false;
          return true;
        });
    // ایستگاه‌های اجباری خود قطعه (مثلاً CNC برای درب طرح‌دار، پرس روکش، شیشه) نباید گم شوند
    const required = baseRoute
      .map((st) => mapStationId(st.id))
      .filter((sid) => {
        if (sid === 'banding') return allowBanding;
        if (sid === 'cnc') return allowCnc;
        if (isBackPanel) return false;
        return sid === 'vacuum' || sid === 'glue' || sid === 'veneer_press' || sid === 'glass';
      });
    const merged = [...new Set([...middle, ...required])];
    // ترتیب منطقی کارگاهی: پرس روکش → نوار → CNC → سنباده → چسب → وکیوم → پرایمر → رنگ → شیشه
    const ORDER = ['veneer_press', 'banding', 'cnc', 'sanding', 'glue', 'vacuum', 'primer', 'paint', 'glass'];
    merged.sort((a, b) => {
      const ia = ORDER.indexOf(a), ib = ORDER.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    stationIds = ['cut', ...merged, 'assembly'];
  }

  // تبدیل به ایستگاه‌های کاتالوگ — شناسه‌های قدیمی اول نگاشت می‌شوند
  const stations = catalogs?.stations?.length ? catalogs.stations : DEFAULT_STATIONS;
  const route = stationIds
    .map((sid0) => {
      const sid = mapStationId(sid0);
      const def = stations.find((s) => s.id === sid) ||
        { id: sid, label: sid, color: '#94a3b8', note: '' };
      const baseStep = baseRoute.find((st) => mapStationId(st.id) === sid);
      return {
        stationId: sid,
        label: def.label,
        color: def.color,
        note: baseStep?.description || def.note || '',
        done: baseStep?.done || false,
      };
    })
    .filter(Boolean)
    // حذف تکراری‌ها (مثلاً سنباده زبر و نرم هر دو به ایستگاه سندینگ نگاشت می‌شوند)
    .filter((st, idx, arr) => arr.findIndex((x) => x.stationId === st.stationId) === idx);

  const canonicalStationCodes = mapRouteToCanonicalStationCodes(route);
  const cncReasons = profile.cncReasons || [];
  // جزئیات مهندسی برای ایستگاه‌های کلیدی (در برگه‌های چاپی استفاده می‌شود)
  const details = buildPartDetails(rawPart, profile, canonicalStationCodes);
  return {
    route,
    details,
    profile,
    finishDef,
    hasCNC: Boolean(profile.features?.hasCNC),
    cncReasons,
    canonicalStationCodes,
  };
}

/** جزئیات مهندسی هر قطعه برای برگه ایستگاه‌ها */
export function buildPartDetails(rawPart, profile = null, canonicalStationCodes = null) {
  const p = profile || resolvePartProfile(rawPart);
  const length = Number(rawPart.length ?? rawPart.height ?? 0);
  const width = Number(rawPart.width ?? 0);
  const perimeterM = (2 * (length + width)) / 1000;

  return {
    dimensions: `${length}×${width}×${rawPart.thickness || 18} میلی‌متر`,
    areaM2: ((length * width) / 1_000_000).toFixed(3),
    pvcEdgesCount: p.features.pvcEdgesCount || 0,
    pvcMeters: p.features.pvcEdgesCount ? Number((perimeterM * (p.features.pvcEdgesCount / 4)).toFixed(2)) : 0,
    pvc2mm: Boolean(rawPart.pvc2mm),
    hasHingeDrill: p.features.hasHingeDrill || false,
    hasCNC: p.features.hasCNC || false,
    cncType: p.features.cncType || null,
    cncReasons: p.cncReasons || [],
    canonicalStationCodes: canonicalStationCodes || mapRouteToCanonicalStationCodes(generateProductionRoute(rawPart)),
    hasMiter45: p.features.hasMiter45 || false,
    hasBackGroove: p.features.hasBackGroove || false,
    // مشخصات نوار و سوراخ/شیار صریح (از مدل قطعه جدید یا مقادیر پیش‌فرض)
    edges: rawPart.edges || [],
    holes: rawPart.holes || [],
    grooves: rawPart.grooves || [],
    finishId: rawPart.finishId || null,
  };
}

/**
 * نقشه تولید کامل سفارش: ماتریس قطعه × ایستگاه + آمار هر ایستگاه
 *
 * خروجی:
 * {
 *   stations: [...کاتالوگ فعال],
 *   rows: [{ part, orderTitle, quantity, route: [stationId...], details }],
 *   stationStats: { [stationId]: { total, done, percent } },
 *   completionPercent: عدد کلی سفارش
 * }
 */
export function generateOrderProductionMap(orderList = [], state = {}, catalogs = null) {
  const stations = (catalogs?.stations?.length ? catalogs.stations : DEFAULT_STATIONS).filter((s) => s.active);
  const cutStatus = state.cutPartsStatus || {};
  const stationStatus = state.stationPartsStatus || {};
  const rows = [];

  iterateOrderParts(orderList).forEach(({ orderItem, part, quantity, partIndex }) => {
    const key = part.id || `${orderItem.id}__${part.name || 'part'}__${partIndex}`;
    const { route, details, profile } = getPartRoute(part, catalogs);
    rows.push({
      partKey: key,
      part: { ...part, id: part.id || key },
      orderTitle: orderItem.title,
      orderItemId: orderItem.id,
      quantity,
      route: route.map((r) => r.stationId),
      routeFull: route,
      details,
      profile,
    });
  });

  // آمار پیشرفت هر ایستگاه — «برش» از cutPartsStatus و بقیه ایستگاه‌ها از stationPartsStatus می‌خوانند
  const stationStats = {};
  stations.forEach((st) => {
    stationStats[st.id] = { total: 0, done: 0, percent: 0 };
  });

  rows.forEach((row) => {
    row.route.forEach((sid) => {
      if (!stationStats[sid]) return;
      stationStats[sid].total += row.quantity;
      const isDone =
        sid === 'cut'
          ? Boolean(cutStatus[row.partKey]?.isCut || cutStatus[row.part.id]?.isCut || cutStatus[row.part.name]?.isCut)
          : Boolean(stationStatus[row.partKey]?.[sid] || stationStatus[row.part.name]?.[sid] || row.part.stationDone?.[sid]);
      if (isDone) stationStats[sid].done += row.quantity;
    });
  });

  Object.keys(stationStats).forEach((sid) => {
    const st = stationStats[sid];
    st.percent = st.total ? Math.round((st.done / st.total) * 100) : 0;
  });

  // درصد پیشرفت کل = میانگین وزنی ایستگاه‌ها
  const totalUnits = Object.values(stationStats).reduce((a, s) => a + s.total, 0) || 0;
  const doneUnits = Object.values(stationStats).reduce((a, s) => a + s.done, 0) || 0;
  const completionPercent = totalUnits ? Math.round((doneUnits / totalUnits) * 100) : 0;

  return { stations, rows, stationStats, completionPercent };
}

/**
 * برگه ایستگاه: فقط قطعاتی که از این ایستگاه عبور می‌کنند + جزئیات کار در آن ایستگاه
 * خروجی مستقیم داده‌ی صفحه چاپ Station Sheet است.
 */
export function buildStationSheet(stationId, productionMap) {
  const station = productionMap.stations.find((s) => s.id === stationId);
  if (!station) return null;

  const jobs = [];
  productionMap.rows.forEach((row) => {
    if (!row.route.includes(stationId)) return;
    const d = row.details;
    let taskNote = station.note;

    if (stationId === 'cut') {
      taskNote = `برش ${row.quantity} عدد — ابعاد نهایی ${d.dimensions}`;
    } else if (stationId === 'banding') {
      const edgeText = d.edges.length
        ? d.edges.map((e) => `ضلع ${sideLabel(e.side)} (${e.bandLabel || ''})`).join('، ')
        : `${d.pvcEdgesCount} لبه${d.pvc2mm ? ' — نوار ۲ میل' : ''}`;
      taskNote = `نوار PVC روی ${edgeText} — طول تقریبی ${d.pvcMeters} متر${d.pvc2mm ? ' (۲ میل)' : ' (۱ میل)'}`;
    } else if (stationId === 'cnc') {
      const holeText = d.holes.length
        ? `${d.holes.length} سوراخ (${d.holes.map((h) => `⌀${h.d}/${h.depth || 'عبور'}`).join('، ')})`
        : d.hasHingeDrill ? 'سوراخ گازور ۳۵ میل' : 'بدون سوراخ';
      const grooveText = d.grooves.length
        ? `${d.grooves.length} شیار (${d.grooves.map((g) => `عرض ${g.width}×عمق ${g.depth}`).join('، ')})`
        : '';
      taskNote = `${holeText}${grooveText ? ' + ' + grooveText : ''} — عمق و ابزار طبق برگه CNC`;
    } else if (stationId === 'assembly') {
      taskNote = 'کنترل ابعاد، نصب یراق طبق لیست یراق و بسته‌بندی';
    }

    jobs.push({
      partKey: row.partKey,
      name: row.part.name || row.partKey,
      orderTitle: row.orderTitle,
      quantity: row.quantity,
      dimensions: d.dimensions,
      material: row.part.material || '',
      taskNote,
      details: d,
    });
  });

  return {
    station,
    jobs,
    totalParts: jobs.reduce((sum, j) => sum + j.quantity, 0),
  };
}

/** برچسب فارسی ضلع‌ها برای برگه‌های چاپی */
export function sideLabel(side) {
  return { L: 'چپ', R: 'راست', T: 'بالا', B: 'پایین' }[side] || side;
}

/**
 * موتور مرحله‌بندی چرخه عمر سفارش و تعیین هوشمند «مرحله بعدی» (Order Lifecycle & Next Step Advisor)
 *
 * ۵ مرحله استاندارد کارگاه تولید MDF:
 *   ۱. ثبت و تفکیک یونیت‌ها (از طراحی یا فایل اتوکد/مکس)
 *   ۲. چیدمان برش ورق (نستینگ و کسر نوار PVC)
 *   ۳. ماشین‌کاری کارگاه (برش ورق ← نوار PVC ← گازور/CNC ← پوشش سطح)
 *   ۴. مونتاژ یونیت به یونیت و نصب یراق بلوم
 *   ۵. تکمیل و همگام‌سازی/تبدیل به تولید در کاردو ERP
 */
export function computeOrderLifecycle({
  orderList = [],
  nestingResult = null,
  cutPartsStatus = {},
  stationPartsStatus = {},
  catalogs = null,
  hasSyncedToErp = false,
} = {}) {
  if (!orderList.length) {
    return {
      currentStageIndex: 0,
      stages: [],
      nextAction: {
        stepNum: 1,
        title: 'مرحله اول: ثبت یونیت یا ورود فایل نقشه',
        detail: 'از تب طراحی آشپزخانه یا ورود نقشه (DXF / 3ds Max)، یونیت‌ها را به سفارش اضافه کنید.',
        actionKey: 'goto_import',
        actionLabel: 'ورود فایل اتوکد / مکس',
      },
      unitStatuses: [],
      productionMap: { stations: [], rows: [], stationStats: {}, completionPercent: 0 },
    };
  }

  const map = generateOrderProductionMap(orderList, { cutPartsStatus, stationPartsStatus }, catalogs);
  const hasNesting = Boolean(nestingResult?.groups?.length > 0);

  const isRowStationDone = (row, sid) =>
    sid === 'cut'
      ? Boolean(cutPartsStatus[row.partKey]?.isCut || cutPartsStatus[row.part.id]?.isCut || cutPartsStatus[row.part.name]?.isCut)
      : Boolean(stationPartsStatus[row.partKey]?.[sid] || stationPartsStatus[row.part.name]?.[sid] || row.part.stationDone?.[sid]);

  // محاسبه پیشرفت مراحل ماشین‌کاری (قبل از مونتاژ) و مرحله مونتاژ
  const machiningIds = ['cut', 'veneer_press', 'banding', 'cnc', 'sanding', 'glue', 'primer', 'paint', 'vacuum', 'glass'];
  let machTotal = 0;
  let machDone = 0;
  machiningIds.forEach((sid) => {
    const st = map.stationStats[sid];
    if (st) {
      machTotal += st.total;
      machDone += st.done;
    }
  });
  const machPercent = machTotal > 0 ? Math.round((machDone / machTotal) * 100) : 100;

  const asmStat = map.stationStats.assembly || { total: 0, done: 0, percent: 0 };
  const asmPercent = asmStat.percent || 0;

  // وضعیت درختی هر یونیت سفارش (کافی‌بار، هود، سینک...) و مرحله بعدی اختصاصی همان یونیت
  const unitStatuses = orderList.map((orderItem) => {
    const unitRows = map.rows.filter((r) => r.orderItemId === orderItem.id);
    let totalOps = 0;
    let doneOps = 0;
    let firstPendingStationId = null;

    const orderedCheck = ['cut', 'veneer_press', 'banding', 'cnc', 'sanding', 'glue', 'primer', 'paint', 'vacuum', 'glass', 'assembly'];
    for (const sid of orderedCheck) {
      for (const row of unitRows) {
        if (!row.route.includes(sid)) continue;
        totalOps += row.quantity;
        const done = isRowStationDone(row, sid);
        if (done) {
          doneOps += row.quantity;
        } else if (!firstPendingStationId) {
          firstPendingStationId = sid;
        }
      }
    }

    const percent = totalOps > 0 ? Math.round((doneOps / totalOps) * 100) : 0;
    const stObj = map.stations.find((s) => s.id === firstPendingStationId);
    const nextStationLabel = !firstPendingStationId
      ? '✓ آماده تحویل'
      : firstPendingStationId === 'assembly'
        ? 'آماده مونتاژ یونیت و نصب یراق!'
        : `نوبت: ${stObj?.label || firstPendingStationId}`;

    return {
      orderItemId: orderItem.id,
      title: orderItem.title,
      unitType: orderItem.unitType || 'base_standard',
      partsCount: unitRows.reduce((s, r) => s + r.quantity, 0),
      percent,
      isReadyForAssembly: firstPendingStationId === 'assembly',
      isCompleted: !firstPendingStationId && totalOps > 0,
      nextStationId: firstPendingStationId,
      nextStationLabel,
    };
  });

  // تعیین مرحله فعال و اقدام بعدی
  let currentStageIndex = 1;
  let nextAction;

  // پیدا کردن اولین ایستگاه کارگاهی که هنوز کار ناتمام دارد
  const bottleneckOrder = ['cut', 'veneer_press', 'banding', 'cnc', 'sanding', 'glue', 'primer', 'paint', 'vacuum', 'glass'];
  const firstPendingMachStationId = bottleneckOrder.find((sid) => {
    const st = map.stationStats[sid];
    return st && st.total > st.done;
  });

  if (!hasNesting && machDone === 0) {
    currentStageIndex = 2;
    nextAction = {
      stepNum: 2,
      title: 'مرحله بعدی: چیدمان برش ورق (Nesting)',
      detail: `${orderList.length} یونیت/گروه (${map.rows.length} ردیف قطعه) ثبت شده است. چیدمان روی ورق و کسر نوار PVC را بگیرید.`,
      actionKey: 'goto_nesting',
      actionLabel: 'رفتن به چیدمان برش و CNC',
    };
  } else if (firstPendingMachStationId) {
    currentStageIndex = 3;
    const stDef = map.stations.find((s) => s.id === firstPendingMachStationId);
    const stStat = map.stationStats[firstPendingMachStationId];
    const remaining = stStat.total - stStat.done;
    nextAction = {
      stepNum: 3,
      title: `مرحله بعدی کارگاه: ${stDef?.label || firstPendingMachStationId}`,
      detail: `${remaining} قطعه در صف ایستگاه «${stDef?.label || firstPendingMachStationId}» قرار دارد (${stStat.done} از ${stStat.total} انجام شده).`,
      actionKey: 'open_station',
      stationId: firstPendingMachStationId,
      actionLabel: `باز کردن برگه ${stDef?.label || 'ایستگاه'}`,
    };
  } else if (asmStat.total > asmStat.done) {
    currentStageIndex = 4;
    const readyUnits = unitStatuses.filter((u) => u.isReadyForAssembly).map((u) => u.title);
    nextAction = {
      stepNum: 4,
      title: 'مرحله بعدی: مونتاژ یونیت‌ها و نصب یراق',
      detail: readyUnits.length
        ? `قطعات آماده مونتاژ هستند: ${readyUnits.slice(0, 3).join('، ')}`
        : `${asmStat.total - asmStat.done} قطعه در انتظار مونتاژ نهایی و کنترل کیفیت است.`,
      actionKey: 'open_station',
      stationId: 'assembly',
      actionLabel: 'باز کردن لیست مونتاژ',
    };
  } else {
    currentStageIndex = 5;
    nextAction = {
      stepNum: 5,
      title: hasSyncedToErp
        ? '✓ تمام مراحل تولید و ارسال به کاردو ERP تکمیل شد'
        : 'مرحله نهایی: ارسال و ثبت در کاردو ERP (پورت ۳۰۰۰)',
      detail: 'کلیه ایستگاه‌های برش، نوار PVC، گازور/CNC و مونتاژ ۱۰۰٪ تکمیل شده‌اند.',
      actionKey: 'open_kardo_sync',
      actionLabel: 'ارسال / همگام‌سازی با کاردو ERP',
    };
  }

  const stages = [
    { id: 'design_import', step: 1, label: '۱. تفکیک یونیت‌ها', done: orderList.length > 0, active: currentStageIndex === 1, percent: 100 },
    { id: 'nesting', step: 2, label: '۲. چیدمان برش ورق', done: hasNesting || machDone > 0, active: currentStageIndex === 2, percent: hasNesting ? 100 : 0 },
    { id: 'machining', step: 3, label: '۳. برش / PVC / CNC', done: machPercent === 100 && machTotal > 0, active: currentStageIndex === 3, percent: machPercent },
    { id: 'assembly', step: 4, label: '۴. مونتاژ یونیت‌ها', done: asmPercent === 100 && asmStat.total > 0, active: currentStageIndex === 4, percent: asmPercent },
    { id: 'erp_delivery', step: 5, label: '۵. کاردو ERP / تحویل', done: hasSyncedToErp && asmPercent === 100, active: currentStageIndex === 5, percent: hasSyncedToErp ? 100 : 0 },
  ];

  return {
    currentStageIndex,
    stages,
    nextAction,
    unitStatuses,
    productionMap: map,
  };
}
