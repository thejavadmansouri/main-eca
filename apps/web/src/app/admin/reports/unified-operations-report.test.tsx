import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import {
  UnifiedOperationsReport,
  type UnifiedOperationalReportData,
} from "./unified-operations-report";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function buildSampleReport(
  overrides: Partial<UnifiedOperationalReportData> = {},
): UnifiedOperationalReportData {
  const scope = {
    from: "2026-04-01T00:00:00.000Z",
    to: "2026-04-30T23:59:59.999Z",
  };
  return {
    generatedAt: "2026-04-30T10:30:00.000Z",
    range: scope,
    quality: {
      scope,
      metrics: {
        firstPassYield: {
          key: "firstPassYield",
          label: "نرخ تولید سالم در گذر اول (FPY)",
          numerator: 96,
          denominator: 100,
          rate: 96,
          unit: "PERCENT",
          scope,
          availability: "OK",
          evidence: [
            {
              id: "ev-1",
              refCode: "DEF-1405-0001",
              summary: "لب‌پریدگی لبه در ایستگاه برش",
              at: "2026-04-12T09:15:00.000Z",
            },
            {
              id: "ev-2",
              refCode: "SAW→EDGE",
              summary: "تحویل سالم در برش ورق (علی)",
              at: "2026-04-11T08:00:00.000Z",
            },
            {
              id: "ev-3",
              refCode: "EDGE→CNC",
              summary: "تحویل سالم در نوار لبه (رضا)",
              at: "2026-04-10T07:30:00.000Z",
            },
          ],
        },
        confirmedDefectRate: {
          key: "confirmedDefectRate",
          label: "نرخ خرابی تأییدشده",
          numerator: 4,
          denominator: 100,
          rate: 4,
          unit: "PERCENT",
          scope,
          availability: "OK",
          evidence: [
            {
              id: "ev-d1",
              refCode: "DEF-1405-0001",
              summary: "عکس لب‌پریدگی قطعه",
              at: "2026-04-12T09:15:00.000Z",
            },
          ],
        },
        reworkRate: {
          key: "reworkRate",
          label: "نرخ دوباره‌کاری",
          numerator: 3,
          denominator: 100,
          rate: 3,
          unit: "PERCENT",
          scope,
          availability: "OK",
          evidence: [],
        },
        scrapRate: {
          key: "scrapRate",
          label: "نرخ ضایعات و بازتولید",
          numerator: 1,
          denominator: 100,
          rate: 1,
          unit: "PERCENT",
          scope,
          availability: "OK",
          evidence: [],
        },
        totalDefectCost: {
          key: "totalDefectCost",
          label: "هزینهٔ کل دوباره‌کاری و ضایعات",
          numerator: 4_500_000,
          denominator: 4,
          rate: 1_125_000,
          unit: "RIAL",
          scope,
          availability: "OK",
          evidence: [],
        },
      },
      byRootCause: [
        {
          rootCause: "WORKMANSHIP",
          label: "خطای اجرایی / اپراتوری",
          count: 2,
          confirmedCount: 2,
          sharePercent: 50,
          totalDefectCost: 2_000_000,
          reworkMinutes: 60,
        },
        {
          rootCause: "MACHINE",
          label: "نقص یا تنظیم دستگاه",
          count: 2,
          confirmedCount: 2,
          sharePercent: 50,
          totalDefectCost: 2_500_000,
          reworkMinutes: 45,
        },
      ],
      byStation: [],
      operatorScorecards: [
        {
          userId: "op-1",
          fullName: "علی برش‌کار",
          acceptedPieces: 50,
          confirmedResponsibleDefects: 1,
          qualityScorePercent: 98,
          availability: "OK",
          evidence: [
            {
              id: "ev-op-1",
              refCode: "DEF-1405-0001",
              summary: "لب‌پریدگی",
              at: "2026-04-12T09:15:00.000Z",
            },
          ],
        },
      ],
      costSummary: {
        materialScrapCost: 2_500_000,
        reworkLaborCost: 1_500_000,
        overheadCost: 500_000,
        totalDefectCost: 4_500_000,
        reworkMinutes: 105,
        dossierCount: 4,
        currency: "RIAL",
      },
    },
    kartablSla: {
      availability: "OK",
      totalSubmitted: 18,
      approvedCount: 12,
      rejectedCount: 2,
      pendingCount: 4,
      averageResolutionHours: 5.5,
      breachedSlaStepsCount: 2,
      totalTrackedSlaSteps: 16,
      slaComplianceRatePercent: 87.5,
    },
    bulletinCompliance: {
      availability: "OK",
      publishedBulletinsCount: 6,
      ackRequiredBulletinsCount: 4,
      totalActiveRecipients: 40,
      readRecipientsCount: 36,
      ackRequiredRecipientsCount: 20,
      acknowledgedRecipientsCount: 17,
      readRatePercent: 90,
      ackRatePercent: 85,
    },
    workforceAvailability: {
      availability: "OK",
      totalApprovedLeavesCount: 5,
      totalLeaveDays: 6.5,
      totalLeaveHours: 8,
      byDepartment: [
        {
          departmentId: "dept-1",
          departmentName: "تولید و کارگاه",
          approvedLeavesCount: 5,
          totalDays: 6.5,
          totalHours: 8,
        },
      ],
    },
    ...overrides,
  };
}

