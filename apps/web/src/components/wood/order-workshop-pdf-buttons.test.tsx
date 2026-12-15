import * as React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OrderWorkshopPdfButtons } from "./order-workshop-pdf-buttons";

describe("OrderWorkshopPdfButtons", () => {
  it("renders both Unit List PDF and SmartCut PDF links with order id", () => {
    render(
      <OrderWorkshopPdfButtons
        orderId="ord-123"
        orderCode="KRD-1405-01"
        variant="light"
      />,
    );

    const unitLink = screen.getByRole("link", { name: /PDF لیست برش یونیت/i });
    const smartCutLink = screen.getByRole("link", { name: /PDF نقشه برش اسمارت‌کات/i });

    expect(unitLink.getAttribute("href")).toBe("/admin/print/wood-units/ord-123");
    expect(smartCutLink.getAttribute("href")).toBe("/admin/print/smartcut/ord-123");
    expect(unitLink.getAttribute("target")).toBe("_blank");
    expect(smartCutLink.getAttribute("target")).toBe("_blank");
  });
});
