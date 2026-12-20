import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const designModeMock = vi.hoisted(() => ({
  mode: "proposed" as "classic" | "proposed",
}));

vi.mock("@/components/design-preview/use-kardo-design-mode", () => ({
  useKardoDesignMode: () => designModeMock.mode,
}));

vi.mock("@/components/wood/mobile-barcode-camera-dialog", () => ({
  MobileBarcodeCameraDialog: ({
    open,
    onOpenChange,
    onScan,
  }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onScan: (barcode: string) => void;
  }) =>
    open ? (
      <div data-testid="mock-camera-dialog">
        <button
          type="button"
          onClick={() => {
            onScan("59C01K-CAM-01");
            onOpenChange(false);
          }}
        >
          شبیه‌سازی اسکن دوربین
        </button>
      </div>
    ) : null,
}));

vi.mock("@/components/wood/stage-photo-upload-dialog", () => ({
  StagePhotoUploadDialog: () => null,
}));

vi.mock("@/components/wood/station-tablet/StationHistoryPanel", () => ({
  StationHistoryPanel: () => <div data-testid="mock-station-history-panel" />,
}));

vi.mock("./_components/station-tools-strip", () => ({
  StationToolsStrip: () => <div data-testid="mock-station-tools-strip" />,
}));

import ShopFloorScanPage from "./page";
import { StationTabletView } from "@/components/wood/station-tablet/StationTabletView";
import { KioskOperatorSwitchBar } from "@/components/wood/station-tablet/KioskOperatorSwitchBar";
import { useAuthStore } from "@/lib/auth-store";
import * as kioskStoreModule from "@/lib/kiosk-operator-store";
import { useKioskOperatorStore } from "@/lib/kiosk-operator-store";
import { apiFetch, processShopFloorScan } from "@/lib/api";

const originalFetch = globalThis.fetch;

type CapturedRequest = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: any;
};

let capturedRequests: CapturedRequest[] = [];
let scanPostHandler:
  | ((req: CapturedRequest) => Promise<Response> | Response)
  | null = null;
let mockScanLogs: any[] = [];
let mockKioskOperators: any[] = [];
let mockVerifyPinHandler: ((body: any) => any) | null = null;

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeOperator(overrides: Partial<kioskStoreModule.ActiveKioskOperator> = {}) {
  return {
    employeeId: "emp-reza",
    linkedUserId: "u-reza",
    personnelCode: "1001",
    fullName: "رضا احمدی",
    jobTitle: "اپراتور برش",
    departmentId: "dep-1",
    departmentName: "برش",
    avatarAssetId: null,
    ...overrides,
  };
}

function makeStationUser(overrides: Record<string, any> = {}) {
  return {
    id: "station-saw-1",
    username: "station_saw",
    fullName: "تبلت ایستگاه برش",
    role: "ADMIN",
    ...overrides,
  };
}

