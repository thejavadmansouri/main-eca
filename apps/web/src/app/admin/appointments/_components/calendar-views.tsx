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
  findConflicts,
  groupAppointmentsByDay,
  jalaliFullDate,
  jalaliMonthLabel,
  minutesOfDay,
  parseTimeToMinutes,
  timeLabel,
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
  for (const appointment of appointments) {
    const conflicts = findConflicts(
      {
        id: appointment.id,
        startTime: appointment.startTime,
        endTime: appointment.endTime,
        resourceIds:
          appointment.resourceAssignments?.map((assignment) => assignment.resourceId) ?? [],
        responsibleUserId: appointment.responsibleUserId,
      },
      appointments,
      resources,
    );
    if (conflicts.length) ids.add(appointment.id);
  }
  return ids;
}

function AppointmentBlock({
  appointment,
  types,
  selected,
  conflicted,
  onSelect,
  onQuickChange,
}: {
  appointment: AppointmentRow;
  types: AppointmentTypeRow[];
  selected: boolean;
  conflicted: boolean;
  onSelect: () => void;
  onQuickChange: (start: Date, end: Date) => void;
}) {
  const color = appointmentTypeColor(appointment, types);
  const start = new Date(appointment.startTime);
  const end = new Date(appointment.endTime);
  const duration = Math.max(15, Math.round((end.getTime() - start.getTime()) / 60_000));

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

  return (
    <button
      type="button"
      onClick={onSelect}
      onKeyDown={handleKeyDown}
      title={`${appointmentLabel(appointment)} — ${appointmentTimeRange(appointment)} (Alt+→/← جابه‌جایی، Alt+↑/↓ تغییر مدت)`}
      className={cn(
        "absolute inset-x-1 z-10 overflow-hidden rounded-md border-s-[3px] px-1.5 py-1 text-start text-[10px] leading-tight shadow-sm transition-shadow hover:z-20 hover:shadow-md focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]",
        selected && "z-20 ring-2 ring-primary",
      )}
      style={{
        top: `${minutesOfDay(start) * PX_PER_MINUTE}px`,
        height: `${Math.max(24, duration * PX_PER_MINUTE)}px`,
        borderInlineStartColor: color,
        backgroundColor: `${color}1f`,
      }}
    >
      <span className="block truncate font-bold text-foreground">
        {appointmentLabel(appointment)}
      </span>
      <span className="block truncate text-muted-foreground">
        {appointmentTimeRange(appointment)} · {appointmentTypeTitle(appointment, types)}
      </span>
      <span className="mt-0.5 flex flex-wrap items-center gap-1">
        <span
          className={cn(
            "inline-flex rounded-full border px-1 py-px text-[9px] font-medium",
            APPOINTMENT_STATUS_COLORS[appointment.status],
          )}
        >
          {APPOINTMENT_STATUS_LABELS[appointment.status]}
        </span>
        {conflicted && (
          <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-1 py-px text-[9px] font-semibold text-amber-700">
            <AlertTriangle className="size-2.5" /> تداخل
          </span>
        )}
        {appointment.source !== "INTERNAL" && (
          <span className="inline-flex rounded-full bg-muted px-1 py-px text-[9px] text-muted-foreground">
            {APPOINTMENT_SOURCE_LABELS[appointment.source]}
          </span>
        )}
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
  const conflicts = React.useMemo(
    () => conflictIds(appointments, resources),
    [appointments, resources],
  );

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
                "sticky top-0 z-30 border-b border-s bg-card px-2 py-2 text-center",
                day.isToday && "bg-primary/5",
              )}
            >
              <p className="text-[11px] text-muted-foreground">{day.weekday}</p>
              <p className={cn("text-sm font-bold", day.isToday && "text-primary")}>
                {day.dayNumber}
              </p>
              <p className="text-[10px] text-muted-foreground">{jalaliFullDate(day.date)}</p>
            </div>
          ))}

          <div className="relative border-e bg-muted/20" style={{ height: totalMinutes * PX_PER_MINUTE }}>
            {Array.from({ length: Math.ceil(totalMinutes / 60) }, (_, index) => {
              const minutes = startMinute + index * 60;
              return (
                <div
                  key={minutes}
                  className="absolute inset-x-0 -translate-y-1/2 pe-1 text-end text-[10px] text-muted-foreground"
                  style={{ top: (minutes - startMinute) * PX_PER_MINUTE }}
                >
                  {toFa(`${String(Math.floor(minutes / 60)).padStart(2, "0")}:۰۰`)}
                </div>
              );
            })}
          </div>

          {days.map((day) => {
            const dayAppointments = appointmentsForDay(appointments, day.date);
            return (
              <div
                key={day.key}
                className="relative border-e"
                style={{ height: totalMinutes * PX_PER_MINUTE }}
              >
                {Array.from({ length: slots }, (_, index) => {
                  const minute = startMinute + index * SLOT_MINUTES;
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
                        "absolute inset-x-0 border-b border-border/40 transition-colors hover:bg-primary/5 focus-visible:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ring)]",
                        index % 2 === 0 && "bg-muted/10",
                      )}
                      style={{
                        top: (minute - startMinute) * PX_PER_MINUTE,
                        height: SLOT_MINUTES * PX_PER_MINUTE,
                      }}
                    />
                  );
                })}

                {dayAppointments.map((appointment) => (
                  <AppointmentBlock
                    key={appointment.id}
                    appointment={appointment}
                    types={types}
                    selected={selectedId === appointment.id}
                    conflicted={conflicts.has(appointment.id)}
                    onSelect={() => onSelect(appointment)}
                    onQuickChange={(start, end) => onQuickChange(appointment, start, end)}
                  />
                ))}
              </div>
            );
          })}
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
  const rows = React.useMemo(
    () =>
      [...appointments].sort(
        (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
      ),
    [appointments],
  );

  if (rows.length === 0) {
    return (
      <Card className="p-8 text-center text-sm text-muted-foreground">
        قرار یا رزروی در این بازه پیدا نشد.
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden p-0">
      <div className="divide-y">
        {rows.map((appointment) => (
          <button
            key={appointment.id}
            type="button"
            onClick={() => onSelect(appointment)}
            className="flex w-full flex-wrap items-center gap-3 px-3 py-2.5 text-start hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ring)]"
          >
            <span className="flex size-11 shrink-0 flex-col items-center justify-center rounded-lg bg-muted/60">
              <span className="text-[10px] text-muted-foreground">{jalaliFullDate(new Date(appointment.startTime)).split("/").slice(1).join("/")}</span>
              <span className="text-[11px] font-bold">{timeLabel(new Date(appointment.startTime))}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{appointment.title}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <span>{appointmentTimeRange(appointment)}</span>
                <span>{appointmentTypeTitle(appointment, types)}</span>
                {customerName(appointment.customer) && <span>{customerName(appointment.customer)}</span>}
              </span>
            </span>
            <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-medium", APPOINTMENT_STATUS_COLORS[appointment.status])}>
              {APPOINTMENT_STATUS_LABELS[appointment.status]}
            </span>
          </button>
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

  if (staff.length === 0) {
    return (
      <Card className="p-8 text-center text-sm text-muted-foreground">
        در این بازه قراری به نیرو یا منبعی تخصیص داده نشده است.
      </Card>
    );
  }

  const rowsFor = (staffId: string, day: Date) =>
    appointmentsForDay(appointments, day).filter(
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
              const rows = rowsFor(member.id, day.date);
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
