import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const designModeMock = vi.hoisted(() => ({
  mode: "classic" as "classic" | "proposed",
}));

vi.mock("@/components/design-preview/use-kardo-design-mode", () => ({
  useKardoDesignMode: () => designModeMock.mode,
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: any) => (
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

import { setCurrencyConfig, type CurrencyUnit } from "@/lib/currency";
import { useAuthStore } from "@/lib/auth-store";
import { TrialBalanceView } from "./trial-balance-view";
import { GeneralLedgerView } from "./general-ledger-view";
import { ReconciliationView } from "./reconciliation-view";
import VouchersPage from "./page";

const originalFetch = globalThis.fetch;
const originalCreateObjectURL = URL.createObjectURL;

let capturedCsvText = "";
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

function makeBlobCapture() {
  capturedCsvText = "";
  URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
    // @ts-expect-error jsdom Blob text helper or FileReader fallback
    if (blob && typeof blob.text === "function") {
      // synchronous read via arrayBuffer/TextDecoder isn't synchronous, so intercept Blob constructor instead
    }
    return "blob:test-csv";
  });
}

const OriginalBlob = globalThis.Blob;

describe("Domain 01 Wave 3 UI Regression Tests", () => {
  beforeEach(() => {
    designModeMock.mode = "classic";
    setCurrencyConfig({ stored: "RIAL", panel: "TOMAN" });
    useAuthStore.setState({
      user: {
        id: "u-admin",
        username: "admin",
        fullName: "مدیر سیستم",
        role: "ADMIN",
        permissions: ["*"],
      },
      token: "test-token",
    } as any);

    capturedCsvText = "";
    // Intercept Blob creation for CSV assertions
    globalThis.Blob = class MockBlob extends OriginalBlob {
      constructor(parts?: BlobPart[], options?: BlobPropertyBag) {
        super(parts, options);
        if (options?.type?.includes("text/csv") && Array.isArray(parts)) {
          capturedCsvText = parts.map((p) => String(p)).join("");
        }
      }
    } as typeof Blob;
    URL.createObjectURL = vi.fn(() => "blob:test-csv");
    HTMLAnchorElement.prototype.click = vi.fn();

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
    globalThis.Blob = OriginalBlob;
    URL.createObjectURL = originalCreateObjectURL;
    setCurrencyConfig({ stored: "RIAL", panel: "TOMAN" });
  });

  it("01.01-F01: تراز ۸ ستونی هدر «مانده ابتدای دوره» نمایش می‌دهد و رابطه opening + period === cumulative در UI و CSV برقرار است", async () => {
    setCurrencyConfig({ stored: "RIAL", panel: "RIAL" });
    fetchHandler = async () =>
      jsonResponse({
        generatedAt: "2026-03-10T10:00:00Z",
        dateRange: { from: "2026-03-01", to: "2026-03-31" },
        isBalanced: true,
        totals: {
          totalDebitTurn: 70000,
          totalCreditTurn: 70000,
          totalDebitBalance: 70000,
          totalCreditBalance: 70000,
          totalOpeningDebitBalance: 50000,
          totalOpeningCreditBalance: 50000,
          totalPeriodDebit: 20000,
          totalPeriodCredit: 20000,
          totalCumulativeDebit: 70000,
          totalCumulativeCredit: 70000,
          totalClosingDebitBalance: 70000,
          totalClosingCreditBalance: 70000,
        },
        groups: [],
        kols: [],
        moeins: [
          {
            code: "10301",
            name: "حساب مشتریان",
            level: "MOEIN",
            fixedAccount: "CUSTOMERS",
            parentCode: "103",
            debitTurn: 70000,
            creditTurn: 0,
            debitBalance: 70000,
            creditBalance: 0,
            openingDebitBalance: 50000,
            openingCreditBalance: 0,
            periodDebit: 20000,
            periodCredit: 0,
            cumulativeDebit: 70000,
            cumulativeCredit: 0,
            closingDebitBalance: 70000,
            closingCreditBalance: 0,
          },
        ],
        customerDetails: [],
      });

    renderWithQuery(<TrialBalanceView />);
    await screen.findByText("حساب مشتریان");

    fireEvent.click(screen.getByRole("button", { name: /تغییر به ۸ ستونی/i }));

    expect(screen.getByText(/مانده ابتدای دوره/)).toBeTruthy();
    expect(screen.queryByText(/گردش ابتدای دوره/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /اکسل/i }));
    expect(capturedCsvText).toContain("مانده ابتدای دوره بدهکار (ریال)");
    expect(capturedCsvText).toContain("50000,0,20000,0,70000,0,70000,0");
  });

  it.each<[CurrencyUnit, CurrencyUnit, string]>([
    ["RIAL", "RIAL", "ریال"],
    ["RIAL", "TOMAN", "تومان"],
    ["TOMAN", "RIAL", "ریال"],
    ["TOMAN", "TOMAN", "تومان"],
  ])(
    "01.01-F03: ترکیب (%s, %s) برچسب %s و مقادیر ۰، منفی و غیرمضرب ۱۰ را در UI و CSV یکسان نشان می‌دهد",
    async (stored, panel, expectedLabel) => {
      setCurrencyConfig({ stored, panel });

      const tbPayload = {
        generatedAt: "2026-03-10T10:00:00Z",
        dateRange: { from: null, to: null },
        isBalanced: true,
        totals: {
          totalDebitTurn: 12345,
          totalCreditTurn: 12345,
          totalDebitBalance: 0,
          totalCreditBalance: 0,
          totalOpeningDebitBalance: 0,
          totalOpeningCreditBalance: 0,
          totalPeriodDebit: 12345,
          totalPeriodCredit: 12345,
          totalCumulativeDebit: 12345,
          totalCumulativeCredit: 12345,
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
            debitTurn: 12345,
            creditTurn: 0,
            debitBalance: 12345,
            creditBalance: 0,
            openingDebitBalance: 0,
            openingCreditBalance: 0,
            periodDebit: 12345,
            periodCredit: 0,
            cumulativeDebit: 12345,
            cumulativeCredit: 0,
            closingDebitBalance: 12345,
            closingCreditBalance: 0,
          },
        ],
        customerDetails: [],
      };

      const glPayload = {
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
        periodTotals: { debit: 0, credit: 155 },
        closingBalance: { amount: -155, debit: 0, credit: 155 },
        entries: [
          {
            lineId: "gl-1",
            voucherId: "v-1",
            voucherNumber: 1,
            date: "2026-03-10T10:00:00Z",
            sourceType: "RECEIPT",
            sourceLabel: "دریافت وجه",
            sourceId: "r-1",
            note: "تست منفی و غیرمضرب ۱۰",
            debit: 0,
            credit: 155,
            runningBalance: -155,
            counterparty: null,
          },
        ],
      };

      const reconPayload = {
        ok: true,
        generatedAt: "2026-03-10T10:00:00Z",
        journal: { vouchers: 1, unbalanced: 0 },
        accounts: [
          {
            account: "CUSTOMERS",
            label: "حساب مشتریان",
            kind: "operational",
            fromVouchers: -155,
            fromOperations: -155,
            difference: 0,
            note: null,
          },
          {
            account: "CASH",
            label: "صندوق",
            kind: "informational",
            fromVouchers: 12345,
            fromOperations: null,
            difference: null,
            note: "صندوق فیزیکی است",
          },
        ],
        customers: [],
        treasuryAccounts: [],
        coverage: [],
      };

      fetchHandler = async (url) => {
        if (url.includes("/vouchers/trial-balance")) return jsonResponse(tbPayload);
        if (url.includes("/vouchers/general-ledger")) return jsonResponse(glPayload);
        if (url.includes("/vouchers/reconcile")) return jsonResponse(reconPayload);
        return jsonResponse([]);
      };

      const expectedNonMult =
        stored === panel ? 12345 : stored === "RIAL" ? 1235 : 123450;
      const expectedNeg =
        stored === panel ? -155 : stored === "RIAL" ? -15 : -1550;

      // 1. TrialBalanceView
      const { unmount: unmountTb } = renderWithQuery(<TrialBalanceView />);
      await screen.findByText("صندوق");
      expect(screen.getByText(new RegExp(`گردش بدهکار \\(${expectedLabel}\\)`))).toBeTruthy();
      expect(screen.getByText(new RegExp(`تفاضل: ۰ ${expectedLabel}`))).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: /اکسل/i }));
      expect(capturedCsvText).toContain(`مانده بدهکار (${expectedLabel})`);
      expect(capturedCsvText).toContain(`,${expectedNonMult},0,${expectedNonMult},0`);
      unmountTb();

      // 2. GeneralLedgerView
      const { unmount: unmountGl } = renderWithQuery(<GeneralLedgerView />);
      await screen.findByText("تست منفی و غیرمضرب ۱۰");
      expect(screen.getByText(new RegExp(`بدهکار \\(${expectedLabel}\\)`))).toBeTruthy();
      expect(screen.getByText(new RegExp(`مانده شناور \\(${expectedLabel}\\)`))).toBeTruthy();
      expect(screen.getByText(`۰ ${expectedLabel}`)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: /خروجی اکسل دفتر/i }));
      expect(capturedCsvText).toContain(`مانده شناور (${expectedLabel})`);
      expect(capturedCsvText).toContain(`,${expectedNeg},بس`);
      unmountGl();

      // 3. ReconciliationView
      const { unmount: unmountRec } = renderWithQuery(
        <ReconciliationView openLedger={() => {}} />,
      );
      await screen.findByText("حساب مشتریان");
      expect(screen.getByText(new RegExp(`ماندهٔ حساب‌های قابل تطبیق \\(${expectedLabel}\\)`))).toBeTruthy();
      expect(screen.getByText(/صندوق فیزیکی است/)).toBeTruthy();
      unmountRec();
    },
  );

  it("01.01-F04: فیلتر customerId در حالت عادی (classic) برای CUSTOMERS و REFUND_PAYABLE فعال است و با تغییر/پاک کردن نشت نمی‌کند", async () => {
    designModeMock.mode = "classic";
    const requestedUrls: string[] = [];

    fetchHandler = async (url) => {
      requestedUrls.push(url);
      if (url.includes("/customers")) {
        return jsonResponse([
          { id: "cust-a", firstName: "مشتری", lastName: "الف" },
          { id: "cust-b", firstName: "مشتری", lastName: "ب" },
        ]);
      }
      if (url.includes("/vouchers/general-ledger/")) {
        const u = new URL(url, "http://localhost:3000");
        const cid = u.searchParams.get("customerId");
        return jsonResponse({
          account: url.includes("REFUND_PAYABLE") ? "REFUND_PAYABLE" : "CUSTOMERS",
          accountInfo: {
            code: url.includes("REFUND_PAYABLE") ? "30201" : "10301",
            name: url.includes("REFUND_PAYABLE") ? "بازپرداخت مشتری" : "حساب مشتریان",
            kolCode: "103",
            kolName: "دریافتنی",
            groupCode: "1",
            groupName: "دارایی",
            nature: "DEBIT",
          },
          filter: { from: null, to: null, customerId: cid ?? undefined },
          openingBalance: { amount: 0, debit: 0, credit: 0 },
          periodTotals: { debit: 1000, credit: 0 },
          closingBalance: { amount: 1000, debit: 1000, credit: 0 },
          entries: cid === "cust-b"
            ? [{ lineId: "lb", voucherId: "vb", voucherNumber: 2, date: "2026-03-10T10:00:00Z", sourceType: "SALE_INVOICE", sourceLabel: "فروش", sourceId: "ib", note: "ردیف ب", debit: 1000, credit: 0, runningBalance: 1000, counterparty: { kind: "CUSTOMER", id: "cust-b", name: "مشتری ب" } }]
            : [{ lineId: "la", voucherId: "va", voucherNumber: 1, date: "2026-03-10T10:00:00Z", sourceType: "SALE_INVOICE", sourceLabel: "فروش", sourceId: "ia", note: "ردیف الف", debit: 1000, credit: 0, runningBalance: 1000, counterparty: { kind: "CUSTOMER", id: "cust-a", name: "مشتری الف" } }],
        });
      }
      return jsonResponse({});
    };

    const { rerender } = renderWithQuery(
      <GeneralLedgerView initialAccount="CUSTOMERS" initialCustomerId="cust-a" />,
    );

    await screen.findByText("ردیف الف");
    expect(requestedUrls.some((u) => u.includes("/vouchers/general-ledger/CUSTOMERS") && u.includes("customerId=cust-a"))).toBe(true);

    // پاک کردن فیلتر مشتری
    const clearBtn = screen.getByTitle("پاک کردن فیلتر مشتری");
    fireEvent.click(clearBtn);
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes("/vouchers/general-ledger/CUSTOMERS") && !u.includes("customerId="))).toBe(true);
    });

    // رفتن به REFUND_PAYABLE با مشتری ب
    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <GeneralLedgerView initialAccount="REFUND_PAYABLE" initialCustomerId="cust-b" />
      </QueryClientProvider>,
    );
    await screen.findByText("ردیف ب");
    expect(requestedUrls.some((u) => u.includes("/vouchers/general-ledger/REFUND_PAYABLE") && u.includes("customerId=cust-b"))).toBe(true);
  });

  it("01.01-F02 & F05 & F10: سند دستی idempotencyKey را در تلاش مجدد 5xx حفظ می‌کند، حساب کنترلی را می‌بندد، نوع خزانه را تطبیق می‌دهد، کش‌ها را باطل می‌کند و ابطال سند دستی کار می‌کند", async () => {
    const manualPosts: any[] = [];
    const reversePosts: string[] = [];
    let failFirstPost = true;

    fetchHandler = async (url, init) => {
      if (url.includes("/vouchers/trial-balance")) {
        return jsonResponse({
          generatedAt: "2026-03-10T10:00:00Z",
          dateRange: { from: null, to: null },
          isBalanced: true,
          totals: {
            totalDebitTurn: 0, totalCreditTurn: 0, totalDebitBalance: 0, totalCreditBalance: 0,
            totalOpeningDebitBalance: 0, totalOpeningCreditBalance: 0,
            totalPeriodDebit: 0, totalPeriodCredit: 0,
            totalCumulativeDebit: 0, totalCumulativeCredit: 0,
            totalClosingDebitBalance: 0, totalClosingCreditBalance: 0,
          },
          groups: [], kols: [], moeins: [], customerDetails: [],
        });
      }
      if (url.includes("/vouchers/chart-of-accounts")) {
        return jsonResponse({
          groups: [
            {
              groupCode: "1", groupName: "دارایی", nature: "DEBIT", category: "BALANCE_SHEET",
              kols: [{
                kolCode: "101", kolName: "نقد", nature: "DEBIT", category: "BALANCE_SHEET",
                moeins: [
                  { moeinCode: "10101", moeinName: "صندوق", fixedAccount: "CASH", nature: "DEBIT", category: "BALANCE_SHEET", description: "" },
                  { moeinCode: "10102", moeinName: "بانک", fixedAccount: "BANK", nature: "DEBIT", category: "BALANCE_SHEET", description: "" },
                  { moeinCode: "10301", moeinName: "حساب مشتریان", fixedAccount: "CUSTOMERS", nature: "DEBIT", category: "BALANCE_SHEET", description: "" },
                ],
              }],
            },
            {
              groupCode: "8", groupName: "هزینه", nature: "DEBIT", category: "INCOME_STATEMENT",
              kols: [{
                kolCode: "801", kolName: "هزینه", nature: "DEBIT", category: "INCOME_STATEMENT",
                moeins: [
                  { moeinCode: "80101", moeinName: "هزینه‌های عملیاتی", fixedAccount: "OPERATING_EXPENSE", nature: "DEBIT", category: "INCOME_STATEMENT", description: "" },
                ],
              }],
            },
          ],
          mapping: {},
        });
      }
      if (url.includes("/treasury/accounts")) {
        return jsonResponse([
          { id: "cash-1", name: "صندوق اصلی", type: "CASH_DESK", isActive: true, balance: 1000000 },
          { id: "bank-1", name: "بانک ملت", type: "BANK", isActive: true, balance: 2000000 },
        ]);
      }
      if (url.endsWith("/vouchers") && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        manualPosts.push(body);
        if (failFirstPost) {
          failFirstPost = false;
          return jsonResponse({ message: "خطای موقت سرور" }, 500);
        }
        return jsonResponse({
          id: "v-man-1",
          number: 77,
          sourceType: "MANUAL",
          sourceId: "s-1",
          sourceLabel: "سند حسابداری دستی",
          note: body.note ?? "سند دستی",
          userId: "u-admin",
          createdAt: "2026-03-10T10:00:00Z",
          reversesVoucherId: null,
          invoiceId: null,
          counterparty: null,
          lines: [
            { account: "OPERATING_EXPENSE", accountLabel: "هزینه", amount: 500000, debit: 500000, credit: 0, customerId: null, note: null },
            { account: "CASH", accountLabel: "صندوق", amount: -500000, debit: 0, credit: 500000, customerId: null, note: null },
          ],
        });
      }
      if (url.includes("/vouchers/v-man-1/reverse") && init?.method === "POST") {
        reversePosts.push(url);
        return jsonResponse({
          id: "v-man-rev-1",
          number: 78,
          sourceType: "MANUAL",
          sourceId: "v-man-1",
          sourceLabel: "سند حسابداری دستی",
          note: "معکوس",
          userId: "u-admin",
          createdAt: "2026-03-10T10:05:00Z",
          reversesVoucherId: "v-man-1",
          invoiceId: null,
          counterparty: null,
          lines: [],
        });
      }
      if (url.includes("/vouchers?")) {
        return jsonResponse({
          data: [
            {
              id: "v-man-1",
              number: 77,
              sourceType: "MANUAL",
              sourceId: "s-1",
              sourceLabel: "سند حسابداری دستی",
              note: "سند تستی",
              userId: "u-admin",
              createdAt: "2026-03-10T10:00:00Z",
              reversesVoucherId: null,
              invoiceId: null,
              counterparty: null,
              lines: [
                { account: "OPERATING_EXPENSE", accountLabel: "هزینه", amount: 500000, debit: 500000, credit: 0, customerId: null, note: null },
                { account: "CASH", accountLabel: "صندوق", amount: -500000, debit: 0, credit: 500000, customerId: null, note: null },
              ],
            },
          ],
          meta: { total: 1, page: 1, limit: 20 },
        });
      }
      return jsonResponse({});
    };

    const { qc } = renderWithQuery(<VouchersPage />);
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

    fireEvent.click(screen.getByRole("button", { name: /ثبت سند دستی/i }));
    const dialog = await screen.findByRole("dialog");

    // حساب کنترلی CUSTOMERS نباید در انتخابگر سند دستی باشد
    const acc1Select = within(dialog).getByLabelText("حساب ردیف 1") as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(acc1Select.options).some((o) => o.value === "OPERATING_EXPENSE")).toBe(true);
    });
    expect(Array.from(acc1Select.options).some((o) => o.value === "CUSTOMERS")).toBe(false);

    // ردیف ۲ روی CASH است -> خزانه فقط صندوق اصلی را نشان می‌دهد نه بانک ملت
    const treasury2Select = within(dialog).getByLabelText("حساب خزانه ردیف 2") as HTMLSelectElement;
    expect(Array.from(treasury2Select.options).some((o) => o.value === "cash-1")).toBe(true);
    expect(Array.from(treasury2Select.options).some((o) => o.value === "bank-1")).toBe(false);

    // پر کردن مبلغ متوازن
    const debitInputs = within(dialog).getAllByPlaceholderText("بدهکار");
    const creditInputs = within(dialog).getAllByPlaceholderText("بستانکار");
    fireEvent.change(debitInputs[0], { target: { value: "50000" } });
    fireEvent.change(creditInputs[1], { target: { value: "50000" } });

    const submitBtn = within(dialog).getByRole("button", { name: /ثبت قطعی سند دستی/i });
    fireEvent.click(submitBtn);
    await waitFor(() => expect(manualPosts).toHaveLength(1));

    // تلاش مجدد بعد از 500 -> باید دقیقاً همان idempotencyKey ارسال شود
    fireEvent.click(submitBtn);
    await waitFor(() => expect(manualPosts).toHaveLength(2));
    expect(manualPosts[0].idempotencyKey).toBeTruthy();
    expect(manualPosts[1].idempotencyKey).toBe(manualPosts[0].idempotencyKey);

    // ابطال کش تطبیق و خزانه
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["voucher-reconciliation"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["treasury-accounts"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["treasury-transactions"] });

    // باز کردن دوباره مودال و تغییر فرم -> کلید جدید تولید می‌شود
    fireEvent.click(screen.getByRole("button", { name: /ثبت سند دستی/i }));
    const dialog2 = await screen.findByRole("dialog");
    const debitInputs2 = within(dialog2).getAllByPlaceholderText("بدهکار");
    const creditInputs2 = within(dialog2).getAllByPlaceholderText("بستانکار");
    fireEvent.change(debitInputs2[0], { target: { value: "70000" } });
    fireEvent.change(creditInputs2[1], { target: { value: "70000" } });
    fireEvent.click(within(dialog2).getByRole("button", { name: /ثبت قطعی سند دستی/i }));
    await waitFor(() => expect(manualPosts).toHaveLength(3));
    expect(manualPosts[2].idempotencyKey).not.toBe(manualPosts[0].idempotencyKey);

    // دکمه ابطال سند دستی در دفتر روزنامه
    const reverseBtn = await screen.findByRole("button", { name: /ابطال/i });
    fireEvent.click(reverseBtn);
    const revDialog = await screen.findByRole("dialog");
    const confirmRevBtn = within(revDialog).getByRole("button", { name: /ثبت سند معکوس/i });
    fireEvent.click(confirmRevBtn);
    await waitFor(() => expect(reversePosts).toHaveLength(1));
  });
});
