import * as React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NestingPanel } from "./NestingPanel";

describe("NestingPanel Integrated Workflows", () => {
  const sampleParts = [
    {
      id: "side-1",
      name: "دیواره کابینت",
      width: 560,
      height: 720,
      count: 2,
      thickness: 16,
      materialId: "white_16",
      material: "ام‌دی‌اف سفید صابونی",
      allowRotation: true,
    },
    {
      id: "shelf-1",
      name: "طبقه متحرک",
      width: 450,
      height: 800,
      count: 2,
      thickness: 16,
      materialId: "white_16",
      material: "ام‌دی‌اف سفید صابونی",
      allowRotation: true,
    },
  ];

  it("renders 2D multi-strategy panel with offcut reuse, saw settings, sheet comparison, and mode tabs", () => {
    render(
      <NestingPanel
        parts={sampleParts}
        orderName="سفارش آزمایشی"
        availableOffcuts={[
          {
            id: "off-ui-1",
            barcode: "OFF-UI-1",
            materialType: "ام‌دی‌اف سفید صابونی ۱۶ میل",
            lengthMm: 1600,
            widthMm: 1100,
            thicknessMm: 16,
            status: "AVAILABLE",
          },
        ]}
      />,
    );

    // بنر بازیافت خودکار پرتی
    expect(screen.getByText(/قطعه پرتی از انبار/)).toBeTruthy();

    // باز کردن پنل تنظیمات اره
    fireEvent.click(screen.getByRole("button", { name: /تنظیمات اره و بهینه‌ساز/ }));
    expect(screen.getByText("نوع اره کارگاه")).toBeTruthy();
    expect(screen.getByText("جهت برش اول")).toBeTruthy();

    // باز کردن دیالوگ مقایسه سایز ورق (Which sheet?) و سپس اعمال سایز پیشنهادی
    fireEvent.click(screen.getByRole("button", { name: /کدام سایز ورق به‌صرفه‌تر است/ }));
    expect(screen.getByText(/مقایسه سایز ورق خام/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: /اعمال/ })[0]);

    // سوئیچ به حالت نستینگ اشکال CNC
    fireEvent.click(screen.getByRole("button", { name: /نستینگ اشکال CNC و ناحیه ممنوعه/ }));
    expect(screen.getByText(/تنظیمات ورق و ابزار فرز CNC/)).toBeTruthy();

    // سوئیچ به حالت برش خطی ۱بعدی
    fireEvent.click(screen.getByRole("button", { name: /برش خطی ۱بعدی پروفیل/ }));
    expect(screen.getByText(/تنظیمات شاخه و اره فارسی‌بر/)).toBeTruthy();
  });

  it("loads current order pieces in the CNC workspace and surfaces unsupported geometry", () => {
    const view = render(
      <NestingPanel
        parts={[
          ...sampleParts,
          {
            id: "bad-dims",
            name: "قطعه بدون ابعاد",
            width: 0,
            height: 0,
            count: 1,
            thickness: 16,
            materialId: "white_16",
            material: "ام‌دی‌اف سفید صابونی",
          },
        ]}
        orderName="سفارش CNC جاری"
        availableOffcuts={[]}
      />,
    );

    const ui = within(view.container);
    fireEvent.click(ui.getByRole("button", { name: /نستینگ اشکال CNC و ناحیه ممنوعه/ }));

    expect(ui.getByText(/قطعات سفارش جاری/)).toBeTruthy();
    expect(ui.getAllByText("دیواره کابینت").length).toBeGreaterThan(0);
    expect(ui.queryByText(/درب قوسی نئوکلاسیک/)).toBeNull();
    expect(ui.getByText(/هندسه پشتیبانی‌نشده/)).toBeTruthy();
    expect(ui.getByText(/قطعه بدون ابعاد/)).toBeTruthy();
  });
});
