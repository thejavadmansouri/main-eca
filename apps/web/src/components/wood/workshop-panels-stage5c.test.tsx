import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { DefectDossierPanel } from "./defect-dossier-panel";
import { StationMemoryPanel } from "./station-memory-panel";
import { StationTabletView } from "./station-tablet/StationTabletView";

const mocks = vi.hoisted(() => ({
  getStationQueue: vi.fn(),
  getStationHistory: vi.fn(),
  getStationBatchReview: vi.fn(),
  getWoodWorkstations: vi.fn(),
  getOffcuts: vi.fn(),
  getOffcutSuggestions: vi.fn(),
  getActiveWorkSessions: vi.fn(),
  getStaffOptions: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));
vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector?: (s: any) => any) => {
    const state = {
      user: {
        id: "sup-1",
        username: "supervisor",
        fullName: "سرپرست کارگاه",
        role: "MANAGER",
        permissions: ["workshop:manage", "workshop:supervisor"],
      },
      hasRole: () => true,
    };
    return selector ? selector(state) : state;
  },
}));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("@/lib/api");
  return {
    ...actual,
    getStationQueue: mocks.getStationQueue,
    getStationHistory: mocks.getStationHistory,
    getStationBatchReview: mocks.getStationBatchReview,
    getWoodWorkstations: mocks.getWoodWorkstations,
    getOffcuts: mocks.getOffcuts,
    getOffcutSuggestions: mocks.getOffcutSuggestions,
    getActiveWorkSessions: mocks.getActiveWorkSessions,
    getStaffOptions: mocks.getStaffOptions,
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Stage 5C — Workshop Panels (STAB-51..54, STAB-64)", () => {
  it("STAB-51 & STAB-52: StationTabletView History tab passes availableOrders & availableUsers to DefectDossierPanel and StationMemoryPanel", async () => {
    mocks.getWoodWorkstations.mockResolvedValue([
      { id: "ws-saw", code: "SAW", name: "ایستگاه برش", isActive: true, assignedUserId: "sup-1" },
    ]);
    mocks.getStationQueue.mockResolvedValue({
      station: { id: "ws-saw", code: "SAW", name: "ایستگاه برش" },
      orders: [
        {
          id: "ord-live-1",
          code: "W-1405-001",
          projectTitle: "کابینت نیاوران",
          customerName: "مهندس رضایی",
          cuttingListItems: [],
        },
      ],
    });
    mocks.getStationHistory.mockResolvedValue({ stationCode: "SAW", items: [], total: 0, summary: null });
    mocks.getStaffOptions.mockResolvedValue([
      { id: "u-op-1", username: "ali", fullName: "علی برشکار", role: "STAFF" },
    ]);
    mocks.getOffcuts.mockResolvedValue([]);
    mocks.getActiveWorkSessions.mockResolvedValue([]);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <StationTabletView initialStationCode="SAW" initialTab="history" />
      </QueryClientProvider>,
    );

    // باز کردن فرم ثبت خرابی روی تبلت ایستگاه -> باید سفارش فعال به‌عنوان <select> باشد نه فقط ورودی UUID خام
    const reportBtn = await screen.findByRole("button", { name: /ثبت خرابی جدید|گزارش خرابی/ });
    fireEvent.click(reportBtn);
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/W-1405-001/)).toBeTruthy();

    // بستن و باز کردن ثبت تحویل شیفت -> انتخابگر همکار شیفت بعدی باید کاربر واقعی «علی برشکار» را داشته باشد
    fireEvent.click(within(dialog).getByRole("button", { name: "انصراف" }));
    const handoverBtn = await screen.findByRole("button", { name: /ثبت تحویل شیفت/ });
    fireEvent.click(handoverBtn);
    const hoDialog = await screen.findByRole("dialog");
    expect(await within(hoDialog).findByText(/علی برشکار/)).toBeTruthy();
  });

  it("STAB-53: StationMemoryPanel updates filter and re-queries when defaultStationCode prop changes", async () => {
    const onFetchHandovers = vi.fn().mockResolvedValue({ items: [], total: 0 });
    const onSearchMemory = vi.fn().mockResolvedValue({ items: [], total: 0, counts: {} });

    const { rerender } = render(
      <StationMemoryPanel
        defaultStationCode="CUTTING"
        onFetchHandovers={onFetchHandovers}
        onSearchMemory={onSearchMemory}
      />,
    );

    await waitFor(() => {
      expect(onSearchMemory).toHaveBeenCalledWith(expect.objectContaining({ stationCode: "CUTTING" }));
    });

    rerender(
      <StationMemoryPanel
        defaultStationCode="CNC"
        onFetchHandovers={onFetchHandovers}
        onSearchMemory={onSearchMemory}
      />,
    );

    await waitFor(() => {
      expect(onSearchMemory).toHaveBeenCalledWith(expect.objectContaining({ stationCode: "CNC" }));
    });
  });

  it("STAB-54: StationMemoryPanel & DefectDossierPanel preserve custom station codes outside the fixed 16-station registry", async () => {
    render(
      <div>
        <StationMemoryPanel
          defaultStationCode="CNC_LINE_2"
          onFetchHandovers={vi.fn().mockResolvedValue({ items: [], total: 0 })}
          onSearchMemory={vi.fn().mockResolvedValue({ items: [], total: 0, counts: {} })}
        />
        <DefectDossierPanel
          defaultDiscoveryStationCode="CNC_LINE_2"
          onFetchDefects={vi.fn().mockResolvedValue({ items: [], total: 0, summary: null })}
        />
      </div>,
    );

    const memoryStationSelect = (await screen.findByLabelText("فیلتر ایستگاه")) as HTMLSelectElement;
    expect(Array.from(memoryStationSelect.options).some((o) => o.value === "CNC_LINE_2")).toBe(true);
    expect(memoryStationSelect.value).toBe("CNC_LINE_2");

    // فرم ثبت خرابی هم باید کد سفارشی CNC_LINE_2 را نگه دارد
    fireEvent.click(screen.getAllByRole("button", { name: /ثبت گزارش خرابی جدید/ })[0]);
    const discoverySelect = (await screen.findByLabelText(/ایستگاه محل کشف عیب/)) as HTMLSelectElement;
    expect(Array.from(discoverySelect.options).some((o) => o.value === "CNC_LINE_2")).toBe(true);
    expect(discoverySelect.value).toBe("CNC_LINE_2");
  });

  it("STAB-64: DefectDossierPanel updates top summary counters immediately after reporting a defect", async () => {
    let callNum = 0;
    const onFetchDefects = vi.fn().mockImplementation(async () => {
      callNum += 1;
      if (callNum === 1) {
        return {
          items: [],
          total: 0,
          summary: {
            totalCost: 0,
            costCurrency: "RIAL",
            openCount: 0,
            confirmedAttributionCount: 0,
            noIndividualFaultCount: 0,
          },
        };
      }
      return {
        items: [
          {
            id: "def-1",
            dossierNumber: "DEF-1405-0001",
            productionOrderId: "ord-1",
            discoveryStationCode: "SAW",
            symptomCode: "SAW_CHIP",
            severity: "HIGH",
            status: "REPORTED",
            attributionStatus: "UNCONFIRMED",
            totalDefectCost: 500000,
            version: 1,
            createdAt: "2026-12-15T08:00:00.000Z",
          },
        ],
        total: 1,
        summary: {
          totalCost: 500000,
          costCurrency: "RIAL",
          openCount: 1,
          confirmedAttributionCount: 0,
          noIndividualFaultCount: 0,
        },
      };
    });
    const onReportDefect = vi.fn().mockResolvedValue({
      id: "def-1",
      dossierNumber: "DEF-1405-0001",
      productionOrderId: "ord-1",
      discoveryStationCode: "SAW",
      symptomCode: "SAW_CHIP",
      severity: "HIGH",
      status: "REPORTED",
      attributionStatus: "UNCONFIRMED",
      totalDefectCost: 500000,
      version: 1,
      createdAt: "2026-12-15T08:00:00.000Z",
    });

    render(
      <DefectDossierPanel
        availableOrders={[{ id: "ord-1", code: "W-100" }]}
        onFetchDefects={onFetchDefects}
        onReportDefect={onReportDefect}
      />,
    );

    const openKpiCard = (await screen.findByText("پرونده‌های باز")).closest("div")!.parentElement!;
    expect(openKpiCard.textContent).toContain("۰");

    fireEvent.click(screen.getAllByRole("button", { name: /ثبت گزارش خرابی جدید/ })[0]);
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/شرح/), {
      target: { value: "لب‌پریدگی لبه ورق" },
    });
    fireEvent.submit(within(dialog).getByTestId("report-defect-form"));

    await waitFor(() => {
      expect(onReportDefect).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByText("پرونده‌های باز").closest("div")!.parentElement!.textContent).toContain("۱");
    });
  });
});
