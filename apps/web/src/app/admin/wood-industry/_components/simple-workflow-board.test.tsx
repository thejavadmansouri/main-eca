import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const apiMocks = vi.hoisted(() => ({
  getShopfloorMatrix: vi.fn(),
  getPendingReleaseOrders: vi.fn().mockResolvedValue([]),
  getWoodWorkstations: vi.fn().mockResolvedValue([]),
  confirmOrder: vi.fn(),
  getComprehensiveProductionMatrix: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    ...apiMocks,
  };
});

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector?: (s: { user: { role: string } }) => unknown) => {
    const state = { user: { role: "ADMIN" } };
    return typeof selector === "function" ? selector(state) : state;
  },
}));

import { SimpleWorkflowBoard } from "./simple-workflow-board";

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("SimpleWorkflowBoard (15-station & additive fields)", () => {
  it("supports all 15 stations including LOAD/VENEER_PRESS/GLUE/GLASS, additive piece counts, and QC_READY filter", async () => {
    apiMocks.getShopfloorMatrix.mockResolvedValue({
      workstations: [
        { id: "ws-1", code: "SAW", name: "برش ورق", sortOrder: 1, isActive: true, hourlyRate: 0, capacityMinutesPerDay: 480, status: "IDLE", location: null, createdAt: "" },
        { id: "ws-2", code: "LOAD", name: "بارگیری و ارسال", sortOrder: 14, isActive: true, hourlyRate: 0, capacityMinutesPerDay: 480, status: "IDLE", location: null, createdAt: "" },
      ],
      totalActiveOrders: 2,
      matrix: [
        {
          orderId: "ord-load",
          orderCode: "WOOD-1405-1001",
          customerName: "کارفرمای بارگیری",
          projectTitle: "کابینت آماده ارسال",
          progressPercent: 85,
          currentStage: "QC_PACK",
          earliestActiveStation: "LOAD",
          piecesTotal: 20,
          piecesDone: 17,
          stationPieceCounts: { LOAD: 3, QC_PACK: 17 },
          priority: 1,
          totalParts: 20,
          stationStatuses: [
            { stationCode: "QC_PACK", stationName: "بسته‌بندی", inRoute: true, isCurrent: false, isCompleted: true, isPending: false },
            { stationCode: "LOAD", stationName: "بارگیری", inRoute: true, isCurrent: true, isCompleted: false, isPending: false },
          ],
        },
        {
          orderId: "ord-veneer",
          orderCode: "WOOD-1405-1002",
          customerName: "کارفرمای روکش",
          projectTitle: "درب روکش چوب",
          progressPercent: 25,
          currentStage: "VENEER_PRESS",
          earliestActiveStation: "VENEER_PRESS",
          piecesTotal: 12,
          piecesDone: 3,
          stationPieceCounts: { VENEER_PRESS: 9 },
          priority: 1,
          totalParts: 12,
          stationStatuses: [
            { stationCode: "SAW", stationName: "برش", inRoute: true, isCurrent: false, isCompleted: true, isPending: false },
            { stationCode: "VENEER_PRESS", stationName: "پرس روکش", inRoute: true, isCurrent: true, isCompleted: false, isPending: false },
          ],
        },
      ],
    });

    renderWithClient(
      <SimpleWorkflowBoard onOpenDossier={vi.fn()} onOpenTreeMap={vi.fn()} />,
    );

    expect(await screen.findByText("WOOD-1405-1001")).toBeTruthy();
    expect(screen.getByText("۱۷ از ۲۰ قطعه")).toBeTruthy();
    expect(screen.getByText("۳ از ۱۲ قطعه")).toBeTruthy();
    expect(screen.getAllByText("بارگیری و ارسال").length).toBeGreaterThan(0);
    expect(screen.getAllByText("پرس روکش").length).toBeGreaterThan(0);

    // Raw English station codes must never be shown to the user
    expect(screen.queryByText(/\bQC_PACK\b/)).toBeNull();
    expect(screen.queryByText(/\bVENEER_PRESS\b/)).toBeNull();

    // QC_READY filter includes LOAD orders and excludes VENEER_PRESS
    const statusFilter = screen.getByLabelText("فیلتر وضعیت کارتابل");
    fireEvent.change(statusFilter, { target: { value: "QC_READY" } });
    expect(screen.getByText("WOOD-1405-1001")).toBeTruthy();
    expect(screen.queryByText("WOOD-1405-1002")).toBeNull();

    // Reset filter and switch to columns view -> all 15 stations including GLUE and GLASS exist
    fireEvent.change(statusFilter, { target: { value: "ALL" } });
    fireEvent.click(screen.getByTitle("نمای ستونی ایستگاه‌ها"));
    expect((await screen.findAllByText("چسب وکیوم")).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("شیشه و آلومینیوم").length).toBeGreaterThanOrEqual(2);
  });
});
