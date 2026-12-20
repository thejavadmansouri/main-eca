import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiException } from "@/lib/api-error-messages";
import { setCurrencyConfig } from "@/lib/currency";

const apiMocks = vi.hoisted(() => ({
  getWorkshopControlCenter: vi.fn(),
  resolveControlCenterQc: vi.fn(),
  decideLeaveWorkflow: vi.fn(),
  decideAdvanceWorkflow: vi.fn(),
  markAdvancePaid: vi.fn(),
  getAssetImageUrl: vi.fn(),
}));

vi.mock("@/lib/api", () => apiMocks);
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));
vi.mock("@/lib/use-live-events", () => ({
  useFallbackPoll: () => false,
}));
vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: any) => any) =>
    selector({
      user: { id: "admin-1", role: "ADMIN", permissions: ["*"], fullName: "مدیر کل" },
    }),
}));

import WorkshopControlCenterPage from "./page";

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("WorkshopControlCenterPage (06.05-F01)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("06.05-F01: displays 50,000,000 Rial advance as ۵٬۰۰۰٬۰۰۰ تومان under both stored=TOMAN and stored=RIAL when panel=TOMAN", async () => {
    for (const stored of ["TOMAN", "RIAL"] as const) {
      setCurrencyConfig({ stored, panel: "TOMAN" });
      apiMocks.getWorkshopControlCenter.mockResolvedValue({
        summary: {
          escalatedQcCount: 0,
          returnedToPrevQcCount: 0,
          scrapRemakeOrderedCount: 0,
          pendingLeavesCount: 0,
          pendingAdvancesCount: 1,
        },
        capabilities: {
          hrAccessDenied: false,
          canApproveHr: true,
          canPayTreasury: true,
        },
        qcItems: [],
        pendingLeaves: [],
        pendingAdvances: [
          {
            id: "adv-cc-1",
            employeeId: "emp-1",
            employee: { firstName: "علی", lastName: "رضایی" },
            amount: 50_000_000,
            periodYear: 1405,
            periodMonth: 9,
            status: "PENDING",
            reason: "مساعده کارگاهی",
          },
        ],
      });

      wrap(<WorkshopControlCenterPage />);

      const advTab = await screen.findByRole("tab", { name: /درخواست‌های مساعده/ });
      fireEvent.pointerDown(advTab);
      fireEvent.mouseDown(advTab);
      fireEvent.click(advTab);

      expect(await screen.findByText(/۵٬۰۰۰٬۰۰۰\s*تومان/)).toBeTruthy();
      expect(screen.queryByText(/۵۰٬۰۰۰٬۰۰۰\s*تومان/)).toBeNull();
      cleanup();
    }
  });

  it("07.09-F11: renders loading, 500 error + Retry recovery, 403 forbidden, empty vs hrAccessDenied, and QC/HR/Treasury actions", async () => {
    // 1. Loading state
    apiMocks.getWorkshopControlCenter.mockImplementationOnce(() => new Promise(() => {}));
    wrap(<WorkshopControlCenterPage />);
    expect(screen.getByText(/در حال دریافت داده‌های زنده از سرور/)).toBeTruthy();
    cleanup();

    // 2. 403 forbidden -> distinct 403 message, no Retry button
    apiMocks.getWorkshopControlCenter.mockRejectedValueOnce(
      new ApiException(403, { error: "FORBIDDEN", message: "عدم دسترسی" }),
    );
    wrap(<WorkshopControlCenterPage />);
    expect(await screen.findByText(/شما مجوز مشاهده مرکز کنترل یکپارچه را ندارید/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /تلاش مجدد/ })).toBeNull();
    cleanup();

    // 3. 500 error + Retry recovery to empty state with hrAccessDenied=true
    apiMocks.getWorkshopControlCenter
      .mockRejectedValueOnce(new ApiException(500, { error: "INTERNAL", message: "خطای سرور" }))
      .mockResolvedValueOnce({
        summary: {
          escalatedQcCount: 0,
          returnedToPrevQcCount: 0,
          scrapRemakeOrderedCount: 0,
          pendingLeavesCount: 0,
          pendingAdvancesCount: 0,
        },
        capabilities: {
          hrAccessDenied: true,
          canApproveHr: false,
          canPayTreasury: false,
        },
        qcItems: [],
        pendingLeaves: [],
        pendingAdvances: [],
      });

    wrap(<WorkshopControlCenterPage />);
    expect(await screen.findByText(/خطا در دریافت اطلاعات مرکز کنترل/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /تلاش مجدد/ }));
    expect(
      await screen.findByText(/هیچ مورد عدم تایید کیفی یا ارجاع باز در خط تولید وجود ندارد/),
    ).toBeTruthy();

    // Switch to Leaves & Advances tabs: must show hrAccessDenied warning, NOT empty message
    const leavesTab = screen.getByRole("tab", { name: /درخواست‌های مرخصی/ });
    fireEvent.pointerDown(leavesTab);
    fireEvent.mouseDown(leavesTab);
    fireEvent.click(leavesTab);
    expect(await screen.findByText(/مجوز کارگزینی/)).toBeTruthy();
    expect(screen.queryByText(/هیچ درخواست مرخصی در انتظار تایید نیست/)).toBeNull();

    const advTab = screen.getByRole("tab", { name: /درخواست‌های مساعده/ });
    fireEvent.pointerDown(advTab);
    fireEvent.mouseDown(advTab);
    fireEvent.click(advTab);
    expect(await screen.findByText(/مجوز کارگزینی یا پرداخت خزانه لازم است/)).toBeTruthy();
    expect(screen.queryByText(/هیچ درخواست مساعده‌ای در انتظار بررسی/)).toBeNull();
    cleanup();

    // 4. Populated QC + HR + Treasury actions and canReturnToPrevious=false hiding return button
    setCurrencyConfig({ stored: "RIAL", panel: "TOMAN" });
    apiMocks.getWorkshopControlCenter.mockResolvedValue({
      summary: {
        escalatedQcCount: 1,
        returnedToPrevQcCount: 0,
        scrapRemakeOrderedCount: 0,
        pendingLeavesCount: 1,
        pendingAdvancesCount: 1,
      },
      capabilities: {
        hrAccessDenied: false,
        canApproveHr: true,
        canPayTreasury: true,
      },
      qcItems: [
        {
          handoverLogId: "qc-log-1",
          orderCode: "ORD-202",
          partName: "بدنه چپ",
          pieceIndex: 1,
          lengthMm: 720,
          widthMm: 560,
          currentStationCode: "SAW",
          previousStationCode: "SAW",
          canReturnToPrevious: false,
          nextStationCode: "EDGE",
          qcState: "ESCALATED_TO_MANAGER",
          defectReason: "SAW_CHIP",
          operatorName: "رضا",
        },
      ],
      pendingLeaves: [
        {
          id: "lv-1",
          leaveType: "DAILY",
          days: 2,
          startDate: "2026-12-16T00:00:00.000Z",
          endDate: "2026-12-17T00:00:00.000Z",
          employee: { firstName: "مهدی", lastName: "حسینی" },
        },
      ],
      pendingAdvances: [
        {
          id: "adv-pay-1",
          amount: 20_000_000,
          periodYear: 1405,
          periodMonth: 9,
          status: "APPROVED",
          employee: { firstName: "سارا", lastName: "اکبری" },
        },
      ],
    });
    apiMocks.resolveControlCenterQc.mockResolvedValue({ ok: true });
    apiMocks.decideLeaveWorkflow.mockResolvedValue({ ok: true });
    apiMocks.markAdvancePaid.mockResolvedValue({ ok: true });

    wrap(<WorkshopControlCenterPage />);
    expect(await screen.findByText(/سفارش ORD-202/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /برگشت به/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /تایید و عبور به/ }));
    await waitFor(() => {
      expect(apiMocks.resolveControlCenterQc).toHaveBeenCalledWith("qc-log-1", {
        decision: "APPROVE_TO_NEXT",
        managerNotes: "",
      });
    });

    const leavesTab2 = screen.getByRole("tab", { name: /درخواست‌های مرخصی/ });
    fireEvent.pointerDown(leavesTab2);
    fireEvent.mouseDown(leavesTab2);
    fireEvent.click(leavesTab2);
    fireEvent.click(await screen.findByRole("button", { name: /تایید مرخصی/ }));
    await waitFor(() => {
      expect(apiMocks.decideLeaveWorkflow).toHaveBeenCalledWith("lv-1", {
        action: "APPROVE",
        comment: undefined,
      });
    });

    const advTab2 = screen.getByRole("tab", { name: /درخواست‌های مساعده/ });
    fireEvent.pointerDown(advTab2);
    fireEvent.mouseDown(advTab2);
    fireEvent.click(advTab2);
    fireEvent.click(await screen.findByRole("button", { name: /ثبت واریز خزانه/ }));
    await waitFor(() => {
      expect(apiMocks.markAdvancePaid).toHaveBeenCalledWith(
        "adv-pay-1",
        expect.objectContaining({ paidDate: expect.any(String) }),
      );
    });
  });
});
