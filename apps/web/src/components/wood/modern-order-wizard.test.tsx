import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ModernOrderWizard, splitQuickCreateFullName } from "./modern-order-wizard";

const mocks = vi.hoisted(() => ({
  createWoodProductionOrder: vi.fn().mockResolvedValue({
    id: "ord-nav-1",
    orderCode: "WO-1001",
    status: "DRAFT",
    workflowState: "PENDING_MEASUREMENT",
  }),
  createCustomer: vi.fn(),
  getWoodOrderDrafts: vi.fn().mockResolvedValue([]),
  getWoodOrderDraftById: vi.fn(),
  createWoodOrderDraft: vi.fn(),
  updateWoodOrderDraft: vi.fn(),
  updateWoodOrderDraftMeta: vi.fn(),
  duplicateWoodOrderDraft: vi.fn(),
  restoreWoodOrderDraft: vi.fn(),
  bulkDeleteWoodOrderDrafts: vi.fn(),
  bulkRestoreWoodOrderDrafts: vi.fn(),
  lockWoodOrderDraft: vi.fn().mockResolvedValue({ draft: {}, conflictEditor: null }),
  unlockWoodOrderDraft: vi.fn().mockResolvedValue({ released: true }),
  upsertWoodOrderAutoSaveDraft: vi.fn().mockResolvedValue({ id: "auto-1" }),
  deleteWoodOrderDraft: vi.fn().mockResolvedValue({ deleted: true, id: "d1" }),
  clearWoodOrderAutoSaveDraft: vi.fn().mockResolvedValue({ deletedCount: 0 }),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  toastInfo: vi.fn(),
  toastWarning: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    error: mocks.toastError,
    success: mocks.toastSuccess,
    info: mocks.toastInfo,
    warning: mocks.toastWarning,
  },
}));

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector?: (s: any) => unknown) => {
    const state = {
      user: {
        id: "user-admin-1",
        username: "admin",
        fullName: "امیرحسین رضایی",
        role: "ADMIN",
      },
      hasRole: () => true,
    };
    return typeof selector === "function" ? selector(state) : state;
  },
}));