function installFetchMock() {
  capturedRequests = [];
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = String(init?.method ?? "GET").toUpperCase();
    const rawHeaders = (init?.headers ?? {}) as Record<string, string>;
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawHeaders)) {
      headers[k] = String(v);
    }
    let body: any = undefined;
    if (typeof init?.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    const req: CapturedRequest = { url, method, headers, body };
    capturedRequests.push(req);

    if (url.includes("/wood-industry/scans/recent")) {
      return jsonResponse(mockScanLogs);
    }
    if (url.includes("/wood-industry/workstations")) {
      return jsonResponse([
        {
          id: "ws-saw",
          code: "SAW",
          name: "برش",
          isActive: true,
          queuedOrdersCount: 1,
          queuedPartsCount: 2,
          machines: [],
        },
        {
          id: "ws-edge",
          code: "EDGE",
          name: "نوار لبه",
          isActive: true,
          queuedOrdersCount: 0,
          queuedPartsCount: 0,
          machines: [],
        },
      ]);
    }
    if (url.includes("/wood-industry/stations/") && url.includes("/queue")) {
      return jsonResponse({
        orders: [
          {
            id: "ord-1",
            code: "WOOD-1405-5901",
            shortCode: "59C01K",
            customerName: "مشتری نمونه",
            projectTitle: "پروژه تست",
            isPaused: false,
            currentStage: "SAW",
            customRoute: ["SAW", "EDGE", "QC_PACK"],
            cuttingListItems: [
              {
                id: "part-1",
                productionOrderId: "ord-1",
                partName: "دیواره چپ",
                materialType: "MDF سفید ۱۶ میل",
                lengthMm: 720,
                widthMm: 560,
                thicknessMm: 16,
                quantity: 1,
                grainDirection: "NONE",
                edgeL1: "2mm سفید",
                barcode: "59C01K-001",
                pieceStatuses: [{ index: 1, pieceBarcode: "59C01K-001" }],
                status: "PENDING",
                createdAt: "2026-01-01T00:00:00Z",
              },
            ],
          },
        ],
      });
    }
    if (url.includes("/wood-industry/offcuts")) {
      return jsonResponse([]);
    }
    if (url.includes("/offcut-suggestions")) {
      return jsonResponse({
        readOnly: true,
        orderId: "ord-1",
        orderCode: "WOOD-1405-5901",
        generatedAt: "2026-01-01T00:00:00Z",
        clearanceMm: 10,
        suggestions: [],
        unmatched: [],
        summary: {
          suggestionsCount: 0,
          unmatchedCount: 0,
          uniqueOffcutsCount: 0,
          totalPotentialSaving: 0,
        },
      });
    }
    if (url.includes("/station-batch-review")) {
      return jsonResponse({ review: null });
    }
    if (url.includes("/work-sessions/active")) {
      return jsonResponse([]);
    }
    if (url.includes("/cnc-review")) {
      return jsonResponse({ items: [], machines: [], cncPendingApprovalCount: 0 });
    }
    if (url.includes("/users/options")) {
      return jsonResponse([]);
    }
    if (url.includes("/auth/kiosk/operators")) {
      return jsonResponse(mockKioskOperators);
    }
    if (url.includes("/auth/kiosk/verify-pin")) {
      if (mockVerifyPinHandler) {
        return jsonResponse(mockVerifyPinHandler(body));
      }
      return jsonResponse({
        operatorToken: "kiosk-jwt-default",
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        operator: makeOperator(),
      });
    }
    if (url.endsWith("/wood-industry/scan") && method === "POST") {
      if (scanPostHandler) {
        return await scanPostHandler(req);
      }
      return jsonResponse({
        type: "CUTTING_PART",
        message: `اسکن با نام ${body?.operatorName ?? ""} ثبت شد.`,
        orderCode: "59C01K",
        isSuccess: true,
        part: {
          id: "part-1",
          partName: "دیواره چپ",
          lengthMm: 720,
          widthMm: 560,
          thicknessMm: 16,
          pieceBarcode: body?.barcode,
        },
      });
    }
    return jsonResponse({});
  }) as any;
}

