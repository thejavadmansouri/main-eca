import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { CabinetDoorStep2 } from "./cabinet-door-step2";
import { cabinetDoorDefaults, materializeDoorRow } from "@/lib/design-library/door-row";
import type { CustomPartItem, TechnicalReadinessStatus } from "./step2-smart-product-configurator";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function makeExistingDoorRow(name = "درب اول"): CustomPartItem[] {
  const mat = materializeDoorRow({
    instanceId: "door-inst-1",
    templateCode: "KD-DOOR-FLAT",
    mode: "READY",
    name,
    count: 2,
    params: cabinetDoorDefaults(400, 716, 18),
  })!;
  return mat.parts.map((p) => ({ ...p, section: "DOOR" })) as CustomPartItem[];
}

describe("CabinetDoorStep2", () => {
  it("تغییرات در صف debounce را هنگام unmount به‌صورت خودکار ثبت (flush) می‌کند", () => {
    vi.useFakeTimers();
    let state: CustomPartItem[] = makeExistingDoorRow("درب اولیه");
    const setCustomUnits = vi.fn((update: CustomPartItem[] | ((prev: CustomPartItem[]) => CustomPartItem[])) => {
      state = typeof update === "function" ? update(state) : update;
    });

    const { unmount } = render(
      <CabinetDoorStep2
        customUnits={state}
        setCustomUnits={setCustomUnits}
        technicalReadinessStatus="READY_DESIGN"
        setTechnicalReadinessStatus={vi.fn()}
        doorMaterial="ام‌دی‌اف ۱۸ میل سفید"
      />,
    );

    // باز کردن ویرایشگر ردیف موجود
    fireEvent.click(screen.getAllByRole("button", { name: "ویرایش درب اولیه" })[0]);

    // تغییر نام ردیف که به‌صورت debounced (450ms) زمان‌بندی می‌شود
    const nameInput = screen.getByLabelText("نام ردیف (روی لیبل و برگهٔ ساخت)") as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "درب ویرایش‌شده پیش از خروج" } });

    // هنوز تایمر 450ms نرسیده، نباید ثبت شده باشد
    expect(setCustomUnits).not.toHaveBeenCalled();

    // unmount پیش از اتمام debounce باید تغییرات را flush کند نه دور بریزد
    unmount();

    expect(setCustomUnits).toHaveBeenCalledTimes(1);
    expect(state[0]?.unitName).toBe("درب ویرایش‌شده پیش از خروج");
  });

  it("در حالت ویرایش ردیف متن دکمه را «ذخیره تغییرات ردیف» و در حالت ردیف جدید «افزودن ردیف» نشان می‌دهد", () => {
    const initial = makeExistingDoorRow("درب کابینت تست");
    render(
      <CabinetDoorStep2
        customUnits={initial}
        setCustomUnits={vi.fn()}
        technicalReadinessStatus="READY_DESIGN"
        setTechnicalReadinessStatus={vi.fn()}
        doorMaterial="ام‌دی‌اف ۱۸ میل"
      />,
    );

    // ویرایش ردیف موجود -> دکمه باید «ذخیره تغییرات ردیف» باشد
    fireEvent.click(screen.getAllByRole("button", { name: "ویرایش درب کابینت تست" })[0]);
    expect(screen.getAllByRole("button", { name: /ذخیره تغییرات ردیف/ }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /افزودن ردیف/ })).toBeNull();

    // بستن و افزودن از طرح آماده -> دکمه باید «افزودن ردیف» باشد
    fireEvent.click(screen.getAllByRole("button", { name: /ذخیره تغییرات ردیف/ })[0]);
    fireEvent.click(screen.getByText("درب تخت").closest("button")!);
    expect(screen.getAllByRole("button", { name: /افزودن ردیف/ }).length).toBeGreaterThan(0);
  });

  it("با prop `hideReadinessSelector` گرید ۴کارتی وضعیت آمادگی فنی را پنهان می‌کند", () => {
    const props = {
      customUnits: [] as CustomPartItem[],
      setCustomUnits: vi.fn(),
      technicalReadinessStatus: "READY_DESIGN" as TechnicalReadinessStatus,
      setTechnicalReadinessStatus: vi.fn(),
      doorMaterial: "MDF ۱۶ میل",
    };

    const { rerender } = render(<CabinetDoorStep2 {...props} />);
    expect(screen.getByText(/طرح و نقشه آماده ساخت/)).toBeTruthy();
    expect(screen.getByText(/اندازه‌های دریافتی از همکار/)).toBeTruthy();

    rerender(<CabinetDoorStep2 {...props} hideReadinessSelector />);
    expect(screen.queryByText(/طرح و نقشه آماده ساخت/)).toBeNull();
    expect(screen.queryByText(/اندازه‌های دریافتی از همکار/)).toBeNull();
  });

  it("جنس prop `doorMaterial` را روی لنگه‌های درب بدون جنس مشخص اعمال می‌کند اما شیشه را تغییر نمی‌دهد", () => {
    let state: CustomPartItem[] = [];
    const setCustomUnits = vi.fn((update: CustomPartItem[] | ((prev: CustomPartItem[]) => CustomPartItem[])) => {
      state = typeof update === "function" ? update(state) : update;
    });

    render(
      <CabinetDoorStep2
        customUnits={state}
        setCustomUnits={setCustomUnits}
        technicalReadinessStatus="READY_DESIGN"
        setTechnicalReadinessStatus={vi.fn()}
        doorMaterial="روکش گردو طبیعی ۱۸ میل"
      />,
    );

    // افزودن سریع درب
    fireEvent.click(screen.getByRole("button", { name: /افزودن درب/ }));
    expect(state).toHaveLength(1);
    expect(state[0]?.material).toBe("روکش گردو طبیعی ۱۸ میل");
    expect(state[0]?.rawMaterial).toBe("روکش گردو طبیعی ۱۸ میل");

    // افزودن درب شیشه‌خور: قاب‌ها doorMaterial می‌گیرند ولی شیشه GLASS باقی می‌ماند
    fireEvent.click(screen.getByText("درب شیشه‌خور").closest("button")!);
    const glassLeafParts = state.filter((p) => p.designInstanceId !== state[0]?.designInstanceId);
    const framePart = glassLeafParts.find((p) => p.partCategory === "FRONT");
    const glassPart = glassLeafParts.find((p) => p.partCategory === "GLASS");
    expect(framePart?.material).toBe("روکش گردو طبیعی ۱۸ میل");
    expect(glassPart?.material).toContain("GLASS");
  });

  it("تمام ۳۴ مدل پلاس چوب را نمایش می‌دهد، با انتخاب DN 2038 و DL 2094 ردیف CNC یک‌تکه ۲۵ میل می‌سازد و کد RAL را بدون دست‌کاری realSampleCode ثبت می‌کند", () => {
    vi.useFakeTimers();
    let state: CustomPartItem[] = [];
    const setCustomUnits = vi.fn((update: CustomPartItem[] | ((prev: CustomPartItem[]) => CustomPartItem[])) => {
      state = typeof update === "function" ? update(state) : update;
    });

    render(
      <CabinetDoorStep2
        customUnits={state}
        setCustomUnits={setCustomUnits}
        technicalReadinessStatus="READY_DESIGN"
        setTechnicalReadinessStatus={vi.fn()}
        doorMaterial="ام‌دی‌اف خام ۲۵ میل"
      />,
    );

    // کاتالوگ ۳۴ مدل و وضعیت صادقانهٔ انتخاب‌نشدن رنگ RAL قابل مشاهده است
    expect(screen.getByText(/کاتالوگ ۳۴ مدل درب CNC پلاس چوب/)).toBeTruthy();
    expect(screen.getAllByTestId("ral-status-unassigned").length).toBeGreaterThan(0);

    // انتخاب DN 2038 (۲۵ میل، قاب‌دار یک‌تکه CNC)
    fireEvent.click(screen.getByRole("button", { name: /انتخاب طرح DN 2038/ }));
    expect(state).toHaveLength(1);
    expect(state[0]?.doorModelCode).toBe("DN 2038");
    expect(state[0]?.thicknessMm).toBe(25);
    expect(state[0]?.isCnc).toBe(true);
    expect(state[0]?.design?.templateCode).toBe("KD-CAB-DOOR-SHAKER-CNC");
    expect(state[0]?.designOps?.length).toBeGreaterThan(0);
    expect(state[0]?.material).toBe("ام‌دی‌اف خام ۲۵ میل");
    expect(state[0]?.design?.params?.realSampleCode).toBeUndefined();

    // اختصاص کد رنگ استاندارد RAL 7035 در ویرایشگر ردیف
    fireEvent.click(screen.getByRole("button", { name: /انتخاب رنگ RAL 7035/ }));
    vi.runAllTimers();
    expect(state[0]?.ralCode).toBe("RAL 7035");
    expect(state[0]?.colorAssignMode).toBe("RAL");
    expect(state[0]?.designSnapshot?.material?.displayColor).toBe("#D7D7D7");
    expect(state[0]?.material).toBe("ام‌دی‌اف خام ۲۵ میل");

    // بازگشت به فهرست و انتخاب DL 2094 (شیاردار فلوت ۲۵ میل)
    fireEvent.click(screen.getAllByRole("button", { name: /افزودن ردیف/ })[0]);
    fireEvent.click(screen.getByRole("button", { name: /انتخاب طرح DL 2094/ }));
    expect(state).toHaveLength(2);
    expect(state[1]?.doorModelCode).toBe("DL 2094");
    expect(state[1]?.thicknessMm).toBe(25);
    expect(state[1]?.design?.templateCode).toBe("KD-DOOR-GROOVE-V");
    expect(state[1]?.designOps?.length).toBeGreaterThan(0);
  });

  it("افزودن سریع (`quickAdd`) کد RAL انتخاب‌شده در فهرست را اعمال می‌کند و تغییر RAL در فهرست با ردیف‌های موجود همگام می‌ماند", () => {
    let state: CustomPartItem[] = [];
    const setCustomUnits = vi.fn((update: CustomPartItem[] | ((prev: CustomPartItem[]) => CustomPartItem[])) => {
      state = typeof update === "function" ? update(state) : update;
    });

    const { rerender } = render(
      <CabinetDoorStep2
        customUnits={state}
        setCustomUnits={setCustomUnits}
        technicalReadinessStatus="READY_DESIGN"
        setTechnicalReadinessStatus={vi.fn()}
        doorMaterial="ام‌دی‌اف ۱۸ میل سفید"
      />,
    );

    // انتخاب RAL 7035 پیش از افزودن سریع
    fireEvent.click(screen.getByRole("button", { name: /انتخاب رنگ RAL 7035/ }));
    fireEvent.click(screen.getByRole("button", { name: /افزودن درب/ }));

    expect(state).toHaveLength(1);
    expect(state[0]?.ralCode).toBe("RAL 7035");
    expect(state[0]?.colorAssignMode).toBe("RAL");
    expect(state[0]?.design?.params?.ralCode).toBe("RAL 7035");
    expect(state[0]?.designSnapshot?.material?.displayColor).toBe("#D7D7D7");

    rerender(
      <CabinetDoorStep2
        customUnits={state}
        setCustomUnits={setCustomUnits}
        technicalReadinessStatus="READY_DESIGN"
        setTechnicalReadinessStatus={vi.fn()}
        doorMaterial="ام‌دی‌اف ۱۸ میل سفید"
      />,
    );

    // تغییر RAL در نمای فهرست باید ردیف موجود را نیز به‌روزرسانی کند
    fireEvent.click(screen.getByRole("button", { name: /انتخاب رنگ RAL 9010/ }));
    expect(state[0]?.ralCode).toBe("RAL 9010");
    expect(state[0]?.design?.params?.ralCode).toBe("RAL 9010");
    expect(state[0]?.designSnapshot?.material?.displayColor).toBe("#FFFFFF");
  });
});
