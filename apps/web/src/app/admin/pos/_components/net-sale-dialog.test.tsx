import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { NetSwapDialog } from "./net-sale-dialog";
import { ApiException } from "@/lib/api-error-messages";
import { setCurrencyConfig } from "@/lib/currency";
import type { Customer } from "@/lib/types";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const apiMocks = vi.hoisted(() => ({
  getInvoices: vi.fn(),
  getReturnableLines: vi.fn(),
  searchProducts: vi.fn(),
  createNetSale: vi.fn(),
}));

vi.mock("@/lib/api", () => apiMocks);

const CUSTOMER: Customer = {
  id: "cust-1",
  firstName: "علی",
  lastName: "رضایی",
  fullName: "علی رضایی",
  phones: [],
};

const SOURCE_INVOICE = {
  id: "inv-src-1",
  number: 101,
  status: "CONFIRMED",
  paidAmount: 500_000,
  total: 500_000,
  dueAmount: 0,
  createdAt: "2026-12-01T10:00:00.000Z",
};

const RETURNABLE_PAYLOAD = {
  returnable: true,
  invoice: { id: "inv-src-1", number: 101 },
  lines: [
    {
      saleLogId: "log-1",
      returnable: 3,
      effectiveUnitPrice: 100_000,
      product: { id: "prod-ret-1", name: "لولا آرام‌بند", unit: "عدد" },
    },
  ],
};

function renderDialog(onClose = vi.fn()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <NetSwapDialog customer={CUSTOMER} warehouseId="wh-1" onClose={onClose} />
    </QueryClientProvider>,
  );
}

async function setupSwapWithProductAndReturn(salePrice = 200_000) {
  apiMocks.getInvoices.mockResolvedValue({ data: [SOURCE_INVOICE] });
  apiMocks.getReturnableLines.mockResolvedValue(RETURNABLE_PAYLOAD);
  apiMocks.searchProducts.mockResolvedValue([
    {
      id: "prod-new-1",
      name: "دستگیره استیل",
      sku: "HND-01",
      unit: "عدد",
      salePrice,
    },
  ]);

  const onClose = vi.fn();
  renderDialog(onClose);

  // باز کردن فاکتور مبدأ و وارد کردن تعداد برگشتی = ۱
  const invBtn = await screen.findByRole("button", { name: /برگشت از فاکتور ۱۰۱/ });
  fireEvent.click(invBtn);
  const retHeading = await screen.findByText(/برگشت از فاکتور ۱۰۱ — برای هر قلم/);
  expect(retHeading).toBeTruthy();

  const returnQtyInputs = screen.getAllByPlaceholderText("۰");
  const returnQtyInput = returnQtyInputs[returnQtyInputs.length - 1];
  fireEvent.change(returnQtyInput, { target: { value: "1" } });

  // جست‌وجو و افزودن کالای نو
  const searchInput = screen.getByPlaceholderText(/اسکن بارکد یا جست‌وجوی نام کالا/);
  fireEvent.change(searchInput, { target: { value: "دستگیره" } });
  const resultBtn = await screen.findByRole("button", { name: /دستگیره استیل/ });
  fireEvent.click(resultBtn);

  return { onClose, searchInput };
}

beforeEach(() => {
  setCurrencyConfig({ stored: "RIAL", panel: "RIAL" });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  setCurrencyConfig({ stored: "RIAL", panel: "RIAL" });
});

