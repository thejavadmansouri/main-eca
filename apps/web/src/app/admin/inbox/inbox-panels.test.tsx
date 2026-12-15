import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { InboundPanel } from "./inbound-panel";
import { WorkTasksPanel } from "./work-tasks-panel";

const api = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  getWorkTasks: vi.fn(),
  getWorkTask: vi.fn(),
  createWorkTask: vi.fn(),
  updateWorkTask: vi.fn(),
  deleteWorkTask: vi.fn(),
  cancelWorkTask: vi.fn(),
  reassignWorkTask: vi.fn(),
  updateWorkTaskPriority: vi.fn(),
  syncWorkTaskMutations: vi.fn(),
  getWorkers: vi.fn(),
  getWarehouses: vi.fn(),
  getLocations: vi.fn(),
  getInboundReceipts: vi.fn(),
  verifyInboundReceipt: vi.fn(),
  createInboundReceipt: vi.fn(),
  updateInboundReceipt: vi.fn(),
  deleteInboundReceipt: vi.fn(),
  adjustInboundReceiptQuantity: vi.fn(),
}));

vi.mock("@/lib/api", () => api);
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));
vi.mock("@/components/product-search-select", () => ({
  ProductSearchSelect: () => <div data-testid="product-search" />,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Inbox Panels (WorkTasksPanel & InboundPanel)", () => {
  it("renders InboundPanel with RTL ps-8 search input and active toggle switch", async () => {
    api.getWarehouses.mockResolvedValue([{ id: "w1", name: "انبار مرکزی", code: "WH-01" }]);
    api.getInboundReceipts.mockResolvedValue([
      {
        id: "grn-1",
        receiptNumber: "GRN-1405-0001",
        supplierName: "چوب آسیا",
        warehouseId: "w1",
        status: "PENDING_VERIFICATION",
        itemCount: 12,
        itemsJson: [{ name: "ام‌دی‌اف", quantity: 12 }],
        createdAt: new Date().toISOString(),
      },
    ]);
    api.adjustInboundReceiptQuantity.mockResolvedValue({
      id: "grn-1",
      status: "VERIFIED",
      itemCount: 12,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <InboundPanel embedded />
      </QueryClientProvider>,
    );

    const searchInput = await screen.findByPlaceholderText(
      "جستجو در شماره رسید، تأمین‌کننده، بارنامه...",
    );
    expect(searchInput.className).toContain("ps-8");

    const toggle = await screen.findByRole("switch", {
      name: "تغییر وضعیت فعال بودن رسید GRN-1405-0001",
    });
    fireEvent.click(toggle);

    await waitFor(() =>
      expect(api.adjustInboundReceiptQuantity).toHaveBeenCalledWith("grn-1", {
        active: true,
      }),
    );
  });

  it("renders WorkTasksPanel with RTL ps-8 search input and table view toggle", async () => {
    api.getWorkTasks.mockResolvedValue([
      {
        id: "t1",
        status: "PENDING",
        kind: "PICK",
        priority: "NORMAL",
        warehouseId: "w1",
        doneItems: 0,
        totalItems: 2,
        note: "برداشت ورق",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]);
    api.getWorkers.mockResolvedValue([]);
    api.getWarehouses.mockResolvedValue([{ id: "w1", name: "انبار مرکزی", code: "WH-01" }]);
    api.getLocations.mockResolvedValue([]);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <WorkTasksPanel embedded />
      </QueryClientProvider>,
    );

    const searchInput = await screen.findByPlaceholderText(
      "جستجو در کد، یادداشت، کارگر یا شماره سند...",
    );
    expect(searchInput.className).toContain("ps-8");

    const tableBtn = screen.getByTitle("نمای جدولی");
    fireEvent.click(tableBtn);
    expect(await screen.findByText("برداشت ورق")).toBeDefined();
  });
});
