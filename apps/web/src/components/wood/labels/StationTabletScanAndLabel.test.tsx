import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StationTabletView } from "../station-tablet/StationTabletView";
import { PartBarcodeReprintDialog } from "../part-barcode-reprint-dialog";
import { applyTechnicalProfile, buildTemplate, partSnapshot } from "@/lib/design-library";

const mocks = vi.hoisted(() => ({
  getStationQueue: vi.fn(),
  getWoodWorkstations: vi.fn(),
  getOffcuts: vi.fn(),
  getOffcutSuggestions: vi.fn(),
  consumeOffcut: vi.fn(),
  submitStationBatchReview: vi.fn(),
  listVeneerStock: vi.fn(),
  consumeVeneerStock: vi.fn(),
  createPaintBatch: vi.fn(),
  getActiveWorkSessions: vi.fn(),
  processShopFloorScan: vi.fn(),
  issuePartLabel: vi.fn(),
  getPartLabels: vi.fn(),
  reprintPartBarcode: vi.fn(),
  printWorkshopLabelDirect: vi.fn(),
  getOrderCncReview: vi.fn(),
  approveOrderCncOps: vi.fn(),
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
        fullName: "اپراتور تست",
        role: "ADMIN",
      },
      hasRole: () => true,
    };
    return selector ? selector(state) : state;
  },
}));

