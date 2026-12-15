import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();

vi.mock("sonner", () => ({
  toast: {
    error: (...args: unknown[]) => mockToastError(...args),
    success: (...args: unknown[]) => mockToastSuccess(...args),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock("@/lib/api", () => ({
  getDesignTemplates: vi.fn().mockResolvedValue([]),
  saveDesignTemplate: vi.fn(),
}));

import { DesignGallery } from "./design-gallery";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

beforeEach(() => {
  mockToastError.mockReset();
  mockToastSuccess.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("DesignGallery", () => {
  it("هنگام مسدود بودن طراحی (readiness.design === BLOCKED) ثبت در سفارش را مسدود کرده و toast.error فارسی نمایش می‌دهد", () => {
    const onApply = vi.fn();
    render(
      <DesignGallery
        productType="DOOR"
        defaultWidth={100}
        defaultHeight={716}
        defaultThickness={18}
        canManageLibrary={false}
        initialTemplateCode="KD-DOOR-SHAKER"
        initialParams={{ width: 100, borderLeft: 80, borderRight: 80 }}
        onApply={onApply}
        onClose={vi.fn()}
      />,
    );

    const applyBtn = screen.getByRole("button", { name: /افزودن .* به سفارش/ });
    fireEvent.click(applyBtn);

    expect(onApply).not.toHaveBeenCalled();
    expect(mockToastError).toHaveBeenCalledTimes(1);
    expect(String(mockToastError.mock.calls[0]?.[0] ?? "")).toContain("مسدود");
  });

  it("در صورت وجود `previewTarget` هر دو پیش‌نمایش و پنل ثبت سفارش را داخل آن portal می‌کند و ستون اصلی تمام‌عرض می‌ماند", () => {
    const targetDiv = document.createElement("div");
    targetDiv.setAttribute("data-testid", "external-preview-target");
    document.body.appendChild(targetDiv);

    try {
      const { container } = render(
        <DesignGallery
          productType="DOOR"
          defaultWidth={400}
          defaultHeight={716}
          defaultThickness={18}
          previewTarget={targetDiv}
          canManageLibrary={false}
          onApply={vi.fn()}
          onClose={vi.fn()}
        />,
      );

      // هر دو <DesignPreview> و پنل ثبت (نام یونیت، تیراژ، دکمه ثبت) داخل previewTarget رندر شده‌اند
      expect(within(targetDiv).getByLabelText("نام یونیت / موقعیت در سفارش")).toBeTruthy();
      expect(within(targetDiv).getByLabelText("تیراژ مستقل این ردیف")).toBeTruthy();
      expect(within(targetDiv).getByRole("button", { name: /افزودن .* به سفارش/ })).toBeTruthy();
      expect(within(targetDiv).getByLabelText(/پیش‌نمایش/)).toBeTruthy();

      // داخل بدنه اصلی گالری نباید ستون تودرتوی lg:col-span-5 یا lg:col-span-7 وجود داشته باشد
      expect(container.querySelector(".lg\\:col-span-5")).toBeNull();
      expect(container.querySelector(".lg\\:col-span-7")).toBeNull();
    } finally {
      targetDiv.remove();
    }
  });

  it("وقتی `productType` خالی یا تنظیم‌نشده است، فیلتر خانواده را روی ALL قرار می‌دهد تا کابینت، کمد و درب همگی دیده شوند", () => {
    render(
      <DesignGallery
        productType=""
        defaultWidth={400}
        defaultHeight={716}
        defaultThickness={18}
        canManageLibrary={false}
        onApply={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const familySelect = screen.getByLabelText("نوع محصول") as HTMLSelectElement;
    expect(familySelect.value).toBe("ALL");

    // هم یونیت کابینت و هم درب در کاتالوگ قابل مشاهده هستند
    expect(screen.getAllByText(/یونیت کابینت زمینی/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/درب تخت/).length).toBeGreaterThan(0);

    // بدون پاس دادن productType نیز باید ALL باشد
    cleanup();
    render(
      <DesignGallery
        defaultWidth={400}
        defaultHeight={716}
        defaultThickness={18}
        canManageLibrary={false}
        onApply={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect((screen.getByLabelText("نوع محصول") as HTMLSelectElement).value).toBe("ALL");
  }, 15_000);

  it("کاتالوگ ۳۴ مدل درب CNC پلاس چوب را همراه مدل‌های داخلی نشان می‌دهد و انتخاب DN 2030 یا DL 2094 را با الگوی یک‌تکه CNC ثبت می‌کند", () => {
    const onApply = vi.fn();
    render(
      <DesignGallery
        productType="DOOR"
        defaultWidth={400}
        defaultHeight={716}
        defaultThickness={18}
        canManageLibrary={false}
        onApply={onApply}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText(/کاتالوگ درب‌های CNC پلاس چوب \(۳۴ مدل\)/)).toBeTruthy();
    expect(screen.getAllByText(/درب تخت/).length).toBeGreaterThan(0);

    // انتخاب DN 2030 و اختصاص رنگ RAL 9010
    fireEvent.click(screen.getByRole("button", { name: /انتخاب طرح DN 2030/ }));
    fireEvent.click(screen.getByRole("button", { name: /باز کردن پالت RAL/ }));
    fireEvent.click(screen.getByRole("button", { name: /انتخاب رنگ RAL 9010/ }));

    fireEvent.click(screen.getByRole("button", { name: /افزودن .* به سفارش/ }));
    expect(onApply).toHaveBeenCalledTimes(1);
    const [parts1, build1] = onApply.mock.calls[0] as [Array<Record<string, unknown>>, { templateCode: string; cncOps: unknown[] }];
    expect(build1.templateCode).toBe("KD-CAB-DOOR-SHAKER-CNC");
    expect(build1.cncOps.length).toBeGreaterThan(0);
    expect(parts1).toHaveLength(1);
    expect(parts1[0]?.doorModelCode).toBe("DN 2030");
    expect(parts1[0]?.ralCode).toBe("RAL 9010");
    expect(parts1[0]?.isCnc).toBe(true);
  }, 15_000);
});