function getScanPostRequests() {
  return capturedRequests.filter(
    (r) => r.url.endsWith("/wood-industry/scan") && r.method === "POST",
  );
}

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function setupMatchMediaMock() {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe("05.04-F07 ShopFloorScanPage real identity & kiosk operator binding", () => {
  beforeEach(() => {
    setupMatchMediaMock();
    designModeMock.mode = "proposed";
    mockScanLogs = [];
    mockKioskOperators = [];
    mockVerifyPinHandler = null;
    scanPostHandler = null;
    useKioskOperatorStore.getState().clear();
    useAuthStore.getState().logout();
    installFetchMock();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    useKioskOperatorStore.getState().clear();
    useAuthStore.getState().logout();
  });

  it.each(["proposed", "classic"] as const)(
    "05.04-F07 T01 [%s]: removes hardcoded 'اپراتور خط ۱' & free-text input and renders real KioskOperatorSwitchBar",
    async (mode) => {
      designModeMock.mode = mode;
      useAuthStore
        .getState()
        .setAuth("station-jwt-1", makeStationUser({ fullName: "سرپرست ایستگاه" }) as any);

      renderWithQuery(<ShopFloorScanPage />);

      const switchBtn = await screen.findByTestId("kiosk-operator-switch-btn");
      expect(switchBtn.textContent).toContain("سرپرست ایستگاه");
      expect(screen.queryByDisplayValue("اپراتور خط ۱")).toBeNull();
      expect(screen.queryByText("اپراتور خط ۱")).toBeNull();
      expect(screen.queryByLabelText("نام اپراتور")).toBeNull();
    },
  );

  it.each(["proposed", "classic"] as const)(
    "05.04-F07 T02 [%s]: never sends hardcoded 'اپراتور خط ۱' or 'اپراتور کارگاه' on manual or camera scan",
    async (mode) => {
      designModeMock.mode = mode;
      useAuthStore
        .getState()
        .setAuth("station-jwt-1", makeStationUser({ fullName: "حسین کریمی" }) as any);

      renderWithQuery(<ShopFloorScanPage />);

      const barcodeInput = await screen.findByLabelText("بارکد قطعه یا سفارش");
      fireEvent.change(barcodeInput, { target: { value: "59C01K-001" } });
      fireEvent.click(screen.getByRole("button", { name: /تأیید اسکن دستی/ }));

      await waitFor(() => expect(getScanPostRequests()).toHaveLength(1));

      fireEvent.click(screen.getByRole("button", { name: /اسکن با دوربین/ }));
      fireEvent.click(await screen.findByRole("button", { name: "شبیه‌سازی اسکن دوربین" }));

      await waitFor(() => expect(getScanPostRequests()).toHaveLength(2));

      for (const req of getScanPostRequests()) {
        expect(req.body.operatorName).toBe("حسین کریمی");
        expect(req.body.operatorName).not.toBe("اپراتور خط ۱");
        expect(req.body.operatorName).not.toBe("اپراتور کارگاه");
      }
    },
  );

  it.each([
    { mode: "proposed" as const, channel: "manual" as const },
    { mode: "proposed" as const, channel: "camera" as const },
    { mode: "classic" as const, channel: "manual" as const },
    { mode: "classic" as const, channel: "camera" as const },
  ])(
    "05.04-F07 T03 [$mode / $channel]: unified submitBarcodeScan sends active resolved identity",
    async ({ mode, channel }) => {
      designModeMock.mode = mode;
      useAuthStore
        .getState()
        .setAuth("station-jwt-1", makeStationUser({ fullName: "تبلت برش" }) as any);
      useKioskOperatorStore.getState().setOperatorSession({
        stationUserId: "station-saw-1",
        operatorToken: "kiosk-tok-1",
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        operator: makeOperator({ fullName: "علی رضایی", personnelCode: "1002" }),
      });

      renderWithQuery(<ShopFloorScanPage />);
      await screen.findByTestId("kiosk-operator-switch-btn");

      if (channel === "manual") {
        const barcodeInput = screen.getByLabelText("بارکد قطعه یا سفارش");
        fireEvent.change(barcodeInput, { target: { value: "59C01K-MAN-01" } });
        fireEvent.click(screen.getByRole("button", { name: /تأیید اسکن دستی/ }));
      } else {
        fireEvent.click(screen.getByRole("button", { name: /اسکن با دوربین/ }));
        fireEvent.click(await screen.findByRole("button", { name: "شبیه‌سازی اسکن دوربین" }));
      }

      await waitFor(() => expect(getScanPostRequests()).toHaveLength(1));
      const req = getScanPostRequests()[0];
      expect(req.body).toEqual({
        barcode: channel === "manual" ? "59C01K-MAN-01" : "59C01K-CAM-01",
        stationCode: "SAW",
        operatorName: "علی رضایی",
      });
    },
  );

  it.each(["proposed", "classic"] as const)(
    "05.04-F07 T04 [%s]: displays role='alert' banner and blocks manual & camera scan when operator identity is missing or expired",
    async (mode) => {
      designModeMock.mode = mode;
      // حالت ۱: نبود هویت معتبر
      useAuthStore.getState().setAuth("station-jwt-1", {
        id: "station-saw-1",
        username: "   ",
        fullName: "",
        role: "STAFF",
      } as any);

      const { unmount } = renderWithQuery(<ShopFloorScanPage />);
      const alertBanner = await screen.findByRole("alert");
      expect(alertBanner.textContent?.length).toBeGreaterThan(10);

      const barcodeInput = screen.getByLabelText("بارکد قطعه یا سفارش");
      fireEvent.change(barcodeInput, { target: { value: "59C01K-BLOCKED" } });
      fireEvent.click(screen.getByRole("button", { name: /تأیید اسکن دستی/ }));

      fireEvent.click(screen.getByRole("button", { name: /اسکن با دوربین/ }));
      fireEvent.click(await screen.findByRole("button", { name: "شبیه‌سازی اسکن دوربین" }));

      expect(getScanPostRequests()).toHaveLength(0);
      unmount();

      // حالت ۲: انقضای لحظه‌ای توکن کیوسک پیش از اسکن
      useAuthStore
        .getState()
        .setAuth("station-jwt-1", makeStationUser({ fullName: "تبلت کارگاه" }) as any);
      useKioskOperatorStore.getState().setOperatorSession({
        stationUserId: "station-saw-1",
        operatorToken: "kiosk-tok-exp",
        expiresAt: new Date(Date.now() - 10_000).toISOString(),
        operator: makeOperator({ fullName: "مهدی نوری" }),
      });

      renderWithQuery(<ShopFloorScanPage />);
      const expiredBanner = await screen.findByRole("alert");
      expect(expiredBanner.textContent).toContain("پایان");

      fireEvent.change(screen.getByLabelText("بارکد قطعه یا سفارش"), {
        target: { value: "59C01K-EXP" },
      });
      fireEvent.click(screen.getByRole("button", { name: /تأیید اسکن دستی/ }));
      expect(getScanPostRequests()).toHaveLength(0);
      expect(useKioskOperatorStore.getState().expiredOperator?.fullName).toBe("مهدی نوری");
    },
  );

  it("05.04-F07 T06: uses authenticated user's fullName or username fallback when no kiosk operator is active", async () => {
    useAuthStore.getState().setAuth("station-jwt-1", {
      id: "u-staff-1",
      username: "ahmad_saw",
      fullName: "",
      role: "STAFF",
    } as any);

    renderWithQuery(<ShopFloorScanPage />);
    const switchBtn = await screen.findByTestId("kiosk-operator-switch-btn");
    expect(switchBtn.textContent).toContain("ahmad_saw");

    fireEvent.change(screen.getByLabelText("بارکد قطعه یا سفارش"), {
      target: { value: "59C01K-006" },
    });
    fireEvent.click(screen.getByRole("button", { name: /تأیید اسکن دستی/ }));

    await waitFor(() => expect(getScanPostRequests()).toHaveLength(1));
    expect(getScanPostRequests()[0].body.operatorName).toBe("ahmad_saw");
  });

  it("05.04-F07 T07: kiosk operator takes precedence over logged-in station user", async () => {
    useAuthStore
      .getState()
      .setAuth("station-jwt-1", makeStationUser({ fullName: "تبلت مشترک خط برش" }) as any);
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-saw-1",
      operatorToken: "kiosk-tok-7",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      operator: makeOperator({ fullName: "سعید محمدی", personnelCode: "204" }),
    });

    renderWithQuery(<ShopFloorScanPage />);
    const switchBtn = await screen.findByTestId("kiosk-operator-switch-btn");
    expect(switchBtn.textContent).toContain("سعید محمدی");

    fireEvent.change(screen.getByLabelText("بارکد قطعه یا سفارش"), {
      target: { value: "59C01K-007" },
    });
    fireEvent.click(screen.getByRole("button", { name: /تأیید اسکن دستی/ }));

    await waitFor(() => expect(getScanPostRequests()).toHaveLength(1));
    expect(getScanPostRequests()[0].body.operatorName).toBe("سعید محمدی");
    expect(getScanPostRequests()[0].body.operatorName).not.toBe("تبلت مشترک خط برش");
  });

  it("05.04-F07 T08: ignores kiosk operator belonging to a different stationUserId", async () => {
    useAuthStore
      .getState()
      .setAuth("station-jwt-B", makeStationUser({ id: "station-B", fullName: "ایستگاه B" }) as any);
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-A",
      operatorToken: "kiosk-tok-A",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      operator: makeOperator({ fullName: "اپراتور ایستگاه A" }),
    });

    renderWithQuery(<ShopFloorScanPage />);
    const switchBtn = await screen.findByTestId("kiosk-operator-switch-btn");
    expect(switchBtn.textContent).toContain("ایستگاه B");
    expect(switchBtn.textContent).not.toContain("اپراتور ایستگاه A");

    fireEvent.change(screen.getByLabelText("بارکد قطعه یا سفارش"), {
      target: { value: "59C01K-008" },
    });
    fireEvent.click(screen.getByRole("button", { name: /تأیید اسکن دستی/ }));

    await waitFor(() => expect(getScanPostRequests()).toHaveLength(1));
    expect(getScanPostRequests()[0].body.operatorName).toBe("ایستگاه B");
  });

  it("05.04-F07 T09: resolveWorkshopOperatorIdentity supports linkedUserId=null, empty fullName with personnelCode, and never falls back when both are empty", () => {
    const resolveFn = (kioskStoreModule as any).resolveWorkshopOperatorIdentity as
      | ((args: any) => any)
      | undefined;
    expect(typeof resolveFn).toBe("function");
    expect(typeof (kioskStoreModule as any).KIOSK_EXPIRED_OPERATOR_MESSAGE).toBe("string");
    expect(typeof (kioskStoreModule as any).MISSING_OPERATOR_IDENTITY_MESSAGE).toBe("string");

    const stationUser = makeStationUser({ id: "station-saw-1", fullName: "تبلت برش" });
    const now = Date.now();

    // ۱. اپراتور بدون linkedUserId با نام کامل
    const res1 = resolveFn!({
      user: stationUser,
      nowMs: now,
      kioskState: {
        stationUserId: "station-saw-1",
        operatorToken: "tok-1",
        expiresAt: new Date(now + 60_000).toISOString(),
        operator: makeOperator({ linkedUserId: null, fullName: "جواد حسینی", personnelCode: "301" }),
        expiredOperator: null,
      },
    });
    expect(res1).toMatchObject({ status: "valid", source: "kiosk", name: "جواد حسینی" });

    // ۲. نام خالی با personnelCode معتبر
    const res2 = resolveFn!({
      user: stationUser,
      nowMs: now,
      kioskState: {
        stationUserId: "station-saw-1",
        operatorToken: "tok-2",
        expiresAt: new Date(now + 60_000).toISOString(),
        operator: makeOperator({ linkedUserId: null, fullName: "   ", personnelCode: "OP-402" }),
        expiredOperator: null,
      },
    });
    expect(res2).toMatchObject({ status: "valid", source: "kiosk", name: "OP-402" });

    // ۳. نام و کد پرسنلی هر دو خالی -> missing (هرگز fallback به حساب ایستگاه نکند)
    const res3 = resolveFn!({
      user: stationUser,
      nowMs: now,
      kioskState: {
        stationUserId: "station-saw-1",
        operatorToken: "tok-3",
        expiresAt: new Date(now + 60_000).toISOString(),
        operator: makeOperator({ linkedUserId: null, fullName: "  ", personnelCode: "" }),
        expiredOperator: null,
      },
    });
    expect(res3).toMatchObject({ status: "missing", source: "none" });
    expect(res3.name).toBeUndefined();
  });

  it("05.04-F07 T10: expired kiosk session on same station never falls back to station user", async () => {
    useAuthStore
      .getState()
      .setAuth("station-jwt-1", makeStationUser({ fullName: "تبلت ایستگاه برش" }) as any);
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-saw-1",
      operatorToken: "kiosk-tok-old",
      expiresAt: new Date(Date.now() - 1000).toISOString(),
      operator: makeOperator({ fullName: "رضا احمدی" }),
    });

    renderWithQuery(<ShopFloorScanPage />);
    const alertBanner = await screen.findByRole("alert");
    expect(alertBanner.textContent).toContain("پایان");

    fireEvent.change(screen.getByLabelText("بارکد قطعه یا سفارش"), {
      target: { value: "59C01K-010" },
    });
    fireEvent.click(screen.getByRole("button", { name: /تأیید اسکن دستی/ }));
    expect(getScanPostRequests()).toHaveLength(0);
  });

  it("05.04-F07 T11: switching operator from A to B via KioskOperatorSwitchBar updates scan identity while keeping station session", async () => {
    useAuthStore
      .getState()
      .setAuth("station-jwt-1", makeStationUser({ fullName: "تبلت برش" }) as any);
    const opA = makeOperator({ employeeId: "emp-a", fullName: "اپراتور الف", personnelCode: "101" });
    const opB = makeOperator({ employeeId: "emp-b", fullName: "اپراتور ب", personnelCode: "102" });
    mockKioskOperators = [
      { ...opA, hasKioskPin: true },
      { ...opB, hasKioskPin: true },
    ];
    mockVerifyPinHandler = () => ({
      operatorToken: "kiosk-jwt-B",
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      operator: opB,
    });

    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-saw-1",
      operatorToken: "kiosk-jwt-A",
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      operator: opA,
    });

    renderWithQuery(<ShopFloorScanPage />);

    // اسکن با اپراتور الف
    fireEvent.change(await screen.findByLabelText("بارکد قطعه یا سفارش"), {
      target: { value: "59C01K-011-A" },
    });
    fireEvent.click(screen.getByRole("button", { name: /تأیید اسکن دستی/ }));
    await waitFor(() => expect(getScanPostRequests()).toHaveLength(1));
    expect(getScanPostRequests()[0].body.operatorName).toBe("اپراتور الف");
    expect(getScanPostRequests()[0].headers["X-Operator-Token"]).toBe("kiosk-jwt-A");

    // تعویض به اپراتور ب از طریق نوار واقعی KioskOperatorSwitchBar
    fireEvent.click(screen.getByTestId("kiosk-operator-switch-btn"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(await within(dialog).findByText("اپراتور ب"));
    for (const d of ["1", "2", "3", "4"]) {
      fireEvent.click(within(dialog).getByRole("button", { name: d }));
    }
    fireEvent.click(within(dialog).getByRole("button", { name: "تأیید و فعال‌سازی اپراتور" }));

    await waitFor(() =>
      expect(screen.getByTestId("kiosk-operator-switch-btn").textContent).toContain("اپراتور ب"),
    );

    // اسکن با اپراتور ب
    fireEvent.change(screen.getByLabelText("بارکد قطعه یا سفارش"), {
      target: { value: "59C01K-011-B" },
    });
    fireEvent.click(screen.getByRole("button", { name: /تأیید اسکن دستی/ }));
    await waitFor(() => expect(getScanPostRequests()).toHaveLength(2));
    expect(getScanPostRequests()[1].body.operatorName).toBe("اپراتور ب");
    expect(getScanPostRequests()[1].headers["X-Operator-Token"]).toBe("kiosk-jwt-B");
    expect(useAuthStore.getState().token).toBe("station-jwt-1");
  });

  it("05.04-F07 T13: missing user identity (user=null) blocks manual & camera scan and renders alert", async () => {
    renderWithQuery(<ShopFloorScanPage />);
    const alertBanner = await screen.findByRole("alert");
    expect(alertBanner.textContent).toContain("هویت اپراتور");

    fireEvent.change(screen.getByLabelText("بارکد قطعه یا سفارش"), {
      target: { value: "59C01K-013" },
    });
    fireEvent.click(screen.getByRole("button", { name: /تأیید اسکن دستی/ }));
    fireEvent.click(screen.getByRole("button", { name: /اسکن با دوربین/ }));
    fireEvent.click(await screen.findByRole("button", { name: "شبیه‌سازی اسکن دوربین" }));

    expect(getScanPostRequests()).toHaveLength(0);
  });
});

