"use client";

/**
 * کنترل‌های تجربهٔ درب کابینت (گام دوم سفارش).
 *
 * رفتار عدد دقیق الهام‌گرفته از Base UI Number Field است بدون افزودن وابستگی:
 * دکمهٔ کم‌وزیاد، کشیدن افقی، کلید جهت، تایپ رقم فارسی/لاتین و چرخ موس
 * فقط وقتی فیلد فوکوس دارد و نشانگر روی آن است. پیمایش عادی فرم مقدار را
 * تغییر نمی‌دهد.
 */

import * as React from "react";
import { Minus, Plus } from "lucide-react";

import { Slider } from "@/components/ui/slider";
import { faToEn, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";

// ───────────────────────── توابع خالص (قابل تست) ─────────────────────────

/** تبدیل ورودی فارسی/لاتین به عدد؛ null یعنی نامعتبر */
export function parseNumericInput(text: string): number | null {
  const normalized = faToEn(String(text ?? ""))
    .replace(/٫/g, ".")
    .replace(/[٬,\s]/g, "")
    .trim();
  if (!normalized || !/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

export function clampToRange(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** گرد کردن به نزدیک‌ترین گام (برای درگ و چرخ) */
export function snapToStep(value: number, min: number, step: number): number {
  if (!(step > 0)) return value;
  return Math.round((value - min) / step) * step + min;
}

/** چرخ موس فقط در حالت فوکوس + حضور نشانگر روی فیلد مجاز است */
export function shouldWheelAdjust(state: { focused: boolean; hovered: boolean }): boolean {
  return state.focused && state.hovered;
}

/** تبدیل جابه‌جایی پیکسل درگ به تغییر مقدار (حساسیت: هر ۴ پیکسل یک گام) */
export function dragDeltaToValue(deltaPx: number, step: number, pxPerStep = 4): number {
  const steps = Math.trunc(deltaPx / pxPerStep);
  return steps * step;
}

// ───────────────────────── NumberField ─────────────────────────

export interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
  /** راهنمای کوتاه زیر فیلد (مثلاً «۰ = خودکار») */
  hint?: string;
  className?: string;
  inputId?: string;
  /** برچسب محور برای راهنمای تصویری (مثلاً «ارتفاع لنگه = طول در کارگاه») */
  axisLabel?: string;
}

export function NumberField({
  label,
  value,
  onChange,
  min = 0,
  max = 100000,
  step = 1,
  unit = "mm",
  disabled,
  hint,
  className,
  inputId,
  axisLabel,
}: NumberFieldProps) {
  const id = React.useId();
  const fieldId = inputId ?? id;
  const [text, setText] = React.useState<string>(() => String(value));
  const [focused, setFocused] = React.useState(false);
  const hoveredRef = React.useRef(false);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const dragRef = React.useRef<{ startX: number; startValue: number; pointerId: number } | null>(null);
  const valueRef = React.useRef(value);
  valueRef.current = value;

  // همگام‌سازی متن وقتی مقدار از بیرون (اسلایدر/درگ) عوض می‌شود و فیلد در حال تایپ نیست
  React.useEffect(() => {
    if (!focused) setText(String(value));
  }, [value, focused]);

  const commit = React.useCallback(
    (raw: number) => {
      const snapped = snapToStep(clampToRange(raw, min, max), min, step);
      const rounded = Math.round(snapped * 100) / 100;
      onChange(rounded);
      setText(String(rounded));
    },
    [min, max, step, onChange],
  );

  const bump = React.useCallback(
    (dir: 1 | -1) => {
      if (disabled) return;
      commit(valueRef.current + dir * step);
    },
    [commit, step, disabled],
  );

  // چرخ موس: فقط وقتی فیلد فوکوس دارد و نشانگر روی آن است؛ در غیر این صورت اسکرول عادی صفحه
  React.useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const input = el.querySelector("input");
      const isFocused = input != null && document.activeElement === input;
      if (!shouldWheelAdjust({ focused: isFocused, hovered: hoveredRef.current })) return;
      e.preventDefault();
      e.stopPropagation();
      const dir = e.deltaY < 0 ? 1 : -1;
      commit(valueRef.current + dir * step);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [commit, step]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (disabled) return;
    // درگ فقط با دکمهٔ اصلی و روی خود فیلد (نه دکمه‌های کم‌وزیاد)
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button")) return;
    dragRef.current = { startX: e.clientX, startValue: valueRef.current, pointerId: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const delta = dragDeltaToValue(e.clientX - drag.startX, step);
    if (delta !== 0) commit(drag.startValue + delta);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
  };

  return (
    <div className={cn("space-y-1", className)}>
      <label htmlFor={fieldId} className="flex items-center justify-between text-[11px] font-bold text-foreground">
        <span>{label}</span>
        {axisLabel ? <span className="font-normal text-muted-foreground">{axisLabel}</span> : null}
      </label>
      <div
        ref={wrapRef}
        dir="ltr"
        className={cn(
          "flex h-10 items-stretch overflow-hidden rounded-lg border bg-background transition-colors",
          focused ? "border-violet-500 ring-2 ring-violet-500/20" : "border-border",
          disabled && "opacity-50",
          !disabled && "cursor-ew-resize",
        )}
        onPointerEnter={() => { hoveredRef.current = true; }}
        onPointerLeave={() => { hoveredRef.current = false; }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        title="کشیدن افقی یا چرخ موس (فقط در حالت فوکوس) مقدار را تغییر می‌دهد"
      >
        <button
          type="button"
          tabIndex={-1}
          aria-label={`کاهش ${label}`}
          disabled={disabled || value <= min}
          onClick={() => bump(-1)}
          className="flex w-9 shrink-0 items-center justify-center border-e text-muted-foreground hover:bg-muted disabled:opacity-40"
        >
          <Minus className="size-3.5" />
        </button>
        <input
          id={fieldId}
          type="text"
          inputMode="decimal"
          dir="ltr"
          disabled={disabled}
          value={focused ? text : toFa(value)}
          onFocus={() => { setFocused(true); setText(String(value)); }}
          onBlur={() => {
            setFocused(false);
            const parsed = parseNumericInput(text);
            if (parsed != null) commit(parsed);
            else setText(String(value));
          }}
          onChange={(e) => {
            setText(e.target.value);
            const parsed = parseNumericInput(e.target.value);
            if (parsed != null && parsed >= min && parsed <= max) onChange(parsed);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") { e.preventDefault(); bump(1); }
            else if (e.key === "ArrowDown") { e.preventDefault(); bump(-1); }
            else if (e.key === "Enter") { (e.target as HTMLInputElement).blur(); }
          }}
          className="min-w-0 flex-1 bg-transparent px-2 text-center font-mono text-sm font-bold outline-none"
        />
        <span className="flex shrink-0 items-center border-s bg-muted/40 px-2 text-[10px] font-bold text-muted-foreground">
          {unit}
        </span>
        <button
          type="button"
          tabIndex={-1}
          aria-label={`افزایش ${label}`}
          disabled={disabled || value >= max}
          onClick={() => bump(1)}
          className="flex w-9 shrink-0 items-center justify-center border-s text-muted-foreground hover:bg-muted disabled:opacity-40"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
      {hint ? <p className="text-[10px] leading-4 text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

// ───────────────────────── SliderField (Radix Slider + عدد دقیق) ─────────────────────────

export function SliderField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit = "mm",
  hint,
  disabled,
  axisLabel,
}: NumberFieldProps & { min: number; max: number }) {
  return (
    <div className="space-y-1.5">
      <NumberField
        label={label}
        value={value}
        onChange={onChange}
        min={min}
        max={max}
        step={step}
        unit={unit}
        hint={hint}
        disabled={disabled}
        axisLabel={axisLabel}
      />
      <Slider
        dir="ltr"
        value={[clampToRange(value, min, max)]}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={(v) => onChange(v[0] ?? min)}
        aria-label={label}
        className="py-1"
      />
    </div>
  );
}

// ───────────────────────── QtyStepper ─────────────────────────

export function QtyStepper({
  value,
  onChange,
  min = 1,
  max = 999,
  label = "تعداد",
  compact,
}: {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  label?: string;
  compact?: boolean;
}) {
  const set = (n: number) => onChange(Math.max(min, Math.min(max, Math.round(n))));
  return (
    <div className={cn("flex items-center gap-1", compact ? "" : "gap-2")} dir="ltr">
      <button
        type="button"
        aria-label={`کاهش ${label}`}
        disabled={value <= min}
        onClick={() => set(value - 1)}
        className="flex size-8 items-center justify-center rounded-lg border bg-background text-muted-foreground hover:bg-muted disabled:opacity-40"
      >
        <Minus className="size-3.5" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        value={toFa(value)}
        onChange={(e) => {
          const parsed = parseNumericInput(e.target.value);
          if (parsed != null) set(parsed);
        }}
        className="h-8 w-12 rounded-lg border bg-background text-center font-mono text-sm font-bold outline-none focus:border-violet-500"
      />
      <button
        type="button"
        aria-label={`افزایش ${label}`}
        disabled={value >= max}
        onClick={() => set(value + 1)}
        className="flex size-8 items-center justify-center rounded-lg border bg-background text-muted-foreground hover:bg-muted disabled:opacity-40"
      >
        <Plus className="size-3.5" />
      </button>
      {!compact && <span className="ms-1 text-[11px] text-muted-foreground">{label}</span>}
    </div>
  );
}

// ───────────────────────── SwatchPicker (نمونهٔ تصویری رنگ/متریال) ─────────────────────────

export interface SwatchOption {
  value: string;
  label: string;
  color: string;
  /** کد نمونهٔ واقعی کارگاه در صورت وجود */
  sampleCode?: string;
}

export function SwatchPicker({
  options,
  value,
  onChange,
  label,
}: {
  options: SwatchOption[];
  value: string;
  onChange: (next: string) => void;
  label: string;
}) {
  return (
    <div className="space-y-1">
      <span className="block text-[11px] font-bold text-foreground">{label}</span>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              title={opt.sampleCode ? `${opt.label} — نمونه ${opt.sampleCode}` : opt.label}
              onClick={() => onChange(opt.value)}
              className={cn(
                "flex items-center gap-1.5 rounded-lg border-2 px-2 py-1.5 text-[11px] transition-all",
                active
                  ? "border-violet-600 bg-violet-500/10 font-bold text-violet-800 dark:text-violet-200"
                  : "border-border bg-background hover:bg-muted",
              )}
            >
              <span
                aria-hidden
                className="size-5 shrink-0 rounded-md border border-black/10 shadow-inner"
                style={{ background: opt.color }}
              />
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ───────────────────────── ChipSelect (گزینهٔ متنی/پروفیل) ─────────────────────────

export function ChipSelect<T extends string>({
  options,
  value,
  onChange,
  label,
  hint,
}: {
  options: Array<{ value: T; label: string; hint?: string }>;
  value: T;
  onChange: (next: T) => void;
  label: string;
  hint?: string;
}) {
  return (
    <div className="space-y-1">
      <span className="block text-[11px] font-bold text-foreground">{label}</span>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              title={opt.hint}
              onClick={() => onChange(opt.value)}
              className={cn(
                "rounded-lg border-2 px-2.5 py-1.5 text-[11px] transition-all",
                active
                  ? "border-violet-600 bg-violet-500/10 font-bold text-violet-800 dark:text-violet-200"
                  : "border-border bg-background hover:bg-muted",
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
      {hint ? <p className="text-[10px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}