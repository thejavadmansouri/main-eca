import { creditLimitViolation } from './credit-limit';

describe('creditLimitViolation', () => {
  it('سقفِ تعیین‌نشده (صفر یا منفی) فروش را نمی‌بندد', () => {
    expect(creditLimitViolation(5_000_000, 9_000_000, 0)).toBeNull();
    expect(creditLimitViolation(5_000_000, 9_000_000, -1)).toBeNull();
  });

  it('فروشِ نقدی هرگز به سقف برخورد نمی‌کند', () => {
    expect(creditLimitViolation(50_000_000, 0, 1_000_000)).toBeNull();
  });

  it('خریدِ داخل سقف مجاز است', () => {
    expect(creditLimitViolation(1_000_000, 2_000_000, 10_000_000)).toBeNull();
  });

  it('تساویِ دقیق با سقف مجاز است، یکی بیشتر نه', () => {
    expect(creditLimitViolation(2_000_000, 3_000_000, 5_000_000)).toBeNull();

    const over = creditLimitViolation(2_000_000, 3_000_001, 5_000_000);
    expect(over).not.toBeNull();
    expect(over).toMatchObject({
      balance: 2_000_000,
      dueAmount: 3_000_001,
      creditLimit: 5_000_000,
      available: 3_000_000,
    });
  });

  it('ماندهٔ بستانکار اعتبارِ آزاد را بالا می‌برد', () => {
    // مانده ۲ میلیون بستانکار + فروش ۵ میلیون، سقف ۶ میلیون → مجاز
    expect(creditLimitViolation(-2_000_000, 5_000_000, 6_000_000)).toBeNull();
  });

  it('مشتریِ از قبل بدهکار با اعتبارِ آزادِ صفر رد می‌شود', () => {
    const v = creditLimitViolation(7_000_000, 500_000, 5_000_000);
    expect(v?.available).toBe(0);
  });
});
