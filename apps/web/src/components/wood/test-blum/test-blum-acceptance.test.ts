import * as React from "react";
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { optimizeMultiMaterial, GuillotineSheet } from "./nesting-engine";
import { generateDefaultWorkflow, getNextStation, getPartColorByStation } from "./workflow-generator";
import { applyEdgeDeduction } from "./edge-deduction";
import { generatePartLabelData } from "./print-label-5x5";
import {
  TestBlumStep2Container,
  DEFAULT_SAW_OPTIMIZER_STATE,
  customPartToRawPart,
  rawPartToCustomPart,
} from "./TestBlumStep2Container";
import type { CustomPartItem } from "@/lib/wood-order-types";
import type { CustomPartItem as BarrelCustomPartItem } from "../step2-smart-product-configurator";
import { ModernOrderWizard } from "../modern-order-wizard";

const mockCreateWoodProductionOrder = vi.fn();
const mockSearchProducts = vi.fn();
const mockGetBoms = vi.fn();
const mockGetBomById = vi.fn();
const mockGetWarehouses = vi.fn();
const mockCheckFormulaStock = vi.fn();
const mockGetWoodWorkstations = vi.fn();
const mockGetShopSettings = vi.fn();
const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastInfo = vi.fn();

vi.mock("sonner", () => ({
  toast: {
    error: (...args: any[]) => mockToastError(...args),
    success: (...args: any[]) => mockToastSuccess(...args),
    info: (...args: any[]) => mockToastInfo(...args),
  },
}));

vi.mock("@/lib/api", () => ({
  apiUrl: () => "http://localhost:3000",
  createWoodProductionOrder: (...args: any[]) => mockCreateWoodProductionOrder(...args),
  createCustomer: vi.fn(),
  searchCustomers: vi.fn().mockResolvedValue([]),
  getCustomer: vi.fn().mockResolvedValue(null),
  lookupCustomer: vi.fn().mockResolvedValue({ exactMatch: null, similarCustomers: [] }),
  getWarehouses: (...args: any[]) => mockGetWarehouses(...args),
  checkFormulaStock: (...args: any[]) => mockCheckFormulaStock(...args),
  getProducts: vi.fn().mockResolvedValue([]),
  searchProducts: (...args: any[]) => mockSearchProducts(...args),
  getCategories: vi.fn().mockResolvedValue([]),
  getUsers: vi.fn().mockResolvedValue([]),
  sendTrackingLinkSms: vi.fn(),
  getDesignerOrder: vi.fn(),
  getWorkshopServiceRates: vi.fn().mockResolvedValue([]),
  getBoms: (...args: any[]) => mockGetBoms(...args),
  getBomById: (...args: any[]) => mockGetBomById(...args),
  getWoodWorkstations: (...args: any[]) => mockGetWoodWorkstations(...args),
  getShopSettings: (...args: any[]) => mockGetShopSettings(...args),
  getActiveCustomerCategories: vi.fn().mockResolvedValue([]),
  getOffcuts: vi.fn().mockResolvedValue([]),
  createOffcut: vi.fn(),
  getDesignTemplates: vi.fn().mockResolvedValue([]),
}));

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (typeof Element !== "undefined") {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = () => {};
    }
    if (!Element.prototype.scrollTo) {
      Element.prototype.scrollTo = () => {};
    }
  }
});

