'use client';

import * as React from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { faToEn, type StudioDisplayUnit } from './shorthand-parser';

/**
 * Normalizes Persian/Arabic-Indic numerals, Persian/Arabic decimal separators,
 * and Unicode minus signs into standard ASCII numeric text.
 */
export function normalizeNumericText(raw: string): string {
  return faToEn(String(raw ?? ''))
    .replace(/[٫،]/g, '.')
    .replace(/[−–]/g, '-')
    .trim();
}

export function formatStudioNumber(
  val: number | undefined | null,
  displayUnit?: StudioDisplayUnit,
  customFormatter?: (val: number, unit?: StudioDisplayUnit) => string,
): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '';
  if (customFormatter) return customFormatter(val, displayUnit);
  if (displayUnit === 'cm') {
    return String(Math.round((val / 10 + Number.EPSILON) * 1000) / 1000);
  }
  if (displayUnit === 'mm') {
    return String(Math.round((val + Number.EPSILON) * 100) / 100);
  }
  return String(val);
}

type ParseDraftResult =
  | { kind: 'empty' }
  | { kind: 'invalid' }
  | { kind: 'invalid_decimal'; rounded: number }
  | { kind: 'out_of_range'; value: number }
  | { kind: 'valid'; value: number };

export interface StudioNumberInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'value' | 'defaultValue' | 'onChange' | 'type'
  > {
  /** Committed numeric value from the store (in mm when displayUnit is set, otherwise raw scalar). */
  value: number | undefined | null;
  /** Called when a valid in-range number is typed (if commitOnChange) or committed on blur/Enter. */
  onCommit: (nextValue: number) => void;
  /** Optional callback when the field is cleared to empty on blur/Enter. */
  onClear?: () => void;
  /** When true, clearing via onClear refreshes displayed text to the prop's resolved fallback value. */
  clearResetsToValue?: boolean;
  /** Optional mm/cm unit conversion. `value` and `onCommit` remain in mm while display/input uses `displayUnit`. */
  displayUnit?: StudioDisplayUnit;
  /** Inclusive lower bound (in model domain). */
  min?: number;
  /** Exclusive lower bound (e.g. `0` for strictly positive dimensions). */
  minExclusive?: number;
  /** Inclusive upper bound (in model domain). */
  max?: number;
  /** Optional dynamic validation predicate (in model domain). */
  validate?: (val: number) => boolean;
  /** Round committed numbers to integers. */
  integer?: boolean;
  /** Allow negative values (defaults to `true` when `min < 0`, otherwise `false`). */
  allowNegative?: boolean;
  /** Clamp out-of-range values into `[min, max]` on blur/Enter instead of reverting. Defaults to `true` when `min` or `max` is set. */
  clampOnBlur?: boolean;
  /** Commit valid values immediately during typing (`true` by default). Set `false` for blur/Enter-only commits. */
  commitOnChange?: boolean;
  /** Renders shadcn `<Input>` (`'shadcn'`, default) or plain `<input>` (`'raw'`). */
  variant?: 'shadcn' | 'raw';
  /** Optional custom formatter for display text. */
  formatValue?: (val: number, unit?: StudioDisplayUnit) => string;
  /** Multi-select mixed state: renders empty text so placeholder (e.g. "مختلط") is shown. */
  isMixed?: boolean;
}

const VALID_NUMBER_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

