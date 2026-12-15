// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";

import {
  DefectDossierPanel,
  type DefectDossierItem,
  type DefectDossierListResponse,
} from "./defect-dossier-panel";
import { StationMemoryPanel } from "./station-memory-panel";
import { ApiException } from "@/lib/api-error-messages";

afterEach(() => {
  cleanup();
});

const sampleReportedDossier: DefectDossierItem = {
  id: "dos-1",
  dossierNumber: "DEF-1405-0001",
  productionOrderId: "ord-1",
  pieceBarcode: "MO-1405-001-P1-1",
  discoveryStationCode: "ASSM",
  originStationCode: "SAW",
  symptomCode: "SAW_CHIP",
  rootCause: "UNKNOWN",
  severity: "HIGH",
  status: "REPORTED",
  attributionStatus: "UNCONFIRMED",
  reporterUserId: "u-rep",
  executorUserId: "u-saw",
  reviewerUserId: null,
  responsibleUserId: null,
  description: "لب‌پریدگی روی لبه طولی قطعه دیواره چپ",
  evidencePhotos: [],
  evidenceSummary: null,
  resolutionNote: null,
  disposition: null,
  reworkMinutes: 0,
  materialScrapCost: 0,
  reworkLaborCost: 0,
  overheadCost: 0,
  totalDefectCost: 0,
  costCurrency: "RIAL",
  hasEvidence: false,
  reviewedAt: null,
  version: 1,
  createdAt: "2026-04-15T08:30:00.000Z",
  reporter: { id: "u-rep", fullName: "علی مونتاژکار" },
  executor: { id: "u-saw", fullName: "حسن برشکار" },
  reviewer: null,
  responsible: null,
  productionOrder: { id: "ord-1", code: "MO-1405-001" },
  events: [
    {
      id: "ev-1",
      action: "REPORTED",
      toStatus: "REPORTED",
      note: "گزارش اولیه ثبت شد",
      createdAt: "2026-04-15T08:30:00.000Z",
      actor: { id: "u-rep", fullName: "علی مونتاژکار" },
    },
  ],
};

const sampleReviewedDossier: DefectDossierItem = {
  ...sampleReportedDossier,
  id: "dos-2",
  dossierNumber: "DEF-1405-0002",
  rootCause: "MACHINE",
  status: "RESOLVED",
  attributionStatus: "NO_INDIVIDUAL_FAULT",
  reviewerUserId: "u-sup",
  responsibleUserId: null,
  evidenceSummary: "لقی تیغه خط‌زن دستگاه پانل‌بر",
  resolutionNote: "تیغه تعویض و قطعه دوباره‌کاری شد",
  disposition: "REWORK",
  reworkMinutes: 30,
  materialScrapCost: 1_500_000,
  reworkLaborCost: 600_000,
  overheadCost: 400_000,
  totalDefectCost: 2_500_000,
  hasEvidence: true,
  reviewedAt: "2026-04-15T10:00:00.000Z",
  version: 2,
  reviewer: { id: "u-sup", fullName: "مهندس سرپرست" },
};

