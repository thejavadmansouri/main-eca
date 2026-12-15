import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiMocks = vi.hoisted(() => ({
  getOrderCncReview: vi.fn(),
  approveOrderCncOps: vi.fn(),
  getShopfloorMatrix: vi.fn().mockResolvedValue({
    workstations: [
      {
        id: "ws-cnc",
        code: "CNC",
        name: "سی ان سی",
        sortOrder: 1,
        isActive: true,
        hourlyRate: 0,
        capacityMinutesPerDay: 480,
        status: "IDLE",
        location: null,
        createdAt: "",
      },
    ],
    totalActiveOrders: 0,
    matrix: [],
  }),
  getPendingReleaseOrders: vi.fn().mockResolvedValue([]),
  getWoodWorkstations: vi.fn().mockResolvedValue([]),
  getStationQueue: vi.fn().mockResolvedValue({ orders: [] }),
  getOffcuts: vi.fn().mockResolvedValue([]),
  getActiveWorkSessions: vi.fn().mockResolvedValue([]),
  confirmOrder: vi.fn(),
  updateOrderCustomRoute: vi.fn(),
  getComprehensiveProductionMatrix: vi.fn().mockResolvedValue([]),
  printWorkshopLabelDirect: vi.fn(),
}));

const toastMocks = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  user: {
    id: "user-admin",
    username: "admin",
    fullName: "مدیر فنی",
    role: "ADMIN" as string,
  },
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    ...apiMocks,
  };
});

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector?: (s: typeof authState) => unknown) =>
    typeof selector === "function" ? selector(authState) : authState,
}));

