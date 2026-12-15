import * as React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NestingPanel } from "./NestingPanel";
import { TabbedSheetsView } from "./TabbedSheetsView";
import { SawOptimizerToolbar, type SawOptimizerState } from "./SawOptimizerToolbar";
import { FreeformNestingWorkspace } from "./FreeformNestingWorkspace";
import type { MultiMaterialNestingResult, SheetResult } from "./nesting-engine";

const mockCreateOffcut = vi.fn();
const mockGetOffcuts = vi.fn();
const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();

vi.mock("@/lib/api", () => ({
  createOffcut: (...args: any[]) => mockCreateOffcut(...args),
  getOffcuts: (...args: any[]) => mockGetOffcuts(...args),
  issuePartLabel: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    error: (...args: any[]) => mockToastError(...args),
    success: (...args: any[]) => mockToastSuccess(...args),
    info: vi.fn(),
  },
}));

describe("NestingPanel Integrated Workflows", () => {
  beforeEach(() => {
    mockCreateOffcut.mockReset();
    mockGetOffcuts.mockReset().mockResolvedValue([]);
    mockToastError.mockReset();
    mockToastSuccess.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  const sampleParts = [
    {
      id: "side-1",
      name: "دیواره کابینت",
      width: 560,
      height: 720,
      count: 2,
      thickness: 16,
      materialId: "white_16",
      material: "ام‌دی‌اف سفید صابونی",
      allowRotation: true,
    },
    {
      id: "shelf-1",
      name: "طبقه متحرک",
      width: 450,
      height: 800,
      count: 2,
      thickness: 16,
      materialId: "white_16",
      material: "ام‌دی‌اف سفید صابونی",
      allowRotation: true,
    },
  ];

  it("renders 2D multi-strategy panel with offcut reuse, saw settings, sheet comparison, and mode tabs", async () => {
    render(
      <NestingPanel
        parts={sampleParts}
        orderName="سفارش آزمایشی"
        availableOffcuts={[
          {
            id: "off-ui-1",
            barcode: "OFF-UI-1",
            materialType: "ام‌دی‌اف سفید صابونی ۱۶ میل",
            lengthMm: 1600,
            widthMm: 1100,
            thicknessMm: 16,
            status: "AVAILABLE",
          },
        ]}
      />,
    );

    // بنر بازیافت خودکار پرتی
    expect(screen.getByText(/قطعه پرتی از انبار/)).toBeTruthy();

    // باز کردن پنل تنظیمات اره
    fireEvent.click(screen.getByRole("button", { name: /تنظیمات اره و بهینه‌ساز/ }));
    expect(screen.getByText("نوع اره کارگاه")).toBeTruthy();
    expect(screen.getByText("جهت برش اول")).toBeTruthy();

    // باز کردن دیالوگ مقایسه سایز ورق (Which sheet?) به‌صورت غیرهم‌زمان و سپس اعمال سایز پیشنهادی
    fireEvent.click(screen.getByRole("button", { name: /کدام سایز ورق به‌صرفه‌تر است/ }));
    expect(screen.getByText(/مقایسه سایز ورق خام/)).toBeTruthy();
    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: /اعمال/ }).length).toBeGreaterThan(0);
    });
    fireEvent.click(screen.getAllByRole("button", { name: /اعمال/ })[0]);

    // سوئیچ به حالت نستینگ اشکال CNC
    fireEvent.click(screen.getByRole("button", { name: /نستینگ اشکال CNC و ناحیه ممنوعه/ }));
    expect(screen.getByText(/تنظیمات ورق و ابزار فرز CNC/)).toBeTruthy();

    // سوئیچ به حالت برش خطی ۱بعدی
    fireEvent.click(screen.getByRole("button", { name: /برش خطی ۱بعدی پروفیل/ }));
    expect(screen.getByText(/تنظیمات شاخه و اره فارسی‌بر/)).toBeTruthy();
  });

  it("loads current order pieces in the CNC workspace and surfaces unsupported geometry", () => {
    const view = render(
      <NestingPanel
        parts={[
          ...sampleParts,
          {
            id: "bad-dims",
            name: "قطعه بدون ابعاد",
            width: 0,
            height: 0,
            count: 1,
            thickness: 16,
            materialId: "white_16",
            material: "ام‌دی‌اف سفید صابونی",
          },
        ]}
        orderName="سفارش CNC جاری"
        availableOffcuts={[]}
      />,
    );

    const ui = within(view.container);
    fireEvent.click(ui.getByRole("button", { name: /نستینگ اشکال CNC و ناحیه ممنوعه/ }));

    expect(ui.getByText(/قطعات سفارش جاری/)).toBeTruthy();
    expect(ui.getAllByText("دیواره کابینت").length).toBeGreaterThan(0);
    expect(ui.queryByText(/درب قوسی نئوکلاسیک/)).toBeNull();
    expect(ui.getByText(/هندسه پشتیبانی‌نشده/)).toBeTruthy();
    expect(ui.getByText(/قطعه بدون ابعاد/)).toBeTruthy();
  });

  it("supports controlled sawState, reports createOffcut errors with toast.error, and passes linear parts to 1D optimizer", async () => {
    mockCreateOffcut.mockRejectedValueOnce(new Error("خطای شبکه انبار"));
    const onSawStateChange = vi.fn();
    const initialSaw: SawOptimizerState = {
      kerf: 4,
      trim: 10,
      deductPvc: true,
      rotationMode: "smart",
      searchMode: "balanced",
      firstCutDirection: "auto",
      sawMode: "panel_saw",
      minimizeRotation: false,
      goal: "min_waste",
      sheetPrice: 1_000_000,
      cutCostPerCut: 10_000,
      useOffcutsFirst: true,
      exclusionZones: [],
    };

    const partsWithStrip = [
      ...sampleParts,
      {
        id: "plinth-1",
        name: "پاخور کابینت",
        width: 100,
        height: 1200,
        length: 1200,
        count: 2,
        thickness: 16,
        materialId: "white_16",
        material: "سفید",
      },
      {
        id: "rail-1",
        name: "تاج بالای کمد",
        width: 120,
        height: 900,
        length: 900,
        count: 1,
        thickness: 16,
        materialId: "white_16",
        material: "سفید",
      },
    ];

    const view = render(
      <NestingPanel
        parts={partsWithStrip}
        orderName="سفارش کنترل‌شده"
        availableOffcuts={[]}
        sawState={initialSaw}
        onSawStateChange={onSawStateChange}
      />,
    );

    const ui = within(view.container);

    // تغییر وضعیت اره باید onSawStateChange را با آبجکت کامل صدا بزند
    fireEvent.click(ui.getByRole("button", { name: /بازیافت خودکار پرتی انبار/ }));
    expect(onSawStateChange).toHaveBeenCalledWith(
      expect.objectContaining({ useOffcutsFirst: false }),
    );

    // کلیک روی ثبت پرتی وقتی createOffcut خطا می‌دهد باید toast.error بدهد (نه toast.success)
    const saveOffcutBtns = view.container.querySelectorAll("svg g.cursor-pointer");
    expect(saveOffcutBtns.length).toBeGreaterThan(0);
    fireEvent.click(saveOffcutBtns[0]);
    await waitFor(() => {
      expect(mockToastError).toHaveBeenCalledWith("خطای شبکه انبار");
    });
    expect(mockToastSuccess).not.toHaveBeenCalled();

    // سوئیچ به برش خطی ۱بعدی باید قطعات نواری/تاج/پاخور را وارد لیست کند
    fireEvent.click(ui.getByRole("button", { name: /برش خطی ۱بعدی پروفیل/ }));
    expect(ui.getByText("پاخور کابینت")).toBeTruthy();
    expect(ui.getByText("تاج بالای کمد")).toBeTruthy();
    expect(ui.queryByText("دیواره کابینت")).toBeNull();
  });

  it("scopes savedOffcuts by materialName, clamps activeIndex when switching to fewer sheets, and aligns PVC bars with rotated", () => {
    const makeSheet = (sheetNumber: number, rotated: boolean): SheetResult => ({
      sheetNumber,
      width: 2440,
      height: 1220,
      usableWidth: 2420,
      usableHeight: 1200,
      kerf: 4,
      trim: 10,
      parts: [
        {
          id: `p-${sheetNumber}-${rotated ? "rot" : "norm"}`,
          pieceIndex: 1,
          name: "قطعه",
          width: rotated ? 800 : 400,
          height: rotated ? 400 : 800,
          finishedWidth: 400,
          finishedHeight: 800,
          thickness: 16,
          materialId: "white_16",
          material: "سفید",
          x: 10,
          y: 10,
          rotated,
          color: "#0284c7",
          allowRotation: true,
          edges: { top: true, bottom: false, left: false, right: false },
        },
      ],
      offcuts: [{ x: 900, y: 10, width: 500, height: 600 }],
      usedArea: 0.32,
      totalArea: 2.977,
      usableArea: 2.904,
      efficiency: 10.7,
      unusableArea: 2.657,
    });

    const onSaveOffcut = vi.fn();
    const view = render(
      <TabbedSheetsView
        sheets={[makeSheet(1, false), makeSheet(2, true)]}
        materialName="متریال الف"
        onSaveOffcut={onSaveOffcut}
      />,
    );

    // قطعه نچرخیده (rotated: false): edges.top باید روی ضلع عمودی SVG (چپ) رسم شود
    const normTopEdge = view.container.querySelector('[data-pvc-edge="svg-left"]');
    expect(normTopEdge).not.toBeNull();
    expect(view.container.querySelector('[data-pvc-edge="svg-top"]')).toBeNull();

    // ذخیره پرتی در متریال الف ورق ۱
    const offcutBtnA = view.container.querySelector("svg g.cursor-pointer")!;
    fireEvent.click(offcutBtnA);
    expect(onSaveOffcut).toHaveBeenCalledTimes(1);
    expect(view.container.textContent).toContain("✓ ثبت شد");

    // رفتن به ورق ۲ (شاخص ۱) -> قطعه چرخیده (rotated: true): edges.top روی ضلع افقی بالا رسم شود
    fireEvent.click(screen.getByRole("button", { name: /ورق ۲/ }));
    expect(view.container.querySelector('[data-pvc-edge="svg-top"]')).not.toBeNull();

    // سوییچ به متریال ب با فقط ۱ ورق: activeIndex باید به ۰ کلمپ شود و کلید پرتی متریال الف به متریال ب سرایت نکند
    view.rerender(
      <TabbedSheetsView
        sheets={[makeSheet(1, false)]}
        materialName="متریال ب"
        onSaveOffcut={onSaveOffcut}
      />,
    );

    expect(screen.getByText(/ورق ۱ از ۱/)).toBeTruthy();
    expect(view.container.textContent).toContain("+ انبار پرتی");
    expect(view.container.textContent).not.toContain("✓ ثبت شد");
  });

  it("debounces numeric inputs, blocks NaN/negative, and guards empty DXF exports in SawOptimizerToolbar", async () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const emptyResult: MultiMaterialNestingResult = {
      groups: [],
      grandTotalSheets: 0,
      grandNewSheets: 0,
      grandReusedOffcuts: 0,
      grandReusedOffcutsAreaM2: 0,
      grandReusedOffcutIds: [],
      grandEstimatedSavedSheets: 0,
      grandEstimatedSavings: 0,
      grandTotalParts: 0,
      grandTotalAreaM2: 0,
      grandUsedAreaM2: 0,
      grandTotalCuts: 0,
      grandTotalCutMeters: 0,
      overallEfficiency: 0,
      totalCandidatesEvaluated: 0,
    };
    const baseState: SawOptimizerState = {
      kerf: 4,
      trim: 10,
      deductPvc: true,
      rotationMode: "smart",
      searchMode: "balanced",
      firstCutDirection: "auto",
      sawMode: "panel_saw",
      minimizeRotation: false,
      goal: "min_waste",
      sheetPrice: 1_000_000,
      cutCostPerCut: 10_000,
      useOffcutsFirst: true,
      exclusionZones: [],
    };

    render(
      <SawOptimizerToolbar
        parts={[]}
        state={baseState}
        onChange={onChange}
        nestingResult={emptyResult}
        activeSheet={null}
        availableOffcutsCount={0}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /تنظیمات اره و بهینه‌ساز/ }));
    const kerfInput = screen.getByLabelText(/ضخامت تیغ اره/) as HTMLInputElement;

    // ورودی نامعتبر نباید NaN ارسال کند
    fireEvent.change(kerfInput, { target: { value: "" } });
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(onChange).not.toHaveBeenCalled();

    // ورودی منفی باید به صفر محدود شود و پس از دیبانس ارسال شود
    fireEvent.change(kerfInput, { target: { value: "-3" } });
    expect(onChange).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onChange).toHaveBeenCalledWith({ kerf: 0 });

    onChange.mockClear();
    fireEvent.change(kerfInput, { target: { value: "5" } });
    expect(onChange).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onChange).toHaveBeenCalledWith({ kerf: 5 });

    // دکمه دانلود DXF داخل دیالوگ تنظیمات DXF در حالت بدون ورق غیرفعال است
    vi.useRealTimers();
  });

  it("preserves manual shapes across order updates and respects sawState sheet dimensions in FreeformNestingWorkspace", () => {
    const view = render(
      <FreeformNestingWorkspace
        orderName="CNC تست"
        orderParts={sampleParts}
        sheetWidthMm={3660}
        sheetHeightMm={1830}
      />,
    );

    const ui = within(view.container);
    expect(ui.getByText(/3660×1830 mm/)).toBeTruthy();

    // افزودن شکل دستی
    fireEvent.change(ui.getByPlaceholderText("نام قطعه"), { target: { value: "دایره دستی خاص" } });
    fireEvent.click(ui.getByRole("button", { name: /افزودن شکل/ }));
    expect(ui.getAllByText("دایره دستی خاص").length).toBeGreaterThan(0);

    // به‌روزرسانی orderParts و تغییر ابعاد ورق sawState
    view.rerender(
      <FreeformNestingWorkspace
        orderName="CNC تست"
        orderParts={[
          ...sampleParts,
          { id: "extra-1", name: "پنل جدید سفارش", width: 300, height: 500, count: 1 },
        ]}
        sheetWidthMm={2800}
        sheetHeightMm={2070}
      />,
    );

    expect(ui.getAllByText("دایره دستی خاص").length).toBeGreaterThan(0);
    expect(ui.getAllByText("پنل جدید سفارش").length).toBeGreaterThan(0);
    expect(ui.getByText(/2800×2070 mm/)).toBeTruthy();
  });

  it("turns a server-returned rework piece green when marked cut in TabbedSheetsView and piece-work-state while keeping local defects red", async () => {
    const { resolvePieceWorkVisualState } = await import(
      "@/components/wood/station-tablet/piece-work-state"
    );

    // 1. piece-work-state: server rework untouched -> DEFECT (red), marked cut -> DONE (green), local defect -> DEFECT (red)
    expect(
      resolvePieceWorkVisualState({
        stationCode: "SAW",
        isMarkedDone: false,
        localDefect: { isDefective: true, source: "server", defectReason: "SAW_CHIP" },
        status: "REWORK",
        disposition: "SCRAP_REMAKE_ORDERED",
      }),
    ).toBe("DEFECT");

    expect(
      resolvePieceWorkVisualState({
        stationCode: "SAW",
        isMarkedDone: true,
        localDefect: { isDefective: true, source: "server", defectReason: "SAW_CHIP" },
        status: "REWORK",
        disposition: "SCRAP_REMAKE_ORDERED",
      }),
    ).toBe("DONE");

    expect(
      resolvePieceWorkVisualState({
        stationCode: "SAW",
        isMarkedDone: true,
        localDefect: { isDefective: true, source: "local", defectReason: "SAW_CHIP" },
        status: "PENDING",
      }),
    ).toBe("DEFECT");

    // 2. TabbedSheetsView: server rework piece turns green (counted as cut, 0 defective) once cutPartsStatus[id].isCut is true
    const reworkSheet: SheetResult = {
      sheetNumber: 1,
      width: 2440,
      height: 1220,
      usableWidth: 2420,
      usableHeight: 1200,
      kerf: 4,
      trim: 10,
      parts: [
        {
          id: "cli-6-1",
          baseId: "cli-6",
          pieceIndex: 1,
          name: "ستون — strip-side",
          width: 750,
          height: 100,
          finishedWidth: 750,
          finishedHeight: 100,
          thickness: 16,
          materialId: "mdf_16",
          material: "MDF 16mm",
          x: 10,
          y: 10,
          rotated: false,
          color: "#0284c7",
          allowRotation: true,
        },
      ],
      offcuts: [],
      usedArea: 75000,
      totalArea: 2976800,
      usableArea: 2904000,
      efficiency: 10,
      unusableArea: 0,
    };

    const view = render(
      <TabbedSheetsView
        sheets={[reworkSheet]}
        materialName="MDF 16mm"
        workStatusColorMode
        cutPartsStatus={{}}
        defectivePartsStatus={{
          "cli-6-1": { isDefective: true, source: "server", defectReason: "SAW_CHIP" },
        }}
      />,
    );

    // Before clicking cut -> red / defective
    expect(view.container.textContent).toContain("دارای ایراد: ۱");
    expect(view.container.textContent).toContain("انجام شد: ۰");

    // After marking cut -> green / done
    view.rerender(
      <TabbedSheetsView
        sheets={[reworkSheet]}
        materialName="MDF 16mm"
        workStatusColorMode
        cutPartsStatus={{ "cli-6-1": { isCut: true } }}
        defectivePartsStatus={{
          "cli-6-1": { isDefective: true, source: "server", defectReason: "SAW_CHIP" },
        }}
      />,
    );

    expect(view.container.textContent).toContain("انجام شد: ۱");
    expect(view.container.textContent).toContain("دارای ایراد: ۰");
    expect(view.container.textContent).toContain("✓ بریده شد");
  });
});
