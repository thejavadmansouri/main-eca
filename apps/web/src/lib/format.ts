// ابزارهای قالب‌بندی عدد و تاریخ (تاریخ جلالی با Intl خود مرورگر)

import { toDisplay, unitLabel } from "./currency";

export function formatNumber(n?: number | null): string {
  if (n === undefined || n === null) return "—";
  return n.toLocaleString("en-US");
}

export function formatPrice(n?: number | null): string {
  if (n === undefined || n === null) return "—";
  return n.toLocaleString("en-US");
}

export function formatDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian-nu-arabext", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(d);
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian-nu-arabext", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: "مدیر کل",
  MANAGER: "مدیر",
  STAFF: "کاربر",
  SALES: "فروشنده",
};

export const ACTION_LABELS: Record<string, string> = {
  IN: "ورود",
  OUT: "خروج",
  TRANSFER: "انتقال",
  ADJUST: "تعدیل",
  SALE: "فروش",
  RETURN: "مرجوع",
  COUNT: "شمارش",
};

export const ACTION_BADGE_CLASS: Record<string, string> = {
  IN: "bg-emerald-100 text-emerald-700",
  OUT: "bg-rose-100 text-rose-700",
  TRANSFER: "bg-sky-100 text-sky-700",
  ADJUST: "bg-amber-100 text-amber-700",
  SALE: "bg-violet-100 text-violet-700",
  RETURN: "bg-teal-100 text-teal-700",
  COUNT: "bg-slate-100 text-slate-700",
};

// =====================================================
// ارقام فارسی و پول — واحد از تنظیمات فروشگاه می‌آید (lib/currency.ts)
// =====================================================

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/** ارقام انگلیسی → فارسی، فقط برای نمایش. */
export function toFa(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return "—";
  return String(input).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
}

/**
 * قالب‌بندی خوانای شماره تماس به ارقام فارسی (مثل `۰۹۱۲ ۳۴۵ ۶۷۸۹`).
 * برای حفظ ترتیب ارقام در RTL، خروجی را داخل `span` با `dir="ltr"` رندر کنید.
 */
export function formatPhoneFa(phone?: string | null): string {
  if (!phone) return "—";
  const trimmed = phone.trim();
  if (!trimmed) return "—";
  const en = faToEn(trimmed);
  const clean = en.replace(/[\s\-()]/g, "");

  if (/^09\d{9}$/.test(clean)) {
    return toFa(`${clean.slice(0, 4)} ${clean.slice(4, 7)} ${clean.slice(7)}`);
  }
  if (/^\+989\d{9}$/.test(clean)) {
    return toFa(`+98 ${clean.slice(3, 6)} ${clean.slice(6, 9)} ${clean.slice(9)}`);
  }
  if (/^0\d{10}$/.test(clean)) {
    return toFa(`${clean.slice(0, 3)} ${clean.slice(3, 7)} ${clean.slice(7)}`);
  }
  return toFa(trimmed);
}

/**
 * ارقام فارسی/عربی → انگلیسی، و حذف جداکننده‌ها.
 * ورودی کاربر باید هم فارسی هم انگلیسی را قبول کند.
 */
