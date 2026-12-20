import { ApiException } from "@/lib/api-error-messages";

const STORAGE_PREFIX = "kardo:hr:advance:idem:";
const memoryFallback = new Map<string, string>();

export interface AdvanceFingerprintInput {
  employeeId: string;
  amountRial: number;
  periodYear: number;
  periodMonth: number;
  paymentMethod: string;
  reason?: string;
}

export function buildAdvanceFingerprint(input: AdvanceFingerprintInput): string {
  return [
    input.employeeId,
    Math.round(input.amountRial),
    input.periodYear,
    input.periodMonth,
    input.paymentMethod,
    (input.reason ?? "").trim(),
  ].join("|");
}

function generateKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `adv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readRaw(storageKey: string): string | null {
  if (typeof window !== "undefined") {
    try {
      const v = window.localStorage?.getItem(storageKey);
      if (v) return v;
    } catch {
      // ignore storage access error
    }
    try {
      const v = window.sessionStorage?.getItem(storageKey);
      if (v) return v;
    } catch {
      // ignore storage access error
    }
  }
  return memoryFallback.get(storageKey) ?? null;
}

function writeRaw(storageKey: string, value: string): void {
  memoryFallback.set(storageKey, value);
  if (typeof window !== "undefined") {
    try {
      window.localStorage?.setItem(storageKey, value);
    } catch {
      // ignore quota/private mode errors
    }
    try {
      window.sessionStorage?.setItem(storageKey, value);
    } catch {
      // ignore quota/private mode errors
    }
  }
}

export function getOrCreateAdvanceIdempotencyKey(
  scope: string,
  fingerprint: string,
): string {
  const storageKey = `${STORAGE_PREFIX}${scope}`;
  const raw = readRaw(storageKey);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { fp?: unknown; key?: unknown };
      if (
        parsed?.fp === fingerprint &&
        typeof parsed?.key === "string" &&
        parsed.key.trim().length > 0
      ) {
        return parsed.key;
      }
    } catch {
      // ignore malformed stored record
    }
  }
  const fresh = generateKey();
  writeRaw(storageKey, JSON.stringify({ fp: fingerprint, key: fresh }));
  return fresh;
}

export function clearAdvanceIdempotencyKey(scope: string): void {
  const storageKey = `${STORAGE_PREFIX}${scope}`;
  memoryFallback.delete(storageKey);
  if (typeof window !== "undefined") {
    try {
      window.localStorage?.removeItem(storageKey);
    } catch {
      // ignore
    }
    try {
      window.sessionStorage?.removeItem(storageKey);
    } catch {
      // ignore
    }
  }
}

/**
 * خطاهای قطعی کلاینت (4xx غیر از timeout و rate-limit) اجازهٔ تولید کلید تازه می‌دهند؛
 * خطاهای شبکه، قطع ارتباط، 5xx یا 408/429 کلید را برای تلاش مجدد امن حفظ می‌کنند.
 */
export function isDeterministicAdvanceError(err: unknown): boolean {
  if (err instanceof ApiException) {
    return err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429;
  }
  if (err && typeof err === "object" && "status" in err) {
    const status = Number((err as { status?: unknown }).status);
    return Number.isFinite(status) && status >= 400 && status < 500 && status !== 408 && status !== 429;
  }
  return false;
}
