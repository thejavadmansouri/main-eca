/**
 * محاسبه‌های مشترک حقوق و مرخصی در سمت پنل.
 *
 * سرور منبع اصلی است؛ این توابع پیش‌نمایش زندهٔ فرم‌ها را با همان قواعد سرور
 * هم‌سو می‌کنند تا عدد نمایش‌داده‌شده با عدد ذخیره‌شده یکی باشد.
 */

export interface PayrollTaxBracket {
  upTo: number | null;
  rate: number;
}

/** پیش‌فرض هم‌سو با `apps/api/src/hr/payroll-rates.ts`. */
export const FALLBACK_PAYROLL_RATES = {
  minimumDailyWage: 3850000,
  housingAllowanceDefault: 12000000,
  groceryAllowanceDefault: 18000000,
  childAllowancePerChildDefault: 11550000,
  maritalAllowanceDefault: 6500000,
  seniorityAllowanceDefault: 3000000,
  workerInsuranceRate: 0.07,
  employerInsuranceRate: 0.23,
  insuranceCeilingMultiplier: 7,
  childAllowanceExemptFromInsurance: true,
  standardWorkingDaysPerMonth: 30,
  monthlyWorkHours: 220,
  dailyWorkHours: 8,
  overtimeMultiplier: 1.4,
  holidayMultiplier: 1.4,
  nightShiftMultiplier: 0.35,
  annualLeaveEntitlementDays: 30,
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

/** تبدیل رشته تاریخ («YYYY-MM-DD» یا ISO) به شماره روز تقویمی UTC. */
function parseUtcDayIndex(iso?: string | null): number | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (ymd) {
    const ms = Date.UTC(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
    return Number.isNaN(ms) ? null : Math.floor(ms / 86400000);
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return Math.floor(d.getTime() / 86400000);
}

/**
 * محاسبه خودکار تعداد روزهای مرخصی (با احتساب روز شروع و روز پایان) از روی بازهٔ تاریخ.
 * کاربر اجازه تغییر دستی تعداد روزها را ندارد و سیستم دقیقاً همین عدد را ثبت می‌کند.
 */
export function computeInclusiveLeaveDays(
  startDate?: string | null,
  endDate?: string | null,
): { days: number | null; error: "END_BEFORE_START" | null } {
  const startDay = parseUtcDayIndex(startDate);
  const endDay = parseUtcDayIndex(endDate);
  if (startDay === null || endDay === null) {
    return { days: null, error: null };
  }
  if (endDay < startDay) {
    return { days: null, error: "END_BEFORE_START" };
  }
  return { days: endDay - startDay + 1, error: null };
}