describe("DefectDossierPanel (Phase 7: No-Blame Initial Report & Evidence-Gated Supervisor Review)", () => {
  it("renders separate discovery vs origin station badges, reporter vs confirmed responsible, cause label, and cost in ریال without showing missing cost as 0", async () => {
    const onFetchDefects = vi.fn().mockResolvedValue({
      items: [sampleReportedDossier, sampleReviewedDossier],
      total: 2,
      summary: {
        totalCost: 2_500_000,
        openCount: 1,
        confirmedAttributionCount: 0,
        noIndividualFaultCount: 1,
      },
    } satisfies DefectDossierListResponse);

    render(
      <DefectDossierPanel
        productionOrderId="ord-1"
        productionOrderCode="MO-1405-001"
        canSupervise={false}
        onFetchDefects={onFetchDefects}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("defect-card-dos-1")).toBeTruthy();
    });

    // تفکیک محل کشف و محل ایجاد
    expect(screen.getByTestId("discovery-badge-dos-1").textContent).toContain(
      "محل کشف: مونتاژ یونیت",
    );
    expect(screen.getByTestId("origin-badge-dos-1").textContent).toContain(
      "محل ایجاد: برش ورق",
    );

    // تفکیک گزارش‌دهنده و مسئول تأییدشده
    expect(screen.getByTestId("reporter-dos-1").textContent).toContain(
      "علی مونتاژکار",
    );
    expect(screen.getByTestId("responsible-dos-1").textContent).toContain(
      "در انتظار بررسی سرپرست",
    );
    expect(screen.getByTestId("responsible-dos-2").textContent).toContain(
      "بدون انتساب فردی",
    );

    // علت و هزینه با واحد صریح ریال (و عدم نمایش ۰ برای پرونده بررسی‌نشده)
    expect(screen.getByTestId("cause-badge-dos-2").textContent).toContain(
      "خطای دستگاه / ماشین‌آلات",
    );
    expect(screen.getByTestId("cost-dos-1").textContent).toContain(
      "در انتظار برآورد",
    );
    expect(screen.getByTestId("cost-dos-2").textContent).toContain("ریال");
    expect(screen.getByTestId("cost-dos-2").textContent).toContain("۲٬۵۰۰٬۰۰۰");

    // اپراتور غیرسرپرست دکمه بررسی/اصلاح تصمیم نمی‌بیند
    expect(screen.queryByRole("button", { name: "بررسی پرونده" })).toBeNull();
    expect(screen.queryByRole("button", { name: "اصلاح تصمیم" })).toBeNull();
  });

  it("shows distinct unauthorized (403) and error states without fabricating 0 KPIs", async () => {
    const onForbidden = vi
      .fn()
      .mockRejectedValue(
        new ApiException(403, { error: "FORBIDDEN", message: "دسترسی غیرمجاز" }),
      );

    render(
      <DefectDossierPanel
        productionOrderId="ord-1"
        onFetchDefects={onForbidden}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("defect-unauthorized")).toBeTruthy();
    });
    expect(screen.queryByText("کل پرونده‌ها")).toBeNull();

    cleanup();

    const onError = vi.fn().mockRejectedValue(new Error("خطای شبکه"));
    render(
      <DefectDossierPanel productionOrderId="ord-1" onFetchDefects={onError} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("defect-error")).toBeTruthy();
    });
    expect(screen.getByText("خطای شبکه")).toBeTruthy();
  });

  it("initial defect report form has NO blame attribution inputs and submits cleanly", async () => {
    const onFetchDefects = vi.fn().mockResolvedValue({
      items: [],
      total: 0,
      summary: { totalCost: 0, openCount: 0, noIndividualFaultCount: 0 },
    });
    const onReportDefect = vi.fn().mockResolvedValue(sampleReportedDossier);

    render(
      <DefectDossierPanel
        productionOrderId="ord-1"
        defaultDiscoveryStationCode="ASSM"
        canSupervise={false}
        onFetchDefects={onFetchDefects}
        onReportDefect={onReportDefect}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("defect-empty")).toBeTruthy();
    });

    // باز کردن فرم ثبت گزارش خرابی جدید
    const openBtns = screen.getAllByRole("button", {
      name: /ثبت گزارش خرابی جدید/,
    });
    fireEvent.click(openBtns[0]);

    const form = await screen.findByTestId("report-defect-form");

    // اصل ۷: در فرم گزارش اولیه هیچ فیلدی برای مسئول/مقصر یا علت ریشه‌ای قطعی وجود ندارد
    expect(within(form).queryByLabelText(/فرد مسئول/)).toBeNull();
    expect(within(form).queryByLabelText(/مسئول تأییدشده/)).toBeNull();
    expect(within(form).queryByLabelText(/وضعیت انتساب/)).toBeNull();
    expect(within(form).queryByLabelText(/علت ریشه‌ای/)).toBeNull();

    fireEvent.change(within(form).getByLabelText(/ایستگاه احتمالی ایجاد/), {
      target: { value: "SAW" },
    });
    fireEvent.change(within(form).getByLabelText(/شرح مشاهده‌شده/), {
      target: { value: "لب‌پریدگی روی لبه طولی در مونتاژ مشاهده شد" },
    });
    fireEvent.click(
      within(form).getByRole("button", { name: "ثبت گزارش اولیه" }),
    );

    await waitFor(() => {
      expect(onReportDefect).toHaveBeenCalledTimes(1);
    });
    expect(onReportDefect).toHaveBeenCalledWith(
      expect.objectContaining({
        productionOrderId: "ord-1",
        discoveryStationCode: "ASSM",
        originStationCode: "SAW",
        symptomCode: "SAW_CHIP",
        description: "لب‌پریدگی روی لبه طولی در مونتاژ مشاهده شد",
      }),
    );

    // پرونده ثبت‌شده بدون انتساب مقصر به لیست اضافه می‌شود
    await waitFor(() => {
      expect(screen.getByTestId("defect-card-dos-1")).toBeTruthy();
    });
  });

  it("supervisor review flow gates individual responsibility behind WORKMANSHIP + evidence and supports decision revision", async () => {
    const onFetchDefects = vi.fn().mockResolvedValue({
      items: [sampleReportedDossier],
      total: 1,
      summary: { totalCost: 0, openCount: 1, noIndividualFaultCount: 0 },
    });

    const reviewedAsWorkmanship: DefectDossierItem = {
      ...sampleReportedDossier,
      status: "CONFIRMED",
      rootCause: "WORKMANSHIP",
      attributionStatus: "CONFIRMED",
      responsibleUserId: "u-saw",
      responsible: { id: "u-saw", fullName: "حسن برشکار" },
      evidenceSummary: "اندازه‌گیری خط‌کش و تطبیق با نقشه ثبت شد",
      hasEvidence: true,
      reworkMinutes: 40,
      materialScrapCost: 2_000_000,
      reworkLaborCost: 800_000,
      overheadCost: 200_000,
      totalDefectCost: 3_000_000,
      reviewedAt: "2026-04-15T11:00:00.000Z",
      version: 2,
    };

    const revisedAsMachine: DefectDossierItem = {
      ...reviewedAsWorkmanship,
      status: "RESOLVED",
      rootCause: "MACHINE",
      attributionStatus: "NO_INDIVIDUAL_FAULT",
      responsibleUserId: null,
      responsible: null,
      resolutionNote: "کالیبراسیون گونیای اره اصلاح شد",
      version: 3,
    };

    const onReviewDefect = vi
      .fn()
      .mockResolvedValueOnce(reviewedAsWorkmanship)
      .mockResolvedValueOnce(revisedAsMachine);

    render(
      <DefectDossierPanel
        productionOrderId="ord-1"
        canSupervise={true}
        availableUsers={[
          { id: "u-saw", fullName: "حسن برشکار" },
          { id: "u-edge", fullName: "رضا نوارکار" },
        ]}
        onFetchDefects={onFetchDefects}
        onReviewDefect={onReviewDefect}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /بررسی پرونده/ })).toBeTruthy();
    });

    // باز کردن دیالوگ بررسی اولیه سرپرست
    fireEvent.click(screen.getByRole("button", { name: /بررسی پرونده/ }));
    const reviewForm = await screen.findByTestId("review-defect-form");

    // ۱. در علت MACHINE / DESIGN / MATERIAL / UNKNOWN انتخاب فرد مسئول قفل و مخفی است
    fireEvent.change(within(reviewForm).getByLabelText(/علت ریشه‌ای/), {
      target: { value: "MACHINE" },
    });
    expect(
      within(reviewForm).queryByLabelText(/فرد مسئول تأییدشده/),
    ).toBeNull();
    expect(
      within(reviewForm).getByTestId("responsible-blocked-hint").textContent,
    ).toContain("امکان انتساب مسئولیت فردی وجود ندارد");

    // ۲. در علت WORKMANSHIP اما بدون ثبت شواهد، همچنان فرد مسئول قفل است
    fireEvent.change(within(reviewForm).getByLabelText(/علت ریشه‌ای/), {
      target: { value: "WORKMANSHIP" },
    });
    expect(
      within(reviewForm).queryByLabelText(/فرد مسئول تأییدشده/),
    ).toBeNull();
    expect(
      within(reviewForm).getByTestId("responsible-blocked-hint").textContent,
    ).toContain("شواهد");

    // ۳. پس از ثبت خلاصه شواهد، انتخاب فرد مسئول فعال می‌شود
    fireEvent.change(within(reviewForm).getByLabelText(/خلاصه شواهد/), {
      target: { value: "اندازه‌گیری خط‌کش و تطبیق با نقشه ثبت شد" },
    });

    const responsibleSelect = within(reviewForm).getByLabelText(
      /فرد مسئول تأییدشده/,
    );
    fireEvent.change(responsibleSelect, { target: { value: "u-saw" } });

    // ورود هزینه‌های دوباره‌کاری و ضایعات
    fireEvent.change(within(reviewForm).getByLabelText(/زمان دوباره‌کاری/), {
      target: { value: "40" },
    });
    fireEvent.change(within(reviewForm).getByLabelText(/ضایعات متریال/), {
      target: { value: "2000000" },
    });
    fireEvent.change(within(reviewForm).getByLabelText(/دستمزد دوباره‌کاری/), {
      target: { value: "800000" },
    });
    fireEvent.change(within(reviewForm).getByLabelText(/سربار/), {
      target: { value: "200000" },
    });

    fireEvent.click(
      within(reviewForm).getByRole("button", { name: "ثبت تصمیم بررسی" }),
    );

    await waitFor(() => {
      expect(onReviewDefect).toHaveBeenCalledTimes(1);
    });
    expect(onReviewDefect).toHaveBeenLastCalledWith(
      "dos-1",
      expect.objectContaining({
        rootCause: "WORKMANSHIP",
        attributionStatus: "CONFIRMED",
        responsibleUserId: "u-saw",
        hasEvidence: true,
        reworkMinutes: 40,
        materialScrapCost: 2_000_000,
        reworkLaborCost: 800_000,
        overheadCost: 200_000,
        expectedVersion: 1,
      }),
    );

    // پس از بررسی، دکمه به «اصلاح تصمیم» تغییر می‌کند و نسخه ۲ ارسال می‌شود
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "اصلاح تصمیم" })).toBeTruthy();
    });
    expect(screen.getByTestId("responsible-dos-1").textContent).toContain(
      "حسن برشکار",
    );

    // ۴. جریان اصلاح تصمیم: تغییر از WORKMANSHIP به MACHINE -> حذف مسئول فردی
    fireEvent.click(screen.getByRole("button", { name: "اصلاح تصمیم" }));
    const reviseForm = await screen.findByTestId("review-defect-form");

    fireEvent.change(within(reviseForm).getByLabelText(/وضعیت پرونده/), {
      target: { value: "RESOLVED" },
    });
    fireEvent.change(within(reviseForm).getByLabelText(/علت ریشه‌ای/), {
      target: { value: "MACHINE" },
    });
    fireEvent.change(within(reviseForm).getByLabelText(/دلیل اصلاح تصمیم/), {
      target: { value: "خطای گونیای دستگاه در تست بعدی ثابت شد" },
    });
    fireEvent.click(
      within(reviseForm).getByRole("button", { name: "ثبت اصلاح تصمیم" }),
    );

    await waitFor(() => {
      expect(onReviewDefect).toHaveBeenCalledTimes(2);
    });
    expect(onReviewDefect).toHaveBeenLastCalledWith(
      "dos-1",
      expect.objectContaining({
        status: "RESOLVED",
        rootCause: "MACHINE",
        attributionStatus: "NO_INDIVIDUAL_FAULT",
        responsibleUserId: null,
        expectedVersion: 2,
        note: "خطای گونیای دستگاه در تست بعدی ثابت شد",
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("responsible-dos-1").textContent).toContain(
        "بدون انتساب فردی",
      );
    });
  });
});

