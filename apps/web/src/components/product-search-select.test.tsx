import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { ProductSearchSelect } from "./product-search-select";

const searchProducts = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ searchProducts }));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

Element.prototype.scrollIntoView ??= function scrollIntoView() {};

afterEach(() => {
  cleanup();
  searchProducts.mockReset();
});

function renderSelect(onChange = vi.fn()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    onChange,
    ...render(
      <QueryClientProvider client={client}>
        <ProductSearchSelect onChange={onChange} />
      </QueryClientProvider>,
    ),
  };
}

describe("ProductSearchSelect", () => {
  it("بلافاصله با باز شدن منو حتی با عبارت خالی تا ۵۰ کالا نمایش می‌دهد", async () => {
    const mockCatalog = Array.from({ length: 80 }, (_, idx) => ({
      id: `p-${idx + 1}`,
      name: `ورق ام‌دی‌اف ${idx + 1}`,
      sku: `SKU-${idx + 1}`,
    }));
    searchProducts.mockResolvedValue(mockCatalog);

    renderSelect();
    fireEvent.click(screen.getByRole("combobox"));

    await waitFor(() => {
      expect(searchProducts).toHaveBeenCalledWith("");
    });

    await waitFor(() => {
      expect(screen.getByText("ورق ام‌دی‌اف 1")).toBeTruthy();
    });

    expect(screen.queryByText("برای جستجوی محصول عبارتی وارد کنید.")).toBeNull();
    expect(screen.getAllByRole("option")).toHaveLength(50);
  });

  it("با تایپ عبارت جستجو لیست را زنده فیلتر و محصول انتخابی را ارسال می‌کند", async () => {
    searchProducts.mockImplementation(async (q: string) => {
      if (!q) {
        return [{ id: "p-1", name: "لولا آرام‌بند", sku: "H-01" }];
      }
      return [{ id: "p-2", name: "ریل تاندم باکس", sku: "R-22" }];
    });

    const { onChange } = renderSelect();
    fireEvent.click(screen.getByRole("combobox"));

    await waitFor(() => expect(screen.getByText("لولا آرام‌بند")).toBeTruthy());

    const input = screen.getByPlaceholderText("جستجوی نام، SKU یا بارکد...");
    fireEvent.change(input, { target: { value: "ریل" } });

    await waitFor(() => {
      expect(searchProducts).toHaveBeenCalledWith("ریل");
      expect(screen.getByText("ریل تاندم باکس")).toBeTruthy();
    });

    fireEvent.click(screen.getByText("ریل تاندم باکس"));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ id: "p-2", name: "ریل تاندم باکس" }),
    );
  });
});
