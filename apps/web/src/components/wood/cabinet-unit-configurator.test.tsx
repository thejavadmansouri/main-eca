import * as React from "react";
import { describe, expect, it, vi, beforeAll } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CabinetUnitConfigurator } from "./cabinet-unit-configurator";

beforeAll(() => {
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

describe("طراح و پیکربندی تعاملی یونیت کابینت (CabinetUnitConfigurator)", () => {
  it("رندر اولیه، تب‌های یونیت‌های ۶ گانه و محاسبهٔ میلی‌متری فضای مفید", () => {
    const handleAdd = vi.fn();
    const { container } = render(<CabinetUnitConfigurator onAddParts={handleAdd} />);

    // بررسی حضور عنوان و تب‌ها
    expect(screen.getByText("طراح و پیکربندی یونیت کابینت")).toBeDefined();
    expect(screen.getByText("یونیت زمینی")).toBeDefined();
    expect(screen.getByText("یونیت دیواری (هوایی)")).toBeDefined();
    expect(screen.getByText("یونیت کشودار")).toBeDefined();

    // بررسی محاسبهٔ عرض مفید پیش‌فرض برای عرض ۸۰۰ و بدنه ۱۸ میل: ۸۰۰ - ۳۶ = ۷۶۴
    expect(screen.getByText("مفید داخل: 764 mm")).toBeDefined();
    expect(screen.getByText("Inner = 764mm")).toBeDefined();
    expect(screen.getByText(/عرض طبقه متحرک با لقی استاندارد:/)).toBeDefined();
    expect(screen.getByText("762 mm")).toBeDefined();
  });

  it("تغییر عرض بیرونی به ۹۰۰mm و بدنه ۱۸ میل باعث محاسبهٔ آنی فضای مفید ۸۶۴mm می‌شود", () => {
    const handleAdd = vi.fn();
    const { container } = render(<CabinetUnitConfigurator onAddParts={handleAdd} />);

    const widthInput = container.querySelector("#unit-width-input") as HTMLInputElement;
    expect(widthInput).not.toBeNull();
    fireEvent.change(widthInput, { target: { value: "900" } });

    // بررسی به‌روزرسانی آنی فضای مفید به ۸۶۴ میلی‌متر و طبقه به ۸۶۲ میلی‌متر
    expect(screen.getByText("مفید داخل: 864 mm")).toBeDefined();
    expect(screen.getByText("Inner = 864mm")).toBeDefined();
    expect(screen.getByText("862 mm")).toBeDefined();
  });

  it("سوئیچ بین تب‌های نمای سه‌بعدی، نقشه CAD، لیست برش و یراق‌آلات بلوم", () => {
    const handleAdd = vi.fn();
    render(<CabinetUnitConfigurator onAddParts={handleAdd} />);

    // کلیک روی تب نقشه ارتوگرافیک
    const cadTab = screen.getAllByText("نقشه ارتوگرافیک اندازه‌دار")[0];
    fireEvent.click(cadTab);
    expect(screen.getByText("W = 800 mm")).toBeDefined();
    expect(screen.getByText("فضای مفید بین پهلوها: 764 mm")).toBeDefined();

    // کلیک روی تب لیست برش و نوار ۴ لبه
    const cutListTab = screen.getAllByText("لیست برش و نوار ۴ لبه")[0];
    fireEvent.click(cutListTab);
    expect(screen.getAllByText("بدنه چپ").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("بدنه راست").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("کف یونیت").length).toBeGreaterThanOrEqual(1);

    // کلیک روی تب یراق‌آلات بلوم
    const hardwareTab = screen.getAllByText("یراق‌آلات و کاتالوگ بلوم")[0];
    fireEvent.click(hardwareTab);
    expect(screen.getByText(/انتخاب مهندسی یراق‌آلات/)).toBeDefined();
    expect(screen.getByText(/CLIP top BLUMOTION/)).toBeDefined();
  });

  it("افزودن یونیت به سفارش ساخت قطعات لازم را تحویل می‌دهد", () => {
    const handleAdd = vi.fn();
    const { container } = render(<CabinetUnitConfigurator onAddParts={handleAdd} />);

    const addBtn = container.querySelector("button.bg-emerald-600") as HTMLButtonElement;
    expect(addBtn).not.toBeNull();
    fireEvent.click(addBtn);

    expect(handleAdd).toHaveBeenCalledTimes(1);
    const addedParts = handleAdd.mock.calls[0][0];
    expect(addedParts.length).toBeGreaterThanOrEqual(5);

    // بررسی قطعات ضروری یونیت در خروجی
    const hasLeftCarcass = addedParts.some((p: any) => p.name.includes("بدنه چپ"));
    const hasBottom = addedParts.some((p: any) => p.name.includes("کف"));
    expect(hasLeftCarcass).toBe(true);
    expect(hasBottom).toBe(true);
  });
});
