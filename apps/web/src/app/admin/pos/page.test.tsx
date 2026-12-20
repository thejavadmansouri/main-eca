import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import PosPage from "./page";
import { CartsProvider } from "./_lib/carts-context";
import { cartsStorageKey } from "./_lib/carts-persist";
import { ApiException } from "@/lib/api-error-messages";
import { useAuthStore } from "@/lib/auth-store";
import { setCurrencyConfig } from "@/lib/currency";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/pos",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/pos-search/use-pos-catalog", () => ({
  usePosCatalog: () => ({
    ready: false,
    count: 0,
    search: () => [],
    updateProductPrices: vi.fn(),
    upsertLocal: vi.fn(),
    refreshNow: vi.fn(),
  }),
}));

const apiMocks = vi.hoisted(() => ({
  getWarehouses: vi.fn().mockResolvedValue([{ id: "wh-1", name: "انبار اصلی", isDefault: true }]),
  getPosStockBatch: vi.fn().mockResolvedValue({}),
  getInvoices: vi.fn().mockResolvedValue({ data: [], meta: { total: 0 } }),
  getOpenAccounts: vi.fn().mockResolvedValue([]),
  getWorkTasks: vi.fn().mockResolvedValue([]),
  getCustomer: vi.fn(),
  createInvoice: vi.fn(),
  searchCustomers: vi.fn().mockResolvedValue([]),
  creditCheck: vi.fn().mockResolvedValue({ exceeded: false, available: null }),
  locateProducts: vi.fn().mockResolvedValue([]),
  getPosStock: vi.fn(),
  resolveForSale: vi.fn(),
  createQuotation: vi.fn(),
  createWorkTask: vi.fn(),
  ensureOpenAccount: vi.fn(),
  createReceipt: vi.fn(),
  createReturn: vi.fn(),
  updateInvoiceLineNotes: vi.fn(),
  setProductPrice: vi.fn(),
  getAdjustableLines: vi.fn(),
  getBlankQuotation: vi.fn(),
  convertBlankQuotation: vi.fn(),
  saveBlankPrices: vi.fn(),
  getInvoice: vi.fn(),
  getInvoiceSettlement: vi.fn(),
  getReturnableLines: vi.fn(),
  getQuotation: vi.fn(),
  createAdjust: vi.fn(),
  createCustomer: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...apiMocks,
}));

const STORAGE_KEY = cartsStorageKey("u-sales")!;

function seedPersistedCart(userId = "u-sales", customerName: string | null = null) {
  window.localStorage.setItem(
    cartsStorageKey(userId)!,
    JSON.stringify({
      version: 2,
      activeId: "cart-1",
      carts: [
        {
          id: "cart-1",
          label: 1,
          lines: [
            {
              key: "line-1",
              productId: "prod-1",
              productName: "لولا آرام‌بند",
              unit: "عدد",
              locationId: "loc-1",
              locationPath: "انبار اصلی / A1",
              available: 10,
              quantity: 2,
              unitPrice: 150_000,
              discount: { mode: "amount", value: 0 },
              included: true,
            },
          ],
          customer: customerName
            ? {
                id: "cust-secret",
                firstName: customerName,
                lastName: null,
                fullName: customerName,
                phones: [],
              }
            : null,
          customerLocked: !!customerName,
          openAccountId: null,
          discount: { mode: "amount", value: 0 },
          note: "",
          activeRow: 0,
          errorLine: null,
          memory: false,
          doc: { type: "sale" },
          ephemeral: false,
          lastAdd: null,
        },
      ],
    }),
  );
}

beforeEach(() => {
  window.localStorage.clear();
  setCurrencyConfig({ stored: "RIAL", panel: "RIAL" });
  useAuthStore.getState().setAuth("tok-1", {
    id: "u-sales",
    username: "seller1",
    fullName: "فروشنده ۱",
    role: "SALES",
  } as any);
  seedPersistedCart();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
  useAuthStore.getState().logout();
  setCurrencyConfig({ stored: "RIAL", panel: "RIAL" });
});

