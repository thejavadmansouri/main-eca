import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api", () => ({
  apiUrl: vi.fn(() => "http://localhost:3000"),
  getProducts: vi.fn().mockResolvedValue([]),
  searchProducts: vi.fn().mockResolvedValue([]),
  getDesignTemplates: vi.fn().mockResolvedValue([]),
  saveDesignTemplate: vi.fn(),
  getOffcuts: vi.fn().mockResolvedValue([]),
}));

import {
  ParametricDesignBranch,
  customPartToRawPart,
  rawPartToCustomPart,
} from "./ParametricDesignBranch";
import { TestBlumStep2Container, buildCustomUnitsSignature } from "./TestBlumStep2Container";
import type { CustomPartItem } from "../step2-smart-product-configurator";
import type { RawPartItem } from "./edge-deduction";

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
});

describe("ParametricDesignBranch", () => {
  it("در حالت سریع برای هر افزودن/تأیید شناسه‌های یکتای وابسته به نمونه و ignoreSectionRun=true تولید می‌کند", () => {
    const onNestingReady = vi.fn();
    const onAddParts = vi.fn();

    render(
      <ParametricDesignBranch
        onNestingReady={onNestingReady}
        onAddParts={onAddParts}
      />,
    );

    const addBtn = screen.getByRole("button", { name: /افزودن به قطعات سفارش/ });
    fireEvent.click(addBtn);
    fireEvent.click(addBtn);

    expect(onAddParts).toHaveBeenCalledTimes(2);
    const firstBatch = onAddParts.mock.calls[0][0] as RawPartItem[];
    const secondBatch = onAddParts.mock.calls[1][0] as RawPartItem[];

    expect(firstBatch.length).toBeGreaterThan(0);
    expect(firstBatch.every((p) => p.ignoreSectionRun === true)).toBe(true);
    expect(secondBatch.every((p) => p.ignoreSectionRun === true)).toBe(true);

    const firstIds = new Set(firstBatch.map((p) => p.id));
    const secondIds = new Set(secondBatch.map((p) => p.id));
    for (const id of secondIds) {
      expect(firstIds.has(id)).toBe(false);
    }
    expect(firstBatch[0]?.designInstanceId).toBeTruthy();
    expect(firstBatch[0]?.designInstanceId).not.toBe(secondBatch[0]?.designInstanceId);

    // تایید طرح نیز شناسه‌های یکتای جدید می‌سازد
    fireEvent.click(screen.getByRole("button", { name: /تأیید طرح و ارسال/ }));
    const confirmBatch = onNestingReady.mock.calls[0][0] as RawPartItem[];
    expect(confirmBatch.every((p) => p.ignoreSectionRun === true)).toBe(true);
    expect(confirmBatch[0]?.designInstanceId).not.toBe(secondBatch[0]?.designInstanceId);
  });

  it("کنترل‌های ارتفاع پاخور، تعداد طبقات و جنس بدنه/درب را در حالت سریع اعمال می‌کند", () => {
    const onNestingReady = vi.fn();
    render(
      <ParametricDesignBranch
        onNestingReady={onNestingReady}
        bodyMaterial="PVC فومیزه ۱۶ میل"
        doorMaterial="هایگلاس طوسی ۱۸ میل"
      />,
    );

    const plinthInput = screen.getByLabelText("ارتفاع پاخور") as HTMLInputElement;
    const shelvesInput = screen.getByLabelText("تعداد طبقات") as HTMLInputElement;

    fireEvent.change(plinthInput, { target: { value: "150" } });
    fireEvent.change(shelvesInput, { target: { value: "3" } });

    fireEvent.click(screen.getByRole("button", { name: /تأیید طرح و ارسال/ }));
    const parts = onNestingReady.mock.calls[0][0] as RawPartItem[];

    const gable = parts.find((p) => p.name.includes("دیواره طرفین"))!;
    const shelf = parts.find((p) => p.name.includes("طبقه متحرک"))!;
    const door = parts.find((p) => p.isDoor)!;

    // ارتفاع پیش‌فرض 850 - پاخور 150 = 700
    expect(gable.height).toBe(700);
    expect(gable.material).toBe("PVC فومیزه ۱۶ میل");
    expect(gable.materialId).not.toBe("white_16");
    expect(shelf.count).toBe(3);
    expect(door.material).toBe("هایگلاس طوسی ۱۸ میل");
    expect(door.materialId).not.toBe("white_16");
  });

  it("از هم‌گسیختگی اعتبارسنجی جلوگیری می‌کند و هنگام رد شدن در onDoorUnitsSync، کنترل‌شده را تغییر نمی‌دهد", () => {
    const setCustomUnits = vi.fn();
    const onDoorUnitsSync = vi.fn(() => false);

    render(
      <ParametricDesignBranch
        onNestingReady={vi.fn()}
        customUnits={[]}
        setCustomUnits={setCustomUnits}
        onDoorUnitsSync={onDoorUnitsSync}
      />,
    );

    // تغییر زیرحالت به استودیو درب
    fireEvent.click(screen.getByRole("button", { name: /سفارش چندردیفه درب، روکش و CNC/ }));

    // گرید تکراری وضعیت آمادگی فنی نباید درون استودیو درب رندر شود
    expect(screen.queryByText(/طرح و نقشه آماده ساخت/)).toBeNull();

    // افزودن درب در استودیو: onDoorUnitsSync مقدار false برمی‌گرداند پس setCustomUnits نباید صدا زده شود
    fireEvent.click(screen.getByRole("button", { name: /افزودن درب/ }));
    expect(onDoorUnitsSync).toHaveBeenCalledTimes(1);
    expect(setCustomUnits).not.toHaveBeenCalled();

    // وقتی onDoorUnitsSync بپذیرد، setCustomUnits باید به‌روزرسانی شود
    onDoorUnitsSync.mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: /افزودن درب/ }));
    expect(setCustomUnits).toHaveBeenCalledTimes(1);
  });

  it("نوار PVC را با قرارداد کانونی نگاشت کرده، فیلدهای قطعه را حفظ و materialProductId را هنگام تغییر جنس پاک می‌کند", () => {
    const raw = customPartToRawPart({
      id: "part-1",
      name: "درب کمد",
      lengthMm: 716,
      widthMm: 396,
      thicknessMm: 18,
      count: 2,
      material: "PVC فومیزه ۱۸ میل",
      rawMaterial: "PVC-18",
      partType: "DOOR",
      edgeL1: "PVC 2mm",
      edgeL2: "PVC 1mm",
      edgeW1: "PVC 2mm",
      edgeW2: undefined,
      pieceBarcodes: ["BC-1", "BC-2"],
      pieceStatuses: [{ index: 1, pieceBarcode: "BC-1", currentStationCode: "SAW" }],
    });

    // قرارداد کانونی: top/bottom = L1/L2 و left/right = W1/W2
    expect(raw.edges).toEqual({ top: true, bottom: true, left: true, right: false });
    expect(raw.edgeThicknessBySide).toEqual({ top: 2, bottom: 1, left: 2 });
    // متریال‌های غیرسفید نباید به white_16 فروکاسته شوند
    expect(raw.materialId).not.toBe("white_16");
    expect(raw.pieceBarcodes).toEqual(["BC-1", "BC-2"]);
    expect(raw.pieceStatuses).toEqual([{ index: 1, pieceBarcode: "BC-1", currentStationCode: "SAW" }]);

    // تغییر جنس باید materialProductId قدیمی را پاک کند
    const existingMapped: CustomPartItem = {
      id: "part-2",
      name: "بدنه",
      lengthMm: 720,
      widthMm: 560,
      thicknessMm: 16,
      count: 1,
      material: "ام‌دی‌اف پاک‌چوب سفید",
      rawMaterial: "ام‌دی‌اف سفید ۱۶ میل",
      materialProductId: "prod-old",
      edgeL1: "PVC 2mm",
    };
    const updatedCustom = rawPartToCustomPart(
      {
        ...customPartToRawPart(existingMapped),
        material: "گردو طبیعی ۱۸ میل",
        edges: { top: false, bottom: true, left: false, right: false },
        edgeThicknessBySide: { bottom: 1 },
      },
      0,
      existingMapped,
    );

    expect(updatedCustom.materialProductId).toBeUndefined();
    expect(updatedCustom.material).toBe("گردو طبیعی ۱۸ میل");
    // لبه top (L1) صراحتاً false شده پس نباید از existing برگردد
    expect(updatedCustom.edgeL1).toBeUndefined();
    expect(updatedCustom.edgeL2).toBe("PVC 1mm");
  });

  it("در حالت سریع (درب / یونیت) ۳۴ مدل پلاس چوب، ضخامت ۲۵ میل، کد رنگ RAL و وضعیت بدون کد را حفظ و در امضای customUnits منعکس می‌کند", () => {
    const onNestingReady = vi.fn();
    render(
      <ParametricDesignBranch
        onNestingReady={onNestingReady}
        doorMaterial="ام‌دی‌اف پلی‌اورتان ۲۵ میل"
      />,
    );

    // تغییر به حالت فقط درب / نما
    fireEvent.click(screen.getByRole("button", { name: /فقط درب \/ نما/ }));

    // انتخاب مدل ۲۵ میلی‌متری DE 2070 و رنگ استاندارد RAL 7035
    fireEvent.click(screen.getByRole("button", { name: /انتخاب طرح DE 2070/ }));
    fireEvent.click(screen.getByRole("button", { name: /انتخاب رنگ RAL 7035/ }));

    fireEvent.click(screen.getByRole("button", { name: /تأیید طرح و ارسال/ }));
    const parts = onNestingReady.mock.calls[0][0] as RawPartItem[];
    expect(parts).toHaveLength(1);
    const doorPart = parts[0]!;
    expect(doorPart.thickness).toBe(25);
    expect(doorPart.isDoor).toBe(true);
    expect(doorPart.isCnc).toBe(true);
    expect(doorPart.doorModelCode).toBe("DE 2070");
    expect(doorPart.ralCode).toBe("RAL 7035");
    expect(doorPart.colorAssignMode).toBe("RAL");
    expect(doorPart.material).toBe("ام‌دی‌اف پلی‌اورتان ۲۵ میل");
    expect(doorPart.designSnapshot?.material?.displayColor).toBe("#D7D7D7");

    // رفت‌وبرگشت raw <-> custom باید metadata پلاس چوب و RAL را حفظ کند
    const custom = rawPartToCustomPart(doorPart, 0);
    expect(custom.doorModelCode).toBe("DE 2070");
    expect(custom.ralCode).toBe("RAL 7035");
    expect(custom.colorAssignMode).toBe("RAL");

    const backToRaw = customPartToRawPart(custom, 0);
    expect(backToRaw.doorModelCode).toBe("DE 2070");
    expect(backToRaw.ralCode).toBe("RAL 7035");
    expect(backToRaw.colorAssignMode).toBe("RAL");

    // امضای customUnits تغییر RAL یا doorModelCode را تشخیص می‌دهد
    const sig1 = buildCustomUnitsSignature([custom]);
    const sig2 = buildCustomUnitsSignature([{ ...custom, ralCode: "RAL 9010" }]);
    expect(sig1).not.toBe(sig2);

    // دکمه تعیین رنگ در مراحل بعد باید وضعیت را به UNASSIGNED برگرداند
    fireEvent.click(screen.getByRole("button", { name: /تعیین رنگ در مراحل بعد/ }));
    fireEvent.click(screen.getByRole("button", { name: /تأیید طرح و ارسال/ }));
    const deferredParts = onNestingReady.mock.calls[1][0] as RawPartItem[];
    expect(deferredParts[0]?.ralCode).toBeUndefined();
    expect(deferredParts[0]?.colorAssignMode).toBe("UNASSIGNED");

    // تغییر دستی سبک درب به «ساده (flat)» باید انتخاب مدل پلاس چوب را پاک کند
    const styleSelect = screen.getByLabelText("سبک درب / ابزار CNC:") as HTMLSelectElement;
    fireEvent.change(styleSelect, { target: { value: "flat" } });
    fireEvent.click(screen.getByRole("button", { name: /تأیید طرح و ارسال/ }));
    const flatParts = onNestingReady.mock.calls[2][0] as RawPartItem[];
    expect(flatParts[0]?.doorModelCode).toBeUndefined();
    expect(flatParts[0]?.isCnc).toBe(false);
  });

  it("در rawPartToCustomPart پاک‌شدن RAL (UNASSIGNED) باعث بازگشت رنگ یا notes قبلی از existing نمی‌شود", () => {
    const existingWithRal: CustomPartItem = {
      id: "door-ral-1",
      name: "درب پلاس چوب DN 2030",
      lengthMm: 716,
      widthMm: 400,
      thicknessMm: 18,
      count: 1,
      isDoor: true,
      isCnc: true,
      doorModelCode: "DN 2030",
      ralCode: "RAL 7035",
      ralNameFa: "طوسی روشن (صنعتی)",
      colorAssignMode: "RAL",
      notes: "مدل پلاس چوب: DN 2030 · رنگ: RAL 7035 (طوسی روشن (صنعتی))",
    };

    const cleared = rawPartToCustomPart(
      {
        ...customPartToRawPart(existingWithRal, 0),
        ralCode: "",
        ralNameFa: undefined,
        colorAssignMode: "UNASSIGNED",
        notes: "مدل پلاس چوب: DN 2030",
      },
      0,
      existingWithRal,
    );

    expect(cleared.ralCode).toBeUndefined();
    expect(cleared.ralNameFa).toBeUndefined();
    expect(cleared.colorAssignMode).toBe("UNASSIGNED");
    expect(cleared.notes).toBe("مدل پلاس چوب: DN 2030");
  });

  it("TestBlumStep2Container کد RAL انتخاب‌شده را در جدول ورود سریع اعمال، u.design.params را همگام و پنل تکراری RAL را حذف می‌کند", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let customState: CustomPartItem[] = [];
    let partsState: RawPartItem[] = [];
    const onCustomUnitsChange = vi.fn((update: React.SetStateAction<CustomPartItem[]>) => {
      customState = typeof update === "function" ? update(customState) : update;
    });
    const onPartsChange = vi.fn((next: RawPartItem[]) => {
      partsState = next;
    });

    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          mode="quick_entry"
          initialParts={partsState}
          customUnits={customState}
          onCustomUnitsChange={onCustomUnitsChange}
          onPartsChange={onPartsChange}
        />
      </QueryClientProvider>,
    );

    // پنل تکراری پایین صفحه نباید وجود داشته باشد
    expect(screen.queryAllByTestId("ral-color-section")).toHaveLength(0);

    // پیش از افزودن قطعات: انتخاب RAL 7035 در سلول رنگ ردیف ۱ جدول ورود سریع
    fireEvent.change(screen.getByLabelText("کد رنگ (RAL) ردیف 1"), { target: { value: "7035" } });

    fireEvent.change(screen.getByLabelText("نوع کنترل ردیف 1"), {
      target: { value: "DOOR" },
    });
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "400" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "716" } });
    fireEvent.click(screen.getByRole("button", { name: /چیدمان \(/ }));

    expect(partsState).toHaveLength(1);
    expect(partsState[0]?.ralCode).toBe("RAL 7035");
    expect(partsState[0]?.colorAssignMode).toBe("RAL");

    // تغییر RAL در نوار کنترل روی قطعه دارای design.params همگام می‌شود
    const withDesign: CustomPartItem[] = [
      {
        ...rawPartToCustomPart(partsState[0]!, 0),
        design: {
          templateCode: "KD-CAB-DOOR-SHAKER-CNC",
          templateVersion: "1.0.0",
          nameFa: "درب",
          family: "CABINET",
          style: "SHAKER_CNC",
          params: { ralCode: "RAL 7035", colorAssignMode: "RAL" },
          unit: "mm",
          geometry: { widthMm: 400, heightMm: 716, unit: "mm", origin: "TOP_LEFT", axes: "X_RIGHT_Y_DOWN", primitives: [] },
          parts: [],
          cncOps: [],
          routes: [],
          materials: [],
          colorPalette: {},
          source: { kind: "KARDO_ORIGINAL", label: "کاردو", author: "کاردو", license: "MIT", attributionRequired: false, redistributable: true },
          readiness: { design: "DESIGN_READY", production: "DESIGN_READY", issues: [] },
        },
        designSnapshot: {
          schemaVersion: "1.0",
          templateCode: "KD-CAB-DOOR-SHAKER-CNC",
          params: { ralCode: "RAL 7035", colorAssignMode: "RAL" },
          material: { thicknessMm: 18, displayColor: "#CBD0CC" },
          parts: [],
        } as unknown as CustomPartItem["designSnapshot"],
      },
    ];
    customState = withDesign;

    rerender(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          mode="quick_entry"
          initialParts={partsState}
          customUnits={customState}
          onCustomUnitsChange={onCustomUnitsChange}
          onPartsChange={onPartsChange}
        />
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText("کد رنگ (RAL) ردیف 1"), { target: { value: "9010" } });
    expect(customState[0]?.ralCode).toBe("RAL 9010");
    expect(customState[0]?.design?.params?.ralCode).toBe("RAL 9010");
    expect(customState[0]?.designSnapshot?.material?.displayColor).toBe("#FFFFFF");

    // پاک‌کردن RAL در نوار کنترل بدون بازگشت مجدد
    rerender(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          mode="quick_entry"
          initialParts={partsState}
          customUnits={customState}
          onCustomUnitsChange={onCustomUnitsChange}
          onPartsChange={onPartsChange}
        />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText("کد رنگ (RAL) ردیف 1"), { target: { value: "" } });
    expect(customState[0]?.ralCode).toBeUndefined();
    expect(customState[0]?.colorAssignMode).toBe("UNASSIGNED");
    expect(customState[0]?.design?.params?.ralCode).toBe("");
  }, 15_000);
});
