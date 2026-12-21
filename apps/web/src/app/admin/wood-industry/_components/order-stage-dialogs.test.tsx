import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiException } from "@/lib/api-error-messages";

const apiMocks = vi.hoisted(() => ({
  getShopfloorMatrix: vi.fn().mockResolvedValue({
    workstations: [
      { id: "ws-1", code: "SAW", name: "برش پنل", sortOrder: 1, isActive: true, hourlyRate: 0, capacityMinutesPerDay: 480, status: "IDLE", location: null, createdAt: "" },
      { id: "ws-2", code: "EDGE", name: "نوار لبه", sortOrder: 2, isActive: true, hourlyRate: 0, capacityMinutesPerDay: 480, status: "IDLE", location: null, createdAt: "" },
    ],
    totalActiveOrders: 0,
    matrix: [],
  }),
  getPendingReleaseOrders: vi.fn().mockResolvedValue([]),
  getWoodWorkstations: vi.fn().mockResolvedValue([
    { id: "ws-1", code: "SAW", name: "برش پنل", sortOrder: 1, isActive: true },
    { id: "ws-2", code: "EDGE", name: "نوار لبه", sortOrder: 2, isActive: true },
  ]),
  getCuttingList: vi.fn().mockResolvedValue([]),
  recordOrderMeasurement: vi.fn().mockResolvedValue({ id: "ord-1", intakeStage: "READY_TO_QUOTE" }),
  quoteOrder: vi.fn().mockResolvedValue({ id: "ord-1", intakeStage: "QUOTED" }),
  confirmOrder: vi.fn().mockResolvedValue({
    id: "ord-1",
    intakeStage: "CONFIRMED",
    quoteExpired: true,
    quoteWarning: "مهلت اعتبار پیش‌فاکتور منقضی شده بود؛ سفارش با موفقیت تأیید شد.",
  }),
  markOrderLost: vi.fn().mockResolvedValue({ id: "ord-1", intakeStage: "LOST" }),
  authorizeProductionRelease: vi.fn().mockResolvedValue({
    id: "ord-1",
    intakeStage: "RELEASED",
    shortageReport: { hasShortage: false, feasibilityStatus: "READY_FOR_PRODUCTION", materials: [] },
  }),
  updateOrderCustomRoute: vi.fn().mockResolvedValue({ id: "ord-1" }),
  getComprehensiveProductionMatrix: vi.fn().mockResolvedValue([]),
  getProjectContract: vi.fn().mockResolvedValue(null),
  getWoodOrder: vi.fn().mockResolvedValue(null),
  getOrderShortageProcurement: vi.fn().mockResolvedValue({
    orderId: "ord-1",
    orderCode: "WOOD-1405-0001",
    hasShortage: false,
    shortageCount: 0,
    unmappedCount: 0,
    materials: [],
    warehouses: [],
  }),
  getStaffOptions: vi.fn().mockResolvedValue([
    { id: "u-1", username: "admin", fullName: "مدیر کارگاه", role: "ADMIN" },
    { id: "u-design", username: "designer", fullName: "سارا طراح", role: "STAFF" },
  ]),
  getTreasuryAccounts: vi.fn().mockResolvedValue([
    { id: "acc-1", name: "صندوق مرکزی", accountType: "CASH", balance: 1000000, isActive: true },
  ]),
  createOrUpdateProjectContract: vi.fn().mockResolvedValue({ id: "cnt-1" }),
  recordProjectPayment: vi.fn().mockResolvedValue({
    id: "cnt-1",
    contractNumber: "CONT-1405-0001",
    productionOrderId: "ord-1",
    totalAmount: 50000000,
    paidAmount: 10000000,
    discount: 0,
    tax: 0,
    warrantyMonths: 18,
    status: "ACTIVE",
    createdAt: "",
    updatedAt: "",
    releaseBlockedReason: "برای آزادسازی خط تولید، حداقل بیعانه مقرر باید تسویه شود.",
  }),
}));

