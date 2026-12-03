import * as React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import { WorkshopFloorMap } from "./WorkshopFloorMap";

describe("WorkshopFloorMap component", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    if (typeof localStorage !== "undefined") {
      localStorage.clear();
    }
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("renders the 2D floor map with stations and live orders status bar", () => {
    const { getByText } = render(<WorkshopFloorMap />);

    expect(getByText("نقشه زنده کارگاه")).toBeTruthy();
    expect(getByText(/سفارش در خط/)).toBeTruthy();
    expect(getByText(/ایستگاه فعال/)).toBeTruthy();
    expect(getByText("ورودی")).toBeTruthy();

    // Default stations should be rendered with pure Persian names
    expect(getByText("برش")).toBeTruthy();
    expect(getByText("سی ان سی ۱")).toBeTruthy();
    expect(getByText("رنگ")).toBeTruthy();
  });

  it("filters to only delayed orders when clicking the delayed toggle button", () => {
    const { getByRole, getByText, queryByText } = render(<WorkshopFloorMap />);

    const delayButton = getByRole("button", { name: /فیلتر تاخیرها/ });
    expect(delayButton).toBeTruthy();

    // Toggle filter
    fireEvent.click(delayButton);
    expect(getByText(/نمایش همه/)).toBeTruthy();

    // Toggle back
    fireEvent.click(delayButton);
    expect(queryByText(/نمایش همه/)).toBeNull();
  });

  it("enters edit mode and allows adding a new workstation", () => {
    const handleSaveLayout = vi.fn();
    const { getByRole, getByPlaceholderText, getByText } = render(
      <WorkshopFloorMap onSaveLayout={handleSaveLayout} />
    );

    const editBtn = getByRole("button", { name: /ویرایش نقشه و ایستگاه‌ها/ });
    fireEvent.click(editBtn);

    // Form should appear
    const input = getByPlaceholderText(/نام ایستگاه جدید/);
    expect(input).toBeTruthy();

    fireEvent.change(input, { target: { value: "ایستگاه تست بسته بندی" } });
    const addBtn = getByRole("button", { name: /افزودن ایستگاه/ });
    fireEvent.click(addBtn);

    // New station should appear on the map
    expect(getByText("ایستگاه تست بسته بندی")).toBeTruthy();

    // Save layout
    const saveBtn = getByRole("button", { name: /ذخیره چیدمان نقشه/ });
    fireEvent.click(saveBtn);

    expect(handleSaveLayout).toHaveBeenCalled();
  });

  it("opens slide-over drawer when clicking on a station", () => {
    const { getByText } = render(<WorkshopFloorMap />);

    // Click on cut station
    const cutStation = getByText("برش");
    fireEvent.click(cutStation);

    // Drawer should open with station header
    expect(getByText(/سفارش در این ایستگاه/)).toBeTruthy();
    expect(getByText(/در حال اجرا روی دستگاه/)).toBeTruthy();
    expect(getByText(/اتمام کار و ارسال به ایستگاه بعدی/)).toBeTruthy();
  });

  it("moves an order to a target station and invokes onMoveOrder callback", async () => {
    const handleMoveOrder = vi.fn();
    const { getByText, getByRole } = render(
      <WorkshopFloorMap onMoveOrder={handleMoveOrder} />
    );

    // Click on cut station to open drawer
    const cutStation = getByText("برش");
    fireEvent.click(cutStation);

    // Select target station in dropdown
    const select = getByRole("combobox");
    fireEvent.change(select, { target: { value: "pvc" } });

    // Fast-forward animation timer (1050ms)
    act(() => {
      vi.advanceTimersByTime(1100);
    });

    expect(handleMoveOrder).toHaveBeenCalledWith(
      expect.stringContaining("WOOD-1405-9907"),
      "pvc"
    );
  });
});
