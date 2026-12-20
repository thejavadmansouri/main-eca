import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (typeof Element !== "undefined") {
    if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
    if (!Element.prototype.scrollTo) Element.prototype.scrollTo = () => {};
  }
});

const apiMocks = vi.hoisted(() => ({
  getProductionOrders: vi.fn().mockResolvedValue([]),
  getComprehensiveProductionMatrix: vi.fn().mockResolvedValue([]),
  getWoodWorkstations: vi.fn().mockResolvedValue([]),
  getPendingReleaseOrders: vi.fn().mockResolvedValue([]),
  getInstallationOrders: vi.fn().mockResolvedValue([]),
  getWoodOrderDrafts: vi.fn().mockResolvedValue([]),
  getWoodOrderDraftById: vi.fn(),
  deleteWoodOrderDraft: vi.fn().mockResolvedValue({ deleted: true, id: "d-1" }),
  restoreWoodOrderDraft: vi.fn().mockResolvedValue({ id: "d-1" }),
  bulkDeleteWoodOrderDrafts: vi.fn().mockResolvedValue({ deletedIds: ["draft-page-1"], deletedCount: 1 }),
  bulkRestoreWoodOrderDrafts: vi.fn().mockResolvedValue({ restoredCount: 1 }),
  duplicateWoodOrderDraft: vi.fn().mockResolvedValue({ id: "d-copy", title: "کپی" }),
  updateWoodOrderDraftMeta: vi.fn().mockResolvedValue({ id: "draft-page-1", title: "کمد دیواری ویرایش‌شده" }),
  lockWoodOrderDraft: vi.fn().mockResolvedValue({ draft: {}, conflictEditor: null }),
  unlockWoodOrderDraft: vi.fn().mockResolvedValue({ released: true }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/wood-industry",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("tab=dispatch"),
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector?: (s: any) => unknown) => {
    const state = {
      user: {
        id: "u-admin",
        username: "admin",
        fullName: "مدیر کارگاه",
        role: "ADMIN",
      },
      hasRole: () => true,
    };
    return typeof selector === "function" ? selector(state) : state;
  },
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    ...apiMocks,
  };
});

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import WoodIndustryPage from "./page";

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  apiMocks.getProductionOrders.mockResolvedValue([]);
  apiMocks.getComprehensiveProductionMatrix.mockResolvedValue([]);
  apiMocks.getWoodWorkstations.mockResolvedValue([]);
  apiMocks.getPendingReleaseOrders.mockResolvedValue([]);
});

