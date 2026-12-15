import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import {
  JalaliDateRangePicker,
  computeJalaliPresetRange,
} from "./jalali-date-range-picker";
import {
  formatJalali,
  isLeapJalaliYear,
  isValidJalali,
  jalaliMonthLength,
  toGregorian,
  toIsoLocalDate,
  toJalali,
} from "@/lib/jalali";
import { jalaliFullDate, jalaliMonthBounds } from "@/lib/appointments-calendar";

afterEach(() => {
  cleanup();
});

describe("Jalali boundary parity (1403 leap, Nowruz 1405, Esfand 1405–1407)", () => {
  it("keeps jalali.ts and date-fns-jalali in exact agreement on 1403/12/30, 1405/01/01, and 1405–1407 Esfand boundaries", () => {
    // 1403 leap year (30 Esfand = 2025-03-20)
    const esfand1403_30 = toGregorian(1403, 12, 30);
    expect(toIsoLocalDate(esfand1403_30)).toBe("2025-03-20");
    expect(formatJalali(esfand1403_30)).toBe("۱۴۰۳/۱۲/۳۰");
    expect(jalaliFullDate(esfand1403_30)).toBe("۳۰/۱۲/۱۴۰۳");

    // Nowruz 1405 (1405/01/01 = 2026-03-21)
    const nowruz1405 = toGregorian(1405, 1, 1);
    expect(toIsoLocalDate(nowruz1405)).toBe("2026-03-21");
    expect(formatJalali(nowruz1405)).toBe("۱۴۰۵/۰۱/۰۱");
    expect(jalaliFullDate(nowruz1405)).toBe("۰۱/۰۱/۱۴۰۵");

    // 1405, 1406, 1407 are non-leap (29 Esfand); 1408 is leap (30 Esfand) in the 33-year cycle after 1403
    expect(isLeapJalaliYear(1405)).toBe(false);
    expect(jalaliMonthLength(1405, 12)).toBe(29);
    expect(isValidJalali(1405, 12, 29)).toBe(true);
    expect(isValidJalali(1405, 12, 30)).toBe(false);

    expect(isLeapJalaliYear(1406)).toBe(false);
    expect(jalaliMonthLength(1406, 12)).toBe(29);
    expect(isValidJalali(1406, 12, 29)).toBe(true);
    expect(isValidJalali(1406, 12, 30)).toBe(false);

    expect(isLeapJalaliYear(1407)).toBe(false);
    expect(jalaliMonthLength(1407, 12)).toBe(29);
    expect(isValidJalali(1407, 12, 29)).toBe(true);
    expect(isValidJalali(1407, 12, 30)).toBe(false);

    expect(isLeapJalaliYear(1408)).toBe(true);
    expect(jalaliMonthLength(1408, 12)).toBe(30);
    expect(isValidJalali(1408, 12, 30)).toBe(true);

    // Cross-check date-fns-jalali month bounds for Esfand 1405, 1406, 1407, 1408
    const b1405 = jalaliMonthBounds(toGregorian(1405, 12, 10));
    expect(toJalali(b1405.start)).toEqual({ jy: 1405, jm: 12, jd: 1 });
    expect(toJalali(b1405.end)).toEqual({ jy: 1405, jm: 12, jd: 29 });

    const b1406 = jalaliMonthBounds(toGregorian(1406, 12, 10));
    expect(toJalali(b1406.start)).toEqual({ jy: 1406, jm: 12, jd: 1 });
    expect(toJalali(b1406.end)).toEqual({ jy: 1406, jm: 12, jd: 29 });

    const b1407 = jalaliMonthBounds(toGregorian(1407, 12, 10));
    expect(toJalali(b1407.start)).toEqual({ jy: 1407, jm: 12, jd: 1 });
    expect(toJalali(b1407.end)).toEqual({ jy: 1407, jm: 12, jd: 29 });

    const b1408 = jalaliMonthBounds(toGregorian(1408, 12, 10));
    expect(toJalali(b1408.start)).toEqual({ jy: 1408, jm: 12, jd: 1 });
    expect(toJalali(b1408.end)).toEqual({ jy: 1408, jm: 12, jd: 30 });
  });

  it("computeJalaliPresetRange respects Esfand 29/30 across Nowruz 1404 and Nowruz 1405", () => {
    // Nowruz 1404 -> last_month is Esfand 1403 (30 days)
    const nowruz1404 = toGregorian(1404, 1, 1);
    expect(computeJalaliPresetRange("last_month", nowruz1404)).toEqual({
      from: toIsoLocalDate(toGregorian(1403, 12, 1)),
      to: toIsoLocalDate(toGregorian(1403, 12, 30)),
    });

    // Nowruz 1405 -> last_month is Esfand 1404 (29 days), this_year starts 1405/01/01
    const nowruz1405 = toGregorian(1405, 1, 1);
    expect(computeJalaliPresetRange("last_month", nowruz1405)).toEqual({
      from: toIsoLocalDate(toGregorian(1404, 12, 1)),
      to: toIsoLocalDate(toGregorian(1404, 12, 29)),
    });
    expect(computeJalaliPresetRange("this_year", nowruz1405)).toEqual({
      from: "2026-03-21",
      to: "2026-03-21",
    });
  });
});

describe("JalaliDateRangePicker", () => {
  it("renders Jalali range label without Gregorian 2026 leaks and emits matching ISO bounds on manual input", () => {
    const onChange = vi.fn();
    const { container } = render(
      <JalaliDateRangePicker
        from="2026-03-21"
        to="2026-04-04"
        onChange={onChange}
      />,
    );

    const trigger = container.querySelector('[data-slot="popover-trigger"]') as HTMLElement;
    expect(trigger).toBeTruthy();
    expect(trigger.textContent).toContain("۱۴۰۵/۰۱/۰۱ تا ۱۴۰۵/۰۱/۱۵");
    expect(trigger.textContent).not.toContain("2026");

    fireEvent.click(trigger);

    // All day/month/year inputs reflect Jalali 1405/01/01 .. 1405/01/15
    const dayInputs = screen.getAllByLabelText("روز") as HTMLInputElement[];
    const monthInputs = screen.getAllByLabelText("ماه") as HTMLInputElement[];
    const yearInputs = screen.getAllByLabelText("سال") as HTMLInputElement[];
    expect(dayInputs[0].value).toBe("1");
    expect(monthInputs[0].value).toBe("1");
    expect(yearInputs[0].value).toBe("1405");
    expect(dayInputs[1].value).toBe("15");

    // Edit 'to' day to 20 -> emits 1405/01/20 = 2026-04-09
    fireEvent.change(dayInputs[1], { target: { value: "۲۰" } });
    expect(onChange).toHaveBeenCalledWith({
      from: "2026-03-21",
      to: toIsoLocalDate(toGregorian(1405, 1, 20)),
    });
  });
});
