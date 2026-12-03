import { faToEn } from "@/lib/format";

/**
 * نرمال‌سازی شماره تلفن مشتری مطابق استانداردهای پروژه کاردو
 * - تبدیل ارقام فارسی و عربی به انگلیسی
 * - حذف فاصله‌ها، خط تیره، پرانتز و کاراکترهای نامعتبر
 * - تبدیل پیش‌شماره‌های ۹۸+، ۰۰۹۸، ۹۸ به ۰
 * - افزودن صفر اول در صورت وارد کردن شماره موبایل ۱۰ رقمی بدون صفر (مثلاً ۹۱۲...)
 * - حفظ کامل صفر اول به عنوان رشته متنی
 */
export function normalizeCustomerPhone(input?: string | null): string {
  if (!input) return "";

  // ۱. تبدیل ارقام فارسی و عربی به انگلیسی
  let cleaned = faToEn(input);

  // ۲. دور ریختن هر چیزی جز رقم و +
  cleaned = cleaned.replace(/[^\d+]/g, "");

  if (!cleaned) return "";

  // ۳. پیش‌شماره‌های بین‌المللی ایران → ۰
  cleaned = cleaned
    .replace(/^\+98/, "0")
    .replace(/^0098/, "0")
    .replace(/^98(?=9\d{9}$)/, "0");

  // ۴. موبایل بدون صفر اول: 9121112233 → 09121112233
  if (/^9\d{9}$/.test(cleaned)) {
    cleaned = "0" + cleaned;
  }

  return cleaned;
}

/**
 * بررسی معتبر بودن شماره موبایل ایران (۱۱ رقم با پیش‌شماره ۰۹)
 */
export function isValidIranianMobile(phone: string): boolean {
  const norm = normalizeCustomerPhone(phone);
  return /^09\d{9}$/.test(norm);
}

/**
 * نمایش شماره با فرمت خوانا (مثال: 0912 345 6789)
 */
export function formatPhoneDisplay(phone?: string | null): string {
  if (!phone) return "—";
  const norm = normalizeCustomerPhone(phone);
  if (/^09\d{9}$/.test(norm)) {
    return `${norm.slice(0, 4)} ${norm.slice(4, 7)} ${norm.slice(7)}`;
  }
  return norm;
}
