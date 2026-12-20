import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiException } from "@/lib/api-error-messages";
import { StationTabletView } from "./StationTabletView";

const mocks = vi.hoisted(() => ({
  getStationQueue: vi.fn(),
  getStationHistory: vi.fn(),
  getStationBatchReview: vi.fn(),
  getWoodWorkstations: vi.fn(),
  getOffcuts: vi.fn(),
  getOffcutSuggestions: vi.fn(),
  consumeOffcut: vi.fn(),
  createOffcut: vi.fn(),
  submitStationBatchReview: vi.fn(),
  getActiveWorkSessions: vi.fn(),
  processShopFloorScan: vi.fn(),
  processStationHandover: vi.fn(),
  finishWorkshopPacking: vi.fn(),
  startWorkSession: vi.fn(),
  finishWorkSession: vi.fn(),
  issuePartLabel: vi.fn(),
  getOrderCncReview: vi.fn(),
  approveOrderCncOps: vi.fn(),
  printWorkshopLabelDirect: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
    info: mocks.toastInfo,
  },
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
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
  getStationHistory: mocks.getStationHistory,
  getStationBatchReview: mocks.getStationBatchReview,
  getWoodWorkstations: mocks.getWoodWorkstations,
  getOffcuts: mocks.getOffcuts,
  getOffcutSuggestions: mocks.getOffcutSuggestions,
  consumeOffcut: mocks.consumeOffcut,
  createOffcut: mocks.createOffcut,
  submitStationBatchReview: mocks.submitStationBatchReview,
  getActiveWorkSessions: mocks.getActiveWorkSessions,
  processShopFloorScan: mocks.processShopFloorScan,
  processStationHandover: mocks.processStationHandover,
  finishWorkshopPacking: mocks.finishWorkshopPacking,
  startWorkSession: mocks.startWorkSession,
  finishWorkSession: mocks.finishWorkSession,
  issuePartLabel: mocks.issuePartLabel,
  getOrderCncReview: mocks.getOrderCncReview,
  approveOrderCncOps: mocks.approveOrderCncOps,
  printWorkshopLabelDirect: mocks.printWorkshopLabelDirect,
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

const pausedEdgeOrder = {
  id: "ord-paused",
  code: "WOOD-1405-9001",
  shortCode: "90A01K",
  customerName: "مشتری متوقف",
  projectTitle: "پروژه متوقف‌شده",
  isPaused: true,
  pauseReason: "تغییر رنگ توسط کارفرما",
  currentStage: "EDGE",
  customRoute: ["SAW", "EDGE", "QC_PACK"],
  cuttingListItems: [
    {
      id: "part-edge-1",
      productionOrderId: "ord-paused",
      partName: "درب کابینت",
      materialType: "MDF سفید ۱۶ میل",
      lengthMm: 700,
      widthMm: 400,
      thicknessMm: 16,
      quantity: 1,
      grainDirection: "NONE",
      edgeL1: "2mm",
      barcode: "90A01K-001",
      pieceStatuses: [{ index: 1, pieceBarcode: "90A01K-001" }],
      status: "PENDING",
      createdAt: "2026-01-01T00:00:00Z",
    },
  ],
};

describe("StationTabletView BUG-01 & BUG-21", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStationBatchReview.mockResolvedValue({ review: null });
    mocks.getWoodWorkstations.mockResolvedValue([]);
    mocks.getActiveWorkSessions.mockResolvedValue([]);
    mocks.getOffcuts.mockResolvedValue([]);
    mocks.getOffcutSuggestions.mockResolvedValue({
      readOnly: true,
      orderId: "ord-1",
      orderCode: "WOOD-1405-1",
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
  });

  afterEach(() => {
    cleanup();
  });

  it("BUG-01: shows paused warning banner and disables action buttons when current order isPaused is true", async () => {
    mocks.getStationQueue.mockResolvedValue({ orders: [pausedEdgeOrder] });

    renderWithQuery(
      <StationTabletView initialStationCode="EDGE" initialOrderId="ord-paused" />,
    );

    const banner = await screen.findByTestId("paused-order-banner");
    expect(banner.textContent).toContain("این سفارش متوقف شده است");
    expect(banner.textContent).toContain("تغییر رنگ توسط کارفرما");

    const transferBtn = screen.getByRole("button", {
      name: /تکمیل و ارسال ۱ قطعه به ایستگاه بعدی/,
    }) as HTMLButtonElement;
    expect(transferBtn.disabled).toBe(true);

    const problemBtn = screen.getByRole("button", {
      name: /ثبت مشکل \/ توقف/,
    }) as HTMLButtonElement;
    expect(problemBtn.disabled).toBe(true);

    const moreBtn = screen.getByRole("button", { name: /^بیشتر$/ });
    fireEvent.click(moreBtn);
    const manualHandoverBtn = screen.getByRole("button", {
      name: /تحویل و انتخاب ایستگاه دستی/,
    }) as HTMLButtonElement;
    expect(manualHandoverBtn.disabled).toBe(true);

    const pieceBtn = screen.getByRole("button", { name: /درب کابینت/ });
    fireEvent.click(pieceBtn);
    const doneBtn = (await screen.findByRole("button", {
      name: /انجام شد/,
    })) as HTMLButtonElement;
    expect(doneBtn.disabled).toBe(true);
  });

  it("BUG-01: surfaces exact backend rejection error via toast.error when advancing fails", async () => {
    mocks.getStationQueue.mockResolvedValue({
      orders: [
        {
          ...pausedEdgeOrder,
          isPaused: false,
          incomingReview: {
            id: "rev-paused",
            orderId: "ord-paused",
            stationCode: "EDGE",
            previousStationCode: "SAW",
            action: "APPROVE_ALL",
            approvedPieceKeys: ["p-paused:1"],
            rejectedPieceKeys: [],
            totalPiecesAtReview: 1,
            operatorName: "اپراتور",
            reviewedAt: "2026-12-14T08:00:00Z",
            isEdited: false,
            editCount: 0,
          },
        },
      ],
    });
    mocks.processStationHandover.mockRejectedValueOnce(
      new Error("این سفارش متوقف شده است و امکان انتقال بین ایستگاه‌ها وجود ندارد."),
    );

    renderWithQuery(
      <StationTabletView initialStationCode="EDGE" initialOrderId="ord-paused" />,
    );

    const transferBtn = await screen.findByRole("button", {
      name: /تکمیل و ارسال ۱ قطعه به ایستگاه بعدی/,
    });
    fireEvent.click(transferBtn);

    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith(
        "این سفارش متوقف شده است و امکان انتقال بین ایستگاه‌ها وجود ندارد.",
      );
    });
  });

  it("BUG-21: defaults SAW material tab to the first group with sheets.length > 0 instead of a 0-sheet group", async () => {
    const orderWithZeroSheetGroupFirst = {
      id: "ord-saw-mat",
      code: "WOOD-1405-2222",
      shortCode: "22B01K",
      customerName: "مشتری برش",
      projectTitle: "پروژه دو متریال",
      currentStage: "SAW",
      customRoute: ["SAW", "QC_PACK"],
      cuttingListItems: [
        {
          id: "p-1",
          productionOrderId: "ord-saw-mat",
          partName: "قطعه اول",
          materialType: "MDF سفید ۱۶ میل",
          lengthMm: 600,
          widthMm: 400,
          thicknessMm: 16,
          quantity: 1,
          grainDirection: "NONE",
          barcode: "22B01K-001",
          pieceStatuses: [{ index: 1, pieceBarcode: "22B01K-001" }],
          status: "PENDING",
          createdAt: "2026-01-01T00:00:00Z",
        },
      ],
      initialMaterials: {
        lockedNestingPlan: {
          version: 1,
          result: {
            groups: [
              {
                groupKey: "empty-mat",
                materialId: "empty-mat",
                materialName: "متریال خالی ۰ ورق",
                thicknessMm: 16,
                sheetWidthMm: 2440,
                sheetHeightMm: 1220,
                sheets: [],
                totalSheetsCount: 0,
                newSheetsCount: 0,
                reusedOffcutsCount: 0,
                totalPartsCount: 0,
                averageEfficiency: 0,
                totalCutMeters: 0,
              },
              {
                groupKey: "filled-mat",
                materialId: "filled-mat",
                materialName: "ام‌دی‌اف گردویی ۱۸ میل",
                thicknessMm: 18,
                sheetWidthMm: 2440,
                sheetHeightMm: 1220,
                sheets: [
                  {
                    sheetNumber: 1,
                    sheetWidthMm: 2440,
                    sheetHeightMm: 1220,
                    materialName: "ام‌دی‌اف گردویی ۱۸ میل",
                    efficiency: 72,
                    parts: [
                      {
                        id: "p-1-1",
                        baseId: "p-1",
                        pieceIndex: 1,
                        name: "قطعه اول",
                        x: 10,
                        y: 10,
                        width: 400,
                        height: 600,
                        thickness: 18,
                        rotated: false,
                        barcode: "22B01K-001",
                      },
                    ],
                  },
                ],
                totalSheetsCount: 1,
                newSheetsCount: 1,
                reusedOffcutsCount: 0,
                totalPartsCount: 1,
                averageEfficiency: 72,
                totalCutMeters: 2,
              },
            ],
            grandTotalSheets: 1,
            grandNewSheets: 1,
            grandReusedOffcuts: 0,
            grandReusedOffcutsAreaM2: 0,
            grandReusedOffcutIds: [],
            grandEstimatedSavedSheets: 0,
            grandEstimatedSavings: 0,
            grandTotalParts: 1,
            grandTotalAreaM2: 2.97,
            grandUsedAreaM2: 0.24,
            grandTotalCuts: 4,
            grandTotalCutMeters: 2,
            overallEfficiency: 72,
            totalCandidatesEvaluated: 1,
          },
        },
      },
    };

    mocks.getStationQueue.mockResolvedValue({ orders: [orderWithZeroSheetGroupFirst] });

    renderWithQuery(
      <StationTabletView initialStationCode="SAW" initialOrderId="ord-saw-mat" />,
    );

    const emptyTab = await screen.findByRole("button", { name: /متریال خالی ۰ ورق/ });
    const filledTab = screen.getByRole("button", { name: /ام‌دی‌اف گردویی ۱۸ میل/ });

    expect(emptyTab.className).not.toContain("bg-[#007aff]");
    expect(filledTab.className).toContain("bg-[#007aff]");
  });
});

