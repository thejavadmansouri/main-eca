"use client";

import * as React from "react";
import { Calendar as CalendarIcon, X } from "lucide-react";
import type { DateRange } from "react-day-picker";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { JalaliDateInput } from "@/components/jalali-date-input";
import {
  formatJalali,
  jalaliMonthLength,
  toGregorian,
  toIsoLocalDate,
  toJalali,
} from "@/lib/jalali";
import { cn } from "@/lib/utils";

export interface JalaliDateRange {
  from?: string;
  to?: string;
}

export interface JalaliDateRangePickerProps {
  from?: string;
  to?: string;
  onChange: (range: JalaliDateRange) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  showPresets?: boolean;
}

function parseIsoToLocalDate(value?: string): Date | undefined {
  if (!value) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (match) {
    const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return Number.isNaN(d.getTime()) ? undefined : d;
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return undefined;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

type PresetKey =
  | "today"
  | "yesterday"
  | "this_week"
  | "last_7"
  | "this_month"
  | "last_month"
  | "this_year";

const JALALI_PRESETS: { key: PresetKey; label: string }[] = [
  { key: "today", label: "امروز" },
  { key: "yesterday", label: "دیروز" },
  { key: "this_week", label: "این هفته" },
  { key: "last_7", label: "۷ روز اخیر" },
  { key: "this_month", label: "این ماه" },
  { key: "last_month", label: "ماه گذشته" },
  { key: "this_year", label: "امسال" },
];

export function computeJalaliPresetRange(
  key: PresetKey,
  now = new Date(),
): Required<JalaliDateRange> {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  switch (key) {
    case "today": {
      const iso = toIsoLocalDate(today);
      return { from: iso, to: iso };
    }
    case "yesterday": {
      const d = new Date(today);
      d.setDate(d.getDate() - 1);
      const iso = toIsoLocalDate(d);
      return { from: iso, to: iso };
    }
    case "this_week": {
      const back = (today.getDay() + 1) % 7;
      const start = new Date(today);
      start.setDate(start.getDate() - back);
      return { from: toIsoLocalDate(start), to: toIsoLocalDate(today) };
    }
    case "last_7": {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      return { from: toIsoLocalDate(start), to: toIsoLocalDate(today) };
    }
    case "this_month": {
      const { jy, jm } = toJalali(today);
      return {
        from: toIsoLocalDate(toGregorian(jy, jm, 1)),
        to: toIsoLocalDate(today),
      };
    }
    case "last_month": {
      const cur = toJalali(today);
      const jy = cur.jm === 1 ? cur.jy - 1 : cur.jy;
      const jm = cur.jm === 1 ? 12 : cur.jm - 1;
      const lastDay = jalaliMonthLength(jy, jm);
      return {
        from: toIsoLocalDate(toGregorian(jy, jm, 1)),
        to: toIsoLocalDate(toGregorian(jy, jm, lastDay)),
      };
    }
    case "this_year": {
      const { jy } = toJalali(today);
      return {
        from: toIsoLocalDate(toGregorian(jy, 1, 1)),
        to: toIsoLocalDate(today),
      };
    }
  }
}

export function JalaliDateRangePicker({
  from,
  to,
  onChange,
  placeholder = "انتخاب بازهٔ تاریخ شمسی",
  className,
  disabled = false,
  showPresets = true,
}: JalaliDateRangePickerProps) {
  const [open, setOpen] = React.useState(false);

  const fromDate = React.useMemo(() => parseIsoToLocalDate(from), [from]);
  const toDate = React.useMemo(() => parseIsoToLocalDate(to), [to]);

  const selectedRange: DateRange | undefined = React.useMemo(() => {
    if (!fromDate && !toDate) return undefined;
    return { from: fromDate, to: toDate };
  }, [fromDate, toDate]);

  const label = React.useMemo(() => {
    if (fromDate && toDate) {
      const f = formatJalali(fromDate);
      const t = formatJalali(toDate);
      return f === t ? f : `${f} تا ${t}`;
    }
    if (fromDate) return `از ${formatJalali(fromDate)}`;
    if (toDate) return `تا ${formatJalali(toDate)}`;
    return null;
  }, [fromDate, toDate]);

  const handleCalendarSelect = (range: DateRange | undefined) => {
    const nextFrom = range?.from ? toIsoLocalDate(range.from) : undefined;
    const nextTo = range?.to ? toIsoLocalDate(range.to) : undefined;
    onChange({ from: nextFrom, to: nextTo });
  };

  const handleClear = () => {
    onChange({ from: undefined, to: undefined });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div dir="rtl" className={cn("relative inline-flex items-center", className)}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            dir="rtl"
            className={cn(
              "h-9 w-full justify-between gap-2 px-3 font-normal text-xs",
              label && !disabled && "pe-8",
              !label && "text-muted-foreground",
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <CalendarIcon className="size-3.5 shrink-0 text-primary" />
              <span className="truncate tabular-nums">{label ?? placeholder}</span>
            </span>
          </Button>
        </PopoverTrigger>
        {label && !disabled ? (
          <button
            type="button"
            aria-label="پاک کردن بازهٔ تاریخ"
            onClick={handleClear}
            className="absolute end-1.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <X className="size-3" />
          </button>
        ) : null}
      </div>
      <PopoverContent
        align="start"
        dir="rtl"
        className="w-auto max-w-[calc(100vw-2rem)] p-3"
      >
        <div className="flex flex-col gap-3">
          {showPresets && (
            <div className="flex flex-wrap items-center gap-1.5 border-b pb-2.5">
              {JALALI_PRESETS.map((preset) => (
                <Button
                  key={preset.key}
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-7 rounded-full px-2.5 text-[11px]"
                  onClick={() => {
                    onChange(computeJalaliPresetRange(preset.key));
                    setOpen(false);
                  }}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          )}

          <div className="max-h-[340px] overflow-auto">
            <Calendar
              mode="range"
              selected={selectedRange}
              onSelect={handleCalendarSelect}
              defaultMonth={fromDate ?? new Date()}
              numberOfMonths={2}
              captionLayout="dropdown"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">از:</span>
                <JalaliDateInput
                  showCalendar={false}
                  value={fromDate ? toIsoLocalDate(fromDate) : undefined}
                  onChange={(iso) =>
                    onChange({
                      from: iso,
                      to: to && to < iso ? iso : to,
                    })
                  }
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">تا:</span>
                <JalaliDateInput
                  showCalendar={false}
                  value={toDate ? toIsoLocalDate(toDate) : undefined}
                  onChange={(iso) =>
                    onChange({
                      from: from && from > iso ? iso : from,
                      to: iso,
                    })
                  }
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {(from || to) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-[11px]"
                  onClick={() => onChange({ from: undefined, to: undefined })}
                >
                  پاک کردن
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                className="h-7 px-3 text-[11px]"
                onClick={() => setOpen(false)}
              >
                تأیید
              </Button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
