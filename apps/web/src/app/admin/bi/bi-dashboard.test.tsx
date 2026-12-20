import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiException } from "@/lib/api-error-messages";
import { setCurrencyConfig } from "@/lib/currency";

const stateMocks = vi.hoisted(() => ({
  user: {
    id: "mgr-1",
    role: "MANAGER" as "ADMIN" | "MANAGER" | "SALES" | "STAFF",
    permissions: ["reports:view"],
    fullName: "مدیر نمونه",
  },
}));

const apiMocks = vi.hoisted(() => ({
  getBiExecutiveMetrics: vi.fn(),
  getInventoryValuationSummary: vi.fn(),
  getPeriodicProfit: vi.fn(),
  getPeriodicSales: vi.fn(),
  getSalesByCategory: vi.fn(),
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: any) => any) =>
    selector({
      user: stateMocks.user,
      hasRole: (...roles: string[]) => roles.includes(stateMocks.user.role),
    }),
}));

vi.mock("@/lib/api", () => apiMocks);

import BiDashboardPage from "./page";

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

function setupHappyBiMocks() {
  apiMocks.getBiExecutiveMetrics.mockResolvedValue({
    totalRevenue: 45_000_000,
    grossRevenue: 50_000_000,
    returnsAmount: 5_000_000,
    averageOrderValue: 12_500_000,
    invoiceCount: 4,
    productsCount: 25,
    categoriesCount: 6,
    prodOrdersCount: 10,
    productionFulfillmentRate: 80,
    repairOrdersCount: 5,
    repairCompletedCount: 3,
    repairRevenue: 9_000_000,
    repairEstimatedRevenue: 4_000_000,
    payrollExpense: 18_000_000,
    payrollMeta: {
      registeredExpense: 30_000_000,
      periodExpense: 18_000_000,
      isProrated: true,
      calculatedDays: 18,
      hasData: true,
    },
    costOfGoodsSold: 25_000_000,
    grossProfit: 15_000_000,
    grossProfitMargin: 37.5,
    inventoryTurnoverRatio: 1.5,
    customerRetentionRate: 60,
  });

  apiMocks.getPeriodicSales.mockResolvedValue({
    summary: {
      totalAmount: 50_000_000,
      returnsAmount: 5_000_000,
      returnCount: 1,
      netAmount: 45_000_000,
      invoiceCount: 4,
      averageInvoiceAmount: 12_500_000,
      financeCharge: 5_000_000,
      goodsAmount: 45_000_000,
    },
  });

  apiMocks.getPeriodicProfit.mockResolvedValue({
    summary: {
      totalRevenue: 45_000_000,
      goodsRevenue: 40_000_000,
      financeCharge: 5_000_000,
      totalCost: 25_000_000,
      grossProfit: 15_000_000,
      profitMarginPercent: 37.5,
      totalProfit: 20_000_000,
    },
  });

  apiMocks.getSalesByCategory.mockResolvedValue({
    summary: { totalSales: 45_000_000 },
    categories: [
      {
        categoryId: "cat-1",
        categoryName: "کابینت مدرن",
        color: "#2563eb",
        sharePercent: 100,
        totalAmount: 45_000_000,
        invoiceCount: 4,
        totalProfit: 15_000_000,
      },
    ],
  });

  apiMocks.getInventoryValuationSummary.mockResolvedValue({
    totalQuantity: 120,
    uniqueProductCount: 25,
    lowStockCount: 3,
  });
}

