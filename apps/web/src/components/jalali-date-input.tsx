"use client";

import * as React from "react";
import { Calendar as CalendarIcon } from "lucide-react";

import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import {
  JALALI_MAX_YEAR,
  faToEn,
  formatJalali,
  isValidJalali,
  parseJalali,
  toGregorian,
  toJalali,
} from "@/lib/jalali";
import { cn } from "@/lib/utils";

const CALENDAR_START_MONTH = toGregorian(1310, 1, 1);
const CALENDAR_END_MONTH = toGregorian(1435, 12, 29);

/** پاک‌سازی ورودی کاربر: ارقام فارسی/عربی → انگلیسی و حذف هر کاراکتر غیرعددی. */
function sanitizeDigits(input: string, maxLen: number): string {
  return faToEn(input).replace(/\D/g, "").slice(0, maxLen);
}

/** آیا مقدارِ یک فیلد به‌تنهایی از محدوده خارج است؟ (برای حاشیه‌ی قرمزِ زودهنگام) */
function fieldOutOfRange(value: string, max: number): boolean {
  if (value === "") return false;
  const n = Number(value);
  return n > max || (n === 0 && value.length >= 2);
}

/** بعد از پر شدنِ یک فیلد، به فیلدِ بعدی برو. */
function shouldAdvance(value: string, field: "day" | "month"): boolean {
  if (value.length >= 2) return true;
  const n = Number(value);
  if (field === "day") return n >= 4; // روزِ ۴ تا ۹ فقط یک‌رقمی است
  return n >= 2; // ماهِ ۲ تا ۹ فقط یک‌رقمی است
}

/** حالت سه فیلد (همیشه ارقام انگلیسی). */
interface FieldState {
  day: string;
  month: string;
  year: string;
}

const EMPTY_FIELDS: FieldState = { day: "", month: "", year: "" };

/** آیا دو مقدارِ عددی معادل‌اند؟ («05» و «5» یکی‌اند؛ رشته‌ی خالی فقط با خالی برابر است) */
function partsEqual(a: string, b: string): boolean {
  if (a === "" || b === "") return a === b;
  return Number(a) === Number(b);
}

/** رشته‌ی ISO میلادی (متناظر با تاریخ شمسی مثل «۱۴۰۵/۰۵/۱۸») → Date در ظهر محلی (۱۲:۰۰:۰۰)؛ اگر نامعتبر بود null. */
function isoToLocalDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (m) {
    const gy = Number(m[1]);
    const gm = Number(m[2]);
    const gd = Number(m[3]);
    const d = new Date(gy, gm - 1, gd, 12, 0, 0);
    if (
      d.getFullYear() === gy &&
      d.getMonth() === gm - 1 &&
      d.getDate() === gd
    ) {
      return d;
    }
    return null;
  }
  const utcMidnight = /^(\d{4})-(\d{2})-(\d{2})T00:00:00(?:\.\d+)?Z$/.exec(iso);
  if (utcMidnight) {
    const gy = Number(utcMidnight[1]);
    const gm = Number(utcMidnight[2]);
    const gd = Number(utcMidnight[3]);
    const d = new Date(gy, gm - 1, gd, 12, 0, 0);
    if (
      d.getFullYear() === gy &&
      d.getMonth() === gm - 1 &&
      d.getDate() === gd
    ) {
      return d;
    }
    return null;
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
}

/** Date → رشته‌ی ISO «YYYY-MM-DD» بر اساس اجزای محلی. */
function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** قالب‌بندی رشتهٔ تاریخ شمسی با ارقام انگلیسی «YYYY/MM/DD» (برای فیلدهایی مثل تاریخ تولد). */
function formatEnJalaliString(jy: number, jm: number, jd: number): string {
  return `${String(jy).padStart(4, "0")}/${String(jm).padStart(2, "0")}/${String(jd).padStart(2, "0")}`;
}

