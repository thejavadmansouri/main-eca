import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { ProductFormDialog } from "./product-form-dialog";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const api = vi.hoisted(() => ({
  getNextProductIdentifiers: vi.fn(),
  getBrands: vi.fn(),
  getVehicleModels: vi.fn(),
  getCategories: vi.fn(),
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
  uploadProductImage: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getNextProductIdentifiers: api.getNextProductIdentifiers,
  getBrands: api.getBrands,
  getVehicleModels: api.getVehicleModels,
  getCategories: api.getCategories,
  createProduct: api.createProduct,
  updateProduct: api.updateProduct,
  uploadProductImage: api.uploadProductImage,
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ProductFormDialog (mandatory category & rich attributes)", () => {
  it("defaults category to عمومی and persists dimensions, thicknessMm, material, color, and attributes", async () => {
    api.getNextProductIdentifiers.mockResolvedValue({
      sku: "20001",
      internalBarcode: "2001234567890",
    });
    api.getBrands.mockResolvedValue([]);
    api.getVehicleModels.mockResolvedValue([]);
    api.getCategories.mockResolvedValue([
      { id: "cat-wood", name: "ورق و چوب", code: "WOOD" },
      { id: "cat-gen", name: "عمومی", code: "GENERAL" },
    ]);
    api.createProduct.mockResolvedValue({
      id: "p-new",
      name: "ورق MDF مغز سبز ۶ میل",
      sku: "20001",
    });

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const onSuccess = vi.fn();

    render(
      <QueryClientProvider client={client}>
        <ProductFormDialog
          open
          onOpenChange={vi.fn()}
          mode="create"
          onSuccess={onSuccess}
        />
      </QueryClientProvider>,
    );

    const nameInput = await screen.findByLabelText(/نام محصول/);
    fireEvent.change(nameInput, { target: { value: "ورق MDF مغز سبز ۶ میل" } });

    fireEvent.change(screen.getByLabelText("ابعاد"), {
      target: { value: "244×122 سانتی‌متر" },
    });
    fireEvent.change(screen.getByLabelText("ضخامت (میلی‌متر)"), {
      target: { value: "6" },
    });
    fireEvent.change(screen.getByLabelText("جنس / متریال"), {
      target: { value: "MDF مغز سبز" },
    });
    fireEvent.change(screen.getByLabelText("رنگ / کد رنگ"), {
      target: { value: "سبز خام" },
    });
    fireEvent.change(screen.getByLabelText(/سایر ویژگی‌های فنی/), {
      target: { value: "مغز: ضد رطوبت\nکاربرد: پشت کابینت" },
    });

    await waitFor(() => {
      expect(screen.getByText(/عمومی/)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "ایجاد محصول" }));

    await waitFor(() => {
      expect(api.createProduct).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "ورق MDF مغز سبز ۶ میل",
          sku: "20001",
          categoryId: "cat-gen",
          dimensions: "244×122 سانتی‌متر",
          thicknessMm: 6,
          material: "MDF مغز سبز",
          color: "سبز خام",
          attributes: {
            "مغز": "ضد رطوبت",
            "کاربرد": "پشت کابینت",
          },
        }),
      );
    });
    expect(onSuccess).toHaveBeenCalled();
  });
});
