import {
  PAYROLL_RATE_DEFAULTS,
  computeIncomeTax,
  defaultRatesFor,
  normalizeTaxBrackets,
} from './payroll-rates';

describe('payroll-rates', () => {
  it('مالیات تصاعدی را پله‌به‌پله حساب می‌کند', () => {
    const brackets = [
      { upTo: 10000000, rate: 0.1 },
      { upTo: 20000000, rate: 0.15 },
      { upTo: null, rate: 0.2 },
    ];

    // ۱۰ میلیون اول ۱۰٪ = ۱ میلیون
    expect(computeIncomeTax(10000000, brackets)).toBe(1000000);
    // ۱۰ م + ۱۰ م دوم ۱۵٪ = ۲.۵ میلیون
    expect(computeIncomeTax(20000000, brackets)).toBe(2500000);
    // ۳۰ میلیون: ۱ م + ۱.۵ م + ۲ م = ۴.۵ میلیون
    expect(computeIncomeTax(30000000, brackets)).toBe(4500000);
  });

  it('مبلغ منفی یا صفر مالیات ندارد', () => {
    const brackets = [{ upTo: null, rate: 0.3 }];
    expect(computeIncomeTax(0, brackets)).toBe(0);
    expect(computeIncomeTax(-5000, brackets)).toBe(0);
  });

  it('پله‌های نامعتبر را دور می‌ریزد و آخرین پله را بی‌سقف می‌کند', () => {
    const cleaned = normalizeTaxBrackets([
      { upTo: 50000000, rate: 0.2 },
      { upTo: 10000000, rate: 0.1 },
      { upTo: 20000000, rate: 5 }, // نرخ خارج از بازه
      { upTo: 30000000, rate: 0.15 },
    ]);

    expect(cleaned).toEqual([
      { upTo: 10000000, rate: 0.1 },
      { upTo: 30000000, rate: 0.15 },
      { upTo: null, rate: 0.2 },
    ]);
  });

  it('ورودی خراب به پیش‌فرض برمی‌گردد', () => {
    expect(normalizeTaxBrackets(null)).toEqual(
      defaultRatesFor(1405).taxBrackets,
    );
    expect(normalizeTaxBrackets('not-array')).toEqual(
      defaultRatesFor(1405).taxBrackets,
    );
  });

  it('برای سال بدون نرخ، نزدیک‌ترین سال قبل را برمی‌گرداند', () => {
    expect(defaultRatesFor(1404)).toBe(PAYROLL_RATE_DEFAULTS[1404]);
    expect(defaultRatesFor(1409)).toBe(PAYROLL_RATE_DEFAULTS[1405]);
    // سالی پیش از همهٔ پیش‌فرض‌ها: قدیمی‌ترین نرخ.
    expect(defaultRatesFor(1300)).toBe(PAYROLL_RATE_DEFAULTS[1403]);
  });

  it('حداقل دستمزد و معافیت هر سال نرخ مثبت دارد', () => {
    for (const rates of Object.values(PAYROLL_RATE_DEFAULTS)) {
      expect(rates.minimumDailyWage).toBeGreaterThan(0);
      expect(rates.taxExemptionMonthly).toBeGreaterThan(0);
      expect(rates.taxBrackets[rates.taxBrackets.length - 1]?.upTo).toBeNull();
    }
  });
});
