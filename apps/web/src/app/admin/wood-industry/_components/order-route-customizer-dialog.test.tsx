import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const apiMocks = vi.hoisted(() => ({
  getWoodWorkstations: vi.fn(),
  updateOrderCustomRoute: vi.fn(),
  getCuttingList: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/api", () => apiMocks);
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import { OrderRouteCustomizerDialog } from "./order-route-customizer-dialog";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("OrderRouteCustomizerDialog (empty customRoute + loading workstations)", () => {
  it("renders a visible loading state while workstations load and never renders blank when customRoute is empty", async () => {
    let resolveStations: (value: unknown[]) => void = () => {};
    apiMocks.getWoodWorkstations.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveStations = resolve;
        }),
    );

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const order = {
      id: "ord-1",
      code: "WO-1405-101",
      customerName: "مشتری نمونه",
      customRoute: [],
    } as any;

    render(
      <QueryClientProvider client={client}>
        <OrderRouteCustomizerDialog open onOpenChange={() => {}} order={order} />
      </QueryClientProvider>,
    );

    expect(
      screen.getByText(/در حال دریافت لیست ایستگاه‌های کارگاه و ساخت مسیر پیش‌فرض/),
    ).toBeTruthy();

    resolveStations([
      { id: "ws-1", code: "SAW", name: "برش پنل", sortOrder: 1, isActive: true },
      { id: "ws-2", code: "CNC", name: "سی‌ان‌سی", sortOrder: 2, isActive: true },
    ]);

    await waitFor(() => {
      expect(screen.getByText("برش پنل")).toBeTruthy();
      expect(screen.getByText("سی‌ان‌سی")).toBeTruthy();
    });
  });
});
