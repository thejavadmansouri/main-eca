/**
 * نرخ‌ها، ضرایب و قوانین حقوق، دستمزد، بیمه، مالیات، مرخصی و احکام کارگزینی.
 *
 * این اعداد «پیش‌فرض» هستند تا سامانه بدون تنظیم دستی هم کار کند؛ منبعِ
 * رسمی همیشه رکورد `PayrollSetting` همان سال است که مدیر کل / ادمین از صفحهٔ
 * تنظیمات منابع انسانی یا حقوق ویرایش می‌کند. ارقام ریالی به ریال‌اند.
 */

export interface PayrollTaxBracket {
  /** سقف این پله (ریال)؛ آخرین پله `null` یعنی بدون سقف. */
  upTo: number | null;
  /** نرخ مالیات این پله، بین ۰ و ۱. */
  rate: number;
}

export interface PayrollRates {
  minimumDailyWage: number;
  housingAllowanceDefault: number;
  groceryAllowanceDefault: number;
  childAllowancePerChildDefault: number;
  maritalAllowanceDefault: number;
  seniorityAllowanceDefault: number;
  workerInsuranceRate: number;
  employerInsuranceRate: number;
  insuranceCeilingMultiplier: number;
  childAllowanceExemptFromInsurance: boolean;
  standardWorkingDaysPerMonth: number;
  monthlyWorkHours: number;
  dailyWorkHours: number;
  overtimeMultiplier: number;
  holidayMultiplier: number;
  nightShiftMultiplier: number;
  annualLeaveEntitlementDays: number;
  taxExemptionMonthly: number;
  taxBrackets: PayrollTaxBracket[];
  taminWorkshopCode?: string | null;
  taminWorkshopName?: string | null;
}

export const PAYROLL_RATE_DEFAULTS: Record<number, PayrollRates> = {
  1403: {
    minimumDailyWage: 2388728,
    housingAllowanceDefault: 9000000,
    groceryAllowanceDefault: 14000000,
    childAllowancePerChildDefault: 7166184,
    maritalAllowanceDefault: 5000000,
    seniorityAllowanceDefault: 2100000,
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
