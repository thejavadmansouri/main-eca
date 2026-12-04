/**
 * محاسبه‌های مشترک حقوق در سمت پنل.
 *
 * سرور منبع اصلی است؛ این توابع فقط پیش‌نمایش زندهٔ فرم ویرایش فیش را با همان
 * قواعد هم‌سو می‌کنند تا عدد نمایش‌داده‌شده با عدد ذخیره‌شده یکی باشد.
 */

export interface PayrollTaxBracket {
  upTo: number | null;
  rate: number;
}

/** پیش‌فرض هم‌سو با `apps/api/src/hr/payroll-rates.ts`. */
export const FALLBACK_PAYROLL_RATES = {
  minimumDailyWage: 3850000,
  taxExemptionMonthly: 180000000,
  taxBrackets: [
    { upTo: 25000000, rate: 0.1 },
    { upTo: 50000000, rate: 0.15 },
    { upTo: 75000000, rate: 0.2 },
    { upTo: null, rate: 0.3 },
  ] as PayrollTaxBracket[],
};

/** مالیات تصاعدی ماهانه روی مبلغ مشمول (پس از کسر معافیت). */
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
