import { jalaliMonthOf, jalaliYearOf } from '../common/ticket-number';

/** الفبای ایمن Crockford Base32 (بدون حروف شبه‌رقم I, L, O, U). */
export const CROCKFORD_BASE32_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const JALALI_MONTH_CODES = '123456789ABC';
export const MAX_ORDER_SEQUENCE_PER_MONTH = 32 ** 3 - 1;

const PRODUCT_TYPE_CHAR_MAP: Record<string, 'C' | 'D' | 'W' | 'T' | 'X'> = {
  CABINET: 'C',
  DOOR: 'D',
  CLOSET: 'W',
  DESK: 'T',
  CUSTOM: 'X',
};

/** حرف معرف نوع محصول در کد ۶کاراکتری سفارش. */
export function orderTypeChar(
  productType?: string | null,
): 'C' | 'D' | 'W' | 'T' | 'X' {
  const key = (productType ?? '').trim().toUpperCase();
  return PRODUCT_TYPE_CHAR_MAP[key] ?? 'X';
}

/** پیشوند دوکاراکتری {Y}{M} بر اساس سال و ماه شمسی در منطقه زمانی تهران. */
export function orderCodePrefix(date: Date = new Date()): string {
  const year = jalaliYearOf(date);
  const month = jalaliMonthOf(date);
  const yChar = String(year % 10);
  const mChar = JALALI_MONTH_CODES[month - 1];
  if (!mChar) {
    throw new Error(`Invalid Jalali month: ${month}`);
  }
  return `${yChar}${mChar}`;
}

/** رمزگذاری عدد ترتیبی در مبنای ۳۲ Crockford با طول حداقل ۳ کاراکتر. */
export function encodeCrockfordSeq(seq: number): string {
  if (!Number.isSafeInteger(seq) || seq < 0 || seq > MAX_ORDER_SEQUENCE_PER_MONTH) {
    throw new RangeError(`Order sequence out of 3-char base32 range: ${seq}`);
  }
  let n = seq;
  let out = '';
  for (let i = 0; i < 3; i++) {
    out = CROCKFORD_BASE32_ALPHABET[n % 32] + out;
    n = Math.floor(n / 32);
  }
  return out;
}

/** رمزگشایی بخش ۳کاراکتری Crockford Base32؛ اگر حرف غیرمجاز داشت null. */
export function decodeCrockfordSeq(raw: string): number | null {
  if (typeof raw !== 'string' || raw.length !== 3) return null;
  let value = 0;
  for (let i = 0; i < 3; i++) {
    const idx = CROCKFORD_BASE32_ALPHABET.indexOf(raw[i]);
    if (idx === -1) return null;
    value = value * 32 + idx;
  }
  return value;
}

/** استخراج شماره ترتیب ماه از کد سفارش در صورت تطابق با قالب {Y}{M}[A-Z][0-9A-Z]{3}. */
export function parseOrderCodeSequence(
  code: string,
  prefix: string,
): number | null {
  if (typeof code !== 'string' || typeof prefix !== 'string') return null;
  if (prefix.length !== 2) return null;
  if (!code.startsWith(prefix) || code.length !== 6) return null;
  if (!/^[A-Z][0-9A-Z]{3}$/.test(code.slice(2))) return null;
  return decodeCrockfordSeq(code.slice(3));
}

/**
 * تولید کد سفارش کوتاه ۶کاراکتری `{Y}{M}{T}{SSS}` بر اساس بزرگ‌ترین شمارهٔ
 * مشترک میان انواع محصول در همان `(Y, M)` + ۱ (حفظ یکتایی حتی پس از تکرار ۱۰ساله Y).
 */
export function nextOrderCode(
  existingCodes: string[],
  productType?: string | null,
  date: Date = new Date(),
): string {
  const prefix = orderCodePrefix(date);
  let max = 0;
  for (const code of existingCodes) {
    const seq = parseOrderCodeSequence(code, prefix);
    if (seq !== null && seq > max) max = seq;
  }
  const typeChar = orderTypeChar(productType);
  return `${prefix}${typeChar}${encodeCrockfordSeq(max + 1)}`;
}

/** کد برچسب قطعه روی پایهٔ کد کوتاه سفارش و اندیس ۱مبنا: `${orderCode}-${padStart(3,'0')}`. */
export function partLabelCode(orderCode: string, index1Based: number): string {
  const trimmed = (orderCode ?? '').trim();
  if (!trimmed) {
    throw new Error('orderCode is required for partLabelCode');
  }
  if (!Number.isSafeInteger(index1Based) || index1Based < 1) {
    throw new RangeError(`index1Based must be a positive integer: ${index1Based}`);
  }
  return `${trimmed}-${String(index1Based).padStart(3, '0')}`;
}

/** الگوی کد ۶کاراکتری جدید سفارش: `{Y}{M}{T}{SSS}`. */
export const NEW_ORDER_CODE_RE = /^[0-9][1-9A-C][A-Z][0-9A-Z]{3}$/;

