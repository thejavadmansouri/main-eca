import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import ReportsPage from "./page";

const api = vi.hoisted(() => ({
  getPeriodicSales: vi.fn().mockResolvedValue({
    summary: {
      totalAmount: 0,
      returnsAmount: 0,
      returnCount: 0,
      netAmount: 0,
      invoiceCount: 0,
      averageInvoiceAmount: 0,
      financeCharge: 0,
      goodsAmount: 0,
    },
    chartData: [],
    invoices: { data: [], meta: { total: 0, page: 1, limit: 15, lastPage: 1 } },
  }),
  getPeriodicProfit: vi.fn().mockResolvedValue({
    summary: {
      totalRevenue: 1000000,
      goodsRevenue: 1000000,
      financeCharge: 0,
      totalCost: 700000,
      grossProfit: 300000,
      profitMarginPercent: 30,
      totalProfit: 300000,
    },
    costIsApproximate: true,
    items: {
      data: [
        {
          productId: "prod-1",
          productName: "ورق ام‌دی‌اف سبز",
          sku: "MDF-16",
          quantitySold: 2,
          totalRevenue: 1000000,
          totalCost: 700000,
          profit: 300000,
          marginPercent: 30,
        },
      ],
      meta: { total: 1, page: 1, limit: 15, lastPage: 1 },
    },
  }),
  getDebtors: vi.fn().mockResolvedValue({
    summary: { totalDebtors: 1, totalCreditBalance: 5000000, current: 0, dueToday: 0, overdue: 5000000 },
    debtors: {
      data: [
        {
          customerId: "cust-1",
          customerName: "کارگاه چوب نمونه",
          phone: "09120000000",
          balance: 5000000,
          creditLimit: 2000000,
          isOverLimit: true,
          isOverdue: true,
          overdueDays: 12,
        },
      ],
      meta: { total: 1, page: 1, limit: 15, lastPage: 1 },
    },
  }),
  getChequesReport: vi.fn().mockResolvedValue({
    summary: { totalCount: 0, totalAmount: 0 },
    cheques: { data: [], meta: { total: 0, page: 1, limit: 15, lastPage: 1 } },
  }),
  getLowStock: vi.fn().mockResolvedValue({
    summary: { totalLowStockItems: 1 },
    items: {
      data: [
        {
          productId: "prod-low-1",
          productName: "نوار PVC سفید ۲ میل",
          sku: "PVC-2MM",
          currentStock: 2,
          minStock: 20,
          shortage: 18,
        },
      ],
      meta: { total: 1, page: 1, limit: 15, lastPage: 1 },
    },
  }),
  getSuspiciousPrices: vi.fn().mockResolvedValue({
    summary: { totalSuspicious: 1 },
    items: {
      data: [
        {
          productId: "prod-sus-1",
          productName: "لولا آرام‌بند",
          sku: "HINGE-01",
          purchasePrice: 500000,
          salePrice: 50000,
          ratio: 10,
        },
      ],
      meta: { total: 1, page: 1, limit: 15, lastPage: 1 },
    },
  }),
  getProductPerformance: vi.fn().mockResolvedValue({
    products: { data: [], meta: { total: 0, page: 1, limit: 15, lastPage: 1 } },
  }),
  getSellerPerformance: vi.fn().mockResolvedValue({
    sellers: { data: [], meta: { total: 0, page: 1, limit: 15, lastPage: 1 } },
  }),
  getSalesByCategory: vi.fn().mockResolvedValue({
    summary: { totalSales: 0, categorizedSales: 0, uncategorizedSales: 0, topCategory: null },
    categories: [],
  }),
  getTreasuryAccounts: vi.fn().mockResolvedValue([]),
  bounceSayadCheque: vi.fn(),
  clearSayadCheque: vi.fn(),
  depositSayadCheque: vi.fn(),
  downloadReportExcel: vi.fn(),
}));

