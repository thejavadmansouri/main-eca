import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  TestBlumStep2Container,
  sanitizeStudioDesignSnapshot,
} from "./TestBlumStep2Container";
import { rawPartToCustomPart } from "./ParametricDesignBranch";
import type { CustomPartItem } from "@/lib/wood-order-types";
import { ModernOrderWizard, buildWizardCuttingRows } from "../modern-order-wizard";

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
  localStorage.clear();
  mockCreateWoodProductionOrder.mockReset();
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
  return url.searchParams.get("channel") || "";
}

describe("Gate 2 Regression Probes: Wizard Bridge Security & Anti-Spoofing", () => {
  it("rejects null event.source, 'null' origin, wrong event.source, untrusted origin, and mismatched channel", async () => {
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container mode="studio_3d" />
      </QueryClientProvider>,
    );

    const iframe = screen.getByTitle("طراحی کامل آشپزخانه و 3D (کاردو دیزاین)") as HTMLIFrameElement;
    const channel = getChannelFromIframe(iframe);
    const { fakeWin, postMessage } = attachFakeIframeWindow(iframe);

    await act(async () => {
      // null event.source
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_READY", channel, payload: { ready: true } },
          origin: window.location.origin,
          source: null,
        }),
      );
      // 'null' opaque origin
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_READY", channel, payload: { ready: true } },
          origin: "null",
          source: fakeWin,
        }),
      );
      // wrong event.source
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_READY", channel, payload: { ready: true } },
          origin: window.location.origin,
          source: window,
        }),
      );
      // untrusted origin
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_READY", channel, payload: { ready: true } },
          origin: "https://attacker.example",
          source: fakeWin,
        }),
      );
      // mismatched channel
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_READY", channel: "wrong", payload: { ready: true } },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
    });

    expect(postMessage).not.toHaveBeenCalled();
  });

  it("downgrades lowercase/mixed-case tech_approved and production_ready in sanitizeStudioDesignSnapshot & buildWizardCuttingRows", () => {
    const cleaned = sanitizeStudioDesignSnapshot({
      templateCode: "KD-DOOR",
      templateVersion: "1",
      nameFa: "درب",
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
        production: "tech_approved" as any,
        issues: [],
      },
      partKey: "door-1",
      partName: "درب",
      category: "FRONT",
      geometry: { widthMm: 400, heightMm: 720, unit: "mm", origin: "TOP_LEFT", axes: "X_RIGHT_Y_DOWN", primitives: [] },
      cncOps: [
        {
          id: "op-1",
          partKey: "door-1",
          face: "FRONT",
          type: "GROOVE",
          label: "شیار",
          geometryIds: [],
          depthMm: 5,
          depthSource: "tech_approved" as any,
          depthReference: "FRONT_FACE",
          toolFamily: "V_BIT",
          passes: 1,
          passDepthMm: 5,
          order: 1,
          prerequisite: [],
          requiresApproval: true,
        },
      ],
      route: null,
      material: { core: "MDF", code: "m1", finish: "MDF", displayColor: "#fff", thicknessMm: 18, grain: "NONE", edges: {}, provenance: "MODEL_DEFAULT" },
      workFace: "FRONT",
    });

    expect(cleaned?.cncOps[0]?.depthSource).toBe("SUGGESTED");
    expect(cleaned?.readiness.production).toBe("DESIGN_READY");

    const rows = buildWizardCuttingRows([
      {
        id: "u1",
        name: "درب",
        lengthMm: 720,
        widthMm: 400,
        thicknessMm: 18,
        count: 1,
        material: "MDF 18",
        isDoor: true,
        isCnc: true,
        designSnapshot: {
          templateCode: "KD-DOOR",
          templateVersion: "1",
          nameFa: "درب",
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
            production: "production_ready" as any,
            issues: [],
          },
          partKey: "door-1",
          partName: "درب",
          category: "FRONT",
          geometry: { widthMm: 400, heightMm: 720, unit: "mm", origin: "TOP_LEFT", axes: "X_RIGHT_Y_DOWN", primitives: [] },
          cncOps: [
            {
              id: "op-1",
              partKey: "door-1",
              face: "FRONT",
              type: "GROOVE",
              label: "شیار",
              geometryIds: [],
              depthMm: 5,
              depthSource: "Tech_Approved" as any,
              depthReference: "FRONT_FACE",
              toolFamily: "V_BIT",
              passes: 1,
              passDepthMm: 5,
              order: 1,
              prerequisite: [],
              requiresApproval: true,
            },
          ],
          route: null,
          material: { core: "MDF", code: "m1", finish: "MDF", displayColor: "#fff", thicknessMm: 18, grain: "NONE", edges: {}, provenance: "MODEL_DEFAULT" },
          workFace: "FRONT",
        },
      },
    ]);

    expect((rows[0]!.designSnapshot as any).cncOps[0].depthSource).toBe("SUGGESTED");
    expect((rows[0]!.designSnapshot as any).readiness.production).toBe("DESIGN_READY");
  });

  it("does not advance ModernOrderWizard to Step 3 or apply suggestedMetrics when KARDO_STEP2_COMMIT parts fail validation", async () => {
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard open onClose={vi.fn()} />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "مشتری مستقیم" }));
    fireEvent.change(screen.getByLabelText("نام و نام خانوادگی مشتری نهایی"), {
      target: { value: "علی تست" },
    });
    fireEvent.change(screen.getByLabelText("شماره همراه مشتری نهایی"), {
      target: { value: "09123334455" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ادامه/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    const studioBtn = await screen.findByTestId("step2-card-studio");
    fireEvent.click(studioBtn);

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

    // Send KARDO_STEP2_COMMIT with invalid part (empty material) -> applyImportedParts returns false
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
                  id: "bad-part",
                  name: "قطعه با ابعاد صفر",
                  width: 0,
                  height: 0,
                  length: 0,
                  thickness: 16,
                  count: 1,
                  material: "MDF 16",
                },
              ],
              customUnits: [
                {
                  id: "bad-part",
                  name: "قطعه با ابعاد صفر",
                  lengthMm: 0,
                  widthMm: 0,
                  thicknessMm: 16,
                  count: 1,
                  price: 0,
                  material: "MDF 16",
                },
              ],
              suggestedMetrics: {
                bodySheets: 3,
                doorSheets: 0,
                pvcMeters: 12,
                hingesCount: 0,
                cncOpsCount: 0,
                claimedOffcutIds: [],
              },
            },
          },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
    });

    expect(mockToastError).toHaveBeenCalled();
    expect(screen.queryByText(/قیمت و شرایط سفارش/)).toBeNull();
    expect(screen.queryByText(/در انتظار اندازه‌گیری و تکمیل مشخصات/)).toBeNull();
  });

  it("applies pendingStep2Ral to incoming Plus Choob DN 2030 parts and syncs u.design.params on subsequent RAL changes", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onPartsChange = vi.fn();
    const onCustomUnitsChange = vi.fn();
    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          mode="quick_entry"
          onPartsChange={onPartsChange}
          customUnits={[]}
          onCustomUnitsChange={onCustomUnitsChange}
        />
      </QueryClientProvider>,
    );

    expect(screen.queryAllByTestId("ral-color-section")).toHaveLength(0);

    fireEvent.change(screen.getByLabelText("کد رنگ (RAL) ردیف 1"), { target: { value: "7035" } });
    fireEvent.change(screen.getByLabelText("نوع کنترل ردیف 1"), {
      target: { value: "DOOR" },
    });
    fireEvent.change(screen.getByLabelText("عرض (mm) ردیف 1"), { target: { value: "400" } });
    fireEvent.change(screen.getByLabelText("طول (mm) ردیف 1"), { target: { value: "716" } });
    fireEvent.change(screen.getByLabelText("کد طرح ردیف 1"), { target: { value: "DN 2030" } });
    fireEvent.click(screen.getByRole("button", { name: /چیدمان \(/ }));

    const submittedParts = onPartsChange.mock.calls.at(-1)?.[0] ?? [];
    expect(submittedParts).toHaveLength(1);
    expect(submittedParts[0]?.doorModelCode).toBe("DN 2030");
    expect(submittedParts[0]?.ralCode).toBe("RAL 7035");
    expect(submittedParts[0]?.colorAssignMode).toBe("RAL");
    expect(submittedParts[0]?.isCnc).toBe(true);

    const seededUnit: CustomPartItem = {
      ...rawPartToCustomPart(submittedParts[0]!, 0),
      id: "unit-gate2-ral-sync",
      design: {
        templateCode: "KD-CAB-BASE",
        templateVersion: "1.0.0",
        nameFa: "کابینت",
        family: "CABINET",
        style: "SHAKER_CNC",
        params: { doorModelCode: "DN 2030", ralCode: "RAL 7035", colorAssignMode: "RAL" },
        unit: "mm",
        geometry: { widthMm: 600, heightMm: 720, unit: "mm", origin: "TOP_LEFT", axes: "X_RIGHT_Y_DOWN", primitives: [] },
        parts: [],
        cncOps: [],
        routes: [],
        materials: [],
        colorPalette: {},
        source: { kind: "KARDO_ORIGINAL", label: "کاردو", author: "کاردو", license: "MIT", attributionRequired: false, redistributable: true },
        readiness: { design: "DESIGN_READY", production: "DESIGN_READY", issues: [] },
      },
      designSnapshot: {
        schemaVersion: "1.0",
        templateCode: "KD-CAB-BASE",
        params: { doorModelCode: "DN 2030", ralCode: "RAL 7035", colorAssignMode: "RAL" },
        material: { thicknessMm: 18, displayColor: "#CBD0CC" },
        parts: [],
      } as unknown as CustomPartItem["designSnapshot"],
    };

    rerender(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          mode="quick_entry"
          initialParts={submittedParts}
          onPartsChange={onPartsChange}
          customUnits={[seededUnit]}
          onCustomUnitsChange={onCustomUnitsChange}
        />
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText("کد رنگ (RAL) ردیف 1"), { target: { value: "9010" } });

    const updatedUnits = onCustomUnitsChange.mock.calls.at(-1)?.[0] ?? [];
    const synced = updatedUnits.find((u: { id?: string }) => u.id === "unit-gate2-ral-sync");
    expect(synced?.ralCode).toBe("RAL 9010");
    expect(synced?.design?.params?.ralCode).toBe("RAL 9010");
    expect(synced?.designSnapshot?.material?.displayColor).toBe("#FFFFFF");
  });
});