/** استخراج سه فیلد از مقدار ورودی (ISO یا رشتهٔ شمسی)؛ اگر خالی/نامعتبر بود فیلدهای خالی برمی‌گرداند. */
function fieldsFromValue(
  value: string | undefined,
  valueFormat: "iso" | "jalali",
): FieldState {
  if (!value) return EMPTY_FIELDS;
  if (valueFormat === "jalali") {
    const parsed = parseJalali(value);
    if (parsed) {
      return {
        day: String(parsed.jd),
        month: String(parsed.jm),
        year: String(parsed.jy),
      };
    }
  }
  const d = isoToLocalDate(value);
  if (!d) return EMPTY_FIELDS;
  const { jy, jm, jd } = toJalali(d);
  return { day: String(jd), month: String(jm), year: String(jy) };
}

export interface JalaliDateInputProps {
  /** تاریخ به‌صورت ISO میلادی («2026-08-09») یا رشتهٔ شمسی («1370/05/14») بسته به valueFormat. */
  value?: string;
  /** فقط وقتی هر سه فیلد معتبر باشند یا از تقویم انتخاب شود صدا زده می‌شود. */
  onChange: (formatted: string) => void;
  disabled?: boolean;
  /** روی فیلد «روز» می‌نشیند؛ فیلدهای دیگر «<id>-month» و «<id>-year» می‌گیرند. */
  id?: string;
  className?: string;
  /** نمایش تقویم کوچک شمسی کنار فیلد با فوکوس/کلیک (پیش‌فرض: فعال). */
  showCalendar?: boolean;
  /** قالب مقدار خروجی/ورودی: «iso» (پیش‌فرض) یا «jalali» («1370/05/14»). */
  valueFormat?: "iso" | "jalali";
}

/**
 * ورودی تاریخ شمسی با سه فیلد عددی + تقویم کوچک شمسی فوری در کنار فیلد.
 *
 * با کلیک یا فوکوس روی هر یک از خانه‌های روز/ماه/سال (یا آیکون تقویم)،
 * تقویم کوچک شمسی فوراً کنارش باز می‌شود و هم‌زمان امکان تایپ مستقیم هم حفظ می‌گردد.
 */
