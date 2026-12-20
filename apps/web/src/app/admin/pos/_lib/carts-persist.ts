/**
 * ماندگاریِ سبدِ صندوق — سبدی که با رفرش یا قطعِ برق نمی‌سوزد.
 *
 * تا حالا تب‌های فاکتور فقط در حافظه‌ی React زندگی می‌کردند: بین رفت‌وآمدهای
 * صفحه زنده می‌ماندند، ولی یک رفرشِ کامل (یا Crash مرورگر یا قطعِ برقِ مغازه)
 * همه‌ی نیم‌فاکتورها را می‌سوزاند — دقیقاً لحظه‌ای که مشتری جلوی پیشخوان
 * ایستاده. این فایل همان حالت را در localStorage می‌نویسد و موقعِ بالا آمدن
 * برمی‌گرداند.
 *
 * قواعد ایمنی:
 *   • نسخه‌بندی‌شده — هر تغییری در شکلِ Cart نسخه را بالا می‌برد. ولی نسخه‌ی
 *     قدیمیِ **سازگار** (v1، بدونِ فیلدهای تازه) خوانده می‌شود، نه دور
 *     ریخته: سبدِ وسطِ فروشِ مغازه را نمی‌شود قربانیِ آپدیت کرد.
 *   • خواندن هرگز نمی‌میرد: JSON خراب، نسخه‌ی ناشناس یا شکلِ غلط ⇒ آرایه‌ی
 *     خالی؛ صندوق با سبدِ نو بالا می‌آید، نه با خطا.
 *   • نوشتن هم هرگز نمی‌میرد: پرشدنِ localStorage (سهمیه) یا خطای
 *     سریال‌سازی بی‌صدا رد می‌شود — ماندگاری نباید رقیبِ فروش باشد.
 *   • داده همه‌چیزِ معمولی است (متن/عدد)، پس JSON-ایمن است؛ ولی شکلِ هر تب
 *     باز هم سبک‌وارسی می‌شود تا داده‌ی دست‌کاری‌شده هرگز به state نریزد.
 */

import type { Cart } from "./carts";

/** حداکثر تب — باید با MAX_CARTS در carts.ts هم‌خوان بماند. */
const MAX_CARTS = 10;

const LEGACY_STORAGE_KEY = "warehouse-os.pos-carts";
const FAST_METHOD_KEY = "warehouse-os.pos-fast-method";
const VERSION = 3;

export function cartsStorageKey(
  userId: string | null | undefined,
): string | null {
  const trimmed = userId?.trim();
  return trimmed ? `${LEGACY_STORAGE_KEY}:${trimmed}` : null;
}
/**
 * نسخه‌هایی که خوانده می‌شوند.
 *
 * v2 فیلدِ `ephemeral` (تبِ خودکارِ ویرایش) را دارد؛ v1 ندارد و فقط همان
 * فیلد با مقدارِ امنِ `false` پر می‌شود — یعنی «تبِ دستی»، که رفتارِ قبلیِ
 * برنامه است. v3 کلیدهای یکتای در جریان (`idempotencyKeys`) را هم کنار سبد
 * نگه می‌دارد تا با رفرش مرورگر در میانه ثبت فاکتور دوباره مصرف شوند.
 */
const READABLE_VERSIONS = new Set([1, 2, 3]);

type SavedPayload = {
  version: number;
  /** تبِ فعالِ آخرین جلسه — بعد از برگرداندن همان‌جا ادامه می‌دهیم. */
  activeId: string | null;
  carts: Cart[];
  /** کلیدهای یکتای ثبت به تفکیک شناسهٔ تب — برای بقا بعد از رفرش مرورگر (02.05-F01). */
  idempotencyKeys?: Record<string, string>;
};

function sanitizeIdemMap(
  raw: Record<string, string | null | undefined> | undefined,
  carts: Cart[],
): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  const validIds = new Set(carts.map((c) => c.id));
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (validIds.has(k) && typeof v === "string" && v.trim()) {
      out[k] = v;
    }
  }
  return out;
}

function defaultStorage(): Storage | null {
  return typeof window !== "undefined" ? window.localStorage : null;
}

