"use client";

import * as React from "react";
import { AlertTriangle, Clock3, UserRound } from "lucide-react";

import {
  APPOINTMENT_STATUS_COLORS,
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_SOURCE_LABELS,
  type AppointmentResourceRow,
  type AppointmentRow,
  type AppointmentSettingsRow,
  type AppointmentTypeRow,
  appointmentTypeColor,
  appointmentTypeTitle,
  customerName,
} from "@/lib/appointments";
import {
  type CalendarDay,
  addMinutes,
  appointmentsForDay,
  dateKey,
  findConflicts,
  groupAppointmentsByDay,
  jalaliFullDate,
  jalaliMonthLabel,
  layoutDayAppointments,
  minutesOfDay,
  parseTimeToMinutes,
  timeLabel,
  weekdayLabel,
} from "@/lib/appointments-calendar";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

const PX_PER_MINUTE = 1.05;
const SLOT_MINUTES = 30;

function appointmentLabel(appointment: AppointmentRow): string {
  return customerName(appointment.customer) ?? appointment.title;
}

function appointmentTimeRange(appointment: AppointmentRow): string {
  return `${timeLabel(new Date(appointment.startTime))}–${timeLabel(new Date(appointment.endTime))}`;
}

function conflictIds(
  appointments: AppointmentRow[],
  resources: AppointmentResourceRow[],
): Set<string> {
  const ids = new Set<string>();
  const byDay = groupAppointmentsByDay(appointments);
  for (const dayRows of byDay.values()) {
    if (dayRows.length < 2) continue;
    for (const appointment of dayRows) {
      const conflicts = findConflicts(
        {
          id: appointment.id,
          startTime: appointment.startTime,
          endTime: appointment.endTime,
          resourceIds:
            appointment.resourceAssignments?.map((assignment) => assignment.resourceId) ?? [],
          responsibleUserId: appointment.responsibleUserId,
        },
        dayRows,
        resources,
      );
      if (conflicts.length) ids.add(appointment.id);
    }
  }
  return ids;
}

function AppointmentBlock({
  appointment,
  types,
  startMinute,
  colIndex = 0,
  colCount = 1,
  selected,
  conflicted,
  onSelect,
  onQuickChange,
}: {
  appointment: AppointmentRow;
  types: AppointmentTypeRow[];
  startMinute: number;
  colIndex?: number;
  colCount?: number;
  selected: boolean;
  conflicted: boolean;
  onSelect: () => void;
  onQuickChange: (start: Date, end: Date) => void;
}) {
  const color = appointmentTypeColor(appointment, types);
  const start = new Date(appointment.startTime);
  const end = new Date(appointment.endTime);
  const duration = Math.max(15, Math.round((end.getTime() - start.getTime()) / 60_000));
  const isCancelled = appointment.status === "CANCELLED";

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!event.altKey) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onSelect();
      }
      return;
    }
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const delta = event.key === "ArrowRight" ? 15 : -15;
      onQuickChange(addMinutes(start, delta), addMinutes(end, delta));
      return;
    }
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const delta = event.key === "ArrowUp" ? 15 : -15;
      const nextDuration = Math.max(15, duration + delta);
      onQuickChange(start, addMinutes(start, nextDuration));
    }
  };

  const widthPct = 100 / Math.max(1, colCount);
  const offsetPct = colIndex * widthPct;

  return (
    <button
      type="button"
      onClick={onSelect}
      onKeyDown={handleKeyDown}
      title={`${appointmentLabel(appointment)} — ${appointmentTimeRange(appointment)} · ${appointmentTypeTitle(appointment, types)} (${APPOINTMENT_STATUS_LABELS[appointment.status]})`}
      className={cn(
        "absolute z-10 overflow-hidden rounded-lg border border-border/40 border-s-[3px] px-2 py-1 text-start text-[11px] leading-tight transition-all hover:z-20 hover:shadow-sm focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]",
        isCancelled && "opacity-55 line-through",
        selected && "z-20 ring-2 ring-primary",
      )}
      style={{
        top: `${Math.max(0, (minutesOfDay(start) - startMinute) * PX_PER_MINUTE)}px`,
        height: `${Math.max(26, duration * PX_PER_MINUTE)}px`,
        insetInlineStart: `calc(${offsetPct}% + 3px)`,
        width: `calc(${widthPct}% - 6px)`,
        borderInlineStartColor: color,
        backgroundColor: `${color}16`,
      }}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="truncate font-semibold text-foreground">
          {appointmentLabel(appointment)}
        </span>
        {conflicted && (
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-500/20 px-1 py-px text-[9px] font-semibold text-amber-800 dark:text-amber-200">
            <AlertTriangle className="size-2.5" /> تداخل
          </span>
        )}
      </div>
      <span className="block truncate text-[10px] text-muted-foreground">
        {appointmentTimeRange(appointment)}
        {duration >= 45 ? ` · ${appointmentTypeTitle(appointment, types)}` : ""}
      </span>
    </button>
  );
}

