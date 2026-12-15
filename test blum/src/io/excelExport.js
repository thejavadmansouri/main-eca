/**
 * خروجی اکسل کامل پروژه (SheetJS) — کتاب کارگاه با چند شیت:
 *   ۱. لیست برش (Cut List)  ۲. نقشه برش هر ورق  ۳. یراق  ۴. قیمت  ۵. روند تولید
 *
 * فرمت .xlsx واقعی با UTF-8 فارسی — جایگزین CSV برای مصارف اداری.
 */

import * as XLSX from 'xlsx';
import { generateOrderProductionMap, buildStationSheet } from '../utils/routingEngine.js';
import { buildHardwareLines } from './kardoMapper.js';
import {
  convertCurrencyAmount,
  currencyUnitLabel,
  normalizeCurrencyUnit,
} from '../utils/pricingEngine.js';

/** تبدیل آرایه‌آرایه به شیت و افزودن به workbook */
function addSheet(wb, name, aoa, colWidths = null) {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (colWidths) {
    ws['!cols'] = colWidths.map((w) => ({ wch: w }));
  }
  XLSX.utils.book_append_sheet(wb, ws, name);
}

/**
 * خروجی کامل سفارشات پروژه
 * @param {Array} orderList          لیست سفارشات از store
 * @param {object} nestingResult     نتیجه نستینگ (اختیاری)
 * @param {object} catalogs          کاتالوگ‌های کارگاه (اختیاری)
 * @param {object} options           {cncParams: analyzeSheetsForCnc result}
 */