/**
 * سبدها را بنویس. هر تغییرِ state صدا زده می‌شود — داده کوچک است (چند ردیف
 * متن) و نوشتنِ همگام مشکلی ندارد.
 */
export function saveCarts(
  carts: Cart[],
  activeId: string,
  storage: Storage | null = defaultStorage(),
  idempotencyKeys?: Record<string, string | null | undefined>,
  userId?: string | null,
): void {
  const key = cartsStorageKey(userId);
  if (!storage || !carts.length || !key) {
    // تبِ تنها و خالی هم ذخیره می‌شود، ولی کلِ حذف‌شده یعنی «چیزی نبود» —
    // نگه‌داشتنش همان resurrection ناخواسته بعد از بستنِ عمدیِ تب‌هاست.
    // بدون userId معتبر نیز چیزی در فضای مشترک ذخیره نمی‌شود (02.05-F06).
    return;
  }
  const cleanIdem = sanitizeIdemMap(idempotencyKeys, carts);
  const payload: SavedPayload = {
    version: VERSION,
    activeId,
    carts,
    ...(Object.keys(cleanIdem).length ? { idempotencyKeys: cleanIdem } : {}),
  };
  try {
    storage.setItem(key, JSON.stringify(payload));
  } catch {
    // سهمیه یا حالت خصوصی مرورگر — بی‌صدا؛ صندوق باید کار کند حتی بدون ذخیره.
  }
}

/** داده‌ی ذخیره‌شده را بخوان — یا هیچ. هرگز پرتاب نمی‌کند. */
export function loadSavedCarts(
  storage: Storage | null = defaultStorage(),
  userId?: string | null,
): SavedPayload | null {
  if (!storage) return null;
  // پاک‌سازی کلید قدیمیِ بدون اسکوپ تا سبد کاربر قبلی هرگز به کاربر بعدی نشت نکند.
  try {
    storage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // نادیده
  }

  const key = cartsStorageKey(userId);
  if (!key) return null;

  let raw: string | null = null;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<SavedPayload>;
    if (!READABLE_VERSIONS.has(Number(parsed.version)) || !Array.isArray(parsed.carts))
      return null;

    const carts = parsed.carts
      .filter(
        (c): c is Cart =>
          !!c &&
          typeof c.id === "string" &&
          c.id.length > 0 &&
          typeof c.label === "number" &&
          Array.isArray(c.lines)
      )
      .slice(0, MAX_CARTS)
      // داده‌ی v1 تیکِ «تبِ خودکار» را ندارد؛ نبودش یعنی تبِ دستی.
      .map((c) => ({ ...c, ephemeral: c.ephemeral === true }));
    if (!carts.length) return null;

    const activeId =
      typeof parsed.activeId === "string" && carts.some((c) => c.id === parsed.activeId)
        ? parsed.activeId
        : null;

    const idempotencyKeys = sanitizeIdemMap(
      parsed.idempotencyKeys as Record<string, string | null | undefined> | undefined,
      carts,
    );

    return { version: VERSION, activeId, carts, idempotencyKeys };
  } catch {
    return null;
  }
}

/** برای تست، خروج و تغییر کاربر — کلیدِ ذخیره کاربر و کلید قدیمی را از بین می‌برد. */
export function clearSavedCarts(
  storage: Storage | null = defaultStorage(),
  userId?: string | null,
): void {
  if (!storage) return;
  try {
    storage.removeItem(LEGACY_STORAGE_KEY);
    if (userId !== undefined) {
      const scoped = cartsStorageKey(userId);
      if (scoped) storage.removeItem(scoped);
      return;
    }
    const prefix = `${LEGACY_STORAGE_KEY}:`;
    const toRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(prefix)) toRemove.push(k);
    }
    for (const k of toRemove) storage.removeItem(k);
  } catch {
    // بی‌اهمیت — نبودِ ذخیره همان «هیچی برای برگرداندن» است.
  }
}

/** پاک‌سازی آخرین روش پرداخت سریع صندوق در تغییر کاربر یا خروج (02.05-F06). */
export function clearFastCheckoutMethod(
  storage: Storage | null = defaultStorage(),
): void {
  try {
    storage?.removeItem(FAST_METHOD_KEY);
  } catch {
    // بی‌اهمیت
  }
}
