import * as React from "react";
import { describe, expect, it, vi, beforeAll, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { CabinetUnitConfigurator } from "./cabinet-unit-configurator";

beforeAll(() => {
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => {
  cleanup();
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

  it("از دوران‌های واقعی CSS 3D برای بدنه‌ها و طبقات استفاده می‌کند و وادارها و نماهای انتهایی را در 3D و CAD رندر می‌کند", () => {
    const handleAdd = vi.fn();
    const { container } = render(
      <CabinetUnitConfigurator
        onAddParts={handleAdd}
        doorMaterial="هایگلاس سفید ۱۸ میل"
        bodyMaterial="ملامینه سفید ۱۶ میل"
      />,
    );

    // بررسی دوران‌های CSS 3D روی بدنه‌ها (rotateY) و کف/طاق (rotateX)
    const leftCarcass = container.querySelector('[data-part-id="carcass-left"]') as HTMLElement;
    const rightCarcass = container.querySelector('[data-part-id="carcass-right"]') as HTMLElement;
    const bottomPanel = container.querySelector('[data-part-id="bottom"]') as HTMLElement;
    const topPanel = container.querySelector('[data-part-id="top"]') as HTMLElement;

    expect(leftCarcass?.style.transform).toContain("rotateY(-90deg)");
    expect(rightCarcass?.style.transform).toContain("rotateY(90deg)");
    expect(bottomPanel?.style.transform).toContain("rotateX(-90deg)");
    expect(topPanel?.style.transform).toContain("rotateX(90deg)");

    // افزودن وادار عمودی و فعال‌سازی نماهای انتهایی چپ و راست
    const dividersInput = screen.getByLabelText("وادار عمودی") as HTMLInputElement;
    fireEvent.change(dividersInput, { target: { value: "1" } });
    fireEvent.click(screen.getByLabelText("نمای انتهایی چپ"));
    fireEvent.click(screen.getByLabelText("نمای انتهایی راست"));

    const divider3d = container.querySelector('[data-part-id="divider-1"]') as HTMLElement;
    const leftEnd3d = container.querySelector('[data-part-id="end-panel-left"]') as HTMLElement;
    const rightEnd3d = container.querySelector('[data-part-id="end-panel-right"]') as HTMLElement;
    expect(divider3d?.style.transform).toContain("rotateY(90deg)");
    expect(leftEnd3d?.style.transform).toContain("rotateY(-90deg)");
    expect(rightEnd3d?.style.transform).toContain("rotateY(90deg)");

    // بررسی رندر در تب CAD
    fireEvent.click(screen.getAllByText("نقشه ارتوگرافیک اندازه‌دار")[0]);
    expect(container.querySelector('[data-testid="cad-divider-1"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="cad-left-end-panel"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="cad-right-end-panel"]')).not.toBeNull();
    expect(screen.getByText(/ارتفاع =/)).toBeTruthy();

    // بررسی برچسب‌های فارسی لیست برش (بدون برچسب‌های انگلیسی خام)
    fireEvent.click(screen.getAllByText("لیست برش و نوار ۴ لبه")[0]);
    expect(screen.getAllByText("بدنه").length).toBeGreaterThan(0);
    expect(screen.queryByText("CARCASS")).toBeNull();
    expect(screen.queryByText("VERTICAL")).toBeNull();

    // بررسی انتقال جنس بدنه و درب به قطعات خروجی
    const addBtn = container.querySelector("button.bg-emerald-600") as HTMLButtonElement;
    fireEvent.click(addBtn);
    const addedParts = handleAdd.mock.calls[0][0];
    const bodyPart = addedParts.find((p: any) => p.name.includes("بدنه چپ"));
    const doorPart = addedParts.find((p: any) => p.partCategory === "FRONT" && p.installMeta?.usageKind === "CABINET_DOOR");
    expect(bodyPart.material).toBe("ملامینه سفید ۱۶ میل");
    expect(doorPart.material).toBe("هایگلاس سفید ۱۸ میل");
    expect(doorPart.design?.params?.doorMaterial).toBe("هایگلاس سفید ۱۸ میل");
    expect(bodyPart.design?.params?.bodyMaterial).toBe("ملامینه سفید ۱۶ میل");
  });

  it("یونیت کنج (L شکل) را در نمای ۳D و نمای پلان L شکل در CAD رندر می‌کند", () => {
    const handleAdd = vi.fn();
    const { container } = render(<CabinetUnitConfigurator onAddParts={handleAdd} />);

    fireEvent.click(screen.getByText("یونیت کنج (L شکل)"));

    expect(container.querySelector('[data-part-id="corner-return-outer"]')).not.toBeNull();
    expect(container.querySelector('[data-part-id="corner-return-inner"]')).not.toBeNull();
    expect(container.querySelector('[data-part-id="corner-return-end"]')).not.toBeNull();
    expect(container.querySelector('[data-part-id="corner-return-bottom"]')).not.toBeNull();
    expect(container.querySelector('[data-part-id="corner-return-top"]')).not.toBeNull();

    fireEvent.click(screen.getAllByText("نقشه ارتوگرافیک اندازه‌دار")[0]);
    expect(container.querySelector('[data-testid="cad-corner-l-plan"]')).not.toBeNull();
    expect(screen.getByText(/نمای پلان L شکل از بالا/)).toBeTruthy();
  });

  it("در بخش درب و پیشانی نما، انتخاب طرح پلاس چوب و کد رنگ RAL و ضخامت ۲۵ میل را بدون بازنویسی جنس درب اعمال می‌کند", () => {
    const handleAdd = vi.fn();
    const { container } = render(
      <CabinetUnitConfigurator
        onAddParts={handleAdd}
        doorMaterial="ام‌دی‌اف پلی‌اورتان سفید ۲۵ میل"
        bodyMaterial="ملامینه سفید ۱۶ میل"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /انتخاب طرح درب/ }));
    fireEvent.click(screen.getByRole("button", { name: /انتخاب طرح DN 2038/ }));
    fireEvent.click(screen.getByRole("button", { name: /باز کردن پالت RAL/ }));
    fireEvent.click(screen.getByRole("button", { name: /انتخاب رنگ RAL 7035/ }));

    const addBtn = container.querySelector("button.bg-emerald-600") as HTMLButtonElement;
    fireEvent.click(addBtn);

    expect(handleAdd).toHaveBeenCalledTimes(1);
    const addedParts = handleAdd.mock.calls[0][0];
    const doorPart = addedParts.find((p: any) => p.partCategory === "FRONT" && p.installMeta?.usageKind === "CABINET_DOOR");
    expect(doorPart).toBeTruthy();
    expect(doorPart.thicknessMm).toBe(25);
    expect(doorPart.doorModelCode).toBe("DN 2038");
    expect(doorPart.ralCode).toBe("RAL 7035");
    expect(doorPart.colorAssignMode).toBe("RAL");
    expect(doorPart.isCnc).toBe(true);
    expect(doorPart.material).toBe("ام‌دی‌اف پلی‌اورتان سفید ۲۵ میل");
    expect(doorPart.designSnapshot?.material?.displayColor).toBe("#D7D7D7");
  }, 15_000);
});
