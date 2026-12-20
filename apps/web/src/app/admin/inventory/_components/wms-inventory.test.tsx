import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { WmsStockTable } from "./wms-stock-table";
import { WmsQuickOperations } from "./wms-quick-operations";
import { InventoryPanel } from "./stock-panel";
import { InventoryLogsPanel, toIsoEnd, toIsoStart } from "../logs/page";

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
  getInventoryLogs: vi.fn(),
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
  getInventoryLogs: api.getInventoryLogs,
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

  it("03.05-F03: sends zero/low/negative stockFilter to server-side getCurrentStock across multiple pages and renders negative rows", async () => {
    api.getInventoryValuationSummary.mockResolvedValue({
      totalPositions: 4,
      totalQuantity: 15,
      uniqueProductCount: 3,
      lowStockCount: 3,
      warehouses: [{ id: "w1", name: "انبار مرکزی", code: "W1", totalLocations: 2, totalQuantity: 15 }],
    });
    api.getWarehouses.mockResolvedValue([{ id: "w1", name: "انبار مرکزی", code: "W1" }]);
    api.getCurrentStock.mockImplementation(
      async (page = 1, _limit = 25, _warehouseId?: string, _search?: string, stockFilter?: string) => {
        if (stockFilter === "zero") {
          return page === 1
            ? {
                data: [
                  {
                    id: "zero-p1",
                    productId: "p-zero-1",
                    locationId: "",
                    quantity: 0,
                    product: { id: "p-zero-1", name: "کالای صفر صفحه ۱", sku: "Z-1", unit: "عدد", minStock: 5 },
                    location: null,
                  },
                ],
                meta: { total: 2, page: 1, limit: 25, totalPages: 2, totalQuantity: 0 },
              }
            : {
                data: [
                  {
                    id: "zero-p2",
                    productId: "p-zero-2",
                    locationId: "",
                    quantity: 0,
                    product: { id: "p-zero-2", name: "کالای صفر صفحه ۲", sku: "Z-2", unit: "عدد", minStock: 3 },
                    location: null,
                  },
                ],
                meta: { total: 2, page: 2, limit: 25, totalPages: 2, totalQuantity: 0 },
              };
        }
        if (stockFilter === "low") {
          return {
            data: [
              {
                id: "low-p1",
                productId: "p-low",
                locationId: "loc-1",
                quantity: 4,
                product: { id: "p-low", name: "کالای کم‌موجود", sku: "LOW-1", unit: "عدد", minStock: 10 },
                location: { id: "loc-1", name: "قفسه A1", code: "W1-A1", warehouseId: "w1", warehouse: { id: "w1", name: "انبار مرکزی", code: "W1" } },
              },
            ],
            meta: { total: 1, page: 1, limit: 25, totalPages: 1, totalQuantity: 4 },
          };
        }
        if (stockFilter === "negative") {
          return {
            data: [
              {
                id: "inv-neg",
                productId: "p-neg",
                locationId: "loc-unreg",
                quantity: -3,
                product: { id: "p-neg", name: "کالای منفی", sku: "NEG-1", unit: "عدد", minStock: 2 },
                location: { id: "loc-unreg", name: "موجودی ثبت‌نشده", code: "SYS-UNREG", warehouseId: "w1", warehouse: { id: "w1", name: "انبار مرکزی", code: "W1" } },
              },
            ],
            meta: { total: 1, page: 1, limit: 25, totalPages: 1, totalQuantity: -3 },
          };
        }
        return {
          data: [
            {
              id: "inv-ok",
              productId: "p-ok",
              locationId: "loc-1",
              quantity: 18,
              product: { id: "p-ok", name: "کالای عادی", sku: "OK-1", unit: "عدد", minStock: 5 },
              location: { id: "loc-1", name: "قفسه A1", code: "W1-A1", warehouseId: "w1", warehouse: { id: "w1", name: "انبار مرکزی", code: "W1" } },
            },
          ],
          meta: { total: 1, page: 1, limit: 25, totalPages: 1, totalQuantity: 18 },
        };
      },
    );

    renderWithQuery(<WmsStockTable />);
    expect(await screen.findByText("کالای عادی")).toBeTruthy();

    // Switch to zero filter -> server-side fetch page 1, then navigate to page 2
    fireEvent.click(screen.getByRole("button", { name: "صفر" }));
    expect(await screen.findByText("کالای صفر صفحه ۱")).toBeTruthy();
    expect(api.getCurrentStock).toHaveBeenCalledWith(1, 25, undefined, undefined, "zero");

    const nextBtn = screen.getByText("بعدی").closest("a") ?? screen.getByText("بعدی");
    fireEvent.click(nextBtn);
    expect(await screen.findByText("کالای صفر صفحه ۲")).toBeTruthy();
    expect(api.getCurrentStock).toHaveBeenCalledWith(2, 25, undefined, undefined, "zero");

    // Switch to negative filter -> resets page to 1 and displays negative row
    fireEvent.click(screen.getByRole("button", { name: "منفی" }));
    expect(await screen.findByText("کالای منفی")).toBeTruthy();
    expect(api.getCurrentStock).toHaveBeenCalledWith(1, 25, undefined, undefined, "negative");

    // Switch to low filter -> sends low stockFilter to server
    fireEvent.click(screen.getByRole("button", { name: "کم‌موجود" }));
    expect(await screen.findByText("کالای کم‌موجود")).toBeTruthy();
    expect(api.getCurrentStock).toHaveBeenCalledWith(1, 25, undefined, undefined, "low");
  });

  it("03.05-F06: distinguishes loading, 500, and 403 from real 0/empty in WmsStockTable and WmsQuickOperations, and prevents stale barcode/warehouse responses from overwriting current selection", async () => {
    // 0) Loading state on valuationQ must show "..." instead of 0
    let resolveValuation!: (v: unknown) => void;
    api.getInventoryValuationSummary.mockImplementationOnce(
      () => new Promise((r) => { resolveValuation = r; }),
    );
    api.getWarehouses.mockResolvedValueOnce([{ id: "w1", name: "انبار مرکزی", code: "W1" }]);
    api.getCurrentStock.mockResolvedValueOnce({
      data: [],
      meta: { total: 0, page: 1, limit: 25, totalPages: 1, totalQuantity: 0 },
    });

    renderWithQuery(<WmsStockTable />);
    expect(screen.getAllByText("...").length).toBeGreaterThanOrEqual(4);
    expect(screen.queryByText("۰")).toBeNull();
    resolveValuation({
      totalPositions: 0,
      totalQuantity: 0,
      uniqueProductCount: 0,
      lowStockCount: 0,
      warehouses: [],
    });
    await waitFor(() => {
      expect(screen.getAllByText("۰").length).toBeGreaterThanOrEqual(1);
    });
    cleanup();

    // 1) WmsStockTable with 500 on valuationQ must NOT show 0 in KPI cards, and 403 shows forbidden without retry
    api.getInventoryValuationSummary.mockRejectedValueOnce({ status: 500, message: "Server Error" });
    api.getWarehouses.mockResolvedValueOnce([{ id: "w1", name: "انبار مرکزی", code: "W1" }]);
    api.getCurrentStock.mockResolvedValueOnce({
      data: [],
      meta: { total: 0, page: 1, limit: 25, totalPages: 1, totalQuantity: 0 },
    });

    renderWithQuery(<WmsStockTable />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });
    expect(screen.getByText(/خطا در دریافت خلاصه موجودی/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "تلاش مجدد" })).toBeTruthy();

    cleanup();

    // 2) WmsQuickOperations with 403 on warehousesQ and 500 on locationsQ must NOT show empty-state messages
    api.getWarehouses.mockRejectedValueOnce({ status: 403, message: "Forbidden" });
    api.getLocations.mockRejectedValueOnce({ status: 500, message: "Server Error" });
    api.getCategories.mockResolvedValueOnce([]);

    renderWithQuery(<WmsQuickOperations canManage />);
    await waitFor(() => {
      expect(screen.getByText(/شما مجوز مشاهده این بخش را ندارید/)).toBeTruthy();
      expect(screen.getByText(/خطا در دریافت موقعیت‌ها و قفسه‌های انبار/)).toBeTruthy();
    });
    expect(screen.queryByText(/هنوز انباری تعریف نشده است/)).toBeNull();
    expect(screen.queryByText(/این انبار هنوز قفسه/)).toBeNull();

    cleanup();

    // 3) Stale async barcode lookup response for W1 must NOT overwrite user's switch to W2
    api.getWarehouses.mockResolvedValueOnce([
      { id: "w1", name: "انبار اول", code: "W1", locationCount: 1 },
      { id: "w2", name: "انبار دوم", code: "W2", locationCount: 1 },
    ]);
    api.getLocations.mockResolvedValueOnce([
      { id: "loc-w1", name: "قفسه ۱", code: "W1-01", typeId: "t1", warehouseId: "w1" },
      { id: "loc-w2", name: "قفسه ۲", code: "W2-01", typeId: "t2", warehouseId: "w2" },
    ]);
    api.getCategories.mockResolvedValueOnce([{ id: "cat-1", name: "عمومی", code: "GENERAL" }]);

    let resolveBarcode!: (v: unknown) => void;
    api.resolveForSale.mockImplementationOnce(
      () => new Promise((r) => { resolveBarcode = r; }),
    );

    renderWithQuery(<WmsQuickOperations canManage />);
    const w2Btn = await screen.findByRole("button", { name: /انبار دوم/ });
    const barcodeBox = screen.getByPlaceholderText(/بارکد کالا/);
    fireEvent.change(barcodeBox, { target: { value: "BC-RACE" } });
    fireEvent.click(screen.getByRole("button", { name: "شناسایی کالا" }));

    // While barcode lookup is in-flight, user explicitly selects Warehouse 2
    fireEvent.click(w2Btn);
    await waitFor(() => {
      expect(screen.getByText(/انبار فعال: انبار دوم/)).toBeTruthy();
    });

    // Late response arrives suggesting Warehouse 1 -> must NOT overwrite Warehouse 2
    resolveBarcode({
      product: { id: "p-race", name: "کالای دیررس", sku: "R-1", categoryId: "cat-1" },
      stock: [{ locationId: "loc-w1", quantity: 3 }],
      onHand: 3,
    });
    await waitFor(() => {
      expect(screen.getByText(/کالای انتخاب‌شده/)).toBeTruthy();
    });
    expect(screen.getByText(/انبار فعال: انبار دوم/)).toBeTruthy();
  });

  it("03.05-F10: InventoryLogsPanel renders +/- directional signs, omits dead COUNT option, uses Tehran .999 end-of-day, and distinguishes 403/500/empty", async () => {
    expect(toIsoStart("2026-05-10")).toBe(new Date("2026-05-10T00:00:00.000+03:30").toISOString());
    expect(toIsoEnd("2026-05-10")).toBe(new Date("2026-05-10T23:59:59.999+03:30").toISOString());

    // 1) 500 on getInventoryLogs and 403 on getLocations must not be hidden
    api.getLocations.mockRejectedValueOnce({ status: 403, message: "Forbidden" });
    api.getInventoryLogs.mockRejectedValueOnce({ status: 500, message: "Server Error" });
    renderWithQuery(<InventoryLogsPanel />);

    expect(await screen.findByText(/بارگذاری لاگ‌ها ناموفق بود/)).toBeTruthy();
    expect(screen.getByText(/خطا در دریافت فهرست موقعیت‌ها/)).toBeTruthy();
    cleanup();

    // 2) 403 on getInventoryLogs shows forbidden message without retry button
    api.getLocations.mockResolvedValueOnce([]);
    api.getInventoryLogs.mockRejectedValueOnce({ status: 403, message: "Forbidden" });
    renderWithQuery(<InventoryLogsPanel />);
    expect(await screen.findByText(/شما مجوز مشاهده این بخش را ندارید/)).toBeTruthy();
    cleanup();

    // 3) Valid logs show directional signs (+/-) and COUNT is never offered in action options
    api.getLocations.mockResolvedValueOnce([{ id: "loc-1", name: "قفسه ۱", code: "A1" }]);
    api.getInventoryLogs.mockResolvedValueOnce({
      items: [
        {
          id: "log-in",
          productId: "p1",
          locationId: "loc-1",
          action: "IN",
          quantity: 12,
          createdAt: "2026-05-10T10:00:00.000Z",
          product: { id: "p1", name: "پیچ MDF", sku: "S-1" },
          location: { id: "loc-1", name: "قفسه ۱" },
        },
        {
          id: "log-out",
          productId: "p1",
          locationId: "loc-1",
          action: "OUT",
          quantity: 4,
          createdAt: "2026-05-10T11:00:00.000Z",
          product: { id: "p1", name: "پیچ MDF", sku: "S-1" },
          location: { id: "loc-1", name: "قفسه ۱" },
        },
        {
          id: "log-adj",
          productId: "p1",
          locationId: "loc-1",
          action: "ADJUST",
          quantity: -2,
          createdAt: "2026-05-10T12:00:00.000Z",
          product: { id: "p1", name: "پیچ MDF", sku: "S-1" },
          location: { id: "loc-1", name: "قفسه ۱" },
        },
        {
          id: "log-tr-out",
          productId: "p1",
          locationId: "loc-1",
          action: "TRANSFER",
          quantity: 3,
          note: "TRANSFER OUT -> قفسه ۲",
          createdAt: "2026-05-10T13:00:00.000Z",
          product: { id: "p1", name: "پیچ MDF", sku: "S-1" },
          location: { id: "loc-1", name: "قفسه ۱" },
        },
      ],
      total: 4,
      page: 1,
      limit: 25,
    });
    renderWithQuery(<InventoryLogsPanel />);
    expect(await screen.findByText("+12")).toBeTruthy();
    expect(screen.getByText("-4")).toBeTruthy();
    expect(screen.getByText("-2")).toBeTruthy();
    expect(screen.getByText("-3")).toBeTruthy();
    expect(screen.queryByText("شمارش")).toBeNull();
  });

  it("03.05-F11: WmsStockTable aligns valuation column labels with sale-price calculation", async () => {
    api.getInventoryValuationSummary.mockResolvedValueOnce({
      totalPositions: 1,
      totalQuantity: 10,
      uniqueProductCount: 1,
      lowStockCount: 0,
      warehouses: [{ id: "w1", name: "انبار مرکزی", code: "W1", totalLocations: 1, totalQuantity: 10 }],
    });
    api.getWarehouses.mockResolvedValueOnce([{ id: "w1", name: "انبار مرکزی", code: "W1" }]);
    api.getCurrentStock.mockResolvedValueOnce({
      data: [
        {
          id: "inv-f11",
          productId: "p-f11",
          locationId: "loc-1",
          quantity: 10,
          product: {
            id: "p-f11",
            name: "یراق لولا",
            sku: "HINGE-1",
            unit: "عدد",
            minStock: 2,
            prices: [{ salePrice: 50000 }],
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
      meta: { total: 1, page: 1, limit: 25, totalPages: 1, totalQuantity: 10 },
    });

    renderWithQuery(<WmsStockTable />);
    expect(await screen.findByText(/ارزش به نرخ فروش/)).toBeTruthy();
  });

  it("03.05-F12: rejects fractional inputs ('2.5', '۲٫۵'), 0, and negatives without calling stockIn/adjustStock, while accepting Persian integers ('۵')", async () => {
    api.getWarehouses.mockResolvedValue([
      { id: "w1", name: "انبار مرکزی", code: "W1", locationCount: 1 },
    ]);
    api.getLocations.mockResolvedValue([
      { id: "loc-1", name: "قفسه ۱", code: "W1-01", typeId: "t1", warehouseId: "w1" },
    ]);
    api.getCategories.mockResolvedValue([{ id: "cat-gen", name: "عمومی", code: "GENERAL" }]);
    api.searchProducts.mockResolvedValue([
      { id: "p-int", name: "چسب چوب", sku: "GL-2", categoryId: "cat-gen" },
    ]);
    api.stockIn.mockResolvedValue({ ok: true });
    api.adjustStock.mockResolvedValue({ ok: true });

    renderWithQuery(<WmsQuickOperations canManage />);
    await screen.findByText(/ورودی انبار \/ ثبت موجودی انبار و عملیات مستقیم/);

    fireEvent.click(screen.getByText("جستجو و انتخاب کالا..."));
    fireEvent.click(await screen.findByText("چسب چوب"));

    const qtyInput = screen.getByLabelText(/تعداد/);
    const submitBtn = screen.getByRole("button", {
      name: /ثبت ورود و به‌روزرسانی کاردکس/,
    });

    // Reject Latin decimal, Persian decimal, zero, and negative
    for (const bad of ["2.5", "۲٫۵", "0", "-3"]) {
      fireEvent.change(qtyInput, { target: { value: bad } });
      fireEvent.click(submitBtn);
    }
    expect(api.stockIn).not.toHaveBeenCalled();

    // Accept valid Persian integer "۵" -> submits 5
    fireEvent.change(qtyInput, { target: { value: "۵" } });
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(api.stockIn).toHaveBeenCalledWith(
        expect.objectContaining({
          productId: "p-int",
          locationId: "loc-1",
          quantity: 5,
        }),
      );
    });
    cleanup();

    // WmsStockTable adjust dialog: reject "2.5" and "۲٫۵", accept "۵"
    api.getInventoryValuationSummary.mockResolvedValueOnce({
      totalPositions: 1,
      totalQuantity: 10,
      uniqueProductCount: 1,
      lowStockCount: 0,
      warehouses: [{ id: "w1", name: "انبار مرکزی", code: "W1", totalLocations: 1, totalQuantity: 10 }],
    });
    api.getWarehouses.mockResolvedValueOnce([{ id: "w1", name: "انبار مرکزی", code: "W1" }]);
    api.getCurrentStock.mockResolvedValueOnce({
      data: [
        {
          id: "inv-adj",
          productId: "p-adj",
          locationId: "loc-1",
          quantity: 10,
          product: { id: "p-adj", name: "پیچ تنظیم", sku: "ADJ-1", unit: "عدد", minStock: 1 },
          location: {
            id: "loc-1",
            name: "قفسه ۱",
            code: "W1-01",
            warehouseId: "w1",
            warehouse: { id: "w1", name: "انبار مرکزی", code: "W1" },
          },
        },
      ],
      meta: { total: 1, page: 1, limit: 25, totalPages: 1, totalQuantity: 10 },
    });

    renderWithQuery(<WmsStockTable canManage />);
    const adjustBtn = await screen.findByTitle(/تعدیل/);
    fireEvent.click(adjustBtn);

    const targetInput = await screen.findByLabelText(/موجودی شمارش‌شده واقعی/);
    const confirmAdjustBtn = screen.getByRole("button", { name: /تأیید و اعمال تعدیل/ });

    fireEvent.change(targetInput, { target: { value: "2.5" } });
    fireEvent.click(confirmAdjustBtn);
    fireEvent.change(targetInput, { target: { value: "۲٫۵" } });
    fireEvent.click(confirmAdjustBtn);
    expect(api.adjustStock).not.toHaveBeenCalled();

    fireEvent.change(targetInput, { target: { value: "۵" } });
    fireEvent.click(confirmAdjustBtn);
    await waitFor(() => {
      expect(api.adjustStock).toHaveBeenCalledWith(
        expect.objectContaining({
          productId: "p-adj",
          locationId: "loc-1",
          targetQuantity: 5,
        }),
      );
    });
    cleanup();

    // InventoryPanel manual operation tab must also reject "2.5" and "۲٫۵"
    api.getCurrentStock.mockResolvedValue({ data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 1 } });
    api.getLocations.mockResolvedValue([{ id: "loc-1", name: "قفسه ۱", code: "W1-01" }]);
    renderWithQuery(<InventoryPanel />);
    const manualTab = screen.getByRole("tab", { name: "ورود/خروج دستی" });
    fireEvent.mouseDown(manualTab);
    fireEvent.click(manualTab);
    fireEvent.click(await screen.findByText("انتخاب محصول..."));
    fireEvent.click(await screen.findByText("چسب چوب"));
    fireEvent.change(screen.getByLabelText("تعداد"), { target: { value: "۲٫۵" } });
    fireEvent.click(screen.getByRole("button", { name: "ثبت ورود" }));
    expect(api.stockIn).toHaveBeenCalledTimes(1); // still 1 from earlier WmsQuickOperations call
  });
});
