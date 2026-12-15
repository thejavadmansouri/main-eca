import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  EmployeeSummaryCard,
  type EmployeeSummaryData,
} from "./employee-summary-card";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function buildFullSummary(
  overrides: Partial<EmployeeSummaryData> = {},
): EmployeeSummaryData {
  return {
    employee: {
      id: "emp-1",
      personnelCode: "EMP-1001",
      firstName: "علی",
      lastName: "رضایی",
      fullName: "علی رضایی",
      jobTitle: "اپراتور ارشد CNC",
      isActive: true,
      hireDate: "2025-03-21T00:00:00.000Z",
      userId: "user-emp-1",
      supervisorUserId: "user-sup-1",
      supervisorName: "مهدی کریمی",
      department: {
        id: "dep-1",
        name: "کارگاه تولید چوب",
        code: "PROD",
      },
    },
    range: {
      from: "2026-03-21T00:00:00.000Z",
      to: "2026-06-21T23:59:59.999Z",
      year: 1405,
    },
    policies: {
      longTermLeaveThresholdDays: 5,
      maxHourlyLeaveHoursPerDay: 4,
      dailyWorkHours: 8,
      annualLeaveEntitlementDays: 30,
    },
    leave: {
      availability: "OK",
      data: {
        hourlyCount: 2,
        hourlyHours: 4,
        dailyDays: 6,
        longTermCount: 1,
        longTermDays: 5,
        sickDays: 2,
        unpaidDays: 1,
        pendingCount: 1,
        annualEntitledDays: 30,
        annualUsedDays: 6.5,
        annualRemainingDays: 23.5,
        longTermThresholdDays: 5,
        maxHourlyLeaveHoursPerDay: 4,
      },
    },
    advances: {
      availability: "OK",
      data: {
        pendingTotal: 10_000_000,
        pendingCount: 1,
        approvedUnpaidTotal: 25_000_000,
        approvedUnpaidCount: 1,
        paidOpenTotal: 15_000_000,
        paidOpenCount: 1,
        deductedTotal: 30_000_000,
        deductedCount: 1,
        rejectedCount: 0,
        totalReceived: 45_000_000,
        currency: "RIAL",
      },
    },
    attendance: {
      availability: "OK",
      data: {
        presentDays: 22,
        lateDays: 2,
        leaveDays: 1,
        unauthorizedAbsenceDays: 0,
        totalWorkedMinutes: 10560,
        totalDelayMinutes: 45,
        totalOvertimeMinutes: 180,
        recordedDays: 23,
      },
    },
    workloadAndQuality: {
      availability: "OK",
      data: {
        sessionsCount: 14,
        durationMinutes: 720,
        acceptedCount: 42,
        confirmedDefectsCount: 1,
        confirmedDefectsReworkMinutes: 35,
        stationsWorked: ["CNC", "CUTTING"],
      },
    },
    records: {
      availability: "OK",
      data: {
        positive: [
          {
            id: "rec-pos-1",
            kind: "POSITIVE",
            title: "تقدیر بابت کاهش ضایعات برش",
            description: "بهینه‌سازی چیدمان ورق در سفارش‌های فروردین",
            stationCode: "CUTTING",
            eventDate: "2026-04-15T00:00:00.000Z",
            recordedByName: "مدیر تولید",
          },
        ],
        skills: [
          {
            id: "rec-sk-1",
            kind: "SKILL",
            title: "برنامه‌نویسی و اپراتوری CNC پنج‌محور",
            stationCode: "CNC",
            level: "EXPERT",
          },
        ],
        training: [
          {
            id: "rec-tr-1",
            kind: "TRAINING",
            title: "دوره ایمنی کارگاه و اطفای حریق",
            level: "INTERMEDIATE",
            eventDate: "2026-04-01T00:00:00.000Z",
          },
        ],
        notes: [
          {
            id: "rec-nt-1",
            kind: "NOTE",
            title: "یادداشت محرمانه ارزیابی دوره‌ای",
            isConfidential: true,
          },
        ],
      },
    },
    assignedTools: [
      {
        id: "tool-1",
        code: "CNC-02",
        name: "مته فرز کارباید ۱۲ میلی‌متر",
        toolType: "CNC_BIT",
        status: "ACTIVE",
        machineName: "CNC پایون",
        location: "کارگاه ۱",
      },
    ],
    permissions: {
      canViewAdvances: true,
      canViewConfidential: true,
      canManageRecords: true,
    },
    ...overrides,
  };
}