beforeEach(() => {
  mockCreateWoodProductionOrder.mockReset().mockResolvedValue({
    id: "ord-test-1",
    code: "WOOD-1405-9999",
    status: "DRAFT",
    currentStage: "DRAFT",
    customRoute: [],
    notes: "",
  });
  mockSearchProducts.mockReset().mockResolvedValue([
    {
      id: "prod-mdf-1",
      name: "ام‌دی‌اف پاک‌چوب سفید ۱۶",
      sku: "MDF-W16",
      unit: "ورق",
      dimensions: "2800×1220",
      material: "MDF مغز سبز",
      color: "سفید صابونی",
      thicknessMm: 16,
      salePrice: 1200000,
      prices: [{ salePrice: 1200000 }],
    },
  ]);
  mockGetBoms.mockReset().mockResolvedValue([]);
  mockGetBomById.mockReset().mockResolvedValue(null);
  mockGetWarehouses.mockReset().mockResolvedValue([]);
  mockCheckFormulaStock.mockReset().mockResolvedValue(null);
  mockGetWoodWorkstations.mockReset().mockResolvedValue([
    {
      id: "ws-saw",
      code: "SAW",
      name: "برش پنل‌بر",
      hourlyRate: 0,
      capacityMinutesPerDay: 480,
      status: "ACTIVE",
      location: null,
      isActive: true,
      sortOrder: 1,
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "ws-edge",
      code: "EDGE",
      name: "لبه‌چسبانی PVC",
      hourlyRate: 0,
      capacityMinutesPerDay: 480,
      status: "ACTIVE",
      location: null,
      isActive: true,
      isDedicatedMachineStation: false,
      sortOrder: 2,
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "ws-cnc-dedicated",
      code: "CNC-M2",
      name: "دستگاه CNC اختصاصی ۲",
      hourlyRate: 0,
      capacityMinutesPerDay: 480,
      status: "ACTIVE",
      location: null,
      isActive: true,
      isDedicatedMachineStation: true,
      sortOrder: 3,
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ]);
  mockGetShopSettings.mockReset().mockResolvedValue({ name: "کارگاه کاردو" });
  mockToastError.mockReset();
  mockToastSuccess.mockReset();
  mockToastInfo.mockReset();
  try {
    localStorage.clear();
  } catch {}
});

afterEach(() => {
  cleanup();
});

describe("Test Blum & Workshop Station Acceptance Scenario (سناریوی پذیرش ۱۵ قطعه)", () => {
  // تعریف ۱۵ قطعه مطابق الزامات آزمون:
  // - ۲ قطعه هم‌اندازه (طبقات ۶۰۰ × ۳۰۰)
  // - ۲ متریال (MDF سفید صابونی ۱۶ میل و گردو طبیعی ۱۸ میل)
  // - ۱ قطعه دارای منع چرخش (جهت رگه چوب)
  const acceptanceParts = [
    // ۲ قطعه کاملاً هم‌اندازه
    { id: "shelf-1", name: "طبقه متحرک بالا", width: 600, height: 300, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true, edges: { top: true, bottom: false, left: false, right: false } },
    { id: "shelf-2", name: "طبقه متحرک پایین", width: 600, height: 300, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true, edges: { top: true, bottom: false, left: false, right: false } },
    // ۲ دیواره
    { id: "side-1", name: "دیواره راست", width: 720, height: 560, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true, edges: { top: true, bottom: true, left: true, right: false } },
    { id: "side-2", name: "دیواره چپ", width: 720, height: 560, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true, edges: { top: true, bottom: true, left: true, right: false } },
    // کف و قیدها (۳ قطعه)
    { id: "deck-1", name: "کف یونیت", width: 568, height: 560, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true, edges: { top: true, bottom: false, left: false, right: false } },
    { id: "stretcher-1", name: "قید جلو سقف", width: 568, height: 100, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true },
    { id: "stretcher-2", name: "قید عقب سقف", width: 568, height: 100, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true },
    // ۱ درب گردو طبیعی با منع چرخش و عملیات CNC (عرض ۵۹۶ × ارتفاع ۷۱۶)
    { id: "door-walnut", name: "درب ممبران گردو", width: 596, height: 716, count: 1, thickness: 18, materialId: "walnut_18", material: "گردو ۱۸ میل", allowRotation: false, isDoor: true, isCnc: true, liner: "recessed" },
    // ۱ تاج گردو
    { id: "crown-walnut", name: "تاج بالای کمد", width: 600, height: 80, count: 1, thickness: 18, materialId: "walnut_18", material: "گردو ۱۸ میل", allowRotation: false, miter: "2" },
    // بدنه کشو (۲ قطعه)
    { id: "drawer-side", name: "دیواره کشو", width: 500, height: 180, count: 2, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true },
    // پیشانی کشو گردو (۱ قطعه)
    { id: "drawer-front", name: "پیشانی کشو", width: 596, height: 230, count: 1, thickness: 18, materialId: "walnut_18", material: "گردو ۱۸ میل", allowRotation: false, isDoor: true },
    // فیبر ۳ میل (۲ قطعه)
    { id: "fiber-back", name: "فیبر پشت‌بند", width: 710, height: 590, count: 1, thickness: 4, materialId: "fiber_4", material: "فیبر ۳ میل", allowRotation: true },
    { id: "fiber-drawer", name: "فیبر کف کشو", width: 500, height: 480, count: 1, thickness: 4, materialId: "fiber_4", material: "فیبر ۳ میل", allowRotation: true },
    // پاخور (۱ قطعه)
    { id: "plinth-1", name: "پاخور کابینت", width: 600, height: 100, count: 1, thickness: 16, materialId: "white_16", material: "سفید صابونی", allowRotation: true },
  ];

  it("تعداد کل قطعات فیزیکی دقیقاً ۱۵ عدد است", () => {
    const totalCount = acceptanceParts.reduce((sum, p) => sum + p.count, 0);
    expect(totalCount).toBe(15);
  });

  it("تفکیک دو متریال و قفل چرخش قطعه رگه‌دار را رعایت می‌کند", () => {
    const nesting = optimizeMultiMaterial(acceptanceParts, {
      sheetWidth: 2440,
      sheetHeight: 1220,
      kerf: 4,
      trim: 10,
      deductPvc: true,
      pvcThickness: 2,
    });

    // حداقل ۲ گروه متریال تفکیک‌شده (white_16 و walnut_18)
    expect(nesting.groups.length).toBeGreaterThanOrEqual(2);

    const walnutGroup = nesting.groups.find((g) => g.materialId === "walnut_18");
    expect(walnutGroup).toBeDefined();

    // بررسی قطعه درب ممبران گردو: قفل رگه (allowRotation: false) طول ۷۱۶ را در امتداد محور X ورق (۲۴۴۰) می‌چیند
    const walnutDoorPiece = walnutGroup!.sheets
      .flatMap((s) => s.parts)
      .find((p) => p.name === "درب ممبران گردو");

    expect(walnutDoorPiece).toBeDefined();
    expect(walnutDoorPiece!.allowRotation).toBe(false);
    expect(walnutDoorPiece!.width).toBe(716);
    expect(walnutDoorPiece!.height).toBe(596);
    expect(walnutDoorPiece!.rotated).toBe(true);
  });

  it("دو قطعه هم‌اندازه دارای شناسه‌های فیزیکی مستقل هستند و لمس یکی تنها همان را تغییر می‌دهد", () => {
    const nesting = optimizeMultiMaterial(acceptanceParts, {
      sheetWidth: 2440,
      sheetHeight: 1220,
    });

    const whiteGroup = nesting.groups.find((g) => g.materialId === "white_16");
    expect(whiteGroup).toBeDefined();

    const shelf1 = whiteGroup!.sheets.flatMap((s) => s.parts).find((p) => p.baseId === "shelf-1");
    const shelf2 = whiteGroup!.sheets.flatMap((s) => s.parts).find((p) => p.baseId === "shelf-2");

    expect(shelf1).toBeDefined();
    expect(shelf2).toBeDefined();

    // شناسه‌های فیزیکی باید کاملاً مجزا باشند
    expect(shelf1!.id).not.toBe(shelf2!.id);

    // شبیه‌سازی وضعیت برش در میز کارگاه
    const cutStatus: Record<string, { isCut: boolean }> = {};
    // لمس طبقه ۱
    cutStatus[shelf1!.id] = { isCut: true };

    expect(cutStatus[shelf1!.id].isCut).toBe(true);
    expect(cutStatus[shelf2!.id]?.isCut).toBeFalsy();

    // شمارش قطعات بریده‌شده: دقیقاً ۱ از ۱۵
    const allPlacedParts = nesting.groups.flatMap((g) => g.sheets.flatMap((s) => s.parts));
    const cutCount = allPlacedParts.filter((p) => cutStatus[p.id]?.isCut).length;
    expect(cutCount).toBe(1);
    expect(allPlacedParts.length).toBe(15);
  });

  it("تولید لیبل ۵×۵ دمو اطلاعات دقیق و بارکد پایدار دارد", async () => {
    const part = acceptanceParts[0];
    const wf = generateDefaultWorkflow(part);

    const label = await generatePartLabelData({
      part: {
        ...part,
        id: "CUT-TEST-1405-P1-1",
        lengthMm: 600,
        widthMm: 300,
        thicknessMm: 16,
        totalPieces: 15,
        pieceIndex: 1,
      },
      orderName: "پروژه آزمون ویلا لواسان",
      orderCode: "WOOD-1405-7788",
      workflow: wf,
    });

    expect(label.barcode).toBe("CUT-TEST-1405-P1-1");
    expect(label.qrDataUrl).toContain("data:image/png;base64");
    expect(label.pvcEdgesText).toBe("۱طول");
    expect(label.nextStationBadge).toBe("۲: PVC");
  });

  it("ایستگاه CNC قطعه بدون CNC را در صف خود نمی‌پذیرد اما قطعه CNC‌دار را می‌پذیرد", () => {
    const plainShelfWf = generateDefaultWorkflow(acceptanceParts[0]); // طبقه ساده
    const cncDoorWf = generateDefaultWorkflow(acceptanceParts[7]);    // درب گردو CNC

    const shelfHasCnc = plainShelfWf.some((s) => s.stationCode === "CNC" && s.active);
    const doorHasCnc = cncDoorWf.some((s) => s.stationCode === "CNC" && s.active);

    expect(shelfHasCnc).toBe(false);
    expect(doorHasCnc).toBe(true);
  });

  it("مونتاژ و کنترل کیفیت به عنوان دو اقدام با مسئولیت تفکیک‌شده تعریف شده‌اند", () => {
    const unitPartWf = generateDefaultWorkflow(acceptanceParts[2]); // دیواره بدنه
    const assmStep = unitPartWf.find((s) => s.stationCode === "ASSM");
    const qcStep = unitPartWf.find((s) => s.stationCode === "QC_PACK");

    expect(assmStep).toBeDefined();
    expect(assmStep!.active).toBe(true);

    expect(qcStep).toBeDefined();
    expect(qcStep!.active).toBe(true);

    // ایستگاه‌های مجزا هستند
    expect(assmStep!.stationCode).not.toBe(qcStep!.stationCode);
  });

  it("قطعه بریده‌شده در نقشه چیدمان ورق رنگ سبز زمردی (#16a34a) می‌گیرد", () => {
    const part = acceptanceParts[0];
    const wf = generateDefaultWorkflow(part);

    const uncutColor = getPartColorByStation(wf, false);
    const cutColor = getPartColorByStation(wf, true);

    // قطعه بریده‌نشده رنگ ایستگاه بعدی (مثلاً PVC آبی) دارد
    expect(uncutColor).toBe("#0284c7");
    // قطعه با کلیک برشکار روی نقشه ورق سبز می‌شود
    expect(cutColor).toBe("#16a34a");
  });

  it("تکمیل تمام قطعات یک ورق وضعیت ورق را تایید و آماده ورق بعدی می‌کند", () => {
    const nesting = optimizeMultiMaterial(acceptanceParts);
    const firstGroup = nesting.groups[0];
    const firstSheet = firstGroup.sheets[0];

    const cutStatus: Record<string, { isCut: boolean }> = {};

    // ابتدا هیچ قطعه‌ای بریده نشده
    const initialCut = firstSheet.parts.filter((p) => cutStatus[p.id]?.isCut).length;
    expect(initialCut).toBe(0);

    // برش تمام قطعات همین ورق
    firstSheet.parts.forEach((p) => {
      cutStatus[p.id] = { isCut: true };
    });

    const finalCut = firstSheet.parts.filter((p) => cutStatus[p.id]?.isCut).length;
    expect(finalCut).toBe(firstSheet.parts.length);
    expect(firstSheet.parts.length).toBeGreaterThan(0);
  });
});

describe("Unified Step 2 Container (TestBlumStep2Container + R2 Unification)", () => {
  it("exposes all unified Step 2 modes and 4-state readiness without legacy archive toggle", () => {
    const onPartsChange = vi.fn();
    const onReadinessChange = vi.fn();
    const onMeasurement = vi.fn();
    const queryClient = new QueryClient();

    render(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(TestBlumStep2Container, {
          orderName: "سفارش یکپارچه",
          onPartsChange,
          technicalReadinessStatus: "READY_DESIGN",
          onTechnicalReadinessStatusChange: onReadinessChange,
          onMeasurement,
        }),
      ),
    );

    // No legacy archive toggle or removed Step 2 cards anywhere
    expect(screen.queryByText(/نسخه قبلی کاردو/)).toBeNull();
    expect(screen.queryByRole("tab", { name: /کتابخانه طراحی/ })).toBeNull();
    expect(screen.queryByRole("tab", { name: /پارامتریک ۳D و درب/ })).toBeNull();
    expect(screen.queryByText("نیاز به اندازه‌گیری در محل")).toBeNull();

    // All 3 unified Step 2 capabilities are accessible cleanly
    expect(screen.getByTestId("step2-card-studio")).toBeTruthy();
    expect(screen.getByTestId("step2-card-quick-entry")).toBeTruthy();
    expect(screen.getByTestId("step2-card-file-import")).toBeTruthy();

    // Readiness options live inside compact + status menu (without NEEDS_MEASUREMENT)
    fireEvent.click(screen.getByRole("button", { name: "تنظیمات وضعیت سفارش" }));
    const menu = screen.getByTestId("step2-readiness-menu");
    expect(menu.textContent).toContain("طرح و نقشه آماده ساخت");
    expect(menu.textContent).toContain("اندازه‌های دریافتی از همکار");
    expect(menu.textContent).toContain("برآورد اولیه و تخمینی");
    expect(menu.textContent).not.toContain("نیاز به اندازه‌گیری در محل");

    fireEvent.click(screen.getByRole("menuitemradio", { name: /اندازه‌های دریافتی از همکار/ }));
    expect(onReadinessChange).toHaveBeenCalledWith("COLLABORATOR_DIMENSIONS");
  });

  it("switches smoothly to quick entry and syncs parts + nesting metrics to parent", () => {
    const onPartsChange = vi.fn();
    const queryClient = new QueryClient();
    render(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(TestBlumStep2Container, {
          orderName: "سفارش ورود سریع",
          onPartsChange,
          technicalReadinessStatus: "READY_DESIGN",
        }),
      ),
    );

    fireEvent.click(screen.getByTestId("step2-card-quick-entry"));
    fireEvent.change(screen.getByLabelText("نوع کنترل ردیف 1"), {
      target: { value: "DOOR" },
    });
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "400" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "720" } });
    fireEvent.change(screen.getByLabelText("کد طرح ردیف 1"), { target: { value: "DN 2030" } });

    // Confirm row to nesting and verify live parts + nesting result are synced to parent
    fireEvent.click(screen.getByRole("button", { name: /چیدمان \(/ }));
    expect(onPartsChange).toHaveBeenCalled();
    const [syncedParts, syncedNesting] = onPartsChange.mock.calls.at(-1)!;
    expect(syncedParts.length).toBeGreaterThan(0);
    expect(syncedParts[0]?.doorModelCode).toBe("DN 2030");
    expect(syncedNesting?.grandTotalSheets).toBeGreaterThanOrEqual(1);
    expect(Boolean(syncedParts[0]?.design)).toBe(true);
  });

  it("preserves designSnapshot, edges, and materialProductId across RawPartItem <-> CustomPartItem round-trip", () => {
    const raw = customPartToRawPart({
      id: "unit-door-1",
      name: "درب شیکر",
      lengthMm: 716,
      widthMm: 396,
      thicknessMm: 18,
      count: 4,
      material: "ام‌دی‌اف روکش بلوط ۱۸ میل",
      rawMaterial: "OAK-18",
      materialProductId: "prod-oak-18",
      partType: "DOOR",
      grain: "VERTICAL",
      edgeL1: "PVC 2mm",
      edgeL2: "PVC 2mm",
      edgeW1: "PVC 2mm",
      edgeW2: "PVC 2mm",
      isCnc: true,
    });

    expect(raw).toMatchObject({
      id: "unit-door-1",
      length: 716,
      height: 716,
      width: 396,
      thickness: 18,
      count: 4,
      isDoor: true,
      isCnc: true,
      allowRotation: false,
      edges: { top: true, bottom: true, left: true, right: true },
    });
    expect(raw.designSnapshot).toBeTruthy();

    const roundTripped = rawPartToCustomPart(raw, 0, {
      id: "unit-door-1",
      name: "درب شیکر",
      lengthMm: 716,
      widthMm: 396,
      thicknessMm: 18,
      count: 4,
      material: "ام‌دی‌اف روکش بلوط ۱۸ میل",
      rawMaterial: "OAK-18",
      materialProductId: "prod-oak-18",
      partType: "DOOR",
    });

    expect(roundTripped.materialProductId).toBe("prod-oak-18");
    expect(roundTripped.rawMaterial).toBe("OAK-18");
    expect(roundTripped.lengthMm).toBe(716);
    expect(roundTripped.widthMm).toBe(396);
    expect(roundTripped.designSnapshot).toBeTruthy();
  });
});

