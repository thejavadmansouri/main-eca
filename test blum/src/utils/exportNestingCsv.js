import { saveTextFile } from './saveFile.js';
import { generateDefaultWorkflow, getNextStation, resolvePartProfile } from './workflowGenerator.js';

/**
 * خروجی جامع اکسل (CSV) با کدگذاری UTF-8 BOM جهت نمایش بدون نقص متون فارسی در نرم‌افزار Excel
 * شامل جدول لیست برش، مختصات شیت، ماشین‌کاری CNC و پایپ‌لاین کامل مراحل تولید
 */

function escapeCsvCell(val) {
  if (val === null || val === undefined) return '""';
  const str = String(val).replace(/"/g, '""').replace(/[\r\n]+/g, ' ');
  return `"${str}"`;
}

function rowToCsv(row) {
  return row.map(escapeCsvCell).join(',');
}

/**
 * تبدیل کد نوار یا آبجکت edges به توضیح فارسی قابل فهم
 */
function formatEdgesDesc(part) {
  if (part.edges && typeof part.edges === 'object') {
    const sides = [];
    if (part.edges.top) sides.push('بالا');
    if (part.edges.bottom) sides.push('پایین');
    if (part.edges.left) sides.push('چپ');
    if (part.edges.right) sides.push('راست');
    if (sides.length === 4) return 'دور تا دور (۴ لبه)';
    if (sides.length === 0) return 'بدون نوار';
    return sides.join(' + ');
  }
  if (part.pvcCode) {
    const c = String(part.pvcCode).toLowerCase();
    if (c === '4') return 'دور تا دور (۴ لبه)';
    if (c === '2t') return 'دو طول';
    if (c === '1t') return 'یک طول';
    if (c === '2a') return 'دو عرض';
    if (c === '1t1a') return 'یک طول و یک عرض';
    if (c === '0') return 'بدون نوار';
    return part.pvcCode;
  }
  return part.pvc2mm ? 'نوار ۲ میل' : part.pvc1mm ? 'نوار ۱ میل' : 'استاندارد';
}

/**
 * ۱. تولید رشته متنی CSV برای تمام ورق‌ها و قطعات پروژه
 */
export function generateNestingFullCsvString(multiResult, options = {}) {
  const currentDate = new Date().toLocaleDateString('fa-IR');
  const lines = [];

  // ۱. سربرگ اطلاعات پروژه
  lines.push(rowToCsv(['گزارش جامع چیدمان برش، ماشین‌کاری CNC و مراحل تولید کارگاه (کاردو AI)']));
  lines.push(rowToCsv(['تاریخ صدور:', currentDate]));
  lines.push(rowToCsv(['کل ورق‌های نو مورد نیاز:', `${multiResult.grandTotalSheets || 0} ورق`]));
  lines.push(rowToCsv(['کل پرتی‌های مصرفی از انبار:', `${multiResult.grandTotalOffcutsUsed || 0} قطعه`]));
  lines.push(''); // سطر خالی

  // ۲. جدول خلاصه متریال‌ها و راندمان ورق‌ها
  lines.push(rowToCsv(['=== خلاصه شیت‌ها و راندمان به تفکیک جنس و ضخامت ورق ===']));
  lines.push(
    rowToCsv([
      'ردیف',
      'جنس و ضخامت ورق',
      'ابعاد ورق خام (mm)',
      'تعداد شیت',
      'پرتی مصرفی',
      'متراژ مفید (m²)',
      'راندمان کلی (%)',
      'درصد ضایعات (%)',
      'تعداد قطعات',
    ])
  );

  (multiResult.groups || []).forEach((group, idx) => {
    const firstSheet = group.sheets?.[0];
    const sheetDim = firstSheet ? `${firstSheet.width} × ${firstSheet.height}` : '-';
    lines.push(
      rowToCsv([
        idx + 1,
        group.label || group.materialId,
        sheetDim,
        group.totalSheets,
        group.totalUsedOffcuts || 0,
        group.totalUsedAreaM2,
        `%${group.overallEfficiency}`,
        `%${group.overallWaste}`,
        group.partsCount,
      ])
    );
  });

  lines.push(''); // سطر خالی
  lines.push(''); // سطر خالی

  // ۳. جدول جامع قطعات، مختصات برش، CNC و مراحل تولید
  lines.push(rowToCsv(['=== لیست تفصیلی قطعات، مختصات برش شیت، ماشین‌کاری CNC و مراحل کارگاهی ===']));
  lines.push(
    rowToCsv([
      'ردیف',
      'نام قطعه',
      'نقش قطعه',
      'جنس و متریال',
      'شماره شیت',
      'ابعاد برش (طول mm)',
      'ابعاد برش (عرض mm)',
      'ابعاد نهایی (طول mm)',
      'ابعاد نهایی (عرض mm)',
      'کسر نوار (mm)',
      'چرخش ۹۰°',
      'مختصات X روی ورق',
      'مختصات Y روی ورق',
      'نوار لبه PVC',
      'ضخامت نوار (mm)',
      'عملیات CNC',
      'نوع ماشین‌کاری CNC',
      'شیار فیبر پشت ۴ میل',
      'شیار لاینر LED',
      'سوراخ گازور ۳۵mm',
      'فارسی‌بر ۴۵°',
      'تعداد ایستگاه',
      'پایپ‌لاین کامل مراحل تولید (Workflow)',
      'ایستگاه بعدی',
      'وضعیت برش',
      'توضیحات و یادداشت فنی',
    ])
  );

  let globalRowIndex = 1;

  (multiResult.groups || []).forEach((group) => {
    (group.sheets || []).forEach((sheet) => {
      (sheet.parts || []).forEach((part) => {
        const profile = resolvePartProfile(part);
        const workflow = options.getWorkflow ? options.getWorkflow(part) : generateDefaultWorkflow(part);
        const nextStation = getNextStation(workflow);
        const isCut = options.isPartCut ? options.isPartCut(part) : Boolean(part.isCut);

        // ساخت متن مراحل تولید
        const workflowSummary = workflow
          .filter((st) => st.active)
          .map((st) => st.stationBadge || st.code || st.title)
          .join(' ➔ ');

        // نوع CNC
        let cncDesc = 'ندارد';
        if (profile.features.hasCNC) {
          if (profile.features.cncType === 'led_groove') {
            cncDesc = 'شیار لاینر نوری LED';
          } else if (profile.features.cncType === 'door_design') {
            cncDesc = `طرح درب CNC (${part.style || 'شیکر/ابزار'})`;
          } else {
            cncDesc = 'سی‌ان‌سی و ابزارزنی';
          }
        }

        const roleLabels = {
          carcass: 'بدنه یونیت',
          door: 'درب جلو',
          drawer_front: 'نمای کشو',
          back_panel: 'فیبر پشت',
          filler: 'فیلر / پاخور',
        };

        lines.push(
          rowToCsv([
            globalRowIndex++,
            part.name,
            roleLabels[profile.role] || profile.role,
            group.label || part.material || group.materialId,
            sheet.isOffcut ? `پرتی #${sheet.sheetNumber}` : `ورق #${sheet.sheetNumber}`,
            Math.round(part.width),
            Math.round(part.height),
            part.finishedWidth ? Math.round(part.finishedWidth) : Math.round(part.width),
            part.finishedHeight ? Math.round(part.finishedHeight) : Math.round(part.height),
            part.deductedThickness ? `${part.deductedThickness} میل` : '۰',
            part.rotated ? 'بله' : 'خیر',
            Math.round(part.x),
            Math.round(part.y),
            formatEdgesDesc(part),
            part.pvc2mm ? '۲ mm' : part.pvc1mm ? '۱ mm' : '-',
            profile.features.hasCNC ? 'دارد' : 'ندارد',
            cncDesc,
            profile.features.hasBackGroove ? 'دارد' : 'ندارد',
            profile.features.hasCNC && profile.features.cncType === 'led_groove' ? 'دارد' : 'ندارد',
            profile.features.hasHingeDrill ? 'دارد' : 'ندارد',
            profile.features.hasMiter45 ? 'دارد' : 'ندارد',
            `${workflow.filter((s) => s.active).length} ایستگاه`,
            workflowSummary,
            nextStation.badge || nextStation.code,
            isCut ? '✓ بریده شد' : 'در انتظار برش',
            part.notes || part.title || '',
          ])
        );
      });
    });
  });

  // افزودن کاراکتر جادویی BOM برای باز شدن صحیح فارسی در اکسل ویندوز
  const BOM = '\uFEFF';
  return BOM + lines.join('\r\n');
}

/**
 * ۲. تولید رشته متنی CSV برای تنها یک ورق انتخابی
 */
export function generateSheetCsvString(sheet, materialLabel = 'MDF', options = {}) {
  const currentDate = new Date().toLocaleDateString('fa-IR');
  const lines = [];

  lines.push(rowToCsv([`گزارش قطعات ورق ${sheet.sheetNumber} - ${materialLabel} (کاردو AI)`]));
  lines.push(rowToCsv(['ابعاد ورق خام (mm):', `${sheet.width} × ${sheet.height}`]));
  lines.push(rowToCsv(['راندمان این ورق:', `%${sheet.efficiency}`]));
  lines.push(rowToCsv(['درصد ضایعات و پرتی:', `%${sheet.wastePercent || (100 - sheet.efficiency).toFixed(1)}`]));
  lines.push(rowToCsv(['تعداد قطعات این ورق:', sheet.parts.length]));
  lines.push(rowToCsv(['تاریخ صدور:', currentDate]));
  lines.push('');

  lines.push(
    rowToCsv([
      'ردیف',
      'نام قطعه',
      'طول برش (mm)',
      'عرض برش (mm)',
      'طول نهایی (mm)',
      'عرض نهایی (mm)',
      'چرخش ۹۰°',
      'مختصات X',
      'مختصات Y',
      'نوار PVC',
      'ضخامت نوار',
      'CNC و ابزار',
      'مراحل ساخت (Workflow)',
      'ایستگاه بعدی',
      'وضعیت برش',
    ])
  );

  (sheet.parts || []).forEach((part, idx) => {
    const profile = resolvePartProfile(part);
    const workflow = options.getWorkflow ? options.getWorkflow(part) : generateDefaultWorkflow(part);
    const nextStation = getNextStation(workflow);
    const isCut = options.isPartCut ? options.isPartCut(part) : Boolean(part.isCut);

    const workflowSummary = workflow
      .filter((st) => st.active)
      .map((st) => st.stationBadge || st.code || st.title)
      .join(' ➔ ');

    lines.push(
      rowToCsv([
        idx + 1,
        part.name,
        Math.round(part.width),
        Math.round(part.height),
        part.finishedWidth ? Math.round(part.finishedWidth) : Math.round(part.width),
        part.finishedHeight ? Math.round(part.finishedHeight) : Math.round(part.height),
        part.rotated ? 'بله' : 'خیر',
        Math.round(part.x),
        Math.round(part.y),
        formatEdgesDesc(part),
        part.pvc2mm ? '۲ mm' : part.pvc1mm ? '۱ mm' : '-',
        profile.features.hasCNC ? (profile.features.cncType === 'led_groove' ? 'شیار لاینر' : 'طرح CNC') : 'ندارد',
        workflowSummary,
        nextStation.badge || nextStation.code,
        isCut ? '✓ بریده شد' : 'در انتظار برش',
      ])
    );
  });

  const BOM = '\uFEFF';
  return BOM + lines.join('\r\n');
}

/**
 * توابع دانلود خروجی اکسل
 */
export async function downloadNestingFullCSV(multiResult, projectName = 'Kardo_AI', options = {}) {
  const content = generateNestingFullCsvString(multiResult, options);
  const filename = `${projectName}_Full_Nesting_BOM_Workflow.csv`;

  return await saveTextFile({
    content,
    defaultName: filename,
    extension: 'csv',
    filterName: 'Excel CSV File (UTF-8 BOM)',
    mimeType: 'text/csv;charset=utf-8;',
  });
}

export async function downloadSheetCSV(sheet, materialLabel = 'MDF', projectName = 'Kardo_AI', options = {}) {
  const content = generateSheetCsvString(sheet, materialLabel, options);
  const safeMat = materialLabel.replace(/[^a-zA-Z0-9_\u0600-\u06FF]/g, '_');
  const filename = `${projectName}_Sheet_${sheet.sheetNumber}_${safeMat}_Parts.csv`;

  return await saveTextFile({
    content,
    defaultName: filename,
    extension: 'csv',
    filterName: 'Excel CSV Sheet (UTF-8 BOM)',
    mimeType: 'text/csv;charset=utf-8;',
  });
}
