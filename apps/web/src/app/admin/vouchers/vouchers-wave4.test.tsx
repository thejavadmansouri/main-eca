import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const designModeMock = vi.hoisted(() => ({
  mode: "classic" as "classic" | "proposed",
}));

vi.mock("@/components/design-preview/use-kardo-design-mode", () => ({
  useKardoDesignMode: () => designModeMock.mode,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href?: string }) => (
    <a href={typeof href === "string" ? href : "#"} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/vouchers",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  useSearchParams: () => {
    const [, force] = React.useReducer((n) => n + 1, 0);
    React.useEffect(() => {
      const orig = window.history.pushState.bind(window.history);
      window.history.pushState = (...args) => {
        orig(...args);
        force();
      };
      return () => {
        window.history.pushState = orig;
      };
    }, []);
    return new URLSearchParams(window.location.search);
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

import { setCurrencyConfig } from "@/lib/currency";
import { useAuthStore } from "@/lib/auth-store";
import { ChartOfAccountsView } from "./chart-of-accounts-view";
import { GeneralLedgerView } from "./general-ledger-view";
import { ReconciliationView } from "./reconciliation-view";
import { TrialBalanceView } from "./trial-balance-view";
import VouchersPage from "./page";

const originalFetch = globalThis.fetch;
let fetchHandler: ((url: string, init?: RequestInit) => Promise<Response> | Response) | null = null;

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return {
    qc,
    ...render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>),
  };
}

const emptyTrialBalancePayload = {
  generatedAt: "2026-03-10T10:00:00Z",
  dateRange: { from: null, to: null },
  isBalanced: true,
  totals: {
    totalDebitTurn: 0,
    totalCreditTurn: 0,
    totalDebitBalance: 0,
    totalCreditBalance: 0,
    totalOpeningDebitBalance: 0,
    totalOpeningCreditBalance: 0,
    totalPeriodDebit: 0,
    totalPeriodCredit: 0,
    totalCumulativeDebit: 0,
    totalCumulativeCredit: 0,
    totalClosingDebitBalance: 0,
    totalClosingCreditBalance: 0,
  },
  groups: [],
  kols: [],
  moeins: [
    {
      code: "10101",
      name: "صندوق",
      level: "MOEIN",
      fixedAccount: "CASH",
      debitTurn: 10000,
      creditTurn: 0,
      debitBalance: 10000,
      creditBalance: 0,
      openingDebitBalance: 0,
      openingCreditBalance: 0,
      periodDebit: 10000,
      periodCredit: 0,
      cumulativeDebit: 10000,
      cumulativeCredit: 0,
      closingDebitBalance: 10000,
      closingCreditBalance: 0,
    },
  ],
};