describe("UnifiedOperationsReport", () => {
  it("renders distinct loading, error, and empty states without showing fake zeros", () => {
    const { rerender } = render(<UnifiedOperationsReport isLoading />);
    expect(screen.getByText(/در حال محاسبهٔ گزارش جامع عملیاتی/)).toBeTruthy();

    const onRetry = vi.fn();
    rerender(
      <UnifiedOperationsReport
        isError
        errorMessage="خطای شبکه در گزارش یکپارچه"
        onRetry={onRetry}
      />,
    );
    expect(screen.getByText("خطای شبکه در گزارش یکپارچه")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "تلاش مجدد" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(<UnifiedOperationsReport report={null} />);
    expect(screen.getByText(/گزارش یکپارچه‌ای برای نمایش وجود ندارد/)).toBeTruthy();
  });

  it("renders transparent KPI numerator/denominator, Jalali scope, expandable evidence, Rial cost breakdown, Kartabl SLA, Bulletin ack rate, and HR departments", () => {
    const report = buildSampleReport();
    const { container } = render(<UnifiedOperationsReport report={report} />);

    // RTL direction
    expect(container.firstElementChild?.getAttribute("dir")).toBe("rtl");

    // First Pass Yield card: rate, numerator/denominator, scope, evidence + expand
    const fpyCard = screen.getByTestId("kpi-card-firstPassYield");
    expect(within(fpyCard).getByText("۹۶ درصد")).toBeTruthy();
    expect(within(fpyCard).getByText("۹۶ / ۱۰۰")).toBeTruthy();
    expect(within(fpyCard).getByText(/دامنه:/)).toBeTruthy();
    expect(within(fpyCard).getByText("DEF-1405-0001")).toBeTruthy();
    expect(within(fpyCard).queryByText("EDGE→CNC")).toBeNull();

    // Expand evidence list to reveal 3rd item
    fireEvent.click(within(fpyCard).getByRole("button", { name: /همه/ }));
    expect(within(fpyCard).getByText("EDGE→CNC")).toBeTruthy();

    // Rial cost breakdown with explicit unit
    expect(screen.getByText("۲٬۵۰۰٬۰۰۰ ریال")).toBeTruthy();
    expect(screen.getByText("۱٬۵۰۰٬۰۰۰ ریال")).toBeTruthy();
    expect(screen.getByText("۵۰۰٬۰۰۰ ریال")).toBeTruthy();
    expect(screen.getAllByText("۴٬۵۰۰٬۰۰۰ ریال").length).toBeGreaterThanOrEqual(1);

    // Operator scorecard
    expect(screen.getByText("علی برش‌کار")).toBeTruthy();
    expect(screen.getByText("۹۸ درصد")).toBeTruthy();

    // Kartabl SLA with explicit ساعت & درصد units
    const slaSection = screen.getByTestId("section-kartabl-sla");
    expect(within(slaSection).getByText("۵.۵ ساعت")).toBeTruthy();
    expect(within(slaSection).getByText("۸۷.۵ درصد")).toBeTruthy();

    // Bulletin compliance with explicit درصد
    const bulletinSection = screen.getByTestId("section-bulletin-compliance");
    expect(within(bulletinSection).getByText("۹۰ درصد")).toBeTruthy();
    expect(within(bulletinSection).getByText("۸۵ درصد")).toBeTruthy();

    // Workforce availability with explicit روز & ساعت
    const hrSection = screen.getByTestId("section-workforce-availability");
    expect(within(hrSection).getByText("تولید و کارگاه")).toBeTruthy();
    expect(within(hrSection).getAllByText("۶.۵ روز").length).toBeGreaterThanOrEqual(1);
    expect(within(hrSection).getAllByText("۸ ساعت").length).toBeGreaterThanOrEqual(1);
  });

  it("displays explicit NO_DATA and UNAUTHORIZED states instead of fake 0 values", () => {
    const scope = {
      from: "2026-04-01T00:00:00.000Z",
      to: "2026-04-30T23:59:59.999Z",
    };
    const report = buildSampleReport({
      quality: {
        scope,
        metrics: {
          firstPassYield: {
            key: "firstPassYield",
            label: "نرخ تولید سالم در گذر اول (FPY)",
            numerator: 0,
            denominator: 0,
            rate: null,
            unit: "PERCENT",
            scope,
            availability: "NO_DATA",
            evidence: [],
          },
          confirmedDefectRate: {
            key: "confirmedDefectRate",
            label: "نرخ خرابی تأییدشده",
            numerator: 0,
            denominator: 0,
            rate: null,
            unit: "PERCENT",
            scope,
            availability: "NO_DATA",
            evidence: [],
          },
          reworkRate: {
            key: "reworkRate",
            label: "نرخ دوباره‌کاری",
            numerator: 0,
            denominator: 0,
            rate: null,
            unit: "PERCENT",
            scope,
            availability: "NO_DATA",
            evidence: [],
          },
          scrapRate: {
            key: "scrapRate",
            label: "نرخ ضایعات و بازتولید",
            numerator: 0,
            denominator: 0,
            rate: null,
            unit: "PERCENT",
            scope,
            availability: "NO_DATA",
            evidence: [],
          },
          totalDefectCost: {
            key: "totalDefectCost",
            label: "هزینهٔ کل دوباره‌کاری و ضایعات",
            numerator: 0,
            denominator: 0,
            rate: null,
            unit: "RIAL",
            scope,
            availability: "NO_DATA",
            evidence: [],
          },
        },
        byRootCause: [],
        byStation: [],
        operatorScorecards: [],
        costSummary: {
          materialScrapCost: 0,
          reworkLaborCost: 0,
          overheadCost: 0,
          totalDefectCost: 0,
          reworkMinutes: 0,
          dossierCount: 0,
          currency: "RIAL",
        },
      },
      kartablSla: {
        availability: "NO_DATA",
        totalSubmitted: 0,
        approvedCount: 0,
        rejectedCount: 0,
        pendingCount: 0,
        averageResolutionHours: null,
        breachedSlaStepsCount: 0,
        totalTrackedSlaSteps: 0,
        slaComplianceRatePercent: null,
      },
      bulletinCompliance: {
        availability: "NO_DATA",
        publishedBulletinsCount: 0,
        totalActiveRecipients: 0,
        readRatePercent: null,
        ackRatePercent: null,
      },
      workforceAvailability: {
        availability: "UNAUTHORIZED",
      },
    });

    render(<UnifiedOperationsReport report={report} />);

    const fpyCard = screen.getByTestId("kpi-card-firstPassYield");
    expect(within(fpyCard).getAllByText("بدون داده کافی").length).toBeGreaterThanOrEqual(1);
    expect(within(fpyCard).queryByText("۰ درصد")).toBeNull();
    expect(within(fpyCard).queryByText("۱۰۰ درصد")).toBeNull();

    const slaSection = screen.getByTestId("section-kartabl-sla");
    expect(within(slaSection).getByText("بدون داده کافی")).toBeTruthy();

    const bulletinSection = screen.getByTestId("section-bulletin-compliance");
    expect(within(bulletinSection).getByText("بدون داده کافی")).toBeTruthy();

    const hrSection = screen.getByTestId("section-workforce-availability");
    expect(within(hrSection).getByText("دسترسی مجاز نیست")).toBeTruthy();
    expect(within(hrSection).getByText(/hr:view/)).toBeTruthy();
    expect(within(hrSection).queryByText("۰ روز")).toBeNull();
    expect(within(hrSection).queryByText("۰ ساعت")).toBeNull();
  });
});
