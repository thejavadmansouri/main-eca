import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiException } from "@/lib/api-error-messages";
import { setCurrencyConfig } from "@/lib/currency";

const stateMocks = vi.hoisted(() => ({
  user: {
    id: "mgr-1",
    username: "manager1",
    fullName: "مدیر نمونه",
    role: "MANAGER" as "ADMIN" | "MANAGER" | "SALES" | "STAFF",
    permissions: ["reports:view"],
  },
  designMode: "proposed" as "proposed" | "classic",
  push: vi.fn(),
}));

const apiMocks = vi.hoisted(() => ({
  getAdminDashboard: vi.fn(),
  getPeriodicSales: vi.fn(),
  getPeriodicProfit: vi.fn(),
  getChequesReport: vi.fn(),
  getCrmLeads: vi.fn(),
  getWoodOrders: vi.fn(),
  getShortages: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: stateMocks.push }),
  usePathname: () => "/admin",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: any) => any) =>
    selector({
      user: stateMocks.user,
      hasRole: (...roles: string[]) => roles.includes(stateMocks.user.role),
    }),
}));

vi.mock("@/components/design-preview/use-kardo-design-mode", () => ({
  useKardoDesignMode: () => stateMocks.designMode,
}));

vi.mock("@/lib/api", () => apiMocks);

vi.mock("./onboarding/_components/dashboard-onboarding-banner", () => ({
  DashboardOnboardingBanner: () => null,
}));

vi.mock("./_components/live-ops-card", () => ({
  LiveOpsCard: () => <div data-testid="live-ops-stub" />,
}));

import AdminHome from "./page";

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

function setupHappyMocks() {
  apiMocks.getAdminDashboard.mockResolvedValue({
    at: "2026-12-15T10:00:00.000Z",
    salesToday: { count: 2, total: 10_000_000 },
    ordersInProgress: 3,
    machinesDown: 0,
    openWorkOrders: 1,
    openShortages: 1,
    dueServiceCount: 0,
    dueServiceItems: [],
    expiringLotsCount: 0,
    expiringLots: [],
    lowStockCount: 0,
  });
  apiMocks.getPeriodicSales.mockResolvedValue({
    summary: {
      invoiceCount: 4,
      totalAmount: 55_000_000,
      returnsAmount: 5_000_000,
      netAmount: 50_000_000,
      financeCharge: 5_000_000,
      averageInvoiceAmount: 12_500_000,
    },
  });
  apiMocks.getPeriodicProfit.mockResolvedValue({
    summary: {
      totalRevenue: 50_000_000,
      goodsRevenue: 45_000_000,
      financeCharge: 5_000_000,
      totalCost: 25_000_000,
      grossProfit: 20_000_000,
      profitMarginPercent: 44.4,
      totalProfit: 25_000_000,
    },
  });
  apiMocks.getChequesReport.mockResolvedValue({
    summary: { totalCount: 1, totalAmount: 12_000_000 },
    cheques: {
      data: [
        {
          id: "ch-1",
          number: "123456",
          bankName: "ملت",
          holderName: "رضایی",
          amount: 12_000_000,
          dueDate: "2026-12-20T00:00:00.000Z",
        },
      ],
    },
  });
  apiMocks.getCrmLeads.mockResolvedValue([
    {
      id: "lead-1",
      title: "پروژه کابینت نیاوران",
      contactName: "کریمی",
      contactPhone: "09120000000",
      stage: "PROPOSAL",
      probability: 80,
      estimatedValue: 100_000_000,
    },
  ]);
  apiMocks.getWoodOrders.mockResolvedValue([
    {
      id: "wo-1",
      code: "WO-101",
      projectTitle: "کمد دیواری",
      status: "IN_PROGRESS",
      currentStage: "برش",
      progressPercent: 0,
    },
  ]);
  apiMocks.getShortages.mockResolvedValue([
    {
      id: "sh-1",
      productName: "ورق ام‌دی‌اف سفید",
      quantity: 12,
    },
  ]);
}

