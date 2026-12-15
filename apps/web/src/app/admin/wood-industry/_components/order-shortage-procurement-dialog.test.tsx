import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const apiMocks = vi.hoisted(() => ({
  getOrderShortageProcurement: vi.fn(),
  procureOrderShortages: vi.fn(),
  getWarehouses: vi.fn().mockResolvedValue([
    { id: "wh-1", name: "انبار مرکزی ورق", code: "WH-MAIN", isActive: true },
  ]),
  authorizeProductionRelease: vi.fn(),
}));

const toastMock = vi.hoisted(() => vi.fn());
const authState = vi.hoisted(() => ({
  user: { id: "u-1", username: "admin", fullName: "مدیر کارگاه", role: "ADMIN" as string },
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    ...apiMocks,
  };
});

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: toastMock }),
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector?: (s: typeof authState) => unknown) =>
    typeof selector === "function" ? selector(authState) : authState,
}));

import { OrderShortageProcurementDialog } from "./order-shortage-procurement-dialog";
import { OrderStageReleaseDialog } from "./order-stage-release-dialog";
import type { WoodProductionOrderSummary } from "@/lib/types";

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

const SAMPLE_SHORTAGE_SUMMARY = {
  orderId: "ord-short-1",
  orderCode: "WOOD-1405-0042",
  customerName: "مهندس کاظمی",
  status: "DRAFT",
  intakeStage: "CONFIRMED",
  defaultWarehouseId: "wh-1",
  warehouses: [
    { id: "wh-1", name: "انبار مرکزی ورق", code: "WH-1", isActive: true },
    { id: "wh-2", name: "انبار یراق و نوار", code: "WH-2", isActive: true },
  ],
  hasShortage: true,
  shortageCount: 1,
  unmappedCount: 1,
  canReleaseNow: false,
  items: [
    {
      key: "prod-mdf-16",
      productId: "prod-mdf-16",
      sku: "MDF-W16",
      materialName: "ام‌دی‌اف سفید ۱۶ میل",
      unit: "ورق",
      requiredQty: 8,
      issuedQty: 0,
      currentStockQty: 5,
      shortageQty: 3,
      status: "SHORTAGE" as const,
      warehouseBreakdown: [{ warehouseName: "انبار مرکزی ورق", qty: 5 }],
    },
    {
      key: "unmapped-pvc",
      productId: null,
      materialName: "نوار لبه ۲ میل طوسی خاص",
      unit: "متر",
      requiredQty: 40,
      issuedQty: 0,
      currentStockQty: 0,
      shortageQty: 40,
      status: "UNMAPPED" as const,
      warehouseBreakdown: [],
    },
    {
      key: "prod-fiber-3",
      productId: "prod-fiber-3",
      sku: "FIB-3",
      materialName: "فیبر پشت ۳ میل",
      unit: "ورق",
      requiredQty: 2,
      issuedQty: 0,
      currentStockQty: 10,
      shortageQty: 0,
      status: "OK" as const,
      warehouseBreakdown: [{ warehouseName: "انبار مرکزی ورق", qty: 10 }],
    },
  ],
};

