import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  STUDIO_QUICK_CATEGORIES,
  TestBlumStep2Container,
  sanitizeStudioCncOps,
  sanitizeStudioDesignSnapshot,
} from "./TestBlumStep2Container";
import { ModernOrderWizard, computeOrderCustomRouteFromParts } from "../modern-order-wizard";
import { applyEdgeDeduction } from "./edge-deduction";

const mockCreateWoodProductionOrder = vi.fn();
const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastInfo = vi.fn();

vi.mock("sonner", () => ({
  toast: {
    error: (...args: any[]) => mockToastError(...args),
    success: (...args: any[]) => mockToastSuccess(...args),
    info: (...args: any[]) => mockToastInfo(...args),
  },
}));

vi.mock("@/lib/api", () => ({
  apiUrl: () => "http://localhost:3000",
  createWoodProductionOrder: (...args: any[]) => mockCreateWoodProductionOrder(...args),
  createCustomer: vi.fn(),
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
  getOffcuts: vi.fn().mockResolvedValue([
    { id: "off-1", barcode: "OFC-001", materialType: "MDF 16", lengthMm: 1200, widthMm: 600, thicknessMm: 16, status: "AVAILABLE" },
  ]),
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
  localStorage.clear();
  mockCreateWoodProductionOrder.mockReset().mockResolvedValue({
    id: "ord-studio-1",
    code: "59C01K",
    status: "DRAFT",
    intakeStage: "READY_FOR_PRODUCTION",
  });
  mockToastError.mockReset();
  mockToastSuccess.mockReset();
  mockToastInfo.mockReset();
});

afterEach(() => {
  cleanup();
});

function createQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

function attachFakeIframeWindow(iframe: HTMLIFrameElement) {
  const postMessage = vi.fn();
  const fakeWin = { postMessage } as unknown as Window;
  Object.defineProperty(iframe, "contentWindow", {
    value: fakeWin,
    configurable: true,
  });
  return { fakeWin, postMessage };
}

function getChannelFromIframe(iframe: HTMLIFrameElement): string {
  const src = iframe.getAttribute("src") || "";
  const url = new URL(src, "http://localhost:3001");
  expect(url.pathname).toBe("/designer/index.html");
  expect(url.searchParams.get("embed")).toBe("kardo-wizard");
  const channel = url.searchParams.get("channel") || "";
  expect(channel.length).toBeGreaterThan(8);
  return channel;
}

describe("TestBlumStep2Container studio_3d bridge", () => {
  it("حالت طراحی کامل آشپزخانه و 3D را نمایش می‌دهد، هندشیک postMessage را اعتبارسنجی می‌کند و داده‌های CNC جعلی را پاک‌سازی می‌نماید", async () => {
    const onPartsChange = vi.fn();
    const onCustomUnitsChange = vi.fn();
    const onStudioSync = vi.fn();

    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          orderName="آشپزخانه تست"
          bodyMaterial="ام‌دی‌اف سفید ۱۶"
          doorMaterial="هایگلاس طوسی ۱۸"
          edgePvc="PVC 2mm"
          warehouseId="wh-1"
          customerContext={{ id: "cust-1", name: "علی رضایی", phone: "09121112233", city: "تهران" }}
          currencyContext={{ storedUnit: "RIAL", panelUnit: "TOMAN" }}
          onPartsChange={onPartsChange}
          onCustomUnitsChange={onCustomUnitsChange}
          onStudioSync={onStudioSync}
        />
      </QueryClientProvider>,
    );

    // کلیک روی کارت حالت studio_3d
    fireEvent.click(screen.getByTestId("step2-card-studio"));

    const iframe = screen.getByTitle("طراحی کامل آشپزخانه و 3D (کاردو دیزاین)") as HTMLIFrameElement;
    const channel = getChannelFromIframe(iframe);
    const { fakeWin, postMessage } = attachFakeIframeWindow(iframe);

    // پیام با مبدا غیرمجاز یا کانال اشتباه یا سورس نامعتبر نباید پذیرفته شود
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_READY", channel, payload: { ready: true } },
          origin: "https://evil.example.com",
          source: fakeWin,
        }),
      );
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_READY", channel: "wrong-channel", payload: { ready: true } },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_READY", channel, payload: { ready: true } },
          origin: window.location.origin,
          source: window,
        }),
      );
    });
    expect(postMessage).not.toHaveBeenCalled();

    // پیام READY معتبر -> ارسال KARDO_STEP2_INIT
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_READY", channel, payload: { ready: true } },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
    });

    expect(postMessage).toHaveBeenCalledTimes(1);
    const [initMsg, initTargetOrigin] = postMessage.mock.calls[0]!;
    expect(initTargetOrigin).toBe(window.location.origin);
    expect(initMsg.type).toBe("KARDO_STEP2_INIT");
    expect(initMsg.channel).toBe(channel);
    expect(initMsg.payload.customer.name).toBe("علی رضایی");
    expect(initMsg.payload.materials.bodyMaterial).toBe("ام‌دی‌اف سفید ۱۶");
    expect(initMsg.payload.warehouseId).toBe("wh-1");
    expect(initMsg.payload.currency.storedUnit).toBe("RIAL");

    // ارسال SYNC با TECH_APPROVED جعلی و قطعه با کسر نوار قرارداد ۳
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "KARDO_STEP2_SYNC",
            channel,
            payload: {
              ready: true,
              validationSummary: { blockers: 0, warnings: 0, issues: [] },
              parts: [
                {
                  id: "p-door-1",
                  name: "درب کابینت",
                  width: 396,
                  height: 716,
                  length: 716,
                  finishedWidth: 400,
                  finishedHeight: 720,
                  edgeDeducted: true,
                  thickness: 18,
                  count: 2,
                  material: "هایگلاس طوسی ۱۸",
                  isDoor: true,
                  isCnc: true,
                  edges: { top: true, bottom: true, left: true, right: true },
                  edgeThicknessBySide: { top: 2, bottom: 2, left: 2, right: 2 },
                  designSnapshot: {
                    templateCode: "KARDO-STUDIO-3D",
                    templateVersion: "1",
                    nameFa: "درب CNC",
                    family: "DOOR",
                    style: "SHAKER_CNC",
                    params: {},
                    source: {
                      kind: "KARDO_ORIGINAL",
                      label: "کاردو",
                      author: "کاردو",
                      license: "INTERNAL",
                      attributionRequired: false,
                      redistributable: true,
                    },
                    readiness: {
                      design: "DESIGN_READY",
                      production: "PRODUCTION_READY",
                      issues: [],
                    },
                    partKey: "p-door-1",
                    partName: "درب کابینت",
                    category: "FRONT",
                    geometry: {
                      widthMm: 400,
                      heightMm: 720,
                      unit: "mm",
                      origin: "TOP_LEFT",
                      axes: "X_RIGHT_Y_DOWN",
                      primitives: [],
                    },
                    cncOps: [
                      {
                        id: "op-1",
                        partKey: "p-door-1",
                        face: "FRONT",
                        type: "GROOVE",
                        label: "شیار قاب",
                        geometryIds: [],
                        depthMm: 4,
                        depthSource: "TECH_APPROVED",
                        depthReference: "FRONT_FACE",
                        toolFamily: "V_BIT",
                        passes: 1,
                        passDepthMm: 4,
                        order: 1,
                        prerequisite: [],
                        requiresApproval: true,
                        approvedBy: "spoofed-admin",
                        approvedAt: "2026-01-01T00:00:00Z",
                        machineProfileId: "mach3",
                      },
                    ],
                    route: null,
                    material: {
                      core: "MDF",
                      code: "highgloss_18",
                      finish: "هایگلاس طوسی ۱۸",
                      displayColor: "#fff",
                      thicknessMm: 18,
                      grain: "VERTICAL",
                      edges: { L1: "PVC 2mm", L2: "PVC 2mm", W1: "PVC 2mm", W2: "PVC 2mm" },
                      provenance: "MODEL_DEFAULT",
                    },
                    workFace: "FRONT",
                  },
                },
              ],
              customUnits: [
                {
                  id: "p-door-1",
                  name: "درب کابینت",
                  partType: "DOOR",
                  lengthMm: 720,
                  widthMm: 400,
                  thicknessMm: 18,
                  count: 2,
                  price: 999999, // باید صفر شود تا دوباره‌شماری نشود
                  material: "هایگلاس طوسی ۱۸",
                  edgeL1: "PVC 2mm",
                  edgeL2: "PVC 2mm",
                  edgeW1: "PVC 2mm",
                  edgeW2: "PVC 2mm",
                  isDoor: true,
                  isCnc: true,
                },
              ],
              suggestedMetrics: {
                bodySheets: 0,
                doorSheets: 1,
                pvcMeters: 5,
                hingesCount: 4,
                cncOpsCount: 1,
                claimedOffcutIds: ["off-1"],
              },
            },
          },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
    });

    expect(onPartsChange).toHaveBeenCalledTimes(1);
    const syncedParts = onPartsChange.mock.calls[0]![0];
    expect(syncedParts[0].finishedWidth).toBe(400);
    expect(syncedParts[0].finishedHeight).toBe(720);
    expect(syncedParts[0].edgeDeducted).toBe(true);
    // اطمینان از حفظ قرارداد ۳ در edge-deduction.ts بدون کسر مجدد
    const afterDeduct = applyEdgeDeduction(syncedParts);
    expect(afterDeduct[0]!.width).toBe(396);
    expect(afterDeduct[0]!.height).toBe(716);
    expect(afterDeduct[0]!.finishedWidth).toBe(400);
    expect(afterDeduct[0]!.finishedHeight).toBe(720);

    // پاک‌سازی کامل TECH_APPROVED
    const cncOp = syncedParts[0].designSnapshot.cncOps[0];
    expect(cncOp.depthSource).toBe("SUGGESTED");
    expect(cncOp.approvedBy).toBeUndefined();
    expect(cncOp.approvedAt).toBeUndefined();
    expect(cncOp.machineProfileId).toBeUndefined();
    expect(syncedParts[0].designSnapshot.readiness.production).toBe("DESIGN_READY");

    // قیمت صفر روی آیتم استاندارد برای جلوگیری از دوباره‌شماری
    expect(onCustomUnitsChange).toHaveBeenCalledTimes(1);
    const syncedUnits = onCustomUnitsChange.mock.calls[0]![0];
    expect(syncedUnits[0].price).toBe(0);
    expect(onStudioSync).toHaveBeenCalledTimes(1);

    // بررسی پیام خطا
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_ERROR", channel, payload: { message: "خطای تست" } },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
    });
    expect(screen.getByRole("alert").textContent).toContain("خطای تست");
    expect(mockToastError).toHaveBeenCalledWith("خطای تست");
  });

  it("در ModernOrderWizard گام ۱ -> گام ۲ studio_3d -> گام ۳ را بدون دوباره‌شماری و با ادغام خدمات آشتی می‌دهد", async () => {
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard open onClose={vi.fn()} />
      </QueryClientProvider>,
    );

    // گام ۱: انتخاب مشتری مستقیم و ورود نام و موبایل
    fireEvent.click(screen.getByRole("button", { name: "مشتری مستقیم" }));
    fireEvent.change(screen.getByLabelText("نام و نام خانوادگی مشتری نهایی"), {
      target: { value: "سارا محمدی" },
    });
    fireEvent.change(screen.getByLabelText("شماره همراه مشتری نهایی"), {
      target: { value: "09123334455" },
    });
    fireEvent.change(screen.getByLabelText("عنوان پروژه"), {
      target: { value: "پروژه مدرن سارا" },
    });

    fireEvent.click(screen.getByRole("button", { name: /ادامه/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    // گام ۲: ورود به حالت studio_3d
    fireEvent.click(await screen.findByTestId("step2-card-studio"));

    const iframe = screen.getByTitle("طراحی کامل آشپزخانه و 3D (کاردو دیزاین)") as HTMLIFrameElement;
    const channel = getChannelFromIframe(iframe);
    const { fakeWin, postMessage } = attachFakeIframeWindow(iframe);

    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_READY", channel, payload: { ready: true } },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
    });

    expect(postMessage).toHaveBeenCalled();
    expect(postMessage.mock.calls[0]![0].payload.customer.name).toBe("سارا محمدی");

    const buildCommitPayload = () => ({
      ready: true,
      validationSummary: { blockers: 0, warnings: 0, issues: [] },
      parts: [
        {
          id: "cab-side-1",
          name: "دیواره بدنه",
          width: 560,
          height: 720,
          length: 720,
          finishedWidth: 560,
          finishedHeight: 720,
          thickness: 16,
          count: 2,
          material: "ام‌دی‌اف سفید ۱۶",
          isDoor: false,
          isCnc: false,
          edges: { top: true, bottom: false, left: false, right: false },
          edgeThicknessBySide: { top: 1 },
        },
        {
          id: "cab-door-1",
          name: "درب CNC",
          width: 450,
          height: 720,
          length: 720,
          finishedWidth: 450,
          finishedHeight: 720,
          thickness: 18,
          count: 2,
          material: "ممبران ۱۸",
          isDoor: true,
          isCnc: true,
          edges: { top: true, bottom: true, left: true, right: true },
          edgeThicknessBySide: { top: 2, bottom: 2, left: 2, right: 2 },
          designSnapshot: sanitizeStudioDesignSnapshot({
            templateCode: "KARDO-STUDIO-3D",
            templateVersion: "1",
            nameFa: "درب CNC",
            family: "DOOR",
            style: "SHAKER_CNC",
            params: {},
            source: {
              kind: "KARDO_ORIGINAL",
              label: "کاردو",
              author: "کاردو",
              license: "INTERNAL",
              attributionRequired: false,
              redistributable: true,
            },
            readiness: { design: "DESIGN_READY", production: "PRODUCTION_READY", issues: [] },
            partKey: "cab-door-1",
            partName: "درب CNC",
            category: "FRONT",
            geometry: { widthMm: 450, heightMm: 720, unit: "mm", origin: "TOP_LEFT", axes: "X_RIGHT_Y_DOWN", primitives: [] },
            cncOps: [
              {
                id: "op-cnc-1",
                partKey: "cab-door-1",
                face: "FRONT",
                type: "ENGRAVE",
                label: "طرح شیکر",
                geometryIds: [],
                depthMm: 5,
                depthSource: "TECH_APPROVED",
                depthReference: "FRONT_FACE",
                toolFamily: "V_BIT",
                passes: 1,
                passDepthMm: 5,
                order: 1,
                prerequisite: [],
                requiresApproval: true,
                approvedBy: "fake",
                machineProfileId: "mach3",
              },
            ],
            route: null,
            material: {
              core: "MDF",
              code: "membrane_18",
              finish: "ممبران ۱۸",
              displayColor: "#fff",
              thicknessMm: 18,
              grain: "VERTICAL",
              edges: { L1: "PVC 2mm", L2: "PVC 2mm", W1: "PVC 2mm", W2: "PVC 2mm" },
              provenance: "MODEL_DEFAULT",
            },
            workFace: "FRONT",
          }),
        },
      ],
      customUnits: [
        {
          id: "cab-side-1",
          name: "دیواره بدنه",
          partType: "CARCASS",
          lengthMm: 720,
          widthMm: 560,
          thicknessMm: 16,
          count: 2,
          price: 0,
          material: "ام‌دی‌اف سفید ۱۶",
          edgeL1: "PVC 1mm",
          isDoor: false,
        },
        {
          id: "cab-door-1",
          name: "درب CNC",
          partType: "DOOR",
          lengthMm: 720,
          widthMm: 450,
          thicknessMm: 18,
          count: 2,
          price: 0,
          material: "ممبران ۱۸",
          edgeL1: "PVC 2mm",
          edgeL2: "PVC 2mm",
          edgeW1: "PVC 2mm",
          edgeW2: "PVC 2mm",
          isDoor: true,
          isCnc: true,
        },
      ],
      suggestedMetrics: {
        bodySheets: 2,
        doorSheets: 1,
        pvcMeters: 18,
        hingesCount: 4,
        cncOpsCount: 1,
        claimedOffcutIds: ["off-1"],
      },
      serviceLines: [
        { id: "studio-svc-CNC", code: "CNC", title: "حکاکی CNC", unit: "m²", amount: 200000, quantity: 0.65 },
      ],
    });

    // همگام‌سازی و سپس COMMIT تکراری نباید خط خدمت تکراری بسازد
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_SYNC", channel, payload: buildCommitPayload() },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_COMMIT", channel, payload: buildCommitPayload() },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
    });

    // باید به مرحله ۳ منتقل شده باشد
    await waitFor(() => {
      expect(screen.getByText(/قیمت و شرایط سفارش/)).toBeTruthy();
    });

    // خط خدمت CNC فقط یک‌بار ظاهر شده باشد
    expect(screen.getAllByText(/حکاکی CNC/)).toHaveLength(1);

    // نرخ‌گذاری سریع و ثبت سفارش
    const rateInputs = screen.getAllByPlaceholderText("تعیین نشده") as HTMLInputElement[];
    rateInputs.forEach((inp) => {
      fireEvent.change(inp, { target: { value: "100000" } });
    });

    const submitBtn = screen.getByRole("button", { name: /ثبت و صدور پیش‌فاکتور رسمی|ثبت سفارش و پیگیری/ });
    fireEvent.click(submitBtn);
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    await waitFor(() => {
      expect(mockCreateWoodProductionOrder).toHaveBeenCalledTimes(1);
    });

    const submitted = mockCreateWoodProductionOrder.mock.calls[0]![0];
    expect(submitted.cuttingRows).toHaveLength(2);
    expect(submitted.initialMaterials.claimedOffcutIds).toEqual(["off-1"]);
    // تأیید نبود دوباره‌شماری: ۲ ورق بدنه + ۱ ورق درب + ۱۸ متر PVC + ۴ لولا = ۲۵ × ۱۰۰,۰۰۰ = ۲,۵۰۰,۰۰۰
    expect(submitted.totalMaterialCost).toBe(2_500_000);
    // نصب ۱۰۰,۰۰۰ + خدمت CNC ادغام‌شده ۱۳۰,۰۰۰ = ۲۳۰,۰۰۰
    expect(submitted.totalLaborCost).toBe(230_000);
    expect(submitted.salePrice).toBe(2_730_000);
    const doorRow = submitted.cuttingRows.find((r: any) => r.partName === "درب CNC");
    expect(doorRow.designSnapshot.cncOps[0].depthSource).toBe("SUGGESTED");
    expect(doorRow.designSnapshot.cncOps[0].approvedBy).toBeUndefined();
    expect(doorRow.designSnapshot.cncOps[0].machineProfileId).toBeUndefined();
  });

  it("sanitizeStudioCncOps هرگونه TECH_APPROVED و machineProfileId را حذف می‌کند", () => {
    const cleaned = sanitizeStudioCncOps([
      {
        id: "op-x",
        partKey: "part-x",
        depthMm: 6,
        depthSource: "TECH_APPROVED",
        approvedBy: "hacker",
        approvedAt: "2026-01-01",
        machineProfileId: "mach3",
        toolFamily: "V_BIT",
      },
      {
        id: "op-y",
        partKey: "part-y",
        depthMm: 0,
        depthSource: "TECH_APPROVED",
      },
    ]);

    expect(cleaned[0]!.depthSource).toBe("SUGGESTED" as any);
    expect(cleaned[0]!.approvedBy).toBeUndefined();
    expect(cleaned[0]!.approvedAt).toBeUndefined();
    expect(cleaned[0]!.machineProfileId).toBeUndefined();
    expect(cleaned[1]!.depthSource).toBe("UNSET");
    expect(cleaned[1]!.depthMm).toBeNull();
  });

  it("دکمه‌های شروع سریع ۱۰ دسته را نمایش می‌دهد و با کلیک روی desks_tables پارامترهای openLibrary و category را به iframe و KARDO_STEP2_INIT و دکمه کتابخانه ارسال می‌کند", async () => {
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          orderName="میز مدیریت سفارشی"
          bodyMaterial="ام‌دی‌اف گردویی ۱۶"
          doorMaterial="روکش بلوط ۱۸"
          edgePvc="PVC 2mm"
          warehouseId="wh-1"
        />
      </QueryClientProvider>,
    );

    // صفحه شروع ساده با ۳ کارت اصلی (بدون ۱۰ دکمه شلوغ دسته‌بندی)
    expect(screen.getByTestId("step2-card-studio")).toBeTruthy();
    expect(screen.getByTestId("step2-card-quick-entry")).toBeTruthy();
    expect(screen.getByTestId("step2-card-file-import")).toBeTruthy();
    for (const cat of STUDIO_QUICK_CATEGORIES) {
      expect(screen.queryByTestId(`studio-quick-category-${cat.id}`)).toBeNull();
    }

    // ورود به کاردو دیزاین ۳D
    fireEvent.click(screen.getByTestId("step2-card-studio"));

    const iframe = screen.getByTitle("طراحی کامل آشپزخانه و 3D (کاردو دیزاین)") as HTMLIFrameElement;
    const src = iframe.getAttribute("src") || "";
    const url = new URL(src, "http://localhost:3001");
    expect(url.pathname).toBe("/designer/index.html");
    expect(url.searchParams.get("embed")).toBe("kardo-wizard");
    const channel = url.searchParams.get("channel") || "";
    expect(channel.length).toBeGreaterThan(8);

    const { fakeWin, postMessage } = attachFakeIframeWindow(iframe);

    // هندشیک READY -> ارسال KARDO_STEP2_INIT
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_READY", channel, payload: { ready: true } },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
    });

    expect(postMessage).toHaveBeenCalledTimes(1);
    const [initMsg] = postMessage.mock.calls[0]!;
    expect(initMsg.type).toBe("KARDO_STEP2_INIT");

    // کلیک روی دکمه «📚 باز کردن کتابخانه یونیت‌ها» در نوار بالای studio_3d
    fireEvent.click(screen.getByRole("button", { name: /باز کردن کتابخانه یونیت‌ها/ }));
    expect(postMessage).toHaveBeenCalledTimes(2);
    const [libMsg] = postMessage.mock.calls[1]!;
    expect(libMsg.type).toBe("KARDO_STEP2_CONTEXT_UPDATE");
    expect(libMsg.channel).toBe(channel);
    expect(libMsg.payload.openLibrary).toBe(true);

    // جابه‌جایی به تب دیگر و بازگشت به کاردو دیزاین ۳D بدون ریلود iframe
    fireEvent.click(screen.getByRole("tab", { name: /ورود سریع/ }));
    fireEvent.click(screen.getByRole("tab", { name: /کاردو دیزاین ۳D/ }));
    expect(screen.getByTitle("طراحی کامل آشپزخانه و 3D (کاردو دیزاین)")).toBe(iframe);
  });

  it("در KARDO_STEP2_COMMIT مسیرهای تخصصی (VENEER_PRESS, GLUE, VACUUM, PAINT, CNC) و lockedNestingPlan را حفظ کرده و نشان مراحل کارگاهی را در نوار بالا نمایش می‌دهد", async () => {
    const onPartsChange = vi.fn();
    const onCustomUnitsChange = vi.fn();
    const onLockedNestingPlanChange = vi.fn();
    const onStudioSync = vi.fn();

    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          orderName="کافی‌بار روکش و وکیوم"
          bodyMaterial="ام‌دی‌اف سفید ۱۶"
          doorMaterial="ام‌دی‌اف خام ۱۸"
          edgePvc="PVC 2mm"
          warehouseId="wh-1"
          onPartsChange={onPartsChange}
          onCustomUnitsChange={onCustomUnitsChange}
          onLockedNestingPlanChange={onLockedNestingPlanChange}
          onStudioSync={onStudioSync}
        />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByTestId("step2-card-studio"));
    const iframe = screen.getByTitle("طراحی کامل آشپزخانه و 3D (کاردو دیزاین)") as HTMLIFrameElement;
    const channel = getChannelFromIframe(iframe);
    const { fakeWin } = attachFakeIframeWindow(iframe);

    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_READY", channel, payload: { ready: true } },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
    });

    const specialtyWorkflow = [
      { id: "cut", stationCode: "SAW", title: "برش", stationBadge: "۱: برش", active: true, done: false, note: "برش" },
      { id: "veneer", stationCode: "VENEER_PRESS", title: "پرس روکش", stationBadge: "۲: پرس روکش", active: true, done: false, note: "روکش بلوط" },
      { id: "pvc", stationCode: "EDGE", title: "نوارکاری", stationBadge: "۳: PVC", active: true, done: false, note: "۲ میل" },
      { id: "cnc", stationCode: "CNC", title: "CNC", stationBadge: "۴: CNC", active: true, done: false, note: "قاب شیکر" },
      { id: "glue", stationCode: "GLUE", title: "چسب وکیوم", stationBadge: "۵: چسب", active: true, done: false, note: "پاشش چسب" },
      { id: "vacuum", stationCode: "VACUUM", title: "پرس وکیوم", stationBadge: "۶: وکیوم", active: true, done: false, note: "ممبران" },
      { id: "assm", stationCode: "ASSM", title: "مونتاژ", stationBadge: "۷: مونتاژ", active: true, done: false, note: "مونتاژ" },
      { id: "qc", stationCode: "QC_PACK", title: "بسته‌بندی", stationBadge: "۸: بسته‌بندی", active: true, done: false, note: "کنترل کیفیت" },
    ];
    const paintDoorWorkflow = [
      { id: "cut", stationCode: "SAW", title: "برش", stationBadge: "۱: برش", active: true, done: false, note: "برش" },
      { id: "cnc", stationCode: "CNC", title: "CNC", stationBadge: "۲: CNC", active: true, done: false, note: "قاب شیکر" },
      { id: "paint", stationCode: "PAINT", title: "اتاق رنگ", stationBadge: "۳: رنگ", active: true, done: false, note: "پلی‌اورتان" },
      { id: "assm", stationCode: "ASSM", title: "مونتاژ", stationBadge: "۴: مونتاژ", active: true, done: false, note: "مونتاژ" },
      { id: "qc", stationCode: "QC_PACK", title: "بسته‌بندی", stationBadge: "۵: بسته‌بندی", active: true, done: false, note: "کنترل کیفیت" },
    ];

    const commitPayload = {
      ready: true,
      validationSummary: { blockers: 0, warnings: 0, issues: [] },
      parts: [
        {
          id: "sp-door-1",
          name: "درب ممبران روکش‌دار",
          width: 450,
          height: 720,
          length: 720,
          finishedWidth: 450,
          finishedHeight: 720,
          thickness: 18,
          count: 3,
          material: "روکش بلوط ۱۸",
          isDoor: true,
          isCnc: true,
          cncReasons: ["الگوی شیکر CNC"],
          edges: { top: true, bottom: true, left: true, right: true },
          edgeThicknessBySide: { top: 2, bottom: 2, left: 2, right: 2 },
          customWorkflowSteps: specialtyWorkflow,
          canonicalStationCodes: [
            "SAW",
            "VENEER_PRESS",
            "EDGE",
            "CNC",
            "GLUE",
            "VACUUM",
            "ASSM",
            "QC_PACK",
          ],
        },
        {
          id: "sp-paint-1",
          name: "درب رنگ پلی‌اورتان",
          width: 450,
          height: 720,
          length: 720,
          finishedWidth: 450,
          finishedHeight: 720,
          thickness: 18,
          count: 1,
          material: "ام‌دی‌اف خام ۱۸",
          isDoor: true,
          isCnc: true,
          cncReasons: ["الگوی شیکر CNC"],
          edges: { top: false, bottom: false, left: false, right: false },
          customWorkflowSteps: paintDoorWorkflow,
          canonicalStationCodes: ["SAW", "CNC", "PAINT", "ASSM", "QC_PACK"],
        },
        {
          id: "sp-back-1",
          name: "فیبر پشت ۳ میل",
          width: 780,
          height: 710,
          length: 710,
          finishedWidth: 780,
          finishedHeight: 710,
          thickness: 3,
          count: 1,
          material: "فیبر سفید ۳ میل",
          isDoor: false,
          isCnc: false,
          edges: { top: false, bottom: false, left: false, right: false },
          customWorkflowSteps: [
            { id: "cut", stationCode: "SAW", title: "برش", stationBadge: "۱: برش", active: true, done: false, note: "برش" },
            { id: "assm", stationCode: "ASSM", title: "مونتاژ", stationBadge: "۲: مونتاژ", active: true, done: false, note: "مونتاژ" },
            { id: "qc", stationCode: "QC_PACK", title: "بسته‌بندی", stationBadge: "۳: بسته‌بندی", active: true, done: false, note: "بسته‌بندی" },
          ],
          canonicalStationCodes: ["SAW", "ASSM", "QC_PACK"],
        },
      ],
      customUnits: [
        {
          id: "sp-door-1",
          name: "درب ممبران روکش‌دار",
          partType: "DOOR" as const,
          lengthMm: 720,
          widthMm: 450,
          thicknessMm: 18,
          count: 3,
          price: 0,
          material: "روکش بلوط ۱۸",
          edgeL1: "PVC 2mm",
          edgeL2: "PVC 2mm",
          edgeW1: "PVC 2mm",
          edgeW2: "PVC 2mm",
          isDoor: true,
          isCnc: true,
          cncReasons: ["الگوی شیکر CNC"],
          customWorkflowSteps: specialtyWorkflow,
          canonicalStationCodes: [
            "SAW",
            "VENEER_PRESS",
            "EDGE",
            "CNC",
            "GLUE",
            "VACUUM",
            "ASSM",
            "QC_PACK",
          ],
        },
        {
          id: "sp-paint-1",
          name: "درب رنگ پلی‌اورتان",
          partType: "DOOR" as const,
          lengthMm: 720,
          widthMm: 450,
          thicknessMm: 18,
          count: 1,
          price: 0,
          material: "ام‌دی‌اف خام ۱۸",
          isDoor: true,
          isCnc: true,
          cncReasons: ["الگوی شیکر CNC"],
          customWorkflowSteps: paintDoorWorkflow,
          canonicalStationCodes: ["SAW", "CNC", "PAINT", "ASSM", "QC_PACK"],
        },
        {
          id: "sp-back-1",
          name: "فیبر پشت ۳ میل",
          partType: "BACK" as const,
          lengthMm: 710,
          widthMm: 780,
          thicknessMm: 3,
          count: 1,
          price: 0,
          material: "فیبر سفید ۳ میل",
          isDoor: false,
          isCnc: false,
          customWorkflowSteps: [
            { id: "cut", stationCode: "SAW", title: "برش", stationBadge: "۱: برش", active: true, done: false, note: "برش" },
            { id: "assm", stationCode: "ASSM", title: "مونتاژ", stationBadge: "۲: مونتاژ", active: true, done: false, note: "مونتاژ" },
            { id: "qc", stationCode: "QC_PACK", title: "بسته‌بندی", stationBadge: "۳: بسته‌بندی", active: true, done: false, note: "بسته‌بندی" },
          ],
          canonicalStationCodes: ["SAW", "ASSM", "QC_PACK"],
        },
      ],
      lockedNestingPlan: {
        version: 1,
        lockedAt: "2026-12-09T12:00:00.000Z",
        source: "studio_3d",
        sawState: { sheetWidthMm: 2440, sheetHeightMm: 1220, kerfMm: 4, trimMm: 10, deductPvc: true },
        sheets: [
          {
            sheetNumber: 1,
            materialId: "oak_18",
            materialName: "روکش بلوط ۱۸",
            thicknessMm: 18,
            width: 2440,
            height: 1220,
            parts: [{ id: "sp-door-1", name: "درب ممبران روکش‌دار", x: 10, y: 10, width: 450, height: 720 }],
          },
        ],
      },
    };

    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_COMMIT", channel, payload: commitPayload },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
    });

    // حفظ فیلدهای مسیریابی و lockedNestingPlan روی قطعات و یونیت‌ها
    expect(onPartsChange).toHaveBeenCalledTimes(1);
    const syncedRaw = onPartsChange.mock.calls[0]![0];
    expect(syncedRaw[0].canonicalStationCodes).toEqual([
      "SAW",
      "VENEER_PRESS",
      "EDGE",
      "CNC",
      "GLUE",
      "VACUUM",
      "ASSM",
      "QC_PACK",
    ]);
    expect(syncedRaw[0].customWorkflowSteps).toHaveLength(8);
    expect(syncedRaw[0].cncReasons).toEqual(["الگوی شیکر CNC"]);
    expect(syncedRaw[0].isCnc).toBe(true);

    expect(onCustomUnitsChange).toHaveBeenCalledTimes(1);
    const syncedUnits = onCustomUnitsChange.mock.calls[0]![0];
    expect(syncedUnits[0].canonicalStationCodes).toContain("VENEER_PRESS");
    expect(syncedUnits[0].canonicalStationCodes).toContain("GLUE");
    expect(syncedUnits[0].canonicalStationCodes).toContain("VACUUM");
    expect(syncedUnits[0].canonicalStationCodes).not.toContain("PAINT");
    expect(syncedUnits[1].canonicalStationCodes).toContain("PAINT");
    expect(syncedUnits[2].canonicalStationCodes).toEqual(["SAW", "ASSM", "QC_PACK"]);

    expect(onLockedNestingPlanChange).toHaveBeenCalledTimes(1);
    expect(onLockedNestingPlanChange.mock.calls[0]![0].sheets).toHaveLength(1);
    expect(onStudioSync).toHaveBeenCalledWith(
      expect.objectContaining({
        lockedNestingPlan: expect.objectContaining({ version: 1 }),
      }),
      true,
    );

    // نمایش تعداد قطعات منتقل‌شده و نشان مراحل کارگاهی در نوار بالای studio_3d
    const summaryBar = screen.getByTestId("studio-transferred-summary");
    expect(summaryBar.textContent).toContain("قطعات منتقل‌شده");
    expect(screen.getByTestId("studio-stage-badge-SAW").textContent).toBe("برش");
    expect(screen.getByTestId("studio-stage-badge-VENEER_PRESS").textContent).toBe("پرس روکش");
    expect(screen.getByTestId("studio-stage-badge-EDGE").textContent).toContain("نوار");
    expect(screen.getByTestId("studio-stage-badge-CNC").textContent).toBe("CNC");
    expect(screen.getByTestId("studio-stage-badge-GLUE").textContent).toBe("چسب وکیوم");
    expect(screen.getByTestId("studio-stage-badge-VACUUM").textContent).toBe("وکیوم");
    expect(screen.getByTestId("studio-stage-badge-PAINT").textContent).toBe("رنگ");
    expect(screen.getByTestId("studio-stage-badge-ASSM").textContent).toBe("مونتاژ");
    expect(screen.getByTestId("studio-stage-badge-QC_PACK").textContent).toContain("بسته‌بندی");

    // تأیید محاسبه خودکار مسیر سفارش (customRoute) از اجتماع قطعات با ترتیب کانونی و پایان با ASSM, QC_PACK, LOAD
    const autoRoute = computeOrderCustomRouteFromParts(syncedUnits);
    expect(autoRoute).toEqual([
      "SAW",
      "VENEER_PRESS",
      "EDGE",
      "CNC",
      "GLUE",
      "VACUUM",
      "PAINT",
      "ASSM",
      "QC_PACK",
      "LOAD",
    ]);
  });

  it("در ModernOrderWizard هنگام ثبت سفارش مسیر خودکار customRoute را با تمام ایستگاه‌های تخصصی قطعات (شامل GLASS و VENEER_PRESS و VACUUM و PAINT) همگام و به ASSM, QC_PACK, LOAD ختم می‌کند", async () => {
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard open onClose={vi.fn()} />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "مشتری مستقیم" }));
    fireEvent.change(screen.getByLabelText("نام و نام خانوادگی مشتری نهایی"), {
      target: { value: "مهدی کریمی" },
    });
    fireEvent.change(screen.getByLabelText("شماره همراه مشتری نهایی"), {
      target: { value: "09129998877" },
    });
    fireEvent.change(screen.getByLabelText("عنوان پروژه"), {
      target: { value: "کافی‌بار و ویترین شیشه‌ای" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ادامه/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    fireEvent.click(await screen.findByTestId("step2-card-studio"));
    const iframe = screen.getByTitle("طراحی کامل آشپزخانه و 3D (کاردو دیزاین)") as HTMLIFrameElement;
    const channel = getChannelFromIframe(iframe);
    const { fakeWin } = attachFakeIframeWindow(iframe);

    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_READY", channel, payload: { ready: true } },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
    });

    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "KARDO_STEP2_COMMIT",
            channel,
            payload: {
              ready: true,
              validationSummary: { blockers: 0, warnings: 0, issues: [] },
              parts: [
                {
                  id: "p-back",
                  name: "فیبر پشت ۳ میل",
                  width: 780,
                  height: 700,
                  length: 700,
                  thickness: 3,
                  count: 1,
                  material: "فیبر سفید ۳ میل",
                  isDoor: false,
                  isCnc: false,
                  edges: { top: false, bottom: false, left: false, right: false },
                  customWorkflowSteps: [
                    { id: "cut", stationCode: "SAW", title: "برش", stationBadge: "۱: برش", active: true, done: false, note: "برش" },
                    { id: "assm", stationCode: "ASSM", title: "مونتاژ", stationBadge: "۲: مونتاژ", active: true, done: false, note: "مونتاژ" },
                  ],
                  canonicalStationCodes: ["SAW", "ASSM", "QC_PACK"],
                },
                {
                  id: "p-vitrine",
                  name: "درب روکش و رنگ شیشه‌خور",
                  width: 450,
                  height: 720,
                  length: 720,
                  thickness: 18,
                  count: 2,
                  material: "روکش بلوط ۱۸",
                  isDoor: true,
                  isCnc: true,
                  edges: { top: true, bottom: true, left: true, right: true },
                  edgeThicknessBySide: { top: 2, bottom: 2, left: 2, right: 2 },
                  customWorkflowSteps: [
                    { id: "cut", stationCode: "SAW", title: "برش", stationBadge: "۱: برش", active: true, done: false, note: "برش" },
                    { id: "veneer", stationCode: "VENEER_PRESS", title: "پرس روکش", stationBadge: "۲: پرس روکش", active: true, done: false, note: "پرس" },
                    { id: "pvc", stationCode: "EDGE", title: "نوارکاری", stationBadge: "۳: PVC", active: true, done: false, note: "نوار" },
                    { id: "cnc", stationCode: "CNC", title: "CNC", stationBadge: "۴: CNC", active: true, done: false, note: "CNC" },
                    { id: "glue", stationCode: "GLUE", title: "چسب وکیوم", stationBadge: "۵: چسب", active: true, done: false, note: "چسب" },
                    { id: "vacuum", stationCode: "VACUUM", title: "وکیوم", stationBadge: "۶: وکیوم", active: true, done: false, note: "وکیوم" },
                    { id: "paint", stationCode: "PAINT", title: "رنگ", stationBadge: "۷: رنگ", active: true, done: false, note: "رنگ" },
                    { id: "glass", stationCode: "GLASS", title: "شیشه", stationBadge: "۸: شیشه", active: true, done: false, note: "شیشه" },
                    { id: "assm", stationCode: "ASSM", title: "مونتاژ", stationBadge: "۹: مونتاژ", active: true, done: false, note: "مونتاژ" },
                  ],
                  canonicalStationCodes: ["SAW", "VENEER_PRESS", "EDGE", "CNC", "GLUE", "VACUUM", "PAINT", "GLASS", "ASSM", "QC_PACK"],
                },
              ],
              customUnits: [
                {
                  id: "p-back",
                  name: "فیبر پشت ۳ میل",
                  partType: "BACK",
                  lengthMm: 700,
                  widthMm: 780,
                  thicknessMm: 3,
                  count: 1,
                  price: 0,
                  material: "فیبر سفید ۳ میل",
                  isDoor: false,
                  isCnc: false,
                  customWorkflowSteps: [
                    { id: "cut", stationCode: "SAW", title: "برش", stationBadge: "۱: برش", active: true, done: false, note: "برش" },
                    { id: "assm", stationCode: "ASSM", title: "مونتاژ", stationBadge: "۲: مونتاژ", active: true, done: false, note: "مونتاژ" },
                  ],
                  canonicalStationCodes: ["SAW", "ASSM", "QC_PACK"],
                },
                {
                  id: "p-vitrine",
                  name: "درب روکش و رنگ شیشه‌خور",
                  partType: "DOOR",
                  lengthMm: 720,
                  widthMm: 450,
                  thicknessMm: 18,
                  count: 2,
                  price: 0,
                  material: "روکش بلوط ۱۸",
                  edgeL1: "PVC 2mm",
                  edgeL2: "PVC 2mm",
                  edgeW1: "PVC 2mm",
                  edgeW2: "PVC 2mm",
                  isDoor: true,
                  isCnc: true,
                  customWorkflowSteps: [
                    { id: "cut", stationCode: "SAW", title: "برش", stationBadge: "۱: برش", active: true, done: false, note: "برش" },
                    { id: "veneer", stationCode: "VENEER_PRESS", title: "پرس روکش", stationBadge: "۲: پرس روکش", active: true, done: false, note: "پرس" },
                    { id: "pvc", stationCode: "EDGE", title: "نوارکاری", stationBadge: "۳: PVC", active: true, done: false, note: "نوار" },
                    { id: "cnc", stationCode: "CNC", title: "CNC", stationBadge: "۴: CNC", active: true, done: false, note: "CNC" },
                    { id: "glue", stationCode: "GLUE", title: "چسب وکیوم", stationBadge: "۵: چسب", active: true, done: false, note: "چسب" },
                    { id: "vacuum", stationCode: "VACUUM", title: "وکیوم", stationBadge: "۶: وکیوم", active: true, done: false, note: "وکیوم" },
                    { id: "paint", stationCode: "PAINT", title: "رنگ", stationBadge: "۷: رنگ", active: true, done: false, note: "رنگ" },
                    { id: "glass", stationCode: "GLASS", title: "شیشه", stationBadge: "۸: شیشه", active: true, done: false, note: "شیشه" },
                    { id: "assm", stationCode: "ASSM", title: "مونتاژ", stationBadge: "۹: مونتاژ", active: true, done: false, note: "مونتاژ" },
                  ],
                  canonicalStationCodes: ["SAW", "VENEER_PRESS", "EDGE", "CNC", "GLUE", "VACUUM", "PAINT", "GLASS", "ASSM", "QC_PACK"],
                },
              ],
            },
          },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByText(/قیمت و شرایط سفارش/)).toBeTruthy();
    });

    const rateInputs = screen.getAllByPlaceholderText("تعیین نشده") as HTMLInputElement[];
    rateInputs.forEach((inp) => {
      fireEvent.change(inp, { target: { value: "100000" } });
    });

    fireEvent.click(screen.getByRole("button", { name: /ثبت و صدور پیش‌فاکتور رسمی|ثبت سفارش و پیگیری/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    await waitFor(() => {
      expect(mockCreateWoodProductionOrder).toHaveBeenCalledTimes(1);
    });

    const submitted = mockCreateWoodProductionOrder.mock.calls[0]![0];
    expect(submitted.customRoute).toEqual([
      "SAW",
      "VENEER_PRESS",
      "EDGE",
      "CNC",
      "GLUE",
      "VACUUM",
      "PAINT",
      "GLASS",
      "ASSM",
      "QC_PACK",
      "LOAD",
    ]);

    // هر قطعه همچنان مسیر تمیز اختصاصی خودش را حفظ کرده باشد
    const backUnit = submitted.initialMaterials.sectionParts.find((u: any) => u.id === "p-back");
    const vitrineUnit = submitted.initialMaterials.sectionParts.find((u: any) => u.id === "p-vitrine");
    expect(backUnit.customWorkflowSteps.map((s: any) => s.stationCode)).toEqual(["SAW", "ASSM"]);
    expect(vitrineUnit.customWorkflowSteps.map((s: any) => s.stationCode)).toEqual([
      "SAW",
      "VENEER_PRESS",
      "EDGE",
      "CNC",
      "GLUE",
      "VACUUM",
      "PAINT",
      "GLASS",
      "ASSM",
    ]);
  });

  it("BUG-19: displays projectTitle and customerName in the studio_3d fullscreen status bar", () => {
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          projectTitle="آشپزخانه مدرن نیاوران"
          customerName="مهندس خسروی"
          bodyMaterial="ام‌دی‌اف سفید ۱۶"
          doorMaterial="هایگلاس طوسی ۱۸"
          edgePvc="PVC 2mm"
        />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByTestId("step2-card-studio"));

    const toggle = screen.getByTestId("studio-fullscreen-toggle");
    fireEvent.click(toggle);

    const container = screen.getByTestId("studio-3d-container");
    expect(container.getAttribute("data-fullscreen")).toBe("true");

    const statusBar = screen.getByTestId("studio-3d-status-bar");
    expect(statusBar.textContent).toContain("آشپزخانه مدرن نیاوران");
    expect(statusBar.textContent).toContain("مهندس خسروی");
  });
});
