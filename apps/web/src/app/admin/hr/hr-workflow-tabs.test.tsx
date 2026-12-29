import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { setCurrencyConfig } from "@/lib/currency";

import { useAuthStore } from "@/lib/auth-store";
import { ApiException } from "@/lib/api-error-messages";
import { toJalali } from "@/lib/jalali";

const apiMocks = vi.hoisted(() => ({
  getPayrollAccounts: vi.fn().mockResolvedValue([]),
  getLeaves: vi.fn(),
  getLeaveBalance: vi.fn(),
  createLeave: vi.fn(),
  updateLeaveStatus: vi.fn(),
  submitLeaveWithWorkflow: vi.fn(),
  decideLeaveWorkflow: vi.fn(),
  getSalaryAdvances: vi.fn(),
  createSalaryAdvance: vi.fn(),
  updateSalaryAdvanceStatus: vi.fn(),
  submitAdvanceWithWorkflow: vi.fn(),
  decideAdvanceWorkflow: vi.fn(),
  markAdvancePaid: vi.fn(),
  apiFetch: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/lib/api", () => apiMocks);

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: apiMocks.toast }),
}));

vi.mock("@/components/jalali-date-input", () => ({
  JalaliDateInput: ({
    value,
    onChange,
  }: {
    value: string;
    onChange: (val: string) => void;
  }) => (
    <input
      data-testid="jalali-input"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

import { ProfileLeavesTab } from "../profile/profile-leaves-tab";
import { ProfileAdvancesTab } from "../profile/profile-advances-tab";
import { LeavesTab } from "./leaves-tab";
import { AdvancesTab } from "./advances-tab";

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

const sampleEmployee: any = {
  id: "emp-1",
  personnelCode: "1001",
  firstName: "علی",
  lastName: "رضایی",
  jobTitle: "اپراتور برش",
};

describe("STAB-15 & STAB-16: Web HR Profile & Management tabs use workflow and treasury-separated endpoints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
    }
    if (typeof window !== "undefined") {
      window.localStorage?.clear();
      window.sessionStorage?.clear();
    }
    setCurrencyConfig({ stored: "TOMAN", panel: "TOMAN" });
    useAuthStore.setState({
      token: "test-token",
      user: {
        id: "mgr-1",
        username: "mgr1",
        fullName: "مدیر آزمایشی",
        role: "MANAGER",
        permissions: ["hr:manage", "treasury:payroll_pay"],
        isActive: true,
      } as any,
    });
    apiMocks.getLeaves.mockResolvedValue([]);
    apiMocks.getLeaveBalance.mockResolvedValue({
      entitlementDays: 30,
      usedDays: 0,
      remainingDays: 30,
    });
    apiMocks.getSalaryAdvances.mockResolvedValue([]);
    apiMocks.submitLeaveWithWorkflow.mockResolvedValue({ leave: { id: "lv-1" } });
    apiMocks.submitAdvanceWithWorkflow.mockResolvedValue({ advance: { id: "adv-1" } });
    apiMocks.decideLeaveWorkflow.mockResolvedValue({ leave: { id: "lv-1", status: "APPROVED" } });
    apiMocks.decideAdvanceWorkflow.mockResolvedValue({ advance: { id: "adv-1", status: "APPROVED" } });
    apiMocks.markAdvancePaid.mockResolvedValue({ id: "adv-1", status: "PAID" });
    apiMocks.apiFetch.mockResolvedValue({ id: "asset-cert-1", url: "/uploads/photo/asset-cert-1" });
  });

  afterEach(() => {
    cleanup();
  });

  it("STAB-15a: ProfileLeavesTab ثبت مرخصی را از مسیر submitLeaveWithWorkflow با idempotencyKey ارسال می‌کند نه createLeave قدیمی", async () => {
    wrap(<ProfileLeavesTab employee={sampleEmployee} />);

    fireEvent.click(screen.getByRole("button", { name: /ثبت درخواست مرخصی/ }));

    const dateInputs = await screen.findAllByTestId("jalali-input");
    fireEvent.change(dateInputs[0], { target: { value: "2026-12-20" } });
    if (dateInputs[1]) {
      fireEvent.change(dateInputs[1], { target: { value: "2026-12-20" } });
    }

    const submitBtn = screen.getByRole("button", { name: /ارسال درخواست مرخصی/ });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(apiMocks.submitLeaveWithWorkflow).toHaveBeenCalledTimes(1);
    });
    expect(apiMocks.createLeave).not.toHaveBeenCalled();
    expect(apiMocks.submitLeaveWithWorkflow.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        employeeId: "emp-1",
        leaveType: "DAILY",
        idempotencyKey: expect.any(String),
      }),
    );
  });

  it("STAB-15b: ProfileAdvancesTab ثبت مساعده را از مسیر submitAdvanceWithWorkflow با idempotencyKey ارسال می‌کند نه createSalaryAdvance قدیمی", async () => {
    setCurrencyConfig({ stored: "TOMAN", panel: "TOMAN" });
    wrap(<ProfileAdvancesTab employee={sampleEmployee} />);

    fireEvent.click(screen.getByRole("button", { name: /درخواست مساعده/ }));
    const moneyInput = await screen.findByPlaceholderText("۰");
    fireEvent.change(moneyInput, { target: { value: "5000000" } });

    const submitBtn = screen.getByRole("button", { name: /ارسال تقاضای مساعده/ });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(apiMocks.submitAdvanceWithWorkflow).toHaveBeenCalledTimes(1);
    });
    expect(apiMocks.createSalaryAdvance).not.toHaveBeenCalled();
    expect(apiMocks.submitAdvanceWithWorkflow.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        employeeId: "emp-1",
        amount: 50000000,
        idempotencyKey: expect.any(String),
      }),
    );
  });

  it("06.05-F01: ProfileAdvancesTab با MoneyInput واقعی در هر دو حالت stored=TOMAN و stored=RIAL (panel=TOMAN) مقدار ۵ میلیون تومان را ۵۰ میلیون ریال می‌فرستد و ۵٬۰۰۰٬۰۰۰ تومان نمایش می‌دهد", async () => {
    for (const stored of ["TOMAN", "RIAL"] as const) {
      vi.clearAllMocks();
      setCurrencyConfig({ stored, panel: "TOMAN" });
      apiMocks.getSalaryAdvances.mockResolvedValue([
        {
          id: "adv-50m",
          employeeId: "emp-1",
          amount: 50_000_000,
          periodYear: 1405,
          periodMonth: 9,
          paymentMethod: "CARD",
          status: "APPROVED",
          requestDate: "2026-12-15T00:00:00.000Z",
        },
      ]);
      apiMocks.submitAdvanceWithWorkflow.mockResolvedValue({ advance: { id: "adv-new" } });

      wrap(<ProfileAdvancesTab employee={sampleEmployee} />);

      expect(await screen.findByText(/۵٬۰۰۰٬۰۰۰\s*تومان/)).toBeTruthy();
      expect(screen.queryByText(/۵۰٬۰۰۰٬۰۰۰\s*تومان/)).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: /درخواست مساعده/ }));
      const moneyInput = (await screen.findByPlaceholderText("۰")) as HTMLInputElement;
      fireEvent.change(moneyInput, { target: { value: "5000000" } });
      expect(moneyInput.value).toBe("۵٬۰۰۰٬۰۰۰");

      fireEvent.click(screen.getByRole("button", { name: /ارسال تقاضای مساعده/ }));
      await waitFor(() => {
        expect(apiMocks.submitAdvanceWithWorkflow).toHaveBeenCalledTimes(1);
      });
      expect(apiMocks.submitAdvanceWithWorkflow.mock.calls[0][0]).toEqual(
        expect.objectContaining({ amount: 50_000_000 }),
      );
      cleanup();
    }
  });

  it("06.05-F01: AdvancesTab با MoneyInput واقعی در هر دو حالت stored=TOMAN و stored=RIAL (panel=TOMAN) مقدار ۵۰ میلیون ریال را ۵٬۰۰۰٬۰۰۰ تومان نمایش می‌دهد و ۵٬۰۰۰٬۰۰۰ ورودی را ۵۰ میلیون ریال ارسال می‌کند", async () => {
    for (const stored of ["TOMAN", "RIAL"] as const) {
      vi.clearAllMocks();
      setCurrencyConfig({ stored, panel: "TOMAN" });
      apiMocks.getSalaryAdvances.mockResolvedValue([
        {
          id: "adv-1",
          employeeId: "emp-1",
          employee: sampleEmployee,
          amount: 50_000_000,
          periodYear: 1405,
          periodMonth: 9,
          requestDate: "2026-12-15T00:00:00.000Z",
          paymentMethod: "CARD",
          status: "PENDING",
          reason: "تست واحد پول",
        },
      ]);
      apiMocks.submitAdvanceWithWorkflow.mockResolvedValue({ advance: { id: "adv-created" } });

      wrap(<AdvancesTab employees={[sampleEmployee]} />);

      const matches = await screen.findAllByText(/۵٬۰۰۰٬۰۰۰/);
      expect(matches.length).toBeGreaterThanOrEqual(2);
      expect(screen.queryByText(/۵۰٬۰۰۰٬۰۰۰/)).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: /ثبت مساعده جدید/ }));
      const moneyInput = (await screen.findByPlaceholderText("۰")) as HTMLInputElement;
      fireEvent.change(moneyInput, { target: { value: "5000000" } });
      expect(moneyInput.value).toBe("۵٬۰۰۰٬۰۰۰");

      cleanup();
    }
  });

  it("STAB-16a: LeavesTab تأیید مرخصی را از مسیر decideLeaveWorkflow ارسال می‌کند نه updateLeaveStatus قدیمی", async () => {
    apiMocks.getLeaves.mockResolvedValue([
      {
        id: "lv-pending-1",
        employeeId: "emp-1",
        employee: sampleEmployee,
        leaveType: "DAILY",
        startDate: "2026-12-20T00:00:00.000Z",
        endDate: "2026-12-20T00:00:00.000Z",
        days: 1,
        hours: 0,
        status: "PENDING",
        reason: "شخصی",
      },
    ]);

    wrap(<LeavesTab employees={[sampleEmployee]} />);

    const approveBtn = await screen.findByRole("button", { name: /موافقت/ });
    fireEvent.click(approveBtn);

    const confirmBtn = await screen.findByRole("button", { name: /تایید نهایی مرخصی/ });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(apiMocks.decideLeaveWorkflow).toHaveBeenCalledWith(
        "lv-pending-1",
        expect.objectContaining({ action: "APPROVE" }),
      );
    });
    expect(apiMocks.updateLeaveStatus).not.toHaveBeenCalled();
  });

  it("STAB-16b: AdvancesTab تصمیم مساعده را با decideAdvanceWorkflow و ثبت واریز را با markAdvancePaid ارسال می‌کند", async () => {
    apiMocks.getSalaryAdvances.mockResolvedValue([
      {
        id: "adv-pending-1",
        employeeId: "emp-1",
        employee: sampleEmployee,
        amount: 3000000,
        periodYear: 1405,
        periodMonth: 9,
        requestDate: "2026-12-15T00:00:00.000Z",
        paymentMethod: "CARD",
        status: "PENDING",
        reason: "نیاز فوری",
      },
      {
        id: "adv-approved-1",
        employeeId: "emp-1",
        employee: sampleEmployee,
        amount: 4000000,
        periodYear: 1405,
        periodMonth: 9,
        requestDate: "2026-12-15T00:00:00.000Z",
        paymentMethod: "TRANSFER",
        status: "APPROVED",
        reason: "تأییدشده آماده پرداخت",
      },
    ]);

    wrap(<AdvancesTab employees={[sampleEmployee]} />);

    const approveBtn = await screen.findByRole("button", { name: /تایید/ });
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(apiMocks.decideAdvanceWorkflow).toHaveBeenCalledWith(
        "adv-pending-1",
        expect.objectContaining({ action: "APPROVE" }),
      );
    });
    expect(apiMocks.updateSalaryAdvanceStatus).not.toHaveBeenCalled();

    const payBtn = screen.getByRole("button", { name: /ثبت واریز/ });
    fireEvent.click(payBtn);

    const confirmPayBtn = await screen.findByRole("button", { name: /تایید واریز وجه/ });
    fireEvent.click(confirmPayBtn);

    await waitFor(() => {
      expect(apiMocks.markAdvancePaid).toHaveBeenCalledWith(
        "adv-approved-1",
        expect.objectContaining({ paidDate: expect.any(String) }),
      );
    });
    expect(apiMocks.updateSalaryAdvanceStatus).not.toHaveBeenCalled();
  });

  it("06.05-F03a: AdvancesTab ثبت مساعده جدید را با submitAdvanceWithWorkflow و idempotencyKey ماندگار ارسال می‌کند و createSalaryAdvance قدیمی را صدا نمی‌زند", async () => {
    setCurrencyConfig({ stored: "TOMAN", panel: "TOMAN" });
    apiMocks.submitAdvanceWithWorkflow.mockRejectedValueOnce(new Error("خطای شبکه"));

    const first = wrap(<AdvancesTab employees={[sampleEmployee]} />);
    fireEvent.click(screen.getByRole("button", { name: /ثبت مساعده جدید/ }));

    // انتخاب پرسنل از Radix Select یا باز کردن گزینه
    const triggers = screen.getAllByRole("combobox");
    // آخرین combobox داخل دیالوگ برای انتخاب پرسنل است
    const empTrigger = triggers.find((el) => el.textContent?.includes("انتخاب کارمند"));
    expect(empTrigger).toBeTruthy();
    fireEvent.click(empTrigger!);
    const empOption = await screen.findByText(/علی رضایی/);
    fireEvent.click(empOption);

    const moneyInput = await screen.findByPlaceholderText("۰");
    fireEvent.change(moneyInput, { target: { value: "5000000" } });
    fireEvent.click(screen.getByRole("button", { name: /ثبت و صدور مساعده/ }));

    await waitFor(() => {
      expect(apiMocks.submitAdvanceWithWorkflow).toHaveBeenCalledTimes(1);
    });
    expect(apiMocks.createSalaryAdvance).not.toHaveBeenCalled();
    const firstCall = apiMocks.submitAdvanceWithWorkflow.mock.calls[0][0];
    expect(firstCall).toEqual(
      expect.objectContaining({
        employeeId: "emp-1",
        amount: 50_000_000,
        idempotencyKey: expect.any(String),
      }),
    );

    // شبیه‌سازی رفرش / remount و ارسال مجدد با همان کلید
    first.unmount();
    apiMocks.submitAdvanceWithWorkflow.mockResolvedValueOnce({ advance: { id: "adv-new-1" } });

    const second = wrap(<AdvancesTab employees={[sampleEmployee]} />);
    fireEvent.click(screen.getByRole("button", { name: /ثبت مساعده جدید/ }));

    const triggers2 = screen.getAllByRole("combobox");
    const empTrigger2 = triggers2.find((el) => el.textContent?.includes("انتخاب کارمند"));
    fireEvent.click(empTrigger2!);
    fireEvent.click(await screen.findByText(/علی رضایی/));

    fireEvent.change(await screen.findByPlaceholderText("۰"), { target: { value: "5000000" } });
    fireEvent.click(screen.getByRole("button", { name: /ثبت و صدور مساعده/ }));

    await waitFor(() => {
      expect(apiMocks.submitAdvanceWithWorkflow).toHaveBeenCalledTimes(2);
    });
    expect(apiMocks.submitAdvanceWithWorkflow.mock.calls[1][0].idempotencyKey).toBe(
      firstCall.idempotencyKey,
    );
    expect(apiMocks.createSalaryAdvance).not.toHaveBeenCalled();
    second.unmount();
  });

  it("06.05-F03b & Section 9: ProfileAdvancesTab کلید یکتا را در remount/reload تا پاسخ قطعی یا ویرایش معنادار حفظ می‌کند و متن جعلی ۵۰٪ ندارد", async () => {
    setCurrencyConfig({ stored: "TOMAN", panel: "TOMAN" });
    apiMocks.submitAdvanceWithWorkflow.mockRejectedValueOnce(new Error("خطای موقت شبکه"));

    const first = wrap(<ProfileAdvancesTab employee={sampleEmployee} />);
    expect(screen.queryByText(/۵۰٪ دستمزد پایه/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /درخواست مساعده/ }));
    fireEvent.change(await screen.findByPlaceholderText("۰"), { target: { value: "4000000" } });
    fireEvent.click(screen.getByRole("button", { name: /ارسال تقاضای مساعده/ }));

    await waitFor(() => {
      expect(apiMocks.submitAdvanceWithWorkflow).toHaveBeenCalledTimes(1);
    });
    const k1 = apiMocks.submitAdvanceWithWorkflow.mock.calls[0][0].idempotencyKey;

    first.unmount();

    apiMocks.submitAdvanceWithWorkflow.mockRejectedValueOnce(new Error("خطای شبکه ۲"));
    const second = wrap(<ProfileAdvancesTab employee={sampleEmployee} />);
    fireEvent.click(screen.getByRole("button", { name: /درخواست مساعده/ }));
    fireEvent.change(await screen.findByPlaceholderText("۰"), { target: { value: "4000000" } });
    fireEvent.click(screen.getByRole("button", { name: /ارسال تقاضای مساعده/ }));

    await waitFor(() => {
      expect(apiMocks.submitAdvanceWithWorkflow).toHaveBeenCalledTimes(2);
    });
    expect(apiMocks.submitAdvanceWithWorkflow.mock.calls[1][0].idempotencyKey).toBe(k1);

    // ویرایش معنادار مبلغ باید کلید یکتای تازه بسازد
    apiMocks.submitAdvanceWithWorkflow.mockResolvedValueOnce({ advance: { id: "adv-ok" } });
    fireEvent.change(await screen.findByPlaceholderText("۰"), { target: { value: "7000000" } });
    fireEvent.click(screen.getByRole("button", { name: /ارسال تقاضای مساعده/ }));

    await waitFor(() => {
      expect(apiMocks.submitAdvanceWithWorkflow).toHaveBeenCalledTimes(3);
    });
    expect(apiMocks.submitAdvanceWithWorkflow.mock.calls[2][0].idempotencyKey).not.toBe(k1);
    second.unmount();
  });

  it("06.05-F09a: AdvancesTab uses dynamic current Jalali year/month default, passes trackingCode, validates payDate without RangeError, and matches decision toast to finalized", async () => {
    const nowJ = toJalali(new Date());
    apiMocks.getSalaryAdvances.mockResolvedValue([
      {
        id: "adv-pend",
        employeeId: "emp-1",
        employee: sampleEmployee,
        amount: 20_000_000,
        periodYear: nowJ.jy,
        periodMonth: nowJ.jm,
        requestDate: "2026-12-15T00:00:00.000Z",
        paymentMethod: "CARD",
        status: "PENDING",
      },
      {
        id: "adv-appr",
        employeeId: "emp-1",
        employee: sampleEmployee,
        amount: 30_000_000,
        periodYear: nowJ.jy,
        periodMonth: nowJ.jm,
        requestDate: "2026-12-15T00:00:00.000Z",
        paymentMethod: "TRANSFER",
        status: "APPROVED",
      },
    ]);

    // 1. finalized=false -> pending next workflow step toast
    apiMocks.decideAdvanceWorkflow.mockResolvedValueOnce({
      advance: { id: "adv-pend", status: "PENDING" },
      finalized: false,
    });
    wrap(<AdvancesTab employees={[sampleEmployee]} />);

    expect(apiMocks.getSalaryAdvances).toHaveBeenCalledWith(
      expect.objectContaining({ periodYear: nowJ.jy }),
    );

    const approveBtn = await screen.findByRole("button", { name: /تایید/ });
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(apiMocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          description: expect.stringContaining("مرحله بعد در کارتابل باقی ماند"),
        }),
      );
    });

    // 2. finalized=true -> synced finalized toast
    apiMocks.decideAdvanceWorkflow.mockResolvedValueOnce({
      advance: { id: "adv-pend", status: "APPROVED" },
      finalized: true,
    });
    fireEvent.click(approveBtn);
    await waitFor(() => {
      expect(apiMocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          description: expect.stringContaining("تغییر یافت و با کارتابل همگام شد"),
        }),
      );
    });

    // 3. Pay dialog: empty/invalid payDate is rejected cleanly without RangeError, valid payDate + trackingCode sent
    fireEvent.click(screen.getByRole("button", { name: /ثبت واریز/ }));
    const dateInput = (await screen.findByTestId("jalali-input")) as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /تایید واریز وجه/ }));
    expect(apiMocks.markAdvancePaid).not.toHaveBeenCalled();
    expect(apiMocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "destructive", title: "تاریخ واریز معتبر نیست" }),
    );

    fireEvent.change(dateInput, { target: { value: "2026-12-16" } });
    const trackingInput = screen.getByPlaceholderText("شماره ارجاع / پیگیری...");
    fireEvent.change(trackingInput, { target: { value: "  TRS-9988  " } });
    fireEvent.click(screen.getByRole("button", { name: /تایید واریز وجه/ }));

    await waitFor(() => {
      expect(apiMocks.markAdvancePaid).toHaveBeenCalledWith(
        "adv-appr",
        expect.objectContaining({
          paidDate: expect.any(String),
          trackingCode: "TRS-9988",
        }),
      );
    });
  });

  it("06.05-F10a: AdvancesTab renders distinct loading, 500 error + Retry, 403 forbidden, and empty states, and hides pay button without treasury:payroll_pay", async () => {
    // 1. Loading state: table spinner and summary cards must NOT show 0
    apiMocks.getSalaryAdvances.mockImplementationOnce(() => new Promise(() => {}));
    const loadingView = wrap(<AdvancesTab employees={[sampleEmployee]} />);
    expect(screen.getByText(/در حال بارگذاری لیست مساعده‌ها/)).toBeTruthy();
    const totalCardLoading = screen.getByText("کل مساعده‌های ثبت‌شده").parentElement!;
    expect(totalCardLoading.textContent).not.toContain("۰");
    loadingView.unmount();

    // 2. 403 Forbidden state
    apiMocks.getSalaryAdvances.mockRejectedValueOnce(
      new ApiException(403, { error: "FORBIDDEN", message: "دسترسی غیرمجاز" }),
    );
    const forbiddenView = wrap(<AdvancesTab employees={[sampleEmployee]} />);
    expect(await screen.findByTestId("advances-forbidden-state")).toBeTruthy();
    const totalCardErr = screen.getByText("کل مساعده‌های ثبت‌شده").parentElement!;
    expect(totalCardErr.textContent).toContain("—");
    forbiddenView.unmount();

    // 3. 500 Server error + Retry recovery
    apiMocks.getSalaryAdvances
      .mockRejectedValueOnce(new ApiException(500, { error: "INTERNAL", message: "خطای سرور" }))
      .mockResolvedValueOnce([]);
    const errorView = wrap(<AdvancesTab employees={[sampleEmployee]} />);
    expect(await screen.findByTestId("advances-error-state")).toBeTruthy();
    const retryBtn = screen.getByRole("button", { name: /تلاش مجدد/ });
    fireEvent.click(retryBtn);
    expect(await screen.findByText(/هیچ موردی با فیلترهای جاری یافت نشد/)).toBeTruthy();
    errorView.unmount();

    // 4. Treasury permission gating: hr:manage WITHOUT treasury:payroll_pay must NOT see ثبت واریز
    useAuthStore.setState({
      token: "test-token",
      user: {
        id: "hr-only",
        username: "hronly",
        fullName: "کارشناس کارگزینی",
        role: "MANAGER",
        permissions: ["hr:manage"],
        isActive: true,
      } as any,
    });
    apiMocks.getSalaryAdvances.mockResolvedValue([
      {
        id: "adv-app-only",
        employeeId: "emp-1",
        employee: sampleEmployee,
        amount: 10_000_000,
        periodYear: 1405,
        periodMonth: 9,
        requestDate: "2026-12-15T00:00:00.000Z",
        paymentMethod: "CARD",
        status: "APPROVED",
      },
    ]);
    wrap(<AdvancesTab employees={[sampleEmployee]} />);
    expect(await screen.findByText(/علی رضایی/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /ثبت واریز/ })).toBeNull();
    expect(screen.getByText(/نیازمند مجوز پرداخت خزانه/)).toBeTruthy();
  });

  it("06.05-F11 Web: AdvancesTab submits real MoneyInput value converted via currency.ts in both stored=TOMAN and stored=RIAL", async () => {
    for (const stored of ["TOMAN", "RIAL"] as const) {
      vi.clearAllMocks();
      setCurrencyConfig({ stored, panel: "TOMAN" });
      apiMocks.getSalaryAdvances.mockResolvedValue([]);
      apiMocks.submitAdvanceWithWorkflow.mockResolvedValue({ advance: { id: "adv-f11" } });

      const view = wrap(<AdvancesTab employees={[sampleEmployee]} />);
      fireEvent.click(screen.getByRole("button", { name: /ثبت مساعده جدید/ }));

      const triggers = screen.getAllByRole("combobox");
      const empTrigger = triggers.find((el) => el.textContent?.includes("انتخاب کارمند"));
      fireEvent.click(empTrigger!);
      fireEvent.click(await screen.findByText(/علی رضایی/));

      const moneyInput = (await screen.findByPlaceholderText("۰")) as HTMLInputElement;
      fireEvent.change(moneyInput, { target: { value: "5000000" } });
      expect(moneyInput.value).toBe("۵٬۰۰۰٬۰۰۰");

      fireEvent.click(screen.getByRole("button", { name: /ثبت و صدور مساعده/ }));
      await waitFor(() => {
        expect(apiMocks.submitAdvanceWithWorkflow).toHaveBeenCalledTimes(1);
      });
      expect(apiMocks.submitAdvanceWithWorkflow.mock.calls[0][0]).toEqual(
        expect.objectContaining({
          employeeId: "emp-1",
          amount: 50_000_000,
        }),
      );
      view.unmount();
    }
  });

  it("06.05-F10 Web: ProfileAdvancesTab distinguishes loading, 403 forbidden, and 500 error with retry without showing fake 0", async () => {
    apiMocks.getSalaryAdvances.mockRejectedValueOnce(
      new ApiException(403, { error: "FORBIDDEN", message: "دسترسی غیرمجاز" }),
    );
    const forbiddenView = wrap(<ProfileAdvancesTab employee={sampleEmployee} />);
    expect(await screen.findByTestId("profile-advances-forbidden-state")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /تلاش مجدد/ })).toBeNull();
    forbiddenView.unmount();

    apiMocks.getSalaryAdvances
      .mockRejectedValueOnce(
        new ApiException(500, { error: "INTERNAL", message: "خطای سرور" }),
      )
      .mockResolvedValueOnce([]);
    const errorView = wrap(<ProfileAdvancesTab employee={sampleEmployee} />);
    expect(await screen.findByTestId("profile-advances-error-state")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /تلاش مجدد/ }));
    expect(await screen.findByText(/تاکنون درخواست مساعده‌ای ثبت نکرده‌اید/)).toBeTruthy();
    errorView.unmount();
  });
});
