import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TestBlumStep2Container } from "./TestBlumStep2Container";
import { ModernOrderWizard } from "../modern-order-wizard";
import { matchMaterialToInventoryProduct } from "./material-auto-match";
import type { Product } from "@/lib/types";
import type { CustomPartItem } from "@/lib/wood-order-types";

const mockCreateWoodProductionOrder = vi.fn();
const mockGetProducts = vi.fn();
const mockSearchProducts = vi.fn();
const mockCheckWoodMaterialsStock = vi.fn();
const mockCheckFormulaStock = vi.fn();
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
  getWarehouses: vi.fn().mockResolvedValue([
    { id: "wh-1", code: "MAIN", name: "انبار مرکزی", isActive: true },
    { id: "wh-2", code: "YARD", name: "انبار ورق ۲", isActive: true },
  ]),
  checkFormulaStock: (...args: any[]) => mockCheckFormulaStock(...args),
  checkWoodMaterialsStock: (...args: any[]) => mockCheckWoodMaterialsStock(...args),
  getProducts: (...args: any[]) => mockGetProducts(...args),
  searchProducts: (...args: any[]) => mockSearchProducts(...args),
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
  mockCreateWoodProductionOrder.mockReset().mockResolvedValue({
    id: "ord-overhaul-1",
    code: "OVR-101",
    status: "DRAFT",
    intakeStage: "READY_FOR_PRODUCTION",
  });
  mockGetProducts.mockReset().mockResolvedValue([]);
  mockSearchProducts.mockReset().mockResolvedValue([]);
  mockCheckFormulaStock.mockReset().mockResolvedValue(null);
  mockCheckWoodMaterialsStock.mockReset().mockResolvedValue({
    hasShortage: false,
    feasibilityStatus: "READY_FOR_PRODUCTION",
    warehouseScope: "ALL",
    materials: [
      {
        productId: "p-white-16",
        materialName: "ام‌دی‌اف پاک‌چوب سفید ۱۶ میل",
        unit: "ورق",
        requiredQty: 2,
        stockQty: 12,
        shortageQty: 0,
        status: "AVAILABLE",
        warehouses: [
          { warehouseId: "wh-1", warehouseName: "انبار مرکزی", stockQty: 8 },
          { warehouseId: "wh-2", warehouseName: "انبار ورق ۲", stockQty: 4 },
        ],
      },
    ],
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

function getIframeUrl(iframe: HTMLIFrameElement): URL {
  const src = iframe.getAttribute("src") || "";
  return new URL(src, "http://localhost:3001");
}

const SAMPLE_CATALOG: Product[] = [
  { id: "p-white-16", name: "ورق MDF ملامینه سفید صابونی ۱۶ میل", sku: "W16", unit: "ورق", thicknessMm: 16, material: "MDF ملامینه", color: "سفید" } as Product,
  { id: "p-raw-18", name: "ورق MDF خام واناچای ۱۸ میل", sku: "R18", unit: "ورق", thicknessMm: 18, material: "MDF خام" } as Product,
  { id: "p-oak-18", name: "ورق MDF روکش بلوط طبیعی ۱۸ میل", sku: "O18", unit: "ورق", thicknessMm: 18, material: "روکش بلوط" } as Product,
  { id: "p-walnut-18", name: "ورق MDF روکش گردو آمریکایی ۱۸ میل", sku: "WN18", unit: "ورق", thicknessMm: 18, material: "روکش گردو" } as Product,
  { id: "p-pvc-16", name: "ورق PVC ضدآب فومیزه ۱۶ میل", sku: "PVC16", unit: "ورق", thicknessMm: 16, material: "PVC ضدآب" } as Product,
  { id: "p-fiber-3", name: "فیبر پشت کابینت سفید ۳ میل", sku: "F3", unit: "ورق", thicknessMm: 3, material: "فیبر HDF" } as Product,
  { id: "p-hinge", name: "لولا گازور آرام‌بند سفید", sku: "H1", unit: "عدد" } as Product,
];

describe("Squad 4: Step 2/3 Overhaul (Fullscreen, HardwareScope, Auto-Match, Clear CNC, All-Warehouses Stock)", () => {
  it("auto-matches all 6 standard workshop material families accurately without thickness/family bleed", () => {
    expect(matchMaterialToInventoryProduct("ام‌دی‌اف سفید ۱۶ میل", 16, SAMPLE_CATALOG)?.id).toBe("p-white-16");
    expect(matchMaterialToInventoryProduct("MDF خام ۱۸", 18, SAMPLE_CATALOG)?.id).toBe("p-raw-18");
    expect(matchMaterialToInventoryProduct("روکش بلوط ۱۸ میل", 18, SAMPLE_CATALOG)?.id).toBe("p-oak-18");
    expect(matchMaterialToInventoryProduct("ام‌دی‌اف گردو ۱۸ میل", 18, SAMPLE_CATALOG)?.id).toBe("p-walnut-18");
    expect(matchMaterialToInventoryProduct("PVC ضدآب روشویی ۱۶", 16, SAMPLE_CATALOG)?.id).toBe("p-pvc-16");
    expect(matchMaterialToInventoryProduct("فیبر پشت ۴ میل", 4, SAMPLE_CATALOG)?.id).toBe("p-fiber-3");
    // Thickness mismatch must not cross-match
    expect(matchMaterialToInventoryProduct("ام‌دی‌اف سفید ۱۸ میل", 18, [SAMPLE_CATALOG[0]!])).toBeNull();
  });

  it("supports studio_3d fullscreen toggle button, Escape key exit, KARDO_STEP2_TOGGLE_FULLSCREEN, and passes hardwareScope via query/INIT/CONTEXT_UPDATE while zeroing hinges/hardware when NONE", async () => {
    const onStudioSync = vi.fn();
    const qc = createQueryClient();

    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          orderName="تست تمام‌صفحه"
          mode="studio_3d"
          hardwareScope="NONE"
          onStudioSync={onStudioSync}
        />
      </QueryClientProvider>,
    );

    const iframe = screen.getByTitle("طراحی کامل آشپزخانه و 3D (کاردو دیزاین)") as HTMLIFrameElement;
    const url = getIframeUrl(iframe);
    const channel = url.searchParams.get("channel")!;
    expect(url.searchParams.get("hardwareScope")).toBe("NONE");

    const { fakeWin, postMessage } = attachFakeIframeWindow(iframe);
    const container = screen.getByTestId("studio-3d-container");
    const fsBtn = screen.getByTestId("studio-fullscreen-toggle");

    expect(container.getAttribute("data-fullscreen")).toBe("false");
    expect(fsBtn.textContent).toContain("تمام صفحه");

    // Click button to enter fullscreen
    fireEvent.click(fsBtn);
    expect(container.getAttribute("data-fullscreen")).toBe("true");
    expect(container.className).toContain("fixed");
    expect(container.className).toContain("z-[90]");
    expect(fsBtn.textContent).toContain("خروج از تمام صفحه");

    // Press Escape to exit fullscreen
    fireEvent.keyDown(window, { key: "Escape" });
    expect(container.getAttribute("data-fullscreen")).toBe("false");

    // Iframe READY handshake -> INIT contains hardwareScope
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
    expect(postMessage.mock.calls[0]![0].type).toBe("KARDO_STEP2_INIT");
    expect(postMessage.mock.calls[0]![0].payload.hardwareScope).toBe("NONE");

    // Iframe KARDO_STEP2_TOGGLE_FULLSCREEN enters fullscreen
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "KARDO_STEP2_TOGGLE_FULLSCREEN", channel, payload: {} },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
    });
    expect(container.getAttribute("data-fullscreen")).toBe("true");

    // SYNC while hardwareScope === "NONE" forces hingesCount: 0 and hardwareLines: []
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "KARDO_STEP2_SYNC",
            channel,
            payload: {
              parts: [
                {
                  id: "p1",
                  name: "بدنه",
                  width: 560,
                  height: 720,
                  length: 720,
                  thickness: 16,
                  count: 2,
                  material: "MDF سفید ۱۶ میل",
                },
              ],
              customUnits: [],
              suggestedMetrics: {
                bodySheets: 1,
                doorSheets: 0,
                pvcMeters: 4,
                hingesCount: 12,
                cncOpsCount: 0,
                claimedOffcutIds: [],
              },
              hardwareLines: [{ code: "HINGE", title: "لولا", unit: "عدد", quantity: 12, unitPriceStored: 50000 }],
            },
          },
          origin: window.location.origin,
          source: fakeWin,
        }),
      );
    });

    expect(onStudioSync).toHaveBeenCalledTimes(1);
    const syncedPayload = onStudioSync.mock.calls[0]![0];
    expect(syncedPayload.suggestedMetrics.hingesCount).toBe(0);
    expect(syncedPayload.hardwareLines).toEqual([]);

    // Changing hardwareScope prop dispatches KARDO_STEP2_CONTEXT_UPDATE
    rerender(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          orderName="تست تمام‌صفحه"
          mode="studio_3d"
          hardwareScope="WORKSHOP"
          onStudioSync={onStudioSync}
        />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      const ctxCalls = postMessage.mock.calls.filter(
        ([m]) => m?.type === "KARDO_STEP2_CONTEXT_UPDATE",
      );
      expect(ctxCalls.length).toBeGreaterThan(0);
      expect(ctxCalls[ctxCalls.length - 1]![0].payload.hardwareScope).toBe("WORKSHOP");
    });
  });

  it("auto-matches materials on load and renders compact single-line chip with تغییر button", async () => {
    mockGetProducts.mockResolvedValue(SAMPLE_CATALOG);
    const qc = createQueryClient();

    render(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          orderName="پروژه تطبیق خودکار"
          mode="nesting"
          initialParts={[
            {
              id: "p-body",
              name: "بدنه سفید",
              width: 560,
              height: 720,
              length: 720,
              thickness: 16,
              count: 2,
              material: "ام‌دی‌اف سفید ۱۶ میل",
            },
            {
              id: "p-back",
              name: "فیبر پشت",
              width: 560,
              height: 720,
              length: 720,
              thickness: 3,
              count: 1,
              material: "فیبر پشت ۳ میل",
            },
          ]}
        />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      const mapping = screen.getByTestId("step2-material-mapping");
      expect(mapping.textContent).toContain("✅");
      expect(mapping.textContent).toContain("ورق MDF ملامینه سفید صابونی ۱۶ میل");
      expect(mapping.textContent).toContain("فیبر پشت کابینت سفید ۳ میل");
    });

    // No open combobox until user clicks تغییر
    expect(screen.queryByRole("combobox")).toBeNull();
    const changeBtns = screen.getAllByRole("button", { name: "تغییر" });
    expect(changeBtns.length).toBe(2);
    fireEvent.click(changeBtns[0]!);
    expect(screen.getByRole("combobox")).toBeTruthy();
  });

  it("filters out manual carcass drill holes from CNC list, renders clear Persian CNC chips with top-5 toggle, queries all-warehouses stock, and hides all hardware when hardwareScope=NONE", async () => {
    const customUnits: CustomPartItem[] = [
      // Plain carcass with manual shelf-pin drill -> MUST NOT show as CNC!
      {
        id: "carcass-plain-1",
        name: "دیواره بدنه ساده",
        partType: "CARCASS",
        lengthMm: 720,
        widthMm: 560,
        thicknessMm: 16,
        count: 4,
        material: "ام‌دی‌اف سفید ۱۶ میل",
        isCnc: true,
        designOps: [
          {
            id: "shelf-pins",
            partKey: "carcass-plain-1",
            face: "FRONT",
            type: "DRILL",
            label: "سوراخ پین طبقه",
            geometryIds: [],
            depthMm: 10,
            depthSource: "SUGGESTED" as any,
            depthReference: "FRONT_FACE",
            toolFamily: null,
            passes: 1,
            passDepthMm: 10,
            order: 1,
            prerequisite: [],
            requiresApproval: false,
          },
        ],
      },
      // 6 genuine CNC pieces to verify clear Persian chips + top-5 expand toggle
      ...[
        { id: "cnc-1", name: "درب کابینت کلاسیک ۱", label: "طرح قاب شیکر", type: "GROOVE" as const },
        { id: "cnc-2", name: "طاقچه قوسی", label: "برش قوس دایره‌ای", type: "PROFILE" as const },
        { id: "cnc-3", name: "کف هوایی نوری", label: "شیار لاینر LED", type: "GROOVE" as const },
        { id: "cnc-4", name: "صفحه سینک", label: "برش لگن سینک", type: "PROFILE" as const },
        { id: "cnc-5", name: "پنل گوشه فارسی", label: "فارسی‌بر ۴۵ درجه", type: "PROFILE" as const },
        { id: "cnc-6", name: "درب ویترین شیشه‌خور", label: "نشیمن شیشه‌خور", type: "POCKET" as const },
      ].map((c) => ({
        id: c.id,
        name: c.name,
        partType: "DOOR" as const,
        lengthMm: 716,
        widthMm: 396,
        thicknessMm: 18,
        count: 1,
        material: "MDF خام ۱۸ میل",
        isDoor: true,
        isCnc: true,
        designOps: [
          {
            id: `op-${c.id}`,
            partKey: c.id,
            face: "FRONT" as const,
            type: c.type,
            label: c.label,
            geometryIds: [],
            depthMm: 6,
            depthSource: "MODEL_FORMULA" as const,
            depthReference: "FRONT_FACE" as const,
            toolFamily: "V_BIT",
            passes: 1,
            passDepthMm: 6,
            order: 1,
            prerequisite: [],
            requiresApproval: true,
          },
        ],
      })),
    ];

    localStorage.setItem(
      "kardo_wood_wizard_draft_v3:new",
      JSON.stringify({
        savedAt: new Date().toISOString(),
        wizardVersion: 3,
        currentStep: 2,
        projectOrigin: "DIRECT",
        customerName: "مهدی رضایی",
        customerPhone: "09123334455",
        projectTitle: "پروژه تست CNC و انبار",
        hardwareScope: "NONE",
        hardwareBrand: "بلوم اتریش",
        hingesCustomCount: 24,
        technicalReadinessStatus: "READY_DESIGN",
        customUnits,
      }),
    );

    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard open onClose={vi.fn()} />
      </QueryClientProvider>,
    );

    expect(screen.queryByText("پیش‌نویس قبلی سفارش در این مرورگر یافت شد")).toBeNull();
    fireEvent.click(screen.getByTestId("wizard-open-drafts-btn"));
    fireEvent.click(await screen.findByRole("button", { name: "بازیابی پیش‌نویس" }));

    // 1. CNC Card shows ONLY the 6 genuine CNC parts (plain carcass filtered out)
    const cncCard = await screen.findByTestId("step2-cnc-parts-card");
    expect(cncCard.textContent).toContain("قطعات دارای عملیات ماشین‌کاری CNC (۶ قطعه)");
    expect(cncCard.textContent).not.toContain("دیواره بدنه ساده");
    expect(cncCard.textContent).toContain("طرح قاب درب");
    expect(cncCard.textContent).toContain("برش قوس");
    expect(cncCard.textContent).toContain("شیار LED");
    expect(cncCard.textContent).toContain("برش لگن");
    expect(cncCard.textContent).toContain("فارسی‌بر ۴۵°");
    expect(cncCard.textContent).not.toContain("درب ویترین شیشه‌خور");

    // Expand toggle shows 6th CNC part
    fireEvent.click(screen.getByTestId("toggle-all-cnc-parts"));
    expect(cncCard.textContent).toContain("درب ویترین شیشه‌خور");
    expect(cncCard.textContent).toContain("نشیمن شیشه‌خور");

    // 2. Automatic all-warehouses stock check runs without BOM or single warehouse
    await waitFor(() => {
      expect(mockCheckWoodMaterialsStock).toHaveBeenCalled();
      const callArg = mockCheckWoodMaterialsStock.mock.calls[0]![0];
      expect(callArg.warehouseId).toBe("ALL");
      expect(callArg.materials.length).toBeGreaterThan(0);
    });
    const stockCard = screen.getByTestId("step2-all-warehouses-stock-card");
    expect(stockCard.textContent).toContain("استعلام خودکار موجودی در کل انبارها");
    expect(stockCard.textContent).toContain("انبار مرکزی: ۸");
    expect(stockCard.textContent).toContain("انبار ورق ۲: ۴");

    // 3. Advance to Step 3 -> hardware row & summary MUST be completely hidden when hardwareScope === "NONE"
    fireEvent.click(screen.getByRole("button", { name: /ادامه/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    await screen.findByText("قیمت و شرایط سفارش");

    expect(screen.queryByText(/لولا و مکانیزم/)).toBeNull();
    expect(screen.queryByText(/یراق و لولا/)).toBeNull();

    for (const inp of screen.getAllByPlaceholderText("تعیین نشده")) {
      fireEvent.change(inp, { target: { value: "250000" } });
    }
    fireEvent.click(screen.getByRole("button", { name: /ثبت و صدور پیش‌فاکتور رسمی/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    await waitFor(() => {
      expect(mockCreateWoodProductionOrder).toHaveBeenCalledTimes(1);
    });
    const submitted = mockCreateWoodProductionOrder.mock.calls[0]![0];
    expect(submitted.notes).toContain("[بدون لولا و یراق‌آلات]");
    expect(submitted.notes).not.toContain("[یراق:");
    expect(submitted.initialMaterials.hardwareBrand).toBe("");
  }, 15000);

  it("shows clear Persian network message instead of خطای غیرمنتظره when order submit fails due to offline backend", async () => {
    mockCreateWoodProductionOrder.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    localStorage.setItem(
      "kardo_wood_wizard_draft_v3:new",
      JSON.stringify({
        savedAt: new Date().toISOString(),
        wizardVersion: 3,
        currentStep: 3,
        projectOrigin: "DIRECT",
        customerName: "سارا احمدی",
        customerPhone: "09120009988",
        projectTitle: "کابینت تست خطای شبکه",
        hardwareScope: "NONE",
        technicalReadinessStatus: "READY_DESIGN",
        customUnits: [
          {
            id: "u1",
            name: "بدنه",
            partType: "CARCASS",
            lengthMm: 720,
            widthMm: 560,
            thicknessMm: 16,
            count: 2,
            material: "MDF سفید ۱۶ میل",
          },
        ],
      }),
    );

    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard open onClose={vi.fn()} />
      </QueryClientProvider>,
    );

    expect(screen.queryByText("پیش‌نویس قبلی سفارش در این مرورگر یافت شد")).toBeNull();
    fireEvent.click(screen.getByTestId("wizard-open-drafts-btn"));
    fireEvent.click(await screen.findByRole("button", { name: "بازیابی پیش‌نویس" }));
    await screen.findByText("قیمت و شرایط سفارش");

    for (const inp of screen.getAllByPlaceholderText("تعیین نشده")) {
      fireEvent.change(inp, { target: { value: "100000" } });
    }
    fireEvent.click(screen.getByRole("button", { name: /ثبت و صدور پیش‌فاکتور رسمی/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    await waitFor(() => {
      expect(mockToastError).toHaveBeenCalled();
    });
    const errMsg = String(mockToastError.mock.calls[0]![0]);
    expect(errMsg).toContain("ارتباط با سرور برقرار نشد؛ لطفاً اتصال بک‌اند را بررسی کنید.");
    expect(errMsg).not.toContain("خطای غیرمنتظره");
  });
});
