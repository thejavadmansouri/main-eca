import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildDeterministicMaterialKey } from "./material-key";
import { StationTabletView } from "./StationTabletView";
import { StationIncomingReviewModal } from "./StationIncomingReviewModal";
import { StationHandoverDialog } from "../station-handover-dialog";
import { VeneerRollsTab } from "@/app/admin/wood-industry/_components/veneer-rolls-tab";
import { PaintMixingTab } from "@/app/admin/wood-industry/_components/paint-mixing-tab";

const mocks = vi.hoisted(() => ({
  getStationQueue: vi.fn(),
  getWoodWorkstations: vi.fn(),
  getOffcuts: vi.fn(),
  getOffcutSuggestions: vi.fn(),
  consumeOffcut: vi.fn(),
  createOffcut: vi.fn(),
  getStationBatchReview: vi.fn(),
  submitStationBatchReview: vi.fn(),
  getActiveWorkSessions: vi.fn(),
  processShopFloorScan: vi.fn(),
  processStationHandover: vi.fn(),
  finishWorkshopPacking: vi.fn(),
  startWorkSession: vi.fn(),
  finishWorkSession: vi.fn(),
  issuePartLabel: vi.fn(),
  listVeneerStock: vi.fn(),
  getVeneerSummary: vi.fn(),
  createVeneerStock: vi.fn(),
  planVeneerRollLayout: vi.fn(),
  consumeVeneerStock: vi.fn(),
  listVeneerConsumptions: vi.fn(),
  getComprehensiveProductionMatrix: vi.fn(),
  printWorkshopLabelDirect: vi.fn(),
  getPaintBatches: vi.fn(),
  createPaintBatch: vi.fn(),
  getPaintWarehouseInventory: vi.fn(),
  readWorkshopNetworkScale: vi.fn(),
  getOrderCncReview: vi.fn(),
  approveOrderCncOps: vi.fn(),
  getCuttingList: vi.fn(),
  getWoodOrder: vi.fn(),
  checkOrderMaterialsFeasibility: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
  uiToast: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
    info: mocks.toastInfo,
  },
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.uiToast }),
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector?: (s: any) => any) => {
    const state = {
      user: {
        id: "user-1",
        username: "operator",
        fullName: "اپراتور کارگاه",
        role: "ADMIN",
      },
      hasRole: () => true,
    };
    return selector ? selector(state) : state;
  },
}));

vi.mock("@/lib/api", () => ({
  getStationQueue: mocks.getStationQueue,
  getWoodWorkstations: mocks.getWoodWorkstations,
  getOffcuts: mocks.getOffcuts,
  getOffcutSuggestions: mocks.getOffcutSuggestions,
  consumeOffcut: mocks.consumeOffcut,
  createOffcut: mocks.createOffcut,
  getStationBatchReview: mocks.getStationBatchReview,
  submitStationBatchReview: mocks.submitStationBatchReview,
  getActiveWorkSessions: mocks.getActiveWorkSessions,
  processShopFloorScan: mocks.processShopFloorScan,
  processStationHandover: mocks.processStationHandover,
  finishWorkshopPacking: mocks.finishWorkshopPacking,
  startWorkSession: mocks.startWorkSession,
  finishWorkSession: mocks.finishWorkSession,
  issuePartLabel: mocks.issuePartLabel,
  listVeneerStock: mocks.listVeneerStock,
  getVeneerSummary: mocks.getVeneerSummary,
  createVeneerStock: mocks.createVeneerStock,
  planVeneerRollLayout: mocks.planVeneerRollLayout,
  consumeVeneerStock: mocks.consumeVeneerStock,
  listVeneerConsumptions: mocks.listVeneerConsumptions,
  getComprehensiveProductionMatrix: mocks.getComprehensiveProductionMatrix,
  printWorkshopLabelDirect: mocks.printWorkshopLabelDirect,
  getPaintBatches: mocks.getPaintBatches,
  createPaintBatch: mocks.createPaintBatch,
  getPaintWarehouseInventory: mocks.getPaintWarehouseInventory,
  readWorkshopNetworkScale: mocks.readWorkshopNetworkScale,
  getOrderCncReview: mocks.getOrderCncReview,
  approveOrderCncOps: mocks.approveOrderCncOps,
  getCuttingList: mocks.getCuttingList,
  getWoodOrder: mocks.getWoodOrder,
  checkOrderMaterialsFeasibility: mocks.checkOrderMaterialsFeasibility,
}));

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const sampleOrder = {
  id: "ord-100",
  code: "WOOD-1405-7700",
  shortCode: "77A01K",
  customerName: "مهندس رضایی",
  projectTitle: "کابینت مدرن نیاوران",
  customRoute: ["SAW", "EDGE", "CNC", "VACUUM", "PAINT", "QC_PACK"],
  cuttingListItems: [
    {
      id: "part-1",
      productionOrderId: "ord-100",
      partName: "بدنه کابینت طوسی",
      materialType: "MDF طوسی بتن ۱۸ میل",
      colorCode: "CONC-88",
      lengthMm: 700,
      widthMm: 500,
      thicknessMm: 18,
      quantity: 2,
      grainDirection: "NONE",
      edgeL1: "2mm",
      barcode: "77A01K-001",
      pieceStatuses: [
        { index: 1, pieceBarcode: "77A01K-001" },
        { index: 2, pieceBarcode: "77A01K-002" },
      ],
      status: "PENDING",
      createdAt: "2026-01-01T00:00:00Z",
    },
    {
      id: "part-2",
      productionOrderId: "ord-100",
      partName: "طبقه داخلی",
      materialType: "MDF طوسی بتن ۱۸ میل",
      colorCode: "CONC-88",
      lengthMm: 450,
      widthMm: 300,
      thicknessMm: 18,
      quantity: 1,
      grainDirection: "NONE",
      barcode: "77A01K-003",
      pieceStatuses: [{ index: 1, pieceBarcode: "77A01K-003" }],
      status: "PENDING",
      createdAt: "2026-01-01T00:00:00Z",
    },
  ],
};

