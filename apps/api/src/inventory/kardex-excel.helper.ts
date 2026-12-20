import type { Response } from 'express';
import * as XLSX from 'xlsx';

export const KARDEX_EXPORT_LIMIT = 50_000;

/** برچسب فارسیِ نوع حرکت برای ستونِ کاردکس. */
export const KARDEX_ACTION_LABELS: Record<string, string> = {
  IN: 'ورود',
  OUT: 'خروج',
  SALE: 'فروش',
  RETURN: 'برگشت',
  TRANSFER: 'انتقال',
  ADJUST: 'اصلاح',
  COUNT: 'شمارش',
};

/** پیشوندِ سندِ منبعِ حرکت. */
export const KARDEX_DOC_LABELS: Record<string, string> = {
  SALE: 'فاکتور فروش',
  PURCHASE: 'فاکتور خرید',
  RETURN: 'مرجوعی',
  MANUAL: 'دستی',
};

export interface KardexExcelRow {
  createdAt: Date | string;
  action: string;
  docType: string;
  docNumber: number | null;
  locationName: string | null;
  inQty: number;
  outQty: number;
  balance: number;
  unitPrice: number | null;
  note?: string | null;
}

export interface KardexExcelPayload {
  product: {
    name?: string | null;
    sku?: string | null;
    unit?: string | null;
  };
  rows: {
    data: KardexExcelRow[];
    meta: {
      total: number;
    };
  };
}

export function sanitizeExcelSheetName(rawName: string, fallback = 'Sheet1'): string {
  return rawName.replace(/[:\\/?*\[\]]/g, '_').trim().slice(0, 31) || fallback;
}

export function forceTextCellsInColumn(
  ws: XLSX.WorkSheet,
  colLetter: string,
  rowCount: number,
) {
  for (let rowIdx = 2; rowIdx <= rowCount + 1; rowIdx++) {
    const addr = `${colLetter}${rowIdx}`;
    const cell = ws[addr];
    if (cell && cell.v !== undefined && cell.v !== null) {
      cell.t = 's';
      cell.v = String(cell.v);
      cell.z = '@';
    }
  }
}

export function applyXlsxResponseHeaders(
  res: Response,
  filename: string,
  truncated = false,
  limit = KARDEX_EXPORT_LIMIT,
) {
  const asciiFallback =
    filename
      .replace(/[^\x20-\x7E]/g, '_')
      .replace(/["\\]/g, '_')
      .trim() || 'export.xlsx';

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
  );

  if (truncated) {
    res.setHeader('X-Export-Truncated', 'true');
    res.setHeader('X-Export-Limit', String(limit));
    res.setHeader(
      'Access-Control-Expose-Headers',
      'X-Export-Truncated, X-Export-Limit',
    );
  }
}

export function buildKardexExcelBuffer(
  payload: KardexExcelPayload,
  limit = KARDEX_EXPORT_LIMIT,
): { buffer: Buffer; truncated: boolean; limit: number } {
  const faDate = (d: Date | string) =>
    new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(d));

  const truncated =
    payload.rows.meta.total > limit || payload.rows.data.length > limit;
  const slice = payload.rows.data.slice(0, limit);

  const sheetRows: Array<Record<string, unknown>> = slice.map((r) => ({
    تاریخ: faDate(r.createdAt),
    'نوع حرکت': KARDEX_ACTION_LABELS[r.action] ?? r.action,
    سند:
      r.docNumber != null
        ? `${KARDEX_DOC_LABELS[r.docType] ?? r.docType} ${r.docNumber}`
        : (KARDEX_DOC_LABELS[r.docType] ?? '—'),
    مکان: r.locationName ?? '—',
    وارد: r.inQty || '',
    خارج: r.outQty || '',
    مانده: r.balance,
    'قیمت واحد (ریال)': r.unitPrice ?? '',
    'ارزش (ریال)':
      r.unitPrice != null
        ? (r.inQty > 0 ? r.inQty : r.outQty) * r.unitPrice
        : '',
    توضیح: r.note ?? '',
  }));

  if (truncated) {
    sheetRows.unshift({
      تاریخ: '⚠️ هشدار',
      'نوع حرکت': 'TRUNCATED',
      سند: '',
      مکان: '',
      وارد: '',
      خارج: '',
      مانده: limit,
      'قیمت واحد (ریال)': '',
      'ارزش (ریال)': '',
      توضیح:
        'تعداد گردش‌های این کالا بیش از ۵۰٬۰۰۰ ردیف است؛ فقط ۵۰٬۰۰۰ گردش اخیر در این فایل درج شده است.',
    });
  }

  const ws = XLSX.utils.json_to_sheet(sheetRows);
  ws['!views'] = [{ RTL: true }];
  const wb = XLSX.utils.book_new();
  const sheetName = sanitizeExcelSheetName(
    `کاردکس ${payload.product?.name ?? ''}`,
    'kardex',
  );
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

  return { buffer, truncated, limit };
}