export interface TimeGridProps {
  days: CalendarDay[];
  appointments: AppointmentRow[];
  types: AppointmentTypeRow[];
  resources: AppointmentResourceRow[];
  settings: AppointmentSettingsRow;
  selectedId?: string | null;
  onSelect: (appointment: AppointmentRow) => void;
  onCreateAt: (date: Date) => void;
  onQuickChange: (appointment: AppointmentRow, start: Date, end: Date) => void;
}

export function TimeGridCalendar({
  days,
  appointments,
  types,
  resources,
  settings,
  selectedId,
  onSelect,
  onCreateAt,
  onQuickChange,
}: TimeGridProps) {
  const startHour = Math.max(0, parseTimeToMinutes(settings.workingHoursStart) / 60 - 1);
  const endHour = Math.min(24, Math.ceil(parseTimeToMinutes(settings.workingHoursEnd) / 60 + 2));
  const startMinute = Math.floor(startHour) * 60;
  const endMinute = Math.ceil(endHour) * 60;
  const totalMinutes = endMinute - startMinute;
  const slots = Math.ceil(totalMinutes / SLOT_MINUTES);
  const [nowMinutes, setNowMinutes] = React.useState(() => minutesOfDay(new Date()));

  React.useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) setNowMinutes(minutesOfDay(new Date()));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const conflicts = React.useMemo(
    () => conflictIds(appointments, resources),
    [appointments, resources],
  );
  const dayBuckets = React.useMemo(
    () =>
      days.map((day) => ({
        day,
        positioned: layoutDayAppointments(appointmentsForDay(appointments, day.date)),
      })),
    [appointments, days],
  );
  const hourRows = React.useMemo(
    () =>
      Array.from({ length: Math.ceil(totalMinutes / 60) }, (_, index) => {
        const minutes = startMinute + index * 60;
        return {
          minutes,
          label: toFa(`${String(Math.floor(minutes / 60)).padStart(2, "0")}:00`),
        };
      }),
    [startMinute, totalMinutes],
  );
  const slotMinutes = React.useMemo(
    () =>
      Array.from({ length: slots }, (_, index) => startMinute + index * SLOT_MINUTES),
    [slots, startMinute],
  );

  const showNowLine = nowMinutes >= startMinute && nowMinutes <= endMinute;

  return (
    <Card className="overflow-hidden p-0">
      <div className="overflow-x-auto">
        <div
          className="grid min-w-[52rem]"
          style={{ gridTemplateColumns: `4rem repeat(${days.length}, minmax(8rem, 1fr))` }}
        >
          <div className="sticky top-0 z-30 border-b bg-card" />
          {days.map((day) => (
            <div
              key={day.key}
              className={cn(
                "sticky top-0 z-30 flex items-center justify-center gap-1.5 border-b border-s bg-card px-2 py-2.5 text-center",
                day.isToday && "bg-primary/5",
              )}
            >
              <span className="text-[11px] font-medium text-muted-foreground">{day.weekday}</span>
              <span
                className={cn(
                  "inline-flex size-6 items-center justify-center rounded-full text-xs font-bold",
                  day.isToday ? "bg-primary text-primary-foreground" : "text-foreground",
                )}
              >
                {day.dayNumber}
              </span>
            </div>
          ))}

          <div className="relative border-e bg-muted/15" style={{ height: totalMinutes * PX_PER_MINUTE }}>
            {hourRows.map((row) => (
              <div
                key={row.minutes}
                dir="ltr"
                className="absolute inset-x-0 flex items-start justify-center border-t border-border/50 pt-1 text-[10px] font-medium tabular-nums text-muted-foreground"
                style={{ top: (row.minutes - startMinute) * PX_PER_MINUTE, height: 60 * PX_PER_MINUTE }}
              >
                {row.label}
              </div>
            ))}
          </div>

          {dayBuckets.map(({ day, positioned }) => (
            <div
              key={day.key}
              className={cn("relative border-e", day.isToday && "bg-primary/[0.015]")}
              style={{ height: totalMinutes * PX_PER_MINUTE }}
            >
              {slotMinutes.map((minute) => {
                const slotDate = new Date(day.date);
                slotDate.setHours(0, 0, 0, 0);
                slotDate.setMinutes(minute);
                return (
                  <button
                    key={minute}
                    type="button"
                    onClick={() => onCreateAt(slotDate)}
                    aria-label={`ثبت قرار در ${day.weekday} ${jalaliFullDate(day.date)} ساعت ${timeLabel(slotDate)}`}
                    className={cn(
                      "absolute inset-x-0 transition-colors hover:bg-primary/5 focus-visible:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ring)]",
                      minute % 60 === 0
                        ? "border-t border-border/50"
                        : "border-t border-dashed border-border/25",
                    )}
                    style={{
                      top: (minute - startMinute) * PX_PER_MINUTE,
                      height: SLOT_MINUTES * PX_PER_MINUTE,
                    }}
                  />
                );
              })}

              {day.isToday && showNowLine && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                  style={{ top: (nowMinutes - startMinute) * PX_PER_MINUTE }}
                >
                  <span className="size-2 -ms-1 rounded-full bg-rose-500" />
                  <span className="h-[1.5px] flex-1 bg-rose-500/80" />
                </div>
              )}

              {positioned.map(({ appointment, colIndex, colCount }) => (
                <AppointmentBlock
                  key={appointment.id}
                  appointment={appointment}
                  types={types}
                  startMinute={startMinute}
                  colIndex={colIndex}
                  colCount={colCount}
                  selected={selectedId === appointment.id}
                  conflicted={conflicts.has(appointment.id)}
                  onSelect={() => onSelect(appointment)}
                  onQuickChange={(start, end) => onQuickChange(appointment, start, end)}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

export interface MonthCalendarProps {
  days: CalendarDay[];
  appointments: AppointmentRow[];
  types: AppointmentTypeRow[];
  onSelect: (appointment: AppointmentRow) => void;
  onDayClick: (day: Date) => void;
}

export function MonthCalendar({ days, appointments, types, onSelect, onDayClick }: MonthCalendarProps) {
  const grouped = React.useMemo(() => groupAppointmentsByDay(appointments), [appointments]);
  return (
    <Card className="overflow-hidden p-0">
      <div className="grid grid-cols-7 border-b bg-muted/30">
        {["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"].map((label) => (
          <div key={label} className="border-e px-2 py-2 text-center text-[11px] font-medium text-muted-foreground last:border-e-0">
            {label}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const dayRows = grouped.get(day.key) ?? [];
          return (
            <div
              key={day.key}
              className={cn(
                "min-h-28 border-b border-e p-1.5 last:border-e-0",
                day.isOutsideMonth && "bg-muted/20 opacity-45",
                day.isToday && "bg-primary/5",
              )}
            >
              <button
                type="button"
                onClick={() => onDayClick(day.date)}
                className={cn(
                  "mb-1 inline-flex size-6 items-center justify-center rounded-full text-[11px] font-semibold hover:bg-muted",
                  day.isToday ? "bg-primary text-primary-foreground" : "text-muted-foreground",
                )}
                title={`نمای روز ${jalaliFullDate(day.date)}`}
              >
                {day.dayNumber}
              </button>
              <div className="space-y-1">
                {dayRows.slice(0, 3).map((appointment) => {
                  const color = appointmentTypeColor(appointment, types);
                  return (
                    <button
                      key={appointment.id}
                      type="button"
                      onClick={() => onSelect(appointment)}
                      className="block w-full overflow-hidden rounded border-s-2 px-1 py-0.5 text-start text-[10px] leading-tight hover:brightness-95"
                      style={{ borderInlineStartColor: color, backgroundColor: `${color}1a` }}
                      title={`${timeLabel(new Date(appointment.startTime))} — ${appointmentLabel(appointment)}`}
                    >
                      <span className="block truncate font-medium">{appointmentLabel(appointment)}</span>
                      <span className="block truncate text-muted-foreground">
                        {timeLabel(new Date(appointment.startTime))} · {appointmentTypeTitle(appointment, types)}
                      </span>
                    </button>
                  );
                })}
                {dayRows.length > 3 && (
                  <button
                    type="button"
                    onClick={() => onDayClick(day.date)}
                    className="text-[10px] font-medium text-primary hover:underline"
                  >
                    +{toFa(dayRows.length - 3)} قرار دیگر
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export interface ListCalendarProps {
  appointments: AppointmentRow[];
  types: AppointmentTypeRow[];
  onSelect: (appointment: AppointmentRow) => void;
}

export function ListCalendar({ appointments, types, onSelect }: ListCalendarProps) {
  const dayGroups = React.useMemo(() => {
    const sorted = [...appointments].sort(
      (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
    );
    const groups: Array<{ key: string; date: Date; items: AppointmentRow[] }> = [];
    for (const item of sorted) {
      const d = new Date(item.startTime);
      const key = dateKey(d);
      const last = groups[groups.length - 1];
      if (last && last.key === key) {
        last.items.push(item);
      } else {
        groups.push({ key, date: d, items: [item] });
      }
    }
    return groups;
  }, [appointments]);

  if (dayGroups.length === 0) {
    return (
      <Card className="p-8 text-center text-sm text-muted-foreground">
        قرار یا رزروی در این بازه پیدا نشد.
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden p-0">
      <div className="divide-y">
        {dayGroups.map((group) => (
          <div key={group.key}>
            <div className="bg-muted/35 px-3.5 py-1.5 text-[11px] font-semibold text-muted-foreground">
              {weekdayLabel(group.date)} · {jalaliFullDate(group.date)}
            </div>
            <div className="divide-y divide-border/50">
              {group.items.map((appointment) => {
                const color = appointmentTypeColor(appointment, types);
                return (
                  <button
                    key={appointment.id}
                    type="button"
                    onClick={() => onSelect(appointment)}
                    className="flex w-full flex-wrap items-center gap-3 px-3.5 py-2.5 text-start hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ring)]"
                  >
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span className="w-24 shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">
                      {appointmentTimeRange(appointment)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{appointment.title}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        <span>{appointmentTypeTitle(appointment, types)}</span>
                        {customerName(appointment.customer) && (
                          <span>· {customerName(appointment.customer)}</span>
                        )}
                        {appointment.crmLead && (
                          <span>· فرصت: {appointment.crmLead.title}</span>
                        )}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                        APPOINTMENT_STATUS_COLORS[appointment.status],
                      )}
                    >
                      {APPOINTMENT_STATUS_LABELS[appointment.status]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

export interface StaffScheduleProps {
  days: CalendarDay[];
  appointments: AppointmentRow[];
  types: AppointmentTypeRow[];
  resources: AppointmentResourceRow[];
  onSelect: (appointment: AppointmentRow) => void;
}

export function StaffSchedule({ days, appointments, types, resources, onSelect }: StaffScheduleProps) {
  const staff = React.useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    for (const appointment of appointments) {
      if (appointment.responsibleUser) {
        map.set(appointment.responsibleUser.id, {
          id: appointment.responsibleUser.id,
          name:
            appointment.responsibleUser.fullName ||
            appointment.responsibleUser.username ||
            "نیرو",
        });
      }
      for (const assignment of appointment.resourceAssignments ?? []) {
        const resource = assignment.resource ?? resources.find((item) => item.id === assignment.resourceId);
        if (!resource) continue;
        map.set(resource.id, { id: resource.id, name: resource.name });
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "fa"));
  }, [appointments, resources]);

  const byDay = React.useMemo(
    () => groupAppointmentsByDay(appointments),
    [appointments],
  );

  if (staff.length === 0) {
    return (
      <Card className="p-8 text-center text-sm text-muted-foreground">
        در این بازه قراری به نیرو یا منبعی تخصیص داده نشده است.
      </Card>
    );
  }

  const rowsFor = (staffId: string, dayKey: string) =>
    (byDay.get(dayKey) ?? []).filter(
      (appointment) =>
        appointment.responsibleUserId === staffId ||
        (appointment.resourceAssignments ?? []).some(
          (assignment) => assignment.resourceId === staffId,
        ),
    );

  return (
    <Card className="overflow-x-auto p-0">
      <div className="min-w-[54rem]">
        <div className="grid border-b bg-muted/30" style={{ gridTemplateColumns: `12rem repeat(${days.length}, 1fr)` }}>
          <div className="border-e px-3 py-2 text-xs font-medium text-muted-foreground">
            <UserRound className="me-1 inline size-3.5" /> نیرو / منبع
          </div>
          {days.map((day) => (
            <div key={day.key} className={cn("border-e px-2 py-2 text-center text-[11px]", day.isToday && "bg-primary/5")}>
              <span className="text-muted-foreground">{day.weekday}</span>
              <span className="ms-1 font-bold">{day.dayNumber}</span>
            </div>
          ))}
        </div>
        {staff.map((member) => (
          <div key={member.id} className="grid border-b last:border-b-0" style={{ gridTemplateColumns: `12rem repeat(${days.length}, 1fr)` }}>
            <div className="flex items-center border-e px-3 py-2 text-xs font-medium">
              <span className="truncate">{member.name}</span>
            </div>
            {days.map((day) => {
              const rows = rowsFor(member.id, day.key);
              return (
                <div key={day.key} className={cn("min-h-16 space-y-1 border-e p-1", day.isToday && "bg-primary/5")}>
                  {rows.length === 0 ? (
                    <span className="flex h-full items-center justify-center text-[10px] text-muted-foreground/60">
                      <Clock3 className="size-3" />
                    </span>
                  ) : (
                    rows.map((appointment) => {
                      const color = appointmentTypeColor(appointment, types);
                      return (
                        <button
                          key={appointment.id}
                          type="button"
                          onClick={() => onSelect(appointment)}
                          className="block w-full overflow-hidden rounded border-s-2 px-1 py-0.5 text-start text-[10px] leading-tight hover:brightness-95"
                          style={{ borderInlineStartColor: color, backgroundColor: `${color}1a` }}
                          title={`${appointmentTimeRange(appointment)} — ${appointmentLabel(appointment)}`}
                        >
                          <span className="block font-medium">{timeLabel(new Date(appointment.startTime))}</span>
                          <span className="block truncate">{appointmentLabel(appointment)}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </Card>
  );
}

export function CalendarRangeLabel({ anchor, view }: { anchor: Date; view: string }) {
  if (view === "day") {
    return (
      <Badge variant="secondary" className="text-xs">
        {jalaliFullDate(anchor)}
      </Badge>
    );
  }
  if (view === "month") {
    return (
      <Badge variant="secondary" className="text-xs">
        {jalaliMonthLabel(anchor)}
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="text-xs">
      هفتهٔ {jalaliFullDate(new Date(anchor))}
    </Badge>
  );
}