const toastMock = vi.hoisted(() => vi.fn());
const authState = vi.hoisted(() => ({
  user: { id: "u-1", username: "admin", fullName: "مدیر کارگاه", role: "ADMIN" as string },
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    ...apiMocks,
  };
});
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: toastMock }),
}));
vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector?: (s: typeof authState) => unknown) =>
    typeof selector === "function" ? selector(authState) : authState,
}));
vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

import { canRoleReleaseOrder, getIntakeStageActions } from "@/lib/intake-stage";
import type { OrderIntakeStage, WoodProductionOrderSummary } from "@/lib/types";
import { OrderStageMeasurementDialog } from "./order-stage-measurement-dialog";
import { OrderStageQuoteDialog } from "./order-stage-quote-dialog";
import { OrderStageLostDialog } from "./order-stage-lost-dialog";
import { OrderStageReleaseDialog } from "./order-stage-release-dialog";
import { SimpleWorkflowBoard } from "./simple-workflow-board";
import { ProjectContractModal } from "../contract-dialog";

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function makeOrder(overrides: Partial<WoodProductionOrderSummary> = {}): WoodProductionOrderSummary {
  return {
    id: "ord-1",
    code: "WOOD-1405-0001",
    customerName: "کارفرمای نمونه",
    projectTitle: "کابینت آشپزخانه",
    currentStage: "SAW",
    progressPercent: 0,
    status: "DRAFT",
    intakeStage: "AWAITING_MEASUREMENT",
    customRoute: ["SAW", "EDGE"],
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  authState.user.role = "ADMIN";
});

describe("stage -> action mapping", () => {
  it("maps every intakeStage to exact allowed UI actions and manager release role", () => {
    const cases: Array<{
      stage: OrderIntakeStage;
      measurement: boolean;
      quote: boolean;
      confirm: boolean;
      lost: boolean;
      release: boolean;
    }> = [
      { stage: "AWAITING_MEASUREMENT", measurement: true, quote: false, confirm: false, lost: true, release: false },
      { stage: "ESTIMATE", measurement: true, quote: false, confirm: false, lost: true, release: false },
      { stage: "READY_TO_QUOTE", measurement: false, quote: true, confirm: false, lost: true, release: true },
      { stage: "QUOTED", measurement: false, quote: true, confirm: true, lost: true, release: true },
      { stage: "CONFIRMED", measurement: false, quote: false, confirm: false, lost: true, release: true },
      { stage: "RELEASED", measurement: false, quote: false, confirm: false, lost: false, release: false },
      { stage: "LOST", measurement: false, quote: false, confirm: false, lost: false, release: false },
    ];

    for (const c of cases) {
      expect(getIntakeStageActions(c.stage)).toEqual({
        canRecordMeasurement: c.measurement,
        canQuote: c.quote,
        canConfirm: c.confirm,
        canMarkLost: c.lost,
        canRelease: c.release,
      });
    }

    expect(canRoleReleaseOrder("ADMIN")).toBe(true);
    expect(canRoleReleaseOrder("MANAGER")).toBe(true);
    expect(canRoleReleaseOrder("STAFF")).toBe(false);
    expect(canRoleReleaseOrder("SALES")).toBe(false);
    expect(canRoleReleaseOrder(null)).toBe(false);
  });
});

