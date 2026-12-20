import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ModernOrderWizard } from "../modern-order-wizard";
import { TestBlumStep2Container, DEFAULT_SAW_OPTIMIZER_STATE } from "./TestBlumStep2Container";

const mockCreateWoodProductionOrder = vi.fn();
const mockGetOffcuts = vi.fn();

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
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
  getOffcuts: (...args: any[]) => mockGetOffcuts(...args),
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
    id: "ord-hw-1",
    code: "HW001",
    status: "DRAFT",
    intakeStage: "READY_FOR_PRODUCTION",
  });
  mockGetOffcuts.mockReset().mockResolvedValue([
    {
      id: "off-white-42",
      barcode: "OFC-42",
      materialType: "ام‌دی‌اف سفید صابونی",
      colorCode: "سفید",
      lengthMm: 1600,
      widthMm: 1000,
      thicknessMm: 16,
      shelfLocation: "R2-S4",
      status: "AVAILABLE",
    },
  ]);
});

afterEach(() => {
  cleanup();
});

function createQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

describe("Step 1 Hardware Scope, Draft Persistence & Step 2 Offcut Banner", () => {
  it("renders B2C/B2B origin cards and 3 hardwareScope options, restores hardwareScope from draft, and excludes ASSEMBLY when hardwareScope !== WORKSHOP", async () => {
    localStorage.setItem(
      "kardo_wood_wizard_draft_v3:new",
      JSON.stringify({
        savedAt: new Date().toISOString(),
        wizardVersion: 3,
        currentStep: 1,
        projectOrigin: "DIRECT",
        customerName: "رضا کریمی",
        customerPhone: "09120001122",
        projectTitle: "کابینت تست یراق",
        hardwareScope: "ON_SITE",
        technicalReadinessStatus: "READY_DESIGN",
        customUnits: [
          {
            id: "u-side-1",
            name: "دیواره بدنه",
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

    // بنر قدیمی نباید نمایش داده شود؛ از طریق دکمه «پیش‌نویس‌ها» بازیابی می‌کنیم
    expect(screen.queryByText("پیش‌نویس قبلی سفارش در این مرورگر یافت شد")).toBeNull();
    fireEvent.click(screen.getByTestId("wizard-open-drafts-btn"));
    fireEvent.click(await screen.findByRole("button", { name: "بازیابی پیش‌نویس" }));

    // بررسی انتخاب کارت‌های B2C/B2B و وضعیت یراق بازیابی‌شده
    const directCard = screen.getByRole("button", { name: "مشتری مستقیم" });
    expect(directCard.getAttribute("aria-pressed")).toBe("true");

    const onSiteOption = screen.getByRole("button", { name: /نصب توسط کابینت‌کار در محل پروژه/ });
    expect(onSiteOption.getAttribute("aria-pressed")).toBe("true");

    // تغییر به «بدون لولا و یراق‌آلات» و رفتن به گام ۲ -> گام ۳ -> ثبت سفارش
    const noneOption = screen.getByRole("button", { name: /بدون لولا و یراق‌آلات/ });
    fireEvent.click(noneOption);
    expect(noneOption.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: /ادامه/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));
    // در گام ۲ به گام ۳ برویم
    fireEvent.click(await screen.findByRole("button", { name: /ادامه/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    // بررسی نمایش برچسب وضعیت یراق در خلاصه گام ۳
    await waitFor(() => {
      expect(screen.getByText(/بدون لولا و یراق‌آلات · بدون مونتاژ/)).toBeTruthy();
    });

    // نرخ‌گذاری اقلام باقی‌مانده و ثبت سفارش
    const rateInputs = screen.getAllByPlaceholderText("تعیین نشده") as HTMLInputElement[];
    rateInputs.forEach((inp) => {
      fireEvent.change(inp, { target: { value: "50000" } });
    });

    fireEvent.click(screen.getByRole("button", { name: /ثبت و صدور پیش‌فاکتور رسمی|ثبت سفارش و پیگیری/ }));
    fireEvent.click(await screen.findByTestId("wizard-confirm-proceed-btn"));

    await waitFor(() => {
      expect(mockCreateWoodProductionOrder).toHaveBeenCalledTimes(1);
    });

    const payload = mockCreateWoodProductionOrder.mock.calls[0]![0];
    expect(payload.hardwareScope).toBe("NONE");
    expect(payload.initialMaterials.hardwareScope).toBe("NONE");
    expect(payload.requiredServices).not.toContain("ASSEMBLY");
  }, 15000);

  it("displays a prominent Persian offcut reuse banner in Step 2 with reused parts, offcut barcode, and shelf location", () => {
    expect(DEFAULT_SAW_OPTIMIZER_STATE.useOffcutsFirst).toBe(true);

    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          orderName="آشپزخانه پرتی"
          mode="studio_3d"
          initialParts={[
            {
              id: "part-offcut-1",
              name: "دیواره بدنه",
              width: 560,
              height: 720,
              length: 720,
              count: 2,
              thickness: 16,
              materialId: "generated_persian_mdf",
              material: "MDF سفید ۱۶ میل",
              allowRotation: true,
            },
          ]}
          availableOffcuts={[
            {
              id: "off-white-42",
              barcode: "OFC-42",
              materialType: "ام‌دی‌اف سفید صابونی",
              colorCode: "سفید",
              lengthMm: 1600,
              widthMm: 1000,
              thicknessMm: 16,
              shelfLocation: "R2-S4",
              status: "AVAILABLE",
            },
          ]}
        />
      </QueryClientProvider>,
    );

    const banner = screen.getByTestId("step2-offcut-banner");
    expect(banner.textContent).toContain("پیشنهاد هوشمند بازیافت پرتی انبار");
    expect(banner.textContent).toContain("OFC-42");
    expect(banner.textContent).toContain("قفسه R2-S4");
  });
});
