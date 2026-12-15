import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import type {
  AppointmentSettingsRow,
  AppointmentTypeRow,
} from "@/lib/appointments";
import { AppointmentsSettingsDialog } from "./appointments-settings";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

afterEach(() => cleanup());

const settings: AppointmentSettingsRow = {
  defaultReminderHoursBefore: 24,
  sameDayOnlyConfirmation: true,
  timezone: "Asia/Tehran",
  workingHoursStart: "08:00",
  workingHoursEnd: "18:00",
  workingDays: [1, 2, 3, 4, 5, 6],
  holidays: ["2026-03-21"],
  bookingLeadMinutes: 15,
};

const types: AppointmentTypeRow[] = [
  {
    id: "t1",
    code: "MEASUREMENT",
    title: "بازدید اندازه‌گیری",
    durationMinutes: 60,
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    color: "#0ea5e9",
    isActive: true,
  },
];

describe("تنظیمات تقویم قرارها — تقویم جلالی و کنترل‌های RTL", () => {
  it("هیچ تاریخ یا نمونهٔ میلادی ۲۰۲۶ نمایش نمی‌دهد و تعطیلی‌ها را به شمسی نشان می‌دهد", () => {
    render(
      <AppointmentsSettingsDialog
        open={true}
        onOpenChange={() => {}}
        settings={settings}
        types={types}
        connections={[]}
        onSaveSettings={vi.fn()}
        onSaveType={vi.fn()}
        onConnectGoogle={vi.fn()}
        onDisconnectGoogle={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).not.toContain("2026");

    const holidayInput = screen.getByPlaceholderText(/1405\/01\/01/) as HTMLInputElement;
    expect(holidayInput.value).toContain("۱۴۰۵/۰۱/۰۱");

    // کنترل‌های Switch و Checkbox باید رندر شوند
    expect(screen.getByRole("switch")).toBeTruthy();
    expect(screen.getAllByRole("checkbox").length).toBeGreaterThanOrEqual(7);
  });

  it("با کلیک روی افزودن (و کلید Enter) نوع قرار جدید را بدون خطای فیلد اضافه می‌سازد و هنگام ویرایش مدت، فیلد code ارسال نمی‌کند", async () => {
    const onSaveType = vi.fn().mockResolvedValue(undefined);
    render(
      <AppointmentsSettingsDialog
        open={true}
        onOpenChange={() => {}}
        settings={settings}
        types={types}
        connections={[]}
        onSaveSettings={vi.fn()}
        onSaveType={onSaveType}
        onConnectGoogle={vi.fn()}
        onDisconnectGoogle={vi.fn()}
      />,
    );

    const titleInput = screen.getByPlaceholderText(/بازدید فنی/) as HTMLInputElement;
    const addBtn = screen.getByRole("button", { name: /افزودن/ }) as HTMLButtonElement;

    // عنوان ۱ کاراکتری نباید قابل ارسال باشد (حداقل ۲ کاراکتر در بک‌اند)
    fireEvent.change(titleInput, { target: { value: "الف"[0] } });
    expect(addBtn.disabled).toBe(true);

    // عنوان معتبر + کلیک روی افزودن
    fireEvent.change(titleInput, { target: { value: "جلسه هماهنگی" } });
    expect(addBtn.disabled).toBe(false);
    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(onSaveType).toHaveBeenCalledWith(
        expect.objectContaining({
          code: "جلسه_هماهنگی",
          title: "جلسه هماهنگی",
          durationMinutes: 60,
        }),
      );
    });
    expect(titleInput.value).toBe("");

    // ویرایش مدت استاندارد نوع موجود نباید code غیرمجاز به PATCH بفرستد
    const durationInput = screen.getByLabelText("مدت بازدید اندازه‌گیری");
    fireEvent.change(durationInput, { target: { value: "90" } });
    await waitFor(() => {
      expect(onSaveType).toHaveBeenLastCalledWith(
        expect.not.objectContaining({ code: expect.anything() }),
        "t1",
      );
    });
  });
});