describe("WoodIndustryPage dispatch tab BUG-12", () => {
  it("renders IN_TRANSIT and INSTALLING installation statuses accurately instead of fallback زمان‌بندی‌شده", async () => {
    apiMocks.getInstallationOrders.mockResolvedValueOnce([
      {
        id: "inst-1",
        orderNumber: "INST-101",
        customerName: "کارفرما اول",
        contactPhone: "09121111111",
        projectAddress: "تهران، زعفرانیه",
        driverName: "راننده اول",
        installerLead: "نصاب اول",
        scheduledDate: "2026-06-01T08:00:00.000Z",
        status: "IN_TRANSIT",
      },
      {
        id: "inst-2",
        orderNumber: "INST-102",
        customerName: "کارفرما دوم",
        contactPhone: "09122222222",
        projectAddress: "تهران، نیاوران",
        driverName: "راننده دوم",
        installerLead: "نصاب دوم",
        scheduledDate: "2026-06-02T08:00:00.000Z",
        status: "INSTALLING",
      },
    ]);

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={qc}>
        <WoodIndustryPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("در مسیر محل مشتری")).toBeTruthy();
    expect(screen.getByText("در حال نصب")).toBeTruthy();
    expect(screen.queryByText("زمان‌بندی‌شده")).toBeNull();
  });

  it("renders Today's Orders and places QC_PACK section strictly before Loading/Completed section in dispatch tab", async () => {
    const todayIso = new Date().toISOString();
    apiMocks.getProductionOrders.mockResolvedValueOnce([
      {
        id: "ord-qc",
        code: "59D00C",
        projectTitle: "پروژه کنترل کیفیت",
        customerName: "مشتری اول",
        currentStage: "QC_PACK",
        status: "IN_PROGRESS",
        progressPercent: 83,
        targetQuantity: 1,
        createdAt: todayIso,
      },
      {
        id: "ord-done",
        code: "59D00D",
        projectTitle: "پروژه آماده بارگیری",
        customerName: "مشتری دوم",
        currentStage: "READY_FOR_DELIVERY",
        status: "COMPLETED",
        progressPercent: 100,
        targetQuantity: 1,
        createdAt: "2026-01-01T08:00:00.000Z",
        actualEndDate: todayIso,
      },
    ]);

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={qc}>
        <WoodIndustryPage />
      </QueryClientProvider>,
    );

    const todayHeading = await screen.findByText("سفارش‌های امروز");
    const qcHeading = screen.getByText("کنترل کیفیت و بسته‌بندی (قبل از بارگیری و نصب)");
    const loadHeading = screen.getByText("سفارش‌های آماده بارگیری، ارسال و نصب");

    expect(
      Boolean(qcHeading.compareDocumentPosition(loadHeading) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(todayHeading.compareDocumentPosition(qcHeading) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);

    expect((await screen.findAllByText("59D00C")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("59D00D").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("تأیید کنترل کیفیت در تبلت")).toBeTruthy();
  });

  it("renders quick Drafts button next to New Order and manages drafts in Orders -> Drafts section", async () => {
    apiMocks.getWoodOrderDrafts.mockResolvedValue([
      {
        id: "draft-page-1",
        title: "کمد دیواری آقای باقری",
        currentStep: 2,
        customerName: "رضا باقری",
        customerPhone: "09123334455",
        projectTitle: "کمد دیواری آقای باقری",
        productType: "CLOSET",
        partsCount: 4,
        isAutoSave: false,
        scopeKey: "new",
        createdById: "u-sales",
        updatedById: "u-sales",
        createdAt: "2026-12-11T09:00:00.000Z",
        updatedAt: "2026-12-11T09:30:00.000Z",
        createdBy: { id: "u-sales", username: "mahdi", fullName: "مهدی حسینی", role: "SALES" },
        updatedBy: { id: "u-sales", username: "mahdi", fullName: "مهدی حسینی", role: "SALES" },
      },
    ]);
    apiMocks.getWoodOrderDraftById.mockResolvedValue({
      id: "draft-page-1",
      title: "کمد دیواری آقای باقری",
      currentStep: 1,
      isAutoSave: false,
      payload: {
        wizardVersion: 4,
        currentStep: 1,
        projectOrigin: "DIRECT",
        customerName: "رضا باقری",
        customerPhone: "09123334455",
        projectTitle: "کمد دیواری آقای باقری",
      },
    });

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={qc}>
        <WoodIndustryPage />
      </QueryClientProvider>,
    );

    const quickBtn = await screen.findByTestId("wood-page-drafts-quick-btn");
    await waitFor(() => {
      expect(quickBtn.textContent).toContain("پیش‌نویس‌ها");
      expect(quickBtn.textContent).toContain("۱");
    });

    // Click quick Drafts button next to "ثبت سفارش جدید" -> opens Orders -> Drafts section
    fireEvent.click(quickBtn);
    expect(await screen.findByText("کمد دیواری آقای باقری")).toBeTruthy();
    expect(screen.getByText("مهدی حسینی")).toBeTruthy();

    // Resume draft directly into ModernOrderWizard
    fireEvent.click(screen.getByRole("button", { name: "ادامه و تکمیل سفارش" }));
    await waitFor(() => {
      expect(apiMocks.getWoodOrderDraftById).toHaveBeenCalledWith("draft-page-1");
    });
    expect(await screen.findByDisplayValue("رضا باقری")).toBeTruthy();

    // Close wizard and test bulk delete + Undo on Orders -> Drafts section
    fireEvent.click(screen.getByRole("button", { name: "بازگشت" }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-cancel-exit-btn"));
    fireEvent.click(await screen.findByLabelText("انتخاب پیش‌نویس کمد دیواری آقای باقری"));
    fireEvent.click(await screen.findByTestId("drafts-bulk-delete-btn"));
    await waitFor(() => {
      expect(apiMocks.bulkDeleteWoodOrderDrafts).toHaveBeenCalledWith(["draft-page-1"]);
    });
    expect(await screen.findByTestId("drafts-undo-banner")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /بازگردانی \(Undo\)/ }));
    await waitFor(() => {
      expect(apiMocks.restoreWoodOrderDraft).toHaveBeenCalledWith("draft-page-1");
    });
  });

  it("auto-reopens active wizard session at exact stage/unit/dimensions on page remount (refresh) and clears session on close", async () => {
    const draftData = {
      id: "draft-refresh-1",
      title: "کابینت رفرش",
      currentStep: 2,
      customerName: "سعید محمدی",
      customerPhone: "09125556677",
      projectTitle: "پروژه رفرش",
      productType: "CABINET",
      partsCount: 1,
      isAutoSave: false,
      scopeKey: "new",
      createdById: "u-admin",
      updatedById: "u-admin",
      createdAt: "2026-12-12T08:00:00.000Z",
      updatedAt: "2026-12-12T08:00:00.000Z",
      createdBy: { id: "u-admin", username: "admin", fullName: "مدیر کارگاه", role: "ADMIN" },
      updatedBy: { id: "u-admin", username: "admin", fullName: "مدیر کارگاه", role: "ADMIN" },
      payload: {
        wizardVersion: 4,
        activeDraftId: "draft-refresh-1",
        activeDraftTitle: "کابینت رفرش",
        currentStep: 2,
        step2Mode: "quick_entry",
        projectOrigin: "DIRECT",
        customerName: "سعید محمدی",
        customerPhone: "09125556677",
        projectTitle: "پروژه رفرش",
        quickEntryDraftState: {
          unit: "cm",
          activeRowIdx: 0,
          rows: [
            {
              id: "r-ref-1",
              itemKind: "door",
              name: "درب تست رفرش",
              width: "52.5",
              height: "71.8",
              count: "2",
              thickness: "18",
              material: "raw_mdf_18",
              designCode: "DL 2094",
              hingeSide: "left",
              handleType: "bar",
              ralCode: "RAL 9010",
              ralNameFa: "سفید خالص",
              colorHex: "#f4f4f0",
              colorMode: "RAL",
              finishType: "matte",
              glassPattern: "none",
              slatPattern: "none",
              columnFlower: "none",
              crownPlinth: "none",
              stripedPattern: "none",
              steelStrip: "none",
              liner: "none",
              packaging: "none",
              doubleSidedFinish: "none",
              backGroove: "none",
              shelfPins: "none",
              cornerRadiusMm: "0",
              edgeThicknessMm: "2",
              grainDirection: "vertical",
              cncOversizeMm: "0",
              pvcCode: "4",
              miter: "none",
              allowRotation: false,
              notes: "",
              confirmed: true,
            },
          ],
        },
      },
    };
    apiMocks.getWoodOrderDrafts.mockResolvedValue([draftData]);
    apiMocks.getWoodOrderDraftById.mockResolvedValue(draftData);

    const qc1 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const firstRender = render(
      <QueryClientProvider client={qc1}>
        <WoodIndustryPage />
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByTestId("wood-page-drafts-quick-btn"));
    fireEvent.click(await screen.findByRole("button", { name: "ادامه و تکمیل سفارش" }));
    expect(await screen.findByDisplayValue("52.5")).toBeTruthy();

    // Simulate a browser refresh (F5): unmount without clicking Back, keep localStorage & sessionStorage intact
    firstRender.unmount();

    const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc2}>
        <WoodIndustryPage />
      </QueryClientProvider>,
    );

    // Wizard automatically reopens at Step 2 Quick Entry with exact dimensions and cm unit
    expect(await screen.findByDisplayValue("52.5")).toBeTruthy();
    expect(screen.getByRole("button", { name: "سانتی‌متر (cm)" }).getAttribute("aria-pressed")).toBe("true");

    // Closing wizard explicitly clears active session so next refresh stays on main page
    fireEvent.click(screen.getByRole("button", { name: "بازگشت" }));
    expect(await screen.findByTestId("wizard-cancel-exit-dialog")).toBeTruthy();
    fireEvent.click(screen.getByTestId("wizard-confirm-cancel-exit-btn"));
    await waitFor(() => {
      expect(screen.queryByDisplayValue("52.5")).toBeNull();
    });
    expect(sessionStorage.getItem("kardo_wood_active_wizard_session_v1:u-admin:wood-industry")).toBeNull();
  });
});