export function generateProjectWorkbook(orderList = [], nestingResult = null, catalogs = null, options = {}) {
  const wb = XLSX.utils.book_new();
  const currencyUnit = normalizeCurrencyUnit(options?.currencyUnit || 'TOMAN');
  const unitLabel = currencyUnitLabel(currencyUnit);

  /* ── شیت ۱: لیست برش ── */
  const cutRows = [
    ['ردیف', 'نام قطعه', 'طول (mm)', 'عرض (mm)', 'ضخامت', 'تعداد', 'متریال', 'نوار PVC', 'سفارش'],
  ];
  let rowNo = 1;
  orderList.forEach((item) => {
    const itemQty = Math.max(1, Number(item.quantity) || 1);
    const parts = Array.isArray(item.parts) && item.parts.length ? item.parts : [item];
    parts.forEach((p) => {
      const bandText =
        Array.isArray(p.edges) && p.edges.length
          ? p.edges.map((e) => sideLabel(e.side)).join('،')
          : p.pvc2mm ? 'دور قطعه ۲میل' : p.pvcCode || (p.pvcCount ? `${p.pvcCount} ضلع ۱میل` : '—');
      cutRows.push([
        rowNo++,
        p.name || p.title || 'قطعه',
        p.length ?? p.height ?? '',
        p.width ?? '',
        p.thickness ?? 18,
        (Number(p.count) || 1) * itemQty,
        p.material || '',
        bandText,
        item.title || '',
      ]);
    });
  });
  addSheet(wb, 'لیست برش', cutRows, [6, 28, 10, 10, 8, 8, 16, 18, 24]);

  /* ── شیت ۲: نقشه برش هر ورق ── */
  if (nestingResult?.sheets) {
    const layoutRows = [
      ['ورق', 'متریال', 'قطعه', 'X (mm)', 'Y (mm)', 'طول', 'عرض', 'چرخش ۹۰°', 'پوشش ورق٪'],
    ];
    nestingResult.sheets.forEach((sheet) => {
      sheet.parts.forEach((p) => {
        layoutRows.push([
          `ورق ${sheet.sheetNumber}`,
          sheet.materialLabel || '',
          p.name,
          Math.round(p.x),
          Math.round(p.y),
          Math.round(p.width),
          Math.round(p.height),
          p.rotated ? 'بله' : 'خیر',
          sheet.efficiency,
        ]);
      });
      sheet.offcuts?.forEach((o) => {
        layoutRows.push([
          `ورق ${sheet.sheetNumber}`, sheet.materialLabel || '', 'پرتی باقیمانده',
          Math.round(o.x), Math.round(o.y), Math.round(o.width), Math.round(o.height), '—', sheet.efficiency,
        ]);
      });
    });
    addSheet(wb, 'نقشه برش', layoutRows, [10, 18, 28, 10, 10, 10, 10, 10, 12]);
  }

  /* ── شیت ۳: پارامترهای CNC ── */
  if (options.cncAnalysis?.sheets) {
    const cncRows = [
      ['ورق', 'قطعه', 'ابزار (mm)', 'عمق برش', 'پله‌ها', 'تَب', 'سوراخ‌ها', 'شیارها'],
    ];
    options.cncAnalysis.sheets.forEach((sheet) => {
      sheet.parts.forEach((p) => {
        const cnc = p.cnc;
        if (!cnc) return;
        const holeText = cnc.holeOps.map((h) => `⌀${h.d}/${h.depth}`).join('، ') || '—';
        const grooveText = cnc.grooveOps.map((g) => `${g.width}×${g.depth}`).join('، ') || '—';
        cncRows.push([
          `ورق ${sheet.sheetNumber}`, p.name, cnc.bitDiameter,
          `${cnc.cutDepthMm}mm`, cnc.passes, cnc.tabs, holeText, grooveText,
        ]);
      });
    });
    addSheet(wb, 'پارامتر CNC', cncRows, [10, 28, 10, 12, 8, 8, 22, 18]);
  }

  /* ── شیت ۴: یراق ── */
  const hwRows = [['نام یراق', 'کد', 'واحد', 'تعداد', `قیمت واحد (${unitLabel})`, `جمع (${unitLabel})`, 'سفارش']];
  const dedupedHardware = buildHardwareLines(orderList, catalogs, { currencyUnit });
  dedupedHardware.forEach((h) => {
    const price = h.unitPrice ?? 0;
    hwRows.push([h.name, h.code || '', h.unit || 'عدد', h.quantity, price, h.quantity * price, h.orderTitle || '—']);
  });
  addSheet(wb, 'یراق', hwRows, [30, 8, 8, 8, 16, 16, 24]);

  /* ── شیت ۵: قیمت ── */
  const priceRows = [['سفارش', 'تعداد', `قیمت واحد (${unitLabel})`, `قیمت کل (${unitLabel})`, 'مساحت (m²)', 'لولا', 'نوار ۱میل (m)', 'نوار ۲میل (m)']];
  orderList.forEach((item) => {
    const unitPrice = item.unitPrice != null ? convertCurrencyAmount(item.unitPrice, 'TOMAN', currencyUnit) : '';
    const totalPrice = item.totalPrice != null ? convertCurrencyAmount(item.totalPrice, 'TOMAN', currencyUnit) : '';
    priceRows.push([
      item.title, item.quantity || 1, unitPrice, totalPrice,
      item.totalArea?.toFixed ? item.totalArea.toFixed(2) : item.totalArea ?? '',
      item.totalHinges ?? '', item.totalPvc1mm?.toFixed?.(1) ?? item.totalPvc1mm ?? '',
      item.totalPvc2mm?.toFixed?.(1) ?? item.totalPvc2mm ?? '',
    ]);
  });
  addSheet(wb, 'قیمت', priceRows, [26, 8, 16, 16, 10, 8, 12, 12]);

  /* ── شیت ۶: روند تولید ── */
  const map = generateOrderProductionMap(orderList, {}, catalogs);
  const routeRows = [['قطعه', 'سفارش', 'تعداد', ...map.stations.map((s) => s.label)]];
  map.rows.forEach((row) => {
    routeRows.push([
      row.part.name || row.partKey,
      row.orderTitle,
      row.quantity,
      ...map.stations.map((s) => (row.route.includes(s.id) ? '✓' : '—')),
    ]);
  });
  addSheet(wb, 'روند تولید', routeRows, [26, 22, 8, ...map.stations.map(() => 18)]);

  /* ── شیت ۷: برگه ایستگاه‌ها ── */
  const stationRows = [['ایستگاه', 'قطعه', 'سفارش', 'تعداد', 'ابعاد', 'کار انجامی']];
  map.stations.forEach((st) => {
    const sheetData = buildStationSheet(st.id, map);
    sheetData?.jobs.forEach((j) => {
      stationRows.push([st.label, j.name, j.orderTitle, j.quantity, j.dimensions, j.taskNote]);
    });
  });
  addSheet(wb, 'برگه ایستگاه‌ها', stationRows, [20, 26, 22, 8, 20, 52]);

  // خروجی یکدست Uint8Array (برای Blob و تست امضا)
  return new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }));
}

/** دانلود مستقیم workbook به‌صورت فایل */
export function downloadProjectWorkbook(orderList, nestingResult, catalogs, options = {}) {
  const data = generateProjectWorkbook(orderList, nestingResult, catalogs, options);
  const blob = new Blob([data], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `KardoAI-Production-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function sideLabel(side) {
  return { L: 'چپ', R: 'راست', T: 'بالا', B: 'پایین' }[side] || side;
}