export function faToEn(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

/** رشته‌ی تایپ‌شده‌ی کاربر → عدد. هر جداکننده و رقم فارسی را می‌پذیرد. */
export function parseNum(input: string): number {
  const cleaned = faToEn(input).replace(/[^\d-]/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/**
 * مبلغ با جداکننده‌ی هزارگان و ارقام فارسی — بدون کلمه‌ی واحد.
 * جداکننده باید «٬» فارسی باشد؛ کاماست انگلیسی کنار ارقام فارسی بد می‌نشیند.
 *
 * ورودی همیشه عددِ **دیتابیس** است و خروجی به واحدِ نمایشِ پنل تبدیل می‌شود.
 * تا وقتی مدیر واحد نمایش را عوض نکرده، این تبدیل بی‌اثر است.
 */
export function money(n?: number | null): string {
  if (n === null || n === undefined) return "—";
  return toFa(Math.round(toDisplay(n)).toLocaleString("en-US")).replace(/,/g, "٬");
}

/**
 * مبلغ کامل با واحد — واحد از تنظیمات فروشگاه می‌آید، نه از یک رشته‌ی ثابت.
 *
 * هر جا کنار عدد کلمه‌ی واحد لازم است باید این استفاده شود، نه چسباندنِ دستیِ
 * یک واحدِ ثابت به `money()` — آن الگو با عوض‌شدنِ واحدِ نمایش دروغ می‌شود.
 */
export function amount(n?: number | null): string {
  if (n === null || n === undefined) return "—";
  return `${money(n)} ${unitLabel()}`;
}

/** نام قبلی `amount`. نگه داشته شده تا فراخوانی‌های قدیمی نشکنند. */
export const rial = amount;

/** تعداد با ارقام فارسی و جداکننده ۳ رقم ۳ رقم. */
export function qty(n?: number | null): string {
  if (n === null || n === undefined) return "—";
  return toFa(n.toLocaleString("en-US")).replace(/,/g, "٬");
}

/**
 * فرمت هر عدد با جداکننده ۳ رقم ۳ رقم فارسی «٬».
 * ورودی می‌تواند عدد خام، رشته، یا null باشد.
 */
export function formatNumberFa(n?: number | string | null): string {
  if (n === null || n === undefined || n === "") return "—";
  const num = typeof n === "number" ? n : Number(faToEn(String(n)).replace(/[^\d.-]/g, ""));
  if (isNaN(num)) return String(n);
  return toFa(num.toLocaleString("en-US")).replace(/,/g, "٬");
}

/**
 * نمایش مبلغ از پیش‌محاسبه‌شده به تومان (بدون تبدیل مجدد واحد دیتابیس — مناسب هزینه‌های AI).
 */
export function formatToman(n?: number | null): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  if (n > 0 && n < 1) return "کمتر از ۱ تومان";
  return `${formatNumberFa(Math.round(n))} تومان`;
}

const ONES = ["", "یک", "دو", "سه", "چهار", "پنج", "شش", "هفت", "هشت", "نه"];
const TEENS = ["ده", "یازده", "دوازده", "سیزده", "چهارده", "پانزده", "شانزده", "هفده", "هجده", "نوزده"];
const TENS = ["", "", "بیست", "سی", "چهل", "پنجاه", "شصت", "هفتاد", "هشتاد", "نود"];
const HUNDREDS = ["", "صد", "دویست", "سیصد", "چهارصد", "پانصد", "ششصد", "هفتصد", "هشتصد", "نهصد"];
const SCALES = ["", "هزار", "میلیون", "میلیارد", "تریلیون"];

function convertThreeDigits(num: number): string {
  const parts: string[] = [];
  const h = Math.floor(num / 100);
  const remainder = num % 100;
  if (h > 0) parts.push(HUNDREDS[h]);
  if (remainder >= 10 && remainder < 20) {
    parts.push(TEENS[remainder - 10]);
  } else {
    const t = Math.floor(remainder / 10);
    const o = remainder % 10;
    if (t > 0) parts.push(TENS[t]);
    if (o > 0) parts.push(ONES[o]);
  }
  return parts.join(" و ");
}

/**
 * تبدیل عدد به حروف فارسی (جهت پیش‌نمایش مبالغ، چاپ چک و قرارداد).
 */
export function numberToWordsFa(num?: number | null): string {
  if (num === null || num === undefined) return "صفر";
  const n = Math.floor(Math.abs(num));
  if (n === 0) return "صفر";

  const chunks: number[] = [];
  let temp = n;
  while (temp > 0) {
    chunks.push(temp % 1000);
    temp = Math.floor(temp / 1000);
  }

  const words: string[] = [];
  for (let i = chunks.length - 1; i >= 0; i--) {
    const chunk = chunks[i];
    if (chunk > 0) {
      const chunkWord = convertThreeDigits(chunk);
      const scale = SCALES[i];
      words.push(scale ? `${chunkWord} ${scale}` : chunkWord);
    }
  }

  const result = words.join(" و ");
  return num < 0 ? `منفی ${result}` : result;
}

/** تاریخ شمسی کوتاه با ارقام فارسی: ۱۴۰۵/۰۵/۱۲ */
export function faDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian-nu-arabext", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/**
 * ساعت و دقیقه با ارقام فارسی: ۱۴:۰۶
 *
 * روی فاکتور لازم است نه تزئینی: وقتی یک مشتری در یک روز سه بار می‌خرد،
 * تاریخِ تنها هر سه ردیف را یکسان نشان می‌دهد و معلوم نیست کدام جلوتر بوده.
 */
export function faTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("fa-IR-u-nu-arabext", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

/** تاریخ و ساعت کنار هم: ۱۴۰۵/۰۵/۱۲ ۱۴:۰۶ */
export function faDateTime(iso?: string | null): string {
  if (!iso) return "—";
  return `${faDate(iso)} ${faTime(iso)}`;
}

export const PAYMENT_LABELS: Record<string, string> = {
  CASH: "نقد",
  CARD: "کارتخوان",
  CHEQUE: "چک",
  CREDIT: "نسیه",
};

export const INVOICE_STATUS_LABELS: Record<string, string> = {
  // فاکتورِ جاریِ یک حساب باز — تا تسویه نهایی نشده.
  OPEN: "حساب باز",
  CONFIRMED: "تأیید شده",
  // فاکتوری که اقلامش کامل مرجوع شده — فقط در فیلترِ صفحهٔ فاکتورها دیده می‌شود.
  RETURNED: "مرجوع‌شده",
  CANCELLED: "باطل شده",
};