vi.mock("@/lib/api", () => ({
  apiUrl: vi.fn(() => "http://127.0.0.1:3000"),
  createWoodProductionOrder: mocks.createWoodProductionOrder,
  createCustomer: mocks.createCustomer,
  getWoodOrderDrafts: mocks.getWoodOrderDrafts,
  getWoodOrderDraftById: mocks.getWoodOrderDraftById,
  createWoodOrderDraft: mocks.createWoodOrderDraft,
  updateWoodOrderDraft: mocks.updateWoodOrderDraft,
  updateWoodOrderDraftMeta: mocks.updateWoodOrderDraftMeta,
  duplicateWoodOrderDraft: mocks.duplicateWoodOrderDraft,
  restoreWoodOrderDraft: mocks.restoreWoodOrderDraft,
  bulkDeleteWoodOrderDrafts: mocks.bulkDeleteWoodOrderDrafts,
  bulkRestoreWoodOrderDrafts: mocks.bulkRestoreWoodOrderDrafts,
  lockWoodOrderDraft: mocks.lockWoodOrderDraft,
  unlockWoodOrderDraft: mocks.unlockWoodOrderDraft,
  upsertWoodOrderAutoSaveDraft: mocks.upsertWoodOrderAutoSaveDraft,
  deleteWoodOrderDraft: mocks.deleteWoodOrderDraft,
  clearWoodOrderAutoSaveDraft: mocks.clearWoodOrderAutoSaveDraft,
  searchCustomers: vi.fn().mockResolvedValue([]),
  getCustomer: vi.fn().mockResolvedValue(null),
  lookupCustomer: vi.fn().mockResolvedValue({ exactMatch: null, similarCustomers: [] }),
  getWarehouses: vi.fn().mockResolvedValue([{ id: "wh-1", code: "MAIN", name: "انبار مرکزی", isActive: true }]),
  checkFormulaStock: vi.fn().mockResolvedValue(null),
  getProducts: vi.fn().mockResolvedValue([]),
  searchProducts: vi.fn().mockResolvedValue([]),
  getCategories: vi.fn().mockResolvedValue([]),
  getUsers: vi.fn().mockResolvedValue([]),
  sendTrackingLinkSms: vi.fn(),
  getDesignerOrder: vi.fn(),
  getWorkshopServiceRates: vi.fn().mockResolvedValue([]),
  getBoms: vi.fn().mockResolvedValue([]),
  getBomById: vi.fn().mockResolvedValue(null),
  getWoodWorkstations: vi.fn().mockResolvedValue([]),
  getShopSettings: vi.fn().mockResolvedValue({ storedUnit: "RIAL", panelUnit: "TOMAN" }),
  getActiveCustomerCategories: vi.fn().mockResolvedValue([]),
  getOffcuts: vi.fn().mockResolvedValue([]),
  createOffcut: vi.fn(),
  getDesignTemplates: vi.fn().mockResolvedValue([]),
}));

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

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("ModernOrderWizard BUG-09 quick-create customer lastName", () => {
  it("omits lastName for single-token names and keeps lastName for multi-token names", () => {
    expect(splitQuickCreateFullName("arman(khosravi)1405.06.02")).toEqual({
      firstName: "arman(khosravi)1405.06.02",
      lastName: undefined,
    });
    expect(splitQuickCreateFullName("  علی   رضایی  ")).toEqual({
      firstName: "علی",
      lastName: "رضایی",
    });
  });

  it("does not send '—' in lastName when quick-creating a customer with a single-token name", async () => {
    mocks.createCustomer.mockResolvedValueOnce({
      id: "cust-new-1",
      firstName: "arman(khosravi)1405.06.02",
      fullName: "arman(khosravi)1405.06.02",
      phones: [{ phone: "09121234567", isPrimary: true }],
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard open onClose={vi.fn()} onSuccess={vi.fn()} />
      </QueryClientProvider>,
    );

    const nameInput = await screen.findByLabelText("نام و نام خانوادگی مشتری نهایی");
    const phoneInput = screen.getByLabelText("شماره همراه مشتری نهایی");

    fireEvent.change(nameInput, { target: { value: "arman(khosravi)1405.06.02" } });
    fireEvent.change(phoneInput, { target: { value: "09121234567" } });

    const quickCreateBtn = screen.getByRole("button", { name: /ثبت سریع پرونده مشتری نهایی/ });
    fireEvent.click(quickCreateBtn);

    await waitFor(() => {
      expect(mocks.createCustomer).toHaveBeenCalledTimes(1);
    });

    const payload = mocks.createCustomer.mock.calls[0]![0];
    expect(payload.firstName).toBe("arman(khosravi)1405.06.02");
    expect(payload.lastName).toBeUndefined();
    expect(payload.lastName).not.toBe("—");
  });
});

describe("ModernOrderWizard Multi-Draft Management", () => {
  it("saves partial data at Step 1 without validation blocking, updates active draft, and allows saving as new named draft", async () => {
    mocks.getWoodOrderDrafts.mockResolvedValue([]);
    mocks.createWoodOrderDraft
      .mockResolvedValueOnce({
        id: "draft-step1",
        title: "پیش‌نویس سفارش (مرحله ۱)",
        currentStep: 1,
        customerName: "نادر شریفی",
        customerPhone: null,
        projectTitle: null,
        productType: null,
        partsCount: 0,
        isAutoSave: false,
        scopeKey: "new",
        createdById: "user-admin-1",
        updatedById: "user-admin-1",
        createdAt: "2026-12-11T10:00:00.000Z",
        updatedAt: "2026-12-11T10:00:00.000Z",
        createdBy: { id: "user-admin-1", username: "admin", fullName: "امیرحسین رضایی", role: "ADMIN" },
        updatedBy: { id: "user-admin-1", username: "admin", fullName: "امیرحسین رضایی", role: "ADMIN" },
      })
      .mockResolvedValueOnce({
        id: "draft-named-2",
        title: "کابینت آشپزخانه ویژه",
        currentStep: 1,
        customerName: "نادر شریفی",
        customerPhone: null,
        projectTitle: null,
        productType: null,
        partsCount: 0,
        isAutoSave: false,
        scopeKey: "new",
        createdById: "user-admin-1",
        updatedById: "user-admin-1",
        createdAt: "2026-12-11T10:05:00.000Z",
        updatedAt: "2026-12-11T10:05:00.000Z",
        createdBy: { id: "user-admin-1", username: "admin", fullName: "امیرحسین رضایی", role: "ADMIN" },
        updatedBy: { id: "user-admin-1", username: "admin", fullName: "امیرحسین رضایی", role: "ADMIN" },
      });
    mocks.updateWoodOrderDraft.mockResolvedValueOnce({
      id: "draft-step1",
      title: "پیش‌نویس سفارش (مرحله ۱)",
      currentStep: 1,
      customerName: "نادر شریفی",
      customerPhone: "09129998877",
      projectTitle: null,
      productType: null,
      partsCount: 0,
      isAutoSave: false,
      scopeKey: "new",
      createdById: "user-admin-1",
      updatedById: "user-admin-1",
      createdAt: "2026-12-11T10:00:00.000Z",
      updatedAt: "2026-12-11T10:02:00.000Z",
      createdBy: { id: "user-admin-1", username: "admin", fullName: "امیرحسین رضایی", role: "ADMIN" },
      updatedBy: { id: "user-admin-1", username: "admin", fullName: "امیرحسین رضایی", role: "ADMIN" },
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard open onClose={vi.fn()} onSuccess={vi.fn()} />
      </QueryClientProvider>,
    );

    // Legacy orange banner is completely absent
    expect(screen.queryByText("پیش‌نویس قبلی سفارش در این مرورگر یافت شد")).toBeNull();

    // Enter ONLY a customer name (incomplete Step 1: no origin, no phone)
    const nameInput = await screen.findByLabelText("نام و نام خانوادگی مشتری نهایی");
    fireEvent.change(nameInput, { target: { value: "نادر شریفی" } });

    // Save as draft succeeds without blocking and stays on Step 1
    fireEvent.click(screen.getByTestId("wizard-save-draft-btn"));
    await waitFor(() => {
      expect(mocks.createWoodOrderDraft).toHaveBeenCalledTimes(1);
    });
    expect(mocks.createWoodOrderDraft.mock.calls[0]![0]).toMatchObject({
      currentStep: 1,
      customerName: "نادر شریفی",
    });
    expect(screen.getByTestId("wizard-save-draft-btn").textContent).toContain("بروزرسانی پیش‌نویس");

    // Edit phone and click update -> calls updateWoodOrderDraft on draft-step1
    fireEvent.change(screen.getByLabelText("شماره همراه مشتری نهایی"), {
      target: { value: "09129998877" },
    });
    fireEvent.click(screen.getByTestId("wizard-save-draft-btn"));
    await waitFor(() => {
      expect(mocks.updateWoodOrderDraft).toHaveBeenCalledWith(
        "draft-step1",
        expect.objectContaining({
          customerName: "نادر شریفی",
          customerPhone: "09129998877",
        }),
      );
    });

    // Save as new named draft
    fireEvent.click(screen.getByTestId("wizard-save-draft-as-btn"));
    const titleInput = await screen.findByLabelText("عنوان پیش‌نویس");
    fireEvent.change(titleInput, { target: { value: "کابینت آشپزخانه ویژه" } });
    fireEvent.click(screen.getByRole("button", { name: "ذخیره پیش‌نویس جدید" }));

    await waitFor(() => {
      expect(mocks.createWoodOrderDraft).toHaveBeenCalledTimes(2);
    });
    expect(mocks.createWoodOrderDraft.mock.calls[1]![0].title).toBe("کابینت آشپزخانه ویژه");
  });

  it("displays author attribution, deletes drafts in one click, and resets stale fields when switching drafts", async () => {
    const serverDraftList = [
      {
        id: "d-a",
        title: "پروژه الف",
        currentStep: 2,
        customerName: "کارفرما الف",
        customerPhone: "09121110000",
        projectTitle: "پروژه الف",
        productType: "CABINET",
        partsCount: 1,
        isAutoSave: false,
        scopeKey: "new",
        createdById: "user-staff-2",
        updatedById: "user-staff-2",
        createdAt: "2026-12-11T08:00:00.000Z",
        updatedAt: "2026-12-11T08:30:00.000Z",
        createdBy: { id: "user-staff-2", username: "sara", fullName: "سارا کریمی", role: "SALES" },
        updatedBy: { id: "user-staff-2", username: "sara", fullName: "سارا کریمی", role: "SALES" },
      },
      {
        id: "d-b",
        title: "پروژه ب",
        currentStep: 1,
        customerName: "کارفرما ب",
        customerPhone: "09122220000",
        projectTitle: "پروژه ب",
        productType: null,
        partsCount: 0,
        isAutoSave: false,
        scopeKey: "new",
        createdById: "user-admin-1",
        updatedById: "user-admin-1",
        createdAt: "2026-12-11T09:00:00.000Z",
        updatedAt: "2026-12-11T09:15:00.000Z",
        createdBy: { id: "user-admin-1", username: "admin", fullName: "امیرحسین رضایی", role: "ADMIN" },
        updatedBy: { id: "user-admin-1", username: "admin", fullName: "امیرحسین رضایی", role: "ADMIN" },
      },
    ];
    mocks.getWoodOrderDrafts.mockResolvedValue(serverDraftList);
    mocks.getWoodOrderDraftById
      .mockResolvedValueOnce({
        ...serverDraftList[0],
        payload: {
          wizardVersion: 4,
          currentStep: 1,
          projectOrigin: "DIRECT",
          customerName: "کارفرما الف",
          customerPhone: "09121110000",
          projectTitle: "پروژه الف",
          orderNotes: "یادداشت قدیمی الف",
        },
      })
      .mockResolvedValueOnce({
        ...serverDraftList[1],
        payload: {
          wizardVersion: 4,
          currentStep: 1,
          projectOrigin: "DIRECT",
          customerName: "کارفرما ب",
          customerPhone: "09122220000",
          projectTitle: "پروژه ب",
        },
      });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard open onClose={vi.fn()} onSuccess={vi.fn()} />
      </QueryClientProvider>,
    );

    const draftsBtn = await screen.findByTestId("wizard-open-drafts-btn");
    await waitFor(() => {
      expect(draftsBtn.textContent).toContain("۲");
    });

    fireEvent.click(draftsBtn);
    expect(await screen.findByText("سارا کریمی")).toBeTruthy();
    expect(screen.getByText("امیرحسین رضایی")).toBeTruthy();

    // Resume Draft A
    const resumeButtons = screen.getAllByRole("button", { name: "بازیابی پیش‌نویس" });
    fireEvent.click(resumeButtons[0]!);
    await waitFor(() => {
      expect((screen.getByLabelText("نام و نام خانوادگی مشتری نهایی") as HTMLInputElement).value).toBe("کارفرما الف");
    });

    // Switch to Draft B -> must reset fields cleanly without leaking Draft A values
    fireEvent.click(screen.getByTestId("wizard-open-drafts-btn"));
    const resumeButtons2 = await screen.findAllByRole("button", { name: "بازیابی پیش‌نویس" });
    fireEvent.click(resumeButtons2[1]!);
    await waitFor(() => {
      expect((screen.getByLabelText("نام و نام خانوادگی مشتری نهایی") as HTMLInputElement).value).toBe("کارفرما ب");
    });

    // Delete Draft A in one click
    fireEvent.click(screen.getByTestId("wizard-open-drafts-btn"));
    fireEvent.click(await screen.findByRole("button", { name: "حذف پیش‌نویس پروژه الف" }));
    await waitFor(() => {
      expect(mocks.deleteWoodOrderDraft).toHaveBeenCalledWith("d-a");
    });
  });

  it("supports Ctrl+S save status indicator and unsaved-changes exit guard", async () => {
    mocks.getWoodOrderDrafts.mockResolvedValue([]);
    mocks.createWoodOrderDraft.mockResolvedValue({
      id: "draft-ctrl-s",
      title: "پیش‌نویس کنترل اس",
      currentStep: 1,
      isAutoSave: false,
      scopeKey: "new",
      createdById: "user-admin-1",
      updatedById: "user-admin-1",
      createdAt: "2026-12-11T10:00:00.000Z",
      updatedAt: "2026-12-11T10:00:00.000Z",
      createdBy: { id: "user-admin-1", username: "admin", fullName: "امیرحسین رضایی", role: "ADMIN" },
      updatedBy: { id: "user-admin-1", username: "admin", fullName: "امیرحسین رضایی", role: "ADMIN" },
    });

    const onClose = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard open onClose={onClose} onSuccess={vi.fn()} />
      </QueryClientProvider>,
    );

    const nameInput = await screen.findByLabelText("نام و نام خانوادگی مشتری نهایی");
    fireEvent.change(nameInput, { target: { value: "بهرام مرادی" } });

    // Shows unsaved changes indicator
    expect(await screen.findByTestId("wizard-draft-dirty-status")).toBeTruthy();

    // Clicking Back opens 3-choice unsaved-changes confirmation dialog instead of immediately closing
    fireEvent.click(screen.getByRole("button", { name: "بازگشت" }));
    expect(await screen.findByTestId("wizard-unsaved-exit-dialog")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();

    // Stay in current step and press Ctrl+S -> saves draft and flips status to saved
    fireEvent.click(screen.getByTestId("wizard-confirm-stay-btn"));
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });

    await waitFor(() => {
      expect(mocks.createWoodOrderDraft).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByTestId("wizard-draft-saved-status")).toBeTruthy();

    // Clicking Back now opens the clean exit confirmation dialog (without unsaved-changes warning)
    fireEvent.click(screen.getByRole("button", { name: "بازگشت" }));
    expect(await screen.findByTestId("wizard-cancel-exit-dialog")).toBeTruthy();
    expect(screen.queryByTestId("wizard-unsaved-exit-dialog")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("wizard-confirm-cancel-exit-btn"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders concurrent lock warning, checklist/estimated total, inline rename, duplicate, and 1-click Undo", async () => {
    const richDrafts = [
      {
        id: "d-rich-1",
        title: "کابینت واحد ۱",
        currentStep: 3,
        customerName: "مهندس کاظمی",
        customerPhone: "09124445566",
        projectTitle: "پروژه برج",
        productType: "CABINET",
        partsCount: 6,
        handoverNote: "منتظر تایید رنگ",
        estimatedTotal: 25000000,
        hasCustomerInfo: true,
        hasSpecsInfo: true,
        hasPricingInfo: false,
        isAutoSave: false,
        scopeKey: "new",
        createdById: "user-staff-2",
        updatedById: "user-staff-2",
        activeEditor: { id: "user-staff-2", username: "sara", fullName: "سارا کریمی", role: "SALES" },
        editingSince: new Date().toISOString(),
        createdAt: "2026-12-01T08:00:00.000Z",
        updatedAt: "2026-12-01T08:00:00.000Z",
        createdBy: { id: "user-staff-2", username: "sara", fullName: "سارا کریمی", role: "SALES" },
        updatedBy: { id: "user-staff-2", username: "sara", fullName: "سارا کریمی", role: "SALES" },
      },
    ];
    mocks.getWoodOrderDrafts.mockResolvedValue(richDrafts);
    mocks.updateWoodOrderDraftMeta.mockResolvedValue({ ...richDrafts[0], title: "کابینت واحد ۱ (تاییدشده)" });
    mocks.duplicateWoodOrderDraft.mockResolvedValue({ ...richDrafts[0], id: "d-copy-1", title: "کپی از کابینت واحد ۱" });
    mocks.restoreWoodOrderDraft.mockResolvedValue(richDrafts[0]);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard open onClose={vi.fn()} onSuccess={vi.fn()} />
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByTestId("wizard-open-drafts-btn"));

    // Concurrent lock badge, handover note, checklist, and stale follow-up badge
    expect(await screen.findByText(/در حال ویرایش توسط سارا کریمی/)).toBeTruthy();
    expect(screen.getByText(/منتظر تایید رنگ/)).toBeTruthy();
    expect(screen.getByText(/۶ قطعه/)).toBeTruthy();
    expect(screen.getByText("نیاز به پیگیری")).toBeTruthy();

    // Inline rename + note edit
    fireEvent.click(screen.getByRole("button", { name: "ویرایش عنوان و یادداشت کابینت واحد ۱" }));
    fireEvent.change(screen.getByLabelText("ویرایش عنوان پیش‌نویس"), {
      target: { value: "کابینت واحد ۱ (تاییدشده)" },
    });
    fireEvent.click(screen.getByRole("button", { name: "ذخیره تغییرات" }));
    await waitFor(() => {
      expect(mocks.updateWoodOrderDraftMeta).toHaveBeenCalledWith("d-rich-1", {
        title: "کابینت واحد ۱ (تاییدشده)",
        handoverNote: "منتظر تایید رنگ",
      });
    });

    // Duplicate draft
    fireEvent.click(screen.getByRole("button", { name: "کپی از پیش‌نویس کابینت واحد ۱" }));
    await waitFor(() => {
      expect(mocks.duplicateWoodOrderDraft).toHaveBeenCalledWith("d-rich-1");
    });

    // Delete + 1-click Undo
    fireEvent.click(screen.getByRole("button", { name: "حذف پیش‌نویس کابینت واحد ۱" }));
    expect(await screen.findByTestId("drafts-undo-banner")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /بازگردانی \(Undo\)/ }));
    await waitFor(() => {
      expect(mocks.restoreWoodOrderDraft).toHaveBeenCalledWith("d-rich-1");
    });
  });

  it("preserves exact Step 2 studio_3d unit, dimensions, options, and sends studioSnapshot back into KARDO_STEP2_INIT on resume & switch", async () => {
    const studioSnapshotA = {
      version: 1,
      capturedAt: "2026-12-12T08:00:00.000Z",
      store: {
        mode: "cabinet",
        activeTab: "wall_layout",
        selectedWallUnitId: "unit-island-1",
        cabWidth: 920,
        cabHeight: 860,
        cabDepth: 610,
        frontType: "drawers",
        drawerCount: 4,
        shelvesCount: 2,
        doorModelCode: "DL 2094",
        ralCode: "RAL 7035",
        wallUnits: [
          {
            id: "unit-island-1",
            title: "زمینی کشودار ویژه",
            width: 920,
            height: 860,
            depth: 610,
            drawerCount: 4,
          },
        ],
        orderList: [],
      },
      ui: {
        wallViewMode: "3d",
        inspectorSection: "selection",
      },
    };

    const draftStudio = {
      id: "draft-studio-1",
      title: "آشپزخانه استودیو ۳D",
      currentStep: 2,
      customerName: "مهندس نادری",
      customerPhone: "09121112233",
      projectTitle: "پروژه زعفرانیه",
      productType: "CABINET",
      partsCount: 1,
      isAutoSave: false,
      scopeKey: "new",
      createdById: "user-admin-1",
      updatedById: "user-admin-1",
      createdAt: "2026-12-12T08:00:00.000Z",
      updatedAt: "2026-12-12T08:00:00.000Z",
      createdBy: { id: "user-admin-1", username: "admin", fullName: "امیرحسین رضایی", role: "ADMIN" },
      updatedBy: { id: "user-admin-1", username: "admin", fullName: "امیرحسین رضایی", role: "ADMIN" },
      payload: {
        wizardVersion: 4,
        currentStep: 2,
        step2Mode: "studio_3d",
        projectOrigin: "DIRECT",
        customerName: "مهندس نادری",
        customerPhone: "09121112233",
        projectTitle: "پروژه زعفرانیه",
        studioSnapshot: studioSnapshotA,
      },
    };

    mocks.getWoodOrderDrafts.mockResolvedValue([draftStudio]);
    mocks.getWoodOrderDraftById.mockResolvedValue(draftStudio);
    mocks.updateWoodOrderDraft.mockResolvedValue({
      ...draftStudio,
      updatedAt: "2026-12-12T08:05:00.000Z",
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard
          open
          initialDraftId="draft-studio-1"
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      </QueryClientProvider>,
    );

    const iframe = (await screen.findByTitle("طراحی کامل آشپزخانه و 3D (کاردو دیزاین)")) as HTMLIFrameElement;
    const channel = new URL(iframe.src, "http://localhost").searchParams.get("channel")!;
    const postedToIframe: any[] = [];
    const fakeWin = {
      postMessage: (msg: any) => postedToIframe.push(msg),
    };
    Object.defineProperty(iframe, "contentWindow", { value: fakeWin, configurable: true });

    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        source: fakeWin as any,
        data: { type: "KARDO_STEP2_READY", channel, payload: { ready: true } },
      }),
    );

    await waitFor(() => {
      const initMsg = postedToIframe.find((m) => m.type === "KARDO_STEP2_INIT");
      expect(initMsg).toBeTruthy();
      expect(initMsg.payload.studioSnapshot).toEqual(studioSnapshotA);
    });

    // Simulate live Studio 3D edit with parts=[] (configuring unit before committing to order)
    const updatedSnapshot = {
      ...studioSnapshotA,
      store: {
        ...studioSnapshotA.store,
        cabWidth: 1050,
        drawerCount: 2,
      },
    };
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        source: fakeWin as any,
        data: {
          type: "KARDO_STEP2_SYNC",
          channel,
          payload: {
            parts: [],
            customUnits: [],
            studioSnapshot: updatedSnapshot,
          },
        },
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("wizard-draft-dirty-status")).toBeTruthy();
    });

    // Trigger synchronous pagehide flush (refresh protection) and verify localStorage holds activeDraftId + updated studioSnapshot
    window.dispatchEvent(new Event("pagehide"));
    const autoKey = Object.keys(localStorage).find((k) =>
      k.startsWith("kardo_wood_wizard_autosave_v4:"),
    );
    expect(autoKey).toBeTruthy();
    const savedLocal = JSON.parse(localStorage.getItem(autoKey!)!);
    expect(savedLocal.activeDraftId).toBe("draft-studio-1");
    expect(savedLocal.currentStep).toBe(2);
    expect(savedLocal.step2Mode).toBe("studio_3d");
    expect(savedLocal.studioSnapshot.store.cabWidth).toBe(1050);
    expect(savedLocal.studioSnapshot.store.drawerCount).toBe(2);

    // Save draft -> persists updated studioSnapshot to server
    fireEvent.click(screen.getByTestId("wizard-save-draft-btn"));
    await waitFor(() => {
      expect(mocks.updateWoodOrderDraft).toHaveBeenCalledWith(
        "draft-studio-1",
        expect.objectContaining({
          currentStep: 2,
          payload: expect.objectContaining({
            step2Mode: "studio_3d",
            studioSnapshot: updatedSnapshot,
          }),
        }),
      );
    });
  });

  it("preserves QuickEntryGrid cm unit, incomplete rows, and all row options across draft save/resume", async () => {
    const quickDraftSnapshot = {
      unit: "cm" as const,
      activeRowIdx: 0,
      rows: [
        {
          id: "q-row-1",
          itemKind: "door" as const,
          name: "درب کابینت",
          width: "45.5",
          height: "",
          count: "2",
          thickness: "18",
          material: "raw_mdf_18",
          designCode: "DL 2094",
          hingeSide: "right" as const,
          handleType: "profile_j",
          ralCode: "RAL 9010",
          ralNameFa: "سفید خالص",
          colorHex: "#f4f4f0",
          colorMode: "RAL" as const,
          finishType: "gloss" as const,
          glassPattern: "none",
          slatPattern: "none",
          columnFlower: "none",
          crownPlinth: "none",
          stripedPattern: "none" as const,
          steelStrip: "none",
          liner: "none",
          packaging: "standard" as const,
          doubleSidedFinish: "none",
          backGroove: "none",
          shelfPins: "none",
          cornerRadiusMm: "0",
          edgeThicknessMm: "2",
          grainDirection: "vertical" as const,
          cncOversizeMm: "0",
          pvcCode: "4",
          miter: "none",
          allowRotation: false,
          notes: "یادداشت ردیف",
          confirmed: false,
        },
      ],
    };

    const draftQuick = {
      id: "draft-quick-1",
      title: "جدول ورود سریع",
      currentStep: 2,
      customerName: "آقای کریمی",
      customerPhone: "09128887766",
      projectTitle: "درب‌های سانتی‌متری",
      productType: "DOOR",
      partsCount: 1,
      isAutoSave: false,
      scopeKey: "new",
      createdById: "user-admin-1",
      updatedById: "user-admin-1",
      createdAt: "2026-12-12T08:00:00.000Z",
      updatedAt: "2026-12-12T08:00:00.000Z",
      createdBy: { id: "user-admin-1", username: "admin", fullName: "امیرحسین رضایی", role: "ADMIN" },
      updatedBy: { id: "user-admin-1", username: "admin", fullName: "امیرحسین رضایی", role: "ADMIN" },
      payload: {
        wizardVersion: 4,
        currentStep: 2,
        step2Mode: "quick_entry",
        projectOrigin: "DIRECT",
        customerName: "آقای کریمی",
        customerPhone: "09128887766",
        projectTitle: "درب‌های سانتی‌متری",
        quickEntryDraftState: quickDraftSnapshot,
      },
    };

    mocks.getWoodOrderDrafts.mockResolvedValue([draftQuick]);
    mocks.getWoodOrderDraftById.mockResolvedValue(draftQuick);
    mocks.updateWoodOrderDraft.mockResolvedValue(draftQuick);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard
          open
          initialDraftId="draft-quick-1"
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      </QueryClientProvider>,
    );

    // Wait for QuickEntryGrid to hydrate with cm unit and the exact incomplete width "45.5"
    expect(await screen.findByDisplayValue("45.5")).toBeTruthy();
    const cmBtn = screen.getByRole("button", { name: "سانتی‌متر (cm)" });
    expect(cmBtn.getAttribute("aria-pressed")).toBe("true");

    // First edit right after resuming a server draft MUST trigger dirty state (not swallowed by didAutoSaveMountRef bug)
    const widthInput = screen.getByDisplayValue("45.5") as HTMLInputElement;
    fireEvent.change(widthInput, { target: { value: "48" } });

    await waitFor(() => {
      expect(screen.getByTestId("wizard-draft-dirty-status")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("wizard-save-draft-btn"));
    await waitFor(() => {
      expect(mocks.updateWoodOrderDraft).toHaveBeenCalledWith(
        "draft-quick-1",
        expect.objectContaining({
          currentStep: 2,
          payload: expect.objectContaining({
            step2Mode: "quick_entry",
            quickEntryDraftState: expect.objectContaining({
              unit: "cm",
              rows: expect.arrayContaining([
                expect.objectContaining({
                  width: "48",
                  designCode: "DL 2094",
                  ralCode: "RAL 9010",
                  hingeSide: "right",
                }),
              ]),
            }),
          }),
        }),
      );
    });
  });
});