vi.mock("@/lib/api", () => ({
  finishWorkshopPacking: vi.fn(),
  getStationQueue: mocks.getStationQueue,
  processStationHandover: vi.fn(),
  processShopFloorScan: mocks.processShopFloorScan,
  getWoodWorkstations: mocks.getWoodWorkstations,
  getOffcuts: mocks.getOffcuts,
  getOffcutSuggestions: mocks.getOffcutSuggestions,
  consumeOffcut: mocks.consumeOffcut,
  getStationBatchReview: vi.fn().mockResolvedValue({ review: null }),
  submitStationBatchReview: mocks.submitStationBatchReview,
  listVeneerStock: mocks.listVeneerStock,
  consumeVeneerStock: mocks.consumeVeneerStock,
  createPaintBatch: mocks.createPaintBatch,
  createOffcut: vi.fn(),
  getActiveWorkSessions: mocks.getActiveWorkSessions,
  startWorkSession: vi.fn(),
  finishWorkSession: vi.fn(),
  issuePartLabel: mocks.issuePartLabel,
  getPartLabels: mocks.getPartLabels,
  reprintPartBarcode: mocks.reprintPartBarcode,
  printWorkshopLabelDirect: mocks.printWorkshopLabelDirect,
  getOrderCncReview: mocks.getOrderCncReview,
  approveOrderCncOps: mocks.approveOrderCncOps,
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
  id: "ord-1",
  code: "WOOD-1405-5901",
  shortCode: "59C01K",
  customerName: "مهندس کاظمی",
  projectTitle: "پروژه زعفرانیه",
  customRoute: ["SAW", "EDGE", "CNC", "ASSM", "QC_PACK"],
  cuttingListItems: [
    {
      id: "item-1",
      productionOrderId: "ord-1",
      partName: "دیواره بدنه راست",
      materialType: "ام‌دی‌اف سفید ۱۶ میل",
      lengthMm: 720,
      widthMm: 560,
      thicknessMm: 16,
      quantity: 2,
      grainDirection: "LENGTHWISE",
      edgeL1: "2mm سفید",
      edgeL2: "بدون نوار",
      edgeW1: "-",
      edgeW2: "0",
      barcode: "59C01K-006",
      pieceStatuses: [
        { index: 1, pieceBarcode: "59C01K-006" },
        { index: 2, pieceBarcode: "59C01K-007" },
      ],
      status: "PENDING",
      createdAt: "2026-01-01T00:00:00Z",
    },
    {
      id: "item-2",
      productionOrderId: "ord-1",
      partName: "طبقه ساده",
      materialType: "ام‌دی‌اف سفید ۱۶ میل",
      lengthMm: 500,
      widthMm: 300,
      thicknessMm: 16,
      quantity: 1,
      grainDirection: "NONE",
      edgeL1: "بدون نوار",
      edgeL2: "-",
      edgeW1: "0",
      edgeW2: "",
      barcode: "59C01K-008",
      pieceStatuses: [{ index: 1, pieceBarcode: "59C01K-008" }],
      status: "PENDING",
      createdAt: "2026-01-01T00:00:00Z",
    },
  ],
};

describe("StationTabletView scan & batch 50x50 labels", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getWoodWorkstations.mockResolvedValue([]);
    mocks.getOffcuts.mockResolvedValue([]);
    mocks.getOffcutSuggestions.mockResolvedValue({
      readOnly: true,
      orderId: "ord-1",
      orderCode: "WOOD-1405-5901",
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
    mocks.getActiveWorkSessions.mockResolvedValue([]);
    mocks.getStationQueue.mockResolvedValue({ orders: [sampleOrder] });
    mocks.issuePartLabel.mockResolvedValue({
      success: true,
      pieceIndex: 1,
      piecePrintCount: 1,
    });
    mocks.printWorkshopLabelDirect.mockResolvedValue({
      printed: true,
      target: "192.168.1.220:9100",
      label: { barcode: "59C01K-006", title: "دیواره بدنه راست" },
    });
    mocks.getOrderCncReview.mockResolvedValue({
      items: [],
      machines: [],
      cncPendingApprovalCount: 0,
    });
    mocks.processShopFloorScan.mockResolvedValue({
      type: "PART",
      message: "اسکن قطعه 59C01K-099 در سرور ثبت شد",
      isSuccess: true,
      part: {
        id: "remote-part-99",
        partName: "درب جزیره",
        materialType: "MDF ۱۸ میل",
        lengthMm: 800,
        widthMm: 450,
        thicknessMm: 18,
        pieceBarcode: "59C01K-099",
        edgeL1: "2mm",
        edgeL2: "بدون نوار",
      },
    });
  });

  it("parses legacy JSON QR, full 59C01K-007, short 7/007, and falls back to processShopFloorScan", async () => {
    renderWithQuery(<StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />);

    const input = await screen.findByPlaceholderText(/بارکد لیبل را اسکن کنید/);

    // 1) Legacy JSON QR payload
    fireEvent.change(input, {
      target: { value: '{"code":"59C01K-007","order":"پروژه","part":"دیواره","dims":"720x560","next":"EDGE"}' },
    });
    fireEvent.keyDown(input, { key: "Enter", code: "Enter" });

    let dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/نقشهٔ قطعه · دیواره بدنه راست/)).toBeTruthy();
    expect(within(dialog).getByText("59C01K-007")).toBeTruthy();
    // Verify "بدون نوار", "-", "0" were treated as unbanded
    expect(within(dialog).getByText(/پایین: بدون نوار/)).toBeTruthy();
    expect(within(dialog).getByText(/چپ: بدون نوار/)).toBeTruthy();
    expect(within(dialog).getByText(/راست: بدون نوار/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: /بازگشت به فهرست قطعات/ }));

    // 2) Short sequence "007" within selected order
    fireEvent.change(input, { target: { value: "007" } });
    fireEvent.keyDown(input, { key: "Enter", code: "Enter" });
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("59C01K-007")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: /بازگشت به فهرست قطعات/ }));

    // 3) Unknown code triggers server processShopFloorScan and displays returned part
    fireEvent.change(input, { target: { value: "59C01K-099" } });
    fireEvent.keyDown(input, { key: "Enter", code: "Enter" });
    await waitFor(() => {
      expect(mocks.processShopFloorScan).toHaveBeenCalledWith({
        barcode: "59C01K-099",
        stationCode: "EDGE",
        operatorName: "اپراتور تست",
      });
    });
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/نقشهٔ قطعه · درب جزیره/)).toBeTruthy();
  });

  it("previews ALL pieces of the sheet in PieceLabelSheet when batch printing on SAW tablet and calls issuePartLabel on confirm", async () => {
    renderWithQuery(<StationTabletView initialStationCode="SAW" initialOrderId="ord-1" />);

    const batchBtn = await screen.findByRole("button", {
      name: /چاپ دسته‌ای لیبل‌های ورق/,
    });
    fireEvent.click(batchBtn);

    const sheet = await screen.findByTestId("piece-label-sheet");
    const pages = sheet.querySelectorAll(".piece-label-50-page");
    expect(pages.length).toBe(3);

    expect(sheet.querySelector('[data-qr-value="59C01K-006"]')).toBeTruthy();
    expect(sheet.querySelector('[data-qr-value="59C01K-007"]')).toBeTruthy();
    expect(sheet.querySelector('[data-qr-value="59C01K-008"]')).toBeTruthy();

    // "طبقه ساده" had only "بدون نوار"/"-"/"0"/"" so L1..W2 must all be unbanded (not routed to EDGE)
    const shelfCard = sheet.querySelector('[data-piece-code="59C01K-008"]');
    expect(shelfCard).toBeTruthy();
    expect(shelfCard?.querySelector('[data-edge-side="L1"]')?.getAttribute("data-edge-banded")).toBe("false");
    expect(shelfCard?.querySelector('[data-edge-side="L2"]')?.getAttribute("data-edge-banded")).toBe("false");
    expect(shelfCard?.querySelector('[data-edge-side="W1"]')?.getAttribute("data-edge-banded")).toBe("false");
    expect(shelfCard?.querySelector('[data-edge-side="W2"]')?.getAttribute("data-edge-banded")).toBe("false");

    // Confirm issues all 3 piece labels
    const confirmBtn = screen.getByRole("button", { name: /تأیید صدور برچسب/ });
    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(mocks.issuePartLabel).toHaveBeenCalledTimes(3);
    });
  });

  it("replaces fake 48-bar barcode in PartBarcodeReprintDialog with PieceLabel50 and real QR", async () => {
    mocks.getPartLabels.mockResolvedValue({
      part: { id: "item-1", barcode: "59C01K-006", partName: "دیواره بدنه راست", quantity: 2, printCount: 1 },
      pieces: [
        { pieceIndex: 1, barcode: "59C01K-006", issueCount: 1, reprintCount: 0, totalCount: 1, lastPrintedAt: null },
        { pieceIndex: 2, barcode: "59C01K-007", issueCount: 1, reprintCount: 0, totalCount: 1, lastPrintedAt: null },
      ],
      logs: [],
    });
    mocks.reprintPartBarcode.mockResolvedValue({
      success: true,
      message: "ok",
      action: "REPRINT",
      pieceIndex: 1,
      piecePrintCount: 2,
      rowPrintCount: 2,
      part: sampleOrder.cuttingListItems[0],
      orderCode: "59C01K",
      customerName: "مهندس کاظمی",
      printData: {
        barcode: "59C01K-006",
        partName: "دیواره بدنه راست",
        orderCode: "59C01K",
        dimensions: "720×560×16",
        edges: "L1: 2mm",
        pieceIndex: 1,
        printCount: 2,
        reprintReason: "DAMAGED_LABEL",
      },
    });

    renderWithQuery(
      <PartBarcodeReprintDialog
        open
        onOpenChange={() => {}}
        part={sampleOrder.cuttingListItems[0] as any}
      />,
    );

    const issueBtn = await screen.findByRole("button", { name: /تایید و صدور لیبل مجدد/ });
    fireEvent.click(issueBtn);

    const label = await screen.findByTestId("piece-label-50");
    expect(label.querySelector('[data-qr-value="59C01K-006"]')).toBeTruthy();
  });

  it("sends each piece to direct label printer with qrOnly:true and requestId, and toasts error when unconfigured", async () => {
    renderWithQuery(<StationTabletView initialStationCode="SAW" initialOrderId="ord-1" />);

    const batchBtn = await screen.findByRole("button", {
      name: /چاپ دسته‌ای لیبل‌های ورق/,
    });
    fireEvent.click(batchBtn);

    await screen.findByTestId("piece-label-sheet");
    const printerBtn = screen.getByRole("button", { name: /ارسال به لیبل‌پرینتر/ });
    fireEvent.click(printerBtn);

    await waitFor(() => {
      expect(mocks.printWorkshopLabelDirect).toHaveBeenCalledTimes(3);
    });

    const requestIds = new Set<string>();
    for (const [callArg] of mocks.printWorkshopLabelDirect.mock.calls) {
      expect(callArg.kind).toBe("PART_PIECE");
      expect(callArg.qrOnly).toBe(true);
      expect(callArg.orderId).toBe("ord-1");
      expect(typeof callArg.requestId).toBe("string");
      expect(callArg.requestId.length).toBeGreaterThan(8);
      requestIds.add(callArg.requestId);
    }
    expect(requestIds.size).toBe(3);
    expect(mocks.printWorkshopLabelDirect.mock.calls.map(([c]) => [c.cuttingItemId, c.pieceIndex])).toEqual([
      ["item-1", 1],
      ["item-1", 2],
      ["item-2", 1],
    ]);

    mocks.printWorkshopLabelDirect.mockRejectedValueOnce(new Error("چاپگر حرارتی پیکربندی نشده است."));
    fireEvent.click(printerBtn);
    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith("چاپگر حرارتی پیکربندی نشده است.");
    });
  });

  it("shows CNC approval button on CNC station tablet when order has pending CNC approvals", async () => {
    mocks.getStationQueue.mockResolvedValueOnce({
      orders: [{ ...sampleOrder, cncPendingApprovalCount: 2 }],
    });

    renderWithQuery(<StationTabletView initialStationCode="CNC" initialOrderId="ord-1" />);

    const cncBtns = await screen.findAllByRole("button", { name: /تأیید فنی CNC \(۲\)/ });
    fireEvent.click(cncBtns[0]);

    await waitFor(() => {
      expect(mocks.getOrderCncReview).toHaveBeenCalledWith("ord-1");
    });
  });

  it("shows monochrome CNC drawing with dimensions on SAW tablet (batch & single tap) even when next station is EDGE", async () => {
    const rawBuild = buildTemplate("KD-DOOR-GROOVE-V", {
      width: 396,
      height: 716,
      thickness: 18,
      grooveCount: 5,
      grooveMargin: 45,
      grooveProfile: "V",
    })!;
    const opId = rawBuild.cncOps[0]!.id;
    const approved = applyTechnicalProfile(rawBuild, {
      machineProfileConfirmed: true,
      approvals: {
        [opId]: {
          opId,
          depthMm: 6,
          toolFamily: "V-Bit 90°",
          machineProfileId: "CNC-01",
          approvedBy: "مسئول فنی",
          approvedAt: "2026-12-01T10:00:00Z",
        },
      },
    });
    const baseSnap = partSnapshot(approved, approved.parts[0]);
    const edgeFirstSnap = {
      ...baseSnap,
      route: {
        partFamily: "FRONT",
        partKeys: [baseSnap.partKey],
        steps: [
          { id: "cut", kind: "CUT" as const, stationCode: "SAW", title: "برش", required: true },
          { id: "edge", kind: "EDGE" as const, stationCode: "EDGE", title: "نوار لبه", required: true },
          { id: "cnc", kind: "CNC" as const, stationCode: "CNC", title: "ماشین‌کاری CNC", required: true },
          { id: "qc", kind: "PACK" as const, stationCode: "QC_PACK", title: "کنترل کیفیت", required: true },
        ],
      },
    };

    const cncOrder = {
      id: "ord-cnc-saw",
      code: "WOOD-1405-9910",
      shortCode: "59C99K",
      customerName: "حسینی",
      projectTitle: "پروژه ولنجک",
      customRoute: ["SAW", "EDGE", "CNC", "QC_PACK"],
      cuttingListItems: [
        {
          id: "item-cnc-1",
          productionOrderId: "ord-cnc-saw",
          partName: "درب کابینت شیاردار",
          materialType: "MDF خام ۱۸",
          lengthMm: 716,
          widthMm: 396,
          thicknessMm: 18,
          quantity: 1,
          grainDirection: "NONE",
          edgeL1: "PVC 2mm",
          edgeL2: "PVC 2mm",
          edgeW1: "PVC 2mm",
          edgeW2: "PVC 2mm",
          barcode: "59C99K-142",
          pieceStatuses: [{ index: 1, pieceBarcode: "59C99K-142" }],
          designSnapshot: edgeFirstSnap,
          status: "PENDING",
          createdAt: "2026-01-01T00:00:00Z",
        },
        {
          id: "item-plain-2",
          productionOrderId: "ord-cnc-saw",
          partName: "طبقه ساده",
          materialType: "MDF خام ۱۸",
          lengthMm: 500,
          widthMm: 300,
          thicknessMm: 18,
          quantity: 1,
          grainDirection: "NONE",
          barcode: "59C99K-143",
          pieceStatuses: [{ index: 1, pieceBarcode: "59C99K-143" }],
          status: "PENDING",
          createdAt: "2026-01-01T00:00:00Z",
        },
      ],
    };

    mocks.getStationQueue.mockResolvedValue({ orders: [cncOrder] });
    renderWithQuery(<StationTabletView initialStationCode="SAW" initialOrderId="ord-cnc-saw" />);

    // 1) Whole-sheet batch print preview at SAW
    const batchBtn = await screen.findByRole("button", {
      name: /چاپ دسته‌ای لیبل‌های ورق/,
    });
    fireEvent.click(batchBtn);

    const sheet = await screen.findByTestId("piece-label-sheet");
    const batchCard = sheet.querySelector('[data-piece-code="59C99K-142"]') as HTMLElement | null;
    expect(batchCard).toBeTruthy();
    expect(batchCard?.getAttribute("data-is-cnc")).toBe("true");
    expect(batchCard?.querySelector('[data-station-chip="EDGE"]')?.getAttribute("data-next-station")).toBe("true");
    expect((batchCard?.querySelector('[data-qr-value="59C99K-142"]') as SVGElement | null)?.style.width).toBe("12mm");
    expect(within(batchCard!).getByTestId("cnc-part-drawing")).toBeTruthy();
    expect(within(batchCard!).getByTestId("cnc-spec-line").textContent).toContain("شیار V ×۵");

    const plainCard = sheet.querySelector('[data-piece-code="59C99K-143"]') as HTMLElement | null;
    expect(plainCard?.getAttribute("data-is-cnc")).toBe("false");
    expect((plainCard?.querySelector('[data-qr-value="59C99K-143"]') as SVGElement | null)?.style.width).toBe("15mm");

    // Close batch modal
    fireEvent.click(screen.getByRole("button", { name: /تأیید صدور برچسب/ }));
    await waitFor(() => {
      expect(screen.queryByTestId("piece-label-sheet")).toBeNull();
    });

    // 2) Single-tap preview on the CNC part at SAW
    const partNodes = screen.getAllByText("درب کابینت شیاردار");
    fireEvent.click(partNodes[partNodes.length - 1]!);

    const singleLabel = await screen.findByTestId("piece-label-50");
    expect(singleLabel.getAttribute("data-is-cnc")).toBe("true");
    expect(singleLabel.querySelector('[data-station-chip="EDGE"]')?.getAttribute("data-next-station")).toBe("true");
    expect((singleLabel.querySelector('[data-qr-value="59C99K-142"]') as SVGElement | null)?.style.width).toBe("12mm");
    expect(within(singleLabel).getByTestId("cnc-part-drawing")).toBeTruthy();
    expect(within(singleLabel).getByTestId("cnc-spec-line").textContent).toContain("شیار V ×۵");
  });
});