describe("SimpleWorkflowBoard pending intake actions & filters", () => {
  it("renders stage filter chips with counts, stage-specific actions, and quoteWarning toast on expired confirm", async () => {
    apiMocks.getPendingReleaseOrders.mockResolvedValue([
      makeOrder({ id: "o-meas", code: "WOOD-01", projectTitle: "پروژه اندازه‌گیری", intakeStage: "AWAITING_MEASUREMENT", designPending: true }),
      makeOrder({ id: "o-ready", code: "WOOD-02", projectTitle: "پروژه قیمت‌گذاری", intakeStage: "READY_TO_QUOTE" }),
      makeOrder({
        id: "o-quoted",
        code: "WOOD-03",
        projectTitle: "پروژه پیش‌فاکتور",
        intakeStage: "QUOTED",
        isProforma: true,
        quoteValidUntil: "2025-01-01T00:00:00.000Z",
        quoteExpired: true,
        salePrice: 45000000,
      }),
      makeOrder({ id: "o-conf", code: "WOOD-04", projectTitle: "پروژه تأییدشده", intakeStage: "CONFIRMED" }),
    ]);

    renderWithClient(<SimpleWorkflowBoard onOpenDossier={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("پروژه اندازه‌گیری")).toBeTruthy();
      expect(screen.getByText("پروژه پیش‌فاکتور")).toBeTruthy();
    });

    // Stage filter chips with counts
    const filterGroup = screen.getByRole("group", { name: "فیلتر مرحله سفارش‌های منتظر" });
    expect(filterGroup.textContent).toContain("همه");
    expect(filterGroup.textContent).toContain("(۴)");

    // Filter to QUOTED only
    fireEvent.click(screen.getByRole("button", { name: /پیش‌فاکتور استعلامی/ }));
    expect(screen.queryByText("پروژه اندازه‌گیری")).toBeNull();
    expect(screen.getByText("پروژه پیش‌فاکتور")).toBeTruthy();
    expect(screen.getByRole("button", { name: /به‌روزرسانی پیش‌فاکتور/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /تأیید مشتری/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /شروع کار \/ آزادسازی/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /از دست رفته/ })).toBeTruthy();

    // Confirm expired quote triggers confirmOrder + quoteWarning toast
    fireEvent.click(screen.getByRole("button", { name: /تأیید مشتری/ }));
    await waitFor(() => {
      expect(apiMocks.confirmOrder).toHaveBeenCalledWith("o-quoted");
      expect(toastMock).toHaveBeenCalledWith(
        expect.objectContaining({
          description: "مهلت اعتبار پیش‌فاکتور منقضی شده بود؛ سفارش با موفقیت تأیید شد.",
        }),
      );
    });

    // Filter to AWAITING_MEASUREMENT: shows measurement & lost, not release
    fireEvent.click(screen.getByRole("button", { name: /در انتظار اندازه‌گیری/ }));
    expect(screen.getByRole("button", { name: /ثبت اندازه‌گیری/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /شروع کار \/ آزادسازی/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /صدور پیش‌فاکتور/ })).toBeNull();
  });

  it("hides release button for non-manager roles", async () => {
    authState.user.role = "SALES";
    apiMocks.getPendingReleaseOrders.mockResolvedValue([
      makeOrder({ id: "o-conf", code: "WOOD-04", projectTitle: "پروژه تأییدشده", intakeStage: "CONFIRMED" }),
    ]);

    renderWithClient(<SimpleWorkflowBoard onOpenDossier={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("پروژه تأییدشده")).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: /شروع کار \/ آزادسازی/ })).toBeNull();
  });
});