describe("ModernOrderWizard Prominent Navigation Buttons & Confirmation Popups", () => {
  it("renders prominent Cancel, Back, and Continue/Submit buttons and requires confirmation for Step 1 -> 2 -> 1 -> 2 -> 3 -> Submit", async () => {
    mocks.createWoodProductionOrder.mockResolvedValue({
      id: "ord-confirm-1",
      orderCode: "WO-2026",
      status: "DRAFT",
      workflowState: "PENDING_MEASUREMENT",
    });

    const onClose = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard open onClose={onClose} onSuccess={vi.fn()} />
      </QueryClientProvider>,
    );

    // Step 1 footer has prominent Cancel and Continue buttons (and no Back-to-previous button)
    const cancelBtn = await screen.findByTestId("wizard-cancel-btn");
    const nextBtn = screen.getByTestId("wizard-next-step-btn");
    expect(cancelBtn.textContent).toContain("انصراف");
    expect(cancelBtn.className).toContain("h-12");
    expect(nextBtn.textContent).toContain("ادامه");
    expect(nextBtn.className).toContain("h-12");
    expect(screen.queryByTestId("wizard-prev-step-btn")).toBeNull();

    // Clicking Cancel on clean form opens confirmation popup -> Stay keeps wizard open
    fireEvent.click(cancelBtn);
    expect(await screen.findByTestId("wizard-nav-confirm-dialog")).toBeTruthy();
    expect(screen.getByTestId("wizard-cancel-exit-dialog")).toBeTruthy();
    fireEvent.click(screen.getByTestId("wizard-confirm-stay-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("wizard-nav-confirm-dialog")).toBeNull();
    });
    expect(onClose).not.toHaveBeenCalled();

    // Fill Step 1 required fields
    fireEvent.click(screen.getByRole("button", { name: "مشتری مستقیم" }));
    fireEvent.change(screen.getByLabelText("نام و نام خانوادگی مشتری نهایی"), {
      target: { value: "حسین رضایی" },
    });
    fireEvent.change(screen.getByLabelText("شماره همراه مشتری نهایی"), {
      target: { value: "09123456789" },
    });

    // Step 1 -> Step 2: clicking Continue opens confirmation popup
    fireEvent.click(screen.getByTestId("wizard-next-step-btn"));
    const nextDialog1 = await screen.findByTestId("wizard-nav-confirm-dialog");
    expect(nextDialog1.getAttribute("data-nav-action")).toBe("next");
    expect(nextDialog1.textContent).toContain("مرحله ۲");
    // Stay keeps us on Step 1
    fireEvent.click(screen.getByTestId("wizard-confirm-stay-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("wizard-nav-confirm-dialog")).toBeNull();
    });
    expect(screen.getByRole("button", { name: "مشتری و پروژه" }).getAttribute("aria-current")).toBe("step");

    // Click Continue again and confirm -> advances to Step 2
    fireEvent.click(screen.getByTestId("wizard-next-step-btn"));
    await screen.findByTestId("wizard-nav-confirm-dialog");
    fireEvent.click(screen.getByTestId("wizard-confirm-proceed-btn"));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "مشخصات ساخت" }).getAttribute("aria-current")).toBe("step");
    });

    // Step 2 footer has prominent Back to previous step button
    const prevBtn = screen.getByTestId("wizard-prev-step-btn");
    expect(prevBtn.textContent).toContain("بازگشت به مرحله قبل");
    expect(prevBtn.className).toContain("h-12");

    // Clicking Back to previous step opens confirmation popup -> Stay keeps Step 2
    fireEvent.click(prevBtn);
    const prevDialog = await screen.findByTestId("wizard-nav-confirm-dialog");
    expect(prevDialog.getAttribute("data-nav-action")).toBe("prev");
    fireEvent.click(screen.getByTestId("wizard-confirm-stay-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("wizard-nav-confirm-dialog")).toBeNull();
    });
    expect(screen.getByRole("button", { name: "مشخصات ساخت" }).getAttribute("aria-current")).toBe("step");

    // Clicking Back again and confirming -> returns to Step 1
    fireEvent.click(screen.getByTestId("wizard-prev-step-btn"));
    await screen.findByTestId("wizard-nav-confirm-dialog");
    fireEvent.click(screen.getByTestId("wizard-confirm-proceed-btn"));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "مشتری و پروژه" }).getAttribute("aria-current")).toBe("step");
    });

    // Go back to Step 2 -> select NEEDS_MEASUREMENT -> Step 2 -> Step 3 confirmation
    fireEvent.click(screen.getByTestId("wizard-next-step-btn"));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "مشخصات ساخت" }).getAttribute("aria-current")).toBe("step");
    });

    fireEvent.click(screen.getByRole("button", { name: "تنظیمات وضعیت سفارش" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /برآورد اولیه و تخمینی/ }));
    fireEvent.change(screen.getByPlaceholderText("مثلاً 4"), { target: { value: "4" } });

    fireEvent.click(screen.getByTestId("wizard-next-step-btn"));
    const nextDialog2 = await screen.findByTestId("wizard-nav-confirm-dialog");
    expect(nextDialog2.getAttribute("data-nav-action")).toBe("next");
    expect(nextDialog2.textContent).toContain("مرحله ۳");
    fireEvent.click(screen.getByTestId("wizard-confirm-proceed-btn"));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "قیمت و ثبت سفارش" }).getAttribute("aria-current")).toBe("step");
    });

    for (const rateInput of screen.getAllByPlaceholderText("تعیین نشده")) {
      fireEvent.change(rateInput, { target: { value: "100000" } });
    }

    // Step 3 final submit button is prominent and asks confirmation before submitting
    const submitBtn = screen.getByTestId("wizard-submit-order-btn");
    expect(submitBtn.className).toContain("h-12");
    fireEvent.click(submitBtn);
    const submitDialog = await screen.findByTestId("wizard-nav-confirm-dialog");
    expect(submitDialog.getAttribute("data-nav-action")).toBe("submit");
    expect(submitDialog.textContent).toContain("حسین رضایی");
    expect(mocks.createWoodProductionOrder).not.toHaveBeenCalled();

    // Stay on Step 3 -> order is NOT submitted
    fireEvent.click(screen.getByTestId("wizard-confirm-stay-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("wizard-nav-confirm-dialog")).toBeNull();
    });
    expect(mocks.createWoodProductionOrder).not.toHaveBeenCalled();

    // Confirm final submit -> order IS submitted
    fireEvent.click(screen.getByTestId("wizard-submit-order-btn"));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    await waitFor(() => {
      expect(mocks.createWoodProductionOrder).toHaveBeenCalledTimes(1);
    });
  }, 15_000);

  it("closes wizard only after confirming Cancel from the footer button", async () => {
    const onClose = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard open onClose={onClose} onSuccess={vi.fn()} />
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByTestId("wizard-cancel-btn"));
    await screen.findByTestId("wizard-cancel-exit-dialog");
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("wizard-confirm-cancel-exit-btn"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
