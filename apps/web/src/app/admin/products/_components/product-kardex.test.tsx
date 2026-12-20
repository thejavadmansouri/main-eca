import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { ProductKardex } from "./product-kardex";
import { ProductStock } from "./product-stock";
import ProductDetailPage from "../[id]/page";

const authState = vi.hoisted(() => ({
  role: "ADMIN" as "ADMIN" | "MANAGER" | "STAFF" | "SALES",
}));

const api = vi.hoisted(() => ({
  getProductKardex: vi.fn(),
  getWarehouses: vi.fn(),
  getLocations: vi.fn(),
  getProductStock: vi.fn(),
  getProduct: vi.fn(),
  getProductLots: vi.fn(),
  uploadProductImage: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getProductKardex: api.getProductKardex,
  getWarehouses: api.getWarehouses,
  getLocations: api.getLocations,
  getProductStock: api.getProductStock,
  getProduct: api.getProduct,
  getProductLots: api.getProductLots,
  uploadProductImage: api.uploadProductImage,
  assetUrl: (p: string) => p,
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (
    selector: (s: {
      user: { role: string };
      hasRole: (...r: string[]) => boolean;
    }) => unknown,
  ) =>
    selector({
      user: { role: authState.role },
      hasRole: (...roles: string[]) => roles.includes(authState.role),
    }),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "prod-1" }),
  usePathname: () => "/admin/products/prod-1",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("../../reports/_components/shared", () => ({
  PRESETS: [{ id: "today", label: "امروز" }],
  presetDates: () => ({ startDate: "2026-01-01", endDate: "2026-01-02" }),
  ExportButton: () => <button type="button">اکسل</button>,
  Pagination: () => null,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  authState.role = "ADMIN";
});

function renderWithQuery(node: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

describe("03.05-F06 & 03.05-F07: ProductKardex, ProductStock, and ProductDetailPage states & role gating", () => {
  it("ProductKardex renders 500 error with retry and 403 forbidden without retry or 0 fallback", async () => {
    api.getWarehouses.mockResolvedValue([]);
    api.getLocations.mockResolvedValue([]);
    api.getProductKardex.mockRejectedValueOnce({ status: 500, message: "500" });

    renderWithQuery(<ProductKardex productId="prod-1" canEdit />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });
    expect(screen.getByRole("button", { name: "تلاش مجدد" })).toBeTruthy();
    expect(screen.queryByText(/موجودی فعلی/)).toBeNull();

    cleanup();

    api.getWarehouses.mockResolvedValue([]);
    api.getLocations.mockResolvedValue([]);
    api.getProductKardex.mockRejectedValueOnce({ status: 403, message: "Forbidden" });

    renderWithQuery(<ProductKardex productId="prod-1" canEdit={false} />);
    await waitFor(() => {
      expect(screen.getByText(/شما مجوز مشاهده این بخش را ندارید/)).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: "تلاش مجدد" })).toBeNull();
    expect(screen.queryByText(/موجودی فعلی/)).toBeNull();
  });

  it("ProductKardex passes warehouseId/locationId filters and displays openingBalance and product unit", async () => {
    api.getWarehouses.mockResolvedValue([
      { id: "w1", name: "انبار ۱", code: "W1" },
    ]);
    api.getLocations.mockResolvedValue([
      { id: "loc-a", name: "قفسه A", code: "A", typeId: "t1", warehouseId: "w1" },
    ]);
    api.getProductKardex.mockResolvedValue({
      product: { id: "prod-1", name: "ورق MDF", sku: "MDF-1", unit: "ورق" },
      openingBalance: 15,
      currentStock: 20,
      summary: { totalIn: 5, totalOut: 0, saleCount: 0, saleValue: 0 },
      rows: { data: [], meta: { total: 0, page: 1, limit: 20, lastPage: 1 } },
    });

    renderWithQuery(<ProductKardex productId="prod-1" canEdit />);
    expect(await screen.findByText(/مانده اول دوره/)).toBeTruthy();
    expect(screen.getByText(/موجودی فعلی:.*۲۰.*ورق/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("فیلتر انبار"), {
      target: { value: "w1" },
    });
    await waitFor(() => {
      expect(api.getProductKardex).toHaveBeenCalledWith(
        "prod-1",
        expect.objectContaining({ warehouseId: "w1" }),
      );
    });
  });

  it("ProductStock distinguishes 403 forbidden from empty stock", async () => {
    api.getProductStock.mockRejectedValueOnce({ status: 403, message: "Forbidden" });
    renderWithQuery(<ProductStock productId="prod-1" />);
    await waitFor(() => {
      expect(screen.getByText(/شما مجوز مشاهده این بخش را ندارید/)).toBeTruthy();
    });
    expect(screen.queryByText(/موجودی ندارد/)).toBeNull();
  });

  it("ProductDetailPage hides stock, kardex, and prices tabs for STAFF", async () => {
    authState.role = "STAFF";
    api.getProduct.mockResolvedValue({
      id: "prod-1",
      name: "لنت ترمز",
      sku: "SKU-1",
      unit: "عدد",
      minStock: 2,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    });
    api.getProductLots.mockResolvedValue([]);

    renderWithQuery(<ProductDetailPage />);
    expect(await screen.findByRole("tab", { name: "مشخصات" })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "موجودی" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "کاردکس" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "قیمت‌ها" })).toBeNull();
    expect(screen.queryByRole("link", { name: /کاردکس کالا/ })).toBeNull();
  });
});
