import { describe, expect, it } from "vitest";
import { licensedPage } from "./installation-modules";

describe("licensedPage — API/Web license parity (Stage 1 Addendum)", () => {
  it("در حالت توسعه‌دهنده (modules === null) همه صفحات مجازند", () => {
    expect(licensedPage("/admin/inbox", null)).toBe(true);
    expect(licensedPage("/admin/reports", null)).toBe(true);
    expect(licensedPage("/admin/hr", null)).toBe(true);
  });

  it("صفحه /admin/inbox برای قرارداد خالی یا صرفاً shop مسدود و برای هر ماژول عملیاتی باز است", () => {
    expect(licensedPage("/admin/inbox", [])).toBe(false);
    expect(licensedPage("/admin/inbox", ["shop"])).toBe(false);
    expect(licensedPage("/admin/inbox", ["hr"])).toBe(true);
    expect(licensedPage("/admin/inbox", ["production"])).toBe(true);
  });

  it("صفحه /admin/reports با API هم‌تراز است: production و hr مجاز، اما قرارداد خالی یا shop مسدود", () => {
    expect(licensedPage("/admin/reports", [])).toBe(false);
    expect(licensedPage("/admin/reports", ["shop"])).toBe(false);
    expect(licensedPage("/admin/reports", ["production"])).toBe(true);
    expect(licensedPage("/admin/reports", ["hr"])).toBe(true);
    expect(licensedPage("/admin/reports", ["inventory"])).toBe(true);
  });

  it("صفحات ماژولی (hr، wood-industry، appointments) فقط با ماژول خودشان باز هستند", () => {
    expect(licensedPage("/admin/hr", ["production"])).toBe(false);
    expect(licensedPage("/admin/hr", ["hr"])).toBe(true);
    expect(licensedPage("/admin/wood-industry", ["hr"])).toBe(false);
    expect(licensedPage("/admin/wood-industry", ["production"])).toBe(true);
    expect(licensedPage("/admin/appointments", ["production"])).toBe(false);
    expect(licensedPage("/admin/appointments", ["appointments"])).toBe(true);
  });
});
