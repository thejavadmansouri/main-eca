import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import type { AppointmentResourceRow, AppointmentRow, AppointmentSettingsRow, AppointmentTypeRow } from "@/lib/appointments";
import { weekDays } from "@/lib/appointments-calendar";
import { TimeGridCalendar } from "./calendar-views";

afterEach(() => cleanup());

const types: AppointmentTypeRow[] = [
  {
    id: "t1",
    code: "SHOWROOM",
    title: "جلسه شوروم",
    durationMinutes: 60,
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    color: "#0ea5e9",
    isActive: true,
  },
];

const resources: AppointmentResourceRow[] = [
  { id: "r1", name: "شوروم اصلی", kind: "SHOWROOM", isActive: true },
];

const settings: AppointmentSettingsRow = {
  defaultReminderHoursBefore: 24,
  sameDayOnlyConfirmation: true,
  timezone: "Asia/Tehran",
  workingHoursStart: "08:00",
  workingHoursEnd: "18:00",
  workingDays: [1, 2, 3, 4, 5, 6],
  holidays: [],
  bookingLeadMinutes: 15,
};

function row(id: string, customerName: string, startHour: number): AppointmentRow {
  return {
    id,
    typeId: "t1",
    title: customerName,
    customer: { id: `c-${id}`, firstName: customerName, fullName: customerName },
    status: "SCHEDULED",
    startTime: new Date(2026, 4, 10, startHour, 0).toISOString(),
    endTime: new Date(2026, 4, 10, startHour + 1, 0).toISOString(),
    timezone: "Asia/Tehran",
    source: "INTERNAL",
    version: 1,
    resourceAssignments: [{ id: `ra-${id}`, resourceId: "r1" }],
    type: types[0],
  };
}

describe("نمای هفتگی تقویم", () => {
  const days = weekDays(new Date(2026, 4, 10), new Date(2026, 4, 10));

  it("قرارها را با نام مشتری و نشان تداخل نشان می‌دهد", () => {
    const appointments = [row("a", "آقای رضایی", 9), row("b", "خانم کریمی", 9)];
    render(
      <TimeGridCalendar
        days={days}
        appointments={appointments}
        types={types}
        resources={resources}
        settings={settings}
        onSelect={() => {}}
        onCreateAt={() => {}}
        onQuickChange={() => {}}
      />,
    );

    expect(screen.getAllByText("آقای رضایی").length).toBeGreaterThan(0);
    expect(screen.getAllByText("خانم کریمی").length).toBeGreaterThan(0);
    expect(screen.getAllByText("تداخل").length).toBeGreaterThan(0);
    // دو قرار هم‌زمان باید کنار هم با عرض ۵۰٪ چیده شوند، نه روی هم
    const btnA = screen.getByText("آقای رضایی").closest("button")!;
    const btnB = screen.getByText("خانم کریمی").closest("button")!;
    expect(btnA.style.width).toContain("50%");
    expect(btnB.style.width).toContain("50%");
    expect(btnA.style.insetInlineStart).not.toBe(btnB.style.insetInlineStart);
  });

  it("با کلیک روی قرار، انتخاب و با کلیک روی خانه خالی، ساخت قرار را صدا می‌زند", () => {
    const onSelect = vi.fn();
    const onCreateAt = vi.fn();
    render(
      <TimeGridCalendar
        days={days}
        appointments={[row("a", "آقای رضایی", 9)]}
        types={types}
        resources={resources}
        settings={settings}
        onSelect={onSelect}
        onCreateAt={onCreateAt}
        onQuickChange={() => {}}
      />,
    );

    fireEvent.click(screen.getAllByText("آقای رضایی")[0]);
    expect(onSelect).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getAllByRole("button", { name: /ثبت قرار در/ })[0]);
    expect(onCreateAt).toHaveBeenCalledTimes(1);
  });
});
