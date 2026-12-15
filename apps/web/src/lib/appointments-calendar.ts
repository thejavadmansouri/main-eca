// منطق خالص تقویم قرارها — بر پایهٔ تقویم جلالی (date-fns-jalali)، بدون React، قابل آزمون.
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  getDate,
  getMonth,
  getYear,
  startOfMonth,
} from "date-fns-jalali";
import { toFaDigits } from "./jalali";
import type {
  AppointmentRow,
  AppointmentSettingsRow,
  ReminderChannel,
} from "./appointments";

export const MINUTES_PER_DAY = 24 * 60;
export const WEEK_STARTS_ON = 6; // شنبه — هفتهٔ ایرانی

export function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

/** شنبهٔ همان هفته، ساعت ۰۰:۰۰ محلی. */
export function startOfWeek(date: Date): Date {
  const d = startOfDay(date);
  const offset = (d.getDay() + 1) % 7;
  return addDays(d, -offset);
}

export interface CalendarDay {
  date: Date;
  key: string;
  weekday: string;
  dayNumber: string;
  isToday: boolean;
  isHoliday: boolean;
  isOutsideMonth?: boolean;
}

export function dateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function sameDay(a: Date, b: Date): boolean {
  return dateKey(a) === dateKey(b);
}

export function isSameLocalDay(a: Date | string, b: Date | string): boolean {
  return sameDay(new Date(a), new Date(b));
}

export function weekDays(anchor: Date, now = new Date()): CalendarDay[] {
  const start = startOfWeek(anchor);
  return eachDayOfInterval({ start, end: addDays(start, 6) }).map((date) => ({
    date,
    key: dateKey(date),
    weekday: weekdayLabel(date),
    dayNumber: toFaDigits(String(getDate(date))),
    isToday: sameDay(date, now),
    isHoliday: false,
  }));
}

/** شبکهٔ ۶×۷ ماه شمسی — از شنبهٔ پیش از اول ماه جلالی تا ۴۲ روز. */
export function monthGridDays(anchor: Date, now = new Date()): CalendarDay[] {
  const first = startOfMonth(anchor);
  const start = startOfWeek(first);
  const anchorMonth = getMonth(anchor);
  const anchorYear = getYear(anchor);
  return eachDayOfInterval({ start, end: addDays(start, 41) }).map((date) => ({
    date,
    key: dateKey(date),
    weekday: weekdayLabel(date),
    dayNumber: toFaDigits(String(getDate(date))),
    isToday: sameDay(date, now),
    isHoliday: false,
    isOutsideMonth: getMonth(date) !== anchorMonth || getYear(date) !== anchorYear,
  }));
}

export function addJalaliMonths(date: Date, amount: number): Date {
  return addMonths(date, amount);
}

export function jalaliMonthBounds(date: Date): { start: Date; end: Date } {
  return {
    start: startOfMonth(date),
    end: endOfMonth(date),
  };
}

const FA_WEEKDAYS = [
  "یکشنبه",
  "دوشنبه",
  "سه‌شنبه",
  "چهارشنبه",
  "پنجشنبه",
  "جمعه",
  "شنبه",
];

export function weekdayLabel(date: Date): string {
  return FA_WEEKDAYS[date.getDay()] ?? "";
}

export function weekdayShort(date: Date): string {
  const long = weekdayLabel(date);
  if (long === "چهارشنبه") return "چهارشنبه";
  if (long === "سه‌شنبه") return "سه‌شنبه";
  return long;
}

const FA_MONTHS = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
];

/** ماه و سال شمسی با ارقام فارسی — بر پایهٔ date-fns-jalali. */
export function jalaliMonthLabel(date: Date): string {
  const month = getMonth(date);
  const year = getYear(date);
  return `${FA_MONTHS[month] ?? String(month + 1)} ${toFaDigits(String(year))}`;
}