describe("PosPage — 02.05-F01 idempotencyKey در خطای ۵xx و ۴xx", () => {
  it("در خطای HTTP 504 (که body.error = HTTP_504 دارد) idempotencyKey را حفظ می‌کند و در تلاش مجدد دقیقاً همان کلید را می‌فرستد", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <CartsProvider>
          <PosPage />
        </CartsProvider>
      </QueryClientProvider>,
    );

    // منتظر لود انبار و باز کردن تسویه (F2)
    await waitFor(() => expect(apiMocks.getWarehouses).toHaveBeenCalled());
    const checkoutBtn = await screen.findByRole("button", { name: /^تسویه و ثبت$/ });
    await waitFor(() => expect((checkoutBtn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(checkoutBtn);

    // رفتن به گام پرداخت (نقدی گذری)
    const walkInBtn = await screen.findByRole("button", {
      name: /ادامه به‌صورت فروش نقدی گذری/,
    });
    fireEvent.click(walkInBtn);

    // شبیه‌سازی پاسخ 504 پس از commit سرور (با همان بدنه toErrorBody)
    apiMocks.createInvoice.mockRejectedValueOnce(
      new ApiException(504, { error: "HTTP_504", message: "خطای سمت سرور" }),
    );

    const submitBtn = await screen.findByRole("button", { name: /ثبت فاکتور/ });
    fireEvent.click(submitBtn);

    await waitFor(() => expect(apiMocks.createInvoice).toHaveBeenCalledTimes(1));
    const firstKey = apiMocks.createInvoice.mock.calls[0][0].idempotencyKey;
    expect(firstKey).toBeTruthy();

    // تلاش مجدد بعد از 504 → باید دقیقاً همان idempotencyKey ارسال شود
    apiMocks.createInvoice.mockRejectedValueOnce(
      new ApiException(400, { error: "DISCOUNT_EXCEEDS_TOTAL", message: "خطای بیزینسی" }),
    );
    const retryBtn = await screen.findByRole("button", { name: /ثبت فاکتور/ });
    fireEvent.click(retryBtn);

    await waitFor(() => expect(apiMocks.createInvoice).toHaveBeenCalledTimes(2));
    const secondKey = apiMocks.createInvoice.mock.calls[1][0].idempotencyKey;
    expect(secondKey).toBe(firstKey);

    // بعد از خطای قطعی 4xx، کلید باطل شده و تلاش بعدی کلید جدید می‌فرستد
    seedPersistedCart();
    const checkoutBtn2 = await screen.findByRole("button", { name: /^تسویه و ثبت$/ });
    fireEvent.click(checkoutBtn2);
    const walkInBtn2 = await screen.findByRole("button", {
      name: /ادامه به‌صورت فروش نقدی گذری/,
    });
    fireEvent.click(walkInBtn2);
    apiMocks.createInvoice.mockResolvedValueOnce({
      id: "inv-ok",
      number: 1001,
      subtotal: 300_000,
      discount: 0,
      total: 300_000,
      paidAmount: 300_000,
      dueAmount: 0,
      status: "CONFIRMED",
      payments: [{ method: "CASH", amount: 300_000 }],
      lines: [],
      createdAt: new Date().toISOString(),
    });
    const submitBtn3 = await screen.findByRole("button", { name: /ثبت فاکتور/ });
    fireEvent.click(submitBtn3);

    await waitFor(() => expect(apiMocks.createInvoice).toHaveBeenCalledTimes(3));
    const thirdKey = apiMocks.createInvoice.mock.calls[2][0].idempotencyKey;
    expect(thirdKey).not.toBe(firstKey);
  });
});

describe("PosPage — Wave 4 Regressions (02.05-F03, F04, F06, F08)", () => {
  it("02.05-F06: ذخیره سبد کاربر A با تغییر useAuthStore به کاربر B و مانت PosPage، سبد کاربر A را بازیابی نمی‌کند", async () => {
    window.localStorage.clear();
    seedPersistedCart("user-A", "مشتری محرمانه کاربر الف");
    // تغییر به کاربر B پیش از مانت PosPage
    useAuthStore.getState().setAuth("tok-b", {
      id: "user-B",
      username: "sellerB",
      fullName: "فروشنده ب",
      role: "SALES",
    } as any);

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <CartsProvider>
          <PosPage />
        </CartsProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(apiMocks.getWarehouses).toHaveBeenCalled());
    expect(screen.queryByText(/مشتری محرمانه کاربر الف/)).toBeNull();
    expect(screen.queryByText("لولا آرام‌بند")).toBeNull();
    const checkoutBtn = (await screen.findByRole("button", {
      name: /^تسویه و ثبت$/,
    })) as HTMLButtonElement;
    expect(checkoutBtn.disabled).toBe(true);
  });

  it("02.05-F03 & F04 & F08: ارسال حساب‌باز بدون ensureOpenAccount پیش‌تراکنشی، خواندن creditDays از customerDetail و شمارش activeLines در CheckoutFlow", async () => {
    window.localStorage.clear();
    // ذخیره سبد با یک ردیف فعال و یک ردیف تیک‌برداشته (included: false) و یک مشتری
    window.localStorage.setItem(
      cartsStorageKey("u-sales")!,
      JSON.stringify({
        version: 3,
        activeId: "cart-mix",
        carts: [
          {
            id: "cart-mix",
            label: 1,
            lines: [
              {
                key: "line-active",
                productId: "prod-1",
                productName: "لولا فعال",
                unit: "عدد",
                locationId: "loc-1",
                locationPath: "انبار اصلی / A1",
                available: 10,
                quantity: 1,
                unitPrice: 200_000,
                discount: { mode: "amount", value: 0 },
                included: true,
              },
              {
                key: "line-excluded",
                productId: "prod-2",
                productName: "لولا تیک‌برداشته",
                unit: "عدد",
                locationId: "loc-1",
                locationPath: "انبار اصلی / A1",
                available: 10,
                quantity: 1,
                unitPrice: 500_000,
                discount: { mode: "amount", value: 0 },
                included: false,
              },
            ],
            customer: {
              id: "cust-1",
              firstName: "سارا",
              lastName: "احمدی",
              fullName: "سارا احمدی",
              phones: [],
              // عمداً متفاوت از customerDetail تا خواندن از customerDetail.data?.creditDays ثابت شود
              creditDays: 0,
            },
            customerLocked: false,
            openAccountId: null,
            discount: { mode: "amount", value: 0 },
            note: "",
            activeRow: 0,
            errorLine: null,
            memory: false,
            doc: { type: "sale" },
            ephemeral: false,
            lastAdd: null,
          },
        ],
      }),
    );

    apiMocks.getCustomer.mockResolvedValue({
      id: "cust-1",
      firstName: "سارا",
      lastName: "احمدی",
      fullName: "سارا احمدی",
      phones: [],
      creditDays: 30,
      creditLimit: 10_000_000,
      summary: { totalDue: 0, current: 0, dueToday: 0, overdue: 0, chequesInHandCount: 0 },
    });
    apiMocks.createInvoice.mockResolvedValue({
      id: "inv-oa",
      number: 2001,
      subtotal: 200_000,
      discount: 0,
      total: 200_000,
      paidAmount: 0,
      dueAmount: 200_000,
      status: "OPEN",
      payments: [],
      lines: [],
      createdAt: new Date().toISOString(),
    });

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <CartsProvider>
          <PosPage />
        </CartsProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(apiMocks.getCustomer).toHaveBeenCalledWith("cust-1"));

    // ۱) 02.05-F08: در CheckoutFlow فقط تعداد اقلام فعال (۱ قلم، نه ۲) نمایش داده شود
    const checkoutBtn = await screen.findByRole("button", { name: /^تسویه و ثبت$/ });
    await waitFor(() => expect((checkoutBtn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(checkoutBtn);

    expect(await screen.findByText(/۱ قلم/)).toBeTruthy();

    // ۲) 02.05-F04: باز کردن فرم پرداخت ترکیبی (F7) و انتخاب نسیه → مهلت ۳۰ روز از customerDetail.data?.creditDays خوانده می‌شود
    fireEvent.click(screen.getByRole("button", { name: /پرداخت ترکیبی \/ چک/ }));
    fireEvent.click(await screen.findByRole("button", { name: "نسیه" }));
    expect(
      await screen.findByText(/مهلت همیشگی این مشتری ۳۰ روز است/),
    ).toBeTruthy();

    // ۳) 02.05-F03: ثبت نسیه کامل نباید پیش از createInvoice تابع ensureOpenAccount بزند و باید openOnAccount: true بفرستد
    fireEvent.click(screen.getByRole("button", { name: "تأیید پرداخت" }));
    await waitFor(() => expect(apiMocks.createInvoice).toHaveBeenCalledTimes(1));

    expect(apiMocks.ensureOpenAccount).not.toHaveBeenCalled();
    expect(apiMocks.createInvoice.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        customerId: "cust-1",
        openOnAccount: true,
        payments: undefined,
      }),
    );
  });
});