vi.mock("@/lib/api", () => api);
vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: { hasRole: (...r: string[]) => boolean }) => unknown) =>
    selector({ hasRole: () => true }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ReportsPage (R5)", () => {
  it("تب‌های گزارش در یک ردیف بدون شکستن خط نمایش داده می‌شوند و فیلتر سود بالای/زیر و لینک مستقیم ردیف‌ها کار می‌کند", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ReportsPage />
      </QueryClientProvider>,
    );

    const tabsList = screen.getByRole("tablist");
    expect(tabsList.className).toContain("flex-nowrap");
    expect(tabsList.className).toContain("overflow-x-auto");
    expect(tabsList.className).toContain("whitespace-nowrap");

    // نباید دکمه‌های شلوغ PRESETS در بالای صفحه باشند — به‌جایش JalaliDateRangePicker هست
    expect(screen.getByText(/بازه‌ی گزارش \(شمسی\)/)).toBeTruthy();

    // کلیک روی کارت سود برای باز کردن تب سود
    const profitCard = await screen.findByText("سود کالا");
    fireEvent.click(profitCard);

    const productLink = await screen.findByRole("link", { name: "ورق ام‌دی‌اف سبز" });
    expect(productLink.getAttribute("href")).toContain("/admin/products?q=MDF-16");

    const minProfitInput = screen.getByPlaceholderText("مثلاً 0");
    fireEvent.change(minProfitInput, { target: { value: "50000" } });

    await waitFor(() =>
      expect(api.getPeriodicProfit).toHaveBeenLastCalledWith(
        expect.objectContaining({ minProfit: 50000 }),
      ),
    );

    // Below-profit filter (maxProfit & maxMargin)
    const maxProfitInput = screen.getByPlaceholderText("مثلاً 1000000");
    fireEvent.change(maxProfitInput, { target: { value: "250000" } });
    await waitFor(() =>
      expect(api.getPeriodicProfit).toHaveBeenLastCalledWith(
        expect.objectContaining({ maxProfit: 250000 }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "حاشیه زیر ۱۰٪" }));
    await waitFor(() =>
      expect(api.getPeriodicProfit).toHaveBeenLastCalledWith(
        expect.objectContaining({ maxMargin: 10 }),
      ),
    );

    // Debtors filter + drill-down links
    const debtorsTab = screen.getByRole("tab", { name: "بدهکاران" });
    fireEvent.mouseDown(debtorsTab);
    fireEvent.click(debtorsTab);
    const debtorLink = await screen.findByRole("link", { name: "کارگاه چوب نمونه" });
    expect(debtorLink.getAttribute("href")).toBe("/admin/customers/cust-1");
    const minDebtInput = screen.getByPlaceholderText("مثلاً 10000000");
    fireEvent.change(minDebtInput, { target: { value: "2000000" } });
    await waitFor(() =>
      expect(api.getDebtors).toHaveBeenLastCalledWith(
        expect.objectContaining({ minDebt: 2000000 }),
      ),
    );

    // Low Stock filter + drill-down links
    const lowStockTab = screen.getByRole("tab", { name: "موجودی زیر حد" });
    fireEvent.mouseDown(lowStockTab);
    fireEvent.click(lowStockTab);
    const lowLink = await screen.findByRole("link", { name: "نوار PVC سفید ۲ میل" });
    expect(lowLink.getAttribute("href")).toContain("/admin/inventory?q=PVC-2MM");
    const minShortageInput = screen.getByPlaceholderText("مثلاً 5");
    fireEvent.change(minShortageInput, { target: { value: "10" } });
    await waitFor(() =>
      expect(api.getLowStock).toHaveBeenLastCalledWith(
        expect.objectContaining({ minShortage: 10 }),
      ),
    );

    // Suspicious Prices filter + drill-down links
    const suspiciousTab = screen.getByRole("tab", { name: "قیمت‌های مشکوک" });
    fireEvent.mouseDown(suspiciousTab);
    fireEvent.click(suspiciousTab);
    const susLink = await screen.findByRole("link", { name: "لولا آرام‌بند" });
    expect(susLink.getAttribute("href")).toContain("/admin/pricing?q=HINGE-01");
    fireEvent.click(screen.getByRole("button", { name: "نسبت ~۱۰× (تومان/ریال)" }));
    await waitFor(() =>
      expect(api.getSuspiciousPrices).toHaveBeenLastCalledWith(
        expect.objectContaining({ minRatio: 8, maxRatio: 12 }),
      ),
    );
  });
});
