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
  fireEvent.click(ui.getByRole("button", { name: "پرس روکش" }));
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

it("separates wood veneer press and PVC vacuum membrane into independent NestingPanel tabs", () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  const view = render(
    <NestingPanel
      orderName="سفارش ترکیبی"
      availableOffcuts={[]}
      parts={[
        {
          id: "veneer-door",
          name: "درب روکش بلوط",
          width: 650,
          height: 320,
          thickness: 18,
          materialId: "oak_18",
          material: "روکش بلوط طبیعی",
          count: 1,
          isCnc: true,
          isDoor: true,
          barcode: "BR-VNR-001",
          designSnapshot: {
            material: {
              code: "OAK-18",
              coatingType: "WOOD_VENEER",
              thicknessMm: 18,
            },
          },
        } as any,
        {
          id: "vacuum-door",
          name: "درب ممبران سفید",
          width: 500,
          height: 700,
          thickness: 18,
          materialId: "pvc_sm101",
          material: "ممبران سفید سوپرمات",
          count: 4,
          isCnc: true,
          isDoor: true,
          barcode: "BR-VAC-001",
          workflowPipeline: "برش ➔ CNC ➔ چسب وکیوم ➔ پرس وکیوم",
          designSnapshot: {
            material: {
              code: "SM-101",
              coatingType: "PVC_MEMBRANE",
              thicknessMm: 18,
            },
          },
        } as any,
        {
          id: "body-side",
          name: "دیواره بدنه",
          width: 560,
          height: 720,
          thickness: 16,
          materialId: "white_16",
          material: "ام‌دی‌اف سفید",
          count: 2,
          workflowPipeline: "برش ➔ نوار لبه ➔ مونتاژ",
          barcode: "BR-BODY-001",
        } as any,
      ]}
    />,
  );

  const ui = within(view.container);
  expect(ui.getByRole("button", { name: "برش ورق" })).toBeTruthy();
  expect(ui.getByRole("button", { name: "پرس روکش" })).toBeTruthy();
  expect(ui.getByRole("button", { name: "وکیوم ممبران" })).toBeTruthy();

  // تب پرس روکش فقط قطعه روکش چوب را نشان می‌دهد
  fireEvent.click(ui.getByRole("button", { name: "پرس روکش" }));
  expect(ui.getByText(/نقشه پرس روکش/)).toBeTruthy();
  expect(ui.getByText("BR-VNR-001-1")).toBeTruthy();
  expect(ui.queryByText("BR-VAC-001-1")).toBeNull();
  expect(ui.queryByText("BR-BODY-001-1")).toBeNull();

  // تب وکیوم ممبران فقط قطعات ممبران را روی رول ۱۴۰۰ میلی‌متری با لبه‌برگردان می‌چیند
  fireEvent.click(ui.getByRole("button", { name: "وکیوم ممبران" }));
  expect(ui.getByText(/نقشه وکیوم ممبران/)).toBeTruthy();
  expect(ui.getByRole("img", { name: "نقشه میز وکیوم ۱" })).toBeTruthy();
  expect(ui.getByText("BR-VAC-001-1")).toBeTruthy();
  expect(ui.getByText("BR-VAC-001-4")).toBeTruthy();
  expect(ui.queryByText("BR-VNR-001-1")).toBeNull();
  expect(ui.queryByText("BR-BODY-001-1")).toBeNull();
  // ۴ درب ۵۰۰×۷۰۰ با اورهنگ ۳۰ و فاصله ۵۰ روی رول ۱۴۰۰ => ۱.۵۷ متر
  expect(ui.getAllByText(/۱\.۵۷ متر/).length).toBeGreaterThan(0);

  // تغییر لبه‌برگردان متراژ رول را زنده به‌روزرسانی می‌کند
  fireEvent.change(ui.getByLabelText("لبه‌برگردان کشش (میلی‌متر)"), {
    target: { value: "0" },
  });
  expect(ui.getAllByText(/۱\.۴۵ متر/).length).toBeGreaterThan(0);

  expect(document.body.querySelector(".kardo-vacuum-print")).toBeNull();
  fireEvent.click(ui.getByRole("button", { name: "چاپ نقشه وکیوم" }));
  expect(print).toHaveBeenCalledOnce();
  expect(document.body.querySelector(".kardo-vacuum-print")).not.toBeNull();
  fireEvent(window, new Event("afterprint"));
  expect(document.body.querySelector(".kardo-vacuum-print")).toBeNull();

  print.mockRestore();
});
