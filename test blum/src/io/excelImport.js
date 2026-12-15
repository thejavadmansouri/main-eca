/**
 * ایمپورت اکسل/CSV لیست قطعات (SheetJS) — با مپینگ ستون‌های قابل ویرایش
 *
 * الگوی مپینگ مثل Exset نرم‌افزارهای کارگاهی: هر ستون فایل به یک فیلد قطعه
 * مپ می‌شود؛ کاربر در ImportPanel مپینگ را تنظیم می‌کند و ما همین‌جا اعتبارسنجی می‌کنیم.
 *
 * فیلدهای قطعه که پشتیبانی می‌شوند:
 *   name, length, width, thickness, count, material, pvc2mm, allowRotation
 */

import * as XLSX from 'xlsx';

/** مپینگ پیش‌فرض ستون‌ها (اندیس صفر مبنای ستون‌های اکسل) */
export const DEFAULT_COLUMN_MAPPING = {
  name: 4,        // نام قطعه
  length: 0,      // طول (mm)
  width: 1,       // عرض (mm)
  count: 2,       // تعداد
  material: 3,    // متریال
  pvc2mm: null,   // نوار ۲ میل؟ (0/1 یا بله/خیر)
  allowRotation: null,
  pvcSides: null, // مثلا «L,R» یا «همه»
};

/** خواندن اولین شیت یک فایل اکسل/CSV به ماتریس ردیف‌ها */
export function readWorkbookFirstSheet(arrayBuffer) {
  const wb = XLSX.read(arrayBuffer, { type: 'array', codepage: 65001 });
  const sheetName = wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' });
  return { sheetName, rows, sheetNames: wb.SheetNames };
}

/**
 * اعمال مپینگ ستون‌ها روی ردیف‌ها → لیست قطعه
 * @param {string[][]} rows     ردیف‌های خام (شامل سرستون)
 * @param {object} mapping      {field: columnIndex}
 * @param {object} options      {skipHeaderRows, startRow, defaultThickness}
 * @returns {{parts: Array, errors: Array, warnings: Array}}
 */
export function mapRowsToParts(rows, mapping = DEFAULT_COLUMN_MAPPING, options = {}) {
  const { startRow = 1, defaultThickness = 18, defaultMaterial = 'white_16' } = options;
  const parts = [];
  const errors = [];
  const warnings = [];

  for (let r = startRow; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((c) => c === '' || c === null || c === undefined)) continue;

    const getVal = (field) => {
      const idx = mapping[field];
      if (idx === null || idx === undefined || idx === '') return undefined;
      return row[idx];
    };

    const length = toNumber(getVal('length'));
    const width = toNumber(getVal('width'));
    const count = toNumber(getVal('count')) ?? 1;
    const name = String(getVal('name') ?? '').trim() || `قطعه ردیف ${r + 1}`;

    if (!length || !width) {
      errors.push(`ردیف ${r + 1}: طول یا عرض نامعتبر («${getVal('length')}»×«${getVal('width')}»)`);
      continue;
    }
    if (length < 20 || width < 20) {
      warnings.push(`ردیف ${r + 1}: ابعاد کوچک‌تر از ۲۰mm نادیده گرفته شد`);
      continue;
    }
    if (length > 4000 || width > 4000) {
      warnings.push(`ردیف ${r + 1}: ابعاد بزرگ‌تر از ورق است — بررسی کنید`);
    }

    const materialRaw = String(getVal('material') ?? '').trim();
    const pvcRaw = String(getVal('pvc2mm') ?? '').trim();
    const rotRaw = String(getVal('allowRotation') ?? '').trim();
    const pvcSidesRaw = String(getVal('pvcSides') ?? '').trim();

    const part = {
      id: `xl_${r + 1}`,
      name,
      length: Math.round(length * 10) / 10,
      width: Math.round(width * 10) / 10,
      thickness: toNumber(getVal('thickness')) ?? defaultThickness,
      count: Math.max(1, Math.round(count)),
      material: materialRaw || defaultMaterial,
      source: 'excel',
      sourceRow: r + 1,
    };

    // نوار ۲ میل
    if (pvcRaw) {
      part.pvc2mm = isTruthyFa(pvcRaw);
    }
    // ضلع‌های نوار: «L,R» یا «همه» یا «چپ،راست»
    if (pvcSidesRaw) {
      part.edges = parsePvcSides(pvcSidesRaw);
      part.pvc2mm = part.pvc2mm || false;
    }
    // قفل چرخش رگه
    if (rotRaw) {
      part.allowRotation = !isTruthyFa(rotRaw);
    }

    parts.push(part);
  }

  if (!parts.length) {
    errors.push('هیچ قطعه‌ی معتبری پیدا نشد — مپینگ ستون‌ها را بررسی کنید');
  }

  return { parts, errors, warnings };
}

/** ورودی سطح بالا: بافر فایل → قطعات با مپینگ */
export function importExcelParts(arrayBuffer, mapping, options) {
  const { rows } = readWorkbookFirstSheet(arrayBuffer);
  return mapRowsToParts(rows, mapping, options);
}

/* ── helpers ── */

function toNumber(v) {
  if (v === undefined || v === null || v === '') return null;
  // پشتیبانی از کامای فارسی و ممیز فارسی
  const s = String(v)
    .replace(/[٫،]/g, '.')
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[^\d.-]/g, '');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

/** تشخیص «بله/۱/True/بله» فارسی و انگلیسی */
function isTruthyFa(v) {
  const s = String(v).trim().toLowerCase();
  return ['1', 'true', 'yes', 'بله', 'آری', 'دارد', 'y', '✔'].includes(s);
}

/** تبدیل «چپ,بالا» یا «L,T» یا «همه» به آرایه ضلع‌ها */
function parsePvcSides(v) {
  const s = String(v).trim().toLowerCase();
  if (['همه', 'all', 'دور', '4'].includes(s)) {
    return [{ side: 'L' }, { side: 'T' }, { side: 'R' }, { side: 'B' }];
  }
  const map = { چپ: 'L', راست: 'R', بالا: 'T', پایین: 'B', l: 'L', r: 'R', t: 'T', b: 'B' };
  return s
    .split(/[,،\s/]+/)
    .map((tok) => map[tok.trim()])
    .filter(Boolean)
    .map((side) => ({ side }));
}
