import { describe, it, expect } from "vitest";
import {
  normalizeCustomerPhone,
  isValidIranianMobile,
  formatPhoneDisplay,
} from "./phone-utils";

describe("Onboarding Phone Utils", () => {
  it("normalizes standard Iranian mobile phone numbers", () => {
    expect(normalizeCustomerPhone("09121234567")).toBe("09121234567");
  });

  it("handles Persian digits and converts them to standard ASCII digits", () => {
    expect(normalizeCustomerPhone("۰۹۱۲۱۲۳۴۵۶۷")).toBe("09121234567");
    expect(normalizeCustomerPhone("۰۹۱۳۱۵۱۶۷۸۹")).toBe("09131516789");
  });

  it("handles Arabic digits", () => {
    expect(normalizeCustomerPhone("٠٩١٢١٢٣٤٥٦٧")).toBe("09121234567");
  });

  it("preserves leading zero properly as a text string", () => {
    const res = normalizeCustomerPhone("09123456789");
    expect(res.startsWith("0")).toBe(true);
    expect(res).toBe("09123456789");
  });

  it("adds leading zero when 10 digits starting with 9 are provided", () => {
    expect(normalizeCustomerPhone("9123456789")).toBe("09123456789");
    expect(normalizeCustomerPhone("۹۱۲۳۴۵۶۷۸۹")).toBe("09123456789");
  });

  it("converts +98 and 0098 and 98 country code to leading 0", () => {
    expect(normalizeCustomerPhone("+989123456789")).toBe("09123456789");
    expect(normalizeCustomerPhone("00989123456789")).toBe("09123456789");
    expect(normalizeCustomerPhone("989123456789")).toBe("09123456789");
  });

  it("strips whitespace, dashes, and parentheses", () => {
    expect(normalizeCustomerPhone("0912 345 6789")).toBe("09123456789");
    expect(normalizeCustomerPhone("0912-345-6789")).toBe("09123456789");
    expect(normalizeCustomerPhone("(0912) 345 6789")).toBe("09123456789");
    expect(normalizeCustomerPhone(" ۰۹۱۲ ۳۴۵ ۶۷۸۹ ")).toBe("09123456789");
  });

  it("validates Iranian mobile numbers", () => {
    expect(isValidIranianMobile("09123456789")).toBe(true);
    expect(isValidIranianMobile("۰۹۱۲۳۴۵۶۷۸۹")).toBe(true);
    expect(isValidIranianMobile("9123456789")).toBe(true);
    expect(isValidIranianMobile("02133445566")).toBe(false); // landline
    expect(isValidIranianMobile("123")).toBe(false);
  });

  it("formats phone for display", () => {
    expect(formatPhoneDisplay("09123456789")).toBe("0912 345 6789");
    expect(formatPhoneDisplay("۰۹۱۲۳۴۵۶۷۸۹")).toBe("0912 345 6789");
    expect(formatPhoneDisplay("")).toBe("—");
  });
});