export const StudioNumberInput = React.forwardRef<HTMLInputElement, StudioNumberInputProps>(
  function StudioNumberInput(
    {
      value,
      onCommit,
      onClear,
      clearResetsToValue = false,
      displayUnit,
      min,
      minExclusive,
      max,
      validate,
      integer = false,
      allowNegative,
      clampOnBlur,
      commitOnChange = true,
      variant = 'shadcn',
      formatValue,
      isMixed = false,
      className,
      dir,
      inputMode,
      onFocus,
      onBlur,
      onKeyDown,
      ...restProps
    },
    ref,
  ) {
    const effectiveAllowNegative = allowNegative ?? (min !== undefined && min < 0);
    const effectiveClampOnBlur = clampOnBlur ?? (min !== undefined || max !== undefined);

    const formatValueRef = React.useRef(formatValue);
    formatValueRef.current = formatValue;

    const formatExternal = React.useCallback(
      (v: number | undefined | null, unit: StudioDisplayUnit | undefined, mixed: boolean) => {
        if (mixed) return '';
        return formatStudioNumber(v, unit, formatValueRef.current);
      },
      [],
    );

    const [draftText, setDraftText] = React.useState<string>(() =>
      formatExternal(value, displayUnit, isMixed),
    );

    const isFocusedRef = React.useRef(false);
    const lastCommittedRef = React.useRef<number | null | undefined>(undefined);
    const prevUnitRef = React.useRef<StudioDisplayUnit | undefined>(displayUnit);

    const checkRange = React.useCallback(
      (candidate: number): boolean => {
        if (!effectiveAllowNegative && candidate < 0) return false;
        if (min !== undefined && candidate < min) return false;
        if (minExclusive !== undefined && candidate <= minExclusive) return false;
        if (max !== undefined && candidate > max) return false;
        if (validate && !validate(candidate)) return false;
        return true;
      },
      [effectiveAllowNegative, min, minExclusive, max, validate],
    );

    const parseDraft = React.useCallback(
      (raw: string): ParseDraftResult => {
        const normalized = normalizeNumericText(raw);
        if (normalized === '') return { kind: 'empty' };
        if (!VALID_NUMBER_PATTERN.test(normalized)) return { kind: 'invalid' };
        const parsed = Number(normalized);
        if (!Number.isFinite(parsed)) return { kind: 'invalid' };
        const scaled =
          displayUnit === 'cm'
            ? Math.round((parsed * 10 + Number.EPSILON) * 1000) / 1000
            : parsed;
        if (integer && !Number.isInteger(scaled)) {
          return { kind: 'invalid_decimal', rounded: Math.round(scaled) };
        }
        if (!checkRange(scaled)) {
          return { kind: 'out_of_range', value: scaled };
        }
        return { kind: 'valid', value: scaled };
      },
      [displayUnit, integer, checkRange],
    );

    // Sync external value / displayUnit / mixed changes without clobbering active typing echo
    React.useEffect(() => {
      const unitChanged = prevUnitRef.current !== displayUnit;
      prevUnitRef.current = displayUnit;
      const nextFormatted = formatExternal(value, displayUnit, isMixed);

      if (unitChanged) {
        setDraftText(nextFormatted);
        lastCommittedRef.current = undefined;
        return;
      }

      if (lastCommittedRef.current !== undefined) {
        if (
          typeof lastCommittedRef.current === 'number' &&
          typeof value === 'number' &&
          Math.abs(value - lastCommittedRef.current) < 1e-6
        ) {
          return;
        }
        if (lastCommittedRef.current === null && (value === null || value === undefined)) {
          return;
        }
      }

      setDraftText(nextFormatted);
      lastCommittedRef.current = undefined;
    }, [value, displayUnit, isMixed, formatExternal]);

    const commitCandidate = React.useCallback(
      (candidate: number, forceCommit: boolean) => {
        const externalChanged =
          isMixed ||
          value === null ||
          value === undefined ||
          Math.abs(candidate - value) > 1e-9;
        if (forceCommit || externalChanged) {
          lastCommittedRef.current = candidate;
          onCommit(candidate);
        }
        setDraftText(formatStudioNumber(candidate, displayUnit, formatValueRef.current));
      },
      [isMixed, value, onCommit, displayUnit],
    );

    const clampAndCommit = React.useCallback(
      (rawCandidate: number) => {
        const revert = () => setDraftText(formatExternal(value, displayUnit, isMixed));
        if (!effectiveClampOnBlur) {
          revert();
          return;
        }
        let clamped = rawCandidate;
        if (!effectiveAllowNegative && clamped < 0) clamped = 0;
        if (min !== undefined && clamped < min) clamped = min;
        if (max !== undefined && clamped > max) clamped = max;
        if (integer) clamped = Math.round(clamped);
        if (minExclusive !== undefined && clamped <= minExclusive) {
          revert();
          return;
        }
        if (validate && !validate(clamped)) {
          revert();
          return;
        }
        commitCandidate(clamped, !commitOnChange);
      },
      [
        effectiveClampOnBlur,
        effectiveAllowNegative,
        min,
        max,
        integer,
        minExclusive,
        validate,
        commitCandidate,
        commitOnChange,
        formatExternal,
        value,
        displayUnit,
        isMixed,
      ],
    );

    const commitFinal = React.useCallback(
      (rawText: string) => {
        const res = parseDraft(rawText);
        if (res.kind === 'empty') {
          if (onClear) {
            lastCommittedRef.current = clearResetsToValue ? undefined : null;
            onClear();
            if (clearResetsToValue) {
              setDraftText(formatExternal(value, displayUnit, isMixed));
            }
          } else {
            setDraftText(formatExternal(value, displayUnit, isMixed));
          }
          return;
        }
        if (res.kind === 'valid') {
          commitCandidate(res.value, !commitOnChange);
          return;
        }
        if (res.kind === 'invalid_decimal') {
          if (checkRange(res.rounded)) {
            commitCandidate(res.rounded, !commitOnChange);
          } else {
            clampAndCommit(res.rounded);
          }
          return;
        }
        if (res.kind === 'out_of_range') {
          clampAndCommit(res.value);
          return;
        }
        setDraftText(formatExternal(value, displayUnit, isMixed));
      },
      [
        parseDraft,
        onClear,
        clearResetsToValue,
        formatExternal,
        value,
        displayUnit,
        isMixed,
        commitCandidate,
        commitOnChange,
        checkRange,
        clampAndCommit,
      ],
    );

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const nextRaw = e.target.value;
      setDraftText(nextRaw);
      if (!commitOnChange) return;
      const res = parseDraft(nextRaw);
      if (res.kind === 'valid') {
        lastCommittedRef.current = res.value;
        onCommit(res.value);
      }
    };

    const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
      isFocusedRef.current = true;
      onFocus?.(e);
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      isFocusedRef.current = false;
      commitFinal(e.currentTarget.value);
      lastCommittedRef.current = undefined;
      onBlur?.(e);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        commitFinal(e.currentTarget.value);
      } else if (e.key === 'Escape') {
        setDraftText(formatExternal(value, displayUnit, isMixed));
        lastCommittedRef.current = undefined;
        e.currentTarget.blur();
      }
      onKeyDown?.(e);
    };

    const draftStatus = parseDraft(draftText);
    const isInvalidDraft =
      draftText.trim() !== '' &&
      (draftStatus.kind === 'invalid' ||
        draftStatus.kind === 'out_of_range' ||
        draftStatus.kind === 'invalid_decimal');

    const sharedProps = {
      ...restProps,
      ref,
      type: 'text' as const,
      dir: dir ?? 'ltr',
      inputMode:
        inputMode ??
        (integer && !effectiveAllowNegative ? ('numeric' as const) : ('decimal' as const)),
      value: draftText,
      'aria-invalid': isInvalidDraft || undefined,
      onChange: handleChange,
      onFocus: handleFocus,
      onBlur: handleBlur,
      onKeyDown: handleKeyDown,
    };

    if (variant === 'raw') {
      return (
        <input
          {...sharedProps}
          className={cn(
            className,
            isInvalidDraft && 'border-rose-500 ring-1 ring-rose-500/40',
          )}
        />
      );
    }

    return <Input {...sharedProps} className={className} />;
  },
);