/** برچسب خوانای فارسی برای یک بازهٔ تاریخ شمسی (مثلاً «۲۱ تا ۲۷ آذر ۱۴۰۵»). */
export function jalaliRangeLabel(from: Date, toInclusive: Date): string {
  const fy = getYear(from);
  const fm = getMonth(from);
  const fd = toFaDigits(String(getDate(from)));
  const ty = getYear(toInclusive);
  const tm = getMonth(toInclusive);
  const td = toFaDigits(String(getDate(toInclusive)));
  const fMonth = FA_MONTHS[fm] ?? String(fm + 1);
  const tMonth = FA_MONTHS[tm] ?? String(tm + 1);

  if (fy === ty && fm === tm) {
    if (fd === td) return `${fd} ${fMonth} ${toFaDigits(String(fy))}`;
    return `${fd} تا ${td} ${fMonth} ${toFaDigits(String(fy))}`;
  }
  if (fy === ty) {
    return `${fd} ${fMonth} تا ${td} ${tMonth} ${toFaDigits(String(fy))}`;
  }
  return `${fd} ${fMonth} ${toFaDigits(String(fy))} تا ${td} ${tMonth} ${toFaDigits(String(ty))}`;
}

export function jalaliFullDate(date: Date): string {
  const year = String(getYear(date)).padStart(4, "0");
  const month = String(getMonth(date) + 1).padStart(2, "0");
  const day = String(getDate(date)).padStart(2, "0");
  return toFaDigits(`${day}/${month}/${year}`);
}

export interface PositionedAppointment {
  appointment: AppointmentRow;
  colIndex: number;
  colCount: number;
}

/**
 * چیدمان ستونی قرارهای هم‌زمان در یک روز برای جلوگیری از افتادن کارت‌ها روی هم.
 * خوشه‌های هم‌پوشان هرکدام `colCount` مستقل می‌گیرند تا عرض هر کارت بیشینه بماند.
 */
export function layoutDayAppointments(
  rows: AppointmentRow[],
): PositionedAppointment[] {
  if (rows.length === 0) return [];
  const sorted = [...rows].sort((a, b) => {
    const diff =
      new Date(a.startTime).getTime() - new Date(b.startTime).getTime();
    if (diff !== 0) return diff;
    return new Date(a.endTime).getTime() - new Date(b.endTime).getTime();
  });

  const out: PositionedAppointment[] = [];
  let cluster: Array<{ appointment: AppointmentRow; colIndex: number }> = [];
  let colEnds: number[] = [];
  let clusterMaxEnd = -Infinity;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const colCount = Math.max(1, colEnds.length);
    for (const item of cluster) {
      out.push({
        appointment: item.appointment,
        colIndex: item.colIndex,
        colCount,
      });
    }
    cluster = [];
    colEnds = [];
    clusterMaxEnd = -Infinity;
  };

  for (const appointment of sorted) {
    const start = new Date(appointment.startTime).getTime();
    const rawEnd = new Date(appointment.endTime).getTime();
    const end = Number.isFinite(rawEnd) && rawEnd > start ? rawEnd : start + 15 * 60_000;

    if (cluster.length > 0 && start >= clusterMaxEnd) {
      flushCluster();
    }

    let assignedCol = colEnds.findIndex((colEnd) => colEnd <= start);
    if (assignedCol === -1) {
      assignedCol = colEnds.length;
      colEnds.push(end);
    } else {
      colEnds[assignedCol] = end;
    }

    cluster.push({ appointment, colIndex: assignedCol });
    if (end > clusterMaxEnd) clusterMaxEnd = end;
  }

  flushCluster();
  return out;
}

export function timeLabel(date: Date): string {
  return toFaDigits(
    `${String(date.getHours()).padStart(2, "0")}:${String(
      date.getMinutes(),
    ).padStart(2, "0")}`,
  );
}

export function minutesOfDay(date: Date | string): number {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.getHours() * 60 + d.getMinutes();
}