describe("AdminHome (/admin) — 07.09-F02, 07.09-F03, 07.09-F09", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    setCurrencyConfig({ stored: "TOMAN", panel: "TOMAN" });
    stateMocks.designMode = "proposed";
    stateMocks.user = {
      id: "mgr-1",
      username: "manager1",
      fullName: "مدیر نمونه",
      role: "MANAGER",
      permissions: ["reports:view"],
    };
    setupHappyMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("07.09-F02: formats monetary values via money() + unitLabel() without 10x error and unifies grossProfit + transparent financeCharge across classic & proposed modes", async () => {
    // 1. Proposed mode: grossProfit = 20,000,000 + transparent financeCharge = 5,000,000
    stateMocks.designMode = "proposed";
    wrap(<AdminHome />);

    expect(await screen.findByText(/۲۰٬۰۰۰٬۰۰۰/)).toBeTruthy();
    expect(screen.getByText(/۵٬۰۰۰٬۰۰۰/)).toBeTruthy();
    expect(screen.getAllByText(/۱۰۰٬۰۰۰٬۰۰۰/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/۱۰ م\.ت/)).toBeNull();
    cleanup();

    // 2. Classic mode: same grossProfit (20,000,000) & transparent financeCharge (5,000,000), NOT 25,000,000 as headline gross profit
    stateMocks.designMode = "classic";
    wrap(<AdminHome />);

    expect(await screen.findByText(/۲۰٬۰۰۰٬۰۰۰/)).toBeTruthy();
    expect(screen.getByText(/۵٬۰۰۰٬۰۰۰/)).toBeTruthy();
    expect(screen.queryByText(/^۲۵٬۰۰۰٬۰۰۰$/)).toBeNull();
    cleanup();

    // 3. Classic mode SALES cockpit: estimatedValue=100,000,000 displays 100,000,000 تومان
    stateMocks.user = {
      id: "sales-1",
      username: "seller1",
      fullName: "فروشنده",
      role: "SALES",
      permissions: ["sales:pos", "crm:view"],
    };
    wrap(<AdminHome />);
    expect(await screen.findByText(/۱۰۰٬۰۰۰٬۰۰۰\s*تومان/)).toBeTruthy();
  });

  it("07.09-F03: distinguishes loading, 500 error + Retry, 403 forbidden, and real empty/0 states in isProposed mode", async () => {
    // 1. Loading state: never shows 0 or safe-warehouse while pending
    apiMocks.getPeriodicSales.mockImplementation(() => new Promise(() => {}));
    apiMocks.getShortages.mockImplementation(() => new Promise(() => {}));

    wrap(<AdminHome />);
    expect(screen.getAllByText(/در حال بارگذاری/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/انبار در وضعیت امن است/)).toBeNull();
    expect(screen.queryByText(/کسری بحرانی در انبار وجود ندارد/)).toBeNull();
    cleanup();

    // 2. 500 error on getPeriodicSales and getShortages + Retry recovery
    setupHappyMocks();
    apiMocks.getPeriodicSales.mockRejectedValueOnce(
      new ApiException(500, { error: "INTERNAL_ERROR", message: "خطای سرور" }),
    );
    apiMocks.getShortages.mockRejectedValueOnce(
      new ApiException(500, { error: "INTERNAL_ERROR", message: "خطای سرور" }),
    );
    apiMocks.getChequesReport.mockRejectedValueOnce(
      new ApiException(403, { error: "FORBIDDEN", message: "عدم دسترسی" }),
    );

    wrap(<AdminHome />);

    // Open shortages follow-up tab
    const shortagesTab = await screen.findByRole("tab", { name: /کسری‌ها/ });
    fireEvent.click(shortagesTab);

    await waitFor(() => {
      expect(screen.getAllByText(/خطا/).length).toBeGreaterThan(0);
    });
    // Must NOT show false green empty message on 500 error!
    expect(screen.queryByText(/کسری بحرانی در انبار وجود ندارد/)).toBeNull();
    // 403 cheque KPI tile must show distinct access-denied state, not 0
    expect(screen.getAllByText(/عدم دسترسی/).length).toBeGreaterThan(0);

    // Click retry on shortages panel and recover to real data
    for (const btn of screen.getAllByRole("button", { name: /تلاش مجدد|تلاش دوباره/ })) {
      fireEvent.click(btn);
    }
    expect(await screen.findByText("ورق ام‌دی‌اف سفید")).toBeTruthy();
  });

  it("07.09-F03: enforces role restrictions (SALES/STAFF hide unauthorized financial cards & POS button for STAFF) and widget customization / cockpit switching in isProposed", async () => {
    // 1. STAFF user in isProposed: no POS button, no sales/profit/cheques zero cards
    stateMocks.user = {
      id: "staff-1",
      username: "worker1",
      fullName: "اپراتور برش",
      role: "STAFF",
      permissions: ["wood:orders", "workshop:supervisor"],
    };
    wrap(<AdminHome />);
    expect((await screen.findAllByText(/سفارش‌های کارگاه چوب/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/فاکتور فروش جدید/)).toBeNull();
    expect(screen.queryByText(/فروش خالص/)).toBeNull();
    expect(screen.queryByText(/سود ناخالص/)).toBeNull();
    expect(screen.queryByText(/چک‌های صیادی در جریان/)).toBeNull();
    cleanup();

    // 2. SALES user in isProposed: POS button visible, no sales/profit/cheques zero cards
    stateMocks.user = {
      id: "sales-2",
      username: "seller2",
      fullName: "کارشناس فروش",
      role: "SALES",
      permissions: ["sales:pos", "crm:view"],
    };
    wrap(<AdminHome />);
    expect(await screen.findByText(/فاکتور فروش جدید/)).toBeTruthy();
    expect(screen.queryByText(/فروش خالص/)).toBeNull();
    expect(screen.queryByText(/چک‌های صیادی در جریان/)).toBeNull();
    cleanup();

    // 3. MANAGER disables 'cheques' in customizer -> cheques KPI & tab disappear in isProposed
    stateMocks.user = {
      id: "mgr-cust",
      username: "mgrcust",
      fullName: "مدیر ارشد",
      role: "MANAGER",
      permissions: ["reports:view"],
    };
    wrap(<AdminHome />);
    expect(await screen.findByText(/چک‌های صیادی در جریان/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /شخصی‌سازی/ }));
    const chequeToggle = await screen.findByRole("button", { name: /چک‌های صیادی و نقدینگی/ });
    fireEvent.click(chequeToggle);
    fireEvent.click(screen.getAllByRole("button", { name: "بستن" })[0]);

    await waitFor(() => {
      expect(screen.queryByText(/چک‌های صیادی در جریان/)).toBeNull();
      expect(screen.queryByRole("tab", { name: /چک‌ها/ })).toBeNull();
    });

    // 4. MANAGER switches cockpit to SALES in isProposed -> view changes to Sales cockpit
    fireEvent.click(screen.getByRole("button", { name: "فروش" }));
    expect(await screen.findByText(/فرصت‌های نیازمند اقدام امروز واحد فروش/)).toBeTruthy();
  });

  it("07.09-F09: eliminates fake defaults (quantity=12 & 0, holderName, 0% progress width, user-scoped widget prefs, permission-based cockpit, no unconfigured 25% target)", async () => {
    // 1. Proposed mode: shortage quantity=12 (not 1), cheque holderName='رضایی', no hardcoded 'حاشیه هدف: بالای ۲۵٪'
    apiMocks.getShortages.mockResolvedValue([
      { id: "sh-12", productName: "پیچ ام‌دی‌اف", quantity: 12 },
      { id: "sh-0", productName: "چسب", quantity: 0 },
    ]);
    wrap(<AdminHome />);

    fireEvent.click(await screen.findByRole("tab", { name: /کسری‌ها/ }));
    expect(await screen.findByText(/کسری ۱۲/)).toBeTruthy();
    expect(screen.getByText(/کسری ۰/)).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /چک‌ها/ }));
    expect(await screen.findByText(/رضایی/)).toBeTruthy();
    expect(screen.queryByText(/حاشیه هدف: بالای ۲۵٪/)).toBeNull();

    // Disable cheques as mgr-1 -> stored under user.id key, MUST NOT leak to mgr-2!
    fireEvent.click(screen.getByRole("button", { name: /شخصی‌سازی/ }));
    fireEvent.click(await screen.findByRole("button", { name: /چک‌های صیادی و نقدینگی/ }));
    fireEvent.click(screen.getAllByRole("button", { name: "بستن" })[0]);
    expect(localStorage.getItem("kardo:exec-widgets-v2:mgr-1")).toBeTruthy();
    expect(localStorage.getItem("kardo:exec-widgets-v2")).toBeNull();
    cleanup();

    // User switches to mgr-2 -> cheques widget is enabled again!
    stateMocks.user = {
      id: "mgr-2",
      username: "manager2",
      fullName: "مدیر دوم",
      role: "MANAGER",
      permissions: ["reports:view"],
    };
    wrap(<AdminHome />);
    expect(await screen.findByText(/چک‌های صیادی در جریان/)).toBeTruthy();
    cleanup();

    // 2. Classic mode: wood order with progressPercent: 0 has width: 0% (never 5%), and no 'حاشیه هدف: بالای ۲۵٪'
    stateMocks.designMode = "classic";
    const { container } = wrap(<AdminHome />);
    expect(await screen.findByText("کمد دیواری")).toBeTruthy();
    expect(screen.queryByText(/حاشیه هدف: بالای ۲۵٪/)).toBeNull();
    const zeroBar = container.querySelector('[style*="width: 0%"]');
    expect(zeroBar).toBeTruthy();
    expect(container.querySelector('[style*="width: 5%"]')).toBeNull();
    cleanup();

    // 3. STAFF cockpit detection relies on permissions, NEVER fullName='انبار' or username='driver'
    stateMocks.user = {
      id: "staff-trap",
      username: "driver_test",
      fullName: "مسئول انبار آزمایشی",
      role: "STAFF",
      permissions: ["wood:orders", "workshop:supervisor"],
    };
    wrap(<AdminHome />);
    // Because permissions are workshop-only, must render SHOPFLOOR cockpit, NOT WAREHOUSE!
    expect(await screen.findByText(/اسکن قطعات در ایستگاه کاری/)).toBeTruthy();
    expect(screen.queryByText(/حواله بارگیری و رانندگان/)).toBeNull();
  });
});