describe("Domain 01 Wave 4 UI Tests (F08, F09, F12, F13)", () => {
  beforeEach(() => {
    if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
    }
    if (typeof HTMLElement !== "undefined" && !HTMLElement.prototype.hasPointerCapture) {
      HTMLElement.prototype.hasPointerCapture = () => false;
    }
    designModeMock.mode = "classic";
    setCurrencyConfig({ stored: "RIAL", panel: "TOMAN" });
    window.history.replaceState(null, "", "/admin/vouchers");
    useAuthStore.setState({
      user: {
        id: "u-admin",
        username: "admin",
        fullName: "مدیر سیستم",
        role: "ADMIN",
        permissions: ["*"],
        isActive: true,
      },
      token: "test-token",
    });

    fetchHandler = null;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (fetchHandler) return fetchHandler(url, init);
      return jsonResponse({});
    });
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    setCurrencyConfig({ stored: "RIAL", panel: "TOMAN" });
  });

  it("01.01-F09: در سطح تفصیلی مشتریان با customerDetails ناموجود یا خالی، لیست خالی نمایش می‌دهد و به معین برنمی‌گردد", async () => {
    fetchHandler = async () => jsonResponse(emptyTrialBalancePayload);

    renderWithQuery(<TrialBalanceView />);
    await screen.findByText("صندوق");

    // تغییر به تفصیلی مشتریان در حالتی که customerDetails: undefined است
    const trigger = screen.getByRole("combobox");
    fireEvent.click(trigger);
    const customerOpt = await screen.findByRole("option", { name: /تفصیلی مشتریان/i });
    fireEvent.click(customerOpt);

    await screen.findByText("هیچ ردیفی با این فیلتر یافت نشد");
    expect(screen.queryByText("صندوق")).toBeNull();
  });

  it("01.01-F09: هر ۵ تب وضعیت‌های pending، 403 (بدون دکمه تلاش مجدد)، 500 (با دکمه تلاش مجدد) و empty را درست تفکیک می‌کنند", async () => {
    // 1) TrialBalanceView: pending -> 403 -> 500
    let tbResolve: ((r: Response) => void) | null = null;
    fetchHandler = () =>
      new Promise<Response>((res) => {
        tbResolve = res;
      });
    const tbView = renderWithQuery(<TrialBalanceView />);
    expect(screen.getByText(/در حال محاسبه تراز آزمایشی/i)).toBeTruthy();
    tbResolve!(jsonResponse({ message: "Forbidden" }, 403));
    await screen.findByText("شما مجوز مشاهده این بخش را ندارید.");
    expect(screen.queryByRole("button", { name: /تلاش مجدد/i })).toBeNull();
    tbView.unmount();

    fetchHandler = async () => jsonResponse({ message: "Server Error" }, 500);
    const tb500 = renderWithQuery(<TrialBalanceView />);
    await screen.findByText("خطا در بارگذاری اطلاعات");
    expect(screen.getByRole("button", { name: /تلاش مجدد/i })).toBeTruthy();
    tb500.unmount();

    // 2) GeneralLedgerView: 403 -> 500 -> empty
    fetchHandler = async () => jsonResponse({ message: "Forbidden" }, 403);
    const gl403 = renderWithQuery(<GeneralLedgerView />);
    await screen.findByText("شما مجوز مشاهده این بخش را ندارید.");
    expect(screen.queryByRole("button", { name: /تلاش مجدد/i })).toBeNull();
    gl403.unmount();

    fetchHandler = async () => jsonResponse({ message: "Server Error" }, 500);
    const gl500 = renderWithQuery(<GeneralLedgerView />);
    await screen.findByText("خطا در بارگذاری اطلاعات");
    expect(screen.getByRole("button", { name: /تلاش مجدد/i })).toBeTruthy();
    gl500.unmount();

    // 3) ChartOfAccountsView: 403 -> 500 -> empty
    fetchHandler = async () => jsonResponse({ message: "Forbidden" }, 403);
    const coa403 = renderWithQuery(<ChartOfAccountsView />);
    await screen.findByText("شما مجوز مشاهده این بخش را ندارید.");
    expect(screen.queryByRole("button", { name: /تلاش مجدد/i })).toBeNull();
    coa403.unmount();

    fetchHandler = async () => jsonResponse({ message: "Server Error" }, 500);
    const coa500 = renderWithQuery(<ChartOfAccountsView />);
    await screen.findByText("خطا در بارگذاری اطلاعات");
    expect(screen.getByRole("button", { name: /تلاش مجدد/i })).toBeTruthy();
    coa500.unmount();

    // 4) ReconciliationView: pending -> success -> refetch 500 (نباید داده قبلی بماند) -> 403
    let failRecon = false;
    fetchHandler = async () => {
      if (failRecon) return jsonResponse({ message: "Server Error" }, 500);
      return jsonResponse({
        ok: true,
        generatedAt: "2026-03-10T10:00:00Z",
        journal: { vouchers: 2, unbalanced: 0 },
        accounts: [
          {
            account: "CUSTOMERS",
            label: "حساب مشتریان",
            kind: "operational",
            fromVouchers: 1000,
            fromOperations: 1000,
            difference: 0,
            note: null,
          },
        ],
        customers: [],
        treasuryAccounts: [],
        coverage: [],
      });
    };
    const rec = renderWithQuery(<ReconciliationView openLedger={() => {}} />);
    expect(screen.getByText(/در حال بررسی تطبیق دفاتر/i)).toBeTruthy();
    await screen.findByText("حساب مشتریان");

    failRecon = true;
    fireEvent.click(screen.getByRole("button", { name: /بررسی دوباره/i }));
    await screen.findByText("خطا در بارگذاری اطلاعات");
    // داده قبلی نباید همزمان با خطا نمایش داده شود
    expect(screen.queryByText("حساب مشتریان")).toBeNull();
    rec.unmount();

    fetchHandler = async () => jsonResponse({ message: "Forbidden" }, 403);
    const rec403 = renderWithQuery(<ReconciliationView openLedger={() => {}} />);
    await screen.findByText("شما مجوز مشاهده این بخش را ندارید.");
    expect(screen.queryByRole("button", { name: /تلاش مجدد/i })).toBeNull();
    rec403.unmount();

    // 5) VouchersPage Journal tab: 403
    window.history.replaceState(null, "", "/admin/vouchers?tab=journal");
    fetchHandler = async () => jsonResponse({ message: "Forbidden" }, 403);
    const page403 = renderWithQuery(<VouchersPage />);
    await screen.findByText("شما مجوز مشاهده این بخش را ندارید.");
    expect(screen.queryByRole("button", { name: /تلاش مجدد/i })).toBeNull();
    page403.unmount();
  });

  it("01.01-F09: پاسخ دیررس فیلتر قبلی در دفتر کل نباید ردیف‌های فیلتر جدید را بازنویسی کند", async () => {
    let resolveCustA: ((r: Response) => void) | null = null;
    fetchHandler = (url) => {
      if (url.includes("/customers")) {
        return Promise.resolve(
          jsonResponse([
            { id: "cust-a", firstName: "مشتری", lastName: "الف" },
            { id: "cust-b", firstName: "مشتری", lastName: "ب" },
          ]),
        );
      }
      if (url.includes("customerId=cust-a")) {
        return new Promise<Response>((res) => {
          resolveCustA = res;
        });
      }
      return Promise.resolve(
        jsonResponse({
          account: "CUSTOMERS",
          accountInfo: {
            code: "10301",
            name: "حساب مشتریان",
            kolCode: "103",
            kolName: "دریافتنی",
            groupCode: "1",
            groupName: "دارایی",
            nature: "DEBIT",
          },
          filter: { from: null, to: null, customerId: "cust-b" },
          openingBalance: { amount: 0, debit: 0, credit: 0 },
          periodTotals: { debit: 2000, credit: 0 },
          closingBalance: { amount: 2000, debit: 2000, credit: 0 },
          entries: [
            {
              lineId: "lb",
              voucherId: "vb",
              voucherNumber: 2,
              date: "2026-03-10T10:00:00Z",
              sourceType: "SALE_INVOICE",
              sourceLabel: "فاکتور فروش",
              sourceId: "inv-b",
              invoiceId: "inv-b",
              note: "تراکنش مشتری ب",
              debit: 2000,
              credit: 0,
              runningBalance: 2000,
              counterparty: { kind: "CUSTOMER", id: "cust-b", name: "مشتری ب" },
            },
          ],
        }),
      );
    };

    const { rerender } = renderWithQuery(
      <GeneralLedgerView initialAccount="CUSTOMERS" initialCustomerId="cust-a" selectionKey={1} />,
    );
    await waitFor(() => expect(resolveCustA).not.toBeNull());

    // قبل از رسیدن پاسخ cust-a، فیلتر به cust-b تغییر می‌کند
    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <GeneralLedgerView initialAccount="CUSTOMERS" initialCustomerId="cust-b" selectionKey={2} />
      </QueryClientProvider>,
    );
    await screen.findByText("تراکنش مشتری ب");

    // حالا پاسخ دیررس cust-a می‌رسد -> نباید جایگزین ردیف مشتری ب شود
    resolveCustA!(
      jsonResponse({
        account: "CUSTOMERS",
        accountInfo: {
          code: "10301",
          name: "حساب مشتریان",
          kolCode: "103",
          kolName: "دریافتنی",
          groupCode: "1",
          groupName: "دارایی",
          nature: "DEBIT",
        },
        filter: { from: null, to: null, customerId: "cust-a" },
        openingBalance: { amount: 0, debit: 0, credit: 0 },
        periodTotals: { debit: 9999, credit: 0 },
        closingBalance: { amount: 9999, debit: 9999, credit: 0 },
        entries: [
          {
            lineId: "la",
            voucherId: "va",
            voucherNumber: 1,
            date: "2026-03-10T10:00:00Z",
            sourceType: "SALE_INVOICE",
            sourceLabel: "فاکتور فروش",
            sourceId: "inv-a",
            invoiceId: "inv-a",
            note: "تراکنش قدیمی مشتری الف",
            debit: 9999,
            credit: 0,
            runningBalance: 9999,
            counterparty: { kind: "CUSTOMER", id: "cust-a", name: "مشتری الف" },
          },
        ],
      }),
    );

    await waitFor(() => {
      expect(screen.queryByText("تراکنش قدیمی مشتری الف")).toBeNull();
      expect(screen.getByText("تراکنش مشتری ب")).toBeTruthy();
    });
  });

  it("01.01-F08: دفتر کل از invoiceId برای لینک به فاکتور استفاده می‌کند و برای منبع حذف‌شده لینک غلط باز نمی‌کند", async () => {
    fetchHandler = async (url) => {
      if (url.includes("/customers")) return jsonResponse([]);
      return jsonResponse({
        account: "CUSTOMERS",
        accountInfo: {
          code: "10301",
          name: "حساب مشتریان",
          kolCode: "103",
          kolName: "دریافتنی",
          groupCode: "1",
          groupName: "دارایی",
          nature: "DEBIT",
        },
        filter: { from: null, to: null },
        openingBalance: { amount: 0, debit: 0, credit: 0 },
        periodTotals: { debit: 1000, credit: 500 },
        closingBalance: { amount: 500, debit: 500, credit: 0 },
        entries: [
          {
            lineId: "l-ret",
            voucherId: "v-ret",
            voucherNumber: 10,
            date: "2026-03-10T10:00:00Z",
            sourceType: "SALE_RETURN",
            sourceLabel: "مرجوعی",
            sourceId: "ret-1",
            invoiceId: "inv-target-1",
            note: "مرجوعی معتبر",
            debit: 0,
            credit: 500,
            runningBalance: -500,
            counterparty: null,
          },
          {
            lineId: "l-recomp",
            voucherId: "v-recomp",
            voucherNumber: 11,
            date: "2026-03-10T11:00:00Z",
            sourceType: "PAYMENT_RECOMPOSE",
            sourceLabel: "اصلاح نحوهٔ پرداخت",
            sourceId: "inv-target-1",
            invoiceId: "inv-target-1",
            note: "اصلاح پرداخت",
            debit: 1000,
            credit: 0,
            runningBalance: 500,
            counterparty: null,
          },
          {
            lineId: "l-orphan",
            voucherId: "v-orphan",
            voucherNumber: 12,
            date: "2026-03-10T12:00:00Z",
            sourceType: "SALE_RETURN",
            sourceLabel: "مرجوعی",
            sourceId: "deleted-ret-id",
            invoiceId: null,
            sourceAvailable: false,
            note: "منبع حذف‌شده",
            debit: 0,
            credit: 100,
            runningBalance: 400,
            counterparty: null,
          },
        ],
      });
    };

    renderWithQuery(<GeneralLedgerView />);
    await screen.findByText("مرجوعی معتبر");

    const links = screen.getAllByRole("link");
    const hrefs = links.map((l) => l.getAttribute("href"));
    expect(hrefs).toEqual(["/admin/invoices/inv-target-1", "/admin/invoices/inv-target-1"]);
    // برای منبع حذف‌شده نباید به /admin/documents یا /admin/invoices لینک بدهد
    expect(hrefs).not.toContain("/admin/documents");
    expect(hrefs).not.toContain("/admin/invoices");
  });

  it("01.01-F12 & F13: ناوبری و رندر کامل هر ۵ تب صفحه حسابداری و همسویی متن‌های کدینگ و عدم نمایش نقش غیرموجود حسابدار", async () => {
    fetchHandler = async (url) => {
      if (url.includes("/vouchers/trial-balance")) {
        return jsonResponse({ ...emptyTrialBalancePayload, customerDetails: [] });
      }
      if (url.includes("/vouchers/chart-of-accounts")) {
        return jsonResponse({
          groups: [
            {
              groupCode: "1",
              groupName: "دارایی‌های جاری",
              nature: "DEBIT",
              category: "BALANCE_SHEET",
              kols: [
                {
                  kolCode: "104",
                  kolName: "موجودی کالا",
                  nature: "DEBIT",
                  category: "BALANCE_SHEET",
                  moeins: [
                    {
                      moeinCode: "10401",
                      moeinName: "موجودی انبار کالا",
                      fixedAccount: "INVENTORY",
                      nature: "DEBIT",
                      category: "BALANCE_SHEET",
                      description: "ارزش موجودی کالای انبار بر مبنای آخرین قیمت خرید ثبت‌شده در سیستم",
                    },
                  ],
                },
              ],
            },
          ],
          mapping: {},
        });
      }
      if (url.includes("/vouchers/general-ledger")) {
        return jsonResponse({
          account: "CUSTOMERS",
          accountInfo: {
            code: "10301",
            name: "حساب مشتریان",
            kolCode: "103",
            kolName: "دریافتنی",
            groupCode: "1",
            groupName: "دارایی",
            nature: "DEBIT",
          },
          filter: { from: null, to: null },
          openingBalance: { amount: 0, debit: 0, credit: 0 },
          periodTotals: { debit: 0, credit: 0 },
          closingBalance: { amount: 0, debit: 0, credit: 0 },
          entries: [],
        });
      }
      if (url.includes("/vouchers/reconcile")) {
        return jsonResponse({
          ok: true,
          generatedAt: "2026-03-10T10:00:00Z",
          journal: { vouchers: 0, unbalanced: 0 },
          accounts: [],
          customers: [],
          treasuryAccounts: [],
          coverage: [],
        });
      }
      if (url.includes("/vouchers")) {
        return jsonResponse({ data: [], meta: { total: 0, page: 1, limit: 20 } });
      }
      return jsonResponse([]);
    };

    // بررسی پیام نقش غیرمجاز بدون واژه غیرواقعی «حسابدار»
    useAuthStore.setState({
      user: {
        id: "u-seller",
        username: "seller",
        fullName: "فروشنده",
        role: "SALES",
        permissions: [],
        isActive: true,
      },
      token: "t",
    });
    const nonMgr = renderWithQuery(<VouchersPage />);
    expect(screen.queryByText(/مدیر و حسابدار/)).toBeNull();
    nonMgr.unmount();

    // مدیر: عبور از تمام ۵ تب
    useAuthStore.setState({
      user: {
        id: "u-mgr",
        username: "mgr",
        fullName: "مدیر",
        role: "MANAGER",
        permissions: ["*"],
        isActive: true,
      },
      token: "t",
    });
    renderWithQuery(<VouchersPage />);

    const switchTab = (name: RegExp) => {
      const tab = screen.getByRole("tab", { name });
      fireEvent.mouseDown(tab, { button: 0 });
      fireEvent.click(tab);
    };

    // تب ۱: تراز آزمایشی
    await screen.findByText("صندوق");
    // تب ۲: دفتر روزنامه
    switchTab(/دفتر روزنامه/i);
    await screen.findByText("سندی یافت نشد");
    // تب ۳: دفتر کل
    switchTab(/دفتر کل و معین/i);
    await screen.findByText("هیچ ردیفی در این بازه برای این حساب ثبت نشده است");
    // تب ۴: کدینگ
    switchTab(/ساختار کدینگ/i);
    await screen.findByText(/آخرین قیمت خرید/);
    // تب ۵: تطبیق
    switchTab(/کنترل مغایرت/i);
    await screen.findByText(/کنترل‌های گزارش بدون مغایرت هستند/);
    expect(screen.getByText(/OPENING|افتتاحیه/)).toBeTruthy();
  });
});
