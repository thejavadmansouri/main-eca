import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const apiMocks = vi.hoisted(() => ({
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
}));

vi.mock("@/lib/api", () => apiMocks);

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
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

vi.mock("@/components/money-input", () => ({
  MoneyInput: ({
    value,
    onChange,
  }: {
    value: number;
    onChange: (val: number) => void;
  }) => (
    <input
      data-testid="money-input"
      type="number"
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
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
    wrap(<ProfileAdvancesTab employee={sampleEmployee} />);

    fireEvent.click(screen.getByRole("button", { name: /درخواست مساعده/ }));
    const moneyInput = await screen.findByTestId("money-input");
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
        amount: 5000000,
        idempotencyKey: expect.any(String),
      }),
    );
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
});