describe("NetSwapDialog — Wave 3 Regressions", () => {
  it("02.05-F07: روی HTTP بدون crypto.randomUUID کرش نمی‌کند، کالای تکراری را ادغام می‌کند و تعداد صفر یا قیمت صفر را مسدود می‌کند", async () => {
    vi.stubGlobal("crypto", {
      getRandomValues: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i++) arr[i] = (i * 17 + 5) & 0xff;
        return arr;
      },
      // شبیه‌سازی محیط غیر-HTTPS (LAN HTTP) که crypto.randomUUID وجود ندارد
      randomUUID: undefined,
    });

    const { searchInput } = await setupSwapWithProductAndReturn(200_000);

    // افزودن دوباره همان کالا → باید تعداد ۲ شود نه دو ردیف تکراری
    fireEvent.change(searchInput, { target: { value: "دستگیره" } });
    const resultBtn2 = await screen.findByRole("button", { name: /دستگیره استیل/ });
    fireEvent.click(resultBtn2);

    const submitBtn = screen.getByRole("button", { name: /ثبت تعویض/ }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);

    // جدول فروش نو باید فقط ۱ ردیف برای prod-new-1 داشته باشد با تعداد ۲
    const deleteBtns = screen.getAllByRole("button").filter((b) => b.querySelector("svg.lucide-trash-2"));
    expect(deleteBtns).toHaveLength(1);

    // اگر تعداد به صفر تغییر کند، دکمه ثبت باید غیرفعال شود
    const qtyInput = screen.getAllByPlaceholderText("۰")[0];
    fireEvent.change(qtyInput, { target: { value: "0" } });
    expect(submitBtn.disabled).toBe(true);

    // برگرداندن تعداد به ۲ و تست قیمت صفر
    fireEvent.change(qtyInput, { target: { value: "2" } });
    expect(submitBtn.disabled).toBe(false);
    const priceInput = screen.getAllByPlaceholderText("۰")[1];
    fireEvent.change(priceInput, { target: { value: "0" } });
    expect(submitBtn.disabled).toBe(true);
  });

  it("02.05-F01: در خطای HTTP 504 همان idempotencyKey روی تلاش مجدد ارسال می‌شود و با ویرایش سبد یا ۴xx باطل می‌شود", async () => {
    await setupSwapWithProductAndReturn(200_000);

    // تلاش ۱: خطای 504 از پروکسی/سرور (همان بدنه toErrorBody)
    apiMocks.createNetSale.mockRejectedValueOnce(
      new ApiException(504, { error: "HTTP_504", message: "خطای سمت سرور" }),
    );

    const submitBtn = screen.getByRole("button", { name: /ثبت تعویض/ });
    fireEvent.click(submitBtn);

    await waitFor(() => expect(apiMocks.createNetSale).toHaveBeenCalledTimes(1));
    const firstKey = apiMocks.createNetSale.mock.calls[0][0].idempotencyKey;
    expect(firstKey).toBeTruthy();

    // تلاش ۲ (کلیک مجدد پس از 504): باید دقیقاً همان کلید ارسال شود
    apiMocks.createNetSale.mockRejectedValueOnce(
      new ApiException(400, { error: "NEGATIVE_NET", message: "خطای بیزینسی" }),
    );
    fireEvent.click(submitBtn);

    await waitFor(() => expect(apiMocks.createNetSale).toHaveBeenCalledTimes(2));
    const secondKey = apiMocks.createNetSale.mock.calls[1][0].idempotencyKey;
    expect(secondKey).toBe(firstKey);

    // تلاش ۳ (پس از خطای قطعی 4xx): کلید باید عوض شده باشد
    apiMocks.createNetSale.mockResolvedValueOnce({
      invoice: { id: "inv-new-1", number: 202 },
      returns: [{ id: "ret-1" }],
    });
    fireEvent.click(submitBtn);

    await waitFor(() => expect(apiMocks.createNetSale).toHaveBeenCalledTimes(3));
    const thirdKey = apiMocks.createNetSale.mock.calls[2][0].idempotencyKey;
    expect(thirdKey).not.toBe(firstKey);
  });

  it("02.05-F02: در حالت stored=RIAL و panel=TOMAN تایپ ۱۰۰۰۰ در قیمت واحد برابر ۱۰۰٬۰۰۰ ریال به API می‌فرستد و جمع ردیف ۱۰٬۰۰۰ نشان می‌دهد", async () => {
    setCurrencyConfig({ stored: "RIAL", panel: "TOMAN" });
    await setupSwapWithProductAndReturn(200_000);

    // در جدول فروش نو، قیمت واحد با MoneyInput است
    const priceInput = screen.getAllByPlaceholderText("۰")[1];
    fireEvent.change(priceInput, { target: { value: "10000" } });

    // جمع ردیف باید ۱۰٬۰۰۰ (به تومان) نشان داده شود
    expect(screen.getAllByText("۱۰٬۰۰۰").length).toBeGreaterThanOrEqual(1);

    // چون ۱۰۰٬۰۰۰ ریال = برگشتی ۱۰۰٬۰۰۰ ریال، خالص = ۰ (>= 0) و ثبت مجاز است
    apiMocks.createNetSale.mockResolvedValueOnce({
      invoice: { id: "inv-new-2", number: 203 },
      returns: [{ id: "ret-2" }],
    });
    fireEvent.click(screen.getByRole("button", { name: /ثبت تعویض/ }));

    await waitFor(() => expect(apiMocks.createNetSale).toHaveBeenCalledTimes(1));
    expect(apiMocks.createNetSale.mock.calls[0][0].lines[0].unitPrice).toBe(100_000);
  });
});
