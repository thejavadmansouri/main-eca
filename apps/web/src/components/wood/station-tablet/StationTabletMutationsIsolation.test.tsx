// @vitest-environment jsdom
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

import { StationTabletView } from "./StationTabletView";
import { useAuthStore } from "@/lib/auth-store";
import { useConnectionStore } from "@/lib/connection-store";
import {
  useKioskOperatorStore,
  type ActiveKioskOperator,
} from "@/lib/kiosk-operator-store";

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

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

let capturedRequests: CapturedRequest[] = [];
let activeSessionsFixture: any[] = [];
let activeQueryClient: QueryClient | null = null;
let labelPostHandler:
  | ((req: CapturedRequest) => Promise<Response> | Response)
  | null = null;

function makeOperator(
  overrides: Partial<ActiveKioskOperator> = {},
): ActiveKioskOperator {
  return {
    employeeId: "emp-a",
    linkedUserId: "u-a",
    personnelCode: "101",
    fullName: "اپراتور الف",
    jobTitle: "اپراتور کارگاه",
    departmentId: "dep-1",
    departmentName: "تولید",
    avatarAssetId: null,
    ...overrides,
  };
}

function makeStationUser(overrides: Record<string, any> = {}) {
  return {
    id: "station-tablet-1",
    username: "station_tablet",
    fullName: "تبلت ایستگاه ۱",
    role: "ADMIN",
    ...overrides,
  };
}

const sampleOrder = {
  id: "ord-1",
  code: "WOOD-1405-5901",
  shortCode: "59C01K",
  customerName: "مشتری نمونه",
  projectTitle: "پروژه آزمایشی",
  isPaused: false,
  currentStage: "EDGE",
  customRoute: ["SAW", "EDGE", "QC_PACK"],
  incomingReview: {
    id: "rev-edge-1",
    orderId: "ord-1",
    stationCode: "EDGE",
    previousStationCode: "SAW",
    action: "APPROVE_ALL",
    approvedPieceKeys: ["part-1:1", "part-1:2"],
    rejectedPieceKeys: [],
    totalPiecesAtReview: 2,
    operatorName: "اپراتور الف",
    reviewedAt: "2026-12-15T08:00:00.000Z",
    isEdited: false,
    editCount: 0,
  },
  cuttingListItems: [
    {
      id: "part-1",
      productionOrderId: "ord-1",
      partName: "دیواره چپ",
      materialType: "MDF سفید ۱۶ میل",
      lengthMm: 720,
      widthMm: 560,
      thicknessMm: 16,
      quantity: 2,
      grainDirection: "NONE",
      edgeL1: "2mm سفید",
      barcode: "59C01K-001",
      pieceStatuses: [
        { index: 1, pieceBarcode: "59C01K-001", status: "PENDING" },
        { index: 2, pieceBarcode: "59C01K-002", status: "PENDING" },
      ],
      status: "PENDING",
      createdAt: "2026-12-15T07:00:00.000Z",
    },
  ],
};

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

    if (url.includes("/wood-industry/workstations")) {
      return jsonResponse([
        { id: "ws-saw", code: "SAW", name: "برش", isActive: true, sortOrder: 1 },
        { id: "ws-edge", code: "EDGE", name: "نوار لبه", isActive: true, sortOrder: 2 },
        { id: "ws-qc", code: "QC_PACK", name: "کنترل کیفیت", isActive: true, sortOrder: 3 },
      ]);
    }
    if (url.includes("/wood-industry/stations/") && url.includes("/queue")) {
      return jsonResponse({ orders: [sampleOrder] });
    }
    if (url.includes("/station-batch-review")) {
      return jsonResponse({ review: sampleOrder.incomingReview });
    }
    if (url.includes("/work-sessions/active")) {
      return jsonResponse(activeSessionsFixture);
    }
    if (url.includes("/wood-industry/offcuts")) {
      return jsonResponse([]);
    }
    if (url.includes("/offcut-suggestions")) {
      return jsonResponse({
        readOnly: true,
        orderId: "ord-1",
        orderCode: "WOOD-1405-5901",
        generatedAt: "2026-12-15T07:00:00.000Z",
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
    if (url.includes("/wood-industry/handover") && method === "POST") {
      return jsonResponse({
        success: true,
        message: "ایراد ثبت شد",
        log: { id: "ho-1" },
        nextStage: "SAW",
        isCompleted: false,
      });
    }
    if (url.endsWith("/wood-industry/work-sessions") && method === "POST") {
      return jsonResponse({
        id: "ws-session-1",
        requestId: body?.requestId ?? "req-1",
        productionOrderId: body?.productionOrderId ?? "ord-1",
        stationCode: body?.stationCode ?? "EDGE",
        startedAt: "2026-12-15T10:00:00.000Z",
      });
    }
    if (url.includes("/wood-industry/work-sessions/") && url.endsWith("/finish") && method === "POST") {
      return jsonResponse({
        id: "ws-session-active",
        requestId: "req-active",
        productionOrderId: "ord-1",
        stationCode: "EDGE",
        startedAt: "2026-12-15T09:00:00.000Z",
        finishedAt: "2026-12-15T10:00:00.000Z",
      });
    }
    if (url.includes("/wood-industry/parts/") && url.endsWith("/labels") && method === "POST") {
      if (labelPostHandler) {
        return await labelPostHandler(req);
      }
      return jsonResponse({
        success: true,
        pieceIndex: body?.pieceIndex ?? 1,
        piecePrintCount: 1,
      });
    }
    return jsonResponse([]);
  }) as any;
}

