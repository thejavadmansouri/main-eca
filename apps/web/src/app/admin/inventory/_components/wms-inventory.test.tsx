import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { WmsStockTable } from "./wms-stock-table";
import { WmsQuickOperations } from "./wms-quick-operations";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const api = vi.hoisted(() => ({
  getCurrentStock: vi.fn(),
  getInventoryValuationSummary: vi.fn(),
  getWarehouses: vi.fn(),
  getLocations: vi.fn(),
  getCategories: vi.fn(),
  searchProducts: vi.fn(),
  stockIn: vi.fn(),
  stockOut: vi.fn(),
  adjustStock: vi.fn(),
  resolveForSale: vi.fn(),
  scanProduct: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getCurrentStock: api.getCurrentStock,
  getInventoryValuationSummary: api.getInventoryValuationSummary,
  getWarehouses: api.getWarehouses,
  getLocations: api.getLocations,
  getCategories: api.getCategories,
  searchProducts: api.searchProducts,
  stockIn: api.stockIn,
  stockOut: api.stockOut,
  adjustStock: api.adjustStock,
  resolveForSale: api.resolveForSale,
  scanProduct: api.scanProduct,
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: { hasRole: (...r: string[]) => boolean }) => unknown) =>
    selector({ hasRole: () => true }),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderWithQuery(node: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

describe("M6 Inventory UI — Kardex click-through & Direct Warehouse Entry", () => {
  it("opens Kardex directly when clicking any product name in WmsStockTable", async () => {
    api.getInventoryValuationSummary.mockResolvedValue({
      totalPositions: 1,
      totalQuantity: 24,
      uniqueProductCount: 1,
      lowStockCount: 0,
      warehouses: [{ id: "w1", name: "انبار مرکزی", code: "W1", totalLocations: 2, totalQuantity: 24 }],
    });
    api.getWarehouses.mockResolvedValue([{ id: "w1", name: "انبار مرکزی", code: "W1" }]);
    api.getCurrentStock.mockResolvedValue({
      data: [
        {
          id: "inv-1",
          productId: "prod-mdf-6",
          locationId: "loc-1",
          quantity: 24,
          product: {
            id: "prod-mdf-6",
            name: "ورق MDF مغز سبز ۶ میل",
            sku: "MDF-6",
            unit: "ورق",
            minStock: 5,
            prices: [{ salePrice: 1200000 }],
          },
          location: {
            id: "loc-1",
            name: "قفسه A1",
            code: "W1-A1",
            warehouseId: "w1",
            warehouse: { id: "w1", name: "انبار مرکزی", code: "W1" },
          },
        },
      ],
      meta: { total: 1, page: 1, limit: 25, totalPages: 1, totalQuantity: 24 },
    });

    const onOpenKardex = vi.fn();
    renderWithQuery(<WmsStockTable onOpenKardex={onOpenKardex} />);

    const productBtn = await screen.findByRole("button", {
      name: /ورق MDF مغز سبز ۶ میل/,
    });
    fireEvent.click(productBtn);

    expect(onOpenKardex).toHaveBeenCalledWith("prod-mdf-6");
  });

  it("renders clickable warehouse cards, uses 'ورودی انبار / ثبت موجودی انبار', and submits stock-in without price with default عمومی category", async () => {
    api.getWarehouses.mockResolvedValue([
      { id: "w1", name: "انبار ورق", code: "W1", locationCount: 1 },
      { id: "w2", name: "انبار یراق", code: "W2", locationCount: 1 },
    ]);
    api.getLocations.mockResolvedValue([
      { id: "loc-w1", name: "قفسه ورق ۱", code: "W1-01", typeId: "t1", warehouseId: "w1" },
      { id: "loc-w2", name: "قفسه یراق ۱", code: "W2-01", typeId: "t2", warehouseId: "w2" },
    ]);
    api.getCategories.mockResolvedValue([
      { id: "cat-gen", name: "عمومی", code: "GENERAL" },
      { id: "cat-mdf", name: "ورق و چوب", code: "WOOD" },
    ]);
    api.searchProducts.mockResolvedValue([
      { id: "p-99", name: "چسب چوب ۱ کیلویی", sku: "GL-1", categoryId: null },
    ]);
    api.stockIn.mockResolvedValue({ ok: true });

    renderWithQuery(<WmsQuickOperations canManage />);

    // عنوان و برچسب جدید
    expect(await screen.findByText(/ورودی انبار \/ ثبت موجودی انبار و عملیات مستقیم/)).toBeTruthy();

    // کلیک روی کارت انبار دوم (انبار یراق)
    const whCardBtn = await screen.findByRole("button", { name: /انبار یراق/ });
    fireEvent.click(whCardBtn);

    // انتخاب کالا از ProductSearchSelect
    fireEvent.click(screen.getByText("جستجو و انتخاب کالا..."));
    const item = await screen.findByText("چسب چوب ۱ کیلویی");
    fireEvent.click(item);

    // تعداد + روشن کردن ثبت بدون قیمت
    const qtyInput = screen.getByLabelText(/تعداد/);
    fireEvent.change(qtyInput, { target: { value: "12" } });

    const noPriceSwitch = screen.getByRole("switch");
    fireEvent.click(noPriceSwitch);

    const submitBtn = screen.getByRole("button", {
      name: /ثبت ورود و به‌روزرسانی کاردکس/,
    });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(api.stockIn).toHaveBeenCalledWith(
        expect.objectContaining({
          productId: "p-99",
          locationId: "loc-w2",
          quantity: 12,
          withoutPrice: true,
          categoryId: "cat-gen",
        }),
      );
    });
  });
});
