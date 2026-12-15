import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StationHistoryPanel } from "./StationHistoryPanel";
import type { StationHistoryResponse } from "@/lib/types";

const mocks = vi.hoisted(() => ({
  getStationHistory: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  getStationHistory: mocks.getStationHistory,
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

const sampleSawHistory: StationHistoryResponse = {
  stationCode: "SAW",
  stationLabel: "برش ورق",
  station: null,
  summary: {
    totalOrders: 2,
    completedOrders: 1,
    partialOrders: 1,
    totalPassedPieces: 3,
    todayOrders: 1,
    todayPieces: 2,
    defectEventsCount: 1,
    scanEventsCount: 1,
    totalEvents: 4,
  },
  orders: [
    {
      orderId: "ord-1",
      orderCode: "69C001",
      shortCode: null,
      customerName: "آقای رضایی",
      projectTitle: "کابینت آشپزخانه سفید",
      orderStatus: "IN_PROGRESS",
      currentStage: "EDGE",
      currentStageLabel: "نوار لبه",
      progressPercent: 45,
      stationApplicablePieces: 3,
      passedPiecesCount: 2,
      remainingPiecesCount: 1,
      defectEventsCount: 1,
      isStationComplete: false,
      lastActivityAt: "2026-12-13T10:15:00.000Z",
      operators: ["علی برشکار"],
      pieces: [
        {
          key: "p-1:1",
          partId: "p-1",
          partName: "دیواره چپ کابینت",
          pieceIndex: 1,
          quantity: 2,
          pieceBarcode: "69C001-001",
          materialType: "MDF سفید ۱۶ میل",
          lengthMm: 720,
          widthMm: 560,
          thicknessMm: 16,
          eventKind: "PASSED",
          status: "ACCEPTED",
          source: "HANDOVER",
          passedAt: "2026-12-13T10:15:00.000Z",
          operatorName: "علی برشکار",
          nextStationCode: "EDGE",
          nextStationLabel: "نوار لبه",
          currentStationCode: "CNC",
          currentStationLabel: "سی‌ان‌سی و ابزار",
          currentPieceStatus: "ACCEPTED",
          defectReason: null,
          defectNotes: null,
          disposition: "ACCEPTED",
          notes: null,
        },
        {
          key: "p-2:1",
          partId: "p-2",
          partName: "درب کابینت بالا",
          pieceIndex: 1,
          quantity: 1,
          pieceBarcode: "69C001-003",
          materialType: "هایگلاس سفید ۱۸ میل",
          lengthMm: 716,
          widthMm: 446,
          thicknessMm: 18,
          eventKind: "RETURNED_FOR_REWORK",
          status: "DEFECT_REPORTED",
          source: "HANDOVER",
          passedAt: "2026-12-13T10:20:00.000Z",
          operatorName: "مهدی نوارکار",
          nextStationCode: "SAW",
          nextStationLabel: "برش ورق",
          currentStationCode: "SAW",
          currentStationLabel: "برش ورق",
          currentPieceStatus: "DEFECT_REPORTED",
          defectReason: "SAW_CHIP",
          defectNotes: "لب‌پریدگی لبه بالا",
          disposition: "REWORK_IN_PROGRESS",
          notes: null,
        },
      ],
    },
  ],
  events: [
    {
      id: "ev-1",
      eventKind: "PASSED",
      source: "HANDOVER",
      timestamp: "2026-12-13T10:15:00.000Z",
      orderId: "ord-1",
      orderCode: "69C001",
      customerName: "آقای رضایی",
      projectTitle: "کابینت آشپزخانه سفید",
      partId: "p-1",
      partName: "دیواره چپ کابینت",
      pieceIndex: 1,
      pieceBarcode: "69C001-001",
      dimensions: "720 × 560 × 16 mm",
      materialType: "MDF سفید ۱۶ میل",
      fromStationCode: "SAW",
      fromStationLabel: "برش ورق",
      toStationCode: "EDGE",
      toStationLabel: "نوار لبه",
      operatorName: "علی برشکار",
      status: "ACCEPTED",
      disposition: "ACCEPTED",
      defectReason: null,
      defectNotes: null,
      message: "تحویل از برش ورق به نوار لبه",
    },
  ],
};

describe("StationHistoryPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders summary KPIs, orders, and expanded pieces for the active station", async () => {
    mocks.getStationHistory.mockResolvedValue(sampleSawHistory);
    const onSummaryChange = vi.fn();

    renderWithQuery(
      <StationHistoryPanel
        stationCode="SAW"
        stationName="برش ورق"
        onSummaryChange={onSummaryChange}
      />,
    );

    const card = await screen.findByTestId("history-order-card-69C001");
    expect(card.textContent).toContain("آقای رضایی");
    expect(card.textContent).toContain("دیواره چپ کابینت");
    expect(card.textContent).toContain("69C001-001");
    expect(card.textContent).toContain("علی برشکار");
    expect(card.textContent).toContain("لب‌پریدگی در برش");

    expect(onSummaryChange).toHaveBeenCalledWith(sampleSawHistory.summary);
  });

  it("switches to chronological events view and sends status/search filters to API", async () => {
    mocks.getStationHistory.mockResolvedValue(sampleSawHistory);

    renderWithQuery(<StationHistoryPanel stationCode="SAW" stationName="برش ورق" />);

    await screen.findByTestId("history-order-card-69C001");

    // تغییر به نمای ریز رویدادها
    fireEvent.click(screen.getByRole("tab", { name: /ریز رویدادها/ }));
    const eventsList = await screen.findByTestId("station-history-events-list");
    expect(eventsList.textContent).toContain("دیواره چپ کابینت");
    expect(eventsList.textContent).toContain("تحویل از برش ورق به نوار لبه");

    // فیلتر فقط ایراد / برگشتی
    fireEvent.click(screen.getByRole("button", { name: /ایراد \/ برگشتی/ }));
    await waitFor(() => {
      expect(mocks.getStationHistory).toHaveBeenCalledWith(
        "SAW",
        expect.objectContaining({ status: "DEFECT" }),
      );
    });

    // جستجو
    const searchInput = screen.getByLabelText("جستجو در تاریخچه ایستگاه");
    fireEvent.change(searchInput, { target: { value: "69C001" } });
    await waitFor(() => {
      expect(mocks.getStationHistory).toHaveBeenCalledWith(
        "SAW",
        expect.objectContaining({ q: "69C001" }),
      );
    });
  });

  it("renders empty state cleanly when no orders passed through the station", async () => {
    mocks.getStationHistory.mockResolvedValue({
      stationCode: "CNC",
      stationLabel: "سی‌ان‌سی و ابزار",
      station: null,
      summary: {
        totalOrders: 0,
        completedOrders: 0,
        partialOrders: 0,
        totalPassedPieces: 0,
        todayOrders: 0,
        todayPieces: 0,
        defectEventsCount: 0,
        scanEventsCount: 0,
        totalEvents: 0,
      },
      orders: [],
      events: [],
    });

    renderWithQuery(<StationHistoryPanel stationCode="CNC" stationName="سی‌ان‌سی و ابزار" />);

    expect(
      await screen.findByText(/هنوز سفارشی از ایستگاه سی‌ان‌سی و ابزار عبور نکرده است/),
    ).toBeTruthy();
  });
});