describe("StationMemoryPanel (Shift Handovers & Searchable Station Memory)", () => {
  it("lists and acknowledges shift handovers and searches unified station memory", async () => {
    const handover = {
      id: "sh-1",
      stationCode: "SAW",
      shiftDate: "2026-04-15T06:00:00.000Z",
      shiftCode: "MORNING",
      outgoingUserId: "u-1",
      wipSummary: "سفارش MO-1405-001 نصفه باقی مانده",
      downtimeMinutes: 20,
      downtimeReason: "تعویض تیغه",
      status: "SUBMITTED",
      createdAt: "2026-04-15T14:00:00.000Z",
      outgoingUser: { id: "u-1", fullName: "حسن برشکار" },
    };

    const onFetchHandovers = vi.fn().mockResolvedValue({
      items: [handover],
      total: 1,
    });
    const onAcknowledgeHandover = vi.fn().mockResolvedValue({
      ...handover,
      status: "ACKNOWLEDGED",
      acknowledgedBy: { id: "u-2", fullName: "مهدی شیفت عصر" },
    });
    const onSearchMemory = vi.fn().mockResolvedValue({
      items: [
        {
          id: "mn-1",
          source: "MEMORY_NOTE" as const,
          entryType: "SOLUTION",
          stationCode: "SAW",
          title: "تنظیم ارتفاع تیغه خط‌زن",
          content: "برای MDF سفید ارتفاع روی ۰.۸ میل تنظیم شود.",
          occurredAt: "2026-04-15T12:00:00.000Z",
          author: { id: "u-1", fullName: "حسن برشکار" },
          isPinned: false,
        },
      ],
      total: 1,
      counts: { notes: 1, handovers: 0, defectResolutions: 0 },
    });

    render(
      <StationMemoryPanel
        defaultStationCode="SAW"
        onFetchHandovers={onFetchHandovers}
        onAcknowledgeHandover={onAcknowledgeHandover}
        onSearchMemory={onSearchMemory}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("handover-card-sh-1")).toBeTruthy();
    });
    expect(screen.getByText(/۲۰ دقیقه/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /تأیید تحویل شیفت/ }));
    await waitFor(() => {
      expect(onAcknowledgeHandover).toHaveBeenCalledWith("sh-1");
    });
    await waitFor(() => {
      expect(screen.getByText("تأییدشده توسط شیفت بعدی")).toBeTruthy();
    });
  });
});