vi.mock("sonner", () => ({
  toast: toastMocks,
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import { CncApprovalDialog } from "./CncApprovalDialog";
import { SimpleWorkflowBoard } from "@/app/admin/wood-industry/_components/simple-workflow-board";
import { CncSheetQueue } from "@/components/wood/station-tablet/CncSheetQueue";
import { optimizeMultiMaterial } from "@/components/wood/test-blum/nesting-engine";

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return {
    client,
    ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>),
  };
}

const sampleReview = {
  items: [
    {
      cuttingItemId: "cut-1",
      partName: "درب کابینت شیاردار",
      pieceBarcodes: ["59C01K-001", "59C01K-002"],
      thicknessMm: 18,
      designSnapshot: {
        geometry: {
          widthMm: 400,
          heightMm: 700,
          unit: "mm",
          origin: "TOP_LEFT",
          axes: "X_RIGHT_Y_DOWN",
          primitives: [
            { id: "r1", kind: "rect", layer: "OUTLINE", role: "cut", x: 0, y: 0, w: 400, h: 700 },
          ],
        },
      },
      ops: [
        {
          opId: "op-groove",
          label: "شیار عمودی",
          type: "GROOVE",
          depthMm: 4.5,
          depthSource: "SOURCE_FILE",
          toolFamily: "V_BIT",
          machineProfileId: "",
          approvedBy: "",
          approvedAt: "",
        },
        {
          opId: "op-pocket",
          label: "پاکت دستگیره",
          type: "POCKET",
          depthMm: 0,
          depthSource: "UNSET",
          toolFamily: "END_MILL",
          machineProfileId: "m-1",
          approvedBy: "",
          approvedAt: "",
        },
      ],
      ready: false,
      blockers: ["عمق پاکت دستگیره تعیین نشده است"],
    },
  ],
  machines: [
    { id: "m-1", name: "CNC 3-Axis", code: "CNC-01" },
    { id: "m-2", name: "CNC Nesting", code: "CNC-02" },
  ],
  cncPendingApprovalCount: 1,
};

afterEach(() => {
  cleanup();
});

describe("CncApprovalDialog & CNC approval integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.user = {
      id: "user-admin",
      username: "admin",
      fullName: "مدیر فنی",
      role: "ADMIN",
    };
    apiMocks.getOrderCncReview.mockResolvedValue(sampleReview);
  });

  it("prefills SOURCE_FILE depth, sends exact payload without approvedBy, and shows blockers if still unready", async () => {
    apiMocks.approveOrderCncOps.mockResolvedValueOnce({
      items: [
        {
          cuttingItemId: "cut-1",
          ready: false,
          blockers: ["دستگاه برای شیار عمودی معتبر نیست"],
        },
      ],
      cncPendingApprovalCount: 1,
    });

    const onOpenChange = vi.fn();
    renderWithClient(
      <CncApprovalDialog
        open
        onOpenChange={onOpenChange}
        orderId="ord-1"
        orderCode="WOOD-1405-001"
      />,
    );

    const depthGroove = (await screen.findByLabelText(/عمق برش \(mm\) — شیار عمودی/)) as HTMLInputElement;
    const depthPocket = screen.getByLabelText(/عمق برش \(mm\) — پاکت دستگیره/) as HTMLInputElement;
    const toolGroove = screen.getByLabelText(/خانواده ابزار — شیار عمودی/) as HTMLInputElement;
    const machineGroove = screen.getByLabelText(/دستگاه CNC — شیار عمودی/) as HTMLSelectElement;

    expect(depthGroove.value).toBe("4.5");
    expect(depthPocket.value).toBe("");
    expect(toolGroove.value).toBe("V_BIT");
    expect(screen.getByText("59C01K-001")).toBeTruthy();
    expect(screen.getByText("59C01K-002")).toBeTruthy();
    expect(screen.getByRole("img", { name: "پیش‌نمایش درب کابینت شیاردار" })).toBeTruthy();

    fireEvent.change(depthPocket, { target: { value: "12" } });
    fireEvent.change(machineGroove, { target: { value: "m-2" } });
    fireEvent.change(toolGroove, { target: { value: "BALL_NOSE" } });

    fireEvent.click(screen.getByRole("button", { name: /تأیید فنی/ }));

    await waitFor(() => {
      expect(apiMocks.approveOrderCncOps).toHaveBeenCalledTimes(1);
    });

    const [calledOrderId, calledBody] = apiMocks.approveOrderCncOps.mock.calls[0];
    expect(calledOrderId).toBe("ord-1");
    expect(calledBody).toEqual({
      items: [
        {
          cuttingItemId: "cut-1",
          ops: [
            {
              opId: "op-groove",
              depthMm: 4.5,
              toolFamily: "BALL_NOSE",
              machineProfileId: "m-2",
            },
            {
              opId: "op-pocket",
              depthMm: 12,
              toolFamily: "END_MILL",
              machineProfileId: "m-1",
            },
          ],
        },
      ],
    });
    expect("approvedBy" in calledBody).toBe(false);
    expect("approvedBy" in calledBody.items[0].ops[0]).toBe(false);

    expect(await screen.findByText("دستگاه برای شیار عمودی معتبر نیست")).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("allows MANAGER to submit and closes dialog when ready", async () => {
    authState.user.role = "MANAGER";
    apiMocks.approveOrderCncOps.mockResolvedValueOnce({
      items: [{ cuttingItemId: "cut-1", ready: true, blockers: [] }],
      cncPendingApprovalCount: 0,
    });

    const onOpenChange = vi.fn();
    renderWithClient(
      <CncApprovalDialog open onOpenChange={onOpenChange} orderId="ord-1" />,
    );

    const depthPocket = (await screen.findByLabelText(/عمق برش \(mm\) — پاکت دستگیره/)) as HTMLInputElement;
    fireEvent.change(depthPocket, { target: { value: "8" } });

    fireEvent.click(screen.getByRole("button", { name: /تأیید فنی/ }));

    await waitFor(() => {
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
    expect(toastMocks.success).toHaveBeenCalled();
  });

  it("renders read-only view with منتظر تأیید مسئول فنی for STAFF", async () => {
    authState.user.role = "STAFF";
    renderWithClient(
      <CncApprovalDialog open onOpenChange={vi.fn()} orderId="ord-1" />,
    );

    expect(await screen.findByText(/منتظر تأیید مسئول فنی/)).toBeTruthy();
    const depthGroove = (await screen.findByLabelText(/عمق برش \(mm\) — شیار عمودی/)) as HTMLInputElement;
    const machineGroove = screen.getByLabelText(/دستگاه CNC — شیار عمودی/) as HTMLSelectElement;
    expect(depthGroove.disabled).toBe(true);
    expect(machineGroove.disabled).toBe(true);
    expect(screen.queryByRole("button", { name: /^تأیید فنی$/ })).toBeNull();
  });

  it("shows CNC badge and button on SimpleWorkflowBoard for both pending-release and active order cards", async () => {
    apiMocks.getPendingReleaseOrders.mockResolvedValueOnce([
      {
        id: "ord-pending",
        code: "WOOD-P1",
        customerName: "مشتری منتظر",
        projectTitle: "پروژه منتظر",
        currentStage: "SAW",
        progressPercent: 0,
        status: "DRAFT",
        intakeStage: "CONFIRMED",
        customRoute: ["SAW", "CNC"],
        cncPendingApprovalCount: 2,
        createdAt: "2026-01-01T00:00:00Z",
      },
    ]);
    apiMocks.getShopfloorMatrix.mockResolvedValueOnce({
      workstations: [
        {
          id: "ws-cnc",
          code: "CNC",
          name: "سی ان سی",
          sortOrder: 1,
          isActive: true,
          hourlyRate: 0,
          capacityMinutesPerDay: 480,
          status: "IDLE",
          location: null,
          createdAt: "",
        },
      ],
      totalActiveOrders: 1,
      matrix: [
        {
          orderId: "ord-active",
          orderCode: "WOOD-A1",
          customerName: "مشتری فعال",
          projectTitle: "پروژه فعال",
          progressPercent: 40,
          currentStage: "CNC",
          priority: 1,
          totalParts: 5,
          cncPendingApprovalCount: 3,
          stationStatuses: [
            {
              stationCode: "CNC",
              stationName: "سی ان سی",
              inRoute: true,
              isCurrent: true,
              isCompleted: false,
              isPending: false,
            },
          ],
        },
      ],
    });

    renderWithClient(<SimpleWorkflowBoard onOpenDossier={vi.fn()} />);

    expect(await screen.findByText(/تأیید فنی CNC: ۲/)).toBeTruthy();
    expect(screen.getByText(/تأیید فنی CNC: ۳/)).toBeTruthy();

    const buttons = screen.getAllByRole("button", { name: /تأیید فنی CNC/ });
    expect(buttons.length).toBe(2);

    fireEvent.click(buttons[1]);
    await waitFor(() => {
      expect(apiMocks.getOrderCncReview).toHaveBeenCalledWith("ord-active");
    });
  });

  it("shows CNC approval action in CncSheetQueue review bucket when items need approval", () => {
    const onOpenCncApproval = vi.fn();
    render(
      <CncSheetQueue
        pieces={[
          {
            id: "p-1",
            name: "درب CNC",
            barcode: "59C01K-010",
            width: 400,
            height: 700,
            thickness: 18,
            snapshot: null,
          },
        ]}
        completed={{}}
        inspect={vi.fn()}
        cncPendingApprovalCount={2}
        onOpenCncApproval={onOpenCncApproval}
      />,
    );

    const openBtn = screen.getByRole("button", { name: /باز کردن تأیید فنی CNC/ });
    fireEvent.click(openBtn);
    expect(onOpenCncApproval).toHaveBeenCalledTimes(1);
  });

  it("uses pieceBarcodes and pieceStatuses.pieceBarcode in nesting-engine before falling back", () => {
    const res = optimizeMultiMaterial(
      [
        {
          id: "row-1",
          name: "درب",
          width: 400,
          height: 700,
          count: 2,
          thickness: 16,
          materialId: "white_16",
          barcode: "LEGACY",
          pieceBarcodes: ["59C01K-011", "59C01K-012"],
        },
        {
          id: "row-2",
          name: "دیواره",
          width: 400,
          height: 700,
          count: 1,
          thickness: 16,
          materialId: "white_16",
          barcode: "LEGACY2",
          pieceStatuses: [{ index: 1, pieceBarcode: "59C01K-013" }],
        },
        {
          id: "row-3",
          name: "طبقه",
          width: 300,
          height: 500,
          count: 1,
          thickness: 16,
          materialId: "white_16",
          barcode: "600",
        },
      ],
      { deductPvc: false, rotationMode: "lock" },
    );

    const placed = res.groups.flatMap((g) => g.sheets.flatMap((s) => s.parts));
    const barcodes = placed.map((p) => p.barcode);
    expect(barcodes).toContain("59C01K-011");
    expect(barcodes).toContain("59C01K-012");
    expect(barcodes).toContain("59C01K-013");
    expect(barcodes).toContain("600-1");
  });

  it("shows helper notice with workstations link when machines list is empty and omits machineProfileId on submit", async () => {
    apiMocks.getOrderCncReview.mockResolvedValueOnce({
      ...sampleReview,
      machines: [],
      items: [
        {
          ...sampleReview.items[0],
          ops: [
            {
              ...sampleReview.items[0].ops[0],
              machineProfileId: "",
            },
          ],
        },
      ],
    });
    apiMocks.approveOrderCncOps.mockResolvedValueOnce({
      items: [{ cuttingItemId: "cut-1", ready: true, blockers: [] }],
      cncPendingApprovalCount: 0,
    });

    const onOpenChange = vi.fn();
    renderWithClient(
      <CncApprovalDialog open onOpenChange={onOpenChange} orderId="ord-1" />,
    );

    const notice = await screen.findByTestId("cnc-no-machines-notice");
    expect(notice.textContent).toContain(
      "هنوز دستگاه CNC تعریف نشده؛ تأیید بدون انتخاب دستگاه ثبت می‌شود",
    );
    const link = within(notice).getByRole("link", { name: "تعریف دستگاه در ایستگاه‌ها" });
    expect(link.getAttribute("href")).toBe("/admin/wood-industry?tab=workstations");

    fireEvent.click(screen.getByRole("button", { name: /تأیید فنی/ }));

    await waitFor(() => {
      expect(apiMocks.approveOrderCncOps).toHaveBeenCalledTimes(1);
    });

    const [, body] = apiMocks.approveOrderCncOps.mock.calls[0];
    expect(body).toEqual({
      items: [
        {
          cuttingItemId: "cut-1",
          ops: [
            {
              opId: "op-groove",
              depthMm: 4.5,
              toolFamily: "V_BIT",
            },
          ],
        },
      ],
    });
    expect("machineProfileId" in body.items[0].ops[0]).toBe(false);
    await waitFor(() => {
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  it("displays exact backend error message when CNC approval fails", async () => {
    apiMocks.approveOrderCncOps.mockRejectedValueOnce(
      new Error("پیش از آزادسازی تولید، تأیید فنی عملیات CNC الزامی است"),
    );

    renderWithClient(
      <CncApprovalDialog open onOpenChange={vi.fn()} orderId="ord-1" />,
    );

    const depthPocket = (await screen.findByLabelText(/عمق برش \(mm\) — پاکت دستگیره/)) as HTMLInputElement;
    fireEvent.change(depthPocket, { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: /تأیید فنی/ }));

    expect(
      await screen.findByText("پیش از آزادسازی تولید، تأیید فنی عملیات CNC الزامی است"),
    ).toBeTruthy();
    expect(toastMocks.error).toHaveBeenCalledWith(
      "پیش از آزادسازی تولید، تأیید فنی عملیات CNC الزامی است",
    );
  });

  it("submits without depthMm/toolFamily when empty (operator-defined) and blocks only invalid explicit depthMm", async () => {
    apiMocks.getOrderCncReview.mockResolvedValue({
      ...sampleReview,
      items: [
        {
          ...sampleReview.items[0],
          ops: [
            {
              ...sampleReview.items[0].ops[1],
              depthMm: 0,
              depthSource: "UNSET",
              toolFamily: "",
              machineProfileId: "m-1",
            },
          ],
        },
      ],
    });
    apiMocks.approveOrderCncOps.mockResolvedValueOnce({
      items: [{ cuttingItemId: "cut-1", ready: true, blockers: [] }],
      cncPendingApprovalCount: 0,
    });

    const onOpenChange = vi.fn();
    renderWithClient(
      <CncApprovalDialog open onOpenChange={onOpenChange} orderId="ord-1" />,
    );

    const depthPocket = (await screen.findByLabelText(/عمق برش \(mm\) — پاکت دستگیره/)) as HTMLInputElement;

    // 1. Entering 0 shows Persian inline error and blocks submit
    fireEvent.change(depthPocket, { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: /تأیید فنی/ }));
    expect(apiMocks.approveOrderCncOps).not.toHaveBeenCalled();
    expect(await screen.findByText("عمق برش باید بزرگ‌تر از صفر باشد.")).toBeTruthy();

    // 2. Entering depth >= thicknessMm (18mm) shows Persian inline error and blocks submit
    fireEvent.change(depthPocket, { target: { value: "18" } });
    fireEvent.click(screen.getByRole("button", { name: /تأیید فنی/ }));
    expect(apiMocks.approveOrderCncOps).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/عمق برش باید کمتر از ضخامت قطعه/),
    ).toBeTruthy();

    // 3. Clearing depthMm and leaving toolFamily empty submits with machineProfileId only
    fireEvent.change(depthPocket, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /تأیید فنی/ }));

    await waitFor(() => {
      expect(apiMocks.approveOrderCncOps).toHaveBeenCalledTimes(1);
    });
    const [, body] = apiMocks.approveOrderCncOps.mock.calls[0];
    expect(body).toEqual({
      items: [
        {
          cuttingItemId: "cut-1",
          ops: [
            {
              opId: "op-pocket",
              machineProfileId: "m-1",
            },
          ],
        },
      ],
    });
    expect("depthMm" in body.items[0].ops[0]).toBe(false);
    expect("toolFamily" in body.items[0].ops[0]).toBe(false);
    await waitFor(() => {
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  it("normalizes Persian digits in depthMm before submitting", async () => {
    apiMocks.approveOrderCncOps.mockResolvedValueOnce({
      items: [{ cuttingItemId: "cut-1", ready: true, blockers: [] }],
      cncPendingApprovalCount: 0,
    });

    const onOpenChange = vi.fn();
    renderWithClient(
      <CncApprovalDialog open onOpenChange={onOpenChange} orderId="ord-1" />,
    );

    const depthGroove = (await screen.findByLabelText(/عمق برش \(mm\) — شیار عمودی/)) as HTMLInputElement;
    const depthPocket = screen.getByLabelText(/عمق برش \(mm\) — پاکت دستگیره/) as HTMLInputElement;

    fireEvent.change(depthGroove, { target: { value: "۴٫۵" } });
    fireEvent.change(depthPocket, { target: { value: "۶" } });
    expect(depthGroove.value).toBe("4.5");
    expect(depthPocket.value).toBe("6");

    fireEvent.click(screen.getByRole("button", { name: /تأیید فنی/ }));

    await waitFor(() => {
      expect(apiMocks.approveOrderCncOps).toHaveBeenCalledTimes(1);
    });
    const [, body] = apiMocks.approveOrderCncOps.mock.calls[0];
    expect(body.items[0].ops[0].depthMm).toBe(4.5);
    expect(body.items[0].ops[1].depthMm).toBe(6);
  });

  it("prefills SUGGESTED depth, keeps UNSET blank, and fills toolFamily from preset chips", async () => {
    apiMocks.getOrderCncReview.mockResolvedValueOnce({
      ...sampleReview,
      items: [
        {
          ...sampleReview.items[0],
          ops: [
            {
              ...sampleReview.items[0].ops[0],
              depthMm: 5.5,
              depthSource: "SUGGESTED",
              toolFamily: "",
            },
            {
              ...sampleReview.items[0].ops[1],
              depthMm: 4,
              depthSource: "UNSET",
              toolFamily: "END_MILL",
            },
          ],
        },
      ],
    });

    renderWithClient(
      <CncApprovalDialog open onOpenChange={vi.fn()} orderId="ord-1" />,
    );

    const depthGroove = (await screen.findByLabelText(/عمق برش \(mm\) — شیار عمودی/)) as HTMLInputElement;
    const depthPocket = screen.getByLabelText(/عمق برش \(mm\) — پاکت دستگیره/) as HTMLInputElement;
    const toolGroove = screen.getByLabelText(/خانواده ابزار — شیار عمودی/) as HTMLInputElement;

    expect(depthGroove.value).toBe("5.5");
    expect(depthPocket.value).toBe("");
    expect(screen.getByText("پیشنهاد طراح")).toBeTruthy();

    const opCard = screen.getByTestId("cnc-op-cut-1-op-groove");
    fireEvent.click(within(opCard).getByRole("button", { name: "V-Bit" }));
    expect(toolGroove.value).toBe("V_BIT");
  });

  it("auto-selects single CNC machine/workstation when machines has length 1, shows operatorName, and submits", async () => {
    apiMocks.getOrderCncReview.mockResolvedValueOnce({
      ...sampleReview,
      machines: [
        {
          id: "ws-cnc-only",
          name: "سی ان سی",
          code: "CNC",
          source: "WORKSTATION",
          operatorName: "اپراتور CNC",
        },
      ],
      items: [
        {
          ...sampleReview.items[0],
          ops: [
            {
              ...sampleReview.items[0].ops[0],
              machineProfileId: "",
            },
          ],
        },
      ],
    });
    apiMocks.approveOrderCncOps.mockResolvedValueOnce({
      items: [{ cuttingItemId: "cut-1", ready: true, blockers: [] }],
      cncPendingApprovalCount: 0,
    });

    renderWithClient(
      <CncApprovalDialog open onOpenChange={vi.fn()} orderId="ord-1" />,
    );

    const machineSelect = (await screen.findByLabelText(/دستگاه CNC — شیار عمودی/)) as HTMLSelectElement;
    expect(machineSelect.value).toBe("ws-cnc-only");
    expect(screen.getByText("اپراتور: اپراتور CNC")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /تأیید فنی/ }));
    await waitFor(() => {
      expect(apiMocks.approveOrderCncOps).toHaveBeenCalledTimes(1);
    });
    const [, body] = apiMocks.approveOrderCncOps.mock.calls[0];
    expect(body.items[0].ops[0].machineProfileId).toBe("ws-cnc-only");
  });
});