export function parseTimeToMinutes(value: string | null | undefined): number {
  if (!value) return 0;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatMinutesAsTime(minutes: number): string {
  const normalized = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(
    normalized % 60,
  ).padStart(2, "0")}`;
}

export function atMinutes(day: Date, minutes: number): Date {
  const d = new Date(day);
  d.setHours(0, 0, 0, 0);
  return addMinutes(d, minutes);
}

export function isoAtMinutes(day: Date, minutes: number): string {
  return atMinutes(day, minutes).toISOString();
}

/**
 * تداخل بازه‌ها نیمه‌باز است: [start, end).
 * پایانِ یک قرار و شروعِ قرار بعدی با همان لحظه تداخل ندارند.
 */
export function overlaps(
  aStart: Date | string,
  aEnd: Date | string,
  bStart: Date | string,
  bEnd: Date | string,
): boolean {
  const aS = new Date(aStart).getTime();
  const aE = new Date(aEnd).getTime();
  const bS = new Date(bStart).getTime();
  const bE = new Date(bEnd).getTime();
  if (![aS, aE, bS, bE].every(Number.isFinite)) return false;
  return aS < bE && bS < aE;
}

export interface ConflictCandidate {
  id?: string;
  startTime: Date | string;
  endTime: Date | string;
  resourceIds?: string[];
  responsibleUserId?: string | null;
  status?: string | null;
}

function isActiveStatus(status?: string | null): boolean {
  return status !== "CANCELLED" && status !== "NO_SHOW";
}

export function appointmentResourceIds(row: AppointmentRow): string[] {
  return (row.resourceAssignments ?? []).map((assignment) => assignment.resourceId);
}

/**
 * قرارهایی که با نامزد در زمان و منبع مشترک (یا مسئول مشترک) تداخل دارند.
 * دلیل هر تداخل هم برگردانده می‌شود تا فرم بتواند «نیرو/اتاق» را نام ببرد.
 */
export function findConflicts(
  candidate: ConflictCandidate,
  existing: AppointmentRow[],
  resources?: { id: string; name: string }[],
): { appointment: AppointmentRow; reasons: string[] }[] {
  if (!isActiveStatus(candidate.status)) return [];
  const candidateResources = new Set(candidate.resourceIds ?? []);
  const conflicts: { appointment: AppointmentRow; reasons: string[] }[] = [];

  for (const row of existing) {
    if (candidate.id && row.id === candidate.id) continue;
    if (!isActiveStatus(row.status)) continue;
    if (!overlaps(candidate.startTime, candidate.endTime, row.startTime, row.endTime))
      continue;

    const reasons: string[] = [];
    const rowResources = appointmentResourceIds(row);
    for (const resourceId of rowResources) {
      if (!candidateResources.has(resourceId)) continue;
      const resource = resources?.find((r) => r.id === resourceId);
      reasons.push(resource?.name ?? "منبع مشترک");
    }
    if (
      candidate.responsibleUserId &&
      row.responsibleUserId &&
      candidate.responsibleUserId === row.responsibleUserId
    ) {
      const name =
        row.responsibleUser?.fullName ?? row.responsibleUser?.username ?? "مسئول قرار";
      if (!reasons.includes(name)) reasons.push(name);
    }

    if (reasons.length) conflicts.push({ appointment: row, reasons });
  }
  return conflicts;
}

export function hasConflict(
  candidate: ConflictCandidate,
  existing: AppointmentRow[],
  resources?: { id: string; name: string }[],
): boolean {
  return findConflicts(candidate, existing, resources).length > 0;
}

export function appointmentsForDay(
  rows: AppointmentRow[],
  day: Date,
): AppointmentRow[] {
  const start = startOfDay(day).getTime();
  const end = endOfDay(day).getTime();
  return rows
    .filter((row) => {
      const s = new Date(row.startTime).getTime();
      const e = new Date(row.endTime).getTime();
      return s < end && e > start;
    })
    .sort(
      (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
    );
}

export function groupAppointmentsByDay(
  rows: AppointmentRow[],
): Map<string, AppointmentRow[]> {
  const groups = new Map<string, AppointmentRow[]>();
  for (const row of rows) {
    const key = dateKey(new Date(row.startTime));
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  for (const list of groups.values()) {
    list.sort(
      (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
    );
  }
  return groups;
}

export interface WorkingWindow {
  start: string;
  end: string;
}

export interface FreeSlot {
  start: Date;
  end: Date;
}

/**
 * ساعت‌های آزاد برای یک روز — همان کنترل تداخل داخلی، پیش از نمایش به مهمان.
 * بازه‌های اشغال با بافرِ قبل/بعدِ نوع قرار گسترده می‌شوند.
 */
export function computeFreeSlots(params: {
  day: Date;
  workingStart?: string;
  workingEnd?: string;
  durationMinutes: number;
  stepMinutes?: number;
  busy?: { startTime: string | Date; endTime: string | Date }[];
  bufferBeforeMinutes?: number;
  bufferAfterMinutes?: number;
  now?: Date;
  leadMinutes?: number;
  workingDays?: number[];
  holidays?: string[];
}): FreeSlot[] {
  const {
    day,
    workingStart = "08:00",
    workingEnd = "18:00",
    durationMinutes,
    stepMinutes = 15,
    busy = [],
    bufferBeforeMinutes = 0,
    bufferAfterMinutes = 0,
    now = new Date(),
    leadMinutes = 0,
    workingDays,
    holidays = [],
  } = params;

  if (workingDays && !workingDays.includes(day.getDay() === 6 ? 1 : day.getDay() + 2))
    return [];
  if (holidays.includes(dateKey(day))) return [];

  const dayStart = parseTimeToMinutes(workingStart);
  const dayEnd = parseTimeToMinutes(workingEnd);
  const duration = Math.max(5, durationMinutes);
  const step = Math.max(5, stepMinutes);
  const earliest = Math.max(
    dayStart,
    sameDay(day, now) ? minutesOfDay(now) + Math.max(0, leadMinutes) : dayStart,
  );
  const latest = dayEnd - duration;
  if (latest < earliest) return [];

  const blocks = busy
    .map((item) => {
      const start = new Date(item.startTime).getTime() - bufferBeforeMinutes * 60_000;
      const end = new Date(item.endTime).getTime() + bufferAfterMinutes * 60_000;
      return { start, end };
    })
    .filter((b) => Number.isFinite(b.start) && Number.isFinite(b.end));

  const slots: FreeSlot[] = [];
  for (let minute = earliest; minute <= latest; minute += step) {
    const start = atMinutes(day, minute);
    const end = addMinutes(start, duration);
    const collides = blocks.some(
      (block) => start.getTime() < block.end && block.start < end.getTime(),
    );
    if (!collides) slots.push({ start, end });
  }
  return slots;
}

export interface PlannedReminder {
  channel: ReminderChannel;
  scheduledFor: Date;
  dedupeKey: string;
  suppressed?: "SAME_DAY" | "PAST";
}

export interface ReminderPlan {
  confirmations: ReminderChannel[];
  reminders: PlannedReminder[];
}

/**
 * برنامهٔ یادآوری. قرارِ همان روز فقط تأییدیه می‌گیرد و یادآوری ندارد.
 * کلید یکتا شامل شناسه و نسخه است، پس تغییر زمان نسخهٔ قبلی را باطل می‌کند.
 */
export function planReminders(params: {
  appointmentId: string;
  version: number;
  startTime: Date | string;
  now?: Date;
  settings?: Partial<AppointmentSettingsRow> | null;
  channels?: ReminderChannel[];
}): ReminderPlan {
  const {
    appointmentId,
    version,
    startTime,
    now = new Date(),
    settings,
    channels = ["SMS", "EMAIL"],
  } = params;

  const start = new Date(startTime);
  const sameDay = isSameLocalDay(start, now);
  const hoursBefore = settings?.defaultReminderHoursBefore ?? 24;
  const sameDayOnlyConfirmation = settings?.sameDayOnlyConfirmation ?? true;

  if (sameDay && sameDayOnlyConfirmation) {
    return { confirmations: channels, reminders: [] };
  }

  const reminders = channels.map((channel) => {
    const scheduledFor = addMinutes(start, -Math.abs(hoursBefore) * 60);
    return {
      channel,
      scheduledFor,
      dedupeKey: reminderDedupeKey(appointmentId, version, channel),
      suppressed:
        scheduledFor.getTime() <= now.getTime()
          ? ("PAST" as const)
          : undefined,
    };
  });

  return { confirmations: channels, reminders };
}

export function reminderDedupeKey(
  appointmentId: string,
  version: number,
  channel: ReminderChannel,
): string {
  return `${appointmentId}:${channel}:${version}`;
}