describe("BiDashboardPage (/admin/bi) — 07.09-F08 & 07.09-F11", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setCurrencyConfig({ stored: "TOMAN", panel: "TOMAN" });
    stateMocks.user = {
      id: "mgr-1",
      role: "MANAGER",
      permissions: ["reports:view"],
      fullName: "مدیر نمونه",
    };
    setupHappyBiMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("blocks non-ADMIN/MANAGER roles without calling BI endpoints", () => {
    stateMocks.user = {
      id: "staff-1",
      role: "STAFF",
      permissions: [],
      fullName: "پرسنل",
    };
    wrap(<BiDashboardPage />);
    expect(screen.getByText(/تنها برای مدیران ارشد/)).toBeTruthy();
    expect(apiMocks.getBiExecutiveMetrics).not.toHaveBeenCalled();
    expect(apiMocks.getPeriodicSales).not.toHaveBeenCalled();
  });

  it("07.09-F08: renders distinct loading state and never shows 'اطلاعات کافی نیست' when salesQ or metricsQ fails with 500, recovering cleanly on Retry", async () => {
    // 1. Loading state
    apiMocks.getBiExecutiveMetrics.mockImplementation(() => new Promise(() => {}));
    apiMocks.getPeriodicSales.mockImplementation(() => new Promise(() => {}));
    apiMocks.getPeriodicProfit.mockImplementation(() => new Promise(() => {}));
    apiMocks.getSalesByCategory.mockImplementation(() => new Promise(() => {}));
    apiMocks.getInventoryValuationSummary.mockImplementation(() => new Promise(() => {}));

    wrap(<BiDashboardPage />);
    expect(screen.getByText(/در حال دریافت شاخص‌های واقعی هوش تجاری/)).toBeTruthy();
    expect(screen.queryByText(/اطلاعات کافی نیست/)).toBeNull();
    cleanup();

    // 2. Partial failure: salesQ fails (500), metricsQ succeeds -> HR card payrollRatio MUST NOT say 'اطلاعات کافی نیست'!
    setupHappyBiMocks();
    apiMocks.getPeriodicSales.mockRejectedValueOnce(
      new ApiException(500, { error: "INTERNAL_ERROR", message: "خطای فروش" }),
    );

    wrap(<BiDashboardPage />);

    await waitFor(() => {
      expect(screen.getAllByText(/خطا در دریافت/i).length).toBeGreaterThan(0);
    });
    expect(screen.queryByText("اطلاعات کافی نیست")).toBeNull();

    // Retry recovers salesQ
    const retryBtns = screen.getAllByRole("button", { name: /تلاش مجدد/ });
    for (const btn of retryBtns) {
      fireEvent.click(btn);
    }
    expect((await screen.findAllByText(/۴۵٬۰۰۰٬۰۰۰/)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/٪۴۰/).length).toBeGreaterThanOrEqual(1);
    cleanup();

    // 3. Partial failure: metricsQ fails (500) -> Row 2 cards show error + Retry, never 'اطلاعات کافی نیست'
    setupHappyBiMocks();
    apiMocks.getBiExecutiveMetrics.mockRejectedValueOnce(
      new ApiException(500, { error: "INTERNAL_ERROR", message: "خطای متریک" }),
    );
    wrap(<BiDashboardPage />);

    await waitFor(() => {
      expect(screen.getAllByText(/خطا در دریافت/i).length).toBeGreaterThan(0);
    });
    expect(screen.queryByText("اطلاعات کافی نیست")).toBeNull();
  });

  it("07.09-F08: distinguishes 403 forbidden per-query from 500 error and genuine insufficient data ('اطلاعات کافی نیست')", async () => {
    // 1. Per-query 403 on profitQ and inventoryQ -> shows access denied without Retry on those cards
    apiMocks.getPeriodicProfit.mockRejectedValueOnce(
      new ApiException(403, { error: "FORBIDDEN", message: "عدم دسترسی سود" }),
    );
    apiMocks.getInventoryValuationSummary.mockRejectedValueOnce(
      new ApiException(403, { error: "FORBIDDEN", message: "عدم دسترسی انبار" }),
    );
    wrap(<BiDashboardPage />);

    await waitFor(() => {
      expect(screen.getAllByText(/عدم دسترسی \(۴۰۳\)/).length).toBeGreaterThanOrEqual(2);
    });
    cleanup();

    // 2. Genuine empty / insufficient data when all queries succeed with null metrics
    setupHappyBiMocks();
    apiMocks.getBiExecutiveMetrics.mockResolvedValueOnce({
      totalRevenue: 0,
      grossRevenue: 0,
      returnsAmount: 0,
      averageOrderValue: 0,
      invoiceCount: 0,
      productsCount: 0,
      categoriesCount: 0,
      prodOrdersCount: 0,
      productionFulfillmentRate: null,
      repairOrdersCount: 0,
      repairCompletedCount: 0,
      repairRevenue: 0,
      repairEstimatedRevenue: 0,
      payrollExpense: 0,
      payrollMeta: {
        registeredExpense: 0,
        periodExpense: 0,
        isProrated: false,
        calculatedDays: 0,
        hasData: false,
      },
      costOfGoodsSold: 0,
      grossProfit: 0,
      grossProfitMargin: null,
      inventoryTurnoverRatio: null,
      customerRetentionRate: null,
    });
    apiMocks.getSalesByCategory.mockResolvedValueOnce({
      summary: { totalSales: 0 },
      categories: [],
    });

    wrap(<BiDashboardPage />);
    expect((await screen.findAllByText("اطلاعات کافی نیست")).length).toBeGreaterThanOrEqual(4);
    expect(screen.getByText(/فروشی برای محاسبه سهم دسته‌بندی‌ها ثبت نشده است/)).toBeTruthy();
  });

  it("renders populated KPIs, prorated payroll metadata, category shares, and switches date ranges", async () => {
    wrap(<BiDashboardPage />);

    expect(await screen.findByText(/کابینت مدرن/)).toBeTruthy();
    expect(screen.getByText(/۱٫۵×|۱.۵×/)).toBeTruthy();
    expect(screen.getByText(/۱۸٬۰۰۰٬۰۰۰/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "این ماه" }));
    await waitFor(() => {
      expect(apiMocks.getBiExecutiveMetrics).toHaveBeenCalledTimes(2);
    });
  });

  it("07.09-F08: anchors Jalali month start & end bounds to Asia/Tehran (+03:30) regardless of browser timezone", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 2026-10-23T22:00:00Z = 1405-08-02 01:30 Tehran; Aban 1 1405 starts at 2026-10-22T20:30:00.000Z
    vi.setSystemTime(new Date("2026-10-23T22:00:00.000Z"));
    wrap(<BiDashboardPage />);

    fireEvent.click(screen.getByRole("button", { name: "این ماه" }));
    await waitFor(() => {
      const lastCall = apiMocks.getBiExecutiveMetrics.mock.calls.at(-1)?.[0];
      expect(lastCall?.startDate).toBe("2026-10-22T20:30:00.000Z");
      expect(lastCall?.endDate).toBe("2026-10-24T20:29:59.999Z");
    });
    vi.useRealTimers();
  });
});
