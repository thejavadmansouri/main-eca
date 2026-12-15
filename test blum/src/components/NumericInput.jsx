import React, { useRef, useState } from 'react';
import { clampNumericValue, parseLocalizedNumber } from '../utils/numericInput';

/**
 * ورودی عددی آزاد (بدون پرش عدد هنگام پاک کردن یا تایپ تدریجی مثل ۵۵۰۳)
 */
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
  style,
  className,
  placeholder,
  title,
  id,
  name,
  disabled = false,
  dir = 'ltr',
  onBlur,
  onFocus,
  onKeyDown,
  ...rest
}) {
  const inputRef = useRef(null);
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() =>
    value === null || value === undefined || Number.isNaN(value) ? '' : String(value),
  );

  const displayValue = focused
    ? draft
    : value === null || value === undefined || Number.isNaN(value)
      ? ''
      : String(value);

  const commitValue = (rawText) => {
    const parsed = parseLocalizedNumber(rawText, { allowDecimal, allowNegative });
    if (!Number.isFinite(parsed)) {
      if (emptyValue !== undefined) {
        onChange?.(emptyValue);
        setDraft(emptyValue === null || emptyValue === '' ? '' : String(emptyValue));
      } else {
        setDraft(value === null || value === undefined || Number.isNaN(value) ? '' : String(value));
      }
      return;
    }
    const clamped = clampNumericValue(parsed, { min, max, allowDecimal });
    onChange?.(clamped);
    setDraft(String(clamped));
  };

  const handleFocus = (e) => {
    setFocused(true);
    setDraft(value === null || value === undefined || Number.isNaN(value) ? '' : String(value));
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
  };

  const handleChange = (e) => {
    const raw = e.target.value;
    setDraft(raw);
    const parsed = parseLocalizedNumber(raw, { allowDecimal, allowNegative });
    if (Number.isFinite(parsed)) {
      const aboveMin = typeof min !== 'number' || !Number.isFinite(min) || parsed >= min;
      const belowMax = typeof max !== 'number' || !Number.isFinite(max) || parsed <= max;
      if (aboveMin && belowMax) {
        onChange?.(allowDecimal ? parsed : Math.round(parsed));
      }
    }
  };

  const handleBlur = (e) => {
    commitValue(draft);
    setFocused(false);
    onBlur?.(e);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      commitValue(draft);
      setFocused(false);
      inputRef.current?.blur();
    } else if (e.key === 'Escape') {
      setDraft(value === null || value === undefined || Number.isNaN(value) ? '' : String(value));
      setFocused(false);
      inputRef.current?.blur();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const base = parseLocalizedNumber(draft, { allowDecimal, allowNegative });
      const current = Number.isFinite(base) ? base : Number(value) || 0;
      const delta = (e.key === 'ArrowUp' ? 1 : -1) * (Number(step) || 1);
      const next = clampNumericValue(current + delta, { min, max, allowDecimal });
      setDraft(String(next));
      onChange?.(next);
    }
    onKeyDown?.(e);
  };

  return (
    <input
      ref={inputRef}
      id={id}
      name={name}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      dir={dir}
      disabled={disabled}
      placeholder={placeholder}
      title={title}
      className={className}
      style={style}
      value={displayValue}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      {...rest}
    />
  );
}

export default NumericInput;
