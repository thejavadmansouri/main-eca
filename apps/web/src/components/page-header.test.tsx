import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Wrench } from "lucide-react";

const exportMocks = vi.hoisted(() => ({
  exportSectionAsPdfOrPrint: vi.fn().mockResolvedValue(true),
  exportVisibleTablesToExcel: vi.fn().mockResolvedValue(3),
  copyVisibleTableToClipboard: vi.fn().mockResolvedValue(3),
  hasVisibleDataTable: vi.fn().mockReturnValue(false),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/machines",
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("@/lib/document-export", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/document-export")>();
  return {
    ...actual,
    ...exportMocks,
  };
});

vi.mock("@/components/share-page-chat-dialog", () => ({
  SharePageChatDialog: ({ open, pageTitle }: { open: boolean; pageTitle: string }) =>
    open ? <div data-testid="share-chat-dialog">{pageTitle}</div> : null,
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

import { PageHeader } from "./page-header";
import { SIDEBAR_PINS_EVENT, getSidebarPinsStorageKey } from "@/lib/sidebar-pins";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.clearAllMocks();
});

describe("PageHeader (Unified Minimal Section & Menu Header)", () => {
  it("renders domain menu trail, page-specific actions, and minimal Print / Refresh toolbar", () => {
    const onRefresh = vi.fn();
    exportMocks.hasVisibleDataTable.mockReturnValue(false);

    render(
      <PageHeader
        title="دستگاه‌ها و سرویس دوره‌ای"
        description="پایش ماشین‌آلات کارگاه"
        icon={Wrench}
        onRefresh={onRefresh}
        actions={<button type="button">دستگاه جدید</button>}
      />,
    );

    expect(screen.getByText("کارگاه و تولید")).toBeTruthy();
    expect(screen.getByText("دستگاه‌ها و سرویس دوره‌ای")).toBeTruthy();
    expect(screen.getByRole("button", { name: "دستگاه جدید" })).toBeTruthy();

    // بدون جدول یا onExportExcel، دکمه اکسل نمایش داده نمی‌شود
    expect(screen.queryByRole("button", { name: "خروجی اکسل" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "به‌روزرسانی بخش" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "چاپ صفحه" }));
    expect(exportMocks.exportSectionAsPdfOrPrint).toHaveBeenCalledWith(
      null,
      expect.objectContaining({
        title: "دستگاه‌ها و سرویس دوره‌ای",
        orientation: "portrait",
      }),
    );
  });

  it("shows Excel button when a table exists or onExportExcel is provided", () => {
    const onExportExcel = vi.fn();
    exportMocks.hasVisibleDataTable.mockReturnValue(true);

    render(
      <PageHeader
        title="لیست دستگاه‌ها"
        icon={Wrench}
        onExportExcel={onExportExcel}
      />,
    );

    const excelBtn = screen.getByRole("button", { name: "خروجی اکسل" });
    fireEvent.click(excelBtn);
    expect(onExportExcel).toHaveBeenCalledTimes(1);
  });

  it("toggles sidebar pin in localStorage, emits sync event, and opens chat share dialog", async () => {
    const pinEventSpy = vi.fn();
    window.addEventListener(SIDEBAR_PINS_EVENT, pinEventSpy);

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(<PageHeader title="دستگاه‌ها و سرویس دوره‌ای" icon={Wrench} />);

    // سنجاق به منو
    const pinBtn = screen.getByRole("button", { name: "سنجاق به منو" });
    fireEvent.click(pinBtn);
    const saved = JSON.parse(
      window.localStorage.getItem(getSidebarPinsStorageKey("guest")) ?? "[]",
    );
    expect(saved).toContain("/admin/machines");
    expect(pinEventSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "حذف سنجاق از منو" })).toBeTruthy();

    // کپی لینک صفحه
    fireEvent.click(screen.getByRole("button", { name: "کپی پیوند صفحه" }));
    expect(writeText).toHaveBeenCalledWith(window.location.href);

    // ارسال پیام در پیام‌رسان
    fireEvent.click(screen.getByRole("button", { name: "ارسال پیام در پیام‌رسان" }));
    expect(screen.getByTestId("share-chat-dialog").textContent).toBe(
      "دستگاه‌ها و سرویس دوره‌ای",
    );

    window.removeEventListener(SIDEBAR_PINS_EVENT, pinEventSpy);
  });

  it("hides title and universal chrome when compact=true for embedded panels", () => {
    render(
      <PageHeader
        compact
        title="فاکتورها"
        actions={<button type="button">فیلتر</button>}
      />,
    );

    expect(screen.queryByText("فاکتورها")).toBeNull();
    expect(screen.queryByRole("toolbar", { name: "ابزارهای عمومی بخش" })).toBeNull();
    expect(screen.getByRole("button", { name: "فیلتر" })).toBeTruthy();
  });
});
