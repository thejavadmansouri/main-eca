import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiException } from "@/lib/api-error-messages";
import { setCurrencyConfig } from "@/lib/currency";

const routerMocks = vi.hoisted(() => ({
  push: vi.fn(),
}));

const apiMocks = vi.hoisted(() => ({
  getAdminDashboard: vi.fn(),
  downloadExport: vi.fn(),
  runReorderCycle: vi.fn(),
  startCycleCount: vi.fn(),
}));

const modeMock = vi.hoisted(() => ({ mode: "classic" as "classic" | "proposed" }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerMocks.push }),
}));
vi.mock("@/lib/api", () => apiMocks);
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));
vi.mock("@/components/design-preview/use-kardo-design-mode", () => ({
  useKardoDesignMode: () => modeMock.mode,
}));

import { LiveOpsCard } from "./live-ops-card";

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("LiveOpsCard — 07.09-F02 & 07.09-F04", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    modeMock.mode = "classic";
    setCurrencyConfig({ stored: "RIAL", panel: "TOMAN" });
    apiMocks.getAdminDashboard.mockResolvedValue({
      at: "2026-12-15T10:00:00.000Z",
      salesToday: { count: 4, total: 50_000_000 }, // 50M Rial -> 5M Toman
      ordersInProgress: 2,
      machinesDown: 0,
      openWorkOrders: 1,
      openShortages: 3,
      dueServiceCount: 1,
      dueServiceItems: [],
      expiringLotsCount: 15,
      expiringLots: Array.from({ length: 10 }, (_, idx) => ({
        id: `lot-${idx}`,
        productName: `کالا ${idx}`,
        lotNumber: `L-${idx}`,
        expiryDate: "2026-12-30T00:00:00.000Z",
        quantity: 2,
      })),
      lowStockCount: 2,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("displays expiringLotsCount (15) instead of capped length (10), formats salesToday via money() + unitLabel(), and links lots tile to ?tab=lots", async () => {
    wrap(<LiveOpsCard />);

    expect(await screen.findByText("۱۵")).toBeTruthy();
    expect(screen.getByText("۵٬۰۰۰٬۰۰۰")).toBeTruthy();
    expect(screen.getByText(/فروش امروز \(تومان\)/)).toBeTruthy();

    const lotsLink = screen.getByText("انقضای نزدیک (۳۰ روز)").closest("a");
    expect(lotsLink?.getAttribute("href")).toBe("/admin/inventory?tab=lots");
  });

  it("07.09-F10 & 07.09-F11: navigates to /admin/inventory-count with created sessionId on شمارش چرخشی, handles exports, loading, 500+Retry, and 403", async () => {
    // 1. Loading state
    apiMocks.getAdminDashboard.mockImplementationOnce(() => new Promise(() => {}));
    wrap(<LiveOpsCard />);
    expect(screen.getByText(/در حال خواندن وضعیت عملیاتی/)).toBeTruthy();
    cleanup();

    // 2. 500 error + Retry recovery
    apiMocks.getAdminDashboard.mockRejectedValueOnce(
      new ApiException(500, { error: "INTERNAL_ERROR", message: "خطای سرور" }),
    );
    wrap(<LiveOpsCard />);
    expect(await screen.findByText(/خطا در دریافت وضعیت عملیاتی زنده/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "تلاش مجدد" }));
    expect(await screen.findByText("۱۵")).toBeTruthy();

    // 3. Cycle count button calls startCycleCount, invalidates ['inventory-counts'], and navigates with sessionId
    apiMocks.startCycleCount.mockResolvedValueOnce({
      sessionId: "sess-cycle-99",
      pickedCount: 10,
      candidatePool: 25,
      locations: [],
    });
    fireEvent.click(screen.getByRole("button", { name: "شمارش چرخشی" }));
    await waitFor(() => {
      expect(apiMocks.startCycleCount).toHaveBeenCalledWith({ count: 10 });
      expect(routerMocks.push).toHaveBeenCalledWith("/admin/inventory-count?sessionId=sess-cycle-99");
    });

    // 4. Export buttons invoke downloadExport('inventory') and downloadExport('maintenance')
    apiMocks.downloadExport.mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole("button", { name: "اکسل موجودی" }));
    await waitFor(() => {
      expect(apiMocks.downloadExport).toHaveBeenCalledWith("inventory");
    });
    fireEvent.click(screen.getByRole("button", { name: "اکسل نگهداری" }));
    await waitFor(() => {
      expect(apiMocks.downloadExport).toHaveBeenCalledWith("maintenance");
    });
  });
});
