import { describe, expect, it } from "vitest";

import { FALLBACK_PAYROLL_RATES, computeIncomeTax } from "./payroll";

describe("پیش‌نمایش محاسبهٔ حقوق در پنل", () => {
  it("مالیات تصاعدی را مثل سرور پله‌به‌پله حساب می‌کند", () => {
    const brackets = [
      { upTo: 10000000, rate: 0.1 },
      { upTo: 20000000, rate: 0.15 },
      { upTo: null, rate: 0.2 },
    ];

    expect(computeIncomeTax(10000000, brackets)).toBe(1000000);
    expect(computeIncomeTax(20000000, brackets)).toBe(2500000);
    expect(computeIncomeTax(30000000, brackets)).toBe(4500000);
  });

  it("برای درآمد زیر معافیت مالیات صفر است", () => {
    expect(computeIncomeTax(0, FALLBACK_PAYROLL_RATES.taxBrackets)).toBe(0);
    expect(computeIncomeTax(-1, FALLBACK_PAYROLL_RATES.taxBrackets)).toBe(0);
  });

  it("آخرین پلهٔ پیش‌فرض بی‌سقف است", () => {
    const last =
      FALLBACK_PAYROLL_RATES.taxBrackets[
        FALLBACK_PAYROLL_RATES.taxBrackets.length - 1
      ];
    expect(last.upTo).toBeNull();
  });
});
