import { faToEn } from "@/lib/format";

export type ParsedStrictIntResult =
  | { ok: true; value: number }
  | { ok: false; reason: "empty" | "decimal" | "negative" | "invalid"; message: string };

/**
 * پارس سخت‌گیرانه اعداد صحیح با پشتیبانی از ارقام فارسی/عربی و رد صریح اعشار.
 * از برش بی‌صدای `parseInt("2.5", 10) -> 2` جلوگیری می‌کند.
 */
export function parseStrictIntegerInput(
  rawInput: string,
  options: { allowZero: boolean },
): ParsedStrictIntResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      reason: "empty",
      message: options.allowZero
        ? "تعداد باید عدد صحیح نامنفی باشد."
        : "تعداد باید عدد صحیح بزرگ‌تر از صفر باشد.",
    };
  }

  const normalized = faToEn(trimmed)
    .replace(/٫/g, ".")
    .replace(/−/g, "-");

  if (/^-?\d+\.\d*$/.test(normalized) || /^-?\.\d+$/.test(normalized)) {
    return {
      ok: false,
      reason: "decimal",
      message: "مقدار اعشاری مجاز نیست — لطفاً عدد صحیح وارد کنید.",
    };
  }

  if (!/^-?\d+$/.test(normalized)) {
    return {
      ok: false,
      reason: "invalid",
      message: options.allowZero
        ? "لطفاً یک عدد صحیح مثبت یا صفر وارد کنید."
        : "لطفاً یک عدد صحیح بزرگ‌تر از صفر وارد کنید.",
    };
  }

  const value = Number(normalized);
  if (!Number.isSafeInteger(value)) {
    return {
      ok: false,
      reason: "invalid",
      message: "عدد واردشده معتبر نیست.",
    };
  }

  if (value < 0) {
    return {
      ok: false,
      reason: "negative",
      message: options.allowZero
        ? "مقدار نمی‌تواند منفی باشد."
        : "تعداد باید بزرگ‌تر از صفر باشد.",
    };
  }

  if (!options.allowZero && value === 0) {
    return {
      ok: false,
      reason: "negative",
      message: "تعداد باید بزرگ‌تر از صفر باشد.",
    };
  }

  return { ok: true, value };
}

export function parseStrictOptionalNonNegativeNumber(
  rawInput: string,
): { ok: true; value: number | undefined } | { ok: false; message: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) return { ok: true, value: undefined };
  const normalized = faToEn(trimmed).replace(/٫/g, ".").replace(/٬|,/g, "");
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) {
    return { ok: false, message: "مبلغ واحد باید عدد نامنفی معتبر باشد." };
  }
  const n = Number(normalized);
  if (!Number.isFinite(n) || n < 0) {
    return { ok: false, message: "مبلغ واحد باید عدد نامنفی معتبر باشد." };
  }
  return { ok: true, value: n };
}
