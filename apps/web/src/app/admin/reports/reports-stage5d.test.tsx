import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAuthStore } from "@/lib/auth-store";

const mockGetUnifiedOperationalReport = vi.fn().mockResolvedValue({
  range: { from: "2026-04-01T00:00:00.000Z", to: "2026-04-30T23:59:59.999Z" },
  quality: { availability: "NO_DATA" },
  kartablSla: { availability: "NO_DATA" },
  bulletinCompliance: { availability: "NO_DATA" },
  workforceAvailability: { availability: "UNAUTHORIZED" },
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
  getChequesReport: vi.fn().mockResolvedValue({
    summary: { totalAmount: 0, totalCount: 0 },
    cheques: { data: [], total: 0 },
  }),
  getDebtors: vi.fn().mockResolvedValue({
    summary: { totalCreditBalance: 0, overdue: 0 },
    debtors: { data: [], total: 0 },
  }),
  getLowStock: vi.fn().mockResolvedValue({
    summary: { totalLowStockItems: 0 },
    items: { data: [], total: 0 },
  }),
  getSuspiciousPrices: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  getPeriodicProfit: vi.fn().mockResolvedValue({
    summary: { grossProfit: 0, profitMarginPercent: 0, financeCharge: 0 },
    items: { data: [], meta: { lastPage: 1 } },
  }),
  getPeriodicSales: vi.fn().mockResolvedValue({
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
  }),
  getProductPerformance: vi.fn().mockResolvedValue({ products: { data: [], total: 0 } }),
  getSalesByCategory: vi.fn().mockResolvedValue({ categories: [] }),
  getSellerPerformance: vi.fn().mockResolvedValue({ sellers: { data: [], total: 0 } }),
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

describe("STAB-67: ReportsPage unified_ops tab permission gating", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    useAuthStore.setState({ token: null, user: null });
  });

  it("allows STAFF with reports:view permission to see and open unified_ops tab while keeping cheque/workshop manager-only controls hidden", async () => {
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

    const unifiedTab = screen.getByRole("tab", { name: "عملکرد، کیفیت و کارتابل" });
    expect(unifiedTab).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "کارگاه و CRM" })).toBeNull();

    fireEvent.mouseDown(unifiedTab, { button: 0 });
    fireEvent.click(unifiedTab);

    await waitFor(() => {
      expect(mockGetUnifiedOperationalReport).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByTestId("unified-operations-report")).toBeTruthy();
  });

  it("hides unified_ops tab for STAFF without reports:view permission", () => {
    useAuthStore.setState({
      token: "tok-staff-no",
      user: {
        id: "staff-2",
        username: "worker",
        fullName: "کارگر",
        role: "STAFF",
        permissions: [],
      },
    });

    renderReportsPage();

    expect(screen.queryByRole("tab", { name: "عملکرد، کیفیت و کارتابل" })).toBeNull();
  });

  it("shows unified_ops tab for MANAGER even without explicit permissions array", () => {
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

    expect(screen.getByRole("tab", { name: "عملکرد، کیفیت و کارتابل" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "کارگاه و CRM" })).toBeTruthy();
  });
});
