import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import InvoicesPage from "./page";
import { useAuthStore } from "@/lib/auth-store";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/admin/invoices",
}));

const apiMocks = vi.hoisted(() => ({
  getInvoices: vi.fn(),
  getCrmLeads: vi.fn().mockResolvedValue([]),
  getProductionOrders: vi.fn().mockResolvedValue([]),
  getCustomer: vi.fn(),
  getInvoiceStory: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getInvoices: apiMocks.getInvoices,
  getCrmLeads: apiMocks.getCrmLeads,
  getProductionOrders: apiMocks.getProductionOrders,
  getCustomer: apiMocks.getCustomer,
  getInvoiceStory: apiMocks.getInvoiceStory,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  useAuthStore.getState().logout();
});

describe("InvoicesPage — 02.05-F08", () => {
  it("کلیک دکمه «امروز» پس از رفتن به صفحه ۲، شماره صفحه را به ۱ برمی‌گرداند", async () => {
    useAuthStore.getState().setAuth("tok", {
      id: "u1",
      username: "mgr",
      fullName: "مدیر",
      role: "MANAGER",
    } as any);

    apiMocks.getInvoices.mockImplementation(async (params: any) => ({
      data: [
        {
          id: `inv-p${params.page}`,
          number: 1000 + params.page,
          subtotal: 100_000,
          discount: 0,
          total: 100_000,
          paidAmount: 100_000,
          dueAmount: 0,
          status: "CONFIRMED",
          createdAt: "2026-12-10T10:00:00.000Z",
          customer: null,
          user: { id: "u1", fullName: "مدیر" },
          payments: [],
          lines: [],
        },
      ],
      meta: { total: 60, page: params.page, pageSize: 30, pageCount: 2 },
    }));

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <InvoicesPage />
      </QueryClientProvider>,
    );

    await waitFor(() =>
      expect(apiMocks.getInvoices).toHaveBeenCalledWith(
        expect.objectContaining({ page: 1 }),
      ),
    );

    // رفتن به صفحه ۲
    const page2Link = await screen.findByText("۲");
    fireEvent.click(page2Link);
    await waitFor(() =>
      expect(apiMocks.getInvoices).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2 }),
      ),
    );

    // کلیک دکمه «امروز» → باید با page: 1 درخواست جدید بزند
    fireEvent.click(screen.getByRole("button", { name: "امروز" }));
    await waitFor(() => {
      const lastCall =
        apiMocks.getInvoices.mock.calls[
          apiMocks.getInvoices.mock.calls.length - 1
        ][0];
      expect(lastCall.page).toBe(1);
      expect(lastCall.from).toBeTruthy();
      expect(lastCall.to).toBeTruthy();
    });
  });
});
