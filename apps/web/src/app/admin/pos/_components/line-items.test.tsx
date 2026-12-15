import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { LineItems, type PosLine } from "./line-items";
import { NO_DISCOUNT } from "../_lib/discount";

afterEach(() => cleanup());

describe("LineItems — نمایش ویژگی‌های فنی کالا", () => {
  it("ابعاد، جنس، رنگ و ضخامت کالا را روی ردیف سبد نمایش می‌دهد", () => {
    const lines: PosLine[] = [
      {
        key: "l1",
        productId: "p1",
        productName: "ورق ام‌دی‌اف مغز سبز",
        unit: "ورق",
        locationId: "loc-1",
        locationPath: "انبار اصلی / قفسه ۱",
        available: 20,
        quantity: 2,
        unitPrice: 12_500_000,
        discount: NO_DISCOUNT,
        included: true,
        material: "MDF مغز سبز",
        color: "سفید برفی",
        dimensions: "122x244",
        thicknessMm: 16,
      },
    ];

    render(
      <LineItems
        lines={lines}
        activeRow={0}
        errorLine={null}
        onActivate={vi.fn()}
        onPatch={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    expect(screen.getByText("ورق ام‌دی‌اف مغز سبز")).toBeTruthy();
    expect(screen.getByText("MDF مغز سبز")).toBeTruthy();
    expect(screen.getByText("سفید برفی")).toBeTruthy();
    expect(screen.getByText("122x244")).toBeTruthy();
    expect(screen.getByText(/۱۶ میل/)).toBeTruthy();
  });
});