describe("OrderShortageProcurementDialog", () => {
  it("renders all order materials with pre-filled shortage quantities, receives stock (autoRelease: false), and refreshes live quantities to 0 shortage", async () => {
    const resolvedSummary = {
      ...SAMPLE_SHORTAGE_SUMMARY,
      hasShortage: false,
      shortageCount: 0,
      unmappedCount: 0,
      canReleaseNow: true,
      items: SAMPLE_SHORTAGE_SUMMARY.items.map((m) => ({
        ...m,
        productId: m.productId || "prod-auto-created",
        currentStockQty: m.requiredQty,
        shortageQty: 0,
        status: "OK" as const,
      })),
    };

    apiMocks.getOrderShortageProcurement
      .mockResolvedValueOnce(SAMPLE_SHORTAGE_SUMMARY)
      .mockResolvedValue(resolvedSummary);

    apiMocks.procureOrderShortages.mockResolvedValue({
      success: true,
      receivedCount: 2,
      released: false,
    });

    const onOpenChange = vi.fn();
    renderWithClient(
      <OrderShortageProcurementDialog
        open
        onOpenChange={onOpenChange}
        orderId="ord-short-1"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("ام‌دی‌اف سفید ۱۶ میل")).toBeTruthy();
      expect(screen.getByText("نوار لبه ۲ میل طوسی خاص")).toBeTruthy();
      expect(screen.getByText("فیبر پشت ۳ میل")).toBeTruthy();
    });

    expect(screen.getByText("کالا ثبت‌نشده — ساخت خودکار")).toBeTruthy();
    expect(screen.getByText("✓ کافی")).toBeTruthy();

    // Verify pre-filled shortage inputs
    const mdfInput = screen.getByLabelText("مقدار ورود ام‌دی‌اف سفید ۱۶ میل") as HTMLInputElement;
    const pvcInput = screen.getByLabelText("مقدار ورود نوار لبه ۲ میل طوسی خاص") as HTMLInputElement;
    const fiberInput = screen.getByLabelText("مقدار ورود فیبر پشت ۳ میل") as HTMLInputElement;
    expect(mdfInput.value).toBe("3");
    expect(pvcInput.value).toBe("40");
    expect(fiberInput.value).toBe("0");

    // Change MDF receive quantity from 3 to 4
    fireEvent.change(mdfInput, { target: { value: "4" } });

    // Submit receive-only action
    fireEvent.click(screen.getByRole("button", { name: /ثبت ورود به انبار و رفع کسری/ }));

    await waitFor(() => {
      expect(apiMocks.procureOrderShortages).toHaveBeenCalledWith("ord-short-1", {
        warehouseId: "wh-1",
        autoRelease: false,
        items: [
          {
            productId: "prod-mdf-16",
            materialName: "ام‌دی‌اف سفید ۱۶ میل",
            quantity: 4,
            unit: "ورق",
          },
          {
            materialName: "نوار لبه ۲ میل طوسی خاص",
            quantity: 40,
            unit: "متر",
          },
        ],
      });
    });

    // Dialog refreshes live quantities to 0 shortage and remains open
    await waitFor(() => {
      expect(screen.getAllByText(/۰ کسری ✓/).length).toBeGreaterThan(0);
    });
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("supports 1-click receive and autoRelease for DRAFT orders", async () => {
    apiMocks.getOrderShortageProcurement.mockResolvedValue(SAMPLE_SHORTAGE_SUMMARY);
    apiMocks.procureOrderShortages.mockResolvedValue({
      success: true,
      receivedCount: 2,
      released: true,
    });

    const onOpenChange = vi.fn();
    const onSuccess = vi.fn();

    renderWithClient(
      <OrderShortageProcurementDialog
        open
        onOpenChange={onOpenChange}
        orderId="ord-short-1"
        onSuccess={onSuccess}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("ام‌دی‌اف سفید ۱۶ میل")).toBeTruthy();
    });

    const releaseBtn = screen.getByRole("button", {
      name: /ثبت ورود به انبار و ارسال به خط تولید/,
    });
    fireEvent.click(releaseBtn);

    await waitFor(() => {
      expect(apiMocks.procureOrderShortages).toHaveBeenCalledWith(
        "ord-short-1",
        expect.objectContaining({
          warehouseId: "wh-1",
          autoRelease: true,
        }),
      );
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  it("surfaces red shortage alert inside OrderStageReleaseDialog and opens procurement dialog in 1 click", async () => {
    apiMocks.getOrderShortageProcurement.mockResolvedValue(SAMPLE_SHORTAGE_SUMMARY);

    const draftOrder: WoodProductionOrderSummary = {
      id: "ord-short-1",
      code: "WOOD-1405-0042",
      customerName: "مهندس کاظمی",
      projectTitle: "آشپزخانه مدرن",
      currentStage: "SAW",
      progressPercent: 0,
      status: "DRAFT",
      intakeStage: "CONFIRMED",
      customRoute: ["SAW", "EDGE", "ASSM", "QC_PACK"],
      createdAt: "2026-01-01T00:00:00.000Z",
    };

    renderWithClient(
      <OrderStageReleaseDialog
        open
        onOpenChange={vi.fn()}
        order={draftOrder}
        onOpenRouteCustomizer={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /باز کردن صفحه تأمین کسری و ورود به انبار/ }),
      ).toBeTruthy();
    });

    fireEvent.click(
      screen.getByRole("button", { name: /باز کردن صفحه تأمین کسری و ورود به انبار/ }),
    );

    await waitFor(() => {
      expect(screen.getByText("تأمین کسری مواد اولیه و ورود به انبار")).toBeTruthy();
    });
  });

  it("selects defaultWarehouseId from getOrderShortageProcurement even when fallback warehouses resolve first, and falls back when absent", async () => {
    apiMocks.getWarehouses.mockResolvedValueOnce([
      { id: "wh-1", name: "انبار مرکزی ورق", code: "WH-1", isActive: true },
      { id: "wh-2", name: "انبار یراق و نوار", code: "WH-2", isActive: true },
    ]);

    let resolveProcurement!: (val: typeof SAMPLE_SHORTAGE_SUMMARY) => void;
    apiMocks.getOrderShortageProcurement.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveProcurement = resolve;
        }),
    );

    renderWithClient(
      <OrderShortageProcurementDialog
        open
        onOpenChange={vi.fn()}
        orderId="ord-short-wh2"
      />,
    );

    const select = (await screen.findByLabelText("انبار مقصد ورود کالا")) as HTMLSelectElement;
    await waitFor(() => {
      expect(select.value).toBe("wh-1");
    });

    resolveProcurement({
      ...SAMPLE_SHORTAGE_SUMMARY,
      orderId: "ord-short-wh2",
      defaultWarehouseId: "wh-2",
    });

    await waitFor(() => {
      expect(select.value).toBe("wh-2");
    });
  });

  it("falls back to the first warehouse when defaultWarehouseId is absent", async () => {
    apiMocks.getOrderShortageProcurement.mockResolvedValueOnce({
      ...SAMPLE_SHORTAGE_SUMMARY,
      defaultWarehouseId: null,
    });

    renderWithClient(
      <OrderShortageProcurementDialog
        open
        onOpenChange={vi.fn()}
        orderId="ord-short-no-default"
      />,
    );

    const select = (await screen.findByLabelText("انبار مقصد ورود کالا")) as HTMLSelectElement;
    await waitFor(() => {
      expect(select.value).toBe("wh-1");
    });
  });
});