describe("order-stage-*.tsx dialogs", () => {
  it("submits measurement readiness and QuickEntryGrid rows payload", async () => {
    const order = makeOrder({ id: "ord-m1", intakeStage: "AWAITING_MEASUREMENT" });
    renderWithClient(
      <OrderStageMeasurementDialog open onOpenChange={vi.fn()} order={order} />,
    );

    await waitFor(() => {
      expect(screen.getByLabelText("طول (mm) ردیف 1")).toBeTruthy();
    });

    fireEvent.click(screen.getByText(/COLLABORATOR_DIMENSIONS/));
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "800" } });
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "450" } });

    fireEvent.click(screen.getByRole("button", { name: /ثبت اندازه‌گیری و ارسال به قیمت‌گذاری/ }));

    await waitFor(() => {
      expect(apiMocks.recordOrderMeasurement).toHaveBeenCalledWith("ord-m1", {
        technicalReadinessStatus: "COLLABORATOR_DIMENSIONS",
        cuttingRows: [
          expect.objectContaining({
            partName: "درب 1",
            lengthMm: 800,
            widthMm: 450,
            thicknessMm: 18,
            quantity: 1,
          }),
        ],
      });
    });
  });

  it("submits quoteOrder payload with MoneyInput salePrice, depositRequired, and validityDays", async () => {
    const order = makeOrder({ id: "ord-q1", intakeStage: "READY_TO_QUOTE" });
    renderWithClient(
      <OrderStageQuoteDialog open onOpenChange={vi.fn()} order={order} />,
    );

    fireEvent.change(screen.getByLabelText("قیمت فروش کل"), { target: { value: "62000000" } });
    fireEvent.change(screen.getByLabelText("بیعانه مقرر"), { target: { value: "20000000" } });
    fireEvent.change(screen.getByLabelText("مدت اعتبار پیش‌فاکتور"), { target: { value: "10" } });

    fireEvent.click(screen.getByRole("button", { name: /صدور پیش‌فاکتور/ }));

    await waitFor(() => {
      expect(apiMocks.quoteOrder).toHaveBeenCalledWith("ord-q1", {
        salePrice: 62000000,
        depositRequired: 20000000,
        validityDays: 10,
      });
    });
  });

  it("submits markOrderLost payload with trimmed reason", async () => {
    const order = makeOrder({ id: "ord-l1", intakeStage: "QUOTED" });
    renderWithClient(
      <OrderStageLostDialog open onOpenChange={vi.fn()} order={order} />,
    );

    fireEvent.change(screen.getByLabelText("علت از دست رفتن سفارش"), {
      target: { value: "  انصراف مشتری  " },
    });
    fireEvent.click(screen.getByRole("button", { name: /تأیید و علامت‌گذاری از دست رفته/ }));

    await waitFor(() => {
      expect(apiMocks.markOrderLost).toHaveBeenCalledWith("ord-l1", "انصراف مشتری");
    });
  });

  it("shows route summary, opens route customizer, and sends installer/driver fields on release", async () => {
    const onOpenRouteCustomizer = vi.fn();
    const order = makeOrder({
      id: "ord-r1",
      intakeStage: "CONFIRMED",
      customRoute: ["SAW", "EDGE"],
    });
    renderWithClient(
      <OrderStageReleaseDialog
        open
        onOpenChange={vi.fn()}
        order={order}
        workstations={[
          { id: "ws-1", code: "SAW", name: "برش پنل", hourlyRate: 0, capacityMinutesPerDay: 480, status: "IDLE", location: null, createdAt: "" },
          { id: "ws-2", code: "EDGE", name: "نوار لبه", hourlyRate: 0, capacityMinutesPerDay: 480, status: "IDLE", location: null, createdAt: "" },
        ]}
        onOpenRouteCustomizer={onOpenRouteCustomizer}
      />,
    );

    expect(screen.getByText("برش پنل")).toBeTruthy();
    expect(screen.getByText("نوار لبه")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /بررسی مسیر ساخت/ }));
    expect(onOpenRouteCustomizer).toHaveBeenCalledWith(order);

    fireEvent.change(screen.getByLabelText("نصاب مسئول"), { target: { value: "رضا نصاب" } });
    fireEvent.change(screen.getByLabelText("تلفن نصاب"), { target: { value: "09121112233" } });
    fireEvent.change(screen.getByLabelText("نام راننده"), { target: { value: "علی راننده" } });
    fireEvent.change(screen.getByLabelText("دلیل مجوز شروع تولید"), { target: { value: "شروع فوری" } });

    fireEvent.click(screen.getByRole("button", { name: /تأیید و ارسال به کارگاه/ }));

    await waitFor(() => {
      expect(apiMocks.authorizeProductionRelease).toHaveBeenCalledWith("ord-r1", {
        authorizedBy: "مدیر کارگاه",
        reason: "شروع فوری",
        customRoute: ["SAW", "EDGE"],
        assignedInstaller: "رضا نصاب",
        installerPhone: "09121112233",
        driverName: "علی راننده",
      });
    });
  });

  it("allows selecting extra project group members on release and submits projectGroupMemberIds", async () => {
    const order = makeOrder({
      id: "ord-r2",
      intakeStage: "CONFIRMED",
      customRoute: ["SAW"],
    });
    renderWithClient(
      <OrderStageReleaseDialog
        open
        onOpenChange={vi.fn()}
        order={order}
        workstations={[
          { id: "ws-1", code: "SAW", name: "برش پنل", hourlyRate: 0, capacityMinutesPerDay: 480, status: "IDLE", location: null, createdAt: "" },
        ]}
        onOpenRouteCustomizer={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /افزودن همکار دیگر/ }));
    const designerLabel = await screen.findByText("سارا طراح");
    fireEvent.click(designerLabel);

    fireEvent.click(screen.getByRole("button", { name: /تأیید و ارسال به کارگاه/ }));

    await waitFor(() => {
      expect(apiMocks.authorizeProductionRelease).toHaveBeenCalledWith(
        "ord-r2",
        expect.objectContaining({
          projectGroupMemberIds: ["u-design"],
        }),
      );
    });
  });

  it("shows DFM warning details, hides shortage procurement CTA, and retries with acknowledgeDfmWarnings=true", async () => {
    apiMocks.authorizeProductionRelease
      .mockRejectedValueOnce(
        new ApiException(400, {
          error: "DFM_WARNING_ACKNOWLEDGMENT_REQUIRED",
          message: "سفارش دارای هشدار مهندسی DFM است؛ برای آزادسازی باید هشدارها صراحتاً تأیید شوند.",
          issues: [
            {
              code: "UNVERIFIED_WORKSHOP_STANDARDS",
              severity: "WARNING",
              message: "Workshop standards still use DEFAULT uncalibrated values.",
              anchor: { field: "workshopStandards.calibration" },
              suggestedFix: { action: "calibrate", field: "workshopStandards.calibration" },
            },
          ],
        }),
      )
      .mockResolvedValueOnce({
        id: "ord-dfm-warn",
        intakeStage: "RELEASED",
        shortageReport: { hasShortage: false, feasibilityStatus: "READY_FOR_PRODUCTION", materials: [] },
      });

    const order = makeOrder({
      id: "ord-dfm-warn",
      code: "WOOD-1405-0165",
      intakeStage: "CONFIRMED",
      customRoute: ["SAW"],
    });
    renderWithClient(
      <OrderStageReleaseDialog
        open
        onOpenChange={vi.fn()}
        order={order}
        workstations={[
          { id: "ws-1", code: "SAW", name: "برش پنل", hourlyRate: 0, capacityMinutesPerDay: 480, status: "IDLE", location: null, createdAt: "" },
        ]}
        onOpenRouteCustomizer={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /تأیید و ارسال به کارگاه/ }));

    const alert = await screen.findByTestId("order-dfm-release-alert");
    expect(alert.textContent).toContain("UNVERIFIED_WORKSHOP_STANDARDS");
    expect(screen.queryByRole("button", { name: /باز کردن صفحه تأمین کسری/ })).toBeNull();
    expect(screen.getByTestId("release-open-studio-dfm-link").getAttribute("href")).toBe(
      "/admin/wood-industry/studio-preview?orderId=ord-dfm-warn&openDfm=1",
    );

    fireEvent.click(screen.getByTestId("release-ack-dfm-warnings"));
    fireEvent.click(screen.getByTestId("release-ack-and-retry-btn"));

    await waitFor(() => {
      expect(apiMocks.authorizeProductionRelease).toHaveBeenLastCalledWith(
        "ord-dfm-warn",
        expect.objectContaining({
          acknowledgeDfmWarnings: true,
        }),
      );
    });
  });

  it("shows DFM blocked alert with studio link and no acknowledge checkbox", async () => {
    apiMocks.authorizeProductionRelease.mockRejectedValueOnce(
      new ApiException(400, {
        error: "DFM_BLOCKED_FOR_PRODUCTION",
        message: "سفارش دارای خطای مهندسی مسدودکننده (DFM BLOCKED) است و قابل آزادسازی نیست.",
        issues: [
          {
            code: "THICKNESS_EXCEEDS_MAX",
            severity: "BLOCKED",
            message: "Cut thickness exceeds machine limit.",
            anchor: { field: "thicknessMm" },
          },
        ],
      }),
    );

    const order = makeOrder({
      id: "ord-dfm-block",
      intakeStage: "CONFIRMED",
      customRoute: ["SAW"],
    });
    renderWithClient(
      <OrderStageReleaseDialog
        open
        onOpenChange={vi.fn()}
        order={order}
        onOpenRouteCustomizer={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /تأیید و ارسال به کارگاه/ }));

    const alert = await screen.findByTestId("order-dfm-release-alert");
    expect(alert.getAttribute("data-dfm-kind")).toBe("BLOCKED");
    expect(screen.queryByTestId("release-ack-dfm-warnings")).toBeNull();
    expect(screen.getByTestId("release-open-studio-dfm-link").getAttribute("href")).toBe(
      "/admin/wood-industry/studio-preview?orderId=ord-dfm-block&openDfm=1",
    );
  });
});