describe("StationTabletView 3-State Piece Colors (White/Green/Red) & Rich CNC Details", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStationBatchReview.mockResolvedValue({ review: null });
    mocks.getWoodWorkstations.mockResolvedValue([]);
    mocks.getActiveWorkSessions.mockResolvedValue([]);
    mocks.getOffcuts.mockResolvedValue([]);
    mocks.getOffcutSuggestions.mockResolvedValue({
      readOnly: true,
      orderId: "ord-cnc-1",
      orderCode: "59C010",
      generatedAt: "2026-12-13T08:00:00Z",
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
    mocks.processStationHandover.mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    cleanup();
  });

  it("applies White (untouched), Green (done), and Red (defect) states across non-CNC stations like EDGE", async () => {
    const edgeOrder = {
      id: "ord-edge-colors",
      code: "59C010",
      shortCode: "59C010",
      customerName: "مهندس نادری",
      projectTitle: "آشپزخانه مدرن",
      isPaused: false,
      currentStage: "EDGE",
      customRoute: ["SAW", "EDGE", "CNC", "QC_PACK"],
      incomingReview: {
        id: "rev-edge-colors",
        orderId: "ord-edge-colors",
        stationCode: "EDGE",
        previousStationCode: "SAW",
        action: "APPROVE_ALL",
        approvedPieceKeys: ["edge-item-1:1", "edge-item-1:2"],
        rejectedPieceKeys: [],
        totalPiecesAtReview: 2,
        operatorName: "اپراتور",
        reviewedAt: "2026-12-14T08:00:00Z",
        isEdited: false,
        editCount: 0,
      },
      cuttingListItems: [
        {
          id: "edge-item-1",
          productionOrderId: "ord-edge-colors",
          partName: "درب بالایی",
          materialType: "MDF سفید ۱۶ میل",
          lengthMm: 720,
          widthMm: 400,
          thicknessMm: 16,
          quantity: 2,
          grainDirection: "NONE",
          edgeL1: "2mm",
          barcode: "59C010-001",
          pieceStatuses: [
            { index: 1, pieceBarcode: "59C010-001", status: "PENDING" },
            {
              index: 2,
              pieceBarcode: "59C010-002",
              status: "DEFECT_REPORTED",
              defectReason: "SAW_CHIP",
              defectNotes: "لب‌پریدگی روی لبه بالا",
            },
          ],
          status: "PENDING",
          createdAt: "2026-12-13T08:00:00Z",
        },
      ],
    };
    mocks.getStationQueue.mockResolvedValue({ orders: [edgeOrder] });

    renderWithQuery(
      <StationTabletView initialStationCode="EDGE" initialOrderId="ord-edge-colors" />,
    );

    const card1 = await screen.findByTestId("station-piece-card-edge-item-1-1");
    const card2 = screen.getByTestId("station-piece-card-edge-item-1-2");

    // Piece 1 untouched -> WHITE
    expect(card1.getAttribute("data-piece-work-state")).toBe("UNTOUCHED");
    expect(card1.className).toContain("bg-white");

    // Piece 2 defective -> RED + defect reason shown
    expect(card2.getAttribute("data-piece-work-state")).toBe("DEFECT");
    expect(card2.className).toContain("bg-[#fff1f2]");
    expect(card2.className).toContain("border-[#d70015]");
    expect(card2.textContent).toContain("لب‌پریدگی در برش");

    // Status legend shows live counts
    const legend = screen.getByTestId("station-work-status-legend");
    expect(legend.textContent).toContain("بدون کار: ۱");
    expect(legend.textContent).toContain("انجام شد: ۰");
    expect(legend.textContent).toContain("دارای ایراد: ۱");

    // Mark piece 1 as done -> turns GREEN
    fireEvent.click(card1);
    const doneBtn = await screen.findByRole("button", { name: /^انجام شد$/ });
    fireEvent.click(doneBtn);

    await waitFor(() => {
      const updated1 = screen.getByTestId("station-piece-card-edge-item-1-1");
      expect(updated1.getAttribute("data-piece-work-state")).toBe("DONE");
      expect(updated1.className).toContain("bg-[#ecfdf3]");
      expect(updated1.className).toContain("border-[#16a34a]");
    });
  });

  it("renders rich CNC order/piece reasons, detailed specs, and White/Green/Red transitions in CNC station", async () => {
    const cncOrder = {
      id: "ord-cnc-rich",
      code: "59C020",
      shortCode: "59C020",
      customerName: "خانم رضایی",
      projectTitle: "ویلای لواسان",
      totalOrderPieces: 10,
      cncPendingApprovalCount: 1,
      isPaused: false,
      currentStage: "CNC",
      customRoute: ["SAW", "EDGE", "CNC", "PAINT", "QC_PACK"],
      incomingReview: {
        id: "rev-cnc-rich",
        orderId: "ord-cnc-rich",
        stationCode: "CNC",
        previousStationCode: "EDGE",
        action: "APPROVE_ALL",
        approvedPieceKeys: ["cnc-item-1:1", "cnc-item-1:2"],
        rejectedPieceKeys: [],
        totalPiecesAtReview: 2,
        operatorName: "اپراتور",
        reviewedAt: "2026-12-14T08:00:00Z",
        isEdited: false,
        editCount: 0,
      },
      cuttingListItems: [
        {
          id: "cnc-item-1",
          productionOrderId: "ord-cnc-rich",
          partName: "درب نما ابزارخور",
          materialType: "MDF خام ۱۸ میل",
          lengthMm: 900,
          widthMm: 450,
          thicknessMm: 18,
          quantity: 2,
          grainDirection: "VERTICAL",
          edgeL1: "PVC 2mm",
          barcode: "59C020-001",
          requiresCnc: true,
          pieceStatuses: [
            { index: 1, pieceBarcode: "59C020-001", status: "PENDING" },
            { index: 2, pieceBarcode: "59C020-002", status: "PENDING" },
          ],
          status: "PENDING",
          designSnapshot: {
            templateCode: "DN-2030",
            templateVersion: "2.1",
            partKey: "door-leaf",
            workFace: "FRONT",
            material: { code: "MDF18", grain: "VERTICAL" },
            readiness: { production: "DESIGN_READY" },
            hardwareSpec: {
              hingeCount: 3,
              hingeCupDiameterMm: 35,
              hingeCupDepthMm: 13,
            },
            facadeDetails: {
              linerLed: {
                enabled: true,
                orientation: "V",
                offsetMm: 40,
                widthMm: 12,
                lengthMm: 820,
                grooveDepthMm: 8,
              },
            },
            cncOps: [
              {
                id: "op-groove-1",
                partKey: "door-leaf",
                face: "FRONT",
                type: "GROOVE",
                label: "شیار ابزار نما کلاسیک",
                geometryIds: ["g-1"],
                widthMm: 14,
                depthMm: 5.5,
                depthSource: "TECH_APPROVED",
                depthReference: "FRONT_FACE",
                toolFamily: "V-Bit 90",
                toolProfile: "V90-16mm",
                passes: 2,
                passDepthMm: 2.75,
                order: 1,
                prerequisite: [],
                requiresApproval: true,
                approvedBy: "مدیر فنی",
                approvedAt: "2026-12-13T07:00:00Z",
                machineProfileId: "CNC-01",
              },
            ],
          },
          createdAt: "2026-12-13T08:00:00Z",
        },
      ],
    };
    mocks.getStationQueue.mockResolvedValue({ orders: [cncOrder] });

    renderWithQuery(
      <StationTabletView initialStationCode="CNC" initialOrderId="ord-cnc-rich" />,
    );

    // Order-level "Why this order is in CNC" card
    const whyOrderCard = await screen.findByTestId("cnc-order-why-card");
    expect(whyOrderCard.textContent).toContain("چرا این سفارش در ایستگاه سی‌ان‌سی (CNC) است؟");
    expect(whyOrderCard.textContent).toContain("59C020");
    expect(whyOrderCard.textContent).toContain("ویلای لواسان");
    expect(whyOrderCard.textContent).toContain("نوارکاری");
    expect(whyOrderCard.textContent).toContain("رنگ");

    // Piece cards are initially WHITE and show specific reasons + detailed specs
    const cncCard1 = screen.getByTestId("cnc-piece-card-cnc-item-1-1");
    const cncCard2 = screen.getByTestId("cnc-piece-card-cnc-item-1-2");
    expect(cncCard1.getAttribute("data-piece-work-state")).toBe("UNTOUCHED");
    expect(cncCard1.className).toContain("bg-white");

    const whyPiece1 = screen.getByTestId("cnc-piece-why-cnc-item-1-1");
    expect(whyPiece1.textContent).toContain("شیار ابزار نما کلاسیک");
    expect(whyPiece1.textContent).toContain("شیار لاینر نوری");
    expect(whyPiece1.textContent).toContain("جای کاسه لولا");
    expect(cncCard1.textContent).toContain("DN-2030");
    expect(cncCard1.textContent).toContain("V90-16mm");
    expect(cncCard1.textContent).toContain("5.5 mm");
    expect(cncCard1.textContent).toContain("CNC-01");

    // Inspect piece 1 -> verify detailed CNC panel in modal -> mark DONE -> turns GREEN
    fireEvent.click(cncCard1);
    const detailPanel = await screen.findByTestId("inspected-cnc-detail-panel");
    expect(detailPanel.textContent).toContain("چرا این قطعه وارد ایستگاه سی‌ان‌سی شده است؟");
    expect(detailPanel.textContent).toContain("تأیید فنی شده");
    expect(detailPanel.textContent).toContain("شیار ابزار نما کلاسیک");

    fireEvent.click(screen.getByRole("button", { name: /^انجام شد$/ }));
    await waitFor(() => {
      const updated = screen.getByTestId("cnc-piece-card-cnc-item-1-1");
      expect(updated.getAttribute("data-piece-work-state")).toBe("DONE");
      expect(updated.className).toContain("bg-[#ecfdf3]");
    });

    // Inspect piece 2 -> report defect -> defaults to previous station (EDGE / نوار لبه) and turns RED immediately
    fireEvent.click(cncCard2);
    fireEvent.click(await screen.findByRole("button", { name: /گزارش ایراد \/ برگشت/ }));
    fireEvent.click(await screen.findByRole("button", { name: /ثبت ایراد و برگشت به نوار لبه/ }));

    await waitFor(() => {
      const defective = screen.getByTestId("cnc-piece-card-cnc-item-1-2");
      expect(defective.getAttribute("data-piece-work-state")).toBe("DEFECT");
      expect(defective.className).toContain("bg-[#fff1f2]");
      expect(defective.className).toContain("border-[#d70015]");
    });
  });

  it("renders White (untouched), Green (cut), and Red (defective) pieces on SAW cutting map", async () => {
    const sawOrder = {
      id: "ord-saw-colors",
      code: "59C030",
      shortCode: "59C030",
      customerName: "آقای کریمی",
      projectTitle: "کمد دیواری",
      currentStage: "SAW",
      customRoute: ["SAW", "QC_PACK"],
      cuttingListItems: [
        {
          id: "saw-p-1",
          productionOrderId: "ord-saw-colors",
          partName: "دیواره چپ",
          materialType: "ام‌دی‌اف سفید ۱۶ میل",
          lengthMm: 700,
          widthMm: 500,
          thicknessMm: 16,
          quantity: 2,
          grainDirection: "NONE",
          barcode: "59C030-001",
          pieceStatuses: [
            { index: 1, pieceBarcode: "59C030-001", status: "PENDING" },
            {
              index: 2,
              pieceBarcode: "59C030-002",
              status: "DEFECT_REPORTED",
              defectReason: "SCRATCH",
            },
          ],
          status: "PENDING",
          createdAt: "2026-12-13T08:00:00Z",
        },
      ],
    };
    mocks.getStationQueue.mockResolvedValue({ orders: [sawOrder] });

    const { container } = renderWithQuery(
      <StationTabletView initialStationCode="SAW" initialOrderId="ord-saw-colors" />,
    );

    const legend = await screen.findByTestId("saw-work-status-legend");
    expect(legend.textContent).toContain("بدون کار: ۱");
    expect(legend.textContent).toContain("انجام شد: ۰");
    expect(legend.textContent).toContain("دارای ایراد: ۱");

    const untouchedG = container.querySelector('g[data-piece-work-state="UNTOUCHED"] rect');
    const defectG = container.querySelector('g[data-piece-work-state="DEFECT"] rect');
    expect(untouchedG?.getAttribute("fill")).toBe("#ffffff");
    expect(defectG?.getAttribute("fill")).toBe("#dc2626");

    // Click untouched piece -> turns GREEN (#16a34a)
    fireEvent.click(untouchedG!.parentElement!);
    await waitFor(() => {
      const doneG = container.querySelector('g[data-piece-work-state="DONE"] rect');
      expect(doneG?.getAttribute("fill")).toBe("#16a34a");
    });
  });

  it("renders SAW-style interactive SVG visual board, 2D drawing/photo toggle, and complete full-width table in CNC", async () => {
    const cncOrder = {
      id: "ord-cnc-visual-table",
      code: "59C040",
      shortCode: "59C040",
      customerName: "آقای محمدی",
      projectTitle: "آشپزخانه نئوکلاسیک",
      totalOrderPieces: 6,
      isPaused: false,
      currentStage: "CNC",
      customRoute: ["SAW", "CNC", "PAINT", "QC_PACK"],
      incomingReview: {
        id: "rev-cnc-vt",
        orderId: "ord-cnc-visual-table",
        stationCode: "CNC",
        previousStationCode: "SAW",
        action: "APPROVE_ALL",
        approvedPieceKeys: ["cnc-vt-1:1", "cnc-vt-1:2"],
        rejectedPieceKeys: [],
        totalPiecesAtReview: 2,
        operatorName: "اپراتور",
        reviewedAt: "2026-12-14T08:00:00Z",
        isEdited: false,
        editCount: 0,
      },
      cuttingListItems: [
        {
          id: "cnc-vt-1",
          productionOrderId: "ord-cnc-visual-table",
          partName: "درب نئوکلاسیک قاب‌دار",
          materialType: "MDF خام ۱۸ میل",
          lengthMm: 720,
          widthMm: 450,
          thicknessMm: 18,
          quantity: 2,
          grainDirection: "VERTICAL",
          edgeL1: "PVC 2mm",
          barcode: "59C040-001",
          requiresCnc: true,
          pieceStatuses: [
            { index: 1, pieceBarcode: "59C040-001", status: "PENDING" },
            { index: 2, pieceBarcode: "59C040-002", status: "PENDING" },
          ],
          status: "PENDING",
          designSnapshot: {
            templateCode: "DN 2030",
            workFace: "FRONT",
            material: { code: "MDF18", grain: "VERTICAL" },
            params: { doorModelCode: "DN 2030" },
            hardwareSpec: { hingeCount: 2, hingeCupDiameterMm: 35, hingeCupDepthMm: 13 },
            cncOps: [
              {
                id: "op-frame-1",
                partKey: "door",
                face: "FRONT",
                type: "PROFILE",
                label: "ابزار قاب کلاسیک",
                geometryIds: [],
                depthMm: 6,
                depthSource: "TECH_APPROVED",
                depthReference: "FRONT_FACE",
                toolProfile: "TT-12",
                order: 1,
                prerequisite: [],
                requiresApproval: false,
                machineProfileId: "CNC-02",
              },
            ],
          },
          createdAt: "2026-12-13T08:00:00Z",
        },
      ],
    };
    mocks.getStationQueue.mockResolvedValue({ orders: [cncOrder] });

    const { container } = renderWithQuery(
      <StationTabletView initialStationCode="CNC" initialOrderId="ord-cnc-visual-table" />,
    );

    // 1) SAW-style interactive SVG visual board renders immediately with WHITE pieces
    const boardSvg = await screen.findByTestId("cnc-board-svg");
    const boardPiece1 = screen.getByTestId("board-piece-cnc-vt-1-1");
    expect(boardSvg).toBeTruthy();
    expect(boardPiece1.getAttribute("data-piece-work-state")).toBe("UNTOUCHED");
    expect(boardPiece1.querySelector('rect[fill="#ffffff"]')).toBeTruthy();

    // 2) Complete CNC table renders all key columns & piece details
    const cncTable = screen.getByTestId("cnc-pieces-table");
    expect(cncTable.textContent).toContain("علت ورود به CNC");
    expect(cncTable.textContent).toContain("عملیات CNC");
    expect(cncTable.textContent).toContain("ابزار قاب کلاسیک");
    expect(cncTable.textContent).toContain("TT-12");
    expect(cncTable.textContent).toContain("6 mm");
    expect(cncTable.textContent).toContain("CNC-02");

    // 3) Quick Done button on table turns BOTH table row AND SVG board piece GREEN
    fireEvent.click(screen.getByTestId("cnc-quick-done-cnc-vt-1-1"));
    await waitFor(() => {
      const row1 = screen.getByTestId("cnc-piece-card-cnc-vt-1-1");
      expect(row1.getAttribute("data-piece-work-state")).toBe("DONE");
      const updatedBoardPiece1 = screen.getByTestId("board-piece-cnc-vt-1-1");
      expect(updatedBoardPiece1.getAttribute("data-piece-work-state")).toBe("DONE");
      expect(updatedBoardPiece1.querySelector('rect[fill="#16a34a"]')).toBeTruthy();
    });

    // 4) Switch visual stage to "عکس و نقشه فنی قطعه" -> renders technical drawing + Plus Choob door photo
    fireEvent.click(screen.getByRole("button", { name: /عکس و نقشه فنی قطعه/ }));
    const fullVisual = await screen.findByTestId("piece-full-technical-visual");
    expect(fullVisual.textContent).toContain("DN 2030");
    expect(container.querySelector('img[alt*="DN 2030"]')).toBeTruthy();

    // 5) Quick Defect button on table row 2 opens defect modal and turns piece 2 RED
    fireEvent.click(screen.getByTestId("cnc-quick-defect-cnc-vt-1-2"));
    fireEvent.click(await screen.findByRole("button", { name: /ثبت ایراد و برگشت به برش/ }));
    await waitFor(() => {
      const row2 = screen.getByTestId("cnc-piece-card-cnc-vt-1-2");
      expect(row2.getAttribute("data-piece-work-state")).toBe("DEFECT");
      expect(row2.className).toContain("bg-[#fff1f2]");
    });
  });

  it("renders SAW-style visual board and complete table for non-CNC stations (EDGE) with live color sync", async () => {
    const edgeOrder = {
      id: "ord-edge-vt",
      code: "59C050",
      shortCode: "59C050",
      customerName: "آقای حسینی",
      projectTitle: "کمد نوارکاری",
      isPaused: false,
      currentStage: "EDGE",
      customRoute: ["SAW", "EDGE", "QC_PACK"],
      incomingReview: {
        id: "rev-edge-vt",
        orderId: "ord-edge-vt",
        stationCode: "EDGE",
        previousStationCode: "SAW",
        action: "APPROVE_ALL",
        approvedPieceKeys: ["edge-vt-1:1"],
        rejectedPieceKeys: [],
        totalPiecesAtReview: 1,
        operatorName: "اپراتور",
        reviewedAt: "2026-12-14T08:00:00Z",
        isEdited: false,
        editCount: 0,
      },
      cuttingListItems: [
        {
          id: "edge-vt-1",
          productionOrderId: "ord-edge-vt",
          partName: "طبقه کمد",
          materialType: "MDF سفید ۱۶ میل",
          lengthMm: 800,
          widthMm: 450,
          thicknessMm: 16,
          quantity: 1,
          grainDirection: "NONE",
          edgeL1: "2mm سفید",
          edgeW1: "1mm سفید",
          barcode: "59C050-001",
          pieceStatuses: [{ index: 1, pieceBarcode: "59C050-001", status: "PENDING" }],
          status: "PENDING",
          createdAt: "2026-12-13T08:00:00Z",
        },
      ],
    };
    mocks.getStationQueue.mockResolvedValue({ orders: [edgeOrder] });

    renderWithQuery(
      <StationTabletView initialStationCode="EDGE" initialOrderId="ord-edge-vt" />,
    );

    const stationBoard = await screen.findByTestId("station-board-svg");
    expect(stationBoard).toBeTruthy();

    const stationTable = screen.getByTestId("station-pieces-table");
    expect(stationTable.textContent).toContain("نوار لبه PVC");
    expect(stationTable.textContent).toContain("2mm سفید");

    const boardPiece = screen.getByTestId("board-piece-edge-vt-1-1");
    expect(boardPiece.getAttribute("data-piece-work-state")).toBe("UNTOUCHED");

    fireEvent.click(screen.getByTestId("station-quick-done-edge-vt-1-1"));
    await waitFor(() => {
      expect(
        screen.getByTestId("board-piece-edge-vt-1-1").getAttribute("data-piece-work-state"),
      ).toBe("DONE");
      expect(
        screen.getByTestId("station-piece-card-edge-vt-1-1").getAttribute("data-piece-work-state"),
      ).toBe("DONE");
    });
  });

  it("exposes Station History tab for every station even when active queue is empty and updates on station switch", async () => {
    mocks.getStationQueue.mockResolvedValue({ orders: [] });
    mocks.getStationHistory.mockImplementation(async (code: string) => ({
      stationCode: code,
      stationLabel: code === "SAW" ? "برش ورق" : "نوار لبه",
      station: null,
      summary: {
        totalOrders: 1,
        completedOrders: 1,
        partialOrders: 0,
        totalPassedPieces: 1,
        todayOrders: 1,
        todayPieces: 1,
        defectEventsCount: 0,
        scanEventsCount: 0,
        totalEvents: 1,
      },
      orders: [
        {
          orderId: `ord-${code}`,
          orderCode: code === "SAW" ? "69C111" : "69C222",
          shortCode: null,
          customerName: code === "SAW" ? "مشتری برش" : "مشتری نوار",
          projectTitle: "پروژه آزمایشی",
          orderStatus: "IN_PROGRESS",
          currentStage: "QC_PACK",
          currentStageLabel: "کنترل کیفیت و بسته‌بندی",
          progressPercent: 80,
          stationApplicablePieces: 1,
          passedPiecesCount: 1,
          remainingPiecesCount: 0,
          defectEventsCount: 0,
          isStationComplete: true,
          lastActivityAt: "2026-12-13T10:00:00.000Z",
          operators: ["اپراتور تست"],
          pieces: [
            {
              key: `p-${code}:1`,
              partId: `p-${code}`,
              partName: code === "SAW" ? "بدنه برش‌خورده" : "درب نوارخورده",
              pieceIndex: 1,
              quantity: 1,
              pieceBarcode: `${code}-001`,
              materialType: "MDF سفید ۱۶ میل",
              lengthMm: 700,
              widthMm: 450,
              thicknessMm: 16,
              eventKind: "PASSED",
              status: "ACCEPTED",
              source: "HANDOVER",
              passedAt: "2026-12-13T10:00:00.000Z",
              operatorName: "اپراتور تست",
              nextStationCode: "QC_PACK",
              nextStationLabel: "کنترل کیفیت و بسته‌بندی",
              currentStationCode: "QC_PACK",
              currentStationLabel: "کنترل کیفیت و بسته‌بندی",
              currentPieceStatus: "ACCEPTED",
              defectReason: null,
              defectNotes: null,
              disposition: "ACCEPTED",
              notes: null,
            },
          ],
        },
      ],
      events: [],
    }));

    renderWithQuery(<StationTabletView initialStationCode="SAW" />);

    // حتی وقتی صف برش خالی است، تب تاریخچه در دسترس است
    const historyTab = await screen.findByTestId("station-tab-history");
    fireEvent.click(historyTab);

    const sawHistoryCard = await screen.findByTestId("history-order-card-69C111");
    expect(sawHistoryCard.textContent).toContain("بدنه برش‌خورده");
    expect(sawHistoryCard.textContent).toContain("مشتری برش");

    // جابه‌جایی به ایستگاه نوار لبه باید تاریخچه نوار لبه را بارگذاری کند
    const edgeButton = screen.getByRole("button", { name: "نوارکاری" });
    fireEvent.click(edgeButton);

    const edgeHistoryCard = await screen.findByTestId("history-order-card-69C222");
    expect(edgeHistoryCard.textContent).toContain("درب نوارخورده");
    expect(edgeHistoryCard.textContent).toContain("مشتری نوار");
  });

  it("defaults single-piece defect return at MITER to CNC (not hardcoded SAW) and sends RETURNED_TO_PREVIOUS_STAGE", async () => {
    mocks.getWoodWorkstations.mockResolvedValue([
      { id: "ws-saw", code: "SAW", name: "برش", isActive: true, sortOrder: 1 },
      { id: "ws-cnc", code: "CNC", name: "CNC", isActive: true, sortOrder: 2 },
      { id: "ws-miter", code: "MITER", name: "فارسی‌بر", isActive: true, sortOrder: 3 },
      { id: "ws-veneer", code: "VENEER_PRESS", name: "پرس روکش", isActive: true, sortOrder: 4 },
    ]);
    const miterOrder = {
      id: "ord-miter-1",
      code: "59C001",
      customerName: "مشتری ستون",
      projectTitle: "ستون ۸ضلعی",
      isPaused: false,
      currentStage: "MITER",
      customRoute: ["SAW", "CNC", "MITER", "VENEER_PRESS"],
      cuttingListItems: [
        {
          id: "part-miter-6",
          productionOrderId: "ord-miter-1",
          partName: "ستون — strip-side",
          materialType: "MDF 16mm",
          lengthMm: 750,
          widthMm: 100,
          thicknessMm: 16,
          quantity: 1,
          requiresCnc: true,
          grainDirection: "NONE",
          barcode: "59C001-R06",
          currentStationCode: "MITER",
          completedStations: ["SAW", "CNC"],
          pieceStatuses: [
            {
              index: 1,
              pieceBarcode: "59C001-R06",
              currentStationCode: "MITER",
              completedStations: ["SAW", "CNC"],
              status: "ACCEPTED",
            },
          ],
          status: "ACCEPTED",
          createdAt: "2026-12-13T08:00:00Z",
        },
      ],
    };
    mocks.getStationQueue.mockResolvedValue({ orders: [miterOrder] });
    mocks.processStationHandover.mockResolvedValue({ id: "log-ret-1" });

    renderWithQuery(
      <StationTabletView initialStationCode="MITER" initialOrderId="ord-miter-1" />,
    );

    const reportBtn = await screen.findByTestId("station-quick-defect-part-miter-6-1");
    fireEvent.click(reportBtn);

    // Dialog title and submit button must target CNC (previous station of MITER), NOT hardcoded SAW
    const submitBtn = await screen.findByRole("button", {
      name: /ثبت ایراد و برگشت به سی‌ان‌سی/,
    });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mocks.processStationHandover).toHaveBeenCalledWith(
        expect.objectContaining({
          productionOrderId: "ord-miter-1",
          partId: "part-miter-6",
          pieceIndex: 1,
          fromStationCode: "MITER",
          toStationCode: "CNC",
          status: "DEFECT_REPORTED",
          disposition: "RETURNED_TO_PREVIOUS_STAGE",
        }),
      );
    });
  });

  it("prompts MITER operator for incoming piece approval before starting the first piece, persists locked review, and supports Edit mode", async () => {
    const miterOrder = {
      id: "ord-miter-gate",
      code: "59C099",
      shortCode: "59C099",
      customerName: "مشتری ستون",
      projectTitle: "فارسی‌بر ۵۰ قطعه",
      isPaused: false,
      currentStage: "MITER",
      customRoute: ["SAW", "CNC", "MITER", "VENEER_PRESS"],
      cuttingListItems: [
        {
          id: "part-m-1",
          productionOrderId: "ord-miter-gate",
          partName: "ستون فارسی‌بر",
          materialType: "MDF 16mm",
          lengthMm: 750,
          widthMm: 100,
          thicknessMm: 16,
          quantity: 2,
          requiresCnc: true,
          grainDirection: "NONE",
          barcode: "59C099-001",
          currentStationCode: "MITER",
          completedStations: ["SAW", "CNC"],
          pieceStatuses: [
            {
              index: 1,
              pieceBarcode: "59C099-001",
              currentStationCode: "MITER",
              completedStations: ["SAW", "CNC"],
              status: "ACCEPTED",
            },
            {
              index: 2,
              pieceBarcode: "59C099-002",
              currentStationCode: "MITER",
              completedStations: ["SAW", "CNC"],
              status: "ACCEPTED",
            },
          ],
          status: "ACCEPTED",
          createdAt: "2026-12-14T08:00:00Z",
        },
      ],
    };
    mocks.getStationQueue.mockResolvedValue({ orders: [miterOrder] });
    mocks.submitStationBatchReview.mockResolvedValue({
      success: true,
      action: "APPROVE_SELECTED",
      orderId: "ord-miter-gate",
      currentStationCode: "MITER",
      targetPreviousStationCode: "CNC",
      affectedCount: 2,
      message: "۲ قطعه تأیید شد.",
      review: {
        id: "rev-miter-1",
        orderId: "ord-miter-gate",
        stationCode: "MITER",
        previousStationCode: "CNC",
        action: "APPROVE_SELECTED",
        approvedPieceKeys: ["part-m-1:1", "part-m-1:2"],
        rejectedPieceKeys: [],
        totalPiecesAtReview: 2,
        operatorName: "اپراتور کارگاه",
        reviewedAt: "2026-12-14T09:00:00Z",
        isEdited: false,
        editCount: 0,
      },
    });

    renderWithQuery(
      <StationTabletView initialStationCode="MITER" initialOrderId="ord-miter-gate" />,
    );

    // Clicking complete on the first piece before reviewing must prompt the incoming review modal
    const quickDoneBtn = await screen.findByTestId("station-quick-done-part-m-1-1");
    fireEvent.click(quickDoneBtn);

    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("قبل از شروع کار روی اولین قطعه");

    // Select selective approval and click Select All
    fireEvent.click(
      screen.getByRole("button", { name: /انتخاب قطعات مورد تأیید/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: /انتخاب همه/ }));
    fireEvent.click(screen.getByRole("button", { name: /ثبت تأیید ۲ قطعه انتخاب‌شده/ }));

    await waitFor(() => {
      expect(mocks.submitStationBatchReview).toHaveBeenCalledWith(
        "ord-miter-gate",
        expect.objectContaining({
          currentStationCode: "MITER",
          action: "APPROVE_SELECTED",
          approvedPieces: [
            { partId: "part-m-1", pieceIndex: 1 },
            { partId: "part-m-1", pieceIndex: 2 },
          ],
        }),
      );
    });

    // Pending first-piece completion executes automatically after approval
    await waitFor(() => {
      expect(
        screen.getByTestId("station-piece-card-part-m-1-1").getAttribute("data-piece-work-state"),
      ).toBe("DONE");
    });

    // Reopening review via "مشاهده جزئیات" shows locked view with Edit button
    const banner = screen.getByTestId("station-incoming-review-banner");
    expect(banner.textContent).toContain("بررسی ورودی از");
    fireEvent.click(screen.getByRole("button", { name: /مشاهده جزئیات/ }));
    const lockedView = await screen.findByTestId("incoming-review-locked-view");
    expect(lockedView.textContent).toContain("بررسی ورودی این ایستگاه قبلاً ثبت شده است");
    expect(screen.queryByRole("button", { name: /بله، کل سفارش مورد تأیید است/ })).toBeNull();

    // Clicking Edit unlocks the form
    fireEvent.click(within(lockedView).getByRole("button", { name: /ویرایش بررسی ورودی/ }));
    expect(await screen.findByRole("button", { name: /بله، کل سفارش مورد تأیید است/ })).toBeTruthy();
  });

  it("05.04-F05: shows distinct 500 server error with Retry button instead of empty queue state, and triggers refetch on retry", async () => {
    mocks.getStationQueue
      .mockRejectedValueOnce(new ApiException(500, { error: "INTERNAL", message: "خطای داخلی سرور" }))
      .mockResolvedValueOnce({ orders: [] });

    renderWithQuery(<StationTabletView initialStationCode="SAW" />);

    const alertBox = await screen.findByRole("alert");
    expect(alertBox.textContent).toContain("دریافت صف ایستگاه ناموفق بود");
    expect(screen.queryByText("سفارشی در صف این ایستگاه نیست.")).toBeNull();

    const retryBtn = screen.getByRole("button", { name: /تلاش مجدد/ });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(mocks.getStationQueue).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText("سفارشی در صف این ایستگاه نیست.")).toBeTruthy();
  });

  it("05.04-F05: shows distinct 403 forbidden error message with Retry button and never empty queue text", async () => {
    mocks.getStationQueue.mockRejectedValueOnce(
      new ApiException(403, { error: "FORBIDDEN", message: "دسترسی به صف این ایستگاه مجاز نیست." }),
    );

    renderWithQuery(<StationTabletView initialStationCode="SAW" />);

    const alertBox = await screen.findByRole("alert");
    expect(alertBox.textContent).toContain("دسترسی");
    expect(screen.getByRole("button", { name: /تلاش مجدد/ })).toBeTruthy();
    expect(screen.queryByText("سفارشی در صف این ایستگاه نیست.")).toBeNull();
  });
});
