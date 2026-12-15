import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { EmployeeSummaryCard, type EmployeeSummaryData } from "./employee-summary-card";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function buildSummaryWithPermissions(
  canManageRecords: boolean,
  canViewConfidential: boolean,
): EmployeeSummaryData {
  return {
    employee: {
      id: "emp-1",
      personnelCode: "EMP-1",
      firstName: "علی",
      lastName: "رضایی",
      fullName: "علی رضایی",
      jobTitle: "برشکار",
      isActive: true,
    },
    range: { from: "2026-03-21T00:00:00.000Z", to: "2026-06-21T23:59:59.999Z", year: 1405 },
    policies: {
      longTermLeaveThresholdDays: 5,
      maxHourlyLeaveHoursPerDay: 4,
      dailyWorkHours: 8,
      annualLeaveEntitlementDays: 30,
    },
    leave: { availability: "UNAUTHORIZED", data: null },
    advances: { availability: "UNAUTHORIZED", data: null },
    attendance: {
      availability: "OK",
      data: {
        presentDays: 1,
        lateDays: 0,
        leaveDays: 0,
        unauthorizedAbsenceDays: 0,
        totalWorkedMinutes: 480,
        totalDelayMinutes: 0,
        totalOvertimeMinutes: 0,
        recordedDays: 1,
      },
    },
    workloadAndQuality: {
      availability: "OK",
      data: {
        sessionsCount: 1,
        durationMinutes: 60,
        acceptedCount: 5,
        confirmedDefectsCount: 0,
        confirmedDefectsReworkMinutes: 0,
        stationsWorked: ["CUTTING"],
      },
    },
    records: {
      availability: "OK",
      data: { positive: [], skills: [], training: [], notes: [] },
    },
    assignedTools: [],
    permissions: {
      canViewAdvances: false,
      canManageRecords,
      canViewConfidential,
    },
  };
}

describe("Stage 5C — EmployeeSummaryCard Error Recovery & Permission Gates", () => {
  it("STAB-62: keeps date range inputs and reset action visible on 400 / invalid date range error so user can recover without reloading", () => {
    const onRangeChange = vi.fn();
    render(
      <EmployeeSummaryCard
        summary={undefined}
        isLoading={false}
        isError={true}
        errorMessage="تاریخ شروع نمی‌تواند بزرگ‌تر از تاریخ پایان باشد"
        from="2026-06-21"
        to="2026-03-21"
        onRangeChange={onRangeChange}
      />,
    );

    expect(screen.getByText(/تاریخ شروع نمی‌تواند بزرگ‌تر از تاریخ پایان باشد/)).toBeTruthy();
    const fromInput = screen.getByLabelText(/تاریخ شروع/) as HTMLInputElement;
    const toInput = screen.getByLabelText(/تاریخ پایان/) as HTMLInputElement;
    expect(fromInput.value).toBe("2026-06-21");
    expect(toInput.value).toBe("2026-03-21");

    const resetBtn = screen.getByRole("button", { name: /بازنشانی بازه/ });
    fireEvent.click(resetBtn);
    expect(onRangeChange).toHaveBeenCalledTimes(1);
    const [nextFrom, nextTo] = onRangeChange.mock.calls[0];
    expect(nextFrom <= nextTo).toBe(true);
  });

  it("STAB-63: respects server permissions.canManageRecords & canViewConfidential instead of allowing unconditional add/confidential controls", () => {
    // ۱. حتی اگر prop قدیمی canAddRecord={true} پاس داده شده باشد، وقتی سرور canManageRecords=false دهد دکمهٔ ثبت سابقه مخفی می‌شود
    const { rerender } = render(
      <EmployeeSummaryCard
        summary={buildSummaryWithPermissions(false, false)}
        isLoading={false}
        isError={false}
        from="2026-03-21"
        to="2026-06-21"
        canAddRecord={true}
        onAddRecord={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: /افزودن رکورد پرونده/ })).toBeNull();

    // ۲. وقتی canManageRecords=true ولی canViewConfidential=false است، فرم ثبت باز می‌شود اما چک‌باکس «محرمانه» پنهان است
    rerender(
      <EmployeeSummaryCard
        summary={buildSummaryWithPermissions(true, false)}
        isLoading={false}
        isError={false}
        from="2026-03-21"
        to="2026-06-21"
        canAddRecord={true}
        onAddRecord={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /افزودن رکورد پرونده/ }));
    expect(screen.queryByText(/محرمانه \(فقط مدیر کارگزینی\)/)).toBeNull();
  });
});