describe("Phase 6 — EmployeeSummaryCard", () => {
  it("حالت‌های بارگذاری، خطا و داده خالی را به‌صورت مجزا نمایش می‌دهد", () => {
    const { rerender } = render(
      <EmployeeSummaryCard isLoading from="2026-03-21" to="2026-06-21" />,
    );
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.getByText(/در حال بارگذاری خلاصه عملکرد/)).toBeTruthy();

    rerender(
      <EmployeeSummaryCard
        isError
        errorMessage="خطای ارتباط با سرور کارگزینی"
        from="2026-03-21"
        to="2026-06-21"
      />,
    );
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("خطای ارتباط با سرور کارگزینی")).toBeTruthy();

    rerender(
      <EmployeeSummaryCard summary={null} from="2026-03-21" to="2026-06-21" />,
    );
    expect(screen.getByText("اطلاعات خلاصهٔ پرونده در دسترس نیست.")).toBeTruthy();
  });

  it("برای بخش‌های MISSING_DATA و UNAUTHORIZED نشان صریح نمایش می‌دهد و هرگز عدد صفر نشان نمی‌دهد", () => {
    const summary = buildFullSummary({
      advances: {
        availability: "UNAUTHORIZED",
        data: null,
        missingReason: "مشاهدهٔ اطلاعات مساعده نیازمند مجوز مالی است.",
      },
      attendance: {
        availability: "MISSING_DATA",
        data: null,
        missingReason: "رکورد حضور و غیاب رسمی در این بازه ثبت نشده است.",
      },
      workloadAndQuality: {
        availability: "MISSING_DATA",
        data: null,
        missingReason: "حساب کاربری به این پرونده متصل نیست.",
      },
    });

    const { container } = render(
      <EmployeeSummaryCard summary={summary} from="2026-03-21" to="2026-06-21" />,
    );

    const unauthorizedBox = container.querySelector('[data-availability="UNAUTHORIZED"]');
    expect(unauthorizedBox).toBeTruthy();
    expect(within(unauthorizedBox as HTMLElement).getByText("فاقد دسترسی")).toBeTruthy();
    expect(unauthorizedBox?.textContent).not.toMatch(/[0۰]/);
    expect(unauthorizedBox?.textContent).not.toContain("ریال");

    const missingBoxes = container.querySelectorAll('[data-availability="MISSING_DATA"]');
    expect(missingBoxes).toHaveLength(2);
    for (const box of Array.from(missingBoxes)) {
      expect(within(box as HTMLElement).getByText("داده ثبت نشده")).toBeTruthy();
      expect(box.textContent).not.toMatch(/[0۰]/);
    }
    expect(
      screen.getByText("رکورد حضور و غیاب رسمی در این بازه ثبت نشده است."),
    ).toBeTruthy();
    expect(screen.getByText("حساب کاربری به این پرونده متصل نیست.")).toBeTruthy();
  });

  it("مساعده تأییدشده در انتظار پرداخت را از پرداخت‌شده (باز برای کسر) و کسرشده در فیش با واحد ریال جدا می‌کند", () => {
    const summary = buildFullSummary();
    render(
      <EmployeeSummaryCard summary={summary} from="2026-03-21" to="2026-06-21" />,
    );

    const approvedUnpaid = screen.getByTestId("advance-approved-unpaid");
    expect(approvedUnpaid.textContent).toContain("تأییدشده در انتظار پرداخت");
    expect(approvedUnpaid.textContent).toContain("۲۵٬۰۰۰٬۰۰۰ ریال");

    const paidOpen = screen.getByTestId("advance-paid-open");
    expect(paidOpen.textContent).toContain("پرداخت‌شده (باز برای کسر)");
    expect(paidOpen.textContent).toContain("۱۵٬۰۰۰٬۰۰۰ ریال");

    const deducted = screen.getByTestId("advance-deducted");
    expect(deducted.textContent).toContain("کسرشده در فیش");
    expect(deducted.textContent).toContain("۳۰٬۰۰۰٬۰۰۰ ریال");

    const pending = screen.getByTestId("advance-pending");
    expect(pending.textContent).toContain("در انتظار تأیید");
    expect(pending.textContent).toContain("۱۰٬۰۰۰٬۰۰۰ ریال");

    // جمع دریافت‌شده واقعی فقط PAID + DEDUCTED (۴۵ میلیون ریال)، هرگز ۷۰ میلیون ریال نیست!
    expect(screen.getByText("۴۵٬۰۰۰٬۰۰۰ ریال")).toBeTruthy();
  });

  it("تب‌های سوابق مثبت، مهارت‌ها، آموزش، ابزارهای تحویلی و یادداشت‌ها را نمایش می‌دهد", () => {
    const summary = buildFullSummary();
    render(
      <EmployeeSummaryCard summary={summary} from="2026-03-21" to="2026-06-21" />,
    );

    // تب پیش‌فرض: سوابق مثبت
    expect(screen.getByText("تقدیر بابت کاهش ضایعات برش")).toBeTruthy();

    // مهارت‌ها
    fireEvent.click(screen.getByRole("tab", { name: /مهارت‌ها/ }));
    expect(screen.getByText("برنامه‌نویسی و اپراتوری CNC پنج‌محور")).toBeTruthy();

    // آموزش
    fireEvent.click(screen.getByRole("tab", { name: /آموزش/ }));
    expect(screen.getByText("دوره ایمنی کارگاه و اطفای حریق")).toBeTruthy();

    // ابزارهای تحویلی
    fireEvent.click(screen.getByRole("tab", { name: /ابزارهای تحویلی/ }));
    expect(screen.getByText("مته فرز کارباید ۱۲ میلی‌متر")).toBeTruthy();
    expect(screen.getByText("CNC پایون", { exact: false })).toBeTruthy();

    // یادداشت‌ها (با برچسب محرمانه)
    fireEvent.click(screen.getByRole("tab", { name: /یادداشت‌ها/ }));
    expect(screen.getByText("یادداشت محرمانه ارزیابی دوره‌ای")).toBeTruthy();
    expect(screen.getByText("محرمانه")).toBeTruthy();
  });

  it("تغییر بازهٔ زمانی و ثبت رکورد جدید را به کالبک‌های والد منتقل می‌کند", async () => {
    const onRangeChange = vi.fn();
    const onAddRecord = vi.fn().mockResolvedValue(undefined);
    const summary = buildFullSummary();

    render(
      <EmployeeSummaryCard
        summary={summary}
        from="2026-03-21"
        to="2026-06-21"
        onRangeChange={onRangeChange}
        canAddRecord
        onAddRecord={onAddRecord}
      />,
    );

    const fromInput = screen.getByLabelText(/تاریخ شروع/);
    fireEvent.change(fromInput, { target: { value: "2026-04-01" } });
    expect(onRangeChange).toHaveBeenCalledWith("2026-04-01", "2026-06-21");

    fireEvent.click(screen.getByRole("button", { name: /افزودن رکورد پرونده/ }));

    fireEvent.change(screen.getByLabelText("نوع رکورد"), {
      target: { value: "SKILL" },
    });
    fireEvent.change(screen.getByLabelText("عنوان رکورد"), {
      target: { value: "کالیبراسیون تیغ اره پانل‌بر" },
    });
    fireEvent.change(screen.getByLabelText(/کد ایستگاه/), {
      target: { value: "CUTTING" },
    });
    fireEvent.change(screen.getByLabelText(/سطح/), {
      target: { value: "EXPERT" },
    });
    fireEvent.click(screen.getByRole("button", { name: "ثبت رکورد" }));

    await waitFor(() =>
      expect(onAddRecord).toHaveBeenCalledWith({
        kind: "SKILL",
        title: "کالیبراسیون تیغ اره پانل‌بر",
        description: undefined,
        stationCode: "CUTTING",
        level: "EXPERT",
        isConfidential: false,
      }),
    );
  });
});
