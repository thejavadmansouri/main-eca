import { describe, expect, it } from "vitest";

import {
  clampToRange,
  dragDeltaToValue,
  parseNumericInput,
  shouldWheelAdjust,
  snapToStep,
} from "./door-controls";

describe("کنترل عددی درب — رفتار Base UI Number Field بدون وابستگی جدید", () => {
  it("رقم فارسی و لاتین هر دو به یک عدد تبدیل می‌شوند", () => {
    expect(parseNumericInput("۴۰۰")).toBe(400);
    expect(parseNumericInput("400")).toBe(400);
    expect(parseNumericInput("۷۱۶٫۵")).toBe(716.5);
    expect(parseNumericInput("716.5")).toBe(716.5);
    expect(parseNumericInput(" ۱٬۲۰۰ ")).toBe(1200);
    expect(parseNumericInput("1,200")).toBe(1200);
  });

  it("ورودی نامعتبر عدد نمی‌سازد", () => {
    expect(parseNumericInput("")).toBeNull();
    expect(parseNumericInput("abc")).toBeNull();
    expect(parseNumericInput("۴۰۰mm")).toBeNull();
    expect(parseNumericInput("12.34.56")).toBeNull();
  });

  it("چرخ موس فقط وقتی فیلد فوکوس دارد و نشانگر روی آن است مقدار را تغییر می‌دهد", () => {
    expect(shouldWheelAdjust({ focused: true, hovered: true })).toBe(true);
    expect(shouldWheelAdjust({ focused: true, hovered: false })).toBe(false);
    expect(shouldWheelAdjust({ focused: false, hovered: true })).toBe(false);
    expect(shouldWheelAdjust({ focused: false, hovered: false })).toBe(false);
  });

  it("درگ افقی با گام مشخص مقدار را جابه‌جا می‌کند", () => {
    expect(dragDeltaToValue(20, 5)).toBe(25); // ۲۰ پیکسل / ۴ = ۵ گام × ۵
    expect(dragDeltaToValue(-12, 5)).toBe(-15);
    expect(dragDeltaToValue(3, 5)).toBe(0); // کمتر از یک گام کامل تغییر نمی‌کند
  });

  it("مقدار در بازه می‌ماند و به گام گرد می‌شود", () => {
    expect(clampToRange(1500, 100, 1200)).toBe(1200);
    expect(clampToRange(50, 100, 1200)).toBe(100);
    expect(snapToStep(403, 100, 5)).toBe(405);
    expect(snapToStep(402, 100, 5)).toBe(400);
  });
});