export function isNewOrderCode(code?: string | null): boolean {
  const trimmed = (code ?? '').trim();
  return Boolean(trimmed && NEW_ORDER_CODE_RE.test(trimmed));
}

/** بارکد یکتای ردیف لیست برش برای سفارش‌های کد جدید: `${orderCode}-R01` (۲ رقمی با گسترش خودکار). */
export function cuttingRowBarcode(
  orderCode: string,
  rowNumber1Based: number,
): string {
  const trimmed = (orderCode ?? '').trim();
  if (!trimmed) {
    throw new Error('orderCode is required for cuttingRowBarcode');
  }
  if (!Number.isSafeInteger(rowNumber1Based) || rowNumber1Based < 1) {
    throw new RangeError(
      `rowNumber1Based must be a positive integer: ${rowNumber1Based}`,
    );
  }
  return `${trimmed}-R${String(rowNumber1Based).padStart(2, '0')}`;
}

/** بارکد پرتی (`-F01`)، شیشه (`-G01`) و پروفیل (`-P01`) روی پایهٔ کد کوتاه سفارش. */
export function orderAccessoryBarcode(
  orderCode: string,
  kind: 'OFFCUT' | 'GLASS' | 'PROFILE',
  index1Based: number,
): string {
  const trimmed = (orderCode ?? '').trim();
  if (!trimmed) {
    throw new Error('orderCode is required for orderAccessoryBarcode');
  }
  if (!Number.isSafeInteger(index1Based) || index1Based < 1) {
    throw new RangeError(
      `index1Based must be a positive integer: ${index1Based}`,
    );
  }
  const tag = kind === 'OFFCUT' ? 'F' : kind === 'GLASS' ? 'G' : 'P';
  return `${trimmed}-${tag}${String(index1Based).padStart(2, '0')}`;
}

/** استخراج صریح `pieceBarcode` ذخیره‌شده در `pieceStatuses` یا `pieceBarcodes` بدون fallback قدیمی. */
export function resolveExplicitPieceBarcode(
  part: {
    pieceStatuses?: unknown;
    pieceBarcodes?: string[] | null;
  },
  pieceIndex = 1,
): string | null {
  const idx = Math.max(1, Math.floor(pieceIndex) || 1);
  if (Array.isArray(part?.pieceStatuses)) {
    const entry = (
      part.pieceStatuses as Array<{ index?: number; pieceBarcode?: string | null }>
    ).find((p) => Number(p?.index) === idx);
    if (entry && typeof entry.pieceBarcode === 'string' && entry.pieceBarcode.trim()) {
      return entry.pieceBarcode.trim();
    }
  }
  if (
    Array.isArray(part?.pieceBarcodes) &&
    typeof part.pieceBarcodes[idx - 1] === 'string' &&
    part.pieceBarcodes[idx - 1].trim()
  ) {
    return part.pieceBarcodes[idx - 1].trim();
  }
  return null;
}

/** منبع واحد حقیقت برای بارکد قطعه فیزیکی؛ فقط در نبود `pieceBarcode` به `${barcode}-${i}` برمی‌گردد. */
export function resolvePieceBarcode(
  part: {
    barcode: string;
    pieceStatuses?: unknown;
    pieceBarcodes?: string[] | null;
  },
  pieceIndex = 1,
): string {
  const idx = Math.max(1, Math.floor(pieceIndex) || 1);
  return resolveExplicitPieceBarcode(part, idx) ?? `${part.barcode}-${idx}`;
}

/** استخراج شماره ترتیب قطعه در کل سفارش (برای برچسب `7/200` و پاسخ اسکن). */
export function resolveOrderPieceSeq(
  part: {
    barcode: string;
    pieceStartSeq?: number | null;
    pieceStatuses?: unknown;
    pieceBarcodes?: string[] | null;
  },
  pieceIndex = 1,
  orderCode?: string | null,
): number | null {
  const idx = Math.max(1, Math.floor(pieceIndex) || 1);
  if (Array.isArray(part?.pieceStatuses)) {
    const entry = (
      part.pieceStatuses as Array<{ index?: number; orderPieceSeq?: number | null }>
    ).find((p) => Number(p?.index) === idx);
    if (typeof entry?.orderPieceSeq === 'number' && entry.orderPieceSeq > 0) {
      return entry.orderPieceSeq;
    }
  }
  if (typeof part?.pieceStartSeq === 'number' && part.pieceStartSeq > 0) {
    return part.pieceStartSeq + idx - 1;
  }
  const explicit = resolveExplicitPieceBarcode(part, idx);
  if (explicit) {
    const m = explicit.match(/^([0-9][1-9A-C][A-Z][0-9A-Z]{3})-0*(\d+)$/);
    if (m && (!orderCode || m[1] === orderCode.trim())) {
      return Number(m[2]);
    }
  }
  return null;
}
