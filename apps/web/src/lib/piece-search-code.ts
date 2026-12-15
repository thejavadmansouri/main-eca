const PERSIAN_DIGITS = /[۰-۹]/g;
const ARABIC_DIGITS = /[٠-٩]/g;

export function normalizeSearchDigits(value: string): string {
  return value
    .replace(PERSIAN_DIGITS, (digit) => String(digit.charCodeAt(0) - 0x6f0))
    .replace(ARABIC_DIGITS, (digit) => String(digit.charCodeAt(0) - 0x660));
}

/**
 * استخراج کد خام از خروجی اسکنر یا QR (پشتیبانی از JSON قدیمی `{"code":"..."}`).
 */
export function parseScannedBarcode(raw: string): string {
  const trimmed = normalizeSearchDigits(String(raw ?? "")).trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as { code?: unknown };
      if (typeof parsed?.code === "string" && parsed.code.trim()) {
        return normalizeSearchDigits(parsed.code).trim();
      }
    } catch {
      // fallback to raw text if not valid JSON
    }
  }
  return trimmed;
}

/**
 * استخراج شماره قطعه انتهایی از بارکد (مثلاً `59C01K-007` → `7`، `600-7` → `7`، `007` → `7`).
 */
export function extractPieceSequence(value: string): number | null {
  const clean = parseScannedBarcode(value);
  if (!clean) return null;
  if (/^\d{1,5}$/.test(clean)) {
    return Number(clean);
  }
  const newOrLegacyMatch = clean.match(/^(?:[0-9a-z]{4,10}|(?:cut-)?0*\d+)-0*(\d{1,5})$/i);
  if (newOrLegacyMatch) {
    return Number(newOrLegacyMatch[1]);
  }
  const uuidMatch = clean.match(/^cut-[a-f0-9]{32}-0*(\d{1,5})$/i);
  if (uuidMatch) {
    return Number(uuidMatch[1]);
  }
  return null;
}

export function pieceSearchCode(value: string) {
  const clean = parseScannedBarcode(value).toLowerCase();
  return clean
    .replace(/^(?:cut-)?0*(\d+)(?:-0*(\d+))?$/, (_, a: string, b?: string) => (b ? `${a}-${b}` : a))
    .replace(/^([0-9a-z]{4,10})-0*(\d+)$/, "$1-$2");
}

export function shortPieceCode(barcode: string) {
  return pieceSearchCode(barcode).replace(/^cut-[a-f0-9]{28}([a-f0-9]{4})-0*(\d+)$/, "$1-$2");
}
