import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Wrench } from "lucide-react";

const exportMocks = vi.hoisted(() => ({
  exportSectionAsPdfOrPrint: vi.fn().mockResolvedValue(true),
  exportVisibleTablesToExcel: vi.fn().mockResolvedValue(3),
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

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

import { PageHeader } from "./page-header";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PageHeader (Unified Section & Menu Header)", () => {
  it("renders domain menu trail, page-specific actions, and universal Print / PDF / Refresh toolbar", () => {
    const onRefresh = vi.fn();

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