describe("ProjectContractModal (contract-dialog.tsx)", () => {
  it("defaults totalAmount to order.salePrice (not 85000000) and displays depositRequired", async () => {
    apiMocks.getProjectContract.mockResolvedValue(null);

    renderWithClient(
      <ProjectContractModal
        open
        onOpenChange={vi.fn()}
        orderId="ord-c1"
        order={{
          id: "ord-c1",
          code: "WOOD-1405-0010",
          salePrice: 54000000,
          depositRequired: 18000000,
        }}
      />,
    );

    await waitFor(() => {
      const input = screen.getByLabelText("مبلغ کل قرارداد") as HTMLInputElement;
      expect(input.value).toBe("۵۴٬۰۰۰٬۰۰۰");
    });
    expect(screen.getByText(/بیعانه مقرر برای آزادسازی تولید/)).toBeTruthy();
    expect(screen.getByText("۱۸٬۰۰۰٬۰۰۰")).toBeTruthy();
  });

  it("displays releaseBlockedReason warning & toast after recordProjectPayment", async () => {
    apiMocks.getProjectContract.mockResolvedValue({
      id: "cnt-1",
      contractNumber: "CONT-1405-0001",
      productionOrderId: "ord-c2",
      totalAmount: 50000000,
      paidAmount: 0,
      discount: 0,
      tax: 0,
      warrantyMonths: 18,
      status: "ACTIVE",
      createdAt: "",
      updatedAt: "",
      remainingAmount: 50000000,
      productionOrder: {
        id: "ord-c2",
        code: "WOOD-1405-0011",
        salePrice: 50000000,
        depositRequired: 20000000,
      },
      milestones: [
        { id: "ms-1", contractId: "cnt-1", stepNumber: 1, title: "قسط اول", percentage: 40, amount: 20000000, paidAmount: 0, status: "PENDING" },
      ],
      payments: [],
    });

    renderWithClient(
      <ProjectContractModal open onOpenChange={vi.fn()} orderId="ord-c2" />,
    );

    await waitFor(() => {
      expect(screen.getByText(/بیعانه مقرر جهت آزادسازی خط تولید/)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /ثبت پرداخت \/ چک/ }));

    fireEvent.change(screen.getByLabelText("مبلغ واریزی"), { target: { value: "10000000" } });
    fireEvent.change(screen.getByLabelText("حساب بانکی مقصد"), { target: { value: "acc-1" } });

    fireEvent.click(screen.getByRole("button", { name: /تأیید و ثبت در سوابق/ }));

    await waitFor(() => {
      expect(apiMocks.recordProjectPayment).toHaveBeenCalled();
      expect(toastMock).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "پرداخت ثبت شد؛ خط تولید آزاد نشد",
          description: "برای آزادسازی خط تولید، حداقل بیعانه مقرر باید تسویه شود.",
          variant: "destructive",
        }),
      );
      expect(screen.getByRole("alert").textContent).toContain(
        "برای آزادسازی خط تولید، حداقل بیعانه مقرر باید تسویه شود.",
      );
    });
  });
});
