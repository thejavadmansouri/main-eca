/**
 * تبدیل ارقام فارسی و عربی به انگلیسی و استانداردسازی ممیز اعشاری
 */
export function normalizeLocalizedDigits(raw) {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[٫،]/g, '.');
}

/**
 * پارس ایمن عدد از متن تایپ‌شده کاربر بدون تغییر رشتهٔ ناقص
 * @returns {number} NaN اگر خالی یا ناقص باشد
 */
export function parseLocalizedNumber(raw, { allowDecimal = false, allowNegative = false } = {}) {
  const normalized = normalizeLocalizedDigits(raw).trim();
  if (!normalized) return Number.NaN;
  if (normalized === '-' || normalized === '.' || normalized === '-.') return Number.NaN;
  if (!allowNegative && normalized.startsWith('-')) return Number.NaN;

  const cleaned = allowDecimal
    ? normalized.replace(allowNegative ? /[^0-9.-]/g : /[^0-9.]/g, '')
    : normalized.replace(allowNegative ? /[^0-9-]/g : /[^0-9]/g, '');

  if (!cleaned || cleaned === '-' || cleaned === '.' || cleaned === '-.') {
    return Number.NaN;
  }

  const num = allowDecimal ? Number.parseFloat(cleaned) : Number.parseInt(cleaned, 10);
  return Number.isFinite(num) ? num : Number.NaN;
}

/**
 * محدودسازی و گرد کردن عدد نهایی هنگام ثبت (blur / Enter)
 */
export function clampNumericValue(num, { min, max, allowDecimal = false } = {}) {
  if (!Number.isFinite(num)) return Number.NaN;
  let next = allowDecimal ? num : Math.round(num);
  if (typeof min === 'number' && Number.isFinite(min)) next = Math.max(min, next);
  if (typeof max === 'number' && Number.isFinite(max)) next = Math.min(max, next);
  return next;
}
