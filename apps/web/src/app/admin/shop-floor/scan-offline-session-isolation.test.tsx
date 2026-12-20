import * as React from "react";
import {
  MutationCache,
  QueryClient,
  QueryClientProvider,
  onlineManager,
} from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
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
import { useAuthStore } from "@/lib/auth-store";
import { useConnectionStore } from "@/lib/connection-store";
import {
  ScanClientPreconditionError,
  useKioskOperatorStore,
  type ActiveKioskOperator,
} from "@/lib/kiosk-operator-store";
import { processShopFloorScan } from "@/lib/api";

const originalFetch = globalThis.fetch;
const BASE_TIME = new Date("2026-12-15T10:00:00.000Z");

type CapturedRequest = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: any;
};

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let capturedRequests: CapturedRequest[] = [];
let scanPostHandler:
  | ((req: CapturedRequest) => Promise<Response> | Response)
  | null = null;

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeOperator(
  overrides: Partial<ActiveKioskOperator> = {},
): ActiveKioskOperator {
  return {
    employeeId: "emp-a",
    linkedUserId: "u-a",
    personnelCode: "101",
    fullName: "اپراتور الف",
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
      return jsonResponse([]);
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
      return jsonResponse([]);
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

function createTestQueryClient(
  onMutateHook?: () => Promise<unknown> | unknown,
) {
  const mutationCache = new MutationCache(
    onMutateHook
      ? {
          onMutate: async () => {
            await onMutateHook();
          },
        }
      : {},
  );
  return new QueryClient({
    mutationCache,
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function renderWithQuery(
  ui: React.ReactElement,
  client = createTestQueryClient(),
) {
  const result = render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
  return { ...result, queryClient: client };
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

async function waitForMutationsSettled(queryClient: QueryClient) {
  await waitFor(() => {
    const mutations = queryClient.getMutationCache().getAll();
    expect(mutations.every((m) => m.state.status !== "pending")).toBe(true);
  });
}

function setupStationAndOperatorA(token = "tok-op-a", expiresOffsetMs = 3600_000) {
  const opA = makeOperator({
    employeeId: "emp-a",
    linkedUserId: "u-a",
    personnelCode: "101",
    fullName: "اپراتور الف",
  });
  useAuthStore
    .getState()
    .setAuth(
      "station-jwt-1",
      makeStationUser({ id: "station-saw-1", fullName: "تبلت ایستگاه ۱" }) as any,
    );
  useKioskOperatorStore.getState().setOperatorSession({
    stationUserId: "station-saw-1",
    operatorToken: token,
    expiresAt: new Date(Date.now() + expiresOffsetMs).toISOString(),
    operator: opA,
  });
  return opA;
}

function switchToOperatorB(token = "tok-op-b", stationUserId = "station-saw-1") {
  const opB = makeOperator({
    employeeId: "emp-b",
    linkedUserId: "u-b",
    personnelCode: "102",
    fullName: "اپراتور ب",
  });
  useKioskOperatorStore.getState().setOperatorSession({
    stationUserId,
    operatorToken: token,
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    operator: opB,
  });
  return opB;
}

function assertNoRawTokensLeaked(tokens: string[]) {
  const bodyText = document.body.textContent ?? "";
  for (const tok of tokens) {
    expect(bodyText).not.toContain(tok);
  }
}

async function submitManualScan(barcode: string) {
  const input = await screen.findByLabelText("بارکد قطعه یا سفارش");
  fireEvent.change(input, { target: { value: barcode } });
  const form = input.closest("form");
  if (form) {
    fireEvent.submit(form);
  } else {
    fireEvent.click(screen.getByRole("button", { name: /تأیید اسکن دستی/ }));
  }
}

describe("NEW-07-02 ShopFloorScanPage offline & pre-send session isolation", () => {
  beforeEach(() => {
    setupMatchMediaMock();
    designModeMock.mode = "proposed";
    scanPostHandler = null;
    onlineManager.setOnline(true);
    useConnectionStore.getState().setOnline(true);
    useKioskOperatorStore.getState().clear();
    useAuthStore.getState().logout();
    localStorage.clear();
    sessionStorage.clear();
    installFetchMock();
  });

  afterEach(() => {
    cleanup();
    onlineManager.setOnline(true);
    useConnectionStore.getState().setOnline(true);
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    vi.useRealTimers();
    useKioskOperatorStore.getState().clear();
    useAuthStore.getState().logout();
    localStorage.clear();
    sessionStorage.clear();
  });

  it("NEW-07-02 R01: normal online scan with valid kiosk operator A sends 1 POST with X-Operator-Token and renders status", async () => {
    expect(typeof processShopFloorScan).toBe("function");
    setupStationAndOperatorA("tok-op-a");

    renderWithQuery(<ShopFloorScanPage />);

    await submitManualScan("59C01K-R01");

    await waitFor(() => expect(getScanPostRequests()).toHaveLength(1));
    const req = getScanPostRequests()[0];
    expect(req.headers["X-Operator-Token"]).toBe("tok-op-a");
    expect(req.headers["X-Kiosk-Operator-Required"]).toBe("1");
    expect(req.headers["Authorization"]).toBe("Bearer station-jwt-1");
    expect(req.body.barcode).toBe("59C01K-R01");
    expect(req.body.operatorName).toBe("اپراتور الف");

    const statusBox = await screen.findByRole("status");
    expect(statusBox.textContent).toContain("اسکن قطعه ثبت شد");
    assertNoRawTokensLeaked(["tok-op-a", "station-jwt-1"]);
  });

  it("NEW-07-02 R02: offline scan after prior online scan sends 0 new POSTs, shows Persian unsent alert, and clears prior success status", async () => {
    setupStationAndOperatorA("tok-op-a");

    const { queryClient } = renderWithQuery(<ShopFloorScanPage />);

    await submitManualScan("59C01K-R02-ON");
    await waitFor(() => expect(getScanPostRequests()).toHaveLength(1));
    expect((await screen.findByRole("status")).textContent).toContain(
      "اسکن قطعه ثبت شد",
    );

    act(() => {
      onlineManager.setOnline(false);
    });

    await submitManualScan("59C01K-R02-OFF");
    await waitForMutationsSettled(queryClient);

    expect(getScanPostRequests()).toHaveLength(1);
    expect(screen.queryByText("اسکن قطعه ثبت شد")).toBeNull();

    const alertBox = await screen.findByRole("alert");
    expect(alertBox.textContent).toContain("ارسال نشد");
    expect(alertBox.textContent).toContain("قطع");
    expect(alertBox.textContent).toContain("دوباره اسکن");
    assertNoRawTokensLeaked(["tok-op-a", "station-jwt-1"]);
  });

  it("NEW-07-02 R03: offline scan by A -> switch to B -> reconnect sends 0 POSTs with B token (0 total) and shows Persian unsent alert", async () => {
    setupStationAndOperatorA("tok-op-a");
    onlineManager.setOnline(false);

    const { queryClient } = renderWithQuery(<ShopFloorScanPage />);

    await submitManualScan("59C01K-R03");
    await waitForMutationsSettled(queryClient);

    expect(getScanPostRequests()).toHaveLength(0);
    const alertBox = await screen.findByRole("alert");
    expect(alertBox.textContent).toContain("ارسال نشد");

    act(() => {
      switchToOperatorB("tok-op-b");
      onlineManager.setOnline(true);
    });
    await waitForMutationsSettled(queryClient);

    expect(getScanPostRequests()).toHaveLength(0);
    assertNoRawTokensLeaked(["tok-op-a", "tok-op-b", "station-jwt-1"]);
  });

  it("NEW-07-02 R04: offline scan by A -> end shift (clear) -> reconnect sends 0 POSTs under station account and shows Persian unsent alert", async () => {
    setupStationAndOperatorA("tok-op-a");
    onlineManager.setOnline(false);

    const { queryClient } = renderWithQuery(<ShopFloorScanPage />);

    await submitManualScan("59C01K-R04");
    await waitForMutationsSettled(queryClient);

    expect(getScanPostRequests()).toHaveLength(0);
    const alertBox = await screen.findByRole("alert");
    expect(alertBox.textContent).toContain("ارسال نشد");

    act(() => {
      useKioskOperatorStore.getState().clear();
      onlineManager.setOnline(true);
    });
    await waitForMutationsSettled(queryClient);

    expect(getScanPostRequests()).toHaveLength(0);
    assertNoRawTokensLeaked(["tok-op-a", "station-jwt-1"]);
  });

  it("NEW-07-02 R05: offline scan by A -> advance fake timer past expiresAt -> reconnect sends 0 POSTs and blocks subsequent scan with expiry alert", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(BASE_TIME);

    setupStationAndOperatorA("tok-op-a", 60_000);
    onlineManager.setOnline(false);

    const { queryClient } = renderWithQuery(<ShopFloorScanPage />);

    await submitManualScan("59C01K-R05-OFF");
    await waitForMutationsSettled(queryClient);

    expect(getScanPostRequests()).toHaveLength(0);
    expect((await screen.findByRole("alert")).textContent).toContain("ارسال نشد");

    act(() => {
      vi.setSystemTime(new Date(BASE_TIME.getTime() + 120_000));
      onlineManager.setOnline(true);
    });
    await waitForMutationsSettled(queryClient);
    expect(getScanPostRequests()).toHaveLength(0);

    await submitManualScan("59C01K-R05-AFTER-EXP");
    await waitForMutationsSettled(queryClient);

    expect(getScanPostRequests()).toHaveLength(0);
    const alerts = screen.getAllByRole("alert");
    expect(alerts.some((el) => (el.textContent ?? "").includes("پایان"))).toBe(
      true,
    );
    assertNoRawTokensLeaked(["tok-op-a", "station-jwt-1"]);
  });

  it("NEW-07-02 R05b: online pre-send exact token expiry in MutationCache.onMutate sends 0 POSTs, preserves expiredOperator & station session, and shows Persian expiry alert", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(BASE_TIME);

    setupStationAndOperatorA("tok-op-a-r05b", 60_000);
    const deferred = createDeferred<void>();
    const qc = createTestQueryClient(() => deferred.promise);

    renderWithQuery(<ShopFloorScanPage />, qc);

    await submitManualScan("59C01K-R05B");
    await waitFor(() => {
      expect(qc.getMutationCache().getAll()).toHaveLength(1);
    });

    act(() => {
      vi.setSystemTime(new Date(BASE_TIME.getTime() + 120_000));
      deferred.resolve();
    });

    await waitForMutationsSettled(qc);

    expect(getScanPostRequests()).toHaveLength(0);
    const kioskState = useKioskOperatorStore.getState();
    expect(kioskState.operatorToken).toBeNull();
    expect(kioskState.expiredOperator?.employeeId).toBe("emp-a");
    expect(useAuthStore.getState().token).toBe("station-jwt-1");
    expect(useAuthStore.getState().user?.id).toBe("station-saw-1");

    const alerts = await screen.findAllByRole("alert");
    expect(
      alerts.some(
        (el) =>
          (el.textContent ?? "").includes("اعتبار پین اپراتور") &&
          (el.textContent ?? "").includes("پایان"),
      ),
    ).toBe(true);
    assertNoRawTokensLeaked(["tok-op-a-r05b", "station-jwt-1"]);
  });

  it("NEW-07-02 R06: offline scan by A on Station 1 -> Station 1 logout -> Station 2 setAuth -> reconnect sends 0 POSTs under Station 2", async () => {
    setupStationAndOperatorA("tok-op-a");
    onlineManager.setOnline(false);

    const { queryClient } = renderWithQuery(<ShopFloorScanPage />);

    await submitManualScan("59C01K-R06");
    await waitForMutationsSettled(queryClient);
    expect(getScanPostRequests()).toHaveLength(0);

    act(() => {
      useAuthStore.getState().logout();
      useKioskOperatorStore.getState().clear();
      useAuthStore
        .getState()
        .setAuth(
          "station-jwt-2",
          makeStationUser({ id: "station-saw-2", fullName: "تبلت ایستگاه ۲" }) as any,
        );
      onlineManager.setOnline(true);
    });
    await waitForMutationsSettled(queryClient);

    expect(getScanPostRequests()).toHaveLength(0);
    assertNoRawTokensLeaked(["tok-op-a", "station-jwt-1", "station-jwt-2"]);
  });

  it("NEW-07-02 R07: same operator A returning in new shift (same employeeId, new token) never replays offline or pre-send paused scan", async () => {
    // (a) اسکن آفلاین الف در شیفت ۱ -> پایان نوبت -> ورود مجدد همین الف در شیفت ۲ -> اتصال مجدد -> ۰ ارسال
    const opA = setupStationAndOperatorA("tok-op-a-shift1");
    onlineManager.setOnline(false);

    const { unmount, queryClient } = renderWithQuery(<ShopFloorScanPage />);

    await submitManualScan("59C01K-R07A");
    await waitForMutationsSettled(queryClient);
    expect(getScanPostRequests()).toHaveLength(0);

    act(() => {
      useKioskOperatorStore.getState().clear();
      useKioskOperatorStore.getState().setOperatorSession({
        stationUserId: "station-saw-1",
        operatorToken: "tok-op-a-shift2",
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        operator: { ...opA },
      });
      onlineManager.setOnline(true);
    });
    await waitForMutationsSettled(queryClient);
    expect(getScanPostRequests()).toHaveLength(0);

    unmount();
    cleanup();
    useKioskOperatorStore.getState().clear();
    useAuthStore.getState().logout();
    capturedRequests = [];

    // (b) اسکن آنلاین شیفت ۱ متوقف در MutationCache.onMutate -> clear + ورود مجدد الف در شیفت ۲ -> ۰ ارسال + هشدار تغییر نشست
    setupStationAndOperatorA("tok-op-a-shift1-online");
    const deferred = createDeferred<void>();
    const qcB = createTestQueryClient(() => deferred.promise);

    renderWithQuery(<ShopFloorScanPage />, qcB);

    await submitManualScan("59C01K-R07B");

    await waitFor(() => {
      expect(qcB.getMutationCache().getAll()).toHaveLength(1);
    });

    act(() => {
      useKioskOperatorStore.getState().clear();
      useKioskOperatorStore.getState().setOperatorSession({
        stationUserId: "station-saw-1",
        operatorToken: "tok-op-a-shift2-online",
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        operator: { ...opA },
      });
      deferred.resolve();
    });

    await waitForMutationsSettled(qcB);

    expect(getScanPostRequests()).toHaveLength(0);
    const alertBox = await screen.findByRole("alert");
    expect(alertBox.textContent).toContain("تغییر کرد");
    expect(alertBox.textContent).toContain("ارسال نشد");
    assertNoRawTokensLeaked([
      "tok-op-a-shift1",
      "tok-op-a-shift2",
      "tok-op-a-shift1-online",
      "tok-op-a-shift2-online",
    ]);
  });

  it("NEW-07-02 R08: reconnect without changing operator sends 0 auto-replays; intentional new online scan sends 1 POST and succeeds", async () => {
    setupStationAndOperatorA("tok-op-a");
    onlineManager.setOnline(false);

    const { queryClient } = renderWithQuery(<ShopFloorScanPage />);

    await submitManualScan("59C01K-R08-OFF");
    await waitForMutationsSettled(queryClient);
    expect(getScanPostRequests()).toHaveLength(0);

    act(() => {
      onlineManager.setOnline(true);
    });
    await waitForMutationsSettled(queryClient);
    expect(getScanPostRequests()).toHaveLength(0);

    await submitManualScan("59C01K-R08-RETRY");
    await waitFor(() => expect(getScanPostRequests()).toHaveLength(1));

    const req = getScanPostRequests()[0];
    expect(req.body.barcode).toBe("59C01K-R08-RETRY");
    expect(req.headers["X-Operator-Token"]).toBe("tok-op-a");

    const statusBox = await screen.findByRole("status");
    expect(statusBox.textContent).toContain("اسکن قطعه ثبت شد");
  });

  it("NEW-07-02 R09: multiple consecutive offline scans (3 scans) -> switch A to B -> reconnect sends 0 POSTs for any barcode", async () => {
    setupStationAndOperatorA("tok-op-a");
    onlineManager.setOnline(false);

    const { queryClient } = renderWithQuery(<ShopFloorScanPage />);

    for (const code of ["59C01K-R09-1", "59C01K-R09-2", "59C01K-R09-3"]) {
      await submitManualScan(code);
      await waitForMutationsSettled(queryClient);
    }

    expect(getScanPostRequests()).toHaveLength(0);
    const alertBox = await screen.findByRole("alert");
    expect(alertBox.textContent).toContain("ارسال نشد");

    act(() => {
      switchToOperatorB("tok-op-b");
      onlineManager.setOnline(true);
    });
    await waitForMutationsSettled(queryClient);

    expect(getScanPostRequests()).toHaveLength(0);
  });

  it("NEW-07-02 R10: operator or station change between mutation creation (onMutate) and send sends 0 POSTs and shows Persian session-changed alert", async () => {
    const scenarios = [
      {
        name: "A->B",
        mutateSession: () => switchToOperatorB("tok-op-b"),
      },
      {
        name: "A->clear",
        mutateSession: () => useKioskOperatorStore.getState().clear(),
      },
      {
        name: "Station1->Station2",
        mutateSession: () => {
          useAuthStore.getState().logout();
          useKioskOperatorStore.getState().clear();
          useAuthStore
            .getState()
            .setAuth(
              "station-jwt-2",
              makeStationUser({ id: "station-saw-2", fullName: "ایستگاه ۲" }) as any,
            );
        },
      },
    ];

    for (const scenario of scenarios) {
      setupStationAndOperatorA("tok-op-a");
      capturedRequests = [];
      const deferred = createDeferred<void>();
      const qc = createTestQueryClient(() => deferred.promise);

      const { unmount } = renderWithQuery(<ShopFloorScanPage />, qc);

      await submitManualScan(`59C01K-R10-${scenario.name}`);
      await waitFor(() => {
        expect(qc.getMutationCache().getAll()).toHaveLength(1);
      });

      act(() => {
        scenario.mutateSession();
        deferred.resolve();
      });

      await waitForMutationsSettled(qc);

      expect(getScanPostRequests()).toHaveLength(0);
      const alerts = await screen.findAllByRole("alert");
      expect(
        alerts.some(
          (el) =>
            (el.textContent ?? "").includes("تغییر کرد") &&
            (el.textContent ?? "").includes("ارسال نشد"),
        ),
      ).toBe(true);

      unmount();
      cleanup();
      useKioskOperatorStore.getState().clear();
      useAuthStore.getState().logout();
    }
  });

  it("NEW-07-02 R11: network drop AFTER fetch started sends strictly 1 POST (no replay) and renders Persian unknown-outcome alert without raw English error", async () => {
    setupStationAndOperatorA("tok-op-a");
    scanPostHandler = () => {
      onlineManager.setOnline(false);
      return Promise.reject(new TypeError("Failed to fetch"));
    };

    const { queryClient } = renderWithQuery(<ShopFloorScanPage />);

    await submitManualScan("59C01K-R11");
    await waitForMutationsSettled(queryClient);

    act(() => {
      onlineManager.setOnline(true);
    });
    await waitForMutationsSettled(queryClient);

    expect(getScanPostRequests()).toHaveLength(1);
    expect(screen.queryByText("اسکن قطعه ثبت شد")).toBeNull();

    const alertBox = await screen.findByRole("alert");
    expect(alertBox.textContent).toContain("نامعلوم");
    expect(alertBox.textContent).toContain("فید");
    expect(alertBox.textContent).not.toContain("Failed to fetch");
    assertNoRawTokensLeaked(["tok-op-a", "station-jwt-1"]);
  });

  it("NEW-07-02 R12: after A stops (offline or pre-send session change), active online B intentionally submits new scan and succeeds", async () => {
    // بخش اول: پس از توقف آفلاین A
    setupStationAndOperatorA("tok-op-a");
    onlineManager.setOnline(false);

    const { queryClient, unmount } = renderWithQuery(<ShopFloorScanPage />);
    await submitManualScan("59C01K-R12-A-OFF");
    await waitForMutationsSettled(queryClient);
    expect(getScanPostRequests()).toHaveLength(0);

    act(() => {
      switchToOperatorB("tok-op-b");
      onlineManager.setOnline(true);
    });
    await waitForMutationsSettled(queryClient);
    expect(getScanPostRequests()).toHaveLength(0);

    await submitManualScan("59C01K-R12-B-1");
    await waitFor(() => expect(getScanPostRequests()).toHaveLength(1));
    expect(getScanPostRequests()[0].headers["X-Operator-Token"]).toBe("tok-op-b");
    expect(getScanPostRequests()[0].body.barcode).toBe("59C01K-R12-B-1");
    expect(getScanPostRequests()[0].body.operatorName).toBe("اپراتور ب");
    expect((await screen.findByRole("status")).textContent).toContain(
      "اسکن قطعه ثبت شد",
    );

    unmount();
    cleanup();
    useKioskOperatorStore.getState().clear();
    useAuthStore.getState().logout();
    capturedRequests = [];

    // بخش دوم: پس از توقف تغییر نشست پیش از ارسال
    setupStationAndOperatorA("tok-op-a");
    let holdFirst = true;
    const deferred = createDeferred<void>();
    const qc2 = createTestQueryClient(() => {
      if (holdFirst) {
        holdFirst = false;
        return deferred.promise;
      }
      return undefined;
    });

    renderWithQuery(<ShopFloorScanPage />, qc2);
    await submitManualScan("59C01K-R12-A-PRE");
    await waitFor(() => expect(qc2.getMutationCache().getAll()).toHaveLength(1));

    act(() => {
      switchToOperatorB("tok-op-b");
      deferred.resolve();
    });
    await waitForMutationsSettled(qc2);
    expect(getScanPostRequests()).toHaveLength(0);

    await submitManualScan("59C01K-R12-B-2");
    await waitFor(() => expect(getScanPostRequests()).toHaveLength(1));
    expect(getScanPostRequests()[0].headers["X-Operator-Token"]).toBe("tok-op-b");
    expect(getScanPostRequests()[0].body.barcode).toBe("59C01K-R12-B-2");
    expect((await screen.findByRole("status")).textContent).toContain(
      "اسکن قطعه ثبت شد",
    );
  });

  it("NEW-07-02 R13: distinct clear Persian UI messages for offline-unsent, session-changed, and post-send unknown-outcome with zero raw token leakage", async () => {
    // ۱. پیام آفلاین
    setupStationAndOperatorA("tok-secret-r13-a");
    onlineManager.setOnline(false);
    const { queryClient: qc1, unmount: unmount1 } = renderWithQuery(
      <ShopFloorScanPage />,
    );
    await submitManualScan("59C01K-R13-1");
    await waitForMutationsSettled(qc1);
    const offlineMsg = (await screen.findByRole("alert")).textContent ?? "";
    assertNoRawTokensLeaked(["tok-secret-r13-a", "station-jwt-1"]);
    unmount1();
    cleanup();

    // ۲. پیام تغییر نشست پیش از ارسال
    onlineManager.setOnline(true);
    setupStationAndOperatorA("tok-secret-r13-a");
    const deferred = createDeferred<void>();
    const qc2 = createTestQueryClient(() => deferred.promise);
    const { unmount: unmount2 } = renderWithQuery(<ShopFloorScanPage />, qc2);
    await submitManualScan("59C01K-R13-2");
    await waitFor(() => expect(qc2.getMutationCache().getAll()).toHaveLength(1));
    act(() => {
      switchToOperatorB("tok-secret-r13-b");
      deferred.resolve();
    });
    await waitForMutationsSettled(qc2);
    const sessionChangedMsg = (await screen.findByRole("alert")).textContent ?? "";
    assertNoRawTokensLeaked(["tok-secret-r13-a", "tok-secret-r13-b", "station-jwt-1"]);
    unmount2();
    cleanup();

    // ۳. پیام نتیجه نامعلوم پس از ارسال
    setupStationAndOperatorA("tok-secret-r13-a");
    scanPostHandler = () => {
      onlineManager.setOnline(false);
      return Promise.reject(new TypeError("Failed to fetch"));
    };
    const qc3 = createTestQueryClient();
    renderWithQuery(<ShopFloorScanPage />, qc3);
    await submitManualScan("59C01K-R13-3");
    await waitForMutationsSettled(qc3);
    const unknownOutcomeMsg = (await screen.findByRole("alert")).textContent ?? "";
    assertNoRawTokensLeaked(["tok-secret-r13-a", "station-jwt-1"]);

    expect(offlineMsg).toContain("ارسال نشد");
    expect(sessionChangedMsg).toContain("تغییر کرد");
    expect(unknownOutcomeMsg).toContain("نامعلوم");
    expect(offlineMsg).not.toBe(sessionChangedMsg);
    expect(offlineMsg).not.toBe(unknownOutcomeMsg);
    expect(sessionChangedMsg).not.toBe(unknownOutcomeMsg);
  });

  it.each(["proposed", "classic"] as const)(
    "NEW-07-02 R14 [%s]: offline scan -> switch A to B -> reconnect sends 0 POSTs and displays Persian alert",
    async (mode) => {
      designModeMock.mode = mode;
      setupStationAndOperatorA("tok-op-a");
      onlineManager.setOnline(false);

      const { queryClient } = renderWithQuery(<ShopFloorScanPage />);

      await submitManualScan(`59C01K-R14-${mode}`);
      await waitForMutationsSettled(queryClient);
      expect(getScanPostRequests()).toHaveLength(0);

      const alertBox = await screen.findByRole("alert");
      expect(alertBox.textContent).toContain("ارسال نشد");

      act(() => {
        switchToOperatorB("tok-op-b");
        onlineManager.setOnline(true);
      });
      await waitForMutationsSettled(queryClient);

      expect(getScanPostRequests()).toHaveLength(0);
    },
  );

  it.each(["manual", "camera"] as const)(
    "NEW-07-02 R15 [%s]: offline scan -> switch A to B -> reconnect sends 0 POSTs and displays Persian alert",
    async (channel) => {
      setupStationAndOperatorA("tok-op-a");
      onlineManager.setOnline(false);

      const { queryClient } = renderWithQuery(<ShopFloorScanPage />);
      await screen.findByLabelText("بارکد قطعه یا سفارش");

      if (channel === "manual") {
        await submitManualScan("59C01K-R15-MAN");
      } else {
        fireEvent.click(screen.getByRole("button", { name: /اسکن با دوربین/ }));
        fireEvent.click(
          await screen.findByRole("button", { name: "شبیه‌سازی اسکن دوربین" }),
        );
      }

      await waitForMutationsSettled(queryClient);
      expect(getScanPostRequests()).toHaveLength(0);

      const alertBox = await screen.findByRole("alert");
      expect(alertBox.textContent).toContain("ارسال نشد");

      act(() => {
        switchToOperatorB("tok-op-b");
        onlineManager.setOnline(true);
      });
      await waitForMutationsSettled(queryClient);

      expect(getScanPostRequests()).toHaveLength(0);
    },
  );

  it("NEW-07-02 R16: shared tablet station session (token, user.id, logout not called) preserved across offline stop, pre-send change stop, post-send drop, and reconnect", async () => {
    setupStationAndOperatorA("tok-op-a");
    const logoutSpy = vi.spyOn(useAuthStore.getState(), "logout");

    // ۱. قطع آفلاین
    onlineManager.setOnline(false);
    const qc1 = createTestQueryClient();
    const { unmount: u1 } = renderWithQuery(<ShopFloorScanPage />, qc1);
    await submitManualScan("59C01K-R16-1");
    await waitForMutationsSettled(qc1);
    act(() => onlineManager.setOnline(true));
    await waitForMutationsSettled(qc1);
    u1();
    cleanup();

    // ۲. تغییر نشست پیش از ارسال
    const deferred = createDeferred<void>();
    const qc2 = createTestQueryClient(() => deferred.promise);
    const { unmount: u2 } = renderWithQuery(<ShopFloorScanPage />, qc2);
    await submitManualScan("59C01K-R16-2");
    await waitFor(() => expect(qc2.getMutationCache().getAll()).toHaveLength(1));
    act(() => {
      switchToOperatorB("tok-op-b");
      deferred.resolve();
    });
    await waitForMutationsSettled(qc2);
    u2();
    cleanup();

    // ۳. قطع شبکه پس از ارسال
    scanPostHandler = () => {
      onlineManager.setOnline(false);
      return Promise.reject(new TypeError("Failed to fetch"));
    };
    const qc3 = createTestQueryClient();
    renderWithQuery(<ShopFloorScanPage />, qc3);
    await submitManualScan("59C01K-R16-3");
    await waitForMutationsSettled(qc3);
    act(() => onlineManager.setOnline(true));
    await waitForMutationsSettled(qc3);

    expect(logoutSpy).not.toHaveBeenCalled();
    expect(useAuthStore.getState().token).toBe("station-jwt-1");
    expect(useAuthStore.getState().user?.id).toBe("station-saw-1");
  });

  it("NEW-07-02 R17: StationTabletView T20c behavior preserved (offline unknown scan fails immediately without queuing and triggers 0 replay after switch A->B and reconnect)", async () => {
    const toastErrorSpy = vi.spyOn(toast, "error");
    setupStationAndOperatorA("tok-op-a");

    const { queryClient } = renderWithQuery(
      <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
    );

    const barcodeInput = await screen.findByPlaceholderText(
      /بارکد لیبل را اسکن کنید/,
    );

    onlineManager.setOnline(false);
    scanPostHandler = () => Promise.reject(new TypeError("Failed to fetch"));

    fireEvent.change(barcodeInput, { target: { value: "59C01K-R17-STV" } });
    fireEvent.keyDown(barcodeInput, { key: "Enter", code: "Enter" });

    await waitFor(() => expect(toastErrorSpy).toHaveBeenCalled());
    expect(getScanPostRequests()).toHaveLength(1);
    expect(getScanPostRequests()[0].headers["X-Operator-Token"]).toBe("tok-op-a");
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);

    scanPostHandler = null;
    act(() => {
      switchToOperatorB("tok-op-b");
      onlineManager.setOnline(true);
      window.dispatchEvent(new Event("online"));
    });
    await waitForMutationsSettled(queryClient);
    await act(async () => {
      await Promise.resolve();
    });

    expect(getScanPostRequests()).toHaveLength(1);
    expect(
      getScanPostRequests().filter((r) => r.headers["X-Operator-Token"] === "tok-op-b"),
    ).toHaveLength(0);
  });

  it("NEW-07-02 R18: consecutive offline/online toggles cause 0 duplicate or replayed POSTs", async () => {
    setupStationAndOperatorA("tok-op-a");

    // بخش ۱: قطع -> اسکن آفلاین -> ۳ بار قطع و وصل پی‌درپی -> ۰ ارسال
    onlineManager.setOnline(false);
    const { queryClient } = renderWithQuery(<ShopFloorScanPage />);
    await submitManualScan("59C01K-R18-OFF");
    await waitForMutationsSettled(queryClient);

    for (const nextOnline of [true, false, true, false, true]) {
      act(() => {
        onlineManager.setOnline(nextOnline);
        window.dispatchEvent(new Event(nextOnline ? "online" : "offline"));
      });
      await waitForMutationsSettled(queryClient);
    }
    expect(getScanPostRequests()).toHaveLength(0);

    // بخش ۲: قطع شبکه پس از ارسال -> ۳ بار قطع و وصل پی‌درپی -> همچنان دقیقاً ۱ ارسال (بدون تکرار)
    scanPostHandler = () => {
      onlineManager.setOnline(false);
      return Promise.reject(new TypeError("Failed to fetch"));
    };
    await submitManualScan("59C01K-R18-DROP");
    await waitForMutationsSettled(queryClient);
    expect(getScanPostRequests()).toHaveLength(1);

    scanPostHandler = null;
    for (let i = 0; i < 3; i += 1) {
      act(() => {
        onlineManager.setOnline(true);
        window.dispatchEvent(new Event("online"));
        onlineManager.setOnline(false);
        window.dispatchEvent(new Event("offline"));
      });
      await waitForMutationsSettled(queryClient);
    }
    act(() => {
      onlineManager.setOnline(true);
      window.dispatchEvent(new Event("online"));
    });
    await waitForMutationsSettled(queryClient);

    expect(getScanPostRequests()).toHaveLength(1);
  });

  it("NEW-07-02 R19: session & storage hygiene across online, offline, pre-send change, and post-send drop leaks 0 raw tokens and never persists sessionEpoch/binding", async () => {
    const stationJwt = "station-jwt-r19-secret";
    const opAToken = "tok-op-a-r19-secret";
    const opBToken = "tok-op-b-r19-secret";
    const allTokens = [stationJwt, opAToken, opBToken];
    const forbiddenPersistenceFields = [
      "sessionEpoch",
      "authEpoch",
      "kioskEpoch",
      "WorkshopScanSessionBinding",
      "sessionBinding",
    ];

    const assertHygiene = (
      qc: QueryClient,
      options: { expectPreconditionError?: boolean } = {},
    ) => {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i) ?? "";
        const val = localStorage.getItem(key) ?? "";
        for (const field of forbiddenPersistenceFields) {
          expect(key).not.toContain(field);
          expect(val).not.toContain(field);
        }
        if (key !== "auto-parts-auth") {
          for (const tok of allTokens) {
            expect(key).not.toContain(tok);
            expect(val).not.toContain(tok);
          }
        } else {
          expect(val).not.toContain(opAToken);
          expect(val).not.toContain(opBToken);
        }
      }

      for (let i = 0; i < sessionStorage.length; i += 1) {
        const key = sessionStorage.key(i) ?? "";
        const val = sessionStorage.getItem(key) ?? "";
        for (const field of forbiddenPersistenceFields) {
          expect(key).not.toContain(field);
          expect(val).not.toContain(field);
        }
        if (key !== "kardo-kiosk-operator") {
          for (const tok of allTokens) {
            expect(key).not.toContain(tok);
            expect(val).not.toContain(tok);
          }
        } else {
          expect(val).not.toContain(stationJwt);
        }
      }

      assertNoRawTokensLeaked(allTokens);
      expect(document.body.innerHTML).not.toContain(stationJwt);
      expect(document.body.innerHTML).not.toContain(opAToken);
      expect(document.body.innerHTML).not.toContain(opBToken);

      const preconditionErrors = qc
        .getMutationCache()
        .getAll()
        .map((m) => m.state.error)
        .filter(
          (err): err is ScanClientPreconditionError =>
            err instanceof ScanClientPreconditionError,
        );
      if (options.expectPreconditionError) {
        expect(preconditionErrors.length).toBeGreaterThan(0);
      }
      for (const err of preconditionErrors) {
        const serialized = JSON.stringify({
          name: err.name,
          code: err.code,
          message: err.message,
          status: err.status,
          keys: Object.keys(err),
        });
        for (const tok of allTokens) {
          expect(err.message).not.toContain(tok);
          expect(serialized).not.toContain(tok);
        }
        for (const field of forbiddenPersistenceFields) {
          expect(err.message).not.toContain(field);
          expect(serialized).not.toContain(field);
        }
      }
    };

    const setupR19Session = () => {
      useAuthStore
        .getState()
        .setAuth(
          stationJwt,
          makeStationUser({ id: "station-saw-1", fullName: "تبلت ایستگاه ۱" }) as any,
        );
      useKioskOperatorStore.getState().setOperatorSession({
        stationUserId: "station-saw-1",
        operatorToken: opAToken,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        operator: makeOperator(),
      });
    };

    // ۱. اسکن آنلاین موفق
    setupR19Session();
    const qc1 = createTestQueryClient();
    const { unmount: u1 } = renderWithQuery(<ShopFloorScanPage />, qc1);
    await submitManualScan("59C01K-R19-ON");
    await waitFor(() => expect(getScanPostRequests()).toHaveLength(1));
    assertHygiene(qc1);
    u1();
    cleanup();

    // ۲. توقف آفلاین
    onlineManager.setOnline(false);
    const qc2 = createTestQueryClient();
    const { unmount: u2 } = renderWithQuery(<ShopFloorScanPage />, qc2);
    await submitManualScan("59C01K-R19-OFF");
    await waitForMutationsSettled(qc2);
    assertHygiene(qc2, { expectPreconditionError: true });
    u2();
    cleanup();

    // ۳. تغییر نشست پیش از ارسال
    onlineManager.setOnline(true);
    const deferred = createDeferred<void>();
    const qc3 = createTestQueryClient(() => deferred.promise);
    const { unmount: u3 } = renderWithQuery(<ShopFloorScanPage />, qc3);
    await submitManualScan("59C01K-R19-PRE");
    await waitFor(() => expect(qc3.getMutationCache().getAll()).toHaveLength(1));
    act(() => {
      switchToOperatorB(opBToken);
      deferred.resolve();
    });
    await waitForMutationsSettled(qc3);
    assertHygiene(qc3, { expectPreconditionError: true });
    u3();
    cleanup();

    // ۴. قطع شبکه پس از ارسال
    setupR19Session();
    scanPostHandler = () => {
      onlineManager.setOnline(false);
      return Promise.reject(new TypeError("Failed to fetch"));
    };
    const qc4 = createTestQueryClient();
    renderWithQuery(<ShopFloorScanPage />, qc4);
    await submitManualScan("59C01K-R19-DROP");
    await waitForMutationsSettled(qc4);
    assertHygiene(qc4);
  });
});
