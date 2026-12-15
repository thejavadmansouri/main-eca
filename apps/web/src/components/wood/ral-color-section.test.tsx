// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { RalColorSection } from "./ral-color-section";

afterEach(() => {
  cleanup();
});

describe("RalColorSection (compact, suggestion-first, RAL / NCS / NOVA)", () => {
  it("renders compactly by default with quick suggestions for RAL, NCS, and NOVA without expanding the full grid", () => {
    const onSelectRal = vi.fn();
    render(
      <RalColorSection
        onSelectRal={onSelectRal}
        onDeferColor={vi.fn()}
      />,
    );

    expect(screen.getByTestId("ral-status-unassigned")).toBeTruthy();
    expect(screen.getByRole("button", { name: /انتخاب رنگ RAL 7035/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /انتخاب رنگ NCS S 0502-Y/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /انتخاب رنگ NOVA F497/ })).toBeTruthy();
    // Full palette search input is hidden until expanded
    expect(screen.queryByLabelText("جست‌وجوی کد یا نام رنگ")).toBeNull();

    // 1-click selection of suggested NCS color
    fireEvent.click(screen.getByRole("button", { name: /انتخاب رنگ NCS S 0502-Y/ }));
    expect(onSelectRal).toHaveBeenCalledTimes(1);
    expect(onSelectRal).toHaveBeenCalledWith(
      expect.objectContaining({
        system: "NCS",
        ralCode: "NCS S 0502-Y",
        hex: "#F3EFE3",
      }),
    );

    // 1-click selection of suggested NOVA color
    fireEvent.click(screen.getByRole("button", { name: /انتخاب رنگ NOVA F497/ }));
    expect(onSelectRal).toHaveBeenLastCalledWith(
      expect.objectContaining({
        system: "NOVA",
        ralCode: "NOVA F497",
        hex: "#F5F5F2",
      }),
    );
  });

  it("opens full swatch-tile palette, filters by RAL / NCS / NOVA systems & search, and collapses after selection", () => {
    const onSelectRal = vi.fn();
    render(
      <RalColorSection
        onSelectRal={onSelectRal}
        onSelectCustom={vi.fn()}
        onDeferColor={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /باز کردن پالت RAL/ }));

    const systemTabs = screen.getByRole("tablist", { name: "سیستم کد رنگ" });
    expect(within(systemTabs).getByRole("tab", { name: "RAL" })).toBeTruthy();
    expect(within(systemTabs).getByRole("tab", { name: "NCS" })).toBeTruthy();
    expect(within(systemTabs).getByRole("tab", { name: "NOVA" })).toBeTruthy();

    // Switch to NCS tab and search by Persian name "کشمیر"
    fireEvent.click(within(systemTabs).getByRole("tab", { name: "NCS" }));
    const searchInput = screen.getByLabelText("جست‌وجوی کد یا نام رنگ");
    fireEvent.change(searchInput, { target: { value: "کشمیر" } });
    fireEvent.click(screen.getByRole("button", { name: /انتخاب رنگ NCS S 2005-Y50R/ }));

    expect(onSelectRal).toHaveBeenCalledWith(
      expect.objectContaining({
        system: "NCS",
        ralCode: "NCS S 2005-Y50R",
      }),
    );
    // Palette automatically collapses back to compact state after picking a tile
    expect(screen.queryByLabelText("جست‌وجوی کد یا نام رنگ")).toBeNull();

    // Re-open, switch to NOVA tab, and pick NOVA H484
    fireEvent.click(screen.getByRole("button", { name: /باز کردن پالت RAL/ }));
    fireEvent.click(within(screen.getByRole("tablist", { name: "سیستم کد رنگ" })).getByRole("tab", { name: "NOVA" }));
    fireEvent.change(screen.getByLabelText("جست‌وجوی کد یا نام رنگ"), { target: { value: "H484" } });
    fireEvent.click(screen.getByRole("button", { name: /انتخاب رنگ NOVA H484/ }));

    expect(onSelectRal).toHaveBeenLastCalledWith(
      expect.objectContaining({
        system: "NOVA",
        ralCode: "NOVA H484",
      }),
    );
  });

  it("auto-matches standard RAL/NCS/NOVA codes in custom input, accepts arbitrary codes, and supports deferring", () => {
    const onSelectRal = vi.fn();
    const onSelectCustom = vi.fn();
    const onDeferColor = vi.fn();
    render(
      <RalColorSection
        defaultOpen
        value={{ mode: "RAL", ralCode: "RAL 7035", ralNameFa: "طوسی روشن (صنعتی)", hex: "#D7D7D7" }}
        onSelectRal={onSelectRal}
        onSelectCustom={onSelectCustom}
        onDeferColor={onDeferColor}
      />,
    );

    expect(screen.getByTestId("ral-status-assigned")).toBeTruthy();

    // Standard NOVA short code typed into custom field resolves to NOVA F497
    const customInput = screen.getByLabelText("کد رنگ سفارشی");
    fireEvent.change(customInput, { target: { value: "F497" } });
    fireEvent.click(screen.getByRole("button", { name: "ثبت" }));
    expect(onSelectRal).toHaveBeenCalledWith(
      expect.objectContaining({
        system: "NOVA",
        ralCode: "NOVA F497",
      }),
    );

    // Re-open and enter a workshop custom code
    fireEvent.click(screen.getByRole("button", { name: /باز کردن پالت RAL/ }));
    fireEvent.change(screen.getByLabelText("کد رنگ سفارشی"), { target: { value: "K-317" } });
    fireEvent.click(screen.getByRole("button", { name: "ثبت" }));
    expect(onSelectCustom).toHaveBeenCalledWith("K-317", "#D7D7D7", "K-317");

    // Clear / defer button calls onDeferColor
    fireEvent.click(screen.getByRole("button", { name: /تغییر \/ حذف رنگ/ }));
    expect(onDeferColor).toHaveBeenCalledTimes(1);
  });
});
