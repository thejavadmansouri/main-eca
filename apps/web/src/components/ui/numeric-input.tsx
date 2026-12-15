"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";

function normalizeLocalizedDigits(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  return String(raw)
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[٫،]/g, ".");
}

function parseLocalizedNumber(
  raw: unknown,
  { allowDecimal = false, allowNegative = false }: { allowDecimal?: boolean; allowNegative?: boolean } = {},
): number {
  const normalized = normalizeLocalizedDigits(raw).trim();
  if (!normalized || normalized === "-" || normalized === "." || normalized === "-.") {
    return Number.NaN;
  }
  if (!allowNegative && normalized.startsWith("-")) return Number.NaN;
  const cleaned = allowDecimal
    ? normalized.replace(allowNegative ? /[^0-9.-]/g : /[^0-9.]/g, "")
    : normalized.replace(allowNegative ? /[^0-9-]/g : /[^0-9]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === "." || cleaned === "-.") {
    return Number.NaN;
  }
  const num = allowDecimal ? Number.parseFloat(cleaned) : Number.parseInt(cleaned, 10);
  return Number.isFinite(num) ? num : Number.NaN;
}

function clampNumericValue(
  num: number,
  { min, max, allowDecimal = false }: { min?: number; max?: number; allowDecimal?: boolean } = {},
): number {
  if (!Number.isFinite(num)) return Number.NaN;
  let next = allowDecimal ? num : Math.round(num);
  if (typeof min === "number" && Number.isFinite(min)) next = Math.max(min, next);
  if (typeof max === "number" && Number.isFinite(max)) next = Math.min(max, next);
  return next;
}

export interface NumericInputProps
  extends Omit<React.ComponentProps<"input">, "type" | "value" | "onChange"> {
  value: number | null | undefined;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  allowDecimal?: boolean;
  allowNegative?: boolean;
  emptyValue?: number;
  selectOnFocus?: boolean;
}

export function NumericInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  allowDecimal = false,
  allowNegative = false,
  emptyValue,
  selectOnFocus = true,
  dir = "ltr",
  onFocus,
  onBlur,
  onKeyDown,
  ...rest
}: NumericInputProps) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [focused, setFocused] = React.useState(false);
  const [draft, setDraft] = React.useState(() =>
    value === null || value === undefined || Number.isNaN(value) ? "" : String(value),
  );

  const displayValue = focused
    ? draft
    : value === null || value === undefined || Number.isNaN(value)
      ? ""
      : String(value);

  const commitValue = (rawText: string) => {
    const parsed = parseLocalizedNumber(rawText, { allowDecimal, allowNegative });
    if (!Number.isFinite(parsed)) {
      if (emptyValue !== undefined) {
        onChange(emptyValue);
        setDraft(String(emptyValue));
      } else {
        setDraft(value === null || value === undefined || Number.isNaN(value) ? "" : String(value));
      }
      return;
    }
    const clamped = clampNumericValue(parsed, { min, max, allowDecimal });
    onChange(clamped);
    setDraft(String(clamped));
  };

  return (
    <Input
      ref={inputRef}
      type="text"
      inputMode={allowDecimal ? "decimal" : "numeric"}
      dir={dir}
      value={displayValue}
      onFocus={(e) => {
        setFocused(true);
        setDraft(value === null || value === undefined || Number.isNaN(value) ? "" : String(value));
        if (selectOnFocus) {
          const target = e.currentTarget;
          requestAnimationFrame(() => {
            try {
              target?.select?.();
            } catch {
              // ignore selection error
            }
          });
        }
        onFocus?.(e);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const parsed = parseLocalizedNumber(raw, { allowDecimal, allowNegative });
        if (Number.isFinite(parsed)) {
          const aboveMin = typeof min !== "number" || !Number.isFinite(min) || parsed >= min;
          const belowMax = typeof max !== "number" || !Number.isFinite(max) || parsed <= max;
          if (aboveMin && belowMax) {
            onChange(allowDecimal ? parsed : Math.round(parsed));
          }
        }
      }}
      onBlur={(e) => {
        commitValue(draft);
        setFocused(false);
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          commitValue(draft);
          setFocused(false);
          inputRef.current?.blur();
        } else if (e.key === "Escape") {
          setDraft(value === null || value === undefined || Number.isNaN(value) ? "" : String(value));
          setFocused(false);
          inputRef.current?.blur();
        } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          const base = parseLocalizedNumber(draft, { allowDecimal, allowNegative });
          const current = Number.isFinite(base) ? base : Number(value) || 0;
          const delta = (e.key === "ArrowUp" ? 1 : -1) * (Number(step) || 1);
          const next = clampNumericValue(current + delta, { min, max, allowDecimal });
          setDraft(String(next));
          onChange(next);
        }
        onKeyDown?.(e);
      }}
      {...rest}
    />
  );
}
