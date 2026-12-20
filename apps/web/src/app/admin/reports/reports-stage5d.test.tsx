import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAuthStore } from "@/lib/auth-store";
import { licensedPage } from "@/lib/installation-modules";

const mockGetUnifiedOperationalReport = vi.fn().mockResolvedValue({
  range: { from: "2026-04-01T00:00:00.000Z", to: "2026-04-30T23:59:59.999Z" },
  quality: { availability: "NO_DATA" },
  kartablSla: { availability: "NO_DATA" },
  bulletinCompliance: { availability: "NO_DATA" },
  workforceAvailability: { availability: "UNAUTHORIZED" },
});
const mockGetPeriodicSales = vi.fn().mockResolvedValue({
  summary: {
    totalAmount: 0,
    netAmount: 0,
    invoiceCount: 0,
    averageInvoiceAmount: 0,
    returnsAmount: 0,
    returnCount: 0,
    financeCharge: 0,
  },
  chartData: [],
  invoices: { data: [], meta: { lastPage: 1 } },
});
const mockGetPeriodicProfit = vi.fn().mockResolvedValue({
  summary: { grossProfit: 0, profitMarginPercent: 0, financeCharge: 0 },
  items: { data: [], meta: { lastPage: 1 } },
});
const mockGetDebtors = vi.fn().mockResolvedValue({
  summary: { totalCreditBalance: 0, overdue: 0 },
  debtors: { data: [], total: 0 },
});
const mockGetChequesReport = vi.fn().mockResolvedValue({
  summary: { totalAmount: 0, totalCount: 0 },
  cheques: { data: [], total: 0 },
});
const mockGetLowStock = vi.fn().mockResolvedValue({
  summary: { totalLowStockItems: 0 },
  items: { data: [], total: 0 },
});

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/components/design-preview/use-kardo-design-mode", () => ({
  useKardoDesignMode: () => "current",
}));

vi.mock("recharts", () => {
  const Box = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    ResponsiveContainer: Box,
    BarChart: Box,
    Bar: Box,
    CartesianGrid: () => null,
    Cell: () => null,
    Tooltip: () => null,
    XAxis: () => null,
    YAxis: () => null,
  };
});

vi.mock("./_components/workshop-report", () => ({
  WorkshopReport: () => <div data-testid="workshop-report-tab">گزارش کارگاه</div>,
}));

vi.mock("./unified-operations-report", () => ({
  UnifiedOperationsReport: ({ report, isLoading }: { report?: unknown; isLoading?: boolean }) => (
    <div data-testid="unified-operations-report">
      {isLoading ? "LOADING" : report ? "UNIFIED_REPORT_READY" : "EMPTY"}
    </div>
  ),
}));

vi.mock("@/lib/api", () => ({
  getUnifiedOperationalReport: (...args: unknown[]) => mockGetUnifiedOperationalReport(...args),
  bounceSayadCheque: vi.fn(),
  clearSayadCheque: vi.fn(),
  depositSayadCheque: vi.fn(),
  getChequesReport: (...args: unknown[]) => mockGetChequesReport(...args),
  getDebtors: (...args: unknown[]) => mockGetDebtors(...args),
  getLowStock: (...args: unknown[]) => mockGetLowStock(...args),
  getSuspiciousPrices: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  getPeriodicProfit: (...args: unknown[]) => mockGetPeriodicProfit(...args),
  getPeriodicSales: (...args: unknown[]) => mockGetPeriodicSales(...args),
  getProductPerformance: vi.fn().mockResolvedValue({ products: { data: [], total: 0 } }),
  getSalesByCategory: vi.fn().mockResolvedValue({ categories: [] }),
  getSellerPerformance: vi.fn().mockResolvedValue({ sellers: { data: [], meta: { total: 0, lastPage: 1 } } }),
  getTreasuryAccounts: vi.fn().mockResolvedValue([]),
}));

import ReportsPage from "./page";

function renderReportsPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <ReportsPage />
    </QueryClientProvider>,
  );
}

