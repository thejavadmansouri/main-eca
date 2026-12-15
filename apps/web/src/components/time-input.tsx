"use client";

import * as React from "react";
import { ChevronDown, ChevronUp, Clock3, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { faToEn, toFaDigits } from "@/lib/jalali";
import { cn } from "@/lib/utils";

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);
const QUICK_MINUTES = [0, 15, 30, 45] as const;

interface ParsedTime {
  hour: number;
  minute: number;
}

function parseTimeValue(value?: string): ParsedTime | null {
  if (!value) return null;
  const normalized = faToEn(value).trim();
  const match = /^(\d{1,2}):(\d{1,2})(?::\d{1,2})?$/.exec(normalized);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  return { hour, minute };
}

function formatTwo(n: number): string {
  return String(n).padStart(2, "0");
}

function formatTimeValue(hour: number, minute: number): string {
  return `${formatTwo(hour)}:${formatTwo(minute)}`;
}

function sanitizeTimeDigits(raw: string): string {
  return faToEn(raw).replace(/\D/g, "").slice(0, 2);
}

export interface TimeInputProps {
  /** ساعت در قالب ۲۴ساعته «HH:mm» (مثلاً «09:30») یا رشتهٔ خالی. */
  value?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  clearable?: boolean;
  id?: string;
  "aria-label"?: string;
  "data-testid"?: string;
  className?: string;
}

/**
 * ورودی ساعت ۲۴ساعته با قابلیت اسکرول مستقیم ماوس روی ساعت/دقیقه
 * و باز شدن فوری پنل اسکرولی (چرخ ساعت و دقیقه + دکمه‌های سریع) بدون نیاز به تایپ.
 */