function getPostRequests(pathFragment: string) {
  return capturedRequests.filter(
    (r) => r.method === "POST" && r.url.includes(pathFragment),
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
  activeQueryClient = client;
  const result = render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
  return { ...result, queryClient: client };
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
    .setAuth("station-jwt-1", makeStationUser() as any);
  useKioskOperatorStore.getState().setOperatorSession({
    stationUserId: "station-tablet-1",
    operatorToken: token,
    expiresAt: new Date(Date.now() + expiresOffsetMs).toISOString(),
    operator: opA,
  });
  return opA;
}

function switchToOperatorB(token = "tok-op-b") {
  const opB = makeOperator({
    employeeId: "emp-b",
    linkedUserId: "u-b",
    personnelCode: "102",
    fullName: "اپراتور ب",
  });
  useKioskOperatorStore.getState().setOperatorSession({
    stationUserId: "station-tablet-1",
    operatorToken: token,
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    operator: opB,
  });
  return opB;
}

async function triggerHandoverDefectSubmit() {
  const defectBtn = await screen.findByTestId("station-quick-defect-part-1-1");
  fireEvent.click(defectBtn);
  const submitBtn = await screen.findByRole("button", {
    name: /ثبت ایراد و برگشت به برش/,
  });
  fireEvent.click(submitBtn);
}

async function triggerStartSession() {
  const startBtn = await screen.findByRole("button", {
    name: /شروع ثبت زمان کار/,
  });
  fireEvent.click(startBtn);
}

async function triggerFinishSession() {
  const finishBtn = await screen.findByRole("button", {
    name: /پایان جلسه/,
  });
  fireEvent.click(finishBtn);
}

async function triggerBatchLabelConfirm() {
  const batchBtn = await screen.findByRole("button", {
    name: /چاپ دسته‌ای لیبل‌های ورق/,
  });
  fireEvent.click(batchBtn);
  await screen.findByTestId("piece-label-sheet");
  const confirmBtn = screen.getByRole("button", {
    name: /تأیید صدور برچسب/,
  });
  fireEvent.click(confirmBtn);
}

describe("NEW-07-02-b1..b4 StationTabletView mutation offline & session isolation", () => {
  beforeEach(() => {
    activeSessionsFixture = [];
    labelPostHandler = null;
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
    activeQueryClient?.clear();
    activeQueryClient = null;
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

  describe("NEW-07-02-b1: handoverMutation", () => {
    it("happy path sends resolved kiosk operatorName (not station name) and X-Operator-Token", async () => {
      setupStationAndOperatorA("tok-op-a");

      renderWithQuery(
        <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
      );

      await triggerHandoverDefectSubmit();

      await waitFor(() =>
        expect(getPostRequests("/wood-industry/handover")).toHaveLength(1),
      );
      const req = getPostRequests("/wood-industry/handover")[0];
      expect(req.headers["X-Operator-Token"]).toBe("tok-op-a");
      expect(req.body.operatorName).toBe("اپراتور الف");
      expect(req.body.operatorName).not.toBe("تبلت ایستگاه ۱");
    });

    it("offline click -> switch A to B -> reconnect sends 0 POSTs with B token (0 total)", async () => {
      const toastErrorSpy = vi.spyOn(toast, "error");
      setupStationAndOperatorA("tok-op-a");

      const { queryClient } = renderWithQuery(
        <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
      );

      await screen.findByTestId("station-quick-defect-part-1-1");
      onlineManager.setOnline(false);

      await triggerHandoverDefectSubmit();
      await waitForMutationsSettled(queryClient);

      expect(getPostRequests("/wood-industry/handover")).toHaveLength(0);
      expect(toastErrorSpy).toHaveBeenCalled();

      act(() => {
        switchToOperatorB("tok-op-b");
        onlineManager.setOnline(true);
      });
      await waitForMutationsSettled(queryClient);

      expect(getPostRequests("/wood-industry/handover")).toHaveLength(0);
    });

    it("offline click -> end shift (clear) -> reconnect sends 0 POSTs under station account", async () => {
      setupStationAndOperatorA("tok-op-a");

      const { queryClient } = renderWithQuery(
        <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
      );

      await screen.findByTestId("station-quick-defect-part-1-1");
      onlineManager.setOnline(false);

      await triggerHandoverDefectSubmit();
      await waitForMutationsSettled(queryClient);
      expect(getPostRequests("/wood-industry/handover")).toHaveLength(0);

      act(() => {
        useKioskOperatorStore.getState().clear();
        onlineManager.setOnline(true);
      });
      await waitForMutationsSettled(queryClient);

      expect(getPostRequests("/wood-industry/handover")).toHaveLength(0);
    });

    it("online click -> switch A to B in MutationCache.onMutate sends 0 POSTs under wrong operator", async () => {
      const toastErrorSpy = vi.spyOn(toast, "error");
      setupStationAndOperatorA("tok-op-a");
      const deferred = createDeferred<void>();
      const qc = createTestQueryClient(() => deferred.promise);

      renderWithQuery(
        <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
        qc,
      );

      await triggerHandoverDefectSubmit();
      await waitFor(() =>
        expect(qc.getMutationCache().getAll()).toHaveLength(1),
      );

      act(() => {
        switchToOperatorB("tok-op-b");
        deferred.resolve();
      });
      await waitForMutationsSettled(qc);

      expect(getPostRequests("/wood-industry/handover")).toHaveLength(0);
      expect(toastErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining("تغییر کرد"),
      );
    });
  });

  describe("NEW-07-02-b2: startSessionMutation", () => {
    it("happy path sends resolved kiosk operatorName in notes (not station name) and X-Operator-Token", async () => {
      setupStationAndOperatorA("tok-op-a");

      renderWithQuery(
        <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
      );

      await triggerStartSession();

      await waitFor(() =>
        expect(getPostRequests("/wood-industry/work-sessions")).toHaveLength(1),
      );
      const req = getPostRequests("/wood-industry/work-sessions")[0];
      expect(req.headers["X-Operator-Token"]).toBe("tok-op-a");
      expect(req.body.notes).toContain("اپراتور الف");
      expect(req.body.notes).not.toContain("تبلت ایستگاه ۱");
    });

    it("offline click -> switch A to B -> reconnect sends 0 POSTs and does not pollute unscoped sessionRequestKey", async () => {
      const toastErrorSpy = vi.spyOn(toast, "error");
      setupStationAndOperatorA("tok-op-a");

      const { queryClient } = renderWithQuery(
        <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
      );

      await screen.findByRole("button", { name: /شروع ثبت زمان کار/ });
      onlineManager.setOnline(false);

      await triggerStartSession();
      await waitForMutationsSettled(queryClient);

      expect(getPostRequests("/wood-industry/work-sessions")).toHaveLength(0);
      expect(sessionStorage.getItem("kardo_ws_request_ord-1_EDGE")).toBeNull();
      expect(toastErrorSpy).toHaveBeenCalled();

      act(() => {
        switchToOperatorB("tok-op-b");
        onlineManager.setOnline(true);
      });
      await waitForMutationsSettled(queryClient);

      expect(getPostRequests("/wood-industry/work-sessions")).toHaveLength(0);
    });

    it("offline click -> end shift (clear) -> reconnect sends 0 POSTs under station account", async () => {
      setupStationAndOperatorA("tok-op-a");

      const { queryClient } = renderWithQuery(
        <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
      );

      await screen.findByRole("button", { name: /شروع ثبت زمان کار/ });
      onlineManager.setOnline(false);

      await triggerStartSession();
      await waitForMutationsSettled(queryClient);
      expect(getPostRequests("/wood-industry/work-sessions")).toHaveLength(0);

      act(() => {
        useKioskOperatorStore.getState().clear();
        onlineManager.setOnline(true);
      });
      await waitForMutationsSettled(queryClient);

      expect(getPostRequests("/wood-industry/work-sessions")).toHaveLength(0);
    });

    it("online click -> switch A to B in MutationCache.onMutate sends 0 POSTs under wrong operator", async () => {
      const toastErrorSpy = vi.spyOn(toast, "error");
      setupStationAndOperatorA("tok-op-a");
      const deferred = createDeferred<void>();
      const qc = createTestQueryClient(() => deferred.promise);

      renderWithQuery(
        <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
        qc,
      );

      await triggerStartSession();
      await waitFor(() =>
        expect(qc.getMutationCache().getAll()).toHaveLength(1),
      );

      act(() => {
        switchToOperatorB("tok-op-b");
        deferred.resolve();
      });
      await waitForMutationsSettled(qc);

      expect(getPostRequests("/wood-industry/work-sessions")).toHaveLength(0);
      expect(toastErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining("تغییر کرد"),
      );
    });
  });

  describe("NEW-07-02-b3: finishSessionMutation", () => {
    const activeRow = {
      id: "ws-session-active",
      requestId: "req-active",
      productionOrderId: "ord-1",
      stationCode: "EDGE",
      operatorUserId: "station-tablet-1",
      startedAt: "2026-12-15T09:00:00.000Z",
    };

    it("happy path finishes session online with X-Operator-Token", async () => {
      activeSessionsFixture = [activeRow];
      setupStationAndOperatorA("tok-op-a");

      renderWithQuery(
        <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
      );

      await triggerFinishSession();

      await waitFor(() =>
        expect(getPostRequests("/work-sessions/ws-session-active/finish")).toHaveLength(1),
      );
      expect(
        getPostRequests("/work-sessions/ws-session-active/finish")[0].headers["X-Operator-Token"],
      ).toBe("tok-op-a");
    });

    it("offline click -> switch A to B -> reconnect sends 0 POSTs with B token", async () => {
      const toastErrorSpy = vi.spyOn(toast, "error");
      activeSessionsFixture = [activeRow];
      setupStationAndOperatorA("tok-op-a");

      const { queryClient } = renderWithQuery(
        <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
      );

      await screen.findByRole("button", { name: /پایان جلسه/ });
      onlineManager.setOnline(false);

      await triggerFinishSession();
      await waitForMutationsSettled(queryClient);

      expect(getPostRequests("/finish")).toHaveLength(0);
      expect(toastErrorSpy).toHaveBeenCalled();

      act(() => {
        switchToOperatorB("tok-op-b");
        onlineManager.setOnline(true);
      });
      await waitForMutationsSettled(queryClient);

      expect(getPostRequests("/finish")).toHaveLength(0);
    });

    it("offline click -> end shift (clear) -> reconnect sends 0 POSTs under station account", async () => {
      activeSessionsFixture = [activeRow];
      setupStationAndOperatorA("tok-op-a");

      const { queryClient } = renderWithQuery(
        <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
      );

      await screen.findByRole("button", { name: /پایان جلسه/ });
      onlineManager.setOnline(false);

      await triggerFinishSession();
      await waitForMutationsSettled(queryClient);
      expect(getPostRequests("/finish")).toHaveLength(0);

      act(() => {
        useKioskOperatorStore.getState().clear();
        onlineManager.setOnline(true);
      });
      await waitForMutationsSettled(queryClient);

      expect(getPostRequests("/finish")).toHaveLength(0);
    });

    it("online click -> switch A to B in MutationCache.onMutate sends 0 POSTs under wrong operator", async () => {
      const toastErrorSpy = vi.spyOn(toast, "error");
      activeSessionsFixture = [activeRow];
      setupStationAndOperatorA("tok-op-a");
      const deferred = createDeferred<void>();
      const qc = createTestQueryClient(() => deferred.promise);

      renderWithQuery(
        <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
        qc,
      );

      await triggerFinishSession();
      await waitFor(() =>
        expect(qc.getMutationCache().getAll()).toHaveLength(1),
      );

      act(() => {
        switchToOperatorB("tok-op-b");
        deferred.resolve();
      });
      await waitForMutationsSettled(qc);

      expect(getPostRequests("/finish")).toHaveLength(0);
      expect(toastErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining("تغییر کرد"),
      );
    });
  });

  describe("NEW-07-02-b4: labelIssueMutation", () => {
    it("happy path issues multi-label batch with resolved kiosk operator printedBy (not fake اپراتور کارگاه or station name)", async () => {
      setupStationAndOperatorA("tok-op-a");

      renderWithQuery(
        <StationTabletView initialStationCode="SAW" initialOrderId="ord-1" />,
      );

      await triggerBatchLabelConfirm();

      await waitFor(() =>
        expect(getPostRequests("/labels")).toHaveLength(2),
      );
      for (const req of getPostRequests("/labels")) {
        expect(req.headers["X-Operator-Token"]).toBe("tok-op-a");
        expect(req.body.printedBy).toBe("اپراتور الف");
        expect(req.body.printedBy).not.toBe("تبلت ایستگاه ۱");
        expect(req.body.printedBy).not.toBe("اپراتور کارگاه");
      }
    });

    it("offline click -> switch A to B -> reconnect sends 0 POSTs with B token", async () => {
      const toastErrorSpy = vi.spyOn(toast, "error");
      setupStationAndOperatorA("tok-op-a");

      const { queryClient } = renderWithQuery(
        <StationTabletView initialStationCode="SAW" initialOrderId="ord-1" />,
      );

      await screen.findByRole("button", { name: /چاپ دسته‌ای لیبل‌های ورق/ });
      onlineManager.setOnline(false);

      await triggerBatchLabelConfirm();
      await waitForMutationsSettled(queryClient);

      expect(getPostRequests("/labels")).toHaveLength(0);
      expect(toastErrorSpy).toHaveBeenCalled();

      act(() => {
        switchToOperatorB("tok-op-b");
        onlineManager.setOnline(true);
      });
      await waitForMutationsSettled(queryClient);

      expect(getPostRequests("/labels")).toHaveLength(0);
    });

    it("offline click -> end shift (clear) -> reconnect sends 0 POSTs under station account", async () => {
      setupStationAndOperatorA("tok-op-a");

      const { queryClient } = renderWithQuery(
        <StationTabletView initialStationCode="SAW" initialOrderId="ord-1" />,
      );

      await screen.findByRole("button", { name: /چاپ دسته‌ای لیبل‌های ورق/ });
      onlineManager.setOnline(false);

      await triggerBatchLabelConfirm();
      await waitForMutationsSettled(queryClient);
      expect(getPostRequests("/labels")).toHaveLength(0);

      act(() => {
        useKioskOperatorStore.getState().clear();
        onlineManager.setOnline(true);
      });
      await waitForMutationsSettled(queryClient);

      expect(getPostRequests("/labels")).toHaveLength(0);
    });

    it("online multi-label batch aborts mid-loop when operator switches A -> B during first label POST (0 POSTs with B token)", async () => {
      const toastErrorSpy = vi.spyOn(toast, "error");
      setupStationAndOperatorA("tok-op-a");

      const firstLabelInFlight = createDeferred<void>();
      const firstLabelResponse = createDeferred<Response>();
      let callIdx = 0;
      labelPostHandler = async () => {
        callIdx += 1;
        if (callIdx === 1) {
          firstLabelInFlight.resolve();
          return await firstLabelResponse.promise;
        }
        return jsonResponse({ success: true, pieceIndex: 2, piecePrintCount: 1 });
      };

      const qc = createTestQueryClient();
      renderWithQuery(
        <StationTabletView initialStationCode="SAW" initialOrderId="ord-1" />,
        qc,
      );

      await triggerBatchLabelConfirm();
      await firstLabelInFlight.promise;

      act(() => {
        switchToOperatorB("tok-op-b");
        firstLabelResponse.resolve(
          jsonResponse({ success: true, pieceIndex: 1, piecePrintCount: 1 }),
        );
      });

      await waitForMutationsSettled(qc);

      const labelReqs = getPostRequests("/labels");
      expect(labelReqs).toHaveLength(1);
      expect(labelReqs[0].headers["X-Operator-Token"]).toBe("tok-op-a");
      expect(
        labelReqs.filter((r) => r.headers["X-Operator-Token"] === "tok-op-b"),
      ).toHaveLength(0);
      expect(toastErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining("تغییر کرد"),
      );
    });

    it("blocks expired kiosk operator immediately on trigger without sending POST", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(BASE_TIME);

      const toastErrorSpy = vi.spyOn(toast, "error");
      setupStationAndOperatorA("tok-op-a", 60_000);

      const { queryClient } = renderWithQuery(
        <StationTabletView initialStationCode="SAW" initialOrderId="ord-1" />,
      );

      const batchBtn = await screen.findByRole("button", {
        name: /چاپ دسته‌ای لیبل‌های ورق/,
      });
      fireEvent.click(batchBtn);
      await screen.findByTestId("piece-label-sheet");

      act(() => {
        vi.setSystemTime(new Date(BASE_TIME.getTime() + 120_000));
      });

      fireEvent.click(screen.getByRole("button", { name: /تأیید صدور برچسب/ }));
      await waitForMutationsSettled(queryClient);

      expect(getPostRequests("/labels")).toHaveLength(0);
      expect(useKioskOperatorStore.getState().operatorToken).toBeNull();
      expect(useKioskOperatorStore.getState().expiredOperator?.employeeId).toBe("emp-a");
      expect(toastErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining("پایان"),
      );
    });
  });

  describe("05.04-F02: operator switch after network error, query invalidation, and handover loop guards", () => {
    it("network error during A startSession -> switch to B -> B starts session cleanly with distinct requestId and B token (no 409 or A leak)", async () => {
      let failStartOnce = true;
      const baseFetch = globalThis.fetch as any;
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        const method = String(init?.method ?? "GET").toUpperCase();
        if (url.endsWith("/wood-industry/work-sessions") && method === "POST" && failStartOnce) {
          failStartOnce = false;
          const headers = (init?.headers ?? {}) as Record<string, string>;
          const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
          capturedRequests.push({ url, method, headers, body });
          throw new TypeError("Failed to fetch");
        }
        return baseFetch(input, init);
      }) as any;

      setupStationAndOperatorA("tok-op-a");
      const { queryClient } = renderWithQuery(
        <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
      );

      await triggerStartSession();
      await waitForMutationsSettled(queryClient);

      const firstAttempt = getPostRequests("/wood-industry/work-sessions")[0];
      expect(firstAttempt.headers["X-Operator-Token"]).toBe("tok-op-a");
      const reqIdA = firstAttempt.body.requestId;

      // Switch to operator B and retry start session
      act(() => {
        switchToOperatorB("tok-op-b");
      });

      await triggerStartSession();
      await waitFor(() =>
        expect(getPostRequests("/wood-industry/work-sessions")).toHaveLength(2),
      );

      const secondAttempt = getPostRequests("/wood-industry/work-sessions")[1];
      expect(secondAttempt.headers["X-Operator-Token"]).toBe("tok-op-b");
      expect(secondAttempt.body.requestId).not.toBe(reqIdA);
      expect(secondAttempt.body.notes).toContain("اپراتور ب");
      expect(secondAttempt.body.notes).not.toContain("اپراتور الف");
    });

    it("does not show operator A active work session to operator B after switching", async () => {
      activeSessionsFixture = [
        {
          id: "ws-op-a",
          requestId: "req-op-a",
          productionOrderId: "ord-1",
          stationCode: "EDGE",
          operatorUserId: "u-a",
          operatorName: "اپراتور الف",
          startedAt: "2026-12-15T09:00:00.000Z",
        },
      ];
      setupStationAndOperatorA("tok-op-a");

      renderWithQuery(
        <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
      );

      // Operator A (linkedUserId = u-a) sees Finish Session button
      await screen.findByRole("button", { name: /پایان جلسه/ });

      // Switch to operator B (linkedUserId = u-b): A's active session must NOT bind to B
      act(() => {
        switchToOperatorB("tok-op-b");
      });

      await screen.findByRole("button", { name: /شروع ثبت زمان کار/ });
      expect(screen.queryByRole("button", { name: /پایان جلسه/ })).toBeNull();
    });

    it("handover loop in transferCompletedPieces aborts mid-loop when operator switches A -> B and never sends handover with station fallback name", async () => {
      const toastErrorSpy = vi.spyOn(toast, "error");
      setupStationAndOperatorA("tok-op-a");

      const firstHoStarted = createDeferred<void>();
      const firstHoResolve = createDeferred<Response>();
      const baseFetch = globalThis.fetch as any;
      let hoCallCount = 0;
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        const method = String(init?.method ?? "GET").toUpperCase();
        if (url.includes("/wood-industry/handover") && method === "POST") {
          hoCallCount += 1;
          const headers = (init?.headers ?? {}) as Record<string, string>;
          const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
          capturedRequests.push({ url, method, headers, body });
          if (hoCallCount === 1) {
            firstHoStarted.resolve();
            return await firstHoResolve.promise;
          }
          return jsonResponse({
            success: true,
            message: "تحویل شد",
            log: { id: `ho-${hoCallCount}` },
            nextStage: "QC_PACK",
            isCompleted: false,
          });
        }
        return baseFetch(input, init);
      }) as any;

      const qc = createTestQueryClient();
      renderWithQuery(
        <StationTabletView initialStationCode="EDGE" initialOrderId="ord-1" />,
        qc,
      );

      const transferBtn = await screen.findByRole("button", {
        name: /تکمیل و ارسال ۲ قطعه به ایستگاه بعدی/,
      });
      fireEvent.click(transferBtn);

      await firstHoStarted.promise;

      act(() => {
        switchToOperatorB("tok-op-b");
        firstHoResolve.resolve(
          jsonResponse({
            success: true,
            message: "تحویل شد",
            log: { id: "ho-1" },
            nextStage: "QC_PACK",
            isCompleted: false,
          }),
        );
      });

      await waitFor(() => {
        expect(toastErrorSpy).toHaveBeenCalledWith(
          expect.stringContaining("تغییر کرد"),
        );
      });

      const hoReqs = getPostRequests("/wood-industry/handover");
      expect(hoReqs).toHaveLength(1);
      expect(hoReqs[0].headers["X-Operator-Token"]).toBe("tok-op-a");
      expect(hoReqs[0].body.operatorName).toBe("اپراتور الف");
      expect(hoReqs[0].body.operatorName).not.toBe("تبلت ایستگاه ۱");
      expect(
        hoReqs.filter((r) => r.headers["X-Operator-Token"] === "tok-op-b"),
      ).toHaveLength(0);
    });
  });
});