describe("Workshop shop-floor tablet & tabs features", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStationBatchReview.mockResolvedValue({ review: null });
    mocks.getWoodWorkstations.mockResolvedValue([]);
    mocks.getActiveWorkSessions.mockResolvedValue([]);
    mocks.getStationQueue.mockResolvedValue({ orders: [sampleOrder] });
    mocks.getOffcuts.mockResolvedValue([]);
    mocks.getOffcutSuggestions.mockResolvedValue({
      readOnly: true,
      orderId: "ord-100",
      orderCode: "WOOD-1405-7700",
      generatedAt: "2026-01-01T00:00:00Z",
      clearanceMm: 10,
      suggestions: [],
      unmatched: [],
      summary: {
        suggestionsCount: 0,
        unmatchedCount: 0,
        uniqueOffcutsCount: 0,
        totalPotentialSaving: 0,
      },
    });
    mocks.listVeneerStock.mockResolvedValue([]);
    mocks.getVeneerSummary.mockResolvedValue({
      totals: {
        totalRolls: 0,
        activeRolls: 0,
        lowStockRolls: 0,
        totalRemainingMeters: 0,
        totalConsumedMeters: 0,
        totalConsumedCostRials: 0,
      },
      byColor: [],
      lowStockItems: [],
    });
    mocks.listVeneerConsumptions.mockResolvedValue([]);
    mocks.getComprehensiveProductionMatrix.mockResolvedValue([sampleOrder]);
    mocks.getPaintBatches.mockResolvedValue([]);
    mocks.getPaintWarehouseInventory.mockResolvedValue([]);
    mocks.getCuttingList.mockResolvedValue(sampleOrder.cuttingListItems);
    mocks.getWoodOrder.mockResolvedValue(sampleOrder);
    mocks.checkOrderMaterialsFeasibility.mockResolvedValue({
      feasibilityStatus: "READY_FOR_PRODUCTION",
      materials: [],
    });
  });

  it("generates deterministic material keys for arbitrary materials and preserves catalog compatibility", () => {
    expect(buildDeterministicMaterialKey("ام‌دی‌اف سفید ۱۶ میل", 16)).toBe("white_16");
    expect(buildDeterministicMaterialKey("MDF خام ۱۶", 16)).toBe("raw_mdf_16");
    expect(buildDeterministicMaterialKey("گردو طبیعی ۱۸ میل", 18)).toBe("walnut_18");
    expect(buildDeterministicMaterialKey("بلوط طبیعی ۱۸ میل", 18)).toBe("oak_18");
    expect(buildDeterministicMaterialKey("هایگلاس سفید ۱۶ میل", 16)).toBe("highgloss_16");
    expect(buildDeterministicMaterialKey("فیبر پشت ۳ میل", 3)).toBe("fiber_3");

    const grayConcrete18 = buildDeterministicMaterialKey("MDF طوسی بتن ۱۸ میل", 18, "CONC-88");
    const grayConcrete18Arabic = buildDeterministicMaterialKey("MDF طوسي بتن 18 میل", 18, "conc-88");
    const blackAgt16 = buildDeterministicMaterialKey("AGT مشکی سوپرمات ۱۶ میل", 16, "734");

    expect(grayConcrete18).toBe(grayConcrete18Arabic);
    expect(grayConcrete18).not.toBe("white_16");
    expect(grayConcrete18).not.toBe(blackAgt16);
  });

  it("shows prominent SAW offcut alert banner with barcodes/shelves and lets operator mark offcut consumed", async () => {
    mocks.getOffcuts.mockResolvedValue([
      {
        id: "off-1",
        barcode: "OFF-CONC-01",
        materialType: "MDF طوسی بتن ۱۸ میل",
        colorCode: "CONC-88",
        lengthMm: 900,
        widthMm: 600,
        thicknessMm: 18,
        shelfLocation: "قفسه B2",
        status: "AVAILABLE",
      },
    ]);
    mocks.getOffcutSuggestions.mockResolvedValue({
      readOnly: true,
      orderId: "ord-100",
      orderCode: "WOOD-1405-7700",
      generatedAt: "2026-01-01T00:00:00Z",
      clearanceMm: 10,
      suggestions: [
        {
          cuttingListItemId: "part-2",
          pieceIndex: 1,
          pieceCount: 1,
          partName: "طبقه داخلی",
          materialType: "MDF طوسی بتن ۱۸ میل",
          required: { lengthMm: 450, widthMm: 300, thicknessMm: 18 },
          checks: [],
          failedChecks: [],
          matchScore: 95,
          rotated: false,
          clearanceMm: 10,
          remainingRemnantMm: "440x290",
          offcut: {
            id: "off-1",
            barcode: "OFF-CONC-01",
            materialType: "MDF طوسی بتن ۱۸ میل",
            colorCode: "CONC-88",
            thicknessMm: 18,
            lengthMm: 900,
            widthMm: 600,
            areaSqM: 0.54,
            estimatedValue: 350000,
            shelfLocation: "قفسه B2",
          },
          requiresBarcodeConfirmation: false,
        },
      ],
      unmatched: [],
      summary: {
        suggestionsCount: 1,
        unmatchedCount: 0,
        uniqueOffcutsCount: 1,
        totalPotentialSaving: 350000,
      },
    });
    mocks.consumeOffcut.mockResolvedValue({ id: "off-1", status: "CONSUMED" });

    renderWithQuery(<StationTabletView initialStationCode="SAW" initialOrderId="ord-100" />);

    const banner = await screen.findByTestId("saw-offcut-alert-banner");
    expect(within(banner).getByText(/هشدار انبار پرتی: تعداد/)).toBeTruthy();
    expect(within(banner).getByText("OFF-CONC-01")).toBeTruthy();
    expect(within(banner).getByText(/قفسه B2/)).toBeTruthy();

    fireEvent.click(within(banner).getByRole("button", { name: /ثبت مصرف پرتی/ }));

    await waitFor(() => {
      expect(mocks.consumeOffcut).toHaveBeenCalledWith(
        "off-1",
        expect.objectContaining({
          barcode: "OFF-CONC-01",
          consumedInOrderId: "ord-100",
        }),
      );
    });
  });

  it("submits APPROVE_ALL and REJECT_SELECTED payloads from StationIncomingReviewModal", async () => {
    mocks.submitStationBatchReview.mockResolvedValue({
      success: true,
      action: "APPROVE_ALL",
      orderId: "ord-100",
      currentStationCode: "CNC",
      affectedCount: 3,
      message: "کل سفارش تأیید شد",
    });

    const pieces = [
      { id: "part-1-1", baseId: "part-1", pieceIndex: 1, name: "بدنه کابینت طوسی", barcode: "77A01K-001", width: 500, height: 700 },
      { id: "part-1-2", baseId: "part-1", pieceIndex: 2, name: "بدنه کابینت طوسی", barcode: "77A01K-002", width: 500, height: 700 },
      { id: "part-2-1", baseId: "part-2", pieceIndex: 1, name: "طبقه داخلی", barcode: "77A01K-003", width: 300, height: 450 },
    ];

    const onOpenChange = vi.fn();
    const onReviewed = vi.fn();

    renderWithQuery(
      <StationIncomingReviewModal
        open
        onOpenChange={onOpenChange}
        orderId="ord-100"
        orderCode="WOOD-1405-7700"
        currentStationCode="CNC"
        currentStationName="سی ان سی"
        previousStationCode="EDGE"
        previousStationName="نوار لبه"
        earlierStations={[
          { code: "SAW", name: "برش" },
          { code: "EDGE", name: "نوار لبه" },
        ]}
        pieces={pieces}
        operatorName="اپراتور کارگاه"
        onReviewed={onReviewed}
      />,
    );

    // 1) Approve all
    fireEvent.click(screen.getByRole("button", { name: /بله، کل سفارش مورد تأیید است/ }));
    await waitFor(() => {
      expect(mocks.submitStationBatchReview).toHaveBeenCalledWith("ord-100", {
        currentStationCode: "CNC",
        action: "APPROVE_ALL",
        operatorName: "اپراتور کارگاه",
      });
    });

    // 2) Reject selected pieces
    mocks.submitStationBatchReview.mockResolvedValueOnce({
      success: true,
      action: "REJECT_SELECTED",
      orderId: "ord-100",
      currentStationCode: "CNC",
      targetPreviousStationCode: "SAW",
      affectedCount: 2,
      message: "۲ قطعه به برش ارجاع شد",
    });

    fireEvent.click(screen.getByRole("button", { name: /خیر، برخی قطعات معیوب است/ }));

    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[0]);
    fireEvent.click(checkboxes[2]);

    fireEvent.change(screen.getByLabelText(/ایستگاه مقصد برای اصلاح/), { target: { value: "SAW" } });
    fireEvent.change(screen.getByLabelText(/توضیحات تکمیلی/), { target: { value: "لب‌پریدگی روی لبه بالا" } });

    fireEvent.click(screen.getByRole("button", { name: /ارسال ۲ قطعه انتخاب‌شده به ایستگاه برش برای اصلاح/ }));

    await waitFor(() => {
      expect(mocks.submitStationBatchReview).toHaveBeenCalledWith("ord-100", {
        currentStationCode: "CNC",
        action: "REJECT_SELECTED",
        targetPreviousStationCode: "SAW",
        defectReason: "SAW_CHIP",
        defectNotes: "لب‌پریدگی روی لبه بالا",
        operatorName: "اپراتور کارگاه",
        pieces: [
          { partId: "part-1", pieceIndex: 1 },
          { partId: "part-2", pieceIndex: 1 },
        ],
      });
    });
  });

  it("submits VACUUM veneer consumption in meters only with autoPrintLabel:true and handles print error fallback", async () => {
    mocks.listVeneerStock.mockResolvedValue([
      {
        id: "roll-1",
        barcode: "VNR-SM101-01",
        name: "رول ممبران سفید",
        stockKind: "PVC_MEMBRANE_ROLL",
        colorCode: "SM-101",
        colorName: "سفید سوپرمات",
        widthMm: 1400,
        initialLengthMm: 50000,
        remainingLengthMm: 32000,
        thicknessMm: 0.4,
        grainDirection: "LENGTHWISE",
        unitPricePerSqM: 320000,
        lowStockThresholdMm: 5000,
        status: "AVAILABLE",
        createdAt: "2026-01-01T00:00:00Z",
      },
    ]);
    mocks.consumeVeneerStock.mockResolvedValue({
      id: "log-1",
      veneerStockId: "roll-1",
      productionOrderId: "ord-100",
      operatorName: "اپراتور کارگاه",
      usedLengthMm: 2500,
      remainingAfterMm: 29500,
      partsCount: 3,
      netPiecesAreaSqM: 2.1,
      grossConsumedAreaSqM: 3.5,
      wastePercent: 40,
      costAmount: 1120000,
      createdAt: "2026-01-01T00:00:00Z",
      autoLabelPrinted: false,
      labelPrintError: "پرینتر حرارتی متصل نیست",
    });
    mocks.printWorkshopLabelDirect.mockResolvedValue({
      printed: true,
      target: "192.168.1.220:9100",
      label: { barcode: "VNR-SM101-01" },
    });

    renderWithQuery(<StationTabletView initialStationCode="VACUUM" initialOrderId="ord-100" />);

    const panel = await screen.findByTestId("station-veneer-meters-panel");
    expect(await within(panel).findByText("متراژ اولیه")).toBeTruthy();
    expect(within(panel).getByText("متراژ مصرف‌شده")).toBeTruthy();
    expect(within(panel).getByText("مانده ته‌رول (متر)")).toBeTruthy();
    // Strictly meters only - no weight fields
    expect(within(panel).queryByText(/گرم|ترازو|کیلوگرم/)).toBeNull();

    fireEvent.click(within(panel).getByRole("button", { name: /ثبت کسر/ }));

    await waitFor(() => {
      expect(mocks.consumeVeneerStock).toHaveBeenCalledWith(
        expect.objectContaining({
          veneerStockId: "roll-1",
          productionOrderId: "ord-100",
          usedLengthMm: 2500,
          autoPrintLabel: true,
        }),
      );
    });

    // Non-blocking warning + 1-click manual print button
    const manualPrintBtn = await within(panel).findByRole("button", { name: /چاپ دستی لیبل ته‌رول/ });
    fireEvent.click(manualPrintBtn);

    await waitFor(() => {
      expect(mocks.printWorkshopLabelDirect).toHaveBeenCalledWith({
        kind: "VENEER_ROLL",
        veneerRollId: "roll-1",
      });
    });
  });

  it("renders multi-bed VACUUM layout map in StationTabletView, auto-fills suggested meters, and submits layoutSnapshot", async () => {
    const roll = {
      id: "roll-vac-1",
      barcode: "VNR-SM101-99",
      name: "رول ممبران سفید",
      stockKind: "PVC_MEMBRANE_ROLL",
      colorCode: "SM-101",
      colorName: "سفید سوپرمات",
      widthMm: 1400,
      initialLengthMm: 50000,
      remainingLengthMm: 22000,
      thicknessMm: 0.4,
      grainDirection: "LENGTHWISE",
      unitPricePerSqM: 320000,
      lowStockThresholdMm: 5000,
      status: "AVAILABLE",
      createdAt: "2026-01-01T00:00:00Z",
    };
    mocks.listVeneerStock.mockResolvedValue([roll]);
    mocks.planVeneerRollLayout.mockResolvedValue({
      productionOrderId: "ord-100",
      veneerStock: roll,
      stockKind: "PVC_MEMBRANE_ROLL",
      rollWidthMm: 1400,
      usableWidthMm: 1370,
      remainingLengthMm: 22000,
      requiredLengthMm: 3420,
      requiredMeters: 3.42,
      remainingAfterMm: 18580,
      isEnoughInRoll: true,
      shortageMm: 0,
      leavesNeeded: null,
      edgeAllowanceMm: 30,
      partGapMm: 50,
      maxBedLengthMm: 2800,
      placedPiecesCount: 4,
      totalPiecesRequested: 4,
      unplacedParts: [],
      netPiecesAreaSqM: 2.4,
      grossRollAreaSqM: 4.788,
      wastePercent: 49.9,
      estimatedCostRials: 1532160,
      bedsCount: 2,
      beds: [
        {
          bedIndex: 1,
          widthMm: 1400,
          usedLengthMm: 2200,
          piecesCount: 2,
          placements: [
            {
              partId: "part-1",
              partName: "درب ممبران بالا",
              pieceIndex: 1,
              bedIndex: 1,
              xMm: 15,
              yMm: 0,
              yInBedMm: 0,
              placedWidthMm: 560,
              placedLengthMm: 760,
              rawWidthMm: 500,
              rawHeightMm: 700,
              rawLengthMm: 700,
              rotated: false,
            } as any,
          ],
        },
        {
          bedIndex: 2,
          widthMm: 1400,
          usedLengthMm: 1220,
          piecesCount: 2,
          placements: [
            {
              partId: "part-2",
              partName: "کشو ممبران پایین",
              pieceIndex: 1,
              bedIndex: 2,
              xMm: 15,
              yMm: 2250,
              yInBedMm: 0,
              placedWidthMm: 460,
              placedLengthMm: 360,
              rawWidthMm: 400,
              rawLengthMm: 300,
              rotated: false,
            },
          ],
        },
      ],
      sameColorAlternatives: [],
      filteringSummary: {
        targetStation: "VACUUM",
        targetColorCode: "SM-101",
        targetColorName: "سفید سوپرمات",
        totalOrderRows: 5,
        includedRows: 2,
        excludedByStationCount: 2,
        excludedByColorCount: 1,
        untaggedColorRows: 0,
        excludedParts: [],
      },
    });
    mocks.consumeVeneerStock.mockResolvedValue({
      id: "log-vac-1",
      veneerStockId: "roll-vac-1",
      productionOrderId: "ord-100",
      operatorName: "اپراتور کارگاه",
      usedLengthMm: 3420,
      remainingAfterMm: 18580,
      partsCount: 4,
      netPiecesAreaSqM: 2.4,
      grossConsumedAreaSqM: 4.788,
      wastePercent: 49.9,
      costAmount: 1532160,
      createdAt: "2026-01-01T00:00:00Z",
      autoLabelPrinted: true,
      labelPrintError: null,
    });

    renderWithQuery(<StationTabletView initialStationCode="VACUUM" initialOrderId="ord-100" />);

    const panel = await screen.findByTestId("station-veneer-meters-panel");

    await waitFor(() => {
      expect(mocks.planVeneerRollLayout).toHaveBeenCalledWith(
        expect.objectContaining({
          veneerStockId: "roll-vac-1",
          productionOrderId: "ord-100",
          stationCode: "VACUUM",
        }),
      );
    });

    const layoutSection = await within(panel).findByTestId("station-vacuum-layout-section");
    expect(within(layoutSection).getByText(/فیلتر خودکار قطعات فعال است/)).toBeTruthy();
    expect(within(layoutSection).getByRole("img", { name: "نقشه میز وکیوم ۱" })).toBeTruthy();
    expect(within(layoutSection).getAllByText(/درب ممبران بالا/).length).toBeGreaterThan(0);

    // جابه‌جایی به میز وکیوم ۲ نقشه میز دوم را نشان می‌دهد
    fireEvent.click(within(layoutSection).getByRole("button", { name: /میز وکیوم ۲/ }));
    expect(within(layoutSection).getByRole("img", { name: "نقشه میز وکیوم ۲" })).toBeTruthy();
    expect(within(layoutSection).getAllByText(/کشو ممبران پایین/).length).toBeGreaterThan(0);

    // متراژ پیشنهادی (3.42) خودکار در فیلد کسر قرار می‌گیرد
    const metersInput = within(panel).getByLabelText("متراژ مصرف‌شده (متر):") as HTMLInputElement;
    await waitFor(() => {
      expect(metersInput.value).toBe("3.42");
    });

    fireEvent.click(within(panel).getByRole("button", { name: /ثبت کسر/ }));

    await waitFor(() => {
      expect(mocks.consumeVeneerStock).toHaveBeenCalledWith(
        expect.objectContaining({
          veneerStockId: "roll-vac-1",
          productionOrderId: "ord-100",
          usedLengthMm: 3420,
          partsCount: 4,
          netPiecesAreaSqM: 2.4,
          layoutSnapshot: { beds: expect.any(Array) },
          autoPrintLabel: true,
        }),
      );
    });
  });

  it("renders VeneerRollsTab with meters columns (initial/consumed/remnant) and auto-print switch", async () => {
    mocks.listVeneerStock.mockResolvedValue([
      {
        id: "roll-2",
        barcode: "VNR-SM202",
        name: "رول ممبران طوسی",
        stockKind: "PVC_MEMBRANE_ROLL",
        colorCode: "SM-202",
        widthMm: 1400,
        initialLengthMm: 50000,
        remainingLengthMm: 35000,
        thicknessMm: 0.4,
        grainDirection: "LENGTHWISE",
        unitPricePerSqM: 320000,
        lowStockThresholdMm: 5000,
        status: "AVAILABLE",
        createdAt: "2026-01-01T00:00:00Z",
      },
    ]);

    renderWithQuery(<VeneerRollsTab />);

    expect(await screen.findByText("متراژ اولیه (متر)")).toBeTruthy();
    expect(screen.getByText("متراژ مصرف‌شده (متر)")).toBeTruthy();
    expect(screen.getByText("مانده ته‌رول (متر)")).toBeTruthy();
    expect(screen.getByText("VNR-SM202")).toBeTruthy();
  });

  it("submits PAINT station weight batch with autoPrintLabel:true and displays consumed/remaining weights", async () => {
    mocks.createPaintBatch.mockResolvedValue({
      id: "batch-1",
      batchNumber: "PB-001",
      productionOrderId: "ord-100",
      coatingType: "POLYURETHANE",
      colorCode: "RAL 9003 سفید مات",
      surfaceAreaSqM: 2,
      coatsCount: 2,
      baseWeightGrams: 500,
      hardenerWeightGrams: 250,
      thinnerWeightGrams: 125,
      actualWeightGrams: 875,
      curingMinutes: 240,
      status: "MIXED",
      createdAt: "2026-01-01T00:00:00Z",
      autoLabelPrinted: false,
      labelPrintError: "لیبل‌پرینتر سالن رنگ خاموش است",
    });
    mocks.printWorkshopLabelDirect.mockResolvedValue({
      printed: true,
      target: "192.168.1.221:9100",
      label: { barcode: "PB-001" },
    });

    renderWithQuery(<StationTabletView initialStationCode="PAINT" initialOrderId="ord-100" />);

    const panel = await screen.findByTestId("station-paint-weight-panel");
    expect(within(panel).getByText("وزن مصرفی")).toBeTruthy();
    expect(within(panel).getByText("وزن باقی‌مانده")).toBeTruthy();

    fireEvent.click(within(panel).getByRole("button", { name: /ثبت توزین و صدور بچ رنگ/ }));

    await waitFor(() => {
      expect(mocks.createPaintBatch).toHaveBeenCalledWith(
        expect.objectContaining({
          productionOrderId: "ord-100",
          autoPrintLabel: true,
        }),
      );
    });

    const manualPrintBtn = await within(panel).findByRole("button", { name: /چاپ دستی لیبل قوطی رنگ/ });
    fireEvent.click(manualPrintBtn);

    await waitFor(() => {
      expect(mocks.printWorkshopLabelDirect).toHaveBeenCalledWith({
        kind: "PAINT_BATCH",
        paintBatchId: "batch-1",
      });
    });
  });

  it("renders PaintMixingTab with consumed/remaining weight cards and default-ON auto-print switch", async () => {
    renderWithQuery(<PaintMixingTab />);

    expect(await screen.findByText("وزن مصرفی")).toBeTruthy();
    expect(screen.getByText("وزن باقی‌مانده")).toBeTruthy();
    const toggle = screen.getByRole("switch", { name: /چاپ خودکار لیبل قوطی رنگ پس از ثبت/ });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });

  it("renders all 15 canonical stations in supervisor switcher, order cards with search, and 2-button piece modal", async () => {
    renderWithQuery(<StationTabletView initialStationCode="EDGE" initialOrderId="ord-100" />);

    const switcher = await screen.findByTestId("station-switcher-bar");
    expect(within(switcher).getByRole("button", { name: "برش" })).toBeTruthy();
    expect(within(switcher).getByRole("button", { name: "پرس روکش" })).toBeTruthy();
    expect(within(switcher).getByRole("button", { name: "چسب وکیوم" })).toBeTruthy();
    expect(within(switcher).getByRole("button", { name: "شیشه و آلومینیوم" })).toBeTruthy();
    expect(within(switcher).getByRole("button", { name: "بارگیری" })).toBeTruthy();
    expect(within(switcher).getByRole("button", { name: "نصب" })).toBeTruthy();
    // No raw English station codes exposed to operators
    expect(within(switcher).queryByText(/\b(SAW|EDGE|CNC|VENEER_PRESS|VACUUM|LOAD)\b/)).toBeNull();

    // Order cards replace cramped <select>
    const orderGrid = await screen.findByTestId("order-cards-grid");
    expect(within(orderGrid).getByText("۷۷A۰۱K")).toBeTruthy();
    const searchInput = screen.getByPlaceholderText(/جستجوی سریع سفارش/);
    fireEvent.change(searchInput, { target: { value: "ناموجود" } });
    expect(screen.getByText("سفارشی مطابق با جستجو پیدا نشد.")).toBeTruthy();
    fireEvent.change(searchInput, { target: { value: "" } });

    // Clicking a piece opens clean 2-button piece modal
    const pieceBtns = await screen.findAllByRole("button", { name: /بدنه کابینت طوسی/ });
    fireEvent.click(pieceBtns[0]!);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "انجام شد" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "گزارش ایراد / برگشت" })).toBeTruthy();
  });

  it("locks cleanly to worker assigned station when lockStationToUser is true", async () => {
    mocks.getWoodWorkstations.mockResolvedValue([
      {
        id: "ws-edge",
        code: "EDGE",
        name: "نوار لبه",
        isActive: true,
        assignedUserId: "user-1",
      },
    ]);

    renderWithQuery(<StationTabletView lockStationToUser backUrl="/worker" />);

    await waitFor(() => {
      expect(screen.queryByTestId("station-switcher-bar")).toBeNull();
    });
    expect(screen.getByRole("heading", { name: "نوار لبه" })).toBeTruthy();
  });

  it("binds VeneerPressWorkspace strictly to VENEER_PRESS and keeps VACUUM for membrane rolls", async () => {
    renderWithQuery(<StationTabletView initialStationCode="VENEER_PRESS" initialOrderId="ord-100" />);

    expect(await screen.findByText(/نقشه پرس روکش/)).toBeTruthy();
    expect(screen.queryByTestId("station-veneer-meters-panel")).toBeNull();
  });

  it("renders StationHandoverDialog with Persian StationChips and no raw English codes", async () => {
    renderWithQuery(
      <StationHandoverDialog
        open
        onOpenChange={() => {}}
        order={sampleOrder as any}
        currentStationCode="SAW"
      />,
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "تحویل و ارسال به ایستگاه بعدی" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "تحویل و ارسال به ایستگاه بعدی" })).toBeTruthy();
    expect(within(dialog).getByText("برش ورق")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: /نوار لبه/ })).toBeTruthy();
    expect(within(dialog).queryByText(/\b(SAW|EDGE|CNC|VACUUM)\b/)).toBeNull();
  });

  it("auto-fills Paint panel color from order RAL metadata and displays door specs in piece inspector", async () => {
    const doorOrder = {
      ...sampleOrder,
      id: "ord-ral-200",
      code: "WOOD-1405-8800",
      shortCode: "88B02K",
      cuttingListItems: [
        {
          ...sampleOrder.cuttingListItems[0],
          id: "door-part-1",
          partName: "درب کابینت نئوکلاسیک",
          materialType: "MDF خام ۱۸",
          barcode: "88B02K-001",
          pieceStatuses: [{ index: 1, pieceBarcode: "88B02K-001" }],
          designSnapshot: {
            templateCode: "KD-CAB-DOOR-SHAKER-CNC",
            params: {
              doorModelCode: "DN 2030",
              ralCode: "RAL 7035",
              ralNameFa: "طوسی روشن",
              colorHex: "#D7D7D7",
              colorAssignMode: "RAL",
              hingeSide: "left",
              hingeCount: 2,
              steelStrip: "gold",
              liner: "vertical",
              finishType: "POLYURETHANE",
              glassPattern: "2x2",
            },
            material: {
              core: "MDF",
              code: "MDF-18-RAW",
              finish: "پلی‌اورتان",
              displayColor: "#D7D7D7",
              thicknessMm: 18,
              grain: "NONE",
              edges: {},
              provenance: "MODEL_DEFAULT",
            },
          },
        },
      ],
    };
    mocks.getStationQueue.mockResolvedValue({ orders: [doorOrder] });

    renderWithQuery(<StationTabletView initialStationCode="PAINT" initialOrderId="ord-ral-200" />);

    const panel = await screen.findByTestId("station-paint-weight-panel");
    const colorInput = within(panel).getByLabelText("کد رنگ:") as HTMLInputElement;
    await waitFor(() => {
      expect(colorInput.value).toContain("RAL 7035");
    });

    const pieceBtn = await screen.findByRole("button", { name: /درب کابینت نئوکلاسیک/ });
    fireEvent.click(pieceBtn);
    const doorSpecsCard = await screen.findByTestId("station-piece-door-specs");
    expect(doorSpecsCard.textContent).toContain("DN 2030");
    expect(doorSpecsCard.textContent).toContain("RAL 7035");
    expect(doorSpecsCard.textContent).toContain("گازور چپ (2)");
    expect(doorSpecsCard.textContent).toContain("استیل طلایی");
    expect(doorSpecsCard.textContent).toContain("لاینر عمودی");
  });

  it("allows scrolling and Select-All handover across multiple rows in StationHandoverDialog", async () => {
    mocks.processStationHandover.mockResolvedValue({ success: true });

    renderWithQuery(
      <StationHandoverDialog
        open
        onOpenChange={() => {}}
        order={sampleOrder as any}
        currentStationCode="SAW"
      />,
    );

    const scrollBody = await screen.findByTestId("handover-dialog-scroll-body");
    expect(scrollBody.className).toContain("overflow-y-auto");
    expect(scrollBody.className).toContain("min-h-0");

    const selectAllBtn = screen.getByRole("button", { name: /انتخاب همه \(۳ قطعه\)/ });
    fireEvent.click(selectAllBtn);

    const submitBtn = screen.getByRole("button", { name: "تحویل و ارسال به ایستگاه بعدی" }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mocks.processStationHandover).toHaveBeenCalledTimes(3);
    });
  });

  it("locks persisted batch review in StationHandoverDialog and unlocks with isEdit on Edit click", async () => {
    mocks.getStationBatchReview.mockResolvedValue({
      review: {
        id: "rev-edge-1",
        orderId: "ord-100",
        stationCode: "EDGE",
        previousStationCode: "SAW",
        action: "APPROVE_ALL",
        approvedPieceKeys: ["part-1:1", "part-1:2", "part-2:1"],
        rejectedPieceKeys: [],
        totalPiecesAtReview: 3,
        operatorName: "اپراتور برش",
        reviewedAt: "2026-12-14T08:00:00Z",
        isEdited: false,
        editCount: 0,
      },
    });
    mocks.submitStationBatchReview.mockResolvedValue({
      success: true,
      action: "APPROVE_ALL",
      orderId: "ord-100",
      currentStationCode: "EDGE",
      targetPreviousStationCode: "SAW",
      affectedCount: 3,
      message: "ویرایش ثبت شد",
    });

    renderWithQuery(
      <StationHandoverDialog
        open
        onOpenChange={() => {}}
        order={sampleOrder as any}
        currentStationCode="EDGE"
      />,
    );

    const batchTab = await screen.findByRole("button", { name: /بررسی گروهی ورودی از ایستگاه قبل/ });
    fireEvent.click(batchTab);

    const lockedView = await screen.findByTestId("handover-batch-locked-view");
    expect(lockedView.textContent).toContain("بررسی ورودی این ایستگاه قبلاً ثبت شده است");
    expect(screen.queryByRole("button", { name: /بله، کل سفارش مورد تأیید است/ })).toBeNull();

    const editBtns = screen.getAllByRole("button", { name: /ویرایش بررسی ورودی/ });
    fireEvent.click(editBtns[0]!);

    const approveAllBtn = await screen.findByRole("button", { name: /بله، کل سفارش مورد تأیید است/ });
    fireEvent.click(approveAllBtn);

    await waitFor(() => {
      expect(mocks.submitStationBatchReview).toHaveBeenCalledWith("ord-100", {
        currentStationCode: "EDGE",
        action: "APPROVE_ALL",
        operatorName: "اپراتور کارگاه",
        isEdit: true,
      });
    });
  });

  it("shows locked view on StationIncomingReviewModal when existingReview is passed and submits APPROVE_SELECTED with isEdit", async () => {
    mocks.submitStationBatchReview.mockResolvedValue({
      success: true,
      action: "APPROVE_SELECTED",
      orderId: "ord-100",
      currentStationCode: "MITER",
      targetPreviousStationCode: "CNC",
      affectedCount: 2,
      message: "۲ قطعه تأیید شد",
    });

    const pieces = [
      { id: "part-1-1", baseId: "part-1", pieceIndex: 1, name: "ستون ۱", barcode: "77A01K-001", width: 500, height: 700 },
      { id: "part-1-2", baseId: "part-1", pieceIndex: 2, name: "ستون ۲", barcode: "77A01K-002", width: 500, height: 700 },
    ];

    renderWithQuery(
      <StationIncomingReviewModal
        open
        onOpenChange={() => {}}
        orderId="ord-100"
        orderCode="WOOD-1405-7700"
        currentStationCode="MITER"
        currentStationName="فارسی‌بر"
        previousStationCode="CNC"
        previousStationName="سی‌ان‌سی"
        pieces={pieces}
        operatorName="اپراتور کارگاه"
        existingReview={{
          id: "rev-1",
          orderId: "ord-100",
          stationCode: "MITER",
          previousStationCode: "CNC",
          action: "APPROVE_ALL",
          approvedPieceKeys: ["part-1:1", "part-1:2"],
          rejectedPieceKeys: [],
          totalPiecesAtReview: 2,
          operatorName: "اپراتور اول",
          reviewedAt: "2026-12-14T08:00:00Z",
          isEdited: false,
          editCount: 0,
        }}
      />,
    );

    const lockedView = await screen.findByTestId("incoming-review-locked-view");
    expect(lockedView.textContent).toContain("بررسی ورودی این ایستگاه قبلاً ثبت شده است");
    expect(screen.queryByRole("button", { name: /بله، کل سفارش مورد تأیید است/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /ویرایش بررسی ورودی/ }));
    fireEvent.click(await screen.findByRole("button", { name: /انتخاب قطعات مورد تأیید/ }));
    fireEvent.click(screen.getByRole("button", { name: /انتخاب همه/ }));
    fireEvent.click(screen.getByRole("button", { name: /ثبت تأیید ۲ قطعه انتخاب‌شده/ }));

    await waitFor(() => {
      expect(mocks.submitStationBatchReview).toHaveBeenCalledWith("ord-100", {
        currentStationCode: "MITER",
        action: "APPROVE_SELECTED",
        targetPreviousStationCode: "CNC",
        defectNotes: undefined,
        operatorName: "اپراتور کارگاه",
        approvedPieces: [
          { partId: "part-1", pieceIndex: 1 },
          { partId: "part-1", pieceIndex: 2 },
        ],
        isEdit: true,
      });
    });
  });
});