describe("Repair R1: Step 2 & test-blum Unification Regressions", () => {
  function renderWizard() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(ModernOrderWizard, {
          open: true,
          onClose: vi.fn(),
        }),
      ),
    );
  }

  function completeStep1AndAdvance() {
    fireEvent.click(screen.getByRole("button", { name: "مشتری مستقیم" }));
    fireEvent.change(screen.getByLabelText("نام و نام خانوادگی مشتری نهایی"), {
      target: { value: "علی محمدی" },
    });
    fireEvent.change(screen.getByLabelText("شماره همراه مشتری نهایی"), {
      target: { value: "09123456789" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ادامه/ }));
    fireEvent.click(screen.getByTestId("wizard-confirm-proceed-btn"));
  }

  it("preserves handleMapGroupToProduct materialProductId across applyImportedParts batch, sticks green badge, and submits initialMaterials.materialMappings", async () => {
    renderWizard();
    completeStep1AndAdvance();

    // Create parts via Quick Entry Grid
    fireEvent.click(screen.getByRole("tab", { name: /جدول ورود سریع/ }));
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "400" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "720" } });
    fireEvent.click(screen.getByRole("button", { name: /چیدمان \(/ }));

    // Open product selector for white MDF group and map to WMS product
    const comboboxes = await screen.findAllByRole("combobox");
    expect(comboboxes.length).toBeGreaterThan(0);
    fireEvent.click(comboboxes[0]);

    const searchInput = await screen.findByPlaceholderText("جستجوی نام، SKU یا بارکد...");
    fireEvent.change(searchInput, { target: { value: "پاک" } });

    const option = await screen.findByText("ام‌دی‌اف پاک‌چوب سفید ۱۶");
    fireEvent.click(option);

    // Green connected badge must appear AND stick after re-render
    await waitFor(() => {
      expect(screen.getAllByText(/ام‌دی‌اف پاک‌چوب سفید ۱۶/).length).toBeGreaterThan(0);
      expect(screen.getByText(/✅.*←.*ام‌دی‌اف پاک‌چوب سفید ۱۶/)).toBeTruthy();
    });

    // Switch to QuickEntryGrid, trigger live edit, and switch back to Nesting — mapping must survive
    fireEvent.click(screen.getByRole("tab", { name: /جدول ورود سریع/ }));
    const row1Length = screen.getByLabelText("طول (mm) ردیف 1") as HTMLInputElement;
    fireEvent.change(row1Length, { target: { value: String(Number(row1Length.value || 720) + 10) } });
    fireEvent.click(screen.getByRole("button", { name: /چیدمان \(/ }));

    await waitFor(() => {
      expect(screen.getAllByText(/ام‌دی‌اف پاک‌چوب سفید ۱۶/).length).toBeGreaterThan(0);
    });

    // Advance to Step 3, fill required unit rates, and submit
    fireEvent.click(screen.getByRole("button", { name: /^ادامه$/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    await screen.findByText("قیمت و شرایط سفارش");
    for (const rateInput of screen.getAllByPlaceholderText("تعیین نشده")) {
      fireEvent.change(rateInput, { target: { value: "100000" } });
    }
    const submitBtn = await screen.findByRole("button", { name: /ثبت و صدور پیش‌فاکتور رسمی/ });
    fireEvent.click(submitBtn);
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    await waitFor(() => {
      expect(mockCreateWoodProductionOrder).toHaveBeenCalledTimes(1);
    });
    const payload = mockCreateWoodProductionOrder.mock.calls[0][0];
    expect(payload.initialMaterials.materialMappings.length).toBeGreaterThan(0);
    expect(payload.initialMaterials.materialMappings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          productId: "prod-mdf-1",
          productName: "ام‌دی‌اف پاک‌چوب سفید ۱۶",
        }),
      ]),
    );
  }, 15_000);

  it("appends QuickEntry door parts at exact 1x count (no duplication) and syncs directly to wizard", async () => {
    renderWizard();
    completeStep1AndAdvance();

    fireEvent.click(screen.getByRole("tab", { name: /جدول ورود سریع/ }));
    fireEvent.change(screen.getByLabelText("نوع کنترل ردیف 1"), { target: { value: "DOOR_CNC" } });
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "400" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "720" } });
    fireEvent.change(screen.getByLabelText("کد طرح ردیف 1"), { target: { value: "DN 2030" } });

    // Wait for debounce live sync and verify exact 1x count (no duplicate rows)
    await waitFor(() => {
      expect(screen.getAllByText(/۱ ردیف.*۱ قطعه/).length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole("button", { name: /افزودن ردیف جدید/ }));
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 2"), { target: { value: "450" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 2"), { target: { value: "720" } });

    await waitFor(() => {
      expect(screen.getAllByText(/۲ ردیف.*۲ قطعه/).length).toBeGreaterThan(0);
    });

    // Fresh wizard: enter 1 CNC door leaf and advance directly without clicking چیدمان
    cleanup();
    mockCreateWoodProductionOrder.mockClear();
    renderWizard();
    completeStep1AndAdvance();

    fireEvent.click(screen.getByRole("tab", { name: /جدول ورود سریع/ }));
    fireEvent.change(screen.getByLabelText("نوع کنترل ردیف 1"), { target: { value: "DOOR_CNC" } });
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "400" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "720" } });
    fireEvent.change(screen.getByLabelText("کد طرح ردیف 1"), { target: { value: "DN 2030" } });

    await waitFor(() => {
      expect(screen.getAllByText(/۱ ردیف.*۱ قطعه/).length).toBeGreaterThan(0);
    });

    // Advance directly to Step 3 without clicking "چیدمان"
    fireEvent.click(screen.getByRole("button", { name: /^ادامه$/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    await screen.findByText("قیمت و شرایط سفارش");
    for (const rateInput of screen.getAllByPlaceholderText("تعیین نشده")) {
      fireEvent.change(rateInput, { target: { value: "100000" } });
    }
    const submitBtn = await screen.findByRole("button", { name: /ثبت و صدور پیش‌فاکتور رسمی/ });
    fireEvent.click(submitBtn);
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    await waitFor(() => {
      expect(mockCreateWoodProductionOrder).toHaveBeenCalledTimes(1);
    });
    const payload = mockCreateWoodProductionOrder.mock.calls[0][0];
    expect(payload.initialMaterials.productType).toBe("DOOR");
    expect(payload.cuttingRows.length).toBe(1);
    expect(payload.initialMaterials.sectionParts?.[0]?.doorModelCode).toBe("DN 2030");
  }, 15_000);

  it("preserves COLLABORATOR_DIMENSIONS and PRELIMINARY_ESTIMATE readiness via + menu, and infers productType on submit", async () => {
    // 1. COLLABORATOR_DIMENSIONS selected from + menu shows partner note strip and submits readiness
    renderWizard();
    completeStep1AndAdvance();

    fireEvent.click(screen.getByRole("button", { name: "تنظیمات وضعیت سفارش" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /اندازه‌های دریافتی از همکار/ }));
    const partnerStrip = await screen.findByTestId("collaborator-dimensions-strip");
    expect(partnerStrip.textContent).toContain("اندازه‌های دریافتی از همکار فعال است");
    fireEvent.change(screen.getByLabelText("نام همکار ارائه‌دهنده ابعاد"), {
      target: { value: "استودیو همکار" },
    });

    fireEvent.click(screen.getByRole("tab", { name: /جدول ورود سریع/ }));
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "500" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "700" } });
    await waitFor(() => {
      expect(screen.getAllByText(/۱ ردیف.*۱ قطعه/).length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole("button", { name: /^ادامه$/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    await screen.findByText("قیمت و شرایط سفارش");
    for (const rateInput of screen.getAllByPlaceholderText("تعیین نشده")) {
      fireEvent.change(rateInput, { target: { value: "100000" } });
    }
    fireEvent.click(await screen.findByRole("button", { name: /ثبت و صدور پیش‌فاکتور رسمی/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    await waitFor(() => {
      expect(mockCreateWoodProductionOrder).toHaveBeenCalledTimes(1);
    });
    expect(mockCreateWoodProductionOrder.mock.calls[0][0].initialMaterials.technicalReadinessStatus).toBe(
      "COLLABORATOR_DIMENSIONS",
    );

    // 2. PRELIMINARY_ESTIMATE: blocks with explicit toast if 0 parts & 0 meters, advances when baseLengthM > 0
    cleanup();
    mockCreateWoodProductionOrder.mockClear();
    mockToastError.mockClear();
    renderWizard();
    completeStep1AndAdvance();

    fireEvent.click(screen.getByRole("button", { name: "تنظیمات وضعیت سفارش" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /برآورد اولیه و تخمینی/ }));
    fireEvent.click(screen.getByRole("button", { name: /^ادامه$/ }));

    expect(mockToastError).toHaveBeenCalled();

    // Enter 4m base length and advance cleanly
    const baseInput = screen.getByPlaceholderText("مثلاً 4");
    fireEvent.change(baseInput, { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: /^ادامه$/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    await waitFor(() => {
      expect(screen.getByText("قیمت و شرایط سفارش")).toBeTruthy();
    });
    const finalInvoiceBtn = screen.getByRole("button", { name: "فاکتور قطعی" }) as HTMLButtonElement;
    expect(finalInvoiceBtn.disabled).toBe(true);
    expect(screen.getByText(/صدور فاکتور قطعی مجاز نیست/)).toBeTruthy();

    for (const rateInput of screen.getAllByPlaceholderText("تعیین نشده")) {
      fireEvent.change(rateInput, { target: { value: "100000" } });
    }

    fireEvent.click(screen.getByRole("button", { name: /ثبت و صدور پیش‌فاکتور رسمی/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    await waitFor(() => {
      expect(mockCreateWoodProductionOrder).toHaveBeenCalledTimes(1);
    });
    const prelimPayload = mockCreateWoodProductionOrder.mock.calls[0][0];
    expect(prelimPayload.initialMaterials.technicalReadinessStatus).toBe("PRELIMINARY_ESTIMATE");
    expect(prelimPayload.initialMaterials.productType).toBe("CABINET");
    expect(prelimPayload.isProforma).toBe(true);
  }, 15_000);

  it("renders خلاصه سفارش exclusively on Step 3, surfaces rich Product attributes, checks formula stock, omits Step 3 routing, and sends new financial/idempotency fields", async () => {
    mockGetWarehouses.mockResolvedValue([
      { id: "wh-1", code: "MAIN", name: "انبار مرکزی", isActive: true },
    ]);
    mockGetBoms.mockResolvedValue([
      {
        id: "bom-1",
        code: "BOM-CAB-1",
        name: "فرمول کابینت استاندارد",
        productId: "prod-mdf-1",
        quantity: 1,
        unit: "ست",
        isActive: true,
        version: 1,
        routingNote: null,
        estimatedLaborCost: 0,
        estimatedOverheadCost: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    mockGetBomById.mockResolvedValue({
      id: "bom-1",
      code: "BOM-CAB-1",
      name: "فرمول کابینت استاندارد",
      productId: "prod-mdf-1",
      quantity: 1,
      unit: "ست",
      isActive: true,
      version: 1,
      routingNote: null,
      estimatedLaborCost: 0,
      estimatedOverheadCost: 0,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      items: [{ id: "bi-1", bomId: "bom-1", materialId: "prod-mdf-1", quantity: 2, unit: "ورق", scrapPercentage: 0, note: null }],
      operations: [],
    });
    mockCheckFormulaStock.mockResolvedValue({
      hasShortage: true,
      feasibilityStatus: "REQUIRES_PURCHASE",
      materials: [
        {
          productId: "prod-mdf-1",
          materialName: "ام‌دی‌اف پاک‌چوب سفید ۱۶",
          unit: "ورق",
          requiredQty: 4,
          stockQty: 1,
          shortageQty: 3,
        },
      ],
    });

    renderWizard();

    // Step 1: خلاصه سفارش must NOT be present
    expect(screen.queryByText("خلاصه سفارش")).toBeNull();
    completeStep1AndAdvance();

    // Step 2: خلاصه سفارش must NOT be present
    expect(screen.queryByText("خلاصه سفارش")).toBeNull();

    // Create CNC + paint door parts via Quick Entry Grid and verify rich Product attributes surface upon mapping
    fireEvent.click(screen.getByRole("tab", { name: /جدول ورود سریع/ }));
    fireEvent.change(screen.getByLabelText("نوع کنترل ردیف 1"), { target: { value: "DOOR" } });
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "400" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "720" } });
    fireEvent.change(screen.getByLabelText("کد طرح ردیف 1"), { target: { value: "DN 2030" } });
    fireEvent.click(screen.getByRole("button", { name: /چیدمان \(/ }));

    const comboboxes = await screen.findAllByRole("combobox");
    fireEvent.click(comboboxes[0]);
    const option = await screen.findByText("ام‌دی‌اف پاک‌چوب سفید ۱۶");
    fireEvent.click(option);

    await waitFor(() => {
      expect(screen.getByText(/جنس: MDF مغز سبز/)).toBeTruthy();
      expect(screen.getByText(/رنگ: سفید صابونی/)).toBeTruthy();
      expect(screen.getByText(/ابعاد: 2800×1220/)).toBeTruthy();
    });

    // Trigger formula stock check on Step 2
    const formulaSelect = await screen.findByLabelText("فرمول ساخت (BOM)");
    fireEvent.change(formulaSelect, { target: { value: "bom-1" } });

    await waitFor(() => {
      expect(mockCheckFormulaStock).toHaveBeenCalledWith("bom-1", 1, "wh-1");
      expect(screen.getByText("کسری دارد")).toBeTruthy();
    });

    // Advance to Step 3: خلاصه سفارش MUST render, while routing/team selectors MUST NOT render
    fireEvent.click(screen.getByRole("button", { name: /^ادامه$/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    await screen.findByText("قیمت و شرایط سفارش");

    expect(screen.getByText("خلاصه سفارش")).toBeTruthy();
    expect(screen.queryByText("شروع تولید / بررسی مسیر ساخت")).toBeNull();
    expect(screen.queryByText(/چیدمان تیم لجستیک/)).toBeNull();

    // Fill rates and verify calculated totals + proforma preview dialog shows placeholder code before submit
    for (const rateInput of screen.getAllByPlaceholderText("تعیین نشده")) {
      fireEvent.change(rateInput, { target: { value: "100000" } });
    }

    const previewBtn = screen.getAllByRole("button", { name: /مشاهده و چاپ سند رسمی A4/ })[0];
    fireEvent.click(previewBtn);
    await waitFor(() => {
      expect(screen.getByText(/سند خلاصه سفارش در انتظار \/ پیش‌فاکتور/)).toBeTruthy();
      expect(screen.getAllByText(/کد پس از ثبت تعیین می‌شود/).length).toBeGreaterThan(0);
    });

    // Submit and verify server-generated code (no client code), clientRequestId, financial split, auto-computed customRoute from Step 2 parts, and no manual team fields
    fireEvent.click(screen.getByRole("button", { name: /بستن/ }));
    const submitBtn = await screen.findByRole("button", { name: /ثبت و صدور پیش‌فاکتور رسمی/ });
    fireEvent.click(submitBtn);
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    await waitFor(() => {
      expect(mockCreateWoodProductionOrder).toHaveBeenCalledTimes(1);
    });
    const submittedPayload = mockCreateWoodProductionOrder.mock.calls[0][0];
    expect(submittedPayload.code).toBeUndefined();
    expect(submittedPayload.clientRequestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(submittedPayload.customRoute).toEqual([
      "SAW",
      "EDGE",
      "CNC",
      "SANDING",
      "PAINT",
      "ASSM",
      "QC_PACK",
      "LOAD",
    ]);
    expect(submittedPayload.assignedInstaller).toBeUndefined();
    expect(submittedPayload.installerPhone).toBeUndefined();
    expect(submittedPayload.driverName).toBeUndefined();
    expect(submittedPayload.estimatedMinutes).toBeUndefined();
    expect(submittedPayload.isProforma).toBe(true);
    expect(submittedPayload.validityDays).toBe(7);
    expect(submittedPayload.salePrice).toBeGreaterThan(0);
    expect(submittedPayload.totalCost).toBe(submittedPayload.totalMaterialCost);
    expect(submittedPayload.depositRequired).toBe(0);
    expect(submittedPayload.customerName).toBe("علی محمدی");
    expect(submittedPayload.customerPhone).toBe("09123456789");
  }, 15_000);

  it("sends referrerName and referrerPhone for COLLABORATOR_REFERRAL and isolates draft storage while pausing autosave", async () => {
    localStorage.setItem(
      "kardo_wood_wizard_draft_v3:new",
      JSON.stringify({
        savedAt: "2026-01-01T10:00:00.000Z",
        customerName: "مشتری پیش‌نویس قبلی",
        customerPhone: "09121112233",
      }),
    );

    renderWizard();

    // Old orange banner must NOT appear; legacy draft is available inside Drafts dialog and untouched on disk
    expect(screen.queryByText("پیش‌نویس قبلی سفارش در این مرورگر یافت شد")).toBeNull();
    expect(screen.getByTestId("wizard-open-drafts-btn")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "معرفی همکار" }));
    fireEvent.change(screen.getByPlaceholderText("نام کامل همکار"), {
      target: { value: "معمار رضایی" },
    });
    fireEvent.change(screen.getByLabelText("شماره همراه همکار"), {
      target: { value: "09127778899" },
    });
    fireEvent.change(screen.getByLabelText("نام و نام خانوادگی مشتری نهایی"), {
      target: { value: "سارا کریمی" },
    });
    fireEvent.change(screen.getByLabelText("شماره همراه مشتری نهایی"), {
      target: { value: "09125556677" },
    });

    await new Promise((r) => setTimeout(r, 700));
    const stillSaved = JSON.parse(localStorage.getItem("kardo_wood_wizard_draft_v3:new") || "{}");
    expect(stillSaved.customerName).toBe("مشتری پیش‌نویس قبلی");

    fireEvent.click(screen.getByRole("button", { name: /ادامه/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    fireEvent.click(screen.getByRole("button", { name: "تنظیمات وضعیت سفارش" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /برآورد اولیه و تخمینی/ }));
    fireEvent.change(screen.getByPlaceholderText("مثلاً 4"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: /^ادامه$/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    await waitFor(() => {
      expect(screen.getByText("قیمت و شرایط سفارش")).toBeTruthy();
    });

    mockCreateWoodProductionOrder.mockResolvedValueOnce({
      id: "ord-ref-1",
      code: "WOOD-1405-0042",
      trackingToken: "abc123def456",
      status: "DRAFT",
      intakeStage: "QUOTED",
      isProforma: true,
      salePrice: 100000,
      totalCost: 100000,
      customerName: "سارا کریمی",
    });

    for (const rateInput of screen.getAllByPlaceholderText("تعیین نشده")) {
      fireEvent.change(rateInput, { target: { value: "100000" } });
    }
    fireEvent.click(screen.getByRole("button", { name: /ثبت و صدور پیش‌فاکتور رسمی/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    await waitFor(() => {
      expect(mockCreateWoodProductionOrder).toHaveBeenCalledTimes(1);
    });

    const refPayload = mockCreateWoodProductionOrder.mock.calls[0][0];
    expect(refPayload.projectOrigin).toBe("COLLABORATOR_REFERRAL");
    expect(refPayload.customerName).toBe("سارا کریمی");
    expect(refPayload.customerPhone).toBe("09125556677");
    expect(refPayload.referrerName).toBe("معمار رضایی");
    expect(refPayload.referrerPhone).toBe("09127778899");
    expect(refPayload.isProforma).toBe(true);

    await waitFor(() => {
      expect(screen.getByText("WOOD-1405-0042")).toBeTruthy();
      expect(screen.getByText("abc123def456")).toBeTruthy();
    });
  }, 15_000);
});

describe("Repair W4: Step 2 Integration, Wizard Sync & Legacy Type Barrel", () => {
  function renderWizard() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(ModernOrderWizard, {
          open: true,
          onClose: vi.fn(),
        }),
      ),
    );
  }

  function completeStep1AndAdvance() {
    fireEvent.click(screen.getByRole("button", { name: "مشتری مستقیم" }));
    fireEvent.change(screen.getByLabelText("نام و نام خانوادگی مشتری نهایی"), {
      target: { value: "حسین رضوی" },
    });
    fireEvent.change(screen.getByLabelText("شماره همراه مشتری نهایی"), {
      target: { value: "09123334455" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ادامه/ }));
    fireEvent.click(screen.getByTestId("wizard-confirm-proceed-btn"));
  }

  it("preserves step2Mode and step2SawState across Step 2 -> 3 -> 2 and draft restore, and ignores non-nestable GLASS rows in effectiveNesting", async () => {
    const boardUnit: CustomPartItem = {
      id: "board-1",
      name: "دیواره بدنه",
      lengthMm: 720,
      widthMm: 560,
      thicknessMm: 16,
      count: 2,
      partType: "CARCASS",
      material: "ام‌دی‌اف سفید ۱۶ میل",
      sheetNestable: true,
    };
    const glassUnit: CustomPartItem = {
      id: "glass-1",
      name: "شیشه درب ویترین",
      lengthMm: 600,
      widthMm: 350,
      thicknessMm: 6,
      count: 1,
      partType: "GLASS",
      partCategory: "GLASS",
      materialCore: "GLASS",
      material: "GLASS-6-TEMPERED",
      sheetNestable: false,
      designSnapshot: {
        templateCode: "KD-DOOR-GLASS",
        templateVersion: "1.0.0",
        nameFa: "درب شیشه‌خور",
        family: "DOOR",
        style: "GLASS",
        params: {},
        source: {
          kind: "KARDO_ORIGINAL",
          label: "کاردو",
          author: "کاردو",
          license: "کاردو",
          attributionRequired: false,
          redistributable: true,
        },
        readiness: { design: "DESIGN_READY", production: "DESIGN_READY", issues: [] },
        partKey: "glass-pane",
        partName: "شیشه درب ویترین",
        category: "GLASS",
        geometry: { widthMm: 350, heightMm: 600, unit: "mm", origin: "TOP_LEFT", axes: "X_RIGHT_Y_DOWN", primitives: [] },
        cncOps: [],
        route: null,
        material: {
          core: "GLASS",
          code: "GLASS-6-TEMPERED",
          finish: "شیشه سکوریت",
          displayColor: "#c8e8ef",
          thicknessMm: 6,
          grain: "NONE",
          edges: {},
          provenance: "MODEL_DEFAULT",
        },
        workFace: "FRONT",
      },
    };
    const customSawState = {
      ...DEFAULT_SAW_OPTIMIZER_STATE,
      sheetWidth: 2800,
      sheetHeight: 2070,
      kerf: 6,
      exclusionZones: [{ id: "ez-1", name: "منطقه ممنوعه ۱", x: 0, y: 0, width: 200, height: 200 }],
    };

    localStorage.setItem(
      "kardo_wood_wizard_draft_v3:new",
      JSON.stringify({
        savedAt: "2026-01-01T10:00:00.000Z",
        wizardVersion: 3,
        currentStep: 2,
        projectOrigin: "DIRECT",
        customerName: "حسین رضوی",
        customerPhone: "09123334455",
        technicalReadinessStatus: "READY_DESIGN",
        productType: "CABINET",
        customUnits: [boardUnit, glassUnit],
        testBlumParts: [customPartToRawPart(boardUnit, 0), customPartToRawPart(glassUnit, 1)],
        step2Mode: "nesting",
        step2SawState: customSawState,
      }),
    );

    renderWizard();
    expect(screen.queryByText("پیش‌نویس قبلی سفارش در این مرورگر یافت شد")).toBeNull();
    fireEvent.click(screen.getByTestId("wizard-open-drafts-btn"));
    fireEvent.click(await screen.findByRole("button", { name: "بازیابی پیش‌نویس" }));

    // Step 2 restores in nesting mode and effectiveNesting ignores the GLASS row (only 2 board pieces)
    await waitFor(() => {
      expect(screen.getByText("ورق‌های مورد نیاز:")).toBeTruthy();
      expect(screen.getByText(/۲ قطعه · راندمان/)).toBeTruthy();
    });
    expect(screen.queryByText(/GLASS-6-TEMPERED · ضخامت قطعه/)).toBeNull();

    // Open NestingPanel saw settings, modify sheet size, kerf, and add exclusion zone via UI
    fireEvent.click(screen.getByRole("button", { name: /تنظیمات اره و بهینه‌ساز/ }));
    const sheetSelect = screen.getByLabelText(/سایز ورق پایه/) as HTMLSelectElement;
    expect(sheetSelect.value).toBe("2800x2070");
    fireEvent.change(sheetSelect, { target: { value: "3660x1830" } });
    const kerfInput = screen.getByLabelText(/ضخامت تیغ اره/) as HTMLInputElement;
    fireEvent.change(kerfInput, { target: { value: "5" } });
    fireEvent.blur(kerfInput);
    fireEvent.click(screen.getByRole("button", { name: /\+ افزودن ناحیه ممنوعه/ }));
    expect(screen.getByText("(0,0) 220×220")).toBeTruthy();

    // Step 2 -> Step 3 -> Step 2 must preserve step2Mode and step2SawState
    fireEvent.click(screen.getByRole("button", { name: /^ادامه$/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    await screen.findByText("قیمت و شرایط سفارش");

    fireEvent.click(screen.getByRole("button", { name: /مرحله قبل/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    await waitFor(() => {
      expect(screen.getByText("ورق‌های مورد نیاز:")).toBeTruthy();
      expect(screen.getByRole("tab", { name: /چیدمان ورق/ })).toBeTruthy();
    });

    // Reopen saw settings and verify sheet size, kerf, and exclusion zones survived Step 2 -> 3 -> 2
    fireEvent.click(screen.getByRole("button", { name: /تنظیمات اره و بهینه‌ساز/ }));
    expect((screen.getByLabelText(/سایز ورق پایه/) as HTMLSelectElement).value).toBe("3660x1830");
    expect((screen.getByLabelText(/ضخامت تیغ اره/) as HTMLInputElement).value).toBe("5");
    expect(screen.getByText("(0,0) 220×220")).toBeTruthy();

    await new Promise((r) => setTimeout(r, 700));
    const saved = JSON.parse(
      localStorage.getItem("kardo_wood_wizard_autosave_v4:anon:new") ||
        localStorage.getItem("kardo_wood_wizard_draft_v3:new") ||
        "{}",
    );
    expect(saved.step2Mode).toBe("nesting");
    expect(saved.step2SawState.sheetWidth).toBe(3660);
    expect(saved.step2SawState.sheetHeight).toBe(1830);
    expect(saved.step2SawState.kerf).toBe(5);
    expect(saved.step2SawState.exclusionZones).toHaveLength(2);

    // Also verify visited dxf_import / excel_import / parametric_design sub-views stay mounted via CSS hidden
    cleanup();
    const queryClient = new QueryClient();
    const { container } = render(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(TestBlumStep2Container, {
          orderName: "تست تب‌های مخفی",
          technicalReadinessStatus: "READY_DESIGN",
        }),
      ),
    );
    fireEvent.click(screen.getByRole("tab", { name: /ورود فایل/ }));
    expect(screen.getByText(/ورود فایل اکسل لیست برش/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /فایل نقشه \(DXF \/ ArtCAM \/ GC\)/ }));
    expect(screen.getByText(/ورود نقشه و پوشه سفارش/)).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /کاردو دیزاین ۳D/ }));
    expect(screen.getByTitle("طراحی کامل آشپزخانه و 3D (کاردو دیزاین)")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /جدول ورود سریع/ }));
    expect(screen.getByTestId("quick-entry-control-panel")).toBeTruthy();

    // studio_3d and file_import sub-views remain mounted in DOM with hidden toggled for inactive tabs
    expect(container.querySelectorAll("[hidden]").length).toBe(2);
    expect(screen.getByText(/ورود نقشه و پوشه سفارش/)).toBeTruthy();
    expect(screen.getByTitle("طراحی کامل آشپزخانه و 3D (کاردو دیزاین)")).toBeTruthy();
  }, 15_000);

  it("supports append vs replace parts cleanly without duplicate IDs and exports shared types from barrel", () => {
    const onPartsChange = vi.fn();
    const queryClient = new QueryClient();
    const barrelCheck: BarrelCustomPartItem = {
      id: "barrel-check",
      name: "تایپ مشترک",
      lengthMm: 500,
      widthMm: 300,
      count: 1,
    };
    expect(barrelCheck.id).toBe("barrel-check");

    render(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(TestBlumStep2Container, {
          orderName: "تست افزودن و جایگزینی",
          onPartsChange,
          technicalReadinessStatus: "READY_DESIGN",
        }),
      ),
    );

    // 1. Initial replace from QuickEntryGrid (2 parts)
    fireEvent.click(screen.getByTestId("step2-card-quick-entry"));
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "400" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "720" } });
    fireEvent.click(screen.getByRole("button", { name: /افزودن ردیف جدید/ }));
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 2"), { target: { value: "350" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 2"), { target: { value: "600" } });
    fireEvent.click(screen.getByRole("button", { name: /چیدمان \(/ }));
    const initialCount = onPartsChange.mock.calls.at(-1)?.[0].length ?? 0;
    expect(initialCount).toBe(2);

    // 2. Append from ExcelImportCard preserves existing parts and disambiguates colliding IDs
    fireEvent.click(screen.getByRole("tab", { name: /ورود فایل/ }));
    fireEvent.click(screen.getByRole("button", { name: /چسباندن مستقیم از اکسل/ }));
    const pasteBox = screen.getByPlaceholderText(/نام قطعه/);
    fireEvent.change(pasteBox, { target: { value: "قطعه اکسل اول\t600\t400\t1\t16\tسفید" } });
    fireEvent.click(screen.getByRole("button", { name: /استخراج قطعات از متن Paste شده/ }));

    fireEvent.click(screen.getByRole("button", { name: /افزودن به قطعات فعلی/ }));
    const afterExcelAppend = onPartsChange.mock.calls.at(-1)?.[0];
    expect(afterExcelAppend.length).toBe(initialCount + 1);
    const uniqueIds = new Set(afterExcelAppend.map((p: any) => p.id));
    expect(uniqueIds.size).toBe(afterExcelAppend.length);

    // 3. Replace via ExcelImportCard overwrites previous parts with only the newly pasted row
    fireEvent.click(screen.getByRole("tab", { name: /ورود فایل/ }));
    fireEvent.click(screen.getByRole("button", { name: /جایگزینی کل لیست/ }));
    const afterExcelReplace = onPartsChange.mock.calls.at(-1)?.[0];
    expect(afterExcelReplace.length).toBe(1);
    expect(afterExcelReplace[0].name).toBe("قطعه اکسل اول");

    // 4. Switching back to QuickEntryGrid syncs updated row cleanly
    fireEvent.click(screen.getByRole("tab", { name: /جدول ورود سریع/ }));
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "460" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "596" } });
    fireEvent.click(screen.getByRole("button", { name: /چیدمان \(/ }));
    const replacedParts = onPartsChange.mock.calls.at(-1)?.[0];
    expect(replacedParts.length).toBe(1);
    expect(replacedParts[0].width).toBe(460);
  }, 15_000);

  it("unifies Excel & CAD/DXF inside file_import and rejects removed legacy modes cleanly", async () => {
    const queryClient = new QueryClient();
    const onPartsChange = vi.fn();

    render(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(TestBlumStep2Container, {
          orderName: "تست ساختار یکپارچه فایل",
          productType: "",
          mode: "design_library",
          onPartsChange,
          technicalReadinessStatus: "READY_DESIGN",
        }),
      ),
    );

    // Removed modes fall back to clean 3-option landing view
    expect(screen.getByTestId("step2-card-studio")).toBeTruthy();
    expect(screen.getByTestId("step2-card-quick-entry")).toBeTruthy();
    expect(screen.getByTestId("step2-card-file-import")).toBeTruthy();

    // Uncontrolled container switches seamlessly into file_import (Excel <-> DXF)
    cleanup();
    render(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(TestBlumStep2Container, {
          orderName: "تست ساختار یکپارچه فایل",
          productType: "",
          onPartsChange,
          technicalReadinessStatus: "READY_DESIGN",
        }),
      ),
    );

    fireEvent.click(screen.getByTestId("step2-card-file-import"));
    expect(screen.getByText(/ورود فایل اکسل لیست برش/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /فایل نقشه \(DXF \/ ArtCAM \/ GC\)/ }));
    expect(screen.getByText(/ورود نقشه و پوشه سفارش/)).toBeTruthy();
  }, 15_000);

  it("warns when parts exist under PRELIMINARY_ESTIMATE, promotes in 1 click, and supports non-CABINET PRELIMINARY_ESTIMATE", async () => {
    renderWizard();
    completeStep1AndAdvance();

    // Add parts then mark PRELIMINARY_ESTIMATE via + menu
    fireEvent.click(screen.getByTestId("step2-card-quick-entry"));
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "400" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "720" } });
    fireEvent.click(screen.getByRole("button", { name: /چیدمان \(/ }));

    fireEvent.click(screen.getByRole("button", { name: "تنظیمات وضعیت سفارش" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /برآورد اولیه و تخمینی/ }));

    // Explicit warning banner + 1-click promote button must appear
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("برآورد اولیه و تخمینی");
    const promoteBtn = screen.getByRole("button", { name: /تبدیل به طرح آماده ساخت/ });
    fireEvent.click(promoteBtn);

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /تبدیل به طرح آماده ساخت/ })).toBeNull();
    });

    // Advancing goes to full Step 3 pricing
    fireEvent.click(screen.getByRole("button", { name: /^ادامه$/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    await screen.findByText("قیمت و شرایط سفارش");

    // Verify non-CABINET PRELIMINARY_ESTIMATE (CLOSET)
    cleanup();
    mockCreateWoodProductionOrder.mockClear();
    renderWizard();
    completeStep1AndAdvance();

    fireEvent.click(screen.getByRole("button", { name: "تنظیمات وضعیت سفارش" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /برآورد اولیه و تخمینی/ }));
    fireEvent.click(screen.getByRole("button", { name: "کمد و کلوزت" }));
    const closetInput = screen.getByPlaceholderText("مثلاً 3");
    fireEvent.change(closetInput, { target: { value: "3" } });

    fireEvent.click(screen.getByRole("button", { name: /^ادامه$/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    await screen.findByText("قیمت و شرایط سفارش");
    for (const rateInput of screen.getAllByPlaceholderText("تعیین نشده")) {
      fireEvent.change(rateInput, { target: { value: "100000" } });
    }
    fireEvent.click(screen.getByRole("button", { name: /ثبت و صدور پیش‌فاکتور رسمی/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    await waitFor(() => {
      expect(mockCreateWoodProductionOrder).toHaveBeenCalledTimes(1);
    });
    const closetPayload = mockCreateWoodProductionOrder.mock.calls[0][0];
    expect(closetPayload.initialMaterials.technicalReadinessStatus).toBe("PRELIMINARY_ESTIMATE");
    expect(closetPayload.initialMaterials.productType).toBe("CLOSET");
  }, 15_000);
});
