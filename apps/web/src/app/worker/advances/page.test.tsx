import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  getMyProfile: vi.fn(),
  getSalaryAdvances: vi.fn(),
  createSalaryAdvance: vi.fn(),
  submitAdvanceWithWorkflow: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: () => ({ user: { id: "u1", fullName: "کارگر", role: "STAFF" } }),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

vi.mock("@/lib/api", () => ({
  getMyProfile: mocks.getMyProfile,
  getSalaryAdvances: mocks.getSalaryAdvances,
  createSalaryAdvance: mocks.createSalaryAdvance,
  submitAdvanceWithWorkflow: mocks.submitAdvanceWithWorkflow,
}));

import { ApiException } from "@/lib/api-error-messages";
import { setCurrencyConfig } from "@/lib/currency";
import { toJalali } from "@/lib/jalali";
import WorkerAdvancesPage from "./page";

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <WorkerAdvancesPage />
    </QueryClientProvider>,
  );
}

describe("WorkerAdvancesPage (BUG-07)", () => {
  beforeEach(() => {
    mocks.getMyProfile.mockReset();
    mocks.getSalaryAdvances.mockReset();
    mocks.createSalaryAdvance.mockReset();
    mocks.submitAdvanceWithWorkflow.mockReset();
    mocks.toast.mockReset();
    if (typeof window !== "undefined") {
      window.localStorage?.clear();
      window.sessionStorage?.clear();
    }
  });

  afterEach(() => {
    cleanup();
  });

  it("shows inline notice and disables submit when employee profile is null", async () => {
    mocks.getMyProfile.mockResolvedValue({ id: "u1", employee: null });

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /^درخواست مساعده$/ }));

    await waitFor(() => {
      expect(
        screen.getByText("پرونده پرسنلی شما هنوز ثبت نشده؛ لطفاً به مدیر اطلاع دهید"),
      ).toBeTruthy();
    });

    const submitBtn = screen.getByRole("button", { name: /ثبت و ارسال درخواست/ }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
  });

  it("renders inline validation and API errors visibly inside the modal form", async () => {
    mocks.getMyProfile.mockResolvedValue({ id: "u1", employee: { id: "emp-1" } });
    mocks.getSalaryAdvances.mockResolvedValue([]);
    mocks.submitAdvanceWithWorkflow.mockRejectedValueOnce(new Error("سقف مساعده ماهانه پر شده است"));

    renderPage();

    await waitFor(() => {
      expect(mocks.getMyProfile).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: /^درخواست مساعده$/ }));

    const submitBtn = screen.getByRole("button", { name: /ثبت و ارسال درخواست/ }) as HTMLButtonElement;
    await waitFor(() => expect(submitBtn.disabled).toBe(false));

    // Validation error when amount is 0
    fireEvent.click(submitBtn);
    expect(screen.getByText(/لطفاً مبلغ مساعده درخواستی را به/)).toBeTruthy();

    // Enter amount and trigger API error
    const amountInput = screen.getByPlaceholderText("۰");
    fireEvent.change(amountInput, { target: { value: "5000000" } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mocks.submitAdvanceWithWorkflow).toHaveBeenCalled();
      expect(mocks.createSalaryAdvance).not.toHaveBeenCalled();
      expect(screen.getByText("سقف مساعده ماهانه پر شده است")).toBeTruthy();
    });
  });

  it("06.05-F01: converts 5,000,000 Toman input to 50,000,000 Rial and displays 50M Rial as 5,000,000 Toman under both stored=TOMAN and stored=RIAL", async () => {
    for (const stored of ["TOMAN", "RIAL"] as const) {
      setCurrencyConfig({ stored, panel: "TOMAN" });
      mocks.getMyProfile.mockResolvedValue({ id: "u1", employee: { id: "emp-1" } });
      mocks.getSalaryAdvances.mockResolvedValue([
        {
          id: "adv-50m",
          employeeId: "emp-1",
          amount: 50_000_000,
          periodYear: 1405,
          periodMonth: 9,
          requestDate: "2026-12-15T00:00:00.000Z",
          paymentMethod: "CARD",
          status: "PAID",
        },
      ]);
      mocks.submitAdvanceWithWorkflow.mockResolvedValueOnce({ advance: { id: "adv-new" } });

      renderPage();

      const matches = await screen.findAllByText(/۵٬۰۰۰٬۰۰۰/);
      expect(matches.length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText(/۵۰٬۰۰۰٬۰۰۰/)).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: /^درخواست مساعده$/ }));
      const amountInput = (await screen.findByPlaceholderText("۰")) as HTMLInputElement;
      fireEvent.change(amountInput, { target: { value: "5000000" } });
      expect(amountInput.value).toBe("۵٬۰۰۰٬۰۰۰");

      const submitBtn = screen.getByRole("button", { name: /ثبت و ارسال درخواست/ });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(mocks.submitAdvanceWithWorkflow).toHaveBeenCalledTimes(1);
      });
      expect(mocks.createSalaryAdvance).not.toHaveBeenCalled();
      expect(mocks.submitAdvanceWithWorkflow.mock.calls[0][0]).toEqual(
        expect.objectContaining({
          amount: 50_000_000,
          idempotencyKey: expect.any(String),
        }),
      );

      cleanup();
      mocks.submitAdvanceWithWorkflow.mockReset();
    }
  });

  it("06.05-F03: WorkerAdvancesPage persists idempotencyKey across remount/reload until success or meaningful edit and never calls createSalaryAdvance", async () => {
    setCurrencyConfig({ stored: "TOMAN", panel: "TOMAN" });
    mocks.getMyProfile.mockResolvedValue({ id: "u1", employee: { id: "emp-1", bankAccount: null } });
    mocks.getSalaryAdvances.mockResolvedValue([]);
    mocks.submitAdvanceWithWorkflow.mockRejectedValueOnce(new Error("خطای شبکه"));

    const firstRender = renderPage();
    await waitFor(() => expect(mocks.getMyProfile).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /^درخواست مساعده$/ }));
    fireEvent.change(await screen.findByPlaceholderText("۰"), { target: { value: "5000000" } });
    fireEvent.click(screen.getByRole("button", { name: /ثبت و ارسال درخواست/ }));

    await waitFor(() => expect(mocks.submitAdvanceWithWorkflow).toHaveBeenCalledTimes(1));
    const firstKey = mocks.submitAdvanceWithWorkflow.mock.calls[0][0].idempotencyKey;
    expect(firstKey).toBeTruthy();

    // شبیه‌سازی رفرش / بارگذاری مجدد کامپوننت پس از خطای شبکه
    firstRender.unmount();

    mocks.submitAdvanceWithWorkflow.mockResolvedValueOnce({ advance: { id: "adv-ok" } });
    const secondRender = renderPage();
    await waitFor(() => expect(mocks.getMyProfile).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole("button", { name: /^درخواست مساعده$/ }));
    fireEvent.change(await screen.findByPlaceholderText("۰"), { target: { value: "5000000" } });
    fireEvent.click(screen.getByRole("button", { name: /ثبت و ارسال درخواست/ }));

    await waitFor(() => expect(mocks.submitAdvanceWithWorkflow).toHaveBeenCalledTimes(2));
    const retryKey = mocks.submitAdvanceWithWorkflow.mock.calls[1][0].idempotencyKey;
    expect(retryKey).toBe(firstKey);

    // پس از نتیجه قطعی موفق، کلید بعدی باید جدید باشد
    mocks.submitAdvanceWithWorkflow.mockRejectedValueOnce(new Error("خطای شبکه ۲"));
    fireEvent.click(screen.getByRole("button", { name: /^درخواست مساعده$/ }));
    fireEvent.change(await screen.findByPlaceholderText("۰"), { target: { value: "5000000" } });
    fireEvent.click(screen.getByRole("button", { name: /ثبت و ارسال درخواست/ }));

    await waitFor(() => expect(mocks.submitAdvanceWithWorkflow).toHaveBeenCalledTimes(3));
    const thirdKey = mocks.submitAdvanceWithWorkflow.mock.calls[2][0].idempotencyKey;
    expect(thirdKey).not.toBe(firstKey);

    // ویرایش معنادار مبلغ باید کلید جدید تولید کند
    mocks.submitAdvanceWithWorkflow.mockResolvedValueOnce({ advance: { id: "adv-ok-2" } });
    fireEvent.change(await screen.findByPlaceholderText("۰"), { target: { value: "6000000" } });
    fireEvent.click(screen.getByRole("button", { name: /ثبت و ارسال درخواست/ }));

    await waitFor(() => expect(mocks.submitAdvanceWithWorkflow).toHaveBeenCalledTimes(4));
    const editedKey = mocks.submitAdvanceWithWorkflow.mock.calls[3][0].idempotencyKey;
    expect(editedKey).not.toBe(thirdKey);
    expect(mocks.createSalaryAdvance).not.toHaveBeenCalled();

    secondRender.unmount();
  });

  it("Section 9 audit: WorkerAdvancesPage shows real missing bank account state, counts only PAID/DEDUCTED in received total, and renders error state", async () => {
    setCurrencyConfig({ stored: "TOMAN", panel: "TOMAN" });
    mocks.getMyProfile.mockResolvedValue({ id: "u1", employee: { id: "emp-1", bankAccount: null } });
    mocks.getSalaryAdvances.mockRejectedValueOnce(new Error("دسترسی غیرمجاز"));

    renderPage();
    expect(await screen.findByText(/خطا در دریافت سوابق مساعده/)).toBeTruthy();
    expect(screen.queryByText("حساب بانکی تاییدشده")).toBeNull();
    expect(screen.getByText(/ثبت نشده/)).toBeTruthy();

    cleanup();
    const { jy, jm } = toJalali(new Date());

    mocks.getSalaryAdvances.mockResolvedValueOnce([
      {
        id: "adv-app",
        employeeId: "emp-1",
        amount: 40_000_000,
        periodYear: jy,
        periodMonth: jm,
        requestDate: "2026-12-15T00:00:00.000Z",
        paymentMethod: "CARD",
        status: "APPROVED",
      },
      {
        id: "adv-paid",
        employeeId: "emp-1",
        amount: 20_000_000,
        periodYear: jy,
        periodMonth: jm,
        requestDate: "2026-12-15T00:00:00.000Z",
        paymentMethod: "CARD",
        status: "PAID",
      },
    ]);

    renderPage();
    // منتظر تکمیل دریافت سوابق مساعده می‌مانیم
    expect(await screen.findByText(/سوابق درخواست‌های مساعده \(۲\)/)).toBeTruthy();
    // کل مساعده دریافتی این ماه باید فقط ۲٬۰۰۰٬۰۰۰ تومان (PAID) باشد نه ۶٬۰۰۰٬۰۰۰ تومان
    const totalLabel = screen.getByText("کل مساعده دریافتی این ماه");
    const card = totalLabel.parentElement!;
    expect(card.textContent).toContain("۲٬۰۰۰٬۰۰۰");
    expect(card.textContent).not.toContain("۶٬۰۰۰٬۰۰۰");
  });

  it("06.05-F10b: WorkerAdvancesPage renders distinct loading while profileQ loads, 500 error + Retry on profile/advances failures, and 403 forbidden state", async () => {
    setCurrencyConfig({ stored: "TOMAN", panel: "TOMAN" });

    // 1. profileQ loading -> loading indicator, NEVER empty state or missing profile notice
    mocks.getMyProfile.mockImplementationOnce(() => new Promise(() => {}));
    const loadingView = renderPage();
    expect(screen.getByText(/در حال دریافت سوابق مالی پرسنل/)).toBeTruthy();
    expect(screen.queryByText(/هیچ درخواست مساعده‌ای ثبت نشده است/)).toBeNull();
    loadingView.unmount();

    // 2. profileQ 500 error + Retry recovery
    mocks.getMyProfile
      .mockRejectedValueOnce(new ApiException(500, { error: "INTERNAL", message: "خطای دریافت پروفایل" }))
      .mockResolvedValueOnce({ id: "u1", employee: { id: "emp-1", bankAccount: null } });
    mocks.getSalaryAdvances.mockResolvedValueOnce([]);
    const profileErrView = renderPage();
    expect(await screen.findByTestId("worker-advances-error-state")).toBeTruthy();
    expect(screen.queryByText(/هیچ درخواست مساعده‌ای ثبت نشده است/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /تلاش مجدد/ }));
    expect(await screen.findByText(/هیچ درخواست مساعده‌ای ثبت نشده است/)).toBeTruthy();
    profileErrView.unmount();

    // 3. advancesQ 403 forbidden state
    mocks.getMyProfile.mockResolvedValueOnce({ id: "u1", employee: { id: "emp-1", bankAccount: null } });
    mocks.getSalaryAdvances.mockRejectedValueOnce(
      new ApiException(403, { error: "FORBIDDEN", message: "شما مجوز مشاهده سوابق مساعده را ندارید." }),
    );
    renderPage();
    expect(await screen.findByTestId("worker-advances-forbidden-state")).toBeTruthy();
    expect(screen.queryByText(/هیچ درخواست مساعده‌ای ثبت نشده است/)).toBeNull();
  });

  it("06.05-F09b: WorkerAdvancesPage defaults to current Jalali period and does not fabricate trackingCode when null", async () => {
    setCurrencyConfig({ stored: "TOMAN", panel: "TOMAN" });
    const nowJ = toJalali(new Date());
    mocks.getMyProfile.mockResolvedValueOnce({ id: "u1", employee: { id: "emp-1", bankAccount: null } });
    mocks.getSalaryAdvances.mockResolvedValueOnce([
      {
        id: "adv-no-track",
        employeeId: "emp-1",
        amount: 10_000_000,
        periodYear: nowJ.jy,
        periodMonth: nowJ.jm,
        requestDate: "2026-12-15T00:00:00.000Z",
        paidDate: "2026-12-16T00:00:00.000Z",
        trackingCode: null,
        paymentMethod: "CASH",
        status: "PAID",
      },
    ]);

    renderPage();
    expect(await screen.findByText(/سوابق درخواست‌های مساعده \(۱\)/)).toBeTruthy();
    expect(screen.queryByText("ثبت شده")).toBeNull();
  });
});
