import * as React from "react";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NestingPanel } from "./NestingPanel";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it("maps physical press copies, shows upstream rejects, updates the bed and prints the current plan", () => {
  const part = { id: "front", name: "درب بلوط", width: 650, height: 320, thickness: 18,
    materialId: "oak_18", count: 2, isCnc: true, isDoor: true, barcode: "BR-FRONT-001" };
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  const view = render(<NestingPanel orderName="آزمون" availableOffcuts={[]} parts={[
    part, { ...part, id: "oversize", name: "بلند", width: 5000, count: 1, barcode: "BR-OVERSIZE-001" },
    { ...part, id: "plain", workflowPipeline: "برش ➔ مونتاژ", name: "بدنه", count: 1, barcode: "BR-PLAIN-001" },
  ]} />);
  const ui = within(view.container);
  fireEvent.click(ui.getByRole("button", { name: "نقشه پرس روکش" }));
  expect(ui.getByRole("img", { name: "نقشه بستر ۱" })).toBeTruthy();
  expect(ui.getByRole("cell", { name: "درب بلوط · نسخه ۲" })).toBeTruthy();
  expect(ui.getByText("BR-FRONT-001-1")).toBeTruthy();
  expect(ui.getByText("BR-FRONT-001-2")).toBeTruthy();
  expect(ui.getByText("BR-OVERSIZE-001-1")).toBeTruthy();
  expect(ui.queryByText(/بدنه/)).toBeNull();
  expect(ui.queryByText("BR-PLAIN-001-1")).toBeNull();
  expect(ui.getByText(/در انتظار اصلاح نقشه برش/)).toBeTruthy();
  expect(ui.getByText(/قطعات جا نشده/)).toBeTruthy();
  fireEvent.change(ui.getByLabelText("عرض بستر (میلی‌متر)"), { target: { value: "5800" } });
  expect(ui.queryByText(/قطعات جا نشده/)).toBeNull();
  expect(ui.getByText("BR-OVERSIZE-001-1")).toBeTruthy();

  // پیش از فشردن دکمه چاپ، پورتال و CSS مخفی‌ساز صفحه نباید در body وجود داشته باشد (Ctrl+P سراسری سالم می‌ماند)
  expect(document.body.querySelector(".kardo-press-print")).toBeNull();

  fireEvent.click(ui.getByRole("button", { name: "چاپ نقشه پرس" }));
  expect(print).toHaveBeenCalledOnce();
  expect(document.body.querySelector(".kardo-press-print")).not.toBeNull();

  // پس از پایان چاپ (afterprint)، پورتال و CSS چاپ باید از body حذف شوند
  fireEvent(window, new Event("afterprint"));
  expect(document.body.querySelector(".kardo-press-print")).toBeNull();

  print.mockRestore();
});
