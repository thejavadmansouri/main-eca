import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  customPartToRawPart,
  rawPartToCustomPart,
} from "@/components/wood/test-blum/ParametricDesignBranch";
import { importWorkshopCustomerFiles } from "@/components/wood/test-blum/workshop-cnc-importer";
import { generateDefaultWorkflow } from "@/components/wood/test-blum/workflow-generator";
import { MasterProductionDossierModal } from "@/components/wood/test-blum/MasterProductionDossierModal";
import {
  ModernOrderWizard,
  buildWizardCuttingRows,
} from "@/components/wood/modern-order-wizard";
import { convertToRawPart, kardoAiProcessOrder } from "@/lib/kardo-ai/kardo-ai-engine";
import { snapshotFromImportedPart } from "./imported";

const mockCreateWoodProductionOrder = vi.fn();

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock("@/lib/api", () => ({
  apiUrl: (path: string) => path,
  createWoodProductionOrder: (...args: any[]) => mockCreateWoodProductionOrder(...args),
  createCustomer: vi.fn(),
  searchCustomers: vi.fn().mockResolvedValue([]),
  getCustomer: vi.fn().mockResolvedValue(null),
  lookupCustomer: vi.fn().mockResolvedValue({ exactMatch: null, similarCustomers: [] }),
  getWarehouses: vi.fn().mockResolvedValue([{ id: "wh-1", code: "MAIN", name: "انبار مرکزی", isActive: true }]),
  checkFormulaStock: vi.fn(),
  getProducts: vi.fn().mockResolvedValue([]),
  searchProducts: vi.fn().mockResolvedValue([]),
  getCategories: vi.fn().mockResolvedValue([]),
  getUsers: vi.fn().mockResolvedValue([]),
  sendTrackingLinkSms: vi.fn(),
  getDesignerOrder: vi.fn(),
  getWorkshopServiceRates: vi.fn().mockResolvedValue([]),
  getBoms: vi.fn().mockResolvedValue([]),
  getBomById: vi.fn(),
  getWoodWorkstations: vi.fn().mockResolvedValue([]),
  getShopSettings: vi.fn().mockResolvedValue({}),
  getActiveCustomerCategories: vi.fn().mockResolvedValue([]),
  getOffcuts: vi.fn().mockResolvedValue([]),
  createOffcut: vi.fn(),
  getDesignTemplates: vi.fn().mockResolvedValue([]),
}));

function rectGCodeMoves(minX: number, minY: number, maxX: number, maxY: number, z: number): string {
  return [
    `G0 X${minX.toFixed(3)} Y${minY.toFixed(3)} Z-17.000`,
    `G1 Z${z.toFixed(3)} F2400.000`,
    `G1 X${maxX.toFixed(3)} Y${minY.toFixed(3)} F10800.000`,
    `X${maxX.toFixed(3)} Y${maxY.toFixed(3)}`,
    `X${minX.toFixed(3)} Y${maxY.toFixed(3)}`,
    `X${minX.toFixed(3)} Y${minY.toFixed(3)}`,
    `G0 Z-17.000`,
  ].join("\n");
}

const SAMPLE_DOOR_GC = [
  "%",
  "G90",
  "G71",
  "T12",
  "G0 X430.5 Y91.5 Z-17.000",
  "G1 Z5.500 F2400.000",
  "G1 X451.0 Y71.0 Z0.000",
  "X430.5 Y91.5 Z5.500",
  "X430.5 Y620.5",
  "X91.5 Y620.5",
  "X91.5 Y91.5",
  "X430.5 Y91.5",
  "G0 Z-17.000",
  "T5",
  rectGCodeMoves(110, 110, 412, 602, 2.0),
  "T10",
  rectGCodeMoves(65, 65, 457, 647, 2.0),
  "M30",
  "%",
].join("\n");

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (typeof Element !== "undefined") {
    if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
    if (!Element.prototype.scrollTo) Element.prototype.scrollTo = () => {};
  }
});