describe("05.04-F07 StationTabletView real path (unknown barcode -> processShopFloorScan)", () => {
  beforeEach(() => {
    setupMatchMediaMock();
    mockScanLogs = [];
    mockKioskOperators = [];
    scanPostHandler = null;
    useKioskOperatorStore.getState().clear();
    useAuthStore.getState().logout();
    installFetchMock();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    useKioskOperatorStore.getState().clear();
    useAuthStore.getState().logout();
  });

  it("05.04-F07 T05 & T13: KioskOperatorSwitchBar never displays station name fallback and missing user blocks processShopFloorScan", async () => {
    const toastErrorSpy = vi.spyOn(toast, "error");
    useAuthStore.getState().setAuth("station-jwt-1", {
      id: "station-saw-1",
      username: "   ",
      fullName: "",
      role: "ADMIN",
    } as any);

    renderWithQuery(<StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />);

    const switchBtn = await screen.findByTestId("kiosk-operator-switch-btn");
    expect(switchBtn.textContent).not.toContain("نوار لبه");
    expect(switchBtn.textContent).toContain("هویت نامشخص");

    const barcodeInput = await screen.findByPlaceholderText(/بارکد لیبل را اسکن کنید/);
    fireEvent.change(barcodeInput, { target: { value: "59C01K-UNKNOWN-99" } });
    fireEvent.keyDown(barcodeInput, { key: "Enter", code: "Enter" });

    await waitFor(() => expect(toastErrorSpy).toHaveBeenCalled());
    expect(getScanPostRequests()).toHaveLength(0);
  });

  it("05.04-F07 T07: unknown barcode scan sends active kiosk operator instead of station user", async () => {
    useAuthStore
      .getState()
      .setAuth("station-jwt-1", makeStationUser({ fullName: "تبلت کارگاه" }) as any);
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-saw-1",
      operatorToken: "kiosk-tok-st",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      operator: makeOperator({ fullName: "رضا احمدی" }),
    });

    renderWithQuery(<StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />);

    const barcodeInput = await screen.findByPlaceholderText(/بارکد لیبل را اسکن کنید/);
    fireEvent.change(barcodeInput, { target: { value: "59C01K-999" } });
    fireEvent.keyDown(barcodeInput, { key: "Enter", code: "Enter" });

    await waitFor(() => expect(getScanPostRequests()).toHaveLength(1));
    expect(getScanPostRequests()[0].body).toEqual({
      barcode: "59C01K-999",
      stationCode: "EDGE",
      operatorName: "رضا احمدی",
    });
  });

  it("05.04-F07 T08: ignores kiosk operator of another stationUserId on StationTabletView", async () => {
    useAuthStore
      .getState()
      .setAuth("station-jwt-B", makeStationUser({ id: "station-B", fullName: "کاربر ایستگاه B" }) as any);
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-A",
      operatorToken: "kiosk-tok-A",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      operator: makeOperator({ fullName: "اپراتور ایستگاه A" }),
    });

    renderWithQuery(<StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />);

    const barcodeInput = await screen.findByPlaceholderText(/بارکد لیبل را اسکن کنید/);
    fireEvent.change(barcodeInput, { target: { value: "59C01K-888" } });
    fireEvent.keyDown(barcodeInput, { key: "Enter", code: "Enter" });

    await waitFor(() => expect(getScanPostRequests()).toHaveLength(1));
    expect(getScanPostRequests()[0].body.operatorName).toBe("کاربر ایستگاه B");
  });

  it("05.04-F07 T10: expired kiosk token on StationTabletView blocks processShopFloorScan with toast.error", async () => {
    const toastErrorSpy = vi.spyOn(toast, "error");
    useAuthStore
      .getState()
      .setAuth("station-jwt-1", makeStationUser({ fullName: "تبلت کارگاه" }) as any);
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-saw-1",
      operatorToken: "kiosk-tok-exp",
      expiresAt: new Date(Date.now() - 5_000).toISOString(),
      operator: makeOperator({ fullName: "رضا احمدی" }),
    });

    renderWithQuery(<StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />);

    const barcodeInput = await screen.findByPlaceholderText(/بارکد لیبل را اسکن کنید/);
    fireEvent.change(barcodeInput, { target: { value: "59C01K-EXP-99" } });
    fireEvent.keyDown(barcodeInput, { key: "Enter", code: "Enter" });

    await waitFor(() => expect(toastErrorSpy).toHaveBeenCalled());
    expect(getScanPostRequests()).toHaveLength(0);
  });
});