export function TimeInput({
  value = "",
  onChange,
  disabled = false,
  required = false,
  clearable,
  id,
  "aria-label": ariaLabel,
  "data-testid": dataTestId,
  className,
}: TimeInputProps) {
  const parsed = React.useMemo(() => parseTimeValue(value), [value]);

  const [open, setOpen] = React.useState(false);
  const [syncedValue, setSyncedValue] = React.useState(value);
  const [hourText, setHourText] = React.useState(() =>
    parsed ? formatTwo(parsed.hour) : "",
  );
  const [minuteText, setMinuteText] = React.useState(() =>
    parsed ? formatTwo(parsed.minute) : "",
  );

  if (syncedValue !== value) {
    setSyncedValue(value);
    const next = parseTimeValue(value);
    if (!next) {
      if (value === "") {
        setHourText("");
        setMinuteText("");
      }
    } else {
      if (hourText === "" || Number(hourText) !== next.hour) {
        setHourText(formatTwo(next.hour));
      }
      if (minuteText === "" || Number(minuteText) !== next.minute) {
        setMinuteText(formatTwo(next.minute));
      }
    }
  }

  const anchorRef = React.useRef<HTMLDivElement>(null);
  const hourInputRef = React.useRef<HTMLInputElement>(null);
  const minuteInputRef = React.useRef<HTMLInputElement>(null);
  const hourListRef = React.useRef<HTMLDivElement>(null);
  const minuteListRef = React.useRef<HTMLDivElement>(null);
  const dialogMountSettledRef = React.useRef(false);

  // جلوگیری از باز شدن ناخواستهٔ پاپ‌اور هنگام autoFocus خودکار Radix Dialog در لحظهٔ باز شدن مودال
  React.useEffect(() => {
    const id = window.setTimeout(() => {
      dialogMountSettledRef.current = true;
    }, 50);
    return () => window.clearTimeout(id);
  }, []);

  const shouldOpenOnFocus = (el: HTMLElement) => {
    if (disabled) return false;
    if (!el.closest('[data-slot="dialog-content"]')) return true;
    return dialogMountSettledRef.current;
  };

  const activeHour =
    parsed?.hour ??
    (hourText !== "" && Number(hourText) <= 23 ? Number(hourText) : 9);
  const activeMinute =
    parsed?.minute ??
    (minuteText !== "" && Number(minuteText) <= 59 ? Number(minuteText) : 0);

  const commitTime = React.useCallback(
    (nextHour: number, nextMinute: number) => {
      const clampedH = ((nextHour % 24) + 24) % 24;
      const clampedM = ((nextMinute % 60) + 60) % 60;
      const hStr = formatTwo(clampedH);
      const mStr = formatTwo(clampedM);
      setHourText(hStr);
      setMinuteText(mStr);
      const formatted = `${hStr}:${mStr}`;
      if (formatted !== value) {
        onChange(formatted);
      }
    },
    [onChange, value],
  );

  const stepHour = React.useCallback(
    (delta: number) => {
      if (disabled) return;
      const baseH = parsed?.hour ?? (hourText !== "" ? Number(hourText) : 9);
      const baseM = parsed?.minute ?? (minuteText !== "" ? Number(minuteText) : 0);
      commitTime(baseH + delta, baseM);
    },
    [commitTime, disabled, hourText, minuteText, parsed],
  );

  const stepMinute = React.useCallback(
    (delta: number) => {
      if (disabled) return;
      const baseH = parsed?.hour ?? (hourText !== "" ? Number(hourText) : 9);
      const baseM = parsed?.minute ?? (minuteText !== "" ? Number(minuteText) : 0);
      commitTime(baseH, baseM + delta);
    },
    [commitTime, disabled, hourText, minuteText, parsed],
  );

  // اسکرول مستقیم چرخ ماوس روی فیلد ساعت یا دقیقه بدون اسکرول ناخواستهٔ صفحه
  React.useEffect(() => {
    const hourEl = hourInputRef.current;
    const minEl = minuteInputRef.current;
    if (!hourEl || !minEl || disabled) return;

    const onHourWheel = (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      e.preventDefault();
      e.stopPropagation();
      stepHour(e.deltaY < 0 ? 1 : -1);
    };

    const onMinuteWheel = (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      e.preventDefault();
      e.stopPropagation();
      const step = e.shiftKey ? 5 : 1;
      stepMinute(e.deltaY < 0 ? step : -step);
    };

    hourEl.addEventListener("wheel", onHourWheel, { passive: false });
    minEl.addEventListener("wheel", onMinuteWheel, { passive: false });
    return () => {
      hourEl.removeEventListener("wheel", onHourWheel);
      minEl.removeEventListener("wheel", onMinuteWheel);
    };
  }, [disabled, stepHour, stepMinute]);

  // هنگام باز شدن پنل، ستون‌های ساعت و دقیقه روی مقدار انتخاب‌شده در مرکز قرار بگیرند
  React.useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      const hBtn = hourListRef.current?.querySelector<HTMLElement>(
        `[data-hour="${activeHour}"]`,
      );
      hBtn?.scrollIntoView({ block: "center" });
      const mBtn = minuteListRef.current?.querySelector<HTMLElement>(
        `[data-minute="${activeMinute}"]`,
      );
      mBtn?.scrollIntoView({ block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, activeHour, activeMinute]);

  const handleHourChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = sanitizeTimeDigits(e.target.value);
    if (next !== e.target.value) e.target.value = next;
    setHourText(next);

    if (next === "") {
      if (minuteText === "" && !required && value !== "") {
        onChange("");
      }
      return;
    }

    const n = Number(next);
    if (n <= 23) {
      const m = minuteText !== "" && Number(minuteText) <= 59 ? Number(minuteText) : 0;
      if (minuteText === "") setMinuteText("00");
      onChange(formatTimeValue(n, m));
      if (next.length >= 2 || n >= 3) {
        minuteInputRef.current?.focus();
      }
    }
  };

  const handleMinuteChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = sanitizeTimeDigits(e.target.value);
    if (next !== e.target.value) e.target.value = next;
    setMinuteText(next);

    if (next === "") {
      if (hourText === "" && !required && value !== "") {
        onChange("");
      }
      return;
    }

    const m = Number(next);
    if (m <= 59) {
      const h = hourText !== "" && Number(hourText) <= 23 ? Number(hourText) : 9;
      if (hourText === "") setHourText(formatTwo(h));
      onChange(formatTimeValue(h, m));
    }
  };

  const handleBlurNormalize = () => {
    if (hourText === "" && minuteText === "") return;
    const h = Math.min(23, Math.max(0, Number(hourText) || 0));
    const m = Math.min(59, Math.max(0, Number(minuteText) || 0));
    commitTime(h, m);
  };

  const handleSetNow = () => {
    const now = new Date();
    commitTime(now.getHours(), now.getMinutes());
  };

  const handleClear = () => {
    setHourText("");
    setMinuteText("");
    onChange("");
    setOpen(false);
  };

  const canClear = (clearable ?? !required) && (hourText !== "" || minuteText !== "");
  const hourInvalid = hourText !== "" && Number(hourText) > 23;
  const minuteInvalid = minuteText !== "" && Number(minuteText) > 59;

  return (
    <Popover open={open} onOpenChange={(next) => !disabled && setOpen(next)}>
      <PopoverAnchor asChild>
        <div
          ref={anchorRef}
          dir="ltr"
          data-testid={dataTestId}
          aria-label={ariaLabel}
          onClick={() => {
            if (!disabled && !open) setOpen(true);
          }}
          className={cn(
            "inline-flex h-9 w-fit shrink-0 items-center overflow-hidden rounded-[10px] border border-[var(--separator-strong)] bg-card text-sm shadow-xs transition-colors focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/20",
            (hourInvalid || minuteInvalid) && "border-destructive",
            disabled && "cursor-not-allowed opacity-60",
            className,
          )}
        >
          <Input
            id={id}
            ref={hourInputRef}
            inputMode="numeric"
            autoComplete="off"
            placeholder="۰۰"
            title="ساعت (با اسکرول ماوس یا چرخ انتخاب تغییر دهید)"
            aria-label={ariaLabel ? `${ariaLabel} - ساعت` : "ساعت"}
            aria-invalid={hourInvalid || undefined}
            value={hourText}
            disabled={disabled}
            required={required}
            onChange={handleHourChange}
            onFocus={(e) => {
              e.currentTarget.select();
              if (shouldOpenOnFocus(e.currentTarget)) setOpen(true);
            }}
            onBlur={handleBlurNormalize}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp") {
                e.preventDefault();
                stepHour(1);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                stepHour(-1);
              } else if (e.key === "Escape") {
                setOpen(false);
              }
            }}
            className="h-9 w-10 min-w-0 rounded-none border-0 bg-transparent px-1 text-center font-mono text-xs font-semibold shadow-none tabular-nums focus-visible:ring-0 focus-visible:ring-offset-0"
          />

          <span
            aria-hidden
            className="select-none font-mono text-xs font-bold text-muted-foreground"
          >
            :
          </span>

          <Input
            id={id ? `${id}-minute` : undefined}
            ref={minuteInputRef}
            inputMode="numeric"
            autoComplete="off"
            placeholder="۰۰"
            title="دقیقه (با اسکرول ماوس یا چرخ انتخاب تغییر دهید)"
            aria-label={ariaLabel ? `${ariaLabel} - دقیقه` : "دقیقه"}
            aria-invalid={minuteInvalid || undefined}
            value={minuteText}
            disabled={disabled}
            onChange={handleMinuteChange}
            onFocus={(e) => {
              e.currentTarget.select();
              if (shouldOpenOnFocus(e.currentTarget)) setOpen(true);
            }}
            onBlur={handleBlurNormalize}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp") {
                e.preventDefault();
                stepMinute(e.shiftKey ? 5 : 1);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                stepMinute(e.shiftKey ? -5 : -1);
              } else if (e.key === "Escape") {
                setOpen(false);
              }
            }}
            className="h-9 w-10 min-w-0 rounded-none border-0 bg-transparent px-1 text-center font-mono text-xs font-semibold shadow-none tabular-nums focus-visible:ring-0 focus-visible:ring-offset-0"
          />

          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            aria-label="باز کردن انتخابگر اسکرولی ساعت"
            title="انتخاب اسکرولی ساعت و دقیقه"
            onClick={(e) => {
              e.stopPropagation();
              if (!disabled) setOpen((prev) => !prev);
            }}
            className="flex h-9 w-8 shrink-0 items-center justify-center border-s border-border/70 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-primary cursor-pointer disabled:cursor-not-allowed"
          >
            <Clock3 className="size-3.5" />
          </button>
        </div>
      </PopoverAnchor>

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
        className="z-[100] w-56 rounded-[14px] border border-[var(--separator-strong)] bg-popover p-2.5 shadow-lg"
      >
        <div className="flex flex-col gap-2">
          {/* نوار بالای انتخابگر ساعت */}
          <div className="flex items-center justify-between border-b border-border/60 pb-1.5">
            <span className="font-mono text-xs font-bold text-foreground tabular-nums" dir="ltr">
              {toFaDigits(`${formatTwo(activeHour)}:${formatTwo(activeMinute)}`)}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleSetNow}
                className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/20 cursor-pointer"
              >
                الان
              </button>
              {canClear && (
                <button
                  type="button"
                  onClick={handleClear}
                  title="پاک کردن ساعت"
                  aria-label="پاک کردن ساعت"
                  className="flex size-5 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-600 cursor-pointer"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>
          </div>

          {/* دو ستون اسکرولی: ساعت (چپ) و دقیقه (راست) هم‌راستای HH:mm */}
          <div dir="ltr" className="grid grid-cols-2 gap-2">
            {/* ستون ساعت */}
            <div className="flex flex-col items-center gap-1">
              <span className="text-[10.5px] font-semibold text-muted-foreground">
                ساعت
              </span>
              <button
                type="button"
                aria-label="افزایش ساعت"
                onClick={() => stepHour(1)}
                className="flex h-5 w-full items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                <ChevronUp className="size-3.5" />
              </button>
              <div
                ref={hourListRef}
                role="listbox"
                aria-label="فهرست اسکرولی ساعت"
                className="flex h-40 w-full snap-y snap-mandatory flex-col gap-0.5 overflow-y-auto overscroll-contain rounded-lg border border-border/60 bg-muted/25 p-1"
              >
                {HOURS.map((h) => {
                  const selected = parsed?.hour === h || (parsed === null && activeHour === h);
                  return (
                    <button
                      key={h}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      data-hour={h}
                      onClick={() => commitTime(h, activeMinute)}
                      className={cn(
                        "flex h-7 w-full shrink-0 snap-center items-center justify-center rounded-md text-xs font-semibold tabular-nums transition-colors cursor-pointer",
                        selected
                          ? "bg-primary text-primary-foreground shadow-2xs"
                          : "text-foreground/85 hover:bg-muted",
                      )}
                    >
                      {toFaDigits(formatTwo(h))}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                aria-label="کاهش ساعت"
                onClick={() => stepHour(-1)}
                className="flex h-5 w-full items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                <ChevronDown className="size-3.5" />
              </button>
            </div>

            {/* ستون دقیقه */}
            <div className="flex flex-col items-center gap-1">
              <span className="text-[10.5px] font-semibold text-muted-foreground">
                دقیقه
              </span>
              <button
                type="button"
                aria-label="افزایش دقیقه"
                onClick={() => stepMinute(1)}
                className="flex h-5 w-full items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                <ChevronUp className="size-3.5" />
              </button>
              <div
                ref={minuteListRef}
                role="listbox"
                aria-label="فهرست اسکرولی دقیقه"
                className="flex h-40 w-full snap-y snap-mandatory flex-col gap-0.5 overflow-y-auto overscroll-contain rounded-lg border border-border/60 bg-muted/25 p-1"
              >
                {MINUTES.map((m) => {
                  const selected =
                    parsed?.minute === m || (parsed === null && activeMinute === m);
                  return (
                    <button
                      key={m}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      data-minute={m}
                      onClick={() => commitTime(activeHour, m)}
                      className={cn(
                        "flex h-7 w-full shrink-0 snap-center items-center justify-center rounded-md text-xs font-semibold tabular-nums transition-colors cursor-pointer",
                        selected
                          ? "bg-primary text-primary-foreground shadow-2xs"
                          : "text-foreground/85 hover:bg-muted",
                      )}
                    >
                      {toFaDigits(formatTwo(m))}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                aria-label="کاهش دقیقه"
                onClick={() => stepMinute(-1)}
                className="flex h-5 w-full items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                <ChevronDown className="size-3.5" />
              </button>
            </div>
          </div>

          {/* انتخاب سریع ربع‌ساعت + دکمه تایید */}
          <div className="flex items-center justify-between gap-1.5 border-t border-border/60 pt-1.5">
            <div className="flex items-center gap-1" dir="ltr">
              {QUICK_MINUTES.map((qm) => (
                <button
                  key={qm}
                  type="button"
                  onClick={() => commitTime(activeHour, qm)}
                  className={cn(
                    "rounded-md border px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums transition-colors cursor-pointer",
                    activeMinute === qm && parsed !== null
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  :{toFaDigits(formatTwo(qm))}
                </button>
              ))}
            </div>
            <Button
              type="button"
              size="sm"
              className="h-6 rounded-md px-2.5 text-[11px]"
              onClick={() => setOpen(false)}
            >
              تأیید
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