beforeEach(() => {
  localStorage.clear();
  mockCreateWoodProductionOrder.mockReset().mockResolvedValue({
    id: "ord-route-1",
    code: "WOOD-1405-7777",
    status: "DRAFT",
    currentStage: "DRAFT",
    customRoute: [],
    notes: "",
  });
});

afterEach(() => {
  cleanup();
});

describe("Imported CNC door route & edge-band preservation", () => {
  it("preserves imported CNC door route end-to-end: import -> ParametricDesignBranch -> wizard cuttingRows -> convertToRawPart", () => {
    const imported = importWorkshopCustomerFiles([
      { name: "2061 toolpath.tpl", bytes: new Uint8Array(Buffer.from("T-V 150-60\0TBN 6-5\0", "utf16le")) },
      { name: "door1---2add------522---712.GC", text: SAMPLE_DOOR_GC },
    ]);

    expect(imported.parts).toHaveLength(1);
    const importedDoor = imported.parts[0]!;
    const expectedStations = ["SAW", "CNC", "SANDING", "GLUE", "VACUUM", "QC_PACK"];
    expect(importedDoor.customWorkflowSteps.map((s) => s.stationCode)).toEqual(expectedStations);
    expect(importedDoor.designSnapshot?.route?.steps.map((s) => s.stationCode)).toEqual(expectedStations);

    // 1. Round-trip through ParametricDesignBranch converters
    const customUnit = rawPartToCustomPart(importedDoor, 0);
    expect(customUnit.customWorkflowSteps?.map((s) => s.stationCode)).toEqual(expectedStations);
    expect(customUnit.designRouteSteps?.map((s) => s.stationCode)).toEqual(expectedStations);

    const backToRaw = customPartToRawPart(customUnit, 0);
    expect(backToRaw.customWorkflowSteps?.map((s) => s.stationCode)).toEqual(expectedStations);
    expect(backToRaw.designRouteSteps?.map((s) => s.stationCode)).toEqual(expectedStations);

    // 2. Wizard cuttingRows payload persists route into designSnapshot.route.steps
    const [cuttingRow] = buildWizardCuttingRows([customUnit], {
      bodyMaterial: "ام‌دی‌اف سفید ۱۶ میل",
      doorMaterial: "ام‌دی‌اف خام ممبران‌پذیر ۱۸ میل",
    });
    expect(cuttingRow.grainDirection).toBe("LENGTHWISE");
    expect(cuttingRow.designSnapshot?.route?.steps.map((s) => s.stationCode)).toEqual(expectedStations);
    expect(cuttingRow.designSnapshot?.cncOps).toHaveLength(1);
    expect(cuttingRow.designSnapshot?.cncOps[0]).toMatchObject({
      depthMm: 5.5,
      depthSource: "SOURCE_FILE",
      machineProfileId: "",
      approvedBy: "",
      approvedAt: "",
      requiresApproval: true,
    });
    expect(cuttingRow.designSnapshot?.cncOps[0]?.toolFamily).toContain("T12: T-V 150-60");
    expect(cuttingRow.designSnapshot?.cncOps[0]?.depthSource).not.toBe("TECH_APPROVED");

    // 3. Restoring DB row via convertToRawPart + kardoAiProcessOrder keeps exact route without EDGE/ASSM
    const restoredRaw = convertToRawPart(
      {
        id: "cli-door-1",
        ...cuttingRow,
        barcode: "701",
      },
      0,
    );
    expect(restoredRaw.customWorkflowSteps?.map((s) => s.stationCode)).toEqual(expectedStations);
    expect(restoredRaw.designSnapshot).toEqual(cuttingRow.designSnapshot);
    expect(restoredRaw.grainDirection).toBe("LENGTHWISE");
    expect(restoredRaw.grain).toBe("VERTICAL");
    expect(restoredRaw.allowRotation).toBe(false);

    const processed = kardoAiProcessOrder(
      { id: "ord-1", code: "WOOD-1405-7777" },
      [{ id: "cli-door-1", ...cuttingRow }],
    );
    expect(processed.partsWithWorkflow[0]!.workflow.map((s) => s.stationCode)).toEqual(expectedStations);
  });

  it("builds designSnapshot via snapshotFromImportedPart and persists customWorkflowSteps when a row has no snapshot", () => {
    const customOnly = rawPartToCustomPart(
      {
        id: "no-snap-door",
        name: "درب خام سفارشی",
        length: 716,
        height: 716,
        width: 396,
        thickness: 18,
        count: 2,
        material: "ام‌دی‌اف خام ۱۸ میل",
        isDoor: true,
        isCnc: true,
        grain: "VERTICAL",
        customWorkflowSteps: [
          { id: "cut", stationCode: "SAW", title: "برش", stationBadge: "۱: برش", active: true, done: false, note: "برش" },
          { id: "cnc", stationCode: "CNC", title: "CNC", stationBadge: "۲: CNC", active: true, done: false, note: "ابزارزنی" },
          { id: "paint", stationCode: "PAINT", title: "رنگ", stationBadge: "۶: رنگ", active: true, done: false, note: "پلی‌اورتان" },
          { id: "qc", stationCode: "QC_PACK", title: "کنترل", stationBadge: "۸: QC", active: true, done: false, note: "بسته‌بندی" },
        ],
      },
      0,
    );
    expect(customOnly.designSnapshot).toBeUndefined();

    const [row] = buildWizardCuttingRows([customOnly]);
    expect(row.designSnapshot).toBeDefined();
    expect(row.designSnapshot?.route?.steps.map((s) => s.stationCode)).toEqual([
      "SAW",
      "CNC",
      "PAINT",
      "QC_PACK",
    ]);
    expect(row.designSnapshot?.cncOps).toHaveLength(1);
    expect(row.designSnapshot?.cncOps[0]).toMatchObject({
      depthMm: 0,
      depthSource: "UNSET",
      toolFamily: "",
      machineProfileId: "",
      approvedBy: "",
      approvedAt: "",
      requiresApproval: true,
    });

    const nonCncCustom = rawPartToCustomPart(
      {
        id: "no-cnc-shelf",
        name: "طبقه بدون CNC",
        length: 600,
        height: 600,
        width: 300,
        thickness: 16,
        count: 1,
        material: "ام‌دی‌اف سفید ۱۶ میل",
        isDoor: false,
        isCnc: false,
        customWorkflowSteps: [
          { id: "cut", stationCode: "SAW", title: "برش", stationBadge: "۱: برش", active: true, done: false, note: "برش" },
          { id: "pvc", stationCode: "EDGE", title: "PVC", stationBadge: "۲: PVC", active: true, done: false, note: "نوار" },
          { id: "qc", stationCode: "QC_PACK", title: "کنترل", stationBadge: "۸: QC", active: true, done: false, note: "بسته‌بندی" },
        ],
      },
      1,
    );
    const [nonCncRow] = buildWizardCuttingRows([nonCncCustom]);
    expect(nonCncRow.designSnapshot?.cncOps).toEqual([]);

    const restored = convertToRawPart({ id: "cli-no-snap", ...row }, 0);
    expect(restored.customWorkflowSteps?.map((s) => s.stationCode)).toEqual([
      "SAW",
      "CNC",
      "PAINT",
      "QC_PACK",
    ]);
  });

  it("carries imported CNC door route through ModernOrderWizard UI submit payload into convertToRawPart", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(ModernOrderWizard, { open: true, onClose: vi.fn() }),
      ),
    );

    // Step 1
    fireEvent.click(screen.getByRole("button", { name: "مشتری مستقیم" }));
    fireEvent.change(screen.getByLabelText("نام و نام خانوادگی مشتری نهایی"), {
      target: { value: "سعید کریمی" },
    });
    fireEvent.change(screen.getByLabelText("شماره همراه مشتری نهایی"), {
      target: { value: "09123456789" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ادامه/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    // Step 2 -> file_import -> CAD / ArtCAM / DXF import
    fireEvent.click(screen.getByTestId("step2-card-file-import"));
    fireEvent.click(screen.getByRole("button", { name: /فایل نقشه \(DXF \/ ArtCAM \/ GC\)/ }));

    const fileInput = document.querySelector('input[type="file"][accept*=".gc"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    const tplBytes = Buffer.from("T-V 150-60\0TBN 6-5\0", "utf16le");
    const tplFile = new File([tplBytes], "2061 toolpath.tpl");
    Object.defineProperty(tplFile, "arrayBuffer", {
      value: async () => tplBytes.buffer.slice(tplBytes.byteOffset, tplBytes.byteOffset + tplBytes.byteLength),
    });
    const gcFile = new File([SAMPLE_DOOR_GC], "door1---2add------522---712.GC", { type: "text/plain" });
    Object.defineProperty(gcFile, "text", {
      value: async () => SAMPLE_DOOR_GC,
    });

    fireEvent.change(fileInput, { target: { files: [tplFile, gcFile] } });

    const confirmImportBtn = await screen.findByRole("button", {
      name: /تأیید و ورود مستقیم به چیدمان Kardo AI/,
    });
    expect(screen.getAllByText(/نیازمند تأیید فنی CNC پس از ثبت سفارش/).length).toBeGreaterThan(0);
    fireEvent.click(confirmImportBtn);

    // Wizard Step 2 summary notice for CNC part
    await screen.findByLabelText(/وضعیت تأیید فنی قطعات CNC/);

    // Advance to Step 3 and submit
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

    const submittedPayload = mockCreateWoodProductionOrder.mock.calls[0][0];
    expect(submittedPayload.cuttingRows).toHaveLength(1);
    const submittedRow = submittedPayload.cuttingRows[0];
    expect(submittedRow.designSnapshot?.cncOps).toHaveLength(1);
    expect(submittedRow.designSnapshot?.cncOps[0]).toMatchObject({
      depthMm: 5.5,
      depthSource: "SOURCE_FILE",
      machineProfileId: "",
      approvedBy: "",
      approvedAt: "",
    });
    expect(submittedRow.designSnapshot?.cncOps[0]?.toolFamily).toContain("T12: T-V 150-60");
    expect(submittedRow.designSnapshot?.route?.steps.map((s: any) => s.stationCode)).toEqual([
      "SAW",
      "CNC",
      "SANDING",
      "GLUE",
      "VACUUM",
      "QC_PACK",
    ]);

    const restored = convertToRawPart({ id: "cli-wizard-1", ...submittedRow }, 0);
    expect(restored.customWorkflowSteps?.map((s) => s.stationCode)).toEqual([
      "SAW",
      "CNC",
      "SANDING",
      "GLUE",
      "VACUUM",
      "QC_PACK",
    ]);
  }, 15_000);

  it("treats empty string, '-', '0', and 'بدون نوار' as not banded in convertToRawPart, snapshotFromImportedPart, and MasterProductionDossierModal", () => {
    const unbandedDbItem = {
      id: "unbanded-1",
      partName: "درب خام بدون نوار",
      lengthMm: 716,
      widthMm: 396,
      thicknessMm: 18,
      quantity: 2,
      materialType: "ام‌دی‌اف خام ۱۸ میل",
      edgeL1: "بدون نوار",
      edgeL2: "-",
      edgeW1: "0",
      edgeW2: "",
      isDoor: true,
      isCnc: true,
    };

    const rawUnbanded = convertToRawPart(unbandedDbItem, 0);
    expect(rawUnbanded.edges).toEqual({ top: false, bottom: false, left: false, right: false });
    expect(rawUnbanded.pvc2mm).toBe(0);
    expect(generateDefaultWorkflow(rawUnbanded).some((step) => step.stationCode === "EDGE")).toBe(false);

    const bandedRaw = convertToRawPart({ ...unbandedDbItem, edgeL1: "PVC 2mm" }, 0);
    expect(bandedRaw.edges?.top).toBe(true);
    expect(generateDefaultWorkflow(bandedRaw).some((step) => step.stationCode === "EDGE")).toBe(true);

    const snap = snapshotFromImportedPart({
      id: "snap-unbanded",
      name: "قطعه بدون نوار",
      lengthMm: 600,
      widthMm: 300,
      thicknessMm: 16,
      edgeL1: "بدون نوار",
      edgeL2: "-",
      edgeW1: "0",
      edgeW2: "",
      edges: { top: true, bottom: true, left: true, right: true },
      allowOutlineFallback: true,
    });
    expect(snap?.material.edges).toEqual({
      L1: undefined,
      L2: undefined,
      W1: undefined,
      W2: undefined,
    });

    render(
      React.createElement(MasterProductionDossierModal, {
        open: true,
        onOpenChange: vi.fn(),
        order: { id: "ord-1", code: "WOOD-1405-1111", customerName: "احمدی" },
        cuttingItems: [
          {
            id: "raw-body-1",
            partName: "پنل ساده خام",
            lengthMm: 600,
            widthMm: 300,
            thicknessMm: 16,
            quantity: 3,
            materialType: "MDF خام ۱۶ میل",
            edgeL1: "بدون نوار",
            edgeL2: "-",
            edgeW1: "0",
            edgeW2: "",
          },
          {
            id: "edged-body-1",
            partName: "پنل نواردار واقعی",
            lengthMm: 600,
            widthMm: 300,
            thicknessMm: 16,
            quantity: 1,
            materialType: "MDF سفید ۱۶ میل",
            edgeL1: "PVC 2mm",
            edgeL2: "بدون نوار",
          },
        ],
      }),
    );

    const edgeHeader = screen.getByText("خوشه ۱: بدنه یونیت و نوار لبه (PVC)").closest("div")!;
    expect(within(edgeHeader).getByText("۱ قطعه")).toBeTruthy();
    const edgeCard = edgeHeader.parentElement!;
    expect(within(edgeCard).queryByText(/پنل ساده خام/)).toBeNull();
    expect(within(edgeCard).getByText(/پنل نواردار واقعی/)).toBeTruthy();
  });

  it("carries grainDirection and sets allowRotation=false for grained items in convertToRawPart", () => {
    const lengthwise = convertToRawPart(
      {
        id: "grain-1",
        partName: "ستون روکش بلوط",
        lengthMm: 720,
        widthMm: 100,
        thicknessMm: 18,
        grainDirection: "LENGTHWISE",
      },
      0,
    );
    expect(lengthwise.grainDirection).toBe("LENGTHWISE");
    expect(lengthwise.grain).toBe("VERTICAL");
    expect(lengthwise.allowRotation).toBe(false);

    const widthwise = convertToRawPart(
      {
        id: "grain-2",
        partName: "پاخور عرضی",
        lengthMm: 1200,
        widthMm: 100,
        thicknessMm: 18,
        grainDirection: "WIDTHWISE",
      },
      1,
    );
    expect(widthwise.grainDirection).toBe("WIDTHWISE");
    expect(widthwise.grain).toBe("HORIZONTAL");
    expect(widthwise.allowRotation).toBe(false);

    const none = convertToRawPart(
      {
        id: "grain-3",
        partName: "طبقه ساده",
        lengthMm: 800,
        widthMm: 500,
        thicknessMm: 16,
        grainDirection: "NONE",
      },
      2,
    );
    expect(none.grainDirection).toBe("NONE");
    expect(none.grain).toBe("NONE");
    expect(none.allowRotation).toBe(true);
  });
});