describe("05.04-F07 Real processShopFloorScan + apiFetch STAB-28 headers, T16 session preservation & T18 consistency", () => {
  beforeEach(() => {
    setupMatchMediaMock();
    designModeMock.mode = "proposed";
    mockScanLogs = [];
    scanPostHandler = null;
    useKioskOperatorStore.getState().clear();
    useAuthStore.getState().logout();
    installFetchMock();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    useKioskOperatorStore.getState().clear();
    useAuthStore.getState().logout();
  });

  it("05.04-F07 STAB-28: real processShopFloorScan attaches Authorization, X-Operator-Token and X-Kiosk-Operator-Required: 1", async () => {
    useAuthStore
      .getState()
      .setAuth("station-jwt-real", makeStationUser({ fullName: "تبلت برش" }) as any);
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-saw-1",
      operatorToken: "kiosk-op-jwt-28",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      operator: makeOperator({ fullName: "رضا احمدی" }),
    });

    const res = await (processShopFloorScan as any)({
      barcode: "59C01K-001",
      stationCode: "SAW",
    });
    expect(res.isSuccess).toBe(true);

    const scanReqs = getScanPostRequests();
    expect(scanReqs).toHaveLength(1);
    expect(scanReqs[0].headers["Authorization"]).toBe("Bearer station-jwt-real");
    expect(scanReqs[0].headers["X-Operator-Token"]).toBe("kiosk-op-jwt-28");
    expect(scanReqs[0].headers["X-Kiosk-Operator-Required"]).toBe("1");
  });

  it.each([
    { status: 401, error: "OPERATOR_TOKEN_EXPIRED", message: "اعتبار پین تمام شد" },
    { status: 401, error: "INVALID_OPERATOR_TOKEN", message: "توکن اپراتور نامعتبر است" },
    { status: 400, error: "OPERATOR_IDENTITY_REQUIRED", message: "هویت اپراتور نامعتبر است" },
  ])(
    "05.04-F07 T16: $status $error preserves shared tablet session without logging out",
    async ({ status, error, message }) => {
      useAuthStore
        .getState()
        .setAuth("station-jwt-keep", makeStationUser({ fullName: "تبلت کارگاه" }) as any);
      useKioskOperatorStore.getState().setOperatorSession({
        stationUserId: "station-saw-1",
        operatorToken: "kiosk-op-jwt-16",
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        operator: makeOperator({ fullName: "رضا احمدی" }),
      });
      const logoutSpy = vi.spyOn(useAuthStore.getState(), "logout");

      scanPostHandler = () => jsonResponse({ error, message }, status);

      await expect(
        apiFetch("/wood-industry/scan", {
          method: "POST",
          body: { barcode: "59C01K-001", stationCode: "SAW" },
        }),
      ).rejects.toMatchObject({ status, code: error });

      expect(logoutSpy).not.toHaveBeenCalled();
      expect(useAuthStore.getState().token).toBe("station-jwt-keep");
      expect(useAuthStore.getState().user?.id).toBe("station-saw-1");
      if (status === 401) {
        expect(useKioskOperatorStore.getState().operatorToken).toBeNull();
        expect(useKioskOperatorStore.getState().expiredOperator?.fullName).toBe("رضا احمدی");
      }
    },
  );

  it("05.04-F07 T18: KioskOperatorSwitchBar display name matches recorded scan feed operatorName (including personnelCode & username fallbacks)", async () => {
    useAuthStore.getState().setAuth("station-jwt-18", {
      id: "station-18",
      username: "user_18",
      fullName: "",
      role: "STAFF",
    } as any);
    useKioskOperatorStore.getState().setOperatorSession({
      stationUserId: "station-18",
      operatorToken: "kiosk-tok-18",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      operator: makeOperator({ fullName: "   ", personnelCode: "OP-402" }),
    });

    mockScanLogs = [
      {
        id: "log-1",
        barcode: "59C01K-001",
        stationCode: "SAW",
        operatorName: "OP-402",
        action: "اسکن موفق در ایستگاه SAW",
        scannedAt: "2026-12-15T10:00:00.000Z",
        isSuccess: true,
        productionOrder: { code: "59C01K" },
      },
    ];

    renderWithQuery(
      <div>
        <KioskOperatorSwitchBar />
        <ShopFloorScanPage />
      </div>,
    );

    const switchBtns = await screen.findAllByTestId("kiosk-operator-switch-btn");
    expect(switchBtns[0].textContent).toContain("OP-402");
    expect(await screen.findByText("OP-402", { selector: "strong" })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("بارکد قطعه یا سفارش"), {
      target: { value: "59C01K-018" },
    });
    fireEvent.click(screen.getByRole("button", { name: /تأیید اسکن دستی/ }));
    await waitFor(() => expect(getScanPostRequests()).toHaveLength(1));
    expect(getScanPostRequests()[0].body.operatorName).toBe("OP-402");
  });
});
