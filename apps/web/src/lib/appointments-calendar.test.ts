import { describe, expect, it } from "vitest";

import {
  appointmentsForDay,
  computeFreeSlots,
  findConflicts,
  hasConflict,
  isSameLocalDay,
  monthGridDays,
  overlaps,
  planReminders,
  reminderDedupeKey,
  startOfWeek,
  weekDays,
} from "./appointments-calendar";
import type { AppointmentRow } from "./appointments";

const at = (day: string, time: string) => new Date(`${day}T${time}:00`);
const iso = (day: string, time: string) => at(day, time).toISOString();

function row(overrides: Partial<AppointmentRow>): AppointmentRow {
  return {
    id: "a1",
    typeId: "t1",
    title: "قرار",
    status: "SCHEDULED",
    startTime: iso("2026-05-10", "09:00"),
    endTime: iso("2026-05-10", "10:00"),
    timezone: "Asia/Tehran",
    source: "INTERNAL",
    version: 1,
    ...overrides,
  };
}

describe("تقویم و تداخل قرارها", () => {
  it("بازه‌ها نیمه‌باز هستند: پایان و شروع پشت‌سرهم تداخل ندارد", () => {
    expect(
      overlaps(
        iso("2026-05-10", "09:00"),
        iso("2026-05-10", "10:00"),
        iso("2026-05-10", "10:00"),
        iso("2026-05-10", "11:00"),
      ),
    ).toBe(false);
    expect(
      overlaps(
        iso("2026-05-10", "09:00"),
        iso("2026-05-10", "10:01"),
        iso("2026-05-10", "10:00"),
        iso("2026-05-10", "11:00"),
      ),
    ).toBe(true);
  });

  it("تداخل روی منبع مشترک را با نام منبع گزارش می‌کند", () => {
    const existing = [
      row({
        id: "existing",
        resourceAssignments: [{ id: "ra", resourceId: "installer-1" }],
      }),
    ];
    const conflicts = findConflicts(
      {
        startTime: iso("2026-05-10", "09:30"),
        endTime: iso("2026-05-10", "10:30"),
        resourceIds: ["installer-1"],
      },
      existing,
      [{ id: "installer-1", name: "نصاب آقای رضایی" }],
    );
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].reasons).toContain("نصاب آقای رضایی");
    expect(
      hasConflict(
        {
          startTime: iso("2026-05-10", "11:00"),
          endTime: iso("2026-05-10", "12:00"),
          resourceIds: ["installer-1"],
        },
        existing,
      ),
    ).toBe(false);
  });

  it("قرار لغوشده در کنترل تداخل شرکت نمی‌کند", () => {
    const existing = [row({ id: "cancelled", status: "CANCELLED" })];
    expect(
      hasConflict(
        {
          startTime: iso("2026-05-10", "09:15"),
          endTime: iso("2026-05-10", "09:45"),
          resourceIds: [],
          responsibleUserId: "u1",
        },
        existing,
      ),
    ).toBe(false);
  });

  it("تداخل مسئولِ مشترک حتی بدون منبع فیزیکی تشخیص داده می‌شود", () => {
    const existing = [row({ id: "owner", responsibleUserId: "u1" })];
    expect(
      hasConflict(
        {
          startTime: iso("2026-05-10", "09:15"),
          endTime: iso("2026-05-10", "09:45"),
          responsibleUserId: "u1",
        },
        existing,
      ),
    ).toBe(true);
  });

  it("نیمه‌شبِ محلی مرز روز را جابه‌جا نمی‌کند", () => {
    const a = at("2026-05-10", "23:59");
    const b = at("2026-05-10", "00:00");
    expect(isSameLocalDay(a, b)).toBe(true);
  });
});

describe("نمای هفته و ماه", () => {
  it("هفته از شنبه شروع می‌شود و هفت روز دارد", () => {
    const wednesday = new Date(2026, 4, 13); // چهارشنبه
    expect(startOfWeek(wednesday).getDay()).toBe(6);
    const days = weekDays(wednesday, wednesday);
    expect(days).toHaveLength(7);
    expect(days[0].date.getDay()).toBe(6);
    expect(days[4].isToday).toBe(true);
  });

  it("شبکهٔ ماه همیشه ۴۲ روز و از شنبه است", () => {
    const days = monthGridDays(new Date(2026, 4, 1));
    expect(days).toHaveLength(42);
    expect(days[0].date.getDay()).toBe(6);
  });

  it("قرارهای یک روز به ترتیب زمان برگردانده می‌شوند", () => {
    const rows = [
      row({ id: "later", startTime: iso("2026-05-10", "15:00"), endTime: iso("2026-05-10", "16:00") }),
      row({ id: "early", startTime: iso("2026-05-10", "08:00"), endTime: iso("2026-05-10", "09:00") }),
    ];
    expect(appointmentsForDay(rows, at("2026-05-10", "00:00")).map((r) => r.id)).toEqual([
      "early",
      "later",
    ]);
  });
});

describe("رزرو عمومی و ساعت‌های آزاد", () => {
  const day = at("2026-05-10", "00:00");

  it("ساعت‌های اشغال و بافر را کنار می‌گذارد", () => {
    const slots = computeFreeSlots({
      day,
      workingStart: "08:00",
      workingEnd: "12:00",
      durationMinutes: 60,
      stepMinutes: 60,
      busy: [{ startTime: iso("2026-05-10", "10:00"), endTime: iso("2026-05-10", "11:00") }],
    });
    expect(slots.map((s) => s.start.getHours())).toEqual([8, 9, 11]);
  });

  it("قرار همان روز با تأییدیهٔ اولیه، یادآوری معوق نمی‌سازد", () => {
    const now = at("2026-05-10", "08:00");
    const plan = planReminders({
      appointmentId: "a1",
      version: 2,
      startTime: iso("2026-05-10", "16:00"),
      now,
      channels: ["SMS", "EMAIL"],
    });
    expect(plan.confirmations).toEqual(["SMS", "EMAIL"]);
    expect(plan.reminders).toEqual([]);
  });

  it("یادآوری پیش از قرار با کلید یکتای نسخه ساخته می‌شود", () => {
    const now = at("2026-05-09", "08:00");
    const plan = planReminders({
      appointmentId: "a1",
      version: 3,
      startTime: iso("2026-05-10", "16:00"),
      now,
      settings: { defaultReminderHoursBefore: 24, sameDayOnlyConfirmation: true },
      channels: ["SMS"],
    });
    expect(plan.reminders).toHaveLength(1);
    expect(plan.reminders[0].channel).toBe("SMS");
    expect(plan.reminders[0].dedupeKey).toBe("a1:SMS:3");
    expect(plan.reminders[0].scheduledFor.getTime()).toBe(
      at("2026-05-09", "16:00").getTime(),
    );
    expect(reminderDedupeKey("a1", 4, "SMS")).toBe("a1:SMS:4");
  });

  it("روز تعطیل هیچ ساعتی برای رزرو ندارد", () => {
    const slots = computeFreeSlots({
      day,
      durationMinutes: 60,
      workingStart: "08:00",
      workingEnd: "12:00",
      holidays: ["2026-05-10"],
    });
    expect(slots).toEqual([]);
  });
});
