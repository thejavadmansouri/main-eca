import * as React from "react";
import { fireEvent, render, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NestingPanel } from "./NestingPanel";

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
  fireEvent.click(ui.getByRole("button", { name: "چاپ نقشه پرس" }));
  expect(print).toHaveBeenCalledOnce();
  print.mockRestore();
  localStorage.clear();
});