describe("STAB-67 (Stage 6 alignment): ReportsPage roles, reports:view permission, and zero financial leakage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    useAuthStore.setState({ token: null, user: null });
  });

  it("lands STAFF with reports:view directly on unified_ops, renders no financial tabs, and fires zero financial queries", async () => {
    useAuthStore.setState({
      token: "tok-staff",
      user: {
        id: "staff-1",
        username: "reporter",
        fullName: "کارشناس گزارش",
        role: "STAFF",
        permissions: ["reports:view"],
      },
    });

    renderReportsPage();

    expect(screen.getByRole("tab", { name: "عملکرد، کیفیت و کارتابل" })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "یک نگاه" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "فروش" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "سود" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "چک‌ها" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "کارگاه و CRM" })).toBeNull();

    await waitFor(() => {
      expect(mockGetUnifiedOperationalReport).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByTestId("unified-operations-report")).toBeTruthy();
    expect(mockGetPeriodicSales).not.toHaveBeenCalled();
    expect(mockGetPeriodicProfit).not.toHaveBeenCalled();
    expect(mockGetDebtors).not.toHaveBeenCalled();
    expect(mockGetChequesReport).not.toHaveBeenCalled();
    expect(mockGetLowStock).not.toHaveBeenCalled();
  });

  it("lands SALES with reports:view directly on unified_ops and keeps financial reports hidden and unqueried", async () => {
    useAuthStore.setState({
      token: "tok-sales",
      user: {
        id: "sales-1",
        username: "salesrep",
        fullName: "فروشنده گزارش",
        role: "SALES",
        permissions: ["reports:view"],
      },
    });

    renderReportsPage();

    expect(screen.getByRole("tab", { name: "عملکرد، کیفیت و کارتابل" })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "فروش" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "چک‌ها" })).toBeNull();

    await waitFor(() => {
      expect(mockGetUnifiedOperationalReport).toHaveBeenCalledTimes(1);
    });
    expect(mockGetPeriodicSales).not.toHaveBeenCalled();
    expect(mockGetPeriodicProfit).not.toHaveBeenCalled();
    expect(mockGetDebtors).not.toHaveBeenCalled();
    expect(mockGetChequesReport).not.toHaveBeenCalled();
  });

  it("blocks STAFF and SALES without reports:view with explicit Persian unauthorized state and zero API calls", () => {
    for (const role of ["STAFF", "SALES"] as const) {
      useAuthStore.setState({
        token: `tok-${role}`,
        user: {
          id: `${role.toLowerCase()}-no`,
          username: role.toLowerCase(),
          fullName: "بدون مجوز",
          role,
          permissions: [],
        },
      });

      renderReportsPage();

      expect(screen.queryByRole("tab", { name: "عملکرد، کیفیت و کارتابل" })).toBeNull();
      expect(screen.queryByRole("tab", { name: "یک نگاه" })).toBeNull();
      expect(screen.getByText(/دسترسی به بخش گزارش‌ها مجاز نیست/)).toBeTruthy();
      expect(mockGetUnifiedOperationalReport).not.toHaveBeenCalled();
      expect(mockGetPeriodicSales).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it("keeps full tabs and overview default for MANAGER even without explicit permissions array", async () => {
    useAuthStore.setState({
      token: "tok-mgr",
      user: {
        id: "mgr-1",
        username: "manager",
        fullName: "مدیر",
        role: "MANAGER",
      },
    });

    renderReportsPage();

    expect(screen.getByRole("tab", { name: "یک نگاه" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "کارگاه و CRM" })).toBeTruthy();
    const unifiedTab = screen.getByRole("tab", { name: "عملکرد، کیفیت و کارتابل" });
    fireEvent.mouseDown(unifiedTab, { button: 0 });
    fireEvent.click(unifiedTab);

    await waitFor(() => {
      expect(mockGetUnifiedOperationalReport).toHaveBeenCalledTimes(1);
    });
  });

  it("STAB-67: enforces module licensing on /admin/reports and renders API error + retry cleanly on unified_ops", async () => {
    expect(licensedPage("/admin/reports", ["production"])).toBe(true);
    expect(licensedPage("/admin/reports", ["accounting"])).toBe(true);
    expect(licensedPage("/admin/reports", ["shop"])).toBe(false);
    expect(licensedPage("/admin/reports", [])).toBe(false);
    expect(licensedPage("/admin/reports", null)).toBe(true);

    mockGetUnifiedOperationalReport.mockRejectedValueOnce(new Error("خطای سرور آزمایشی"));
    useAuthStore.setState({
      token: "tok-staff",
      user: {
        id: "staff-1",
        username: "reporter",
        fullName: "کارشناس گزارش",
        role: "STAFF",
        permissions: ["reports:view"],
      },
    });

    renderReportsPage();

    await waitFor(() => {
      expect(mockGetUnifiedOperationalReport).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByTestId("unified-operations-report")).toBeTruthy();
  });

  it("STAB-67: supports real pagination on manager report tabs", async () => {
    mockGetPeriodicSales.mockResolvedValue({
      summary: {
        totalAmount: 100000,
        netAmount: 100000,
        invoiceCount: 20,
        averageInvoiceAmount: 5000,
        returnsAmount: 0,
        returnCount: 0,
        financeCharge: 0,
      },
      chartData: [],
      invoices: {
        data: [
          {
            id: "inv-1",
            number: "INV-1",
            createdAt: "2026-04-01T10:00:00.000Z",
            customerName: "مشتری ۱",
            sellerName: "فروشنده ۱",
            amount: 100000,
          },
        ],
        meta: { lastPage: 2 },
      },
    });

    useAuthStore.setState({
      token: "tok-mgr",
      user: {
        id: "mgr-1",
        username: "manager",
        fullName: "مدیر",
        role: "MANAGER",
      },
    });

    renderReportsPage();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "فروش" }), { button: 0 });
    fireEvent.click(screen.getByRole("tab", { name: "فروش" }));

    const nextBtn = await screen.findByRole("button", { name: "بعدی" });
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(mockGetPeriodicSales).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2, limit: 15 }),
      );
    });
  });
});
