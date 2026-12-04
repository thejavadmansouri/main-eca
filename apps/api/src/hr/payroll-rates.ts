/**
 * نرخ‌های قانونی حقوق و دستمزد.
 *
 * این اعداد «پیش‌فرض» هستند تا سامانه بدون تنظیم دستی هم کار کند؛ منبعِ
 * رسمی همیشه رکورد `PayrollSetting` همان سال است که ADMIN از صفحهٔ حقوق
 * ویرایش می‌کند. ارقام به ریال‌اند.
 */

export interface PayrollTaxBracket {
  /** سقف این پله (ریال)؛ آخرین پله `null` یعنی بدون سقف. */
  upTo: number | null;
  /** نرخ مالیات این پله، بین ۰ و ۱. */
  rate: number;
}

export interface PayrollRates {
  minimumDailyWage: number;
  taxExemptionMonthly: number;
  taxBrackets: PayrollTaxBracket[];
}

/**
 * ۱۴۰۳: حداقل دستمزد روزانه ۲,۳۸۸,۷۲۸ ریال (۷۱,۶۶۱,۸۴۰ ماهانه).
 * ۱۴۰۴ و ۱۴۰۵: ارقام پیش‌فرضِ قابل ویرایش؛ پیش از اجرا با بخشنامهٔ سال
 * تطبیق داده شوند (حداقل دستمزد ۱۴۰۵ هنوز در کد به‌روزرسانی نشده و همان
 * رقم ۱۴۰۴ نگه داشته شده است).
 */
export const PAYROLL_RATE_DEFAULTS: Record<number, PayrollRates> = {
  1403: {
    minimumDailyWage: 2388728,
    taxExemptionMonthly: 120000000,
    taxBrackets: [
      { upTo: 10000000, rate: 0.1 },
      { upTo: 14000000, rate: 0.15 },
      { upTo: 23000000, rate: 0.2 },
      { upTo: null, rate: 0.3 },
    ],
  },
  1404: {
    minimumDailyWage: 3850000,
    taxExemptionMonthly: 144000000,
    taxBrackets: [
      { upTo: 20000000, rate: 0.1 },
      { upTo: 40000000, rate: 0.15 },
      { upTo: 60000000, rate: 0.2 },
      { upTo: null, rate: 0.3 },
    ],
  },
  1405: {
    minimumDailyWage: 3850000,
    taxExemptionMonthly: 180000000,
    taxBrackets: [
      { upTo: 25000000, rate: 0.1 },
      { upTo: 50000000, rate: 0.15 },
      { upTo: 75000000, rate: 0.2 },
      { upTo: null, rate: 0.3 },
    ],
  },
};

/** نزدیک‌ترین نرخ پیش‌فرض (سال مساوی یا پیش‌تر) برای سالی که تنظیم نشده است. */
export function defaultRatesFor(year: number): PayrollRates {
  const years = Object.keys(PAYROLL_RATE_DEFAULTS)
    .map(Number)
    .sort((a, b) => a - b);
  const chosen = years.filter((y) => y <= year).pop() ?? years[0];
  return PAYROLL_RATE_DEFAULTS[chosen];
}

/**
 * پله‌های ذخیره‌شده در دیتابیس را امن می‌کند: فقط شکل معتبر، مرتب‌شده و با
 * آخرین پلهٔ بی‌سقف. ورودی نامعتبر به پیش‌فرض برمی‌گردد تا محاسبه هرگز
 * با داده‌ی خراب انجام نشود.
 */
export function normalizeTaxBrackets(input: unknown): PayrollTaxBracket[] {
  if (!Array.isArray(input) || input.length === 0) {
    return defaultRatesFor(1405).taxBrackets;
  }

  const parsed: PayrollTaxBracket[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as { upTo?: unknown; rate?: unknown };
    const rate = Number(item.rate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 1) continue;
    const upTo =
      item.upTo === null || item.upTo === undefined ? null : Number(item.upTo);
    if (upTo !== null && (!Number.isFinite(upTo) || upTo < 0)) continue;
    parsed.push({ upTo, rate });
  }

  if (parsed.length === 0) return defaultRatesFor(1405).taxBrackets;

  parsed.sort((a, b) => {
    if (a.upTo === null) return 1;
    if (b.upTo === null) return -1;
    return a.upTo - b.upTo;
  });

  // پله‌های میانی باید سقف داشته باشند؛ آخرین پله بی‌سقف می‌شود.
  return parsed.map((b, i) => ({
    upTo: i === parsed.length - 1 ? null : b.upTo,
    rate: b.rate,
  }));
}

/** مالیات تصاعدیِ ماهانه روی مبلغ مشمول (پس از کسر معافیت). */
export function computeIncomeTax(
  taxableAmount: number,
  brackets: PayrollTaxBracket[],
): number {
  let remaining = Math.max(0, taxableAmount);
  let previousCeiling = 0;
  let tax = 0;

  for (const bracket of brackets) {
    if (remaining <= 0) break;
    const ceiling = bracket.upTo === null ? Infinity : bracket.upTo;
    const slice = Math.min(remaining, Math.max(0, ceiling - previousCeiling));
    if (slice <= 0) {
      previousCeiling = ceiling;
      continue;
    }
    tax += slice * bracket.rate;
    remaining -= slice;
    previousCeiling = ceiling;
  }

  return Math.round(tax);
}