export function JalaliDateInput({
  value,
  onChange,
  disabled = false,
  id,
  className,
  showCalendar = true,
  valueFormat = "iso",
}: JalaliDateInputProps) {
  const [fields, setFields] = React.useState<FieldState>(() =>
    fieldsFromValue(value, valueFormat),
  );
  const [syncedValue, setSyncedValue] = React.useState(value);
  const [open, setOpen] = React.useState(false);

  const anchorRef = React.useRef<HTMLDivElement>(null);
  const dayRef = React.useRef<HTMLInputElement>(null);
  const monthRef = React.useRef<HTMLInputElement>(null);
  const yearRef = React.useRef<HTMLInputElement>(null);
  const lastEmitted = React.useRef<string | null>(null);
  const dialogMountSettledRef = React.useRef(false);

  // جلوگیری از باز شدن ناخواستهٔ تقویم هنگام autoFocus خودکار Radix Dialog در لحظهٔ باز شدن مودال
  React.useEffect(() => {
    const id = window.setTimeout(() => {
      dialogMountSettledRef.current = true;
    }, 50);
    return () => window.clearTimeout(id);
  }, []);

  if (syncedValue !== value) {
    setSyncedValue(value);
    setFields((prev) => {
      const next = fieldsFromValue(value, valueFormat);
      return partsEqual(prev.day, next.day) &&
        partsEqual(prev.month, next.month) &&
        partsEqual(prev.year, next.year)
        ? prev
        : next;
    });
  }

  const dayNum = fields.day === "" ? 0 : Number(fields.day);
  const monthNum = fields.month === "" ? 0 : Number(fields.month);
  const yearNum = fields.year === "" ? 0 : Number(fields.year);

  const complete =
    fields.day !== "" && fields.month !== "" && fields.year !== "";
  const valid = complete && isValidJalali(yearNum, monthNum, dayNum);

  const invalid = complete && !valid;
  const dayInvalid = invalid || fieldOutOfRange(fields.day, 31);
  const monthInvalid = invalid || fieldOutOfRange(fields.month, 12);
  const yearInvalid = invalid || fieldOutOfRange(fields.year, JALALI_MAX_YEAR);

  const selectedDate = React.useMemo(() => {
    if (!valid) return undefined;
    const g = toGregorian(yearNum, monthNum, dayNum);
    return new Date(g.getFullYear(), g.getMonth(), g.getDate(), 12, 0, 0);
  }, [valid, yearNum, monthNum, dayNum]);

  const previewMonth = React.useMemo(() => {
    if (selectedDate) return selectedDate;
    if (
      fields.year.length === 4 &&
      yearNum >= 1300 &&
      yearNum <= 1450 &&
      monthNum >= 1 &&
      monthNum <= 12
    ) {
      const g = toGregorian(yearNum, monthNum, 1);
      return new Date(g.getFullYear(), g.getMonth(), g.getDate(), 12, 0, 0);
    }
    return new Date();
  }, [selectedDate, fields.year.length, yearNum, monthNum]);

  const [calendarMonth, setCalendarMonth] = React.useState<Date>(previewMonth);

  React.useEffect(() => {
    setCalendarMonth(previewMonth);
  }, [previewMonth]);

  const emitDate = React.useCallback(
    (jy: number, jm: number, jd: number): string => {
      if (valueFormat === "jalali") {
        return formatEnJalaliString(jy, jm, jd);
      }
      const g = toGregorian(jy, jm, jd);
      return toIsoDate(
        new Date(g.getFullYear(), g.getMonth(), g.getDate(), 12, 0, 0),
      );
    },
    [valueFormat],
  );

  React.useEffect(() => {
    if (!valid) {
      lastEmitted.current = null;
      return;
    }
    const formatted = emitDate(yearNum, monthNum, dayNum);
    if (formatted === value) {
      lastEmitted.current = formatted;
      return;
    }
    if (lastEmitted.current !== formatted) {
      lastEmitted.current = formatted;
      onChange(formatted);
    }
  }, [dayNum, monthNum, yearNum, valid, value, onChange, emitDate]);

  const handleFieldChange =
    (field: "day" | "month" | "year") =>
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const maxLen = field === "year" ? 4 : 2;
      const next = sanitizeDigits(e.target.value, maxLen);
      if (next !== e.target.value) {
        e.target.value = next;
      }
      setFields((prev) => ({ ...prev, [field]: next }));
      if (field !== "year" && shouldAdvance(next, field)) {
        (field === "day" ? monthRef : yearRef).current?.focus();
      }
    };

  const handleCalendarSelect = (picked: Date | undefined) => {
    if (!picked) return;
    const noon = new Date(
      picked.getFullYear(),
      picked.getMonth(),
      picked.getDate(),
      12,
      0,
      0,
    );
    const { jy, jm, jd } = toJalali(noon);
    setFields({ day: String(jd), month: String(jm), year: String(jy) });
    const formatted = emitDate(jy, jm, jd);
    lastEmitted.current = formatted;
    if (formatted !== value) {
      onChange(formatted);
    }
    setOpen(false);
  };

  const handleSelectToday = () => {
    handleCalendarSelect(new Date());
  };

  const dayInputId = id;
  const monthInputId = id ? `${id}-month` : undefined;
  const yearInputId = id ? `${id}-year` : undefined;

  const handleInputFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    e.currentTarget.select();
    if (!showCalendar || disabled) return;
    if (
      !e.currentTarget.closest('[data-slot="dialog-content"]') ||
      dialogMountSettledRef.current
    ) {
      setOpen(true);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && open) {
      e.stopPropagation();
      setOpen(false);
    }
  };

  const inputBox = (
    <div
      ref={anchorRef}
      dir="rtl"
      onClick={() => {
        if (showCalendar && !disabled && !open) {
          setOpen(true);
        }
      }}
      className={cn("flex w-fit shrink-0 items-center", className)}
    >
      <div
        className={cn(
          "flex h-9 items-center overflow-hidden rounded-[10px] border border-[var(--separator-strong)] bg-card text-sm shadow-xs transition-colors focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/20",
          invalid && "border-destructive",
          disabled && "opacity-60",
        )}
      >
        <Input
          id={dayInputId}
          ref={dayRef}
          inputMode="numeric"
          autoComplete="off"
          placeholder="روز"
          title="روز"
          value={fields.day}
          onChange={handleFieldChange("day")}
          onFocus={handleInputFocus}
          onKeyDown={handleInputKeyDown}
          disabled={disabled}
          aria-invalid={dayInvalid || undefined}
          aria-label="روز"
          className="h-9 w-10 min-w-0 rounded-none border-0 bg-transparent px-1 text-center shadow-none tabular-nums focus-visible:ring-0 focus-visible:ring-offset-0"
        />
        <span aria-hidden className="h-9 w-px shrink-0 bg-border" />
        <Input
          id={monthInputId}
          ref={monthRef}
          inputMode="numeric"
          autoComplete="off"
          placeholder="ماه"
          title="ماه"
          value={fields.month}
          onChange={handleFieldChange("month")}
          onFocus={handleInputFocus}
          onKeyDown={handleInputKeyDown}
          disabled={disabled}
          aria-invalid={monthInvalid || undefined}
          aria-label="ماه"
          className="h-9 w-10 min-w-0 rounded-none border-0 bg-transparent px-1 text-center shadow-none tabular-nums focus-visible:ring-0 focus-visible:ring-offset-0"
        />
        <span aria-hidden className="h-9 w-px shrink-0 bg-border" />
        <Input
          id={yearInputId}
          ref={yearRef}
          inputMode="numeric"
          autoComplete="off"
          placeholder="سال"
          title="سال"
          value={fields.year}
          onChange={handleFieldChange("year")}
          onFocus={handleInputFocus}
          onKeyDown={handleInputKeyDown}
          disabled={disabled}
          aria-invalid={yearInvalid || undefined}
          aria-label="سال"
          className="h-9 w-14 min-w-0 rounded-none border-0 bg-transparent px-1 text-center shadow-none tabular-nums focus-visible:ring-0 focus-visible:ring-offset-0"
        />
        {showCalendar && (
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            aria-label="باز کردن تقویم شمسی"
            title="انتخاب از تقویم شمسی"
            onClick={(e) => {
              e.stopPropagation();
              if (!disabled) setOpen((prev) => !prev);
            }}
            className="flex h-9 w-8 shrink-0 items-center justify-center border-s border-border/70 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-primary cursor-pointer disabled:cursor-not-allowed"
          >
            <CalendarIcon className="size-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  if (!showCalendar) {
    return inputBox;
  }

  return (
    <Popover open={open} onOpenChange={(next) => !disabled && setOpen(next)}>
      <PopoverAnchor asChild>{inputBox}</PopoverAnchor>
      <PopoverContent
        align="start"
        sideOffset={6}
        dir="rtl"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => {
          const target = e.target as Node | null;
          if (target && anchorRef.current?.contains(target)) {
            e.preventDefault();
          }
        }}
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className="z-[100] w-auto rounded-[14px] border border-[var(--separator-strong)] bg-popover p-2 shadow-lg"
      >
        <div className="flex flex-col gap-1.5" data-testid="jalali-mini-calendar">
          <Calendar
            mode="single"
            selected={selectedDate}
            onSelect={handleCalendarSelect}
            month={calendarMonth}
            onMonthChange={setCalendarMonth}
            captionLayout="dropdown"
            startMonth={CALENDAR_START_MONTH}
            endMonth={CALENDAR_END_MONTH}
            className="p-1 [--cell-size:--spacing(7)] text-xs"
          />
          <div className="flex items-center justify-between gap-2 border-t border-border/60 px-1 pt-1.5 text-[11px]">
            <span className="text-muted-foreground tabular-nums">
              {selectedDate ? formatJalali(selectedDate) : "تاریخ را انتخاب کنید"}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleSelectToday}
                className="rounded-md bg-primary/10 px-2 py-0.5 font-semibold text-primary transition-colors hover:bg-primary/20 cursor-pointer"
              >
                امروز
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md px-2 py-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
              >
                بستن
              </button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
