// wrapper مرکزی fetch — طبق بخش ۳، ۴ و ۵ سند
// هیچ‌جای کامپوننت نباید مستقیم fetch صدا بزند؛ همه‌چیز از همین فایل رد می‌شود.
import { useAuthStore } from "./auth-store";
import { useConnectionStore } from "./connection-store";
import {
  isKioskStationLocked,
  MISSING_OPERATOR_IDENTITY_MESSAGE,
  ScanClientPreconditionError,
  useKioskOperatorStore,
  verifyWorkshopScanSessionBinding,
  type WorkshopScanSessionBinding,
} from "./kiosk-operator-store";
import { ApiException } from "./api-error-messages";
import type { ApiErrorBody } from "./types";
import * as T from "./types";

/**
 * پورتی که API روی آن گوش می‌دهد. بین همه‌ی نصب‌ها یکی است، پس در build ماندنش
 * اشکالی ندارد — برخلاف میزبان.
 */
const API_PORT = process.env.NEXT_PUBLIC_API_PORT ?? "3000";

/** نشانگر محیط برای تشخیص نسخه توسعه از نسخه نصب‌شده. */
export const APP_ENV =
  process.env.NODE_ENV === "development" ? "development" : "production";
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "0.2.1";

/**
 * آدرس API — **در زمان اجرا** از خودِ مرورگر گرفته می‌شود، نه از build.
 *
 * قبلاً `NEXT_PUBLIC_API_URL` بود و Next آن را موقع build داخل کد می‌نوشت. یعنی
 * آی‌پیِ ماشینی که build روی آن انجام شده داخل نسخه‌ی نهایی حک می‌شد؛ همان نسخه
 * روی سرور مشتری هیچ‌وقت کار نمی‌کرد و هر بار عوض‌شدن آی‌پی سرور یک build دوباره
 * می‌خواست — روی ماشینی که ابزار build ندارد.
 *
 * حالا هر مرورگری که صفحه را باز می‌کند، API را روی همان میزبانی صدا می‌زند که
 * صفحه را از آن گرفته. سیستم فروشنده، گوشیِ روی وای‌فای، یا خودِ سرور — هر سه
 * بدون هیچ تنظیمی درست کار می‌کنند، و عوض‌شدن آی‌پی سرور خودبه‌خود دنبال می‌شود.
 *
 * عمداً راهی برای override در build نگذاشته‌ام: همان قابلیت بود که آی‌پی اشتباه
 * را داخل نسخه‌ی تحویلی می‌برد.
 */
function resolveApiUrl(): string {
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    const isLoopbackOrLan =
      /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(
        host,
      );
    if (!isLoopbackOrLan) {
      return `${window.location.origin}/__kardo_api`;
    }
    return `${window.location.protocol}//${host}:${API_PORT}`;
  }
  // رندر سمت سرور: هیچ درخواستی از اینجا زده نمی‌شود، ولی مقدار باید معتبر بماند.
  return `http://127.0.0.1:${API_PORT}`;
}

/**
 * ⚠️ تابع است، نه ثابت.
 *
 * اگر در سطح ماژول یک بار ارزیابی شود، در رندر سمت سرور روی 127.0.0.1 قفل
 * می‌شود و همان مقدار به مرورگر می‌رسد — یعنی سیستم فروشنده به خودش درخواست
 * می‌دهد نه به سرور.
 */
export function apiUrl(): string {
  return resolveApiUrl();
}

// ----- کمک‌کننده‌های داخلی -----

// درخواست‌های این کلاینت می‌توانند body را به‌صورت یک آبجکت JSON بدهند؛ این تایپ
// همان قرارداد را در سطح صحیح بیان می‌کند (به‌جای اینکه هر call-site با BodyInit
// درگیر شود). serialize کردن داخل buildInit انجام می‌شود.
export type ApiRequestInit = Omit<RequestInit, "body"> & { body?: unknown };

function isRawBody(value: unknown): value is BodyInit {
  return (
    typeof value === "string" ||
    value instanceof FormData ||
    value instanceof Blob ||
    value instanceof ArrayBuffer ||
    value instanceof URLSearchParams ||
    value instanceof ReadableStream ||
    ArrayBuffer.isView(value)
  );
}

function buildInit(init: ApiRequestInit): RequestInit {
  const { body, headers, ...rest } = init;
  const finalHeaders: Record<string, string> = {
    ...((headers as Record<string, string>) ?? {}),
  };

  let finalBody: BodyInit | undefined;
  if (body == null) {
    finalBody = undefined;
  } else if (isRawBody(body)) {
    finalBody = body;
    if (
      typeof body === "string" &&
      (body.trimStart().startsWith("{") || body.trimStart().startsWith("["))
    ) {
      if (!finalHeaders["Content-Type"]) {
        finalHeaders["Content-Type"] = "application/json";
      }
    }
  } else if (typeof body === "object") {
    finalBody = JSON.stringify(body);
    if (!finalHeaders["Content-Type"]) {
      finalHeaders["Content-Type"] = "application/json";
    }
  } else {
    finalBody = String(body);
  }

  return { ...rest, body: finalBody, headers: finalHeaders };
}

async function parseJson(res: Response): Promise<unknown> {
  const ct = res.headers.get("content-type") ?? "";
  if (!ct.includes("application/json")) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function defaultStatusMessage(status: number): string {
  if (status === 401) return "احراز هویت نشده‌اید";
  if (status === 403) return "دسترسی غیرمجاز";
  if (status === 404) return "موردی یافت نشد";
  if (status === 429)
    return "تلاش‌های زیاد — کمی صبر کنید و دوباره امتحان کنید";
  if (status >= 500) return "خطای سمت سرور";
  return "خطای غیرمنتظره";
}

/**
 * بدنه‌ی خطای سرور → شکلی که کلاینت می‌فهمد.
 *
 * ⚠️ پیامِ سرور هیچ‌وقت نباید بی‌صدا دور ریخته شود.
 *
 * قبلاً فقط شکلِ `{ error, message }` پذیرفته می‌شد و هر چیز دیگری به پیام
 * عمومی تبدیل می‌شد. قفلِ ورود بدنه‌اش یک رشته‌ی خام بود، پس کاربرِ قفل‌شده
 * «خطای غیرمنتظره» می‌دید و فکر می‌کرد رمزش غلط است — پنج دقیقه، بدون هیچ
 * سرنخی. حالا هر سه شکل خوانده می‌شود و پیامِ سرور برنده است.
 */
function toErrorBody(parsed: unknown, status: number): ApiErrorBody {
  const fallback = {
    error: `HTTP_${status}`,
    message: defaultStatusMessage(status),
  };

  // بدنه‌ی رشته‌ای — مثل `new HttpException('متن', status)` در Nest.
  if (typeof parsed === "string" && parsed.trim()) {
    return { ...fallback, message: parsed };
  }

  if (parsed && typeof parsed === "object") {
    const body = parsed as Partial<ApiErrorBody>;
    // آرایه‌ی `message`ِ ValidationPipe دست‌نخورده رد می‌شود؛ ساختنِ متن کارِ
    // `resolveApiError` است و اینجا تکرارش فقط دو جداکننده‌ی متفاوت می‌سازد.
    const hasMessage =
      typeof body.message === "string"
        ? body.message.trim() !== ""
        : Array.isArray(body.message);

    return {
      ...fallback,
      ...body,
      error: typeof body.error === "string" ? body.error : fallback.error,
      message: hasMessage ? body.message : fallback.message,
    } as ApiErrorBody;
  }

  return fallback;
}

/**
 * سقفِ زمانِ هر درخواست.
 *
 * سخاوتمندانه انتخاب شده تا کاتالوگِ ۳۳ هزارتایی روی LANِ کند هم جا شود، ولی
 * محدود — چون هدف گرفتنِ «هرگز جواب نمی‌دهد» است، نه «کُند است».
 */
const REQUEST_TIMEOUT_MS = 30_000;

// fetch پایین‌سطحی — بدون تزریق خودکار توکن، بدون redirect
async function rawFetch<R>(
  path: string,
  init: ApiRequestInit = {},
): Promise<R> {
  let res: Response;

  /*
   * تفکیکِ «سرور نیست» از «سرور جواب داد ولی خطا داد».
   *
   * fetch فقط وقتی throw می‌کند که اصلاً نتواند به سرور برسد. هر پاسخی — حتی
   * ۴۰۱ یا ۵۰۰ — یعنی سرور بالاست. این تنها نقطه‌ای است که همه‌ی درخواست‌های
   * پنل از آن رد می‌شوند، پس وضعیت ارتباط همین‌جا به‌روز می‌شود و هیچ صفحه‌ای
   * لازم نیست خودش چیزی چک کند.
   */
  /*
   * مهلتِ سخت روی هر درخواست.
   *
   * بدون این، یک اتصالِ نیمه‌مرده (ویندوزی که از sleep برگشته، وای‌فای که
   * افتاده و برگشته، سروری که TCP را نبسته) باعث می‌شود fetch **هرگز** نه
   * resolve شود نه reject. آن وقت هر چیزی که پشتِ آن درخواست منتظر است برای
   * همیشه معلق می‌ماند — و چون هیچ خطایی پرتاب نمی‌شود، نه بنر «قطع شد» بالا
   * می‌آید نه retry اتفاق می‌افتد. دقیقاً همان حالتی که کاتالوگِ لوکالِ صندوق
   * را بعد از چند دقیقه بی‌کاری برای همیشه از کار می‌انداخت.
   */
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), REQUEST_TIMEOUT_MS);

  try {
    res = await fetch(`${apiUrl()}${path}`, {
      credentials: "include",
      ...buildInit(init),
      // بعد از spread — تا هیچ صداکننده‌ای نتواند ناخواسته مهلت را بردارد.
      signal: timeout.signal,
    });
  } catch (e) {
    useConnectionStore.getState().setOnline(false);
    throw e;
  } finally {
    clearTimeout(timer);
  }

  useConnectionStore.getState().setOnline(true);

  if (!res.ok) {
    throw new ApiException(
      res.status,
      toErrorBody(await parseJson(res), res.status),
    );
  }

  if (res.status === 204) return undefined as R;
  const ct = res.headers.get("content-type") ?? "";
  if (!ct.includes("application/json")) return undefined as R;
  return (await res.json()) as R;
}

// fetch احراز‌شده — توکن را از store می‌خواند و روی ۴۰۱ لاگ‌اوت + ریدایرکت می‌کند
export async function apiFetch<R>(
  path: string,
  init: ApiRequestInit = {},
): Promise<R> {
  const reqAuthState = useAuthStore.getState();
  const { token, user } = reqAuthState;
  const reqToken = token ?? null;
  const reqUserId = user?.id ?? null;
  const reqAuthEpoch = reqAuthState.sessionEpoch ?? 0;

  const headers: Record<string, string> = {
    ...((init.headers as Record<string, string>) ?? {}),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const isAuthManagementRoute =
    path.startsWith("/auth/login") ||
    path.startsWith("/auth/logout") ||
    path.startsWith("/auth/kiosk/");
  const method = String(init.method ?? "GET").toUpperCase();
  const isWorkshopMutation =
    path.startsWith("/wood-industry/") &&
    method !== "GET" &&
    method !== "HEAD" &&
    method !== "OPTIONS";
  let reqOperatorToken: string | null = headers["X-Operator-Token"] ?? null;
  if (!isAuthManagementRoute) {
    const kioskStore = useKioskOperatorStore.getState();
    const operatorToken = kioskStore.getValidToken(reqUserId);
    if (operatorToken && !headers["X-Operator-Token"]) {
      headers["X-Operator-Token"] = operatorToken;
      reqOperatorToken = operatorToken;
      if (isWorkshopMutation) {
        headers["X-Kiosk-Operator-Required"] = "1";
      }
    } else if (
      isWorkshopMutation &&
      kioskStore.isSessionExpired(reqUserId)
    ) {
      // انقضای توکن اپراتور وسط شیفت: عملیات کارگاهی هرگز نباید بی‌صدا به نام ایستگاه ارسال شود (STAB-28 Addendum).
      throw new ApiException(401, {
        error: "OPERATOR_TOKEN_EXPIRED",
        message:
          "اعتبار پین اپراتور ایستگاه به پایان رسیده است — برای ثبت عملیات دوباره پین وارد کنید.",
      });
    } else if (
      isWorkshopMutation &&
      !headers["X-Operator-Token"] &&
      ((user as { isSharedKiosk?: boolean } | null | undefined)?.isSharedKiosk === true ||
        isKioskStationLocked(reqUserId))
    ) {
      throw new ApiException(401, {
        error: "OPERATOR_IDENTITY_REQUIRED",
        message: MISSING_OPERATOR_IDENTITY_MESSAGE,
      });
    }
  }
  const reqKioskState = useKioskOperatorStore.getState();
  const reqKioskEpoch = reqKioskState.sessionEpoch ?? 0;
  const reqKioskStationUserId = reqKioskState.stationUserId ?? null;
  try {
    return await rawFetch<R>(path, { ...init, headers });
  } catch (e) {
    if (e instanceof ApiException && e.status === 401) {
      const curAuthState = useAuthStore.getState();
      const isSameAuthSession =
        (curAuthState.token ?? null) === reqToken &&
        (curAuthState.user?.id ?? null) === reqUserId &&
        (curAuthState.sessionEpoch ?? 0) === reqAuthEpoch;

      // خطای توکن اپراتور کیوسک: نوبت اپراتور در حالت منقضی/نیازمند تأیید مجدد قرار می‌گیرد و نشست اصلی تبلت حفظ می‌شود.
      if (
        e.code === "INVALID_OPERATOR_TOKEN" ||
        e.code === "OPERATOR_TOKEN_EXPIRED"
      ) {
        const curKioskState = useKioskOperatorStore.getState();
        const isSameKioskSession =
          isSameAuthSession &&
          (curKioskState.operatorToken ?? null) === reqOperatorToken &&
          (curKioskState.stationUserId ?? null) === reqKioskStationUserId &&
          (curKioskState.sessionEpoch ?? 0) === reqKioskEpoch;
        if (isSameKioskSession) {
          curKioskState.markExpired(reqUserId);
        }
        throw e;
      }
      // خطای پین اشتباه کیوسک (یا 401 غیر از SESSION_REPLACED روی مسیر verify-pin):
      // هرگز نباید نشست تبلت مشترک را خارج کند (STAB-26).
      const isKioskPinFailure =
        e.code === "INVALID_KIOSK_PIN" ||
        (path.startsWith("/auth/kiosk/verify-pin") &&
          e.code !== "SESSION_REPLACED");
      if (isKioskPinFailure) {
        throw e;
      }
      if (
        isSameAuthSession &&
        typeof window !== "undefined" &&
        !window.location.pathname.startsWith("/login")
      ) {
        clearClientMediaCaches();
        useKioskOperatorStore.getState().clear();
        useAuthStore.getState().logout();
        /*
         * دلیلِ خروج را با خودمان می‌بریم.
         *
         * هر حساب فقط روی یک دستگاه فعال است، پس بیرون‌افتادنِ ناگهانی معمولاً
         * یعنی همین حساب جای دیگری وارد شده — نه اینکه چیزی خراب شده باشد.
         * بدون این پیام، کاربر فکر می‌کند سیستم قطع شده است.
         */
        const replaced = e.code === "SESSION_REPLACED";
        window.location.href = replaced ? "/login?reason=session" : "/login";
      }
    }
    throw e;
  }
}

// ساخت URL کامل برای عکس محصول — طبق بخش ۳ (سرو فایل‌ها زیر /storage/...)
export function assetUrl(path?: string | null): string {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  if (path.startsWith("/")) return `${apiUrl()}${path}`;
  return `${apiUrl()}/${path}`;
}

// GET /uploads/photo/:assetId — عکسِ انبار (گرفته‌شده با گوشی) پشت JwtAuthGuard
// است و نمی‌توان آن را مستقیم در <img> گذاشت؛ پس با توکن fetch و blob می‌کنیم و
// یک object-URL برمی‌گردانیم. برای تامب‌نیل variant=thumb ارسال می‌شود.
// نتیجه را در cache نگه می‌داریم تا هر عکس در هر نشست فقط یک‌بار دانلود شود.
const assetImageCache = new Map<string, string>();

export async function getAssetImageUrl(
  assetId: string,
  variant: "thumb" | "full" = "thumb",
): Promise<string> {
  const key = `${assetId}:${variant}`;
  const cached = assetImageCache.get(key);
  if (cached) return cached;

  const token = useAuthStore.getState().token;
  const res = await fetch(
    `${apiUrl()}/uploads/photo/${assetId}?variant=${variant}`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: "include",
    },
  );
  if (!res.ok) {
    const parsed = (await parseJson(res)) as ApiErrorBody | null;
    throw new ApiException(
      res.status,
      parsed ?? {
        error: `HTTP_${res.status}`,
        message: defaultStatusMessage(res.status),
      },
    );
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  assetImageCache.set(key, url);
  return url;
}

// =====================================================
// ۴. احراز هویت
// =====================================================

// طبق بخش ۴ — POST /auth/login (عمومی)
export async function login(
  username: string,
  password: string,
): Promise<T.LoginResponse> {
  try {
    return await rawFetch<T.LoginResponse>("/auth/login", {
      method: "POST",
      body: { username, password },
    });
  } catch (e) {
    if (e instanceof ApiException && e.status === 401) {
      throw new ApiException(401, {
        error: "INVALID_CREDENTIALS",
        message: "نام کاربری یا رمز عبور اشتباه است.",
      });
    }
    throw e;
  }
}

// طبق بخش ۴ — GET /auth/me
export function getMe(): Promise<T.AuthMeResponse> {
  return apiFetch<T.AuthMeResponse>("/auth/me");
}

/**
 * POST /auth/logout — نشستِ سمت سرور را آزاد می‌کند.
 * بدون این، حساب تا ورود بعدی «اشغال» می‌ماند.
 */
export function logoutServer(): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>("/auth/logout", { method: "POST" });
}

/**
 * پاک‌سازی کش‌های درون‌حافظه‌ای Blob/تصویر هنگام خروج یا تغییر کاربر روی دستگاه مشترک.
 */
export function clearClientMediaCaches(): void {
  if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
    for (const url of assetImageCache.values()) {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
    for (const url of chatAttachmentBlobCache.values()) {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
  }
  assetImageCache.clear();
  chatAttachmentBlobCache.clear();
}

export interface KioskOperatorOption {
  employeeId: string;
  linkedUserId: string | null;
  personnelCode: string;
  fullName: string;
  jobTitle: string;
  departmentId: string | null;
  departmentName: string | null;
  avatarAssetId: string | null;
  hasKioskPin: boolean;
}

export interface VerifyKioskPinResponse {
  operatorToken: string;
  expiresAt: string;
  operator: Omit<KioskOperatorOption, "hasKioskPin">;
}

export function listKioskOperators(): Promise<KioskOperatorOption[]> {
  return apiFetch<KioskOperatorOption[]>("/auth/kiosk/operators");
}

export function verifyKioskPin(body: {
  employeeId: string;
  pin: string;
}): Promise<VerifyKioskPinResponse> {
  return apiFetch<VerifyKioskPinResponse>("/auth/kiosk/verify-pin", {
    method: "POST",
    body,
  });
}

export function setEmployeeKioskPin(
  employeeId: string,
  body: { pin?: string; clear?: boolean },
): Promise<{ id: string; hasKioskPin: boolean }> {
  return apiFetch<{ id: string; hasKioskPin: boolean }>(
    `/hr/employees/${encodeURIComponent(employeeId)}/kiosk-pin`,
    { method: "PATCH", body },
  );
}

export function getMyCapabilities(): Promise<{
  userId: string;
  role: string;
  permissions: string[];
  canManageSite: boolean;
  employeeId: string | null;
  departmentId: string | null;
  isDepartmentManager: boolean;
  capabilities: Record<string, boolean>;
}> {
  return apiFetch("/users/me/capabilities");
}

// =====================================================
// ۶.۳. محصولات
// =====================================================

// GET /products — سرور پاسخ صفحه‌بندی‌شده { data, meta } می‌دهد؛ آرایه‌ی محصولات را
// استخراج می‌کنیم و در برابر هر دو شکل (آرایه‌ی خام یا wrapped) مقاوم می‌مانیم.
export function getProducts(): Promise<T.Product[]> {
  return apiFetch<T.Product[] | { data?: T.Product[] }>("/products").then(
    (r) => (Array.isArray(r) ? r : (r.data ?? [])),
  );
}

// GET /products?page=&limit= — نسخه‌ی صفحه‌بندی‌شده با meta (برای مرور کل کاتالوگ)
export function getProductsPaged(
  page = 1,
  limit = 50,
  search?: string,
  brandId?: string,
): Promise<{
  data: T.Product[];
  meta: { total: number; page: number; lastPage: number };
}> {
  const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (search) qs.set("search", search);
  if (brandId) qs.set("brandId", brandId);
  return apiFetch<{
    data?: T.Product[];
    meta?: { total: number; page: number; lastPage: number };
  }>(`/products?${qs.toString()}`).then((r) => ({
    data: r.data ?? [],
    meta: r.meta ?? { total: (r.data ?? []).length, page, lastPage: 1 },
  }));
}

// طبق بخش ۶.۳ — GET /products/search?q=
// سرور پاسخ صفحه‌بندی‌شده { data, meta } برمی‌گرداند؛ اینجا آرایه‌ی محصولات را
// استخراج می‌کنیم و در برابر هر دو شکل (آرایه‌ی خام یا wrapped) مقاوم می‌مانیم.
export function searchProducts(q: string): Promise<T.Product[]> {
  const qs = new URLSearchParams({ q });
  return apiFetch<T.Product[] | { data?: T.Product[] }>(
    `/products/search?${qs.toString()}`,
  ).then((r) => (Array.isArray(r) ? r : (r.data ?? [])));
}

// GET /products/locate?q= — جست‌وجو + خلاصه‌ی موجودی و آدرس قفسه در یک درخواست.
// برای جست‌وجوی زنده‌ی صندوق فروش: هر نتیجه می‌گوید موجود است یا نه و کجا.
export function locateProducts(q: string): Promise<T.LocateResult[]> {
  const qs = new URLSearchParams({ q });
  return apiFetch<T.LocateResult[]>(`/products/locate?${qs.toString()}`);
}

/**
 * One page of the POS product catalog (lean rows + sale price) for the
 * in-browser local search. Paginated + incremental by `updatedSince` so a
 * refresh only pulls what changed. Stock and location are deliberately NOT here
 * — those are fetched fresh when a product is actually picked, so the seller
 * never acts on a stale stock number.
 */
/**
 * Fresh stock/location for ONE product, fetched at the moment the seller picks
 * a result from the local catalog search (which has no stock data by design —
 * caching it would mean selling against a number that can go stale).
 */
export function getPosStock(productId: string): Promise<T.LocateResult> {
  return apiFetch<T.LocateResult>(`/products/${productId}/pos-stock`);
}

/** موجودیِ زنده‌ی چند کالا با یک درخواست — «اصلاح زنده» نتایج سرچ POS. */
export function getPosStockBatch(ids: string[]): Promise<T.LocateResult[]> {
  const qs = ids.length ? `?ids=${ids.map(encodeURIComponent).join(",")}` : "";
  return apiFetch<T.LocateResult[]>(`/products/stock-batch${qs}`);
}

/** آدرس‌های شبکه‌ی سرور — برای صفحه‌ی «اتصال گوشی» در منوی کاربر. */
export function getNetworkInfo(): Promise<{
  hostname: string;
  addresses: string[];
}> {
  return apiFetch(`/network`);
}

export function getPosCatalog(
  page: number,
  limit: number,
  updatedSince?: string,
): Promise<T.PosCatalogPage> {
  const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (updatedSince) qs.set("updatedSince", updatedSince);
  return apiFetch<T.PosCatalogPage>(`/products/pos-catalog?${qs.toString()}`);
}

// طبق بخش ۶.۳ — GET /products/:id
export function getProduct(id: string): Promise<T.Product> {
  return apiFetch<T.Product>(`/products/${encodeURIComponent(id)}`);
}

// طبق بخش ۶.۳ — GET /products/barcode/:barcode
export function getProductByBarcode(barcode: string): Promise<T.Product> {
  return apiFetch<T.Product>(
    `/products/barcode/${encodeURIComponent(barcode)}`,
  );
}

// طبق بخش ۶.۳ — GET /products/export (دانلود CSV)
// نکته: چون endpoint پشت JwtAuthGuard است، توکن را در header می‌فرستیم و
// سپس فایل را به‌صورت blob دانلود می‌کنیم (نه parse JSON).
export async function exportProductsCsv(): Promise<void> {
  const token = useAuthStore.getState().token;
  const res = await fetch(`${apiUrl()}/products/export`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: "include",
  });
  if (!res.ok) {
    const parsed = (await parseJson(res)) as ApiErrorBody | null;
    throw new ApiException(
      res.status,
      parsed ?? {
        error: `HTTP_${res.status}`,
        message: defaultStatusMessage(res.status),
      },
    );
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "products.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// POST /labels/product/print — تولید PDF لیبل محصول (کیفیت بالا، سمت سرور) و
// بازکردنش در تب جدید برای چاپ. items: هر کالا با تعداد کپی. opts: تنظیمات چاپ.
export interface ProductLabelPrintOptions {
  columns?: number;
  widthMm?: number;
  heightMm?: number;
  gapMm?: number;
  showName?: boolean;
  showBarcodeText?: boolean;
  cropMarks?: boolean;
  footerText?: string;
}
export async function printProductLabelsPdf(
  items: { productId: string; quantity: number }[],
  opts: ProductLabelPrintOptions = {},
): Promise<void> {
  const token = useAuthStore.getState().token;
  const res = await fetch(`${apiUrl()}/labels/product/print`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    credentials: "include",
    body: JSON.stringify({ items, ...opts }),
  });
  if (!res.ok) {
    const parsed = (await parseJson(res)) as ApiErrorBody | null;
    throw new ApiException(
      res.status,
      parsed ?? {
        error: `HTTP_${res.status}`,
        message: defaultStatusMessage(res.status),
      },
    );
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  // در تب جدید باز شود تا کاربر از نمایشگر PDF چاپ بگیرد (چاپِ ثابت و باکیفیت).
  window.open(url, "_blank");
  // مهلت بده تب باز شود، بعد آزاد کن
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// POST /labels/stock/print — چاپ PDF لیبلِ کل موجودیِ واردشده (هر کالا به تعداد
// مجموع موجودی‌اش) و بازکردن در تب جدید.
export async function printAllStockLabelsPdf(
  opts: ProductLabelPrintOptions = {},
): Promise<void> {
  const token = useAuthStore.getState().token;
  const res = await fetch(`${apiUrl()}/labels/stock/print`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    credentials: "include",
    body: JSON.stringify(opts),
  });
  if (!res.ok) {
    const parsed = (await parseJson(res)) as ApiErrorBody | null;
    throw new ApiException(
      res.status,
      parsed ?? {
        error: `HTTP_${res.status}`,
        message: defaultStatusMessage(res.status),
      },
    );
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// POST /labels/roll-print — PDF رول حرارتی: هر صفحه = یک تکه‌ی رول
// (عرض رول × ارتفاع لیبل) با چند لیبل کنار هم. items خالی = کل موجودی.
// چون ابعادِ صفحه در ابعادِ رول است (نه A4)، به‌جای باز شدن در تب،
// مستقیم به‌صورت فایل دانلود می‌شود تا مرورگر اندازه‌اش را عوض نکند.
export interface RollPrintOptions {
  items?: { productId: string; quantity: number }[];
  widthMm?: number;
  heightMm?: number;
  mediaWidthMm?: number | null;
  showName?: boolean;
  showBarcodeText?: boolean;
  footerText?: string;
}
export async function downloadRollLabelsPdf(
  opts: RollPrintOptions = {},
  fileName = "kardo-roll-labels.pdf",
): Promise<void> {
  const token = useAuthStore.getState().token;
  const res = await fetch(`${apiUrl()}/labels/roll-print`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    credentials: "include",
    body: JSON.stringify(opts),
  });
  if (!res.ok) {
    const parsed = (await parseJson(res)) as ApiErrorBody | null;
    throw new ApiException(
      res.status,
      parsed ?? {
        error: `HTTP_${res.status}`,
        message: defaultStatusMessage(res.status),
      },
    );
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/*
 * PDF رول حرارتیِ لیبل قفسه — همان منطقِ دانلودِ رولِ کالا ولی برای موقعیت‌ها:
 * هر صفحه = یک تکه‌ی رول (عرض رول × ارتفاع لیبل) با چند لیبلِ کیوآر-محور کنار
 * هم. چون صفحه در ابعادِ رول است، به‌صورت فایل دانلود می‌شود نه تب — تا
 * مرورگر اندازه‌اش را عوض نکند.
 */
export interface RollLocationPrintOptions {
  ids: string[];
  widthMm?: number;
  heightMm?: number;
  mediaWidthMm?: number | null;
}
export async function downloadRollLocationLabelsPdf(
  opts: RollLocationPrintOptions,
  fileName = "kardo-roll-locations.pdf",
): Promise<void> {
  const token = useAuthStore.getState().token;
  const res = await fetch(`${apiUrl()}/labels/location/roll-print`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    credentials: "include",
    body: JSON.stringify(opts),
  });
  if (!res.ok) {
    const parsed = (await parseJson(res)) as ApiErrorBody | null;
    throw new ApiException(
      res.status,
      parsed ?? {
        error: `HTTP_${res.status}`,
        message: defaultStatusMessage(res.status),
      },
    );
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// شناسه‌های پیشنهادی فرم ساخت کالا — قبل از ذخیره برای نمایش آماده می‌شوند.
export function getNextProductIdentifiers(): Promise<{
  sku: string;
  internalBarcode: string;
}> {
  return apiFetch<{ sku: string; internalBarcode: string }>(
    "/products/next-identifiers",
  );
}

// طبق بخش ۶.۳ — POST /products
export function createProduct(dto: T.CreateProductDto): Promise<T.Product> {
  return apiFetch<T.Product>("/products", { method: "POST", body: dto });
}

// طبق بخش ۶.۳ — PATCH /products/:id
export function updateProduct(
  id: string,
  dto: T.UpdateProductDto,
): Promise<T.Product> {
  return apiFetch<T.Product>(`/products/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: dto,
  });
}

// طبق بخش ۶.۳ — DELETE /products/:id
export function deleteProduct(id: string): Promise<void> {
  return apiFetch<void>(`/products/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

// طبق بخش ۶.۳ — POST /uploads/product/:id/image (multipart، فیلد file)
export function uploadProductImage(id: string, file: File): Promise<unknown> {
  const fd = new FormData();
  fd.append("file", file);
  return apiFetch<unknown>(`/uploads/product/${encodeURIComponent(id)}/image`, {
    method: "POST",
    body: fd,
  });
}

// POST /uploads/product/:productId/from-asset/:assetId — عکسِ گرفته‌شده در
// کاردکس را «تصویر محصول» می‌کند (بک‌اند کپیِ مستقل در پوشه‌ی عمومی می‌سازد).
export function setProductImageFromAsset(
  productId: string,
  assetId: string,
): Promise<unknown> {
  return apiFetch<unknown>(
    `/uploads/product/${encodeURIComponent(productId)}/from-asset/${encodeURIComponent(assetId)}`,
    { method: "POST" },
  );
}

// =====================================================
// ۶.۴. برندها
// =====================================================

// طبق بخش ۶.۴ — GET /brands
export function getBrands(): Promise<T.Brand[]> {
  return apiFetch<T.Brand[]>("/brands");
}

// POST /products/:id/prices — ثبت قیمت جدید. ردیف تازه در تاریخچه می‌سازد.
// فیلدِ نفرستاده یعنی «عوض نکن»، نه «صفر کن».
// POST /barcode/link — چسباندنِ بارکدِ خودِ جنس به کالای موجود
export function linkBarcode(body: {
  productId: string;
  barcode: string;
  type?: "FACTORY" | "QR" | "OTHER";
}): Promise<T.ProductBarcodeRow & { alreadyLinked: boolean }> {
  return apiFetch("/barcode/link", { method: "POST", body });
}

// DELETE /barcode/link/:id
export function unlinkBarcode(id: string): Promise<{ success: boolean }> {
  return apiFetch(`/barcode/link/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

// GET /products/:id/prices — تاریخچه‌ی قیمت، تازه‌ترین اول
export function getProductPrices(id: string): Promise<T.ProductPrice[]> {
  return apiFetch<T.ProductPrice[]>(
    `/products/${encodeURIComponent(id)}/prices`,
  );
}

export function setProductPrice(
  id: string,
  dto: {
    purchasePrice?: number;
    salePrice?: number;
    wholesalePrice?: number;
    managerPrice?: number;
    /** تاریخ اثر قیمت خرید (ISO). */
    purchasePriceAt?: string;
  },
): Promise<T.ProductPrice> {
  return apiFetch<T.ProductPrice>(
    `/products/${encodeURIComponent(id)}/prices`,
    {
      method: "POST",
      body: dto,
    },
  );
}

/**
 * POST /products/prices/bulk — قیمت‌گذاری دسته‌ای.
 *
 * `dryRun` فقط می‌شمارد چند کالا اثر می‌گیرند و چیزی نمی‌نویسد؛ روی هزاران
 * ردیف، دیدنِ عدد قبل از اجرا تفاوت بین اصلاح و فاجعه است.
 */
export function bulkSetPrice(
  body: T.BulkPriceRequest,
): Promise<T.BulkPriceResult> {
  return apiFetch<T.BulkPriceResult>("/products/prices/bulk", {
    method: "POST",
    body,
  });
}

/** روشن/خاموش کردنِ گروهیِ «نمایش در سایت». */
export function bulkSetOnline(
  body: T.BulkOnlineRequest,
): Promise<T.BulkOnlineResult> {
  return apiFetch<T.BulkOnlineResult>("/products/online/bulk", {
    method: "POST",
    body,
  });
}

// طبق بخش ۶.۴ — POST /brands (فقط name ذخیره می‌شود)
export function createBrand(name: string): Promise<T.Brand> {
  return apiFetch<T.Brand>("/brands", { method: "POST", body: { name } });
}

// =====================================================
// ۶.۵. مدل‌های خودرو
// =====================================================

// طبق بخش ۶.۵ — GET /vehicle-models
export function getVehicleModels(): Promise<T.VehicleModel[]> {
  return apiFetch<T.VehicleModel[]>("/vehicle-models");
}

// طبق بخش ۶.۵ — POST /vehicle-models
export function createVehicleModel(
  dto: T.CreateVehicleModelDto,
): Promise<T.VehicleModel> {
  return apiFetch<T.VehicleModel>("/vehicle-models", {
    method: "POST",
    body: dto,
  });
}

// =====================================================
// ۶.۶. موقعیت‌ها و انواع موقعیت
// =====================================================

// طبق بخش ۶.۶ — GET /locations
export function getLocations(): Promise<T.Location[]> {
  return apiFetch<T.Location[]>("/locations");
}

// طبق بخش ۶.۶ — GET /locations/children?parentId=&warehouseId=
export function getLocationChildren(
  parentId?: string,
  warehouseId?: string,
): Promise<T.Location[]> {
  const p = new URLSearchParams();
  if (parentId) p.set("parentId", parentId);
  if (warehouseId) p.set("warehouseId", warehouseId);
  const qs = p.toString();
  return apiFetch<T.Location[]>(`/locations/children${qs ? `?${qs}` : ""}`);
}

// طبق بخش ۶.۶ — GET /locations/:id/path
export function getLocationPath(id: string): Promise<T.Location[]> {
  return apiFetch<T.Location[]>(`/locations/${encodeURIComponent(id)}/path`);
}

// طبق بخش ۶.۶ — GET /locations/resolve/:barcode
export function resolveLocationByBarcode(barcode: string): Promise<T.Location> {
  return apiFetch<T.Location>(
    `/locations/resolve/${encodeURIComponent(barcode)}`,
  );
}

// طبق بخش ۶.۶ — POST /locations
export function createLocation(dto: T.CreateLocationDto): Promise<T.Location> {
  return apiFetch<T.Location>("/locations", { method: "POST", body: dto });
}

// GET /warehouses
// GET /warehouses
export function getWarehouses(): Promise<T.Warehouse[]> {
  return apiFetch<T.Warehouse[]>("/warehouses");
}

// GET /warehouses/inactive (ADMIN/MANAGER) — برای بخشِ بازگردانی
export function getInactiveWarehouses(): Promise<T.Warehouse[]> {
  return apiFetch<T.Warehouse[]>("/warehouses/inactive");
}

// POST /warehouses/:id/reactivate (ADMIN/MANAGER)
export function reactivateWarehouse(
  id: string,
): Promise<T.ReactivateWarehouseResult> {
  return apiFetch<T.ReactivateWarehouseResult>(
    `/warehouses/${encodeURIComponent(id)}/reactivate`,
    { method: "POST" },
  );
}

// POST /warehouses (ADMIN/MANAGER)
export function createWarehouse(
  dto: T.CreateWarehouseDto,
): Promise<T.Warehouse> {
  return apiFetch<T.Warehouse>("/warehouses", { method: "POST", body: dto });
}

// PATCH /warehouses/:id (ADMIN/MANAGER)
export function updateWarehouse(
  id: string,
  dto: T.UpdateWarehouseDto,
): Promise<T.Warehouse> {
  return apiFetch<T.Warehouse>(`/warehouses/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: dto,
  });
}

// DELETE /warehouses/:id (ADMIN/MANAGER) — انبار دارای موقعیت فقط غیرفعال می‌شود
export function deleteWarehouse(id: string): Promise<T.DeleteWarehouseResult> {
  return apiFetch<T.DeleteWarehouseResult>(
    `/warehouses/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

// GET /locations/:id/subtree-stats — برای دیالوگ تأیید حذف
export function getLocationSubtreeStats(
  id: string,
): Promise<T.LocationSubtreeStats> {
  return apiFetch<T.LocationSubtreeStats>(
    `/locations/${encodeURIComponent(id)}/subtree-stats`,
  );
}

// DELETE /locations/:id (ADMIN/MANAGER) — حذف هوشمند (خالی→حذف، دارای سابقه→غیرفعال)
// اگر قفسه موجودی داشته باشد، stockOpts (انتقال/تصفیه) الزامی است؛ وگرنه سرور
// خطای LOCATION_HAS_STOCK می‌دهد تا UI انتخاب بگیرد.
export function deleteLocation(
  id: string,
  stockOpts?: T.RemoveLocationStockOptions,
): Promise<T.DeleteLocationResult> {
  return apiFetch<T.DeleteLocationResult>(
    `/locations/${encodeURIComponent(id)}`,
    { method: "DELETE", body: stockOpts ?? undefined },
  );
}

// POST /locations/bulk-delete (ADMIN/MANAGER)
export function bulkDeleteLocations(
  ids: string[],
  stockOpts?: T.RemoveLocationStockOptions,
): Promise<T.BulkDeleteLocationsResult> {
  return apiFetch<T.BulkDeleteLocationsResult>("/locations/bulk-delete", {
    method: "POST",
    body: { ids, ...(stockOpts ?? {}) },
  });
}

// ───────────────────────── دسترسی چندانباره (Warehouse Access) ─────────────────────────
// GET /warehouses/access — کاربران با انبارهای متصل‌شان (مدیریت دسترسی)
export function getWarehouseAccess(all?: boolean): Promise<T.WarehouseAccessRow[]> {
  return apiFetch<T.WarehouseAccessRow[]>(`/warehouses/access${all ? "?all=true" : ""}`);
}

// PUT /warehouses/access/:userId — جایگزینی انبارهای مجاز کاربر
export function setWarehouseAccess(userId: string, warehouseIds: string[]): Promise<unknown> {
  return apiFetch<unknown>(`/warehouses/access/${encodeURIComponent(userId)}`, {
    method: "PUT",
    body: { warehouseIds },
  });
}

// طبق بخش ۶.۶ — GET /location-types?warehouseId=
export function getLocationTypes(
  warehouseId?: string,
): Promise<T.LocationType[]> {
  const qs = warehouseId
    ? `?warehouseId=${encodeURIComponent(warehouseId)}`
    : "";
  return apiFetch<T.LocationType[]>(`/location-types${qs}`);
}

// طبق بخش ۶.۶ — POST /location-types
export function createLocationType(
  dto: T.CreateLocationTypeDto,
): Promise<T.LocationType> {
  return apiFetch<T.LocationType>("/location-types", {
    method: "POST",
    body: dto,
  });
}

// POST /location-builder/generate — ساخت گروهی درخت موقعیت‌ها
export function generateLocationTree(
  dto: T.GenerateLocationTreeDto,
): Promise<T.GenerateLocationTreeResult> {
  return apiFetch<T.GenerateLocationTreeResult>("/location-builder/generate", {
    method: "POST",
    body: dto,
  });
}

// =====================================================
// ۶.۷. موجودی
// =====================================================

// طبق بخش ۶.۷ — GET /inventory/current-stock?page=&limit=&warehouseId=&search=&stockFilter=
export function getCurrentStock(
  page = 1,
  limit = 50,
  warehouseId?: string,
  search?: string,
  stockFilter?: "all" | "low" | "zero" | "negative",
): Promise<T.CurrentStockResponse> {
  const qs = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (warehouseId && warehouseId !== "ALL") qs.set("warehouseId", warehouseId);
  if (search && search.trim()) qs.set("search", search.trim());
  if (stockFilter && stockFilter !== "all") qs.set("stockFilter", stockFilter);
  return apiFetch<T.CurrentStockResponse>(
    `/inventory/current-stock?${qs.toString()}`,
  );
}

// GET /inventory/valuation-summary — داشبورد تجمیع و ارزش انبار
export function getInventoryValuationSummary(): Promise<T.InventoryValuationSummary> {
  return apiFetch<T.InventoryValuationSummary>("/inventory/valuation-summary");
}

// POST /inventory/adjust — تعدیل دستی موجودی
export function adjustStock(dto: {
  productId: string;
  locationId: string;
  targetQuantity: number;
  note?: string;
}): Promise<unknown> {
  return apiFetch<unknown>("/inventory/adjust", {
    method: "POST",
    body: dto,
  });
}

// طبق بخش ۶.۷ — GET /inventory/logs (کلید پاسخ items است)
export function getInventoryLogs(
  query: T.InventoryLogsQuery = {},
): Promise<T.InventoryLogsResponse> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== "") {
      qs.set(k, String(v));
    }
  }
  return apiFetch<T.InventoryLogsResponse>(`/inventory/logs?${qs.toString()}`);
}

// طبق بخش ۶.۷ — GET /inventory/logs/:id
export function getInventoryLog(id: string): Promise<T.InventoryLogRow> {
  return apiFetch<T.InventoryLogRow>(
    `/inventory/logs/${encodeURIComponent(id)}`,
  );
}

// کاردکس کالا — GET /inventory/kardex/:productId
export function getProductKardex(
  productId: string,
  query: T.KardexQuery = {},
): Promise<T.KardexResponse> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== "") {
      qs.set(k, String(v));
    }
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<T.KardexResponse>(
    `/inventory/kardex/${encodeURIComponent(productId)}${suffix}`,
  );
}

// طبق بخش ۶.۷ — GET /inventory/location/:locationId (آرایه خام، بدون wrapper)
export function getInventoryByLocation(
  locationId: string,
): Promise<T.InventoryLogRow[]> {
  return apiFetch<T.InventoryLogRow[]>(
    `/inventory/location/${encodeURIComponent(locationId)}`,
  );
}

// طبق بخش ۶.۷ — GET /inventory/:productId/:locationId
export function getInventoryRecord(
  productId: string,
  locationId: string,
): Promise<T.InventoryRow | null> {
  return apiFetch<T.InventoryRow | null>(
    `/inventory/${encodeURIComponent(productId)}/${encodeURIComponent(locationId)}`,
  );
}

// طبق بخش ۶.۷ — POST /inventory (IN)
export function stockIn(dto: T.InventoryOperationDto): Promise<unknown> {
  return apiFetch<unknown>("/inventory", { method: "POST", body: dto });
}

// طبق بخش ۶.۷ — POST /inventory/out (OUT)
export function stockOut(dto: T.InventoryOperationDto): Promise<unknown> {
  return apiFetch<unknown>("/inventory/out", { method: "POST", body: dto });
}

// طبق بخش ۶.۷ — POST /inventory/scan
export function scanProduct(barcode: string): Promise<unknown> {
  return apiFetch<unknown>("/inventory/scan", {
    method: "POST",
    body: { barcode },
  });
}

// طبق بخش ۶.۷ — POST /inventory/scan-out
export function scanOut(dto: T.ScanOutDto): Promise<unknown> {
  return apiFetch<unknown>("/inventory/scan-out", {
    method: "POST",
    body: dto,
  });
}

// طبق بخش ۶.۷ — POST /inventory-transfer
export function transferStock(dto: T.InventoryTransferDto): Promise<unknown> {
  return apiFetch<unknown>("/inventory-transfer", {
    method: "POST",
    body: dto,
  });
}

// =====================================================
// ۶.۸. ورود صوتی
// =====================================================

// طبق بخش ۶.۸ — POST /inventory-session/start
export function startVoiceSession(
  dto: T.VoiceSessionStartDto = {},
): Promise<T.VoiceSession> {
  return apiFetch<T.VoiceSession>("/inventory-session/start", {
    method: "POST",
    body: dto,
  });
}

// طبق بخش ۶.۸ — POST /inventory/voice
export function submitVoice(dto: T.VoiceInputDto): Promise<T.VoiceResponse> {
  return apiFetch<T.VoiceResponse>("/inventory/voice", {
    method: "POST",
    body: dto,
  });
}

// طبق بخش ۶.۸ — POST /mobile/count/start (مسیر شمارش صوتی با explanation)
export function startCount(
  dto: T.CountStartDto,
): Promise<T.CountStartResponse> {
  return apiFetch<T.CountStartResponse>("/mobile/count/start", {
    method: "POST",
    body: dto,
  });
}

// طبق بخش ۶.۸ — POST /mobile/count/:countId/voice
export function countVoice(
  countId: string,
  dto: T.CountVoiceDto,
): Promise<T.CountVoiceResponse> {
  return apiFetch<T.CountVoiceResponse>(
    `/mobile/count/${encodeURIComponent(countId)}/voice`,
    { method: "POST", body: dto },
  );
}

// =====================================================
// ۶.۹. انبارگردانی
// =====================================================

// طبق بخش ۶.۹ — POST /inventory-count
export function createInventoryCount(
  dto: T.CreateInventoryCountDto,
): Promise<T.InventoryCount> {
  return apiFetch<T.InventoryCount>("/inventory-count", {
    method: "POST",
    body: dto,
  });
}

// طبق بخش ۶.۹ — POST /inventory-count/:id/items
export function addInventoryCountItem(
  id: string,
  dto: T.CreateInventoryCountItemDto,
): Promise<unknown> {
  return apiFetch<unknown>(`/inventory-count/${encodeURIComponent(id)}/items`, {
    method: "POST",
    body: dto,
  });
}

// طبق بخش ۶.۹ — GET /inventory-count
export function getInventoryCounts(): Promise<T.InventoryCount[]> {
  return apiFetch<T.InventoryCount[]>("/inventory-count");
}

// طبق بخش ۶.۹ — GET /inventory-count/:id
export function getInventoryCount(id: string): Promise<T.InventoryCount> {
  return apiFetch<T.InventoryCount>(
    `/inventory-count/${encodeURIComponent(id)}`,
  );
}

// طبق بخش ۶.۹ — PATCH /inventory-count/:id/finish
export function finishInventoryCount(id: string): Promise<unknown> {
  return apiFetch<unknown>(
    `/inventory-count/${encodeURIComponent(id)}/finish`,
    { method: "PATCH" },
  );
}

// طبق بخش ۶.۹ — POST /inventory-count/:id/apply
export function applyInventoryCount(id: string): Promise<T.InventoryCountApplyResultItem[]> {
  return apiFetch<T.InventoryCountApplyResultItem[]>(
    `/inventory-count/${encodeURIComponent(id)}/apply`,
    { method: "POST" },
  );
}

// =====================================================
// ۶.۱۰. کاربران
// =====================================================

// طبق بخش ۶.۱۰ — GET /users
export function getUsers(): Promise<T.User[]> {
  return apiFetch<T.User[]>("/users");
}

/** گزینه‌های سبکِ پرسنل فعال برای انتخاب گیرنده — مجاز برای مدیر و سرپرست. */
export function getStaffOptions(): Promise<T.StaffOption[]> {
  return apiFetch<T.StaffOption[]>("/users/options");
}

// طبق بخش ۶.۱۰ — POST /users
export function createUser(dto: T.CreateUserDto): Promise<T.User> {
  return apiFetch<T.User>("/users", { method: "POST", body: dto });
}

// طبق بخش ۶.۱۰ — PATCH /users/:id/role
export function updateUserRole(
  id: string,
  dto: T.UpdateRoleDto,
): Promise<T.User> {
  return apiFetch<T.User>(`/users/${encodeURIComponent(id)}/role`, {
    method: "PATCH",
    body: dto,
  });
}

// طبق بخش ۶.۱۰ — PATCH /users/:id/password
export function updateUserPassword(
  id: string,
  dto: T.UpdatePasswordDto,
): Promise<unknown> {
  return apiFetch<unknown>(`/users/${encodeURIComponent(id)}/password`, {
    method: "PATCH",
    body: dto,
  });
}

// PATCH /users/me/password — تغییر رمز عبور کاربر جاری
export function changeMyPassword(dto: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ id: string; username: string; fullName: string }> {
  return apiFetch<{ id: string; username: string; fullName: string }>(
    "/users/me/password",
    {
      method: "PATCH",
      body: dto,
    },
  );
}

// طبق بخش ۶.۱۰ — PATCH /users/:id/site-access
/** روشن/خاموش کردنِ دسترسیِ کاربر به فروشگاه اینترنتی. فقط ADMIN/MANAGER. */
export function setUserSiteAccess(
  id: string,
  canManageSite: boolean,
): Promise<T.User> {
  return apiFetch<T.User>(`/users/${encodeURIComponent(id)}/site-access`, {
    method: "PATCH",
    body: { canManageSite },
  });
}

export function updateUserPermissions(
  id: string,
  permissions: string[],
): Promise<T.User> {
  return apiFetch<T.User>(`/users/${encodeURIComponent(id)}/permissions`, {
    method: "PATCH",
    body: { permissions },
  });
}

export function setUserActiveStatus(
  id: string,
  isActive: boolean,
): Promise<T.User> {
  return apiFetch<T.User>(`/users/${encodeURIComponent(id)}/active`, {
    method: "PATCH",
    body: { isActive },
  });
}

/** دریافت پروفایل جامع و پرونده پرسنلی کاربر لاگین‌شده */
export function getMyProfile(): Promise<any> {
  return apiFetch<any>("/users/me/profile");
}

export function uploadMyAvatar(file: File): Promise<{ avatarAssetId: string }> {
  const fd = new FormData();
  fd.append("file", file);
  return apiFetch<{ avatarAssetId: string }>("/users/me/avatar", {
    method: "POST",
    body: fd,
  });
}

export function deleteMyAvatar(): Promise<{ avatarAssetId: null }> {
  return apiFetch<{ avatarAssetId: null }>("/users/me/avatar", {
    method: "DELETE",
  });
}

/** خواندن پیکربندی شخصی‌سازی‌شده منوی سمت راست کاربر جاری */
export function getMySidebarConfig(): Promise<{
  config: Record<string, unknown> | null;
}> {
  return apiFetch<{ config: Record<string, unknown> | null }>(
    "/users/me/sidebar-config",
  );
}

/** ذخیره یا بازنشانی پیکربندی شخصی‌سازی‌شده منوی سمت راست کاربر جاری */
export function saveMySidebarConfig(
  config: Record<string, unknown> | null,
): Promise<{ config: Record<string, unknown> | null }> {
  return apiFetch<{ config: Record<string, unknown> | null }>(
    "/users/me/sidebar-config",
    {
      method: "PUT",
      body: { config },
    },
  );
}

// =====================================================
// ۶.۱۲. کاتالوگ قطعات
// =====================================================

// طبق بخش ۶.۱۲ — GET /part-catalog
export function getPartCatalog(): Promise<T.PartCatalog[]> {
  return apiFetch<T.PartCatalog[]>("/part-catalog");
}

// طبق بخش ۶.۱۲ — GET /part-catalog/search?q=
export function searchPartCatalog(q: string): Promise<T.PartCatalog[]> {
  const qs = new URLSearchParams({ q });
  return apiFetch<T.PartCatalog[]>(`/part-catalog/search?${qs.toString()}`);
}

// طبق بخش ۶.۱۲ — POST /part-catalog
export function createPartCatalog(
  dto: T.CreatePartCatalogDto,
): Promise<T.PartCatalog> {
  return apiFetch<T.PartCatalog>("/part-catalog", {
    method: "POST",
    body: dto,
  });
}

// طبق بخش ۶.۱۲ — PATCH /part-catalog/:id
export function updatePartCatalog(
  id: string,
  dto: T.CreatePartCatalogDto,
): Promise<T.PartCatalog> {
  return apiFetch<T.PartCatalog>(`/part-catalog/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: dto,
  });
}

// طبق بخش ۶.۱۲ — DELETE /part-catalog/:id
export function deletePartCatalog(id: string): Promise<void> {
  return apiFetch<void>(`/part-catalog/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

// =====================================================
// ۶.۱۱. ورود اکسل
// =====================================================

// طبق بخش ۶.۱۱ — POST /imports/upload (multipart، فیلد file)
export async function uploadImport(
  file: File,
): Promise<T.ImportUploadResponse> {
  const fd = new FormData();
  fd.append("file", file);
  const raw = await apiFetch<T.ImportUploadResponse & { importId?: string }>(
    "/imports/upload",
    {
      method: "POST",
      body: fd,
    },
  );
  return {
    ...raw,
    id: raw.id ?? raw.importId ?? "",
  };
}

// طبق بخش ۶.۱۱ — POST /imports/:id/confirm
export function confirmImport(
  id: string,
  dto: T.ImportConfirmDto,
): Promise<T.ImportConfirmResponse> {
  return apiFetch<T.ImportConfirmResponse>(
    `/imports/${encodeURIComponent(id)}/confirm`,
    {
      method: "POST",
      body: dto,
    },
  );
}

// =====================================================
// افزونه الف: چاپ لیبل (طبق بخش الف سند افزونه)
// =====================================================

// طبق بخش الف — GET /labels/location/:id
export function getLocationLabel(id: string): Promise<T.LocationLabel> {
  return apiFetch<T.LocationLabel>(
    `/labels/location/${encodeURIComponent(id)}`,
  );
}

// طبق بخش الف — GET /labels/product/:id
export function getProductLabel(id: string): Promise<T.ProductLabel> {
  return apiFetch<T.ProductLabel>(`/labels/product/${encodeURIComponent(id)}`);
}

// طبق بخش الف — POST /labels/location/bulk
export function bulkLocationLabels(ids: string[]): Promise<T.LocationLabel[]> {
  return apiFetch<T.LocationLabel[]>("/labels/location/bulk", {
    method: "POST",
    body: { ids },
  });
}

// POST /labels/location/half-sheet/print — برگهٔ نیم‌برگِ لیبلِ قفسه.
// هر لیبل دقیقاً نیمی از کاغذ (A5 → دو A6). خروجی صفحهٔ مستقل HTML است که
// در تبِ نو باز می‌شود و اندازهٔ کاغذ را درست رعایت می‌کند — برخلاف چاپِ
// داخلِ دیالوگ که لیبلِ کوچکِ وسطِ برگه می‌داد.
export type HalfSheetPaper = "A4" | "A5" | "A6";
export async function printLocationHalfSheetLabels(
  ids: string[],
  opts: { paper?: HalfSheetPaper; cutGuide?: boolean } = {},
): Promise<void> {
  const token = useAuthStore.getState().token;
  const res = await fetch(`${apiUrl()}/labels/location/half-sheet/print`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    credentials: "include",
    body: JSON.stringify({ ids, ...opts }),
  });
  if (!res.ok) {
    const parsed = (await parseJson(res)) as ApiErrorBody | null;
    throw new ApiException(
      res.status,
      parsed ?? {
        error: `HTTP_${res.status}`,
        message: defaultStatusMessage(res.status),
      },
    );
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// طبق بخش الف — POST /labels/product/bulk
export function bulkProductLabels(ids: string[]): Promise<T.ProductLabel[]> {
  return apiFetch<T.ProductLabel[]>("/labels/product/bulk", {
    method: "POST",
    body: { ids },
  });
}

// =====================================================
// افزونه ب: تأیید انتخاب دستی صوت (طبق بخش ب سند افزونه)
// =====================================================

// طبق بخش ب — POST /inventory/voice/confirm
export function confirmVoice(
  dto: T.VoiceConfirmDto,
): Promise<T.VoiceConfirmResponse> {
  return apiFetch<T.VoiceConfirmResponse>("/inventory/voice/confirm", {
    method: "POST",
    body: dto,
  });
}

// =====================================================
// بازبینی عملیات کارگر (Stage 3 — Manager Review)
// =====================================================

// GET /manager/review/pending — صف تأیید مدیر (اختیاری بر اساس انبار)
export function getPendingOperations(
  warehouseId?: string,
): Promise<T.PendingOperation[]> {
  const qs = warehouseId
    ? `?warehouseId=${encodeURIComponent(warehouseId)}`
    : "";
  return apiFetch<T.PendingOperation[]>(`/manager/review/pending${qs}`);
}

// POST /manager/review/:id/approve — تأیید = ثبت واقعی موجودی (idempotent سمت سرور)
export function approvePendingOperation(
  id: string,
  body: { productId?: string; quantity?: number } = {},
): Promise<unknown> {
  return apiFetch(`/manager/review/${encodeURIComponent(id)}/approve`, {
    method: "POST",
    body,
  });
}

// POST /manager/review/approve-many — تأیید گروهیِ آماده‌ها (idempotent per-item)
export function approvePendingOperationsMany(ids: string[]): Promise<{
  approved: number;
  failedCount: number;
  failed: { id: string; message: string }[];
}> {
  return apiFetch("/manager/review/approve-many", {
    method: "POST",
    body: { ids },
  });
}

// POST /manager/review/:id/reject — رد با ذخیره‌ی دلیل
export function rejectPendingOperation(
  id: string,
  body: { reviewNote?: string } = {},
): Promise<unknown> {
  return apiFetch(`/manager/review/${encodeURIComponent(id)}/reject`, {
    method: "POST",
    body,
  });
}

// ---- Product categories ----
export function getCategories(): Promise<T.Category[]> {
  return apiFetch<T.Category[]>("/categories");
}

export function createCategory(body: { name: string; code?: string }): Promise<T.Category> {
  return apiFetch<T.Category>("/categories", { method: "POST", body });
}

export function updateCategory(id: string, body: { name?: string; code?: string }): Promise<T.Category> {
  return apiFetch<T.Category>(`/categories/${encodeURIComponent(id)}`, { method: "PATCH", body });
}

export function deleteCategory(id: string): Promise<unknown> {
  return apiFetch(`/categories/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function getProductRequests(
  status?: string,
): Promise<T.ProductCreationRequest[]> {
  const qs =
    status && status !== "all" ? `?status=${encodeURIComponent(status)}` : "";
  return apiFetch<T.ProductCreationRequest[]>(`/product-requests${qs}`);
}

// POST /product-requests/:id/approve — creates the Product + applies stock (server-side)
export function approveProductRequest(
  id: string,
  body: T.ApproveProductRequestDto = {},
): Promise<unknown> {
  return apiFetch(`/product-requests/${encodeURIComponent(id)}/approve`, {
    method: "POST",
    body,
  });
}

export function rejectProductRequest(
  id: string,
  body: { reviewNote?: string } = {},
): Promise<unknown> {
  return apiFetch(`/product-requests/${encodeURIComponent(id)}/reject`, {
    method: "POST",
    body,
  });
}

// =====================================================
// فروش — فاکتور، مشتری، کار برداشت
// =====================================================

// GET /inventory/product/:id/reserved — «چرا این تعداد رزرو شده»
export function getReservationBreakdown(
  productId: string,
): Promise<T.ReservationBreakdown> {
  return apiFetch<T.ReservationBreakdown>(
    `/inventory/product/${encodeURIComponent(productId)}/reserved`,
  );
}

// GET /inventory/sale/resolve/:barcode — کالا + مکان‌های دارای موجودی، در یک درخواست
export function resolveForSale(barcode: string): Promise<T.SaleResolve> {
  return apiFetch<T.SaleResolve>(
    `/inventory/sale/resolve/${encodeURIComponent(barcode.trim())}`,
  );
}

// GET /inventory/product/:id/stock — فقط مکان‌هایی که موجودی مثبت دارند
export function getProductStock(productId: string): Promise<T.StockLocation[]> {
  return apiFetch<T.StockLocation[]>(
    `/inventory/product/${encodeURIComponent(productId)}/stock`,
  );
}

// POST /sales/invoices — ثبت فاکتور چندردیفی. اتمیک: یا همه یا هیچ.
export function createInvoice(dto: T.CreateInvoiceDto): Promise<T.Invoice> {
  return apiFetch<T.Invoice>("/sales/invoices", { method: "POST", body: dto });
}

export function getInvoice(id: string): Promise<T.Invoice> {
  return apiFetch<T.Invoice>(`/sales/invoices/${encodeURIComponent(id)}`);
}

export function getInvoices(
  params: {
    warehouseId?: string;
    customerId?: string;
    q?: string;
    status?: string;
    from?: string;
    to?: string;
    page?: number;
    pageSize?: number;
    /** فروشنده‌ی ثبت‌کننده. */
    userId?: string;
    /** فقط فاکتورهای مانده‌دار ("true") یا فقط تسویه‌شده‌ها ("false"). */
    hasDue?: "true" | "false";
    /** ردیف‌های فاکتور (اقلام) هم در پاسخ بیایند — برای کاردکس مشتری. */
    includeLines?: boolean;
  } = {},
): Promise<{
  data: T.Invoice[];
  meta: { total: number; page: number; pageSize: number; pageCount: number };
}> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  return apiFetch(`/sales/invoices?${qs.toString()}`);
}

/**
 * سرگذشتِ یک فاکتور — فاکتور، مرجوعی‌ها، اصلاحیه‌ها و دریافت‌ها با تاریخ.
 * نوارِ پایینِ فهرستِ فاکتورها از اینجا پر می‌شود تا معلوم باشد مانده چرا
 * این عدد است (و با اعدادِ کهنهٔ خودِ فاکتور قاطی نشود).
 */
export function getInvoiceStory(id: string): Promise<T.InvoiceStory> {
  return apiFetch<T.InvoiceStory>(
    `/sales/invoices/${encodeURIComponent(id)}/story`,
  );
}

export function cancelInvoice(id: string, reason: string): Promise<T.Invoice> {
  return apiFetch<T.Invoice>(
    `/sales/invoices/${encodeURIComponent(id)}/cancel`,
    {
      method: "POST",
      body: { reason },
    },
  );
}

// POST /sales/net — سبدِ خالص: برگشت از چند فاکتور + فروشِ نو در یک تراکنشِ اتمیک.
export function createNetSale(
  dto: T.CreateNetSaleDto,
): Promise<T.NetSaleResult> {
  return apiFetch<T.NetSaleResult>("/sales/net", { method: "POST", body: dto });
}

// ----- برگشت از فروش (مرجوعی) -----

/** ردیف‌های قابل‌برگشتِ یک فاکتور — فروخته، مرجوعیِ قبلی، و قابل‌برگشت هر قلم. */
export function getReturnableLines(
  invoiceId: string,
): Promise<T.ReturnableInvoice> {
  return apiFetch<T.ReturnableInvoice>(
    `/sales/invoices/${encodeURIComponent(invoiceId)}/returnable`,
  );
}

// POST /sales/returns — ثبت مرجوعی. اتمیک: موجودی، دفتر و سند با هم یا هیچ‌کدام.
export function createReturn(dto: T.CreateReturnDto): Promise<T.SaleReturn> {
  return apiFetch<T.SaleReturn>("/sales/returns", {
    method: "POST",
    body: dto,
  });
}

export function getReturns(
  params: {
    warehouseId?: string;
    customerId?: string;
    invoiceId?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  } = {},
): Promise<{ data: T.SaleReturnListRow[]; meta: T.ReportMeta }> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  return apiFetch(`/sales/returns?${qs.toString()}`);
}

export function getReturn(id: string): Promise<T.SaleReturn> {
  return apiFetch<T.SaleReturn>(`/sales/returns/${encodeURIComponent(id)}`);
}

// ----- اصلاحیه فاکتور -----

/** ردیف‌های قابل‌اصلاحِ یک فاکتور — وضعیت فعلی هر قلم (فروش + اصلاحیه‌های قبلی). */
export function getCorrectableLines(
  invoiceId: string,
): Promise<T.CorrectableInvoice> {
  return apiFetch<T.CorrectableInvoice>(
    `/sales/invoices/${encodeURIComponent(invoiceId)}/correctable`,
  );
}

// POST /sales/corrections — ثبت اصلاحیه: سندِ جدا با شماره‌ی خودش و دلیلِ اجباری.
/**
 * عوض‌کردنِ توضیحِ ردیف‌های یک فاکتور — بدون ساختنِ سند.
 *
 * توضیح متن است نه عدد؛ اصلاحیه‌ی مالی برایش ساخته نمی‌شود (و سرور هم
 * اصلاحیه‌ی با اثرِ صفر را رد می‌کند).
 */
export function updateInvoiceLineNotes(
  invoiceId: string,
  notes: { saleLogId: string; lineNote?: string }[],
): Promise<{ updated: number }> {
  return apiFetch(
    `/sales/invoices/${encodeURIComponent(invoiceId)}/line-notes`,
    {
      method: "POST",
      body: { notes },
    },
  );
}

export function createCorrection(
  dto: T.CreateCorrectionDto,
): Promise<T.SaleCorrection> {
  return apiFetch<T.SaleCorrection>("/sales/corrections", {
    method: "POST",
    body: dto,
  });
}

// ----- عملیاتِ یکپارچه (adjust) -----

/** ردیف‌های قابلِ ویرایش برای حالتِ یکپارچه — سقفِ برگشت و تعداد/قیمتِ فعلی. */
export function getAdjustableLines(
  invoiceId: string,
): Promise<T.AdjustableInvoice> {
  return apiFetch<T.AdjustableInvoice>(
    `/sales/invoices/${encodeURIComponent(invoiceId)}/adjustable`,
  );
}

/**
 * ثبتِ عملیاتِ یکپارچه — مرجوعی + قلمِ تازه + تصحیح + تسویه، همه در یک
 * تراکنشِ اتمیک. retry با همان idempotencyKey تکراری نمی‌سازد.
 */
export function createAdjust(
  invoiceId: string,
  dto: T.CreateAdjustDto,
): Promise<T.AdjustResult> {
  return apiFetch<T.AdjustResult>(
    `/sales/invoices/${encodeURIComponent(invoiceId)}/adjust`,
    { method: "POST", body: dto },
  );
}

/**
 * وضعیتِ تسویهٔ فاکتور — پایه‌ی پنلِ «اصلاح نحوهٔ پرداخت».
 *
 * شاملِ تقسیمِ فعلیِ پرداخت‌ها، مبلغِ فاکتور، و دلیلِ خاموشیِ اصلاح
 * (`blockedReason`) برای وقتی که فاکتور قابل اصلاح نیست.
 */
export function getInvoiceSettlement(
  invoiceId: string,
): Promise<T.InvoiceSettlement> {
  return apiFetch<T.InvoiceSettlement>(
    `/sales/invoices/${encodeURIComponent(invoiceId)}/settlement`,
  );
}

/**
 * بازنویسیِ تقسیمِ پرداخت‌های فاکتور — «تسویهٔ از نو».
 *
 * اتمیک: تقسیمِ قبلی خنثی و تقسیمِ تازه ثبت می‌شود، با یک ردیفِ دفتر و یک
 * سندِ خودکار. retry با همان idempotencyKey ردیفِ تکراری نمی‌سازد.
 */
export function recomposeInvoicePayments(
  invoiceId: string,
  dto: T.RecomposePaymentsDto,
): Promise<T.InvoiceSettlement> {
  return apiFetch<T.InvoiceSettlement>(
    `/sales/invoices/${encodeURIComponent(invoiceId)}/recompose-payments`,
    { method: "POST", body: dto },
  );
}

/**
 * برگشتِ پرداخت روی فاکتور — کارتخوان برگشت زد / بانک رد کرد.
 * مانده‌ی فاکتور به بدهی برمی‌گردد و دفترِ مشتری همان لحظه بدهکار می‌شود.
 */
export function reversePayment(
  invoiceId: string,
  dto: T.ReversePaymentDto,
): Promise<T.PaymentReversalRow> {
  return apiFetch<T.PaymentReversalRow>(
    `/sales/invoices/${encodeURIComponent(invoiceId)}/reverse-payment`,
    { method: "POST", body: dto },
  );
}

/** سندهای برگشتِ پرداختِ یک فاکتور — تاریخچه‌ی خنثی‌سازی‌ها. */
export function getPaymentReversals(
  invoiceId: string,
): Promise<T.PaymentReversalRow[]> {
  return apiFetch<T.PaymentReversalRow[]>(
    `/sales/invoices/${encodeURIComponent(invoiceId)}/payment-reversals`,
  );
}

export function getCorrections(
  params: {
    warehouseId?: string;
    customerId?: string;
    invoiceId?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  } = {},
): Promise<{ data: T.SaleCorrectionListRow[]; meta: T.ReportMeta }> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  return apiFetch(`/sales/corrections?${qs.toString()}`);
}

export function getCorrection(id: string): Promise<T.SaleCorrection> {
  return apiFetch<T.SaleCorrection>(
    `/sales/corrections/${encodeURIComponent(id)}`,
  );
}

export type CustomerSort = "name" | "newest" | "dueDesc" | "dueAsc";

/**
 * GET /sales/customers — صفحه‌بندی‌شده، با مانده‌ی هر مشتری.
 * `sortBy` روی مانده‌ی دفتر هم کار می‌کند (بیشترین/کمترین بدهی).
 */
export function searchCustomersPaged(params: {
  q?: string;
  page?: number;
  pageSize?: number;
  sortBy?: CustomerSort;
  /** فیلتر بر اساس دسته — فقط مشتری‌های یک دسته. */
  categoryId?: string;
  /** فقط کسانی که مانده‌ی بدهی دارند. */
  onlyDebtors?: boolean;
  /** تفکیک سرورساید عادی در برابر عمده/همکار. */
  segment?: T.CustomerSegment;
}): Promise<{
  data: T.Customer[];
  meta: { total: number; page: number; pageSize: number; pageCount: number };
}> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  return apiFetch(`/sales/customers?${qs.toString()}`);
}

export function getCustomersHubStats(): Promise<T.CustomersHubStats> {
  return apiFetch<T.CustomersHubStats>("/sales/customers/hub-stats");
}

// GET /sales/customers — q روی نام، فامیل و شماره‌ی ناقص کار می‌کند.
// نسخه‌ی سبک برای پیکرهای انتخابِ مشتری در صندوق — بدون صفحه‌بندی.
export function searchCustomers(
  q: string,
  pageSize = 20,
): Promise<T.Customer[]> {
  return searchCustomersPaged({ q, pageSize }).then((r) => r.data ?? []);
}

export function getCustomer(id: string): Promise<T.Customer> {
  return apiFetch<T.Customer>(`/sales/customers/${encodeURIComponent(id)}`);
}

// ----- مشخصات مغازه -----

export function getShopSettings(): Promise<T.ShopSettings> {
  return apiFetch<T.ShopSettings>("/shop-settings");
}

export function getAdminShopSettings(): Promise<T.ShopSettings> {
  return apiFetch<T.ShopSettings>("/shop-settings/admin");
}

export function updateShopSettings(
  body: Partial<T.ShopSettings>,
): Promise<T.ShopSettings> {
  return apiFetch<T.ShopSettings>("/shop-settings", { method: "PUT", body });
}

/** ویرایش مشتری — شامل سقف اعتبار و مهلت پیش‌فرض. */
export function updateCustomer(
  id: string,
  body: {
    firstName?: string;
    lastName?: string;
    address?: string;
    nationalId?: string;
    categoryId?: string;
    note?: string;
    smsOptOut?: boolean;
    creditLimit?: number;
    creditDays?: number;
    /** نرخِ فروشِ مدت‌دار به پایه‌ی هزارم. ۲۵۰ = ۲.۵٪ */
    chequeRateBp?: number;
    chequeRateMode?: "FLAT" | "MONTHLY";
  },
): Promise<T.Customer> {
  return apiFetch<T.Customer>(`/sales/customers/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body,
  });
}

/**
 * غیرفعال‌سازی مشتری — soft delete (رکورد پاک نمی‌شود، فقط از انتخاب‌ها می‌افتد).
 * فقط ADMIN/MANAGER. مشتریِ دارای مانده (بدهی یا بستانکاری) توسط سرور رد می‌شود.
 */
export function deactivateCustomer(id: string): Promise<T.Customer> {
  return apiFetch<T.Customer>(`/sales/customers/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/** آمار خرید دوره‌ای مشتری — این ماه، ماه قبل، کل و میانگین فاکتور. */
export function getCustomerStats(id: string): Promise<T.CustomerPurchaseStats> {
  return apiFetch<T.CustomerPurchaseStats>(
    `/sales/customers/${encodeURIComponent(id)}/stats`,
  );
}

/** افزودن شماره به بانک شماره‌ی مشتری — با برچسب (موبایل/ثابت/محل کار). */
export function addCustomerPhone(
  id: string,
  body: { phone: string; label?: string; isPrimary?: boolean },
): Promise<T.Customer> {
  return apiFetch<T.Customer>(
    `/sales/customers/${encodeURIComponent(id)}/phones`,
    {
      method: "POST",
      body,
    },
  );
}

/** حذف شماره از بانک شماره‌ی مشتری. */
export function removeCustomerPhone(
  id: string,
  phoneId: string,
): Promise<T.Customer> {
  return apiFetch<T.Customer>(
    `/sales/customers/${encodeURIComponent(id)}/phones/${encodeURIComponent(phoneId)}`,
    { method: "DELETE" },
  );
}

/** تعیین شماره‌ی اصلی مشتری — بقیه‌ی شماره‌های او غیراصلی می‌شوند. */
export function setPrimaryCustomerPhone(
  id: string,
  phoneId: string,
): Promise<T.Customer> {
  return apiFetch<T.Customer>(
    `/sales/customers/${encodeURIComponent(id)}/phones/${encodeURIComponent(phoneId)}/primary`,
    { method: "POST" },
  );
}

/**
 * بررسی سقف اعتبار پیش از ثبت فروش حساب‌باز.
 *
 * عمداً جدا از ثبت است تا فروشنده هشدار را *قبل* از زدن دکمه ببیند. عبور از
 * سقف جلوی فروش را نمی‌گیرد — فقط عدد را نشان می‌دهد.
 */
export function creditCheck(
  customerId: string,
  amount: number,
): Promise<T.CreditCheck> {
  return apiFetch<T.CreditCheck>(
    `/sales/customers/${encodeURIComponent(customerId)}/credit-check?amount=${amount}`,
  );
}

/**
 * مشتریانِ دارای حساب باز.
 *
 * بدترین وضعیت اول مرتب شده (معوق → سررسید امروز → بزرگ‌ترین بدهی)، پس صفحه
 * لازم نیست دوباره مرتبش کند.
 */
export function getOpenAccounts(
  params: {
    q?: string;
    onlyOverdue?: boolean;
    page?: number;
    limit?: number;
  } = {},
): Promise<{
  data: T.Debtor[];
  meta: { total: number; page: number; limit: number };
}> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.onlyOverdue) qs.set("onlyOverdue", "true");
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  return apiFetch(`/sales/debtors?${qs.toString()}`);
}

/**
 * صورت‌حسابِ کاملِ مشتری — همه‌ی کالاها و همه‌ی پرداخت‌ها با جزئیات.
 * بدونِ بازه یعنی از اول تا امروز.
 */
export function getCustomerFullStatement(
  id: string,
  range: { startDate?: string; endDate?: string } = {},
): Promise<T.CustomerFullStatement> {
  const qs = new URLSearchParams();
  if (range.startDate) qs.set("startDate", range.startDate);
  if (range.endDate) qs.set("endDate", range.endDate);
  const q = qs.toString();
  return apiFetch(
    `/sales/customers/${encodeURIComponent(id)}/full-statement${q ? `?${q}` : ""}`,
  );
}

// ----- چرخه‌ی چک -----

/** به بانک سپرده شد — فقط وضعیت، بدون اثر مالی. */
export function depositCheque(id: string): Promise<unknown> {
  return apiFetch(`/sales/cheques/${encodeURIComponent(id)}/deposit`, {
    method: "POST",
  });
}

/** وصول شد. اگر چک قبلاً برگشت خورده باشد، اثر برگشت خنثی می‌شود. */
export function cashCheque(id: string): Promise<unknown> {
  return apiFetch(`/sales/cheques/${encodeURIComponent(id)}/cash`, {
    method: "POST",
  });
}

/** برگشت خورد — بدهی مشتری برمی‌گردد. */
export function bounceCheque(id: string, reason?: string): Promise<unknown> {
  return apiFetch(`/sales/cheques/${encodeURIComponent(id)}/bounce`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

// ----- حساب باز (فاکتور کلیِ جاری) -----

/**
 * همه‌ی مشتری‌های با مانده‌ی غیرصفر — بدهکار و طلبکار با هم، از خودِ دفتر.
 * خوراکِ «حساب باز» صندوق: نسیه‌های معمولی هم که «حسابِ کلی» ندارند دیده می‌شوند.
 */
export function getCustomerBalances(
  q?: string,
): Promise<T.CustomerBalanceRow[]> {
  const qs = q && q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
  return apiFetch(`/sales/customer-balances${qs}`);
}

/** فهرستِ حساب‌های بازِ فعال — دکمه‌ی «حساب باز» در صندوق. */
export function listOpenAccounts(): Promise<T.OpenAccountSummary[]> {
  return apiFetch("/sales/open-accounts");
}

/** پرونده‌ی یک حساب باز — همه‌ی فاکتورهای باز با ردیف‌هایشان. */
export function getOpenAccount(id: string): Promise<T.OpenAccountDetail> {
  return apiFetch(`/sales/open-accounts/${encodeURIComponent(id)}`);
}

/**
 * برگه‌ی تجمیعیِ کلِ حساب — برای چاپ.
 * فاکتورهای تسویه‌شده را هم می‌آورد، پس بعد از تسویه هم کار می‌کند.
 */
export function getOpenAccountSheet(id: string): Promise<T.OpenAccountSheet> {
  return apiFetch(`/sales/open-accounts/${encodeURIComponent(id)}/sheet`);
}

/** باز کردن حساب برای مشتری (idempotent). */
export function ensureOpenAccount(
  customerId: string,
): Promise<T.OpenAccountDetail> {
  return apiFetch(
    `/sales/customers/${encodeURIComponent(customerId)}/open-account`,
    {
      method: "POST",
    },
  );
}

/** تسویه — همه‌ی فاکتورهای بازِ حساب CONFIRMED می‌شوند. */
export function settleOpenAccount(id: string): Promise<T.OpenAccountDetail> {
  return apiFetch(`/sales/open-accounts/${encodeURIComponent(id)}/settle`, {
    method: "POST",
  });
}

export function getReceivablesSummary(): Promise<T.ReceivablesSummary> {
  return apiFetch("/sales/receivables/summary");
}

export function getAlerts(): Promise<T.Alerts> {
  return apiFetch("/sales/alerts");
}

/**
 * صورتحساب مشتری — گردش با مانده‌ی متحرک و خلاصه‌ی بازه.
 * startDate/endDate اختیاری‌اند؛ بدون بازه، کلِ تاریخچه با closingBalance واقعی می‌آید.
 */
export function getStatement(
  customerId: string,
  params: {
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  } = {},
): Promise<T.StatementResponse> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  return apiFetch(
    `/sales/customers/${encodeURIComponent(customerId)}/statement?${qs.toString()}`,
  );
}

/** مانده‌ی اول دوره — فقط یک بار برای هر مشتری، فقط مدیر. */
export function setOpeningBalance(
  customerId: string,
  amount: number,
  note?: string,
): Promise<T.LedgerEntry> {
  return apiFetch(
    `/sales/customers/${encodeURIComponent(customerId)}/opening-balance`,
    { method: "POST", body: { amount, note } },
  );
}

/** اصلاح دستی حساب — دلیل اجباری است. */
export function adjustBalance(
  customerId: string,
  amount: number,
  reason: string,
): Promise<T.LedgerEntry> {
  return apiFetch(`/sales/customers/${encodeURIComponent(customerId)}/adjust`, {
    method: "POST",
    body: { amount, reason },
  });
}

// فقط firstName الزامی است — ثبت مشتری بدون شماره باید ممکن باشد
export function createCustomer(body: {
  firstName: string;
  lastName?: string;
  address?: string;
  nationalId?: string;
  categoryId?: string;
  note?: string;
  phones?: { phone: string; label?: string; isPrimary?: boolean }[];
  /** حساب باز — سقف اعتبار (۰ = بدون سقف). */
  creditLimit?: number;
  /** حساب باز — مهلت پرداخت به روز. */
  creditDays?: number;
}): Promise<T.Customer> {
  return apiFetch<T.Customer>("/sales/customers", { method: "POST", body });
}

// ----- دسته‌های مشتری -----

/** همه‌ی دسته‌ها با شمارش مشتری — صفحه‌ی مدیریت (فقط مدیر). */
export function getCustomerCategories(): Promise<T.CustomerCategory[]> {
  return apiFetch<T.CustomerCategory[]>("/sales/customer-categories");
}

/** فقط دسته‌های فعال — برای dropdown فرم‌ها و فیلتر. */
export function getActiveCustomerCategories(): Promise<T.CustomerCategory[]> {
  return apiFetch<T.CustomerCategory[]>("/sales/customer-categories/active");
}

export function createCustomerCategory(body: {
  name: string;
  color?: string;
  sortOrder?: number;
}): Promise<T.CustomerCategory> {
  return apiFetch<T.CustomerCategory>("/sales/customer-categories", {
    method: "POST",
    body,
  });
}

export function updateCustomerCategory(
  id: string,
  body: {
    name?: string;
    color?: string;
    sortOrder?: number;
    isActive?: boolean;
  },
): Promise<T.CustomerCategory> {
  return apiFetch<T.CustomerCategory>(
    `/sales/customer-categories/${encodeURIComponent(id)}`,
    { method: "PATCH", body },
  );
}

/** غیرفعال‌سازی — مشتری‌ها دست نمی‌خورند، فقط از انتخاب‌های جدید می‌افتد. */
export function deactivateCustomerCategory(
  id: string,
): Promise<T.CustomerCategory> {
  return apiFetch<T.CustomerCategory>(
    `/sales/customer-categories/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

/** فهرست کارگرها برای انتخاب گیرنده‌ی کار برداشت. */
export function getWorkers(): Promise<T.Worker[]> {
  return apiFetch<T.Worker[]>("/work-tasks/workers");
}

// ----- کارِ کارگر (WorkTask) — فقط تابلوی کار و پیشرفت؛ هیچ ربطی به موجودی -----

/**
 * POST /work-tasks — ساخت کارِ کارگر از سبد/فاکتور. موجودی دست نمی‌خورد.
 * `idempotencyKey` یکتا ارسالِ دوباره را بی‌اثر می‌کند (دبل‌کلیک یا retry شبکه).
 */
export function createWorkTask(body: {
  warehouseId: string;
  invoiceId?: string | null;
  quotationId?: string | null;
  purchaseId?: string | null;
  /** چند گیرنده؛ خالی/نبود = هر کارگری. */
  assignedToIds?: string[];
  /** سازگاری قدیم: یک نفر. */
  assignedToId?: string | null;
  note?: string;
  kind?: "PICK" | "PUTAWAY";
  priority?: "NORMAL" | "URGENT";
  idempotencyKey?: string;
  lines: {
    productId: string;
    /** نبودنش یعنی کالا در سیستم ثبت نشده — کارگر خودش پیدایش می‌کند. */
    locationId?: string;
    quantity: number;
  }[];
}): Promise<T.WorkTask> {
  const payload = {
    ...body,
    idempotencyKey:
      body.idempotencyKey ||
      `wt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  };
  return apiFetch<T.WorkTask>("/work-tasks", { method: "POST", body: payload });
}

/** GET /work-tasks — همه‌ی کارها با پیشرفت (نمای مدیر/فروشنده برای POS). */
export function getWorkTasks(
  params: {
    status?: T.WorkTaskStatus;
    warehouseId?: string;
    invoiceId?: string;
  } = {},
): Promise<T.WorkTask[]> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) qs.set(k, String(v));
  return apiFetch<T.WorkTask[]>(`/work-tasks?${qs.toString()}`);
}

/** GET /work-tasks/:id — جزئیات کامل با آیتم‌ها. */
export function getWorkTask(id: string): Promise<T.WorkTask> {
  return apiFetch<T.WorkTask>(`/work-tasks/${encodeURIComponent(id)}`);
}

/** POST /work-tasks/:id/cancel — لغو کارِ در انتظار/در جریان. */
export function cancelWorkTask(
  id: string,
  reason?: string,
): Promise<T.WorkTask> {
  return apiFetch<T.WorkTask>(`/work-tasks/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    body: reason ? { reason } : undefined,
  });
}

/** POST /work-tasks/:id/complete — تکمیل مستقیم کل آیتم‌های کار توسط مدیر. */
export function completeWorkTask(id: string): Promise<T.WorkTask> {
  return apiFetch<T.WorkTask>(`/work-tasks/${encodeURIComponent(id)}/complete`, {
    method: "POST",
  });
}

/** POST /work-tasks/:id/reassign — تخصیص مجدد کار به کارگر یا تیم دیگر. */
export function reassignWorkTask(
  id: string,
  assigneeIds: string[],
): Promise<T.WorkTask> {
  return apiFetch<T.WorkTask>(`/work-tasks/${encodeURIComponent(id)}/reassign`, {
    method: "POST",
    body: { assigneeIds },
  });
}

/** POST /work-tasks/:id/priority — تغییر اولویت کار به فوری یا عادی. */
export function updateWorkTaskPriority(
  id: string,
  priority: "NORMAL" | "URGENT",
): Promise<T.WorkTask> {
  return apiFetch<T.WorkTask>(`/work-tasks/${encodeURIComponent(id)}/priority`, {
    method: "POST",
    body: { priority },
  });
}

/** PATCH /work-tasks/:id — ویرایش مشخصات و آیتم‌های کار. */
export function updateWorkTask(
  id: string,
  dto: T.UpdateWorkTaskDto,
): Promise<T.WorkTask> {
  return apiFetch<T.WorkTask>(`/work-tasks/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: dto,
  });
}

/** DELETE /work-tasks/:id — حذف کار در انتظار. */
export function deleteWorkTask(
  id: string,
): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(
    `/work-tasks/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

/** POST /work-tasks/sync — همگام‌سازی و تیک زدن آیتم‌های وظیفه. */
export function syncWorkTaskMutations(
  mutations: Array<{
    clientMutationId: string;
    taskId: string;
    itemId: string;
    toLocationBarcode?: string;
  }>,
): Promise<{ results: any[] }> {
  return apiFetch<{ results: any[] }>("/work-tasks/sync", {
    method: "POST",
    body: { mutations },
  });
}

// =====================================================
// گزارش‌ها
// =====================================================

export interface ReportRange {
  startDate: string;
  endDate: string;
  page?: number;
  limit?: number;
}

function reportQs(params: object): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  return qs.toString();
}

export function getPeriodicSales(p: ReportRange) {
  return apiFetch<T.PeriodicSalesReport>(
    `/reports/periodic-sales?${reportQs(p)}`,
  );
}

export function getPeriodicProfit(
  p: ReportRange & {
    minProfit?: number;
    maxProfit?: number;
    minMargin?: number;
    maxMargin?: number;
  },
) {
  return apiFetch<T.PeriodicProfitReport>(
    `/reports/periodic-profit?${reportQs(p)}`,
  );
}

export function getDebtors(p: {
  page?: number;
  limit?: number;
  minDebt?: number;
  overdueOnly?: boolean;
}) {
  return apiFetch<T.DebtorsReport>(`/reports/debtors?${reportQs(p)}`);
}

export function getChequesReport(p: {
  status?: string;
  page?: number;
  limit?: number;
}) {
  return apiFetch<T.ChequesReport>(`/reports/cheques?${reportQs(p)}`);
}

/** چک‌های یک مشتری — تبِ «چک‌ها» در پرونده‌ی مشتری. */
export function getCustomerCheques(id: string): Promise<T.CustomerChequeRow[]> {
  return apiFetch(`/sales/customers/${encodeURIComponent(id)}/cheques`);
}

export function getProductPerformance(p: ReportRange & { type?: string }) {
  return apiFetch<T.ProductPerformanceReport>(
    `/reports/product-performance?${reportQs(p)}`,
  );
}

export function getLowStock(p: {
  page?: number;
  limit?: number;
  minShortage?: number;
  search?: string;
}) {
  return apiFetch<T.LowStockReport>(`/reports/low-stock?${reportQs(p)}`);
}

// =====================================================
// پیامک مشتری — دستی، با پیش‌نمایش
// =====================================================

export function getSmsTemplates(): Promise<T.SmsTemplate[]> {
  return apiFetch<T.SmsTemplate[]>("/sms/templates");
}

/**
 * PATCH /sms/templates/:id — ویرایش قالب (فقط ADMIN/MANAGER).
 * `key` هرگز قابل تغییر نیست؛ فیلدی که نفرستاده‌ای یعنی «عوض نکن».
 */
export function updateSmsTemplate(
  id: string,
  dto: { title?: string; body?: string; isActive?: boolean },
): Promise<T.SmsTemplate> {
  return apiFetch<T.SmsTemplate>(`/sms/templates/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: dto,
  });
}

/** متنِ نهایی با مقادیر واقعی. `extra` متغیرهای همان سند را می‌دهد. */
export function previewSms(
  customerId: string,
  templateKey: string,
  extra: Record<string, string> = {},
): Promise<T.SmsPreview> {
  const qs = new URLSearchParams(extra).toString();
  return apiFetch<T.SmsPreview>(
    `/sms/preview/${encodeURIComponent(customerId)}/${encodeURIComponent(templateKey)}${qs ? `?${qs}` : ""}`,
  );
}

export function sendSms(body: {
  customerId: string;
  templateKey: string;
  body: string;
}): Promise<T.SmsMessage> {
  return apiFetch<T.SmsMessage>("/sms/send", { method: "POST", body });
}

/** صف را همین حالا خالی کن — مدیر منتظر زمان‌بندی نماند. */
export function drainSms(): Promise<{ sent: number; failed: number }> {
  return apiFetch("/sms/drain", { method: "POST" });
}

export function getSmsHistory(customerId: string): Promise<T.SmsMessage[]> {
  return apiFetch<T.SmsMessage[]>(
    `/sms/history/${encodeURIComponent(customerId)}`,
  );
}

export function retrySms(id: string): Promise<T.SmsMessage> {
  return apiFetch<T.SmsMessage>(`/sms/${encodeURIComponent(id)}/retry`, {
    method: "POST",
  });
}

export function getSmsConfig(): Promise<T.SmsConfig> {
  return apiFetch<T.SmsConfig>("/sms/config", { cache: "no-store" });
}

export function updateSmsConfig(dto: T.UpdateSmsConfigDto): Promise<T.SmsConfig> {
  return apiFetch<T.SmsConfig>("/sms/config", {
    method: "PATCH",
    body: dto,
  });
}

export function testSendSms(
  phone: string,
  message?: string,
): Promise<{ ok: boolean; message?: string }> {
  return apiFetch<{ ok: boolean; message?: string }>("/sms/config/test", {
    method: "POST",
    body: { phone, message },
  });
}

// =====================================================
// کسری محصول — تقاضایی که جواب نگرفت
// =====================================================

export function createShortage(
  body: T.CreateShortageInput,
): Promise<T.ProductShortage> {
  return apiFetch<T.ProductShortage>("/shortages", { method: "POST", body });
}

export function getShortages(
  p: { status?: string; warehouseId?: string } = {},
) {
  const qs = new URLSearchParams();
  if (p.status) qs.set("status", p.status);
  if (p.warehouseId) qs.set("warehouseId", p.warehouseId);
  return apiFetch<T.ProductShortage[]>(`/shortages?${qs.toString()}`);
}

export function resolveShortage(
  id: string,
  body: { status: "ORDERED" | "DISMISSED"; note?: string },
): Promise<T.ProductShortage> {
  return apiFetch<T.ProductShortage>(`/shortages/${id}/resolve`, {
    method: "PATCH",
    body,
  });
}

export function getSuspiciousPrices(p: {
  page?: number;
  limit?: number;
  minRatio?: number;
  maxRatio?: number;
}) {
  return apiFetch<T.SuspiciousPricesReport>(
    `/reports/suspicious-prices?${reportQs(p)}`,
  );
}

export function getSellerPerformance(p: ReportRange) {
  return apiFetch<T.SellerPerformanceReport>(
    `/reports/seller-performance?${reportQs(p)}`,
  );
}

export function getSalesByCategory(p: ReportRange) {
  return apiFetch<T.SalesByCategoryReport>(
    `/reports/sales-by-category?${reportQs(p)}`,
  );
}

/**
 * دانلود خروجی اکسل هر گزارش.
 * توکن باید دستی ضمیمه شود چون این مسیر از apiFetch رد نمی‌شود (پاسخ باینری است).
 */
export async function downloadReportExcel(
  endpoint: string,
  params: Record<string, unknown>,
  fileName: string,
): Promise<void> {
  const token = useAuthStore.getState().token;
  const qs = reportQs({ ...params, format: "excel" });

  const res = await fetch(`${apiUrl()}${endpoint}?${qs}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!res.ok) {
    throw new ApiException(res.status, {
      error: "EXPORT_FAILED",
      message: "گرفتن خروجی اکسل ناموفق بود",
    });
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileName}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// =====================================================
// بک‌آپ
// =====================================================

export interface BackupConfig {
  id: string;
  enabled: boolean;
  destination: string;
  hour: number;
  minute: number;
  keepCount: number;
  remindAfterHours: number;
}

export interface BackupStatus {
  lastSuccessAt: string | null;
  lastFilePath: string | null;
  lastVerified: boolean;
  hoursSinceLastBackup: number | null;
  /** سرور تصمیم می‌گیرد یادآوری لازم است یا نه، نه کلاینت. */
  shouldRemind: boolean;
  isRunning: boolean;
  config: BackupConfig;
}

export interface BackupRun {
  id: string;
  status: "RUNNING" | "SUCCESS" | "FAILED";
  trigger: string;
  filePath: string | null;
  sizeBytes: number | null;
  verified: boolean;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export function getBackupStatus(): Promise<BackupStatus> {
  return apiFetch<BackupStatus>("/backups/status");
}

export function getBackupHistory(limit = 30): Promise<BackupRun[]> {
  return apiFetch<BackupRun[]>(`/backups/history?limit=${limit}`);
}

export function updateBackupConfig(
  dto: Partial<Omit<BackupConfig, "id">>,
): Promise<BackupConfig> {
  return apiFetch<BackupConfig>("/backups/config", {
    method: "PUT",
    body: dto,
  });
}

export function runBackup(
  trigger: "MANUAL" | "ON_CLOSE" = "MANUAL",
): Promise<BackupRun> {
  return apiFetch<BackupRun>("/backups/run", {
    method: "POST",
    body: { trigger },
  });
}

/** فایل‌های بک‌آپِ موجود روی سرور. */
export function getBackupFiles(): Promise<T.BackupFilesResponse> {
  return apiFetch<T.BackupFilesResponse>("/backups/files");
}

export function getRestoreHistory(limit = 20): Promise<T.RestoreRun[]> {
  return apiFetch<T.RestoreRun[]>(`/backups/restore-history?limit=${limit}`);
}

/**
 * دانلود یک فایل بک‌آپ.
 *
 * تنها راهِ نگه‌داشتنِ نسخه‌ای **بیرون از سرور**. بک‌آپی که فقط روی همان سروری
 * باشد که ممکن است بسوزد، در روزِ بد به کار نمی‌آید.
 *
 * از `apiFetch` رد نمی‌شود چون پاسخ فایل باینری است نه JSON.
 */
export async function downloadBackupFile(name: string): Promise<void> {
  const token = useAuthStore.getState().token;
  const res = await fetch(
    `${apiUrl()}/backups/files/${encodeURIComponent(name)}/download`,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} },
  );

  if (!res.ok) {
    throw new ApiException(res.status, {
      error: "DOWNLOAD_FAILED",
      message: "دانلود فایل پشتیبان ناموفق بود",
    });
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * بازیابی کلِ دیتابیس از یک فایل بک‌آپ.
 *
 * ⚠️ همه‌ی داده‌ی فعلی جایگزین می‌شود. `confirm` باید دقیقاً «بازیابی» باشد —
 * سرور هم همین را دوباره بررسی می‌کند، این فقط لایه‌ی اول است.
 */
export function restoreBackup(
  fileName: string,
  confirm: string,
): Promise<T.RestoreResult> {
  return apiFetch<T.RestoreResult>("/backups/restore", {
    method: "POST",
    body: { fileName, confirm },
  });
}

// =====================================================
// فاکتور خرید
// =====================================================

/** تأمین‌کننده‌ها — فهرست کوتاه است و صفحه‌بندی ندارد. */
export function getSuppliers(): Promise<T.Supplier[]> {
  return apiFetch<T.Supplier[] | { data?: T.Supplier[] }>("/suppliers").then(
    (r) => (Array.isArray(r) ? r : (r.data ?? [])),
  );
}

export function createSupplier(
  body: T.CreateSupplierInput,
): Promise<T.Supplier> {
  return apiFetch<T.Supplier>("/suppliers", { method: "POST", body });
}

export function updateSupplier(
  id: string,
  body: T.UpdateSupplierInput,
): Promise<T.Supplier> {
  return apiFetch<T.Supplier>(`/suppliers/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body,
  });
}

export function getSupplier(id: string): Promise<T.Supplier> {
  return apiFetch<T.Supplier>(`/suppliers/${encodeURIComponent(id)}`);
}

export function createPurchase(
  body: T.CreatePurchaseInput,
): Promise<T.Purchase> {
  return apiFetch<T.Purchase>("/purchases", { method: "POST", body });
}

export function previewPurchaseImport(
  file: File,
): Promise<T.PurchaseImportRow[]> {
  const form = new FormData();
  form.append("file", file);
  return apiFetch<T.PurchaseImportRow[]>("/purchases/import/preview", {
    method: "POST",
    body: form,
  });
}

export function confirmPurchaseImport(
  body: T.CreatePurchaseInput,
): Promise<T.Purchase> {
  return apiFetch<T.Purchase>("/purchases/import/confirm", {
    method: "POST",
    body,
  });
}

export function getPurchases(
  p: {
    q?: string;
    supplierId?: string;
    warehouseId?: string;
    status?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  } = {},
) {
  return apiFetch<{ data: T.Purchase[]; meta: T.ReportMeta }>(
    `/purchases?${reportQs(p)}`,
  );
}

export async function downloadPurchaseImportTemplate(): Promise<void> {
  const token = useAuthStore.getState().token;
  const res = await fetch(`${apiUrl()}/purchases/import-template`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: "include",
  });
  if (!res.ok) {
    const parsed = (await parseJson(res)) as ApiErrorBody | null;
    throw new ApiException(
      res.status,
      parsed ?? {
        error: `HTTP_${res.status}`,
        message: defaultStatusMessage(res.status),
      },
    );
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "kardo-purchase-template.xlsx";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function getPurchase(id: string): Promise<T.Purchase> {
  return apiFetch<T.Purchase>(`/purchases/${encodeURIComponent(id)}`);
}

/**
 * ارسال کارِ چیدن بعد از ثبت فاکتور — بار دیرتر رسیده.
 * اقلامِ هنوز در انبار موقت به گوشی کارگر(ها) می‌رود.
 */
export function dispatchPurchasePutaway(
  id: string,
  body: {
    idempotencyKey: string;
    assignedToIds?: string[];
    note?: string;
  },
): Promise<T.WorkTask> {
  return apiFetch<T.WorkTask>(
    `/purchases/${encodeURIComponent(id)}/putaway`,
    { method: "POST", body },
  );
}

export function cancelPurchase(
  id: string,
  reason: string,
): Promise<T.Purchase> {
  return apiFetch<T.Purchase>(`/purchases/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    body: { reason },
  });
}

export interface PurchasedSheetDeliveryLineResult {
  purchaseLineId: string;
  productId: string;
  quantity: number;
  locationId: string;
  workshopLocationId: string;
  moved: boolean;
  deliveredQuantity: number;
  remainingQuantity: number;
}

export interface PurchasedSheetDeliveryRequestLine {
  purchaseLineId: string;
  productId: string;
  quantity: number;
}

export interface PurchasedSheetDeliveryResult {
  id: string;
  purchaseId: string;
  purchaseNumber?: number;
  deliveryRef: string;
  replayed: boolean;
  workshopLocationId?: string;
  lines?: PurchasedSheetDeliveryLineResult[];
  request?: {
    deliveryRef: string;
    note: string | null;
    lines: PurchasedSheetDeliveryRequestLine[];
  };
  reconciledOrderIds?: string[];
  reconciledOrderCodes?: string[];
  note?: string;
}

export interface PurchasedSheetDeliverySummaryLine {
  purchaseLineId: string;
  productId: string;
  productName: string;
  sku: string | null;
  unit: string | null;
  locationId: string;
  locationName: string;
  purchasedQuantity: number;
  deliveredQuantity: number;
  remainingQuantity: number;
  alreadyInWorkshop: boolean;
}

export interface PurchasedSheetDeliverySummary {
  purchaseId: string;
  purchaseNumber?: number;
  status: string;
  workshopLocationId: string;
  lines: PurchasedSheetDeliverySummaryLine[];
}

export function deliverPurchasedSheetsToWorkshop(
  purchaseId: string,
  body: {
    deliveryRef: string;
    note?: string;
    lines: Array<{
      purchaseLineId?: string;
      productId?: string;
      quantity: number;
    }>;
  },
): Promise<PurchasedSheetDeliveryResult> {
  return apiFetch<PurchasedSheetDeliveryResult>(
    `/wood-industry/purchases/${encodeURIComponent(purchaseId)}/sheet-deliveries`,
    { method: "POST", body },
  );
}

export function getPurchasedSheetDeliverySummary(
  purchaseId: string,
): Promise<PurchasedSheetDeliverySummary> {
  return apiFetch<PurchasedSheetDeliverySummary>(
    `/wood-industry/purchases/${encodeURIComponent(purchaseId)}/sheet-deliveries`,
  );
}

// =====================================================
// دریافت وجه از بدهکار
// =====================================================

export function createReceipt(body: T.CreateReceiptDto): Promise<T.Receipt> {
  return apiFetch<T.Receipt>("/sales/receipts", { method: "POST", body });
}

export function getReceipts(
  p: {
    customerId?: string;
    employeeId?: string;
    receiptKind?: "CUSTOMER" | "EMPLOYEE";
    page?: number;
    limit?: number;
  } = {},
) {
  return apiFetch<{ data: T.Receipt[]; meta: T.ReportMeta }>(
    `/sales/receipts?${reportQs(p)}`,
  );
}

export function getReceipt(id: string): Promise<T.Receipt> {
  return apiFetch<T.Receipt>(`/sales/receipts/${encodeURIComponent(id)}`);
}

// =====================================================
// دفتر روزنامه (سند خودکار) — فقط ADMIN/MANAGER
// =====================================================

/**
 * GET /vouchers — سندهای خودکارِ پشتِ اکشن‌های مالی، با فیلتر نوع/تاریخ.
 * هر سند خطوطِ بدهکار/بستانکار را دارد (جمعشان همیشه صفر است).
 */
export function getVouchers(
  p: {
    sourceType?: T.VoucherSourceType | "";
    sourceId?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  } = {},
): Promise<T.VouchersResponse> {
  return apiFetch<T.VouchersResponse>(`/vouchers?${reportQs(p)}`);
}

/** سندِ یک منبع — لینک «چی به چی»: از هر عدد تا فاکتور/رسیدِ مبدأ و برعکس. */
export function getVoucherBySource(
  sourceType: T.VoucherSourceType,
  sourceId: string,
): Promise<T.VoucherRow | null> {
  return apiFetch<T.VoucherRow | null>(
    `/vouchers/source/${encodeURIComponent(sourceType)}/${encodeURIComponent(sourceId)}`,
  );
}

/**
 * GET /vouchers/by-invoice/:id — سندهایِ یک فاکتور (فروش، ابطال، مرجوعی‌ها،
 * اصلاحیه‌ها و رسیدهایِ تخصیص‌یافته به آن) به ترتیبِ زمان. فقط مدیر.
 */
export function getVouchersByInvoice(
  invoiceId: string,
): Promise<T.InvoiceVouchers> {
  return apiFetch<T.InvoiceVouchers>(
    `/vouchers/by-invoice/${encodeURIComponent(invoiceId)}`,
  );
}

/** POST /vouchers — ثبت سند حسابداری دستی متوازن (ADMIN/MANAGER). */
export function createManualVoucher(
  dto: T.CreateManualVoucherDto,
): Promise<T.VoucherRow> {
  return apiFetch<T.VoucherRow>("/vouchers", {
    method: "POST",
    body: dto,
  });
}

/** تراز آزمایشی ۴ و ۸ ستونی استاندارد ایران */
export function getTrialBalance(
  p: {
    from?: string;
    to?: string;
    includeZero?: boolean;
    includeCustomerDetails?: boolean;
  } = {},
): Promise<T.TrialBalanceReport> {
  return apiFetch<T.TrialBalanceReport>(`/vouchers/trial-balance?${reportQs(p)}`);
}

/** دفتر کل و معین به همراه مانده شناور */
export function getGeneralLedger(
  account: string,
  p: {
    from?: string;
    to?: string;
    customerId?: string;
  } = {},
): Promise<T.GeneralLedgerReport> {
  return apiFetch<T.GeneralLedgerReport>(
    `/vouchers/general-ledger/${encodeURIComponent(account)}?${reportQs(p)}`,
  );
}

/** ساختار و درخت کدینگ سه سطحی حسابداری */
export function getChartOfAccounts(): Promise<T.ChartOfAccountsResponse> {
  return apiFetch<T.ChartOfAccountsResponse>('/vouchers/chart-of-accounts');
}

// =====================================================
// مدیریت تولید، فرمول ساخت و سفارشات کارگاهی (Manufacturing)
// =====================================================

export function getWorkstations(): Promise<T.WorkstationRow[]> {
  return apiFetch<T.WorkstationRow[]>('/manufacturing/workstations');
}

export function createWorkstation(body: {
  code: string;
  name: string;
  hourlyRate?: number;
  capacityMinutesPerDay?: number;
  location?: string;
}): Promise<T.WorkstationRow> {
  return apiFetch<T.WorkstationRow>('/manufacturing/workstations', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function getBoms(
  p: { productId?: string; isActive?: boolean } = {},
): Promise<T.BillOfMaterialsRow[]> {
  return apiFetch<T.BillOfMaterialsRow[]>(`/manufacturing/boms?${reportQs(p)}`);
}

export function getBomById(id: string): Promise<T.BillOfMaterialsRow> {
  return apiFetch<T.BillOfMaterialsRow>(`/manufacturing/boms/${encodeURIComponent(id)}`);
}

export function createBom(body: {
  code: string;
  name: string;
  productId: string;
  quantity?: number;
  unit?: string;
  routingNote?: string;
  estimatedLaborCost?: number;
  estimatedOverheadCost?: number;
  items?: {
    materialId: string;
    quantity: number;
    unit?: string;
    scrapPercentage?: number;
    note?: string;
  }[];
  operations?: {
    workstationId: string;
    step: number;
    title: string;
    durationMinutes?: number;
    instructions?: string;
  }[];
}): Promise<T.BillOfMaterialsRow> {
  return apiFetch<T.BillOfMaterialsRow>('/manufacturing/boms', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function updateBom(
  id: string,
  body: {
    code?: string;
    name?: string;
    productId?: string;
    quantity?: number;
    unit?: string;
    routingNote?: string;
    estimatedLaborCost?: number;
    estimatedOverheadCost?: number;
    isActive?: boolean;
    items?: {
      materialId: string;
      quantity: number;
      unit?: string;
      scrapPercentage?: number;
      note?: string;
    }[];
  },
): Promise<T.BillOfMaterialsRow> {
  return apiFetch<T.BillOfMaterialsRow>(`/manufacturing/boms/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  });
}

export function deleteBom(id: string): Promise<{ success: boolean; message?: string }> {
  return apiFetch<{ success: boolean; message?: string }>(`/manufacturing/boms/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function getProductionOrders(
  p: { status?: T.ProductionOrderStatus; productId?: string } = {},
): Promise<T.ProductionOrderRow[]> {
  return apiFetch<T.ProductionOrderRow[]>(`/manufacturing/orders?${reportQs(p)}`);
}

export function getProductionOrderById(id: string): Promise<T.ProductionOrderRow> {
  return apiFetch<T.ProductionOrderRow>(`/manufacturing/orders/${encodeURIComponent(id)}`);
}

export function createProductionOrder(body: {
  code?: string;
  bomId: string;
  productId: string;
  targetQuantity: number;
  priority?: number;
  startDate?: string;
  dueDate?: string;
  warehouseId?: string;
  targetWarehouseId?: string;
  notes?: string;
}): Promise<T.ProductionOrderRow> {
  return apiFetch<T.ProductionOrderRow>('/manufacturing/orders', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function startProductionOrder(id: string): Promise<T.ProductionOrderRow> {
  return apiFetch<T.ProductionOrderRow>(
    `/manufacturing/orders/${encodeURIComponent(id)}/start`,
    { method: 'POST' },
  );
}

export function issueProductionMaterials(
  id: string,
  body: {
    issues: {
      materialId: string;
      quantity: number;
      locationId?: string;
      unitCost?: number;
    }[];
  },
): Promise<T.ProductionOrderRow> {
  return apiFetch<T.ProductionOrderRow>(
    `/manufacturing/orders/${encodeURIComponent(id)}/issue-materials`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
}

export function updateProductionOperation(
  id: string,
  opId: string,
  body: {
    status: 'PENDING' | 'IN_PROGRESS' | 'DONE';
    actualMinutes?: number;
    operatorName?: string;
  },
): Promise<T.ProductionOrderOperationRow> {
  return apiFetch<T.ProductionOrderOperationRow>(
    `/manufacturing/orders/${encodeURIComponent(id)}/operations/${encodeURIComponent(opId)}`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
}

export function recordProductionQualityCheck(
  id: string,
  body: {
    inspectorName?: string;
    passed: boolean;
    checklist?: Record<string, boolean>;
    defects?: string;
  },
): Promise<T.QualityCheckRow> {
  return apiFetch<T.QualityCheckRow>(
    `/manufacturing/orders/${encodeURIComponent(id)}/quality-check`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
}

export function completeProductionOrder(
  id: string,
  body: {
    completedQuantity: number;
    scrapQuantity?: number;
    targetLocationId?: string;
    laborCost?: number;
    overheadCost?: number;
  },
): Promise<T.ProductionOrderRow> {
  return apiFetch<T.ProductionOrderRow>(
    `/manufacturing/orders/${encodeURIComponent(id)}/complete`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
}

// =====================================================
// پرداخت به مشتری بستانکار (تسویه بستانکاری)
// =====================================================

/**
 * پرداخت وجه به مشتریِ بستانکار — پول واقعی می‌رود بیرون، اعتبارش مصرف می‌شود.
 * هیچ فاکتوری دست نمی‌خورد؛ فقط دفتر حساب مشتری.
 */
export function createPayout(body: {
  idempotencyKey?: string;
  customerId: string;
  amount: number;
  method: Exclude<T.PaymentMethod, "CREDIT">;
  /** اختیاری — تسویه نباید به تایپِ دلیل گره بخورد. */
  reason?: string;
  note?: string;
  /** فقط برای روشِ چک — مبلغِ روی کاغذ همان amount است. */
  cheque?: { number: string; bankName?: string; dueDate: string };
  /** پرداختِ آزاد — مبلغِ بیش از بستانکاری یا به مشتریِ بدون بستانکاری. */
  allowBeyondCredit?: boolean;
}): Promise<T.CustomerPayout> {
  return apiFetch<T.CustomerPayout>("/sales/payouts", { method: "POST", body });
}

export function getPayouts(
  p: { customerId?: string; page?: number; limit?: number } = {},
) {
  return apiFetch<{ data: T.CustomerPayout[]; meta: T.ReportMeta }>(
    `/sales/payouts?${reportQs(p)}`,
  );
}

// =====================================================
// پیش‌فاکتور
// =====================================================

export function createQuotation(body: {
  warehouseId: string;
  customerId?: string | null;
  /** نامِ آزادِ مشتری (تایپ مستقیم) — مثل محسن‌فاکتور، بدون ساخت مشتری. */
  customerName?: string;
  discount?: number;
  note?: string;
  validForMinutes: number;
  lines: {
    productId: string;
    locationId?: string;
    /** نامِ نمایشیِ قابل‌ویرایش — خالی یعنی نامِ خودِ کالا. */
    label?: string;
    quantity: number;
    unitPrice: number;
    /** تخفیف ردیف به ریال — سرور آن را از جمع ردیف کم می‌کند. */
    discount?: number;
  }[];
}): Promise<T.Quotation> {
  return apiFetch<T.Quotation>("/sales/quotations", { method: "POST", body });
}

export function getQuotations(
  p: {
    status?: string;
    customerId?: string;
    page?: number;
    limit?: number;
  } = {},
) {
  return apiFetch<{ data: T.Quotation[]; meta: T.ReportMeta }>(
    `/sales/quotations?${reportQs(p)}`,
  );
}

export function getQuotation(id: string): Promise<T.Quotation> {
  return apiFetch<T.Quotation>(`/sales/quotations/${encodeURIComponent(id)}`);
}

/**
 * ویرایش پیش‌فاکتور فعال — اقلام، قیمت‌ها و مشتری.
 * ردیف‌ها به‌صورت کامل فرستاده می‌شوند (ردیف‌های قدیمی حذف و دوباره ساخته می‌شوند).
 */
export function updateQuotation(
  id: string,
  body: {
    customerId?: string | null;
    /** نامِ آزادِ مشتری — undefined یعنی دست نخورده بماند. */
    customerName?: string;
    note?: string;
    discount?: number;
    validForMinutes?: number;
    lines: {
      productId: string;
      locationId?: string | null;
      /** نامِ نمایشیِ قابل‌ویرایش — خالی یعنی نامِ خودِ کالا. */
      label?: string;
      quantity: number;
      unitPrice: number;
      discount?: number;
    }[];
  },
): Promise<T.Quotation> {
  return apiFetch<T.Quotation>(`/sales/quotations/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body,
  });
}

/**
 * تبدیل پیش‌فاکتور به فاکتور.
 *
 * `payments` باید فرستاده شود. سرور آن را به createInvoice پاس می‌دهد و اگر
 * خالی برود فاکتور با `paidAmount = 0` ثبت می‌شود — یعنی هر تبدیل بی‌صدا یک
 * بدهیِ تمام‌مبلغ می‌سازد، حتی برای فروشی که نقد تسویه شده.
 */
export function convertQuotation(
  id: string,
  payments?: T.PaymentInput[],
  dueDate?: string,
): Promise<T.Invoice> {
  return apiFetch<T.Invoice>(
    `/sales/quotations/${encodeURIComponent(id)}/convert`,
    {
      method: "POST",
      body: { payments, dueDate },
    },
  );
}

export function extendQuotation(
  id: string,
  validForMinutes: number,
): Promise<T.Quotation> {
  return apiFetch<T.Quotation>(
    `/sales/quotations/${encodeURIComponent(id)}/extend`,
    {
      method: "POST",
      body: { validForMinutes },
    },
  );
}

export function cancelQuotation(id: string): Promise<T.Quotation> {
  return apiFetch<T.Quotation>(
    `/sales/quotations/${encodeURIComponent(id)}/cancel`,
    {
      method: "POST",
    },
  );
}

// =====================================================
// پیش‌فاکتور سفید (برگه‌ی قیمت)
//
// سطلی جدا از پیش‌فاکتور عادی: اقلامش متنِ آزاد هستند و کالای واقعی ندارند تا
// مدیر وصلشان کند. ساخت از گوشی (mobile) یا پنل (sales/blank-quotations).
// =====================================================

export function createBlankQuotation(body: {
  clientRequestId: string;
  customerName?: string;
  customerId?: string;
  note?: string;
  validForMinutes?: number;
  lines: { text: string; quantity: number; suggestedPrice?: number }[];
}): Promise<T.BlankQuotation> {
  return apiFetch<T.BlankQuotation>("/sales/blank-quotations", {
    method: "POST",
    body,
  });
}

export function getBlankQuotations(
  p: { status?: string; page?: number; limit?: number } = {},
) {
  return apiFetch<{ data: T.BlankQuotation[]; meta: T.ReportMeta }>(
    `/sales/blank-quotations?${reportQs(p)}`,
  );
}

export function getBlankQuotation(id: string): Promise<T.BlankQuotation> {
  return apiFetch<T.BlankQuotation>(
    `/sales/blank-quotations/${encodeURIComponent(id)}`,
  );
}

/** پیشنهادِ کالا برای ردیف‌های متنی — نیمه‌خودکار؛ تصمیم نهایی با مدیر است. */
export function getBlankQuotationSuggestions(
  id: string,
): Promise<T.BlankLineSuggestion[]> {
  return apiFetch<T.BlankLineSuggestion[]>(
    `/sales/blank-quotations/${encodeURIComponent(id)}/suggestions`,
  );
}

/**
 * ذخیرهٔ قیمت نهایی و (اختیاری) وصل‌کردن قلم به کالای واقعی.
 *
 * `productId: null` یعنی «وصل را بردار» و نیامدنش یعنی «دست نزن» — همان تفاوتی
 * که سرور بر اساسش تصمیم می‌گیرد.
 */
export function saveBlankPrices(
  id: string,
  body: {
    customerName?: string;
    /** اتصال نام به پرونده‌ی مشتری — null یعنی «وصل را بردار». */
    customerId?: string | null;
    note?: string;
    addLines?: { text: string; quantity: number; suggestedPrice?: number }[];
    removeLineIds?: string[];
    lines: {
      lineId: string;
      quantity?: number;
      finalPrice?: number;
      productId?: string | null;
      locationId?: string | null;
      text?: string;
    }[];
  },
): Promise<T.BlankQuotation> {
  return apiFetch<T.BlankQuotation>(
    `/sales/blank-quotations/${encodeURIComponent(id)}/prices`,
    { method: "POST", body },
  );
}

/** تبدیل به فاکتور واقعی — تنها جایی که موجودی کم می‌شود. */
export function convertBlankQuotation(
  id: string,
  payments?: T.PaymentInput[],
  dueDate?: string,
  customerId?: string,
): Promise<T.Invoice> {
  return apiFetch<T.Invoice>(
    `/sales/blank-quotations/${encodeURIComponent(id)}/convert`,
    { method: "POST", body: { payments, dueDate, customerId } },
  );
}

export function cancelBlankQuotation(id: string): Promise<T.BlankQuotation> {
  return apiFetch<T.BlankQuotation>(
    `/sales/blank-quotations/${encodeURIComponent(id)}/cancel`,
    { method: "POST" },
  );
}

// =====================================================
// صف چاپ لیبل + تنظیمات پیش‌فرض
// =====================================================

export function getPendingLabels(
  p: {
    onlyWithStock?: boolean;
    since?: string;
    page?: number;
    limit?: number;
  } = {},
) {
  return apiFetch<{ data: T.PendingLabelProduct[]; meta: T.ReportMeta }>(
    `/products/labels/pending?${reportQs(p)}`,
  );
}

export type ProductLabelPrintJob = {
  id: string;
  type: string;
  status: string;
  source: string | null;
  totalItems: number;
  printedItems: number;
  createdAt: string;
  createdBy: { id: string; fullName: string | null; username: string } | null;
  items: {
    id: string;
    copies: number;
    status: string;
    product: {
      id: string;
      name: string;
      sku: string;
      internalBarcode: string;
      labelPrintedAt: string | null;
    } | null;
    location: {
      id: string;
      code: string;
      name: string | null;
      path: string | null;
      warehouseId: string | null;
    } | null;
  }[];
};

export function getPrintJobs(p: { status?: string; type?: string } = {}) {
  const qs = new URLSearchParams();
  if (p.status) qs.set("status", p.status);
  if (p.type) qs.set("type", p.type);
  const q = qs.toString();
  return apiFetch<ProductLabelPrintJob[]>(`/print-jobs${q ? `?${q}` : ""}`);
}

export function confirmPrintJob(id: string) {
  return apiFetch<ProductLabelPrintJob>(`/print-jobs/${id}/confirm`, {
    method: "POST",
  });
}

export function cancelPrintJob(id: string) {
  return apiFetch<ProductLabelPrintJob>(`/print-jobs/${id}/cancel`, {
    method: "POST",
  });
}

export type LabelCoverageRow = {
  locationId: string;
  code: string;
  name: string | null;
  path: string | null;
  warehouseId: string | null;
  warehouseName: string | null;
  labeled: number;
  unlabeled: number;
  total: number;
};

export function getLabelCoverage(p: {
  warehouseId?: string;
  onlyWithStock?: boolean;
} = {}) {
  return apiFetch<{ data: LabelCoverageRow[] }>(
    `/products/labels/coverage?${reportQs(p)}`,
  );
}

export function getLabelsAtLocation(locationId: string) {
  return apiFetch<{
    location: {
      id: string;
      code: string;
      name: string | null;
      path: string | null;
      warehouseId: string | null;
      warehouse: { id: string; name: string } | null;
    };
    data: {
      productId: string;
      name: string;
      sku: string;
      brandName: string | null;
      quantity: number;
      labelPrintedAt: string | null;
      labeled: boolean;
    }[];
  }>(`/products/labels/at/${locationId}`);
}

/** خود موقعیت + زیرمجموعه‌ها برای چاپ کامل / انتخابی لیبل قفسه. */
export function getLocationLabelSubtree(locationId: string): Promise<
  Array<{
    id: string;
    name: string;
    code: string;
    path: string | null;
    typeName: string | null;
    shortNum: string;
    isRoot: boolean;
  }>
> {
  return apiFetch(`/labels/location/${encodeURIComponent(locationId)}/subtree`);
}

export function listLabelPrinters(): Promise<
  Array<{ name: string; isDefault: boolean }>
> {
  return apiFetch("/labels/printers");
}

export function printLocationLabelsDirect(body: {
  ids: string[];
  printerName?: string | null;
  printerHost?: string | null;
  printerPort?: number | null;
}): Promise<{ printed: number; requested: number }> {
  return apiFetch("/labels/location/print-direct", {
    method: "POST",
    body,
  });
}

export function printProductLabelsDirectApi(body: {
  productIds: string[];
  copies?: number;
  printerName?: string | null;
  printerHost?: string | null;
  printerPort?: number | null;
}): Promise<{ printed: number; requested: number }> {
  return apiFetch("/labels/product/print-direct", {
    method: "POST",
    body,
  });
}

export function getLabelSettings(): Promise<T.LabelSettings> {
  return apiFetch<T.LabelSettings>("/labels/settings");
}

export function updateLabelSettings(
  body: Partial<T.LabelSettings>,
): Promise<T.LabelSettings> {
  return apiFetch<T.LabelSettings>("/labels/settings", { method: "PUT", body });
}

// =====================================================
// جستجو و بررسی تصویر محصولات
// =====================================================

export type CandidateFilter =
  | "ALL"
  | "PENDING"
  | "HIGH_CONFIDENCE"
  | "MEDIUM_CONFIDENCE"
  | "LOW_CONFIDENCE"
  | "APPROVED"
  | "REJECTED"
  | "FAILED"
  | "NO_IMAGE_FOUND";

export interface ImageCandidate {
  id: string;
  status: string;
  confidenceScore: number;
  confidenceLevel: string;
  matchReason: string | null;
  sourceUrl: string;
  sourceDomain: string | null;
  searchQuery: string | null;
  localPath: string | null;
  processedPath: string | null;
  originalWidth: number | null;
  originalHeight: number | null;
  originalSize: number | null;
  processedWidth: number | null;
  processedHeight: number | null;
  processedSize: number | null;
  backgroundRemoved: boolean;
  rejectReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  product: {
    id: string;
    name: string;
    sku: string;
    partNumber: string | null;
    brand: string | null;
    vehicleModel: string | null;
    category: string | null;
  };
}

export interface ImageStats {
  totalProducts: number;
  productsWithoutImages: number;
  searchQueued: number;
  searchRunning: number;
  searchCompleted: number;
  searchFailed: number;
  candidatesPending: number;
  candidatesProcessing: number;
  candidatesApproved: number;
  candidatesRejected: number;
  candidatesFailed: number;
  highConfidence: number;
  mediumConfidence: number;
  lowConfidence: number;
  noConfidence: number;
  progress: number;
}

export function getImageCandidates(params: {
  page?: number;
  limit?: number;
  filter?: CandidateFilter;
  brandId?: string;
  categoryId?: string;
  search?: string;
  productId?: string;
}): Promise<{
  data: ImageCandidate[];
  meta: { total: number; page: number; lastPage: number };
}> {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.filter && params.filter !== "ALL") qs.set("filter", params.filter);
  if (params.brandId) qs.set("brandId", params.brandId);
  if (params.categoryId) qs.set("categoryId", params.categoryId);
  if (params.search) qs.set("search", params.search);
  if (params.productId) qs.set("productId", params.productId);
  return apiFetch(`/admin/product-images?${qs.toString()}`);
}

export function getImageStats(): Promise<ImageStats> {
  return apiFetch("/admin/product-images/stats");
}

export function getCandidate(
  id: string,
): Promise<ImageCandidate & { product: any }> {
  return apiFetch(`/admin/product-images/${encodeURIComponent(id)}`);
}

export function approveCandidate(id: string): Promise<{ assetId: string }> {
  return apiFetch(`/admin/product-images/${encodeURIComponent(id)}/approve`, {
    method: "POST",
  });
}

export function rejectCandidate(
  id: string,
  reason?: string,
): Promise<{ success: boolean }> {
  return apiFetch(`/admin/product-images/${encodeURIComponent(id)}/reject`, {
    method: "POST",
    body: { reason },
  });
}

export function searchAgain(
  id: string,
): Promise<{ queued: number; alreadyQueued: number }> {
  return apiFetch(
    `/admin/product-images/${encodeURIComponent(id)}/search-again`,
    {
      method: "POST",
    },
  );
}

export function startImageSearch(opts: {
  productIds?: string[];
  limit?: number;
  brandId?: string;
}): Promise<{ queued: number; alreadyQueued: number }> {
  return apiFetch("/admin/product-images/search", {
    method: "POST",
    body: opts,
  });
}

export function bulkApproveImages(
  candidateIds: string[],
): Promise<{ approved: number; skipped: number }> {
  return apiFetch("/admin/product-images/bulk-approve", {
    method: "POST",
    body: { candidateIds },
  });
}

export function bulkRejectImages(
  candidateIds: string[],
  reason?: string,
): Promise<{ rejected: number }> {
  return apiFetch("/admin/product-images/bulk-reject", {
    method: "POST",
    body: { candidateIds, reason },
  });
}

export type SiteReadyProduct = {
  id: string;
  name: string;
  sku: string;
  stock: number;
  hasImage: boolean;
  hasLabel: boolean;
  showOnline: boolean;
  ready: boolean;
  image: string | null;
  sitePath: string;
};

/** کالاهای آماده‌ی صفحهٔ سایت (عکس / لیبل / موجودی). */
export function listSiteReadyProducts(
  limit = 100,
): Promise<{ data: SiteReadyProduct[] }> {
  return apiFetch(`/admin/product-images/site-ready?limit=${limit}`);
}

/** عکس‌های دوربین اپ → عکس سایت با واترمارک و نام SEO. */
export function promoteInventoryPhotos(productId: string): Promise<{
  promoted: number;
  assetIds: string[];
  published: boolean;
}> {
  return apiFetch(
    `/admin/product-images/promote/${encodeURIComponent(productId)}`,
    { method: "POST" },
  );
}

/** روشن کردن showOnline وقتی عکس + لیبل + موجودی آماده است. */
export function publishProductSitePage(productId: string): Promise<{
  published: boolean;
  reason?: string;
  productId: string;
}> {
  return apiFetch(
    `/admin/product-images/publish/${encodeURIComponent(productId)}`,
    { method: "POST" },
  );
}

// =====================================================
// سفارش‌های آنلاین (فروشگاه اینترنتی) — صفِ تحویلِ پنل
// =====================================================

/** GET /online-orders — صفِ سفارش‌های سایت؛ اختیاراً فیلترِ وضعیت. */
export function listOnlineOrders(
  status?: T.OnlineOrderStatus,
): Promise<T.OnlineOrderSummary[]> {
  const suffix = status ? `?status=${encodeURIComponent(status)}` : "";
  return apiFetch<T.OnlineOrderSummary[]>(`/online-orders${suffix}`);
}

/** GET /online-orders/:id */
export function getOnlineOrder(id: string): Promise<T.OnlineOrderDetail> {
  return apiFetch<T.OnlineOrderDetail>(
    `/online-orders/${encodeURIComponent(id)}`,
  );
}

/**
 * POST /online-orders/:id/advance — یک مرحله جلو (آماده‌سازی → ارسال → تحویل).
 * جلوبردنِ یک سفارشِ تازه = «تأیید» برای برداشت است.
 */
export function advanceOnlineOrder(id: string): Promise<T.OnlineOrderDetail> {
  return apiFetch<T.OnlineOrderDetail>(
    `/online-orders/${encodeURIComponent(id)}/advance`,
    {
      method: "POST",
      body: {},
    },
  );
}

/** POST /online-orders/:id/cancel — لغو با دلیل (جنس نبود / مشتری پشیمان). */
export function cancelOnlineOrder(
  id: string,
  reason?: string,
): Promise<T.CancelOnlineOrderResult> {
  return apiFetch<T.CancelOnlineOrderResult>(
    `/online-orders/${encodeURIComponent(id)}/cancel`,
    { method: "POST", body: { reason } },
  );
}

// =====================================================
// توابع ارتباط با ماژول منابع انسانی (HR & Payroll API)
// =====================================================

export function getDepartments(): Promise<T.DepartmentRow[]> {
  return apiFetch<T.DepartmentRow[]>('/hr/departments');
}

export function createDepartment(body: {
  name: string;
  code: string;
  description?: string;
  managerName?: string;
}): Promise<T.DepartmentRow> {
  return apiFetch<T.DepartmentRow>('/hr/departments', {
    method: 'POST',
    body,
  });
}

export function getHrStats(): Promise<T.HrStatsRow> {
  return apiFetch<T.HrStatsRow>('/hr/stats');
}

export function getEmployees(params?: {
  departmentId?: string;
  search?: string;
  isActive?: boolean;
}): Promise<T.EmployeeRow[]> {
  const qs = params ? `?${reportQs(params as any)}` : '';
  return apiFetch<T.EmployeeRow[]>(`/hr/employees${qs}`);
}

export function getEmployeeById(id: string): Promise<T.EmployeeRow> {
  return apiFetch<T.EmployeeRow>(`/hr/employees/${encodeURIComponent(id)}`);
}

export function getAvailableEmployeeAccounts() {
  return apiFetch<{id: string; username: string; fullName: string | null}[]>('/hr/available-accounts');
}

// ───────── انواع احکام و قراردادهای پرسنلی (HR Ruling Types) ─────────

export function getHrRulingTypes(
  category?: "DECREE" | "CONTRACT",
): Promise<T.HrRulingTypeRow[]> {
  const qs = category ? `?category=${encodeURIComponent(category)}` : "";
  return apiFetch<T.HrRulingTypeRow[]>(`/hr/ruling-types${qs}`);
}

export function createHrRulingType(
  dto: T.CreateHrRulingTypeDto,
): Promise<T.HrRulingTypeRow> {
  return apiFetch<T.HrRulingTypeRow>("/hr/ruling-types", {
    method: "POST",
    body: dto,
  });
}

export function updateHrRulingType(
  id: string,
  dto: T.UpdateHrRulingTypeDto,
): Promise<T.HrRulingTypeRow> {
  return apiFetch<T.HrRulingTypeRow>(
    `/hr/ruling-types/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: dto,
    },
  );
}

export function deleteHrRulingType(
  id: string,
): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(
    `/hr/ruling-types/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

// ───────── استخدام، مدارک و حساب اپ (جریان پنجرهٔ استخدام) ─────────

export function getHrOnboardingCapabilities(): Promise<T.HrOnboardingCapabilities> {
  return apiFetch<T.HrOnboardingCapabilities>('/hr/onboarding/capabilities');
}

export interface HrOnboardingPayload {
  clientRequestId: string;
  employee: {
    personnelCode: string;
    firstName: string;
    lastName: string;
    nationalId: string;
    mobile: string;
    jobTitle: string;
    birthCertificate?: string;
    fatherName?: string;
    birthDate?: string;
    emergencyPhone?: string;
    bloodType?: string;
    gender?: string;
    militaryStatus?: string;
    address?: string;
    insuranceNumber?: string;
    bankAccount?: string;
    iban?: string;
    maritalStatus?: string;
    childrenCount?: number;
    departmentId?: string;
    notes?: string;
    hireDate?: string;
  };
  contract: {
    initialDailySalary: number;
    contractType?: string;
    startDate?: string;
    notes?: string;
  };
  account?: {
    mode: 'NONE' | 'LINK' | 'CREATE';
    userId?: string;
    username?: string;
    password?: string;
    role?: string;
  };
  documents?: Array<{
    clientDocId?: string;
    type: T.EmployeeDocumentType;
    title?: string;
    notes?: string;
    chequeNumber?: string;
    chequeAmount?: number;
    chequeCurrency?: 'RIAL' | 'TOMAN';
  }>;
}

export function onboardEmployee(body: HrOnboardingPayload): Promise<T.HrOnboardingResult> {
  return apiFetch<T.HrOnboardingResult>('/hr/onboarding', { method: 'POST', body });
}

export function getEmployeeDocuments(employeeId: string): Promise<T.EmployeeDocumentRow[]> {
  return apiFetch<T.EmployeeDocumentRow[]>(
    `/hr/employees/${encodeURIComponent(employeeId)}/documents`,
  );
}

export function createEmployeeDocument(
  employeeId: string,
  body: {
    type: T.EmployeeDocumentType;
    title?: string;
    notes?: string;
    chequeNumber?: string;
    chequeAmount?: number;
    chequeCurrency?: 'RIAL' | 'TOMAN';
  },
): Promise<T.EmployeeDocumentRow> {
  return apiFetch<T.EmployeeDocumentRow>(
    `/hr/employees/${encodeURIComponent(employeeId)}/documents`,
    { method: 'POST', body },
  );
}

export function uploadEmployeeDocumentPage(
  documentId: string,
  file: File,
  opts?: { pageNumber?: number; side?: 'FRONT' | 'BACK' | 'SINGLE' },
): Promise<{ page: T.EmployeeDocumentPageRow; deduped: boolean }> {
  const fd = new FormData();
  fd.append('file', file);
  if (opts?.pageNumber) fd.append('pageNumber', String(opts.pageNumber));
  if (opts?.side) fd.append('side', opts.side);
  return apiFetch<{ page: T.EmployeeDocumentPageRow; deduped: boolean }>(
    `/hr/documents/${encodeURIComponent(documentId)}/pages`,
    { method: 'POST', body: fd },
  );
}

export function replaceEmployeeDocumentPage(
  pageId: string,
  file: File,
): Promise<T.EmployeeDocumentPageRow> {
  const fd = new FormData();
  fd.append('file', file);
  return apiFetch<T.EmployeeDocumentPageRow>(
    `/hr/documents/pages/${encodeURIComponent(pageId)}`,
    { method: 'PUT', body: fd },
  );
}

export function deleteEmployeeDocumentPage(pageId: string): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>(
    `/hr/documents/pages/${encodeURIComponent(pageId)}`,
    { method: 'DELETE' },
  );
}

export function deleteEmployeeDocument(documentId: string): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>(`/hr/documents/${encodeURIComponent(documentId)}`, {
    method: 'DELETE',
  });
}

export function manageEmployeeAccount(
  employeeId: string,
  body: {
    mode: 'NONE' | 'LINK' | 'CREATE';
    userId?: string;
    username?: string;
    password?: string;
    role?: string;
  },
): Promise<T.HrOnboardingAccountResult> {
  return apiFetch<T.HrOnboardingAccountResult>(
    `/hr/employees/${encodeURIComponent(employeeId)}/account`,
    { method: 'POST', body },
  );
}

// فایل مدرک پرسنلی خصوصی است و مستقیم در <img> قابل گذاشتن نیست؛ با توکن
// fetch می‌شود و object-URL برمی‌گردد. کش فقط در حافظهٔ همین تب است.
const hrDocumentCache = new Map<string, string>();

export async function getHrDocumentBlobUrl(
  pageId: string,
  variant: 'thumb' | 'full' = 'thumb',
): Promise<string> {
  const key = `${pageId}:${variant}`;
  const cached = hrDocumentCache.get(key);
  if (cached) return cached;

  const token = useAuthStore.getState().token;
  const res = await fetch(
    `${apiUrl()}/hr/documents/pages/${encodeURIComponent(pageId)}/file?variant=${variant}`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    },
  );
  if (!res.ok) {
    const parsed = (await parseJson(res)) as ApiErrorBody | null;
    throw new ApiException(
      res.status,
      parsed ?? {
        error: `HTTP_${res.status}`,
        message: defaultStatusMessage(res.status),
      },
    );
  }
  const url = URL.createObjectURL(await res.blob());
  hrDocumentCache.set(key, url);
  return url;
}

/** دانلود فایل مدرک با همان توکن — بدون قرار دادن مسیر خصوصی در DOM. */
export async function downloadHrDocumentPage(pageId: string, fileName: string) {
  const token = useAuthStore.getState().token;
  const res = await fetch(
    `${apiUrl()}/hr/documents/pages/${encodeURIComponent(pageId)}/file?download=1`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    },
  );
  if (!res.ok) {
    const parsed = (await parseJson(res)) as ApiErrorBody | null;
    throw new ApiException(
      res.status,
      parsed ?? { error: `HTTP_${res.status}`, message: defaultStatusMessage(res.status) },
    );
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || 'document';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function getEmployeeWorkshop(id: string) {
  return apiFetch<{stations: {id:string; name:string}[]; events: {id:string; createdAt:string; fromStationCode:string; toStationCode:string; status:string; defectReason:string|null; defectNotes:string|null; photoUrl:string|null; part:{partName:string}|null; productionOrder:{code:string}}[]}>(`/hr/employees/${encodeURIComponent(id)}/workshop`);
}

export function createEmployee(body: {
  userId?: string;
  personnelCode: string;
  firstName: string;
  lastName: string;
  nationalId: string;
  mobile: string;
  jobTitle: string;
  departmentId?: string;
  maritalStatus?: string;
  childrenCount?: number;
  emergencyPhone?: string;
  bloodType?: string;
  gender?: string;
  militaryStatus?: string;
  address?: string;
  insuranceNumber?: string;
  bankAccount?: string;
  iban?: string;
  birthDate?: string;
  fatherName?: string;
  birthCertificate?: string;
  hireDate?: string;
  notes?: string;
}): Promise<T.EmployeeRow> {
  return apiFetch<T.EmployeeRow>('/hr/employees', {
    method: 'POST',
    body,
  });
}

export function updateEmployee(
  id: string,
  body: Partial<T.EmployeeRow>,
): Promise<T.EmployeeRow> {
  return apiFetch<T.EmployeeRow>(`/hr/employees/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  });
}

export function deleteEmployee(id: string): Promise<{ id: string; isActive?: boolean }> {
  return apiFetch<{ id: string; isActive?: boolean }>(`/hr/employees/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function uploadEmployeeAvatar(
  employeeId: string,
  file: File,
): Promise<{ id: string; avatarAssetId: string }> {
  const fd = new FormData();
  fd.append('file', file);
  return apiFetch<{ id: string; avatarAssetId: string }>(
    `/hr/employees/${encodeURIComponent(employeeId)}/avatar`,
    {
      method: 'POST',
      body: fd,
    },
  );
}

export function deleteEmployeeAvatar(
  employeeId: string,
): Promise<{ id: string; avatarAssetId: null }> {
  return apiFetch<{ id: string; avatarAssetId: null }>(
    `/hr/employees/${encodeURIComponent(employeeId)}/avatar`,
    {
      method: 'DELETE',
    },
  );
}

export function getContracts(params?: {
  employeeId?: string;
  isActive?: boolean;
}): Promise<T.EmployeeContractRow[]> {
  const qs = params ? `?${reportQs(params as any)}` : '';
  return apiFetch<T.EmployeeContractRow[]>(`/hr/contracts${qs}`);
}

export function getContractById(id: string): Promise<T.EmployeeContractRow> {
  return apiFetch<T.EmployeeContractRow>(`/hr/contracts/${encodeURIComponent(id)}`);
}

export function createContract(body: {
  contractNumber: string;
  employeeId: string;
  contractType?: string;
  decreeType?: string;
  decreeTitle?: string;
  startDate: string;
  endDate?: string;
  issueDate?: string;
  baseDailySalary: number;
  baseMonthlySalary: number;
  housingAllowance?: number;
  groceryAllowance?: number;
  childAllowancePerChild?: number;
  maritalAllowance?: number;
  seniorityAllowance?: number;
  responsibilityAllowance?: number;
  specialAllowance?: number;
  educationDegree?: string;
  notes?: string;
}): Promise<T.EmployeeContractRow> {
  return apiFetch<T.EmployeeContractRow>('/hr/contracts', {
    method: 'POST',
    body,
  });
}

export function updateContract(
  id: string,
  body: Partial<T.EmployeeContractRow>,
): Promise<T.EmployeeContractRow> {
  return apiFetch<T.EmployeeContractRow>(`/hr/contracts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  });
}

export function deleteContract(id: string): Promise<{ id: string }> {
  return apiFetch<{ id: string }>(`/hr/contracts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function updateDepartment(
  id: string,
  body: { name?: string; code?: string; description?: string; managerName?: string },
): Promise<T.DepartmentRow> {
  return apiFetch<T.DepartmentRow>(`/hr/departments/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  });
}

export function getPayrollPeriods(): Promise<T.PayrollPeriodRow[]> {
  return apiFetch<T.PayrollPeriodRow[]>('/hr/payroll-periods');
}

export function createPayrollPeriod(body: {
  year: number;
  month: number;
  title?: string;
}): Promise<T.PayrollPeriodRow> {
  return apiFetch<T.PayrollPeriodRow>('/hr/payroll-periods', {
    method: 'POST',
    body,
  });
}

export function getPayrollSlips(periodId: string): Promise<T.PayrollSlipRow[]> {
  return apiFetch<T.PayrollSlipRow[]>(`/hr/payroll-periods/${encodeURIComponent(periodId)}/slips`);
}

export function getPayrollSlip(id: string): Promise<T.PayrollSlipRow> {
  return apiFetch<T.PayrollSlipRow>(`/hr/payroll-slips/${encodeURIComponent(id)}`);
}

export function reverseSalaryPayment(id: string, voucherId: string, reason: string) {
  return apiFetch<{ reversalId: string; replay: boolean }>(
    `/hr/payroll-slips/${encodeURIComponent(id)}/reverse-payment`,
    { method: "POST", body: { voucherId, reason } },
  );
}

export function updatePayrollSlip(
  id: string,
  body: {
    expectedUpdatedAt?: string;
    treasuryAccountId?: string;
    workingDays?: number;
    overtimeHours?: number;
    holidayHours?: number;
    nightShiftHours?: number;
    bonusAndPerks?: number;
    missionAllowance?: number;
    delayHours?: number;
    leaveDays?: number;
    absenceDays?: number;
    loanDeductions?: number;
    otherDeductions?: number;
    status?: string;
    paymentReference?: string;
  },
): Promise<T.PayrollSlipRow> {
  return apiFetch<T.PayrollSlipRow>(`/hr/payroll-slips/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  });
}

export function calculatePayrollSlip(body: {
  holidayHours?: number;
  nightShiftHours?: number;
  missionAllowance?: number;
  bonusAndPerks?: number;
  periodId: string;
  employeeId: string;
  workingDays?: number;
  overtimeHours?: number;
  delayHours?: number;
  leaveDays?: number;
  absenceDays?: number;
  loanDeductions?: number;
  otherDeductions?: number;
}): Promise<T.PayrollSlipRow> {
  return apiFetch<T.PayrollSlipRow>('/hr/payroll-slips/calculate', {
    method: 'POST',
    body,
  });
}

export function batchCalculatePayrollSlips(body: {
  periodId: string;
  defaultWorkingDays?: number;
}): Promise<{ message: string; count: number; skipped?: number }> {
  return apiFetch<{ message: string; count: number; skipped?: number }>('/hr/payroll-slips/batch', {
    method: 'POST',
    body,
  });
}

export function getTaminDiskette(periodId: string): Promise<T.TaminDisketteResult> {
  return apiFetch<T.TaminDisketteResult>(`/hr/payroll-periods/${encodeURIComponent(periodId)}/tamin-diskette`);
}

export function getPayaPaymentFile(periodId: string, repeatAfter?: string): Promise<T.PayaPaymentFileResult> {
  const query = repeatAfter ? `?repeatAfter=${encodeURIComponent(repeatAfter)}` : "";
  return apiFetch<T.PayaPaymentFileResult>(`/hr/payroll-periods/${encodeURIComponent(periodId)}/paya-file${query}`);
}

// =====================================================
// توابع ارتباط با ماژول خدمات پس از فروش و تعمیرگاه (Repairs API)
// =====================================================

export function getRepairOrders(params?: {
  status?: string;
  search?: string;
  customerId?: string;
  technicianId?: string;
}): Promise<T.RepairOrderRow[]> {
  const qs = params ? `?${reportQs(params as any)}` : '';
  return apiFetch<T.RepairOrderRow[]>(`/repairs${qs}`);
}

export function getRepairOrderById(id: string): Promise<T.RepairOrderRow> {
  return apiFetch<T.RepairOrderRow>(`/repairs/${encodeURIComponent(id)}`);
}

export function createRepairOrder(body: {
  customerId: string;
  technicianId?: string;
  deviceType: string;
  brandAndModel: string;
  serialNumber?: string;
  accessories?: string;
  customerProblem: string;
  isUnderWarranty?: boolean;
  laborCost?: number;
  depositPaid?: number;
  notes?: string;
}): Promise<T.RepairOrderRow> {
  return apiFetch<T.RepairOrderRow>('/repairs', {
    method: 'POST',
    body,
  });
}

export function updateRepairStatus(
  id: string,
  body: {
    status: string;
    technicalReport?: string;
    laborCost?: number;
    notes?: string;
  },
): Promise<T.RepairOrderRow> {
  return apiFetch<T.RepairOrderRow>(`/repairs/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body,
  });
}

export function addRepairItem(
  id: string,
  body: {
    productId: string;
    quantity: number;
    unitPrice: number;
    hasOldPart?: boolean;
  },
): Promise<T.RepairOrderRow> {
  return apiFetch<T.RepairOrderRow>(`/repairs/${encodeURIComponent(id)}/items`, {
    method: 'POST',
    body,
  });
}

export function removeRepairItem(
  id: string,
  itemId: string,
): Promise<T.RepairOrderRow> {
  return apiFetch<T.RepairOrderRow>(
    `/repairs/${encodeURIComponent(id)}/items/${encodeURIComponent(itemId)}`,
    {
      method: 'DELETE',
    },
  );
}

export function settleRepairOrder(
  id: string,
  body: {
    depositPaid?: number;
    discountAmount?: number;
    notes?: string;
  },
): Promise<T.RepairOrderRow> {
  return apiFetch<T.RepairOrderRow>(`/repairs/${encodeURIComponent(id)}/settle`, {
    method: 'PATCH',
    body,
  });
}

// =====================================================
// توابع یکپارچه‌سازی، وب‌هوک‌ها و هوش تجاری (Integrations & BI API)
// =====================================================

export function getIntegrations(): Promise<T.IntegrationConfigRow[]> {
  return apiFetch<T.IntegrationConfigRow[]>('/integrations');
}

export function saveIntegration(body: {
  type: string;
  name: string;
  apiUrl: string;
  apiKey?: string;
  apiSecret?: string;
  syncInventory?: boolean;
  syncPrices?: boolean;
  autoCreateInvoice?: boolean;
  isActive?: boolean;
}): Promise<T.IntegrationConfigRow> {
  return apiFetch<T.IntegrationConfigRow>('/integrations', {
    method: 'POST',
    body,
  });
}

export function syncWooCommerce(id: string): Promise<{
  syncedProductsCount: number;
  syncedAt: string;
  status: string;
  message: string;
}> {
  return apiFetch(`/integrations/${encodeURIComponent(id)}/sync`, {
    method: 'POST',
    body: {},
  });
}

export function getWebhooks(): Promise<T.WebhookEndpointRow[]> {
  return apiFetch<T.WebhookEndpointRow[]>('/integrations/webhooks');
}

export function createWebhook(body: {
  name: string;
  targetUrl: string;
  secret: string;
  events: string[];
}): Promise<T.WebhookEndpointRow> {
  return apiFetch<T.WebhookEndpointRow>('/integrations/webhooks', {
    method: 'POST',
    body,
  });
}

export function getWebhookLogs(endpointId?: string): Promise<T.WebhookLogRow[]> {
  const qs = endpointId ? `?endpointId=${encodeURIComponent(endpointId)}` : '';
  return apiFetch<T.WebhookLogRow[]>(`/integrations/webhooks/logs${qs}`);
}

export function triggerWebhookTest(body: {
  endpointId: string;
  event: string;
  payload?: any;
}): Promise<any> {
  return apiFetch('/integrations/webhooks/test', {
    method: 'POST',
    body,
  });
}

export function getBiExecutiveMetrics(params?: {
  startDate?: string;
  endDate?: string;
}): Promise<T.BiExecutiveMetrics> {
  const qs = new URLSearchParams();
  if (params?.startDate) qs.set('startDate', params.startDate);
  if (params?.endDate) qs.set('endDate', params.endDate);
  const query = qs.toString();
  return apiFetch<T.BiExecutiveMetrics>(`/integrations/bi/metrics${query ? `?${query}` : ''}`);
}

// =====================================================
// توابع صنایع چوب، ام‌دی‌اف و خط تولید کارگاهی (Wood Industry & Shop-Floor)
// =====================================================

export function getCuttingList(orderId: string): Promise<T.CuttingListItemRow[]> {
  return apiFetch<T.CuttingListItemRow[]>(`/wood-industry/orders/${encodeURIComponent(orderId)}/cutting-list`);
}

export function getDesignTemplates(filter: { family?: string; style?: string; q?: string } = {}): Promise<T.DesignTemplateRow[]> {
  const qs = new URLSearchParams();
  if (filter.family) qs.set('family', filter.family);
  if (filter.style) qs.set('style', filter.style);
  if (filter.q) qs.set('q', filter.q);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch<T.DesignTemplateRow[]>(`/design-library/templates${suffix}`);
}

export function saveDesignTemplate(body: {
  code: string;
  baseCode?: string;
  nameFa: string;
  family: string;
  style: string;
  version?: string;
  category?: string;
  description?: string;
  productTypes?: string[];
  tags?: string[];
  params: Record<string, unknown>;
  defaults: Record<string, unknown>;
  spec?: Record<string, unknown>;
  sourceKind?: string;
  sourceLabel?: string;
  sourceUrl?: string;
  license?: string;
  attribution?: string;
}): Promise<T.DesignTemplateRow> {
  return apiFetch<T.DesignTemplateRow>('/design-library/templates', {
    method: 'POST',
    body,
  });
}

export function updateDesignTemplate(
  id: string,
  body: {
    nameFa?: string;
    version?: string;
    params?: Record<string, unknown>;
    defaults?: Record<string, unknown>;
    spec?: Record<string, unknown>;
    isActive?: boolean;
  },
): Promise<T.DesignTemplateRow> {
  return apiFetch<T.DesignTemplateRow>(`/design-library/templates/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  });
}

export function archiveDesignTemplate(id: string): Promise<T.DesignTemplateRow> {
  return apiFetch<T.DesignTemplateRow>(`/design-library/templates/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function addCuttingItem(body: {
  productionOrderId: string;
  partName: string;
  materialType: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm?: number;
  quantity?: number;
  grainDirection?: string;
  edgeL1?: string;
  edgeL2?: string;
  edgeW1?: string;
  edgeW2?: string;
  notes?: string;
}): Promise<T.CuttingListItemRow> {
  return apiFetch<T.CuttingListItemRow>('/wood-industry/cutting-list', {
    method: 'POST',
    body,
  });
}

export function getWoodProfiles(orderId: string): Promise<T.WoodOrderProfileRow[]> {
  return apiFetch<T.WoodOrderProfileRow[]>(`/wood-industry/orders/${encodeURIComponent(orderId)}/profiles`);
}

export function addWoodProfile(body: {
  productionOrderId: string;
  itemType: string;
  title: string;
  dimensions: string;
  quantity?: number;
  unit?: string;
  supplierName?: string;
  notes?: string;
}): Promise<T.WoodOrderProfileRow> {
  return apiFetch<T.WoodOrderProfileRow>('/wood-industry/profiles', {
    method: 'POST',
    body,
  });
}

export function processShopFloorScan(
  body: {
    barcode: string;
    stationCode: string;
    operatorName?: string;
  },
  options?: {
    sessionBinding?: WorkshopScanSessionBinding;
  },
): Promise<{
  type: string;
  message: string;
  part?: any;
  pieceIndex?: number | null;
  pieceBarcode?: string | null;
  profile?: any;
  order?: any;
  orderCode?: string;
  isSuccess: boolean;
}> {
  if (options?.sessionBinding) {
    const authState = useAuthStore.getState();
    const kioskState = useKioskOperatorStore.getState();
    const verification = verifyWorkshopScanSessionBinding({
      binding: options.sessionBinding,
      authState,
      kioskState,
    });
    if (!verification.ok) {
      if (verification.shouldMarkExpired) {
        kioskState.markExpired(authState.user?.id ?? null);
      }
      return Promise.reject(
        new ScanClientPreconditionError(
          verification.code,
          verification.message,
          verification.code === "OPERATOR_TOKEN_EXPIRED" ? 401 : undefined,
        ),
      );
    }
  }
  return apiFetch('/wood-industry/scan', {
    method: 'POST',
    body,
  });
}

export function getRecentScanLogs(limit = 20): Promise<T.ProductionScanLogRow[]> {
  return apiFetch<T.ProductionScanLogRow[]>(`/wood-industry/scans/recent?limit=${limit}`);
}

export function getComprehensiveProductionMatrix(): Promise<T.ProductionMatrixRow[]> {
  return apiFetch<T.ProductionMatrixRow[]>('/wood-industry/matrix-report');
}

// ───────────────────────── ایستگاه‌های کاری سفارشی، صف و روتینگ کارگاه ─────────────────────────
export function getWoodWorkstations(): Promise<T.WorkstationRow[]> {
  return apiFetch<T.WorkstationRow[]>('/wood-industry/workstations');
}

export function createWoodWorkstation(body: T.CreateWorkstationDto): Promise<T.WorkstationRow> {
  return apiFetch<T.WorkstationRow>('/wood-industry/workstations', {
    method: 'POST',
    body,
  });
}

export function updateWoodWorkstation(id: string, body: T.UpdateWorkstationDto): Promise<T.WorkstationRow> {
  return apiFetch<T.WorkstationRow>(`/wood-industry/workstations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  });
}

export function deleteWoodWorkstation(id: string): Promise<{ success: boolean; message: string }> {
  return apiFetch<{ success: boolean; message: string }>(`/wood-industry/workstations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function saveWorkstationTeam(
  stationCode: string,
  teamMembers: T.WorkstationTeamMember[],
): Promise<T.WorkstationRow> {
  return apiFetch<T.WorkstationRow>(
    `/wood-industry/workstations/${encodeURIComponent(stationCode)}/team`,
    {
      method: 'PUT',
      body: { teamMembers },
    },
  );
}

// ───────────────────────── مشارکت همکاران در ایستگاه‌ها (Collaborator Tracking) ─────────────────────────
export function listCollaborationOperators(): Promise<T.CollaborationOperator[]> {
  return apiFetch<T.CollaborationOperator[]>('/wood-industry/collaborations/operators');
}

export function listOrderCollaborators(
  orderId: string,
  stationCode?: string,
): Promise<T.StationCollaboratorRow[]> {
  const qs = new URLSearchParams({ orderId });
  if (stationCode) qs.set('stationCode', stationCode);
  return apiFetch<T.StationCollaboratorRow[]>(`/wood-industry/collaborations?${qs.toString()}`);
}

export function joinOrderCollaboration(
  body: T.JoinCollaborationDto,
): Promise<{
  order?: { id: string; code: string; status?: string; projectTitle?: string | null; customerName?: string | null };
  stationCode: string;
  collaborators: T.StationCollaboratorRow[];
}> {
  return apiFetch('/wood-industry/collaborations/join', {
    method: 'POST',
    body,
  });
}

export function finishOrderCollaboration(
  id: string,
  body: T.FinishCollaborationDto = {},
): Promise<{
  finished: T.StationCollaboratorRow;
  collaborators: T.StationCollaboratorRow[];
}> {
  return apiFetch(`/wood-industry/collaborations/${encodeURIComponent(id)}/finish`, {
    method: 'POST',
    body,
  });
}

export function updateCollaborationShares(
  body: T.UpdateCollaborationSharesDto,
): Promise<T.StationCollaboratorRow[]> {
  return apiFetch<T.StationCollaboratorRow[]>('/wood-industry/collaborations/shares', {
    method: 'PATCH',
    body,
  });
}

export function applyStationTeamToOrder(
  productionOrderId: string,
  stationCode: string,
): Promise<T.ApplyStationTeamResponse> {
  return apiFetch<T.ApplyStationTeamResponse>('/wood-industry/collaborations/apply-station-team', {
    method: 'POST',
    body: { productionOrderId, stationCode },
  });
}

export function updateOrderCustomRoute(orderId: string, body: T.UpdateOrderRouteDto): Promise<T.ProductionOrderRow> {
  return apiFetch<T.ProductionOrderRow>(`/wood-industry/orders/${encodeURIComponent(orderId)}/custom-route`, {
    method: 'PATCH',
    body,
  });
}

export function processStationHandover(body: T.StationHandoverDto): Promise<{ success: boolean; message: string; log: T.StationHandoverLogRow; nextStage: string | null; isCompleted: boolean }> {
  return apiFetch('/wood-industry/handover', {
    method: 'POST',
    body,
  });
}

export function getStationBatchReview(
  orderId: string,
  stationCode: string,
): Promise<{ review: T.StationIncomingReviewState | null }> {
  return apiFetch<{ review: T.StationIncomingReviewState | null }>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/station-batch-review?stationCode=${encodeURIComponent(stationCode)}`,
  );
}

export function submitStationBatchReview(
  orderId: string,
  body: T.StationBatchReviewDto,
): Promise<T.StationBatchReviewResult> {
  return apiFetch<T.StationBatchReviewResult>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/station-batch-review`,
    {
      method: 'POST',
      body,
    },
  );
}

export type PieceLabelResult = {
  success: boolean;
  message: string;
  action: 'ISSUE' | 'REPRINT';
  pieceIndex: number;
  piecePrintCount: number;
  rowPrintCount: number;
  part: T.CuttingListItemRow;
  printData: {
    barcode: string;
    partName: string;
    orderCode: string;
    dimensions: string;
    edges: string;
    pieceIndex?: number;
    piecePrintCount?: number;
    rowPrintCount?: number;
    printCount: number;
    reprintReason: string;
    unitName?: string | null;
    leafSide?: string | null;
    installPosition?: string | null;
    templateCode?: string | null;
    templateVersion?: string | null;
  };
  orderCode?: string;
  customerName?: string | null;
};

export function reprintPartBarcode(partId: string, body: T.ReprintPartBarcodeDto): Promise<PieceLabelResult> {
  return apiFetch(`/wood-industry/parts/${encodeURIComponent(partId)}/reprint-barcode`, {
    method: 'POST',
    body,
  });
}

export type PartLabelPiece = {
  pieceIndex: number;
  barcode: string;
  issueCount: number;
  reprintCount: number;
  totalCount: number;
  lastPrintedAt: string | null;
};

export type PartLabelsResponse = {
  part: {
    id: string;
    barcode: string;
    partName: string;
    quantity: number;
    printCount: number;
    productionOrderId?: string;
    orderCode?: string;
  };
  pieces: PartLabelPiece[];
  logs: T.PartBarcodePrintLogRow[];
};

export function getPartLabels(partId: string): Promise<PartLabelsResponse> {
  return apiFetch<PartLabelsResponse>(`/wood-industry/parts/${encodeURIComponent(partId)}/labels`);
}

export function issuePartLabel(
  partId: string,
  body: T.IssuePieceLabelDto,
): Promise<PieceLabelResult> {
  return apiFetch<PieceLabelResult>(`/wood-industry/parts/${encodeURIComponent(partId)}/labels`, {
    method: 'POST',
    body,
  });
}

export type OperatorWorkSessionRow = {
  id: string;
  requestId: string;
  productionOrderId?: string | null;
  partId?: string | null;
  stationCode: string;
  operatorUserId?: string | null;
  operatorName: string;
  status: 'ACTIVE' | 'CLOSED';
  startedAt: string;
  endedAt?: string | null;
  durationMinutes?: number | null;
  notes?: string | null;
  productionOrder?: { id: string; code: string; projectTitle?: string | null } | null;
  part?: { id: string; partName: string; barcode: string } | null;
};

export function startWorkSession(body: {
  requestId: string;
  productionOrderId?: string;
  partId?: string;
  stationCode: string;
  notes?: string;
}): Promise<OperatorWorkSessionRow> {
  return apiFetch<OperatorWorkSessionRow>('/wood-industry/work-sessions', {
    method: 'POST',
    body,
  });
}

export function finishWorkSession(id: string): Promise<OperatorWorkSessionRow> {
  return apiFetch<OperatorWorkSessionRow>(`/wood-industry/work-sessions/${encodeURIComponent(id)}/finish`, {
    method: 'POST',
  });
}

export function getActiveWorkSessions(orderId?: string): Promise<OperatorWorkSessionRow[]> {
  const qs = orderId ? `?orderId=${encodeURIComponent(orderId)}` : '';
  return apiFetch<OperatorWorkSessionRow[]>(`/wood-industry/work-sessions/active${qs}`);
}

export type WorkshopReportDrilldown = {
  order: {
    id: string;
    code: string;
    projectTitle?: string | null;
    customerName?: string | null;
    customerType?: string | null;
    actualMinutes: number;
    estimatedMinutes: number;
    currentStage?: string | null;
    status: string;
    cuttingListItems: Array<{
      id: string;
      partName: string;
      barcode: string;
      quantity: number;
      printCount: number;
      lastPrintedAt?: string | null;
      currentStationCode?: string | null;
      status: string;
    }>;
  };
  labels: Array<{
    partId: string;
    pieceIndex: number;
    barcode: string;
    action: 'ISSUE' | 'REPRINT';
    reason: string;
    printedBy: string;
    printedAt: string;
    part: {
      productionOrderId: string;
      partName: string;
      barcode: string;
      quantity: number;
    };
  }>;
  sessions: OperatorWorkSessionRow[];
  handovers: Array<{
    id: string;
    partId?: string | null;
    pieceIndex?: number | null;
    fromStationCode: string;
    toStationCode: string;
    operatorName: string;
    status: string;
    disposition?: string | null;
    defectReason?: string | null;
    createdAt: string;
  }>;
  totals: {
    labelCount: number;
    labelIssueCount: number;
    labelReprintCount: number;
    labelPieceCount: number;
    lastLabelAt: string | null;
    workSessionCount: number;
    activeWorkSessions: number;
    workMinutes: number;
  };
};

export function getWorkshopReportOrder(orderId: string): Promise<WorkshopReportDrilldown> {
  return apiFetch<WorkshopReportDrilldown>(`/wood-industry/management-report/orders/${encodeURIComponent(orderId)}`);
}

export function getStationQueue(code: string, requestedOrder?: string): Promise<T.StationQueueResponse> {
  return apiFetch<T.StationQueueResponse>(`/wood-industry/stations/${encodeURIComponent(code)}/queue${requestedOrder ? `?order=${encodeURIComponent(requestedOrder)}` : ""}`);
}

export function getStationHistory(
  code: string,
  params?: T.StationHistoryQueryParams,
): Promise<T.StationHistoryResponse> {
  const qs = new URLSearchParams();
  if (params?.q?.trim()) qs.set("q", params.q.trim());
  if (params?.orderId?.trim()) qs.set("orderId", params.orderId.trim());
  if (params?.status && params.status !== "ALL") qs.set("status", params.status);
  if (params?.from?.trim()) qs.set("from", params.from.trim());
  if (params?.to?.trim()) qs.set("to", params.to.trim());
  if (params?.limit) qs.set("limit", String(params.limit));
  const queryStr = qs.toString();
  return apiFetch<T.StationHistoryResponse>(
    `/wood-industry/stations/${encodeURIComponent(code)}/history${queryStr ? `?${queryStr}` : ""}`,
  );
}

export function getShopfloorMatrix(): Promise<T.ShopfloorMatrixResponse> {
  return apiFetch<T.ShopfloorMatrixResponse>('/wood-industry/shopfloor-matrix');
}

export function getInstallationOrders(customerId?: string | Record<string, any>): Promise<T.InstallationOrderRow[]> {
  const cid = typeof customerId === 'string' ? customerId : undefined;
  const qs = cid ? `?customerId=${encodeURIComponent(cid)}` : '';
  return apiFetch<T.InstallationOrderRow[]>(`/wood-industry/installations${qs}`);
}

export function createInstallationOrder(body: {
  productionOrderId?: string;
  customerId?: string;
  projectAddress: string;
  customerName: string;
  contactPhone: string;
  driverName?: string;
  installerLead?: string;
  scheduledDate: string;
}): Promise<T.InstallationOrderRow> {
  return apiFetch<T.InstallationOrderRow>('/wood-industry/installations', {
    method: 'POST',
    body,
  });
}

export function updateInstallationStatus(
  id: string,
  body: T.UpdateInstallationStatusDto,
): Promise<T.InstallationOrderRow> {
  return apiFetch<T.InstallationOrderRow>(`/wood-industry/installations/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body,
  });
}

export function createWoodProductionOrder(
  body: T.CreateWoodOrderDto,
): Promise<T.ProductionOrderRow> {
  return apiFetch<T.ProductionOrderRow>('/wood-industry/orders', {
    method: 'POST',
    body,
  });
}

export function advanceOrderStage(
  orderId: string,
  body: T.AdvanceStageDto,
): Promise<any> {
  return apiFetch<any>(`/wood-industry/orders/${encodeURIComponent(orderId)}/advance-stage`, {
    method: 'POST',
    body,
  });
}

export function checkFormulaStock(id: string, quantity: number, warehouseId?: string) {
  const effectiveWarehouseId =
    warehouseId && warehouseId !== "ALL" ? warehouseId : undefined;
  return apiFetch<Omit<T.MaterialsFeasibilityResult, 'orderCode' | 'productionOrderId'>>(
    `/wood-industry/formulas/${encodeURIComponent(id)}/stock?${reportQs({ quantity, warehouseId: effectiveWarehouseId })}`,
  );
}

export interface WoodMaterialStockCheckItem {
  productId?: string;
  materialName?: string;
  name?: string;
  thicknessMm?: number;
  requiredQty?: number;
  quantity?: number;
  unit?: string;
}

export interface WoodMaterialStockCheckResult {
  hasShortage: boolean;
  feasibilityStatus?: "READY_FOR_PRODUCTION" | "REQUIRES_PURCHASE" | "PENDING_SPECIFICATIONS";
  warehouseScope?: string;
  materials: Array<{
    productId?: string | null;
    materialName: string;
    unit: string;
    requiredQty: number;
    stockQty: number;
    shortageQty: number;
    status: "OK" | "AVAILABLE" | "SHORTAGE" | "UNMAPPED" | "UNMATCHED";
    warehouses?: Array<{
      warehouseId?: string;
      warehouseName: string;
      qty?: number;
      stockQty?: number;
    }>;
  }>;
}

export function checkWoodMaterialsStock(payload: {
  materials: WoodMaterialStockCheckItem[];
  warehouseId?: string;
  targetQuantity?: number;
}): Promise<WoodMaterialStockCheckResult> {
  const effectiveWarehouseId =
    payload.warehouseId && payload.warehouseId !== "ALL"
      ? payload.warehouseId
      : undefined;
  const materials = (payload.materials ?? [])
    .map((m) => {
      const name = String(m.materialName || m.name || "").trim();
      const qty = Number(m.requiredQty ?? m.quantity);
      const thickness = Number(m.thicknessMm);
      return {
        name,
        quantity: Number.isFinite(qty) && qty >= 0 ? qty : 1,
        ...(m.productId ? { productId: m.productId } : {}),
        ...(m.unit ? { unit: m.unit } : {}),
        ...(Number.isFinite(thickness) && thickness > 0 ? { thicknessMm: thickness } : {}),
      };
    })
    .filter((m) => m.name.length > 0);
  return apiFetch<WoodMaterialStockCheckResult>("/wood-industry/stock/check-materials", {
    method: "POST",
    body: {
      materials,
      ...(effectiveWarehouseId ? { warehouseId: effectiveWarehouseId } : {}),
    },
  });
}

export interface OrderShortageProcurementWarehouse {
  id: string;
  name: string;
  code?: string | null;
  isActive?: boolean;
}

export interface OrderShortageProcurementMaterial {
  id?: string;
  key?: string;
  productId?: string | null;
  sku?: string | null;
  materialName: string;
  unit: string;
  requiredQty: number;
  issuedQty?: number;
  currentStockQty?: number;
  stockQty?: number;
  shortageQty: number;
  status: "OK" | "AVAILABLE" | "SHORTAGE" | "UNMAPPED" | "UNMATCHED";
  thicknessMm?: number | null;
  warehouseBreakdown?: Array<{
    warehouseId?: string;
    warehouseName: string;
    qty?: number;
    stockQty?: number;
  }>;
  warehouses?: Array<{
    warehouseId?: string;
    warehouseName: string;
    qty?: number;
    stockQty?: number;
  }>;
}

export interface OrderShortageProcurementSummary {
  orderId: string;
  orderCode: string;
  customerName?: string | null;
  projectTitle?: string | null;
  status?: string;
  intakeStage?: string | null;
  orderStatus?: string;
  order?: {
    id: string;
    code: string;
    status?: string;
    customerName?: string | null;
    projectTitle?: string | null;
  };
  defaultWarehouseId?: string | null;
  warehouses?: OrderShortageProcurementWarehouse[];
  hasShortage: boolean;
  canReleaseNow?: boolean;
  totalMaterialsCount?: number;
  shortageCount?: number;
  unmappedCount?: number;
  feasibilityStatus?: string;
  items?: OrderShortageProcurementMaterial[];
  materials?: OrderShortageProcurementMaterial[];
}

export interface ProcureOrderShortageItemDto {
  productId?: string;
  materialName: string;
  quantity: number;
  unit?: string;
  unitPrice?: number;
  note?: string;
}

export interface ProcureOrderShortagesDto {
  warehouseId: string;
  items: ProcureOrderShortageItemDto[];
  autoRelease?: boolean;
}

export interface ProcureOrderShortagesResult {
  success?: boolean;
  warehouseId?: string;
  receivedCount?: number;
  createdProductsCount?: number;
  reconciledShortagesCount?: number;
  released?: boolean;
  releaseResult?: unknown;
  summary?: OrderShortageProcurementSummary;
  message?: string;
}

export function getOrderShortageProcurement(
  orderId: string,
): Promise<OrderShortageProcurementSummary> {
  return apiFetch<OrderShortageProcurementSummary>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/shortage-procurement`,
  );
}

export function procureOrderShortages(
  orderId: string,
  dto: ProcureOrderShortagesDto,
): Promise<ProcureOrderShortagesResult> {
  return apiFetch<ProcureOrderShortagesResult>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/procure-shortages`,
    {
      method: "POST",
      body: dto,
    },
  );
}

export interface WorkshopServiceRate { id: string; name: string; unit: string; amount: number }
export function getWorkshopServiceRates() {
  return apiFetch<WorkshopServiceRate[]>("/wood-industry/service-rates");
}
export function saveWorkshopServiceRate(rate: Omit<WorkshopServiceRate, "id">) {
  return apiFetch<WorkshopServiceRate>("/wood-industry/service-rates", { method: "POST", body: rate });
}

export function reconcileWoodShortages(orderId: string) {
  return apiFetch<T.MaterialsFeasibilityResult>('/wood-industry/orders/' + encodeURIComponent(orderId) + '/reconcile-shortages', { method: 'POST' });
}

export function reconcileAllWoodShortages() {
  return apiFetch<{ checked: number; reconciled: number; skipped: number }>(
    "/wood-industry/shortages/reconcile-all",
    { method: "POST" },
  );
}

export function checkOrderMaterialsFeasibility(
  orderId: string,
): Promise<T.MaterialsFeasibilityResult> {
  return apiFetch<T.MaterialsFeasibilityResult>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/feasibility`,
  );
}

export function getInboundReceipts(
  warehouseId?: string,
): Promise<T.InboundReceiptRow[]> {
  const qs = warehouseId ? `?warehouseId=${encodeURIComponent(warehouseId)}` : '';
  return apiFetch<T.InboundReceiptRow[]>(`/wood-industry/inbound-receipts${qs}`);
}

export function createInboundReceipt(
  body: T.CreateInboundReceiptDto,
): Promise<T.InboundReceiptRow> {
  return apiFetch<T.InboundReceiptRow>('/wood-industry/inbound-receipts', {
    method: 'POST',
    body,
  });
}

export function verifyInboundReceipt(
  id: string,
  body: T.VerifyInboundReceiptDto,
): Promise<T.InboundReceiptRow> {
  return apiFetch<T.InboundReceiptRow>(
    `/wood-industry/inbound-receipts/${encodeURIComponent(id)}/verify`,
    {
      method: 'POST',
      body,
    },
  );
}

export function updateInboundReceipt(
  id: string,
  dto: T.UpdateInboundReceiptDto,
): Promise<T.InboundReceiptRow> {
  return apiFetch<T.InboundReceiptRow>(
    `/wood-industry/inbound-receipts/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: dto,
    },
  );
}

export function deleteInboundReceipt(
  id: string,
): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(
    `/wood-industry/inbound-receipts/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
}

export function adjustInboundReceiptQuantity(
  id: string,
  dto: T.AdjustInboundReceiptQuantityDto,
): Promise<T.InboundReceiptRow> {
  return apiFetch<T.InboundReceiptRow>(
    `/wood-industry/inbound-receipts/${encodeURIComponent(id)}/adjust`,
    {
      method: 'POST',
      body: dto,
    },
  );
}

// ───────────────────────── پرتی‌های مفید (Offcuts) ─────────────────────────
export function getOffcuts(params?: {
  materialType?: string;
  status?: string;
  barcode?: string;
}): Promise<T.WoodOffcutRow[]> {
  const query = new URLSearchParams();
  if (params?.materialType) query.set('materialType', params.materialType);
  if (params?.status) query.set('status', params.status);
  if (params?.barcode) query.set('barcode', params.barcode);
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiFetch<T.WoodOffcutRow[]>(`/wood-industry/offcuts${qs}`);
}

export function createOffcut(body: T.CreateOffcutDto): Promise<T.WoodOffcutRow> {
  return apiFetch<T.WoodOffcutRow>('/wood-industry/offcuts', {
    method: 'POST',
    body,
  });
}

export function consumeOffcut(id: string, body: T.ConsumeOffcutDto): Promise<T.WoodOffcutRow> {
  return apiFetch<T.WoodOffcutRow>(`/wood-industry/offcuts/${encodeURIComponent(id)}/consume`, {
    method: 'POST',
    body,
  });
}

export function claimOffcut(
  id: string,
  body: {
    barcode: string;
    consumedInOrderId: string;
    requestId?: string;
    notes?: string;
  },
): Promise<T.WoodOffcutRow> {
  return apiFetch<T.WoodOffcutRow>(
    `/wood-industry/offcuts/${encodeURIComponent(id)}/claim`,
    {
      method: "POST",
      body,
    },
  );
}

export function getOffcutSuggestions(
  orderId: string,
  params?: { clearanceMm?: number; maxSuggestions?: number },
): Promise<T.OffcutSuggestionsResult> {
  const query = new URLSearchParams();
  if (params?.clearanceMm != null)
    query.set("clearanceMm", String(params.clearanceMm));
  if (params?.maxSuggestions != null)
    query.set("maxSuggestions", String(params.maxSuggestions));
  const qs = query.toString() ? `?${query.toString()}` : "";
  return apiFetch<T.OffcutSuggestionsResult>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/offcut-suggestions${qs}`,
  );
}

// ───────────────────────── پیش‌بینی هوشمند متریال و تطبیق پرتی‌های انبار ─────────────────────────
export function calculateSmartMaterialOptimization(
  body: T.SmartMaterialEstimateDto,
): Promise<T.SmartMaterialOptimizationResult> {
  return apiFetch<T.SmartMaterialOptimizationResult>('/wood-industry/smart-estimator', {
    method: 'POST',
    body,
  });
}

// ───────────────────────── اتاق رنگ و فرمول ترکیب (Paint Mixing) ─────────────────────────
export function calculatePaintRecipe(body: { coatingType: string; surfaceAreaSqM: number; coatsCount?: number }): Promise<T.PaintRecipeResult> {
  return apiFetch<T.PaintRecipeResult>('/wood-industry/paint/calculate', {
    method: 'POST',
    body,
  });
}

export function getPaintBatches(productionOrderId?: string): Promise<T.PaintMixingBatchRow[]> {
  const qs = productionOrderId ? `?productionOrderId=${encodeURIComponent(productionOrderId)}` : '';
  return apiFetch<T.PaintMixingBatchRow[]>(`/wood-industry/paint/batches${qs}`);
}

export function createPaintBatch(body: T.CreatePaintBatchDto): Promise<T.PaintMixingBatchRow> {
  return apiFetch<T.PaintMixingBatchRow>('/wood-industry/paint/batches', {
    method: 'POST',
    body,
  });
}

export function getPaintWarehouseInventory(warehouseId?: string, q?: string): Promise<T.PaintWarehouseItemRow[]> {
  const sp = new URLSearchParams();
  if (warehouseId) sp.set('warehouseId', warehouseId);
  if (q) sp.set('q', q);
  const qs = sp.toString() ? `?${sp.toString()}` : '';
  return apiFetch<T.PaintWarehouseItemRow[]>(`/wood-industry/paint/inventory${qs}`);
}

export function readWorkshopNetworkScale(endpoint: string): Promise<T.NetworkScaleReadingRow> {
  return apiFetch<T.NetworkScaleReadingRow>('/wood-industry/paint/read-scale', {
    method: 'POST',
    body: { endpoint, timeoutMs: 2500 },
  });
}

export function printWorkshopLabelDirect(body: {
  kind: 'PART_PIECE' | 'PAINT_BATCH' | 'OFFCUT' | 'VENEER_ROLL' | 'CUSTOM' | 'TEST';
  requestId?: string;
  renderOnly?: boolean;
  qrOnly?: boolean;
  paintBatchId?: string;
  veneerRollId?: string;
  offcutId?: string;
  partId?: string;
  cuttingItemId?: string;
  orderId?: string;
  pieceIndex?: number;
  copies?: number;
  printerHost?: string | null;
  printerPort?: number | null;
}): Promise<{ printed: boolean; target?: string; label: { barcode: string; title: string } }> {
  return apiFetch('/labels/workshop/print-direct', {
    method: 'POST',
    body,
  });
}

// ───────────────────────── ابزارآلات و تیغه‌ها (Workshop Tools) ─────────────────────────
export function getWorkshopTools(): Promise<T.WorkshopToolRow[]> {
  return apiFetch<T.WorkshopToolRow[]>('/wood-industry/tools');
}

export function createWorkshopTool(body: T.CreateWorkshopToolDto): Promise<T.WorkshopToolRow> {
  return apiFetch<T.WorkshopToolRow>('/wood-industry/tools', {
    method: 'POST',
    body,
  });
}

export function recordToolUsage(id: string, addedMetersOrHours: number): Promise<T.WorkshopToolRow> {
  return apiFetch<T.WorkshopToolRow>(`/wood-industry/tools/${encodeURIComponent(id)}/usage`, {
    method: 'POST',
    body: { addedMetersOrHours },
  });
}

export function sendToolToSharpening(id: string, notes?: string): Promise<T.WorkshopToolRow> {
  return apiFetch<T.WorkshopToolRow>(`/wood-industry/tools/${encodeURIComponent(id)}/sharpen`, {
    method: 'POST',
    body: { notes },
  });
}

export function returnToolFromSharpening(id: string): Promise<T.WorkshopToolRow> {
  return apiFetch<T.WorkshopToolRow>(`/wood-industry/tools/${encodeURIComponent(id)}/return`, {
    method: 'POST',
  });
}

// ── پروندهٔ ابزار (Tool Dossier) ──
export function getWorkshopTool(id: string): Promise<T.WorkshopToolRow> {
  return apiFetch<T.WorkshopToolRow>(
    `/wood-industry/tools/${encodeURIComponent(id)}`,
  );
}

export function updateWorkshopTool(
  id: string,
  body: T.UpdateWorkshopToolDto,
): Promise<T.WorkshopToolRow> {
  return apiFetch<T.WorkshopToolRow>(
    `/wood-industry/tools/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body,
    },
  );
}

export function deleteWorkshopTool(
  id: string,
): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(
    `/wood-industry/tools/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export function getToolEvents(id: string): Promise<T.ToolEventRow[]> {
  return apiFetch<T.ToolEventRow[]>(
    `/wood-industry/tools/${encodeURIComponent(id)}/events?limit=200`,
  );
}

export function addToolEvent(
  id: string,
  body: T.CreateToolEventDto,
): Promise<T.ToolEventRow> {
  return apiFetch<T.ToolEventRow>(
    `/wood-industry/tools/${encodeURIComponent(id)}/events`,
    { method: "POST", body },
  );
}

// POST /uploads/tool/:id/image (multipart، فیلد file) — عکس پروندهٔ ابزار
export function uploadToolImage(id: string, file: File): Promise<unknown> {
  const fd = new FormData();
  fd.append("file", file);
  return apiFetch<unknown>(`/uploads/tool/${encodeURIComponent(id)}/image`, {
    method: "POST",
    body: fd,
  });
}

// POST /uploads/workshop-qc/image — بارگذاری تصویر مستندات کنترل کیفی / پرونده خرابی
export function uploadWorkshopQcImage(file: File): Promise<{ id: string; url?: string; path?: string }> {
  const fd = new FormData();
  fd.append("file", file);
  return apiFetch<{ id: string; url?: string; path?: string }>("/uploads/workshop-qc/image", {
    method: "POST",
    body: fd,
  });
}

// ── تحویل / پس‌گرفتن ابزار (Check-out / Check-in) ──
export function assignTool(
  id: string,
  employeeId: string,
  note?: string,
): Promise<T.WorkshopToolRow> {
  return apiFetch<T.WorkshopToolRow>(
    `/wood-industry/tools/${encodeURIComponent(id)}/assign`,
    {
      method: "POST",
      body: { employeeId, note },
    },
  );
}

export function releaseTool(
  id: string,
  note?: string,
): Promise<T.WorkshopToolRow> {
  return apiFetch<T.WorkshopToolRow>(
    `/wood-industry/tools/${encodeURIComponent(id)}/release`,
    {
      method: "POST",
      body: { note },
    },
  );
}

// ── نگهداری پیشگیرانه (Preventive Maintenance) ──
export function createToolMaintenance(
  id: string,
  body: T.CreateToolMaintenanceDto,
): Promise<T.ToolMaintenanceRow> {
  return apiFetch<T.ToolMaintenanceRow>(
    `/wood-industry/tools/${encodeURIComponent(id)}/maintenance`,
    { method: "POST", body },
  );
}

export function updateToolMaintenance(
  maintenanceId: string,
  body: T.UpdateToolMaintenanceDto,
): Promise<T.ToolMaintenanceRow> {
  return apiFetch<T.ToolMaintenanceRow>(
    `/wood-industry/tools/maintenance/${encodeURIComponent(maintenanceId)}`,
    { method: "PATCH", body },
  );
}

export function deleteToolMaintenance(
  maintenanceId: string,
): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(
    `/wood-industry/tools/maintenance/${encodeURIComponent(maintenanceId)}`,
    { method: "DELETE" },
  );
}

export function completeToolMaintenance(
  maintenanceId: string,
): Promise<T.ToolMaintenanceRow> {
  return apiFetch<T.ToolMaintenanceRow>(
    `/wood-industry/tools/maintenance/${encodeURIComponent(maintenanceId)}/complete`,
    { method: "POST" },
  );
}

// ───────────────────────── دستگاه‌ها و سرویس دوره‌ای (Machine Dossier) ─────────────────────────
export function getMachines(stationCode?: string): Promise<T.MachineRow[]> {
  const qs = stationCode ? `?stationCode=${encodeURIComponent(stationCode)}` : "";
  return apiFetch<T.MachineRow[]>(`/wood-industry/machines${qs}`);
}

export function getMachine(id: string): Promise<T.MachineRow> {
  return apiFetch<T.MachineRow>(`/wood-industry/machines/${encodeURIComponent(id)}`);
}

export function resolveMachineByScan(scan: string): Promise<T.MachineRow> {
  return apiFetch<T.MachineRow>(
    `/wood-industry/machines/barcode/${encodeURIComponent(scan)}`,
  );
}

export function createMachine(body: T.CreateMachineDto): Promise<T.MachineRow> {
  return apiFetch<T.MachineRow>("/wood-industry/machines", { method: "POST", body });
}

export function updateMachine(id: string, body: T.UpdateMachineDto): Promise<T.MachineRow> {
  return apiFetch<T.MachineRow>(`/wood-industry/machines/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body,
  });
}

export function deleteMachine(id: string): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(
    `/wood-industry/machines/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export function toggleMachineWorkstation(
  machineId: string,
  enabled: boolean,
): Promise<T.MachineRow> {
  return apiFetch<T.MachineRow>(
    `/wood-industry/machines/${encodeURIComponent(machineId)}/workstation`,
    {
      method: "PATCH",
      body: { enabled },
    },
  );
}

export function recordMachineUsage(
  id: string,
  body: T.RecordMachineUsageDto,
): Promise<T.MachineRow> {
  return apiFetch<T.MachineRow>(`/wood-industry/machines/${encodeURIComponent(id)}/usage`, {
    method: "POST",
    body,
  });
}

export function createMachineServicePlan(
  machineId: string,
  body: T.CreateMachineServicePlanDto,
): Promise<T.MachineServicePlanRow> {
  return apiFetch<T.MachineServicePlanRow>(
    `/wood-industry/machines/${encodeURIComponent(machineId)}/service-plans`,
    { method: "POST", body },
  );
}

export function updateMachineServicePlan(
  planId: string,
  body: T.UpdateMachineServicePlanDto,
): Promise<T.MachineServicePlanRow> {
  return apiFetch<T.MachineServicePlanRow>(
    `/wood-industry/machines/service-plans/${encodeURIComponent(planId)}`,
    { method: "PATCH", body },
  );
}

export function deleteMachineServicePlan(
  planId: string,
): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(
    `/wood-industry/machines/service-plans/${encodeURIComponent(planId)}`,
    { method: "DELETE" },
  );
}

export function completeMachineService(
  planId: string,
  body: T.CompleteMachineServiceDto,
): Promise<T.MachineServiceRunRow> {
  return apiFetch<T.MachineServiceRunRow>(
    `/wood-industry/machines/service-plans/${encodeURIComponent(planId)}/complete`,
    { method: "POST", body },
  );
}

export function completeAdHocMachineService(
  machineId: string,
  body: T.CompleteMachineServiceDto,
): Promise<T.MachineServiceRunRow> {
  return apiFetch<T.MachineServiceRunRow>(
    `/wood-industry/machines/${encodeURIComponent(machineId)}/service-runs`,
    { method: "POST", body },
  );
}

export function addMachineEvent(
  machineId: string,
  body: T.CreateMachineEventDto,
): Promise<T.MachineEventRow> {
  return apiFetch<T.MachineEventRow>(
    `/wood-industry/machines/${encodeURIComponent(machineId)}/events`,
    { method: "POST", body },
  );
}

// POST /uploads/machine/:id/image (multipart، فیلد file) — عکس پروندهٔ دستگاه
export function uploadMachineImage(id: string, file: File): Promise<unknown> {
  const fd = new FormData();
  fd.append("file", file);
  return apiFetch<unknown>(`/uploads/machine/${encodeURIComponent(id)}/image`, {
    method: "POST",
    body: fd,
  });
}

// GET /wood-industry/machines/maintenance-report?from=&to= — گزارش ماهانهٔ نگهداری
export function getMaintenanceReport(from?: string, to?: string): Promise<T.MaintenanceReport> {
  const qs = new URLSearchParams();
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  const q = qs.toString();
  return apiFetch<T.MaintenanceReport>(`/wood-industry/machines/maintenance-report${q ? `?${q}` : ""}`);
}

// ───────────────────────── دستور کار تعمیرات (Work Order) ─────────────────────────
export function listWorkOrders(status?: string, machineId?: string): Promise<T.MachineWorkOrderRow[]> {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (machineId) params.set("machineId", machineId);
  const qs = params.size ? "?"+params.toString() : "";
  return apiFetch<T.MachineWorkOrderRow[]>(`/wood-industry/work-orders${qs}`);
}

export function createWorkOrder(machineId: string, body: T.CreateWorkOrderDto): Promise<T.MachineWorkOrderRow> {
  return apiFetch<T.MachineWorkOrderRow>(
    `/wood-industry/machines/${encodeURIComponent(machineId)}/work-orders`,
    { method: "POST", body },
  );
}

export function updateWorkOrder(workOrderId: string, body: T.UpdateWorkOrderDto): Promise<T.MachineWorkOrderRow> {
  return apiFetch<T.MachineWorkOrderRow>(
    `/wood-industry/machines/work-orders/${encodeURIComponent(workOrderId)}`,
    { method: "PATCH", body },
  );
}

// ───────────────────────── بچ / انقضا (InventoryLot) ─────────────────────────
export function createLot(body: T.CreateLotDto): Promise<T.InventoryLotRow> {
  return apiFetch<T.InventoryLotRow>("/inventory-lots", { method: "POST", body });
}

export function getExpiringLots(
  days?: number,
  includeNoExpiry?: boolean,
): Promise<T.InventoryLotRow[]> {
  const qs = new URLSearchParams();
  if (days !== undefined) qs.set("days", String(days));
  if (includeNoExpiry) qs.set("includeNoExpiry", "1");
  const suffix = qs.toString();
  return apiFetch<T.InventoryLotRow[]>(
    `/inventory-lots/expiring${suffix ? `?${suffix}` : ""}`,
  );
}

export function getProductLots(productId: string): Promise<T.InventoryLotRow[]> {
  return apiFetch<T.InventoryLotRow[]>(
    `/inventory-lots?productId=${encodeURIComponent(productId)}`,
  );
}

// ───────────────────────── داشبورد مدیریتی زنده ─────────────────────────
export function getAdminDashboard(): Promise<T.AdminDashboardData> {
  return apiFetch<T.AdminDashboardData>("/dashboard/admin");
}

// POST /shortages/reorder/run — اجرای دستی موتور نقطه سفارش
export function runReorderCycle(): Promise<T.ReorderRunResult> {
  return apiFetch<T.ReorderRunResult>("/shortages/reorder/run", { method: "POST" });
}

// POST /inventory-count/cycle — انبارگردانی چرخشی (انتخاب خودکار قفسه‌ها)
export function startCycleCount(body: {
  warehouseId?: string;
  count?: number;
  excludeDays?: number;
}): Promise<T.CycleCountResult> {
  return apiFetch<T.CycleCountResult>("/inventory-count/cycle", { method: "POST", body });
}

// ── خروجی اکسل — با توکن fetch و ذخیرهٔ فایل ──
export async function downloadExport(
  path: "maintenance" | "inventory" | "kardex",
  params?: { from?: string; to?: string; warehouseId?: string; productId?: string },
): Promise<{ truncated: boolean; limit?: number }> {
  const qs = new URLSearchParams();
  if (params?.from) qs.set("from", params.from);
  if (params?.to) qs.set("to", params.to);
  if (params?.warehouseId) qs.set("warehouseId", params.warehouseId);
  if (params?.productId) qs.set("productId", params.productId);
  const q = qs.toString();
  const url = `${apiUrl()}/export/${path}.xlsx${q ? `?${q}` : ""}`;
  const token = useAuthStore.getState().token;
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("خطا در تولید فایل اکسل");
  const truncated = res.headers.get("X-Export-Truncated") === "true";
  const limitHeader = Number(res.headers.get("X-Export-Limit"));
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${path}.xlsx`;
  a.click();
  URL.revokeObjectURL(a.href);
  return {
    truncated,
    limit: Number.isFinite(limitHeader) && limitHeader > 0 ? limitHeader : undefined,
  };
}

// POST /wood-industry/machines/reminders/run — اجرای دستی چرخهٔ یادآور سررسید
export function runMaintenanceReminders(): Promise<T.ReminderRunResult> {
  return apiFetch<T.ReminderRunResult>("/wood-industry/machines/reminders/run", {
    method: "POST",
  });
}

// ───────────────────────── بهای تمام‌شده و سود واقعی سفارش (Costing) ─────────────────────────
export interface SheetMovement {
  id: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  createdAt: string;
  inventoryLog: { quantity: number; product: { name: string }; location: { name: string } } | null;
  offcut: { barcode: string; shelfLocation: string; colorCode: string | null } | null;
}

export function getOrderSheets(id: string) {
  return apiFetch<{ warehouseId: string | null; plannedAreaM2: number;
    issues: (SheetMovement & { returns: SheetMovement[] })[] }>(`/wood-industry/orders/${encodeURIComponent(id)}/sheets`);
}

export type SheetSubmission =
  | { kind: "issue"; productId: string; locationId: string; quantity: number; lengthMm: number; widthMm: number; thicknessMm: number }
  | { kind: "returns"; issueId: string; quantity: number }
  | { kind: "offcuts"; issueId: string; lengthMm: number; widthMm: number; colorCode: string; shelfLocation: string };

export function recordOrderSheets(id: string, requestId: string, submission: SheetSubmission) {
  const url = `/wood-industry/orders/${encodeURIComponent(id)}/sheets`;
  if (submission.kind === "issue") {
    const { kind, ...body } = submission;
    return apiFetch<{ id: string }>(url, { method: "POST", body: { ...body, requestId } });
  }
  const { kind, issueId, ...body } = submission;
  return apiFetch<{ id: string }>(`${url}/${encodeURIComponent(issueId)}/${kind}`, { method: "POST", body: { ...body, requestId } });
}

export function getOrderCosting(orderId: string): Promise<T.OrderCostingResult> {
  return apiFetch<T.OrderCostingResult>(`/wood-industry/orders/${encodeURIComponent(orderId)}/costing`);
}

// =====================================================
// توابع خزانه‌داری، حساب‌های بانکی و چک‌های صیادی (Treasury & Cheques API)
// =====================================================

export function getTreasuryAccounts(): Promise<T.TreasuryAccountRow[]> {
  return apiFetch<T.TreasuryAccountRow[]>('/treasury/accounts');
}

export function getTreasuryPaymentRules(): Promise<T.TreasuryPaymentRuleRow[]> {
  return apiFetch<T.TreasuryPaymentRuleRow[]>('/treasury/payment-rules');
}

export function updateTreasuryPaymentRules(
  rules: Array<{ method: T.PaymentMethod; treasuryAccountId?: string }>,
): Promise<T.TreasuryPaymentRuleRow[]> {
  return apiFetch<T.TreasuryPaymentRuleRow[]>('/treasury/payment-rules', {
    method: 'PUT',
    body: { rules },
  });
}

export function getTreasuryAccount(id: string): Promise<T.TreasuryAccountRow & { depositedCheques?: any[]; inTransactions?: any[]; outTransactions?: any[] }> {
  return apiFetch(`/treasury/accounts/${encodeURIComponent(id)}`);
}

export function createTreasuryAccount(body: {
  name: string;
  type: string;
  accountNumber?: string;
  iban?: string;
  bankName?: string;
  branchName?: string;
  balance?: number;
  posTerminalId?: string;
  notes?: string;
}): Promise<T.TreasuryAccountRow> {
  return apiFetch<T.TreasuryAccountRow>('/treasury/accounts', {
    method: 'POST',
    body,
  });
}

export function updateTreasuryAccount(id: string, body: {
  name?: string;
  accountNumber?: string;
  iban?: string;
  bankName?: string;
  branchName?: string;
  posTerminalId?: string;
  isActive?: boolean;
  notes?: string;
}): Promise<T.TreasuryAccountRow> {
  return apiFetch<T.TreasuryAccountRow>(`/treasury/accounts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  });
}

export function getSayadCheques(params?: {
  status?: string;
  chequeType?: string;
  q?: string;
  fromDate?: string;
  toDate?: string;
  isOverdue?: boolean;
}): Promise<T.SayadChequeRow[]> {
  const qp = new URLSearchParams();
  if (params?.status) qp.set('status', params.status);
  if (params?.chequeType) qp.set('chequeType', params.chequeType);
  if (params?.q) qp.set('q', params.q);
  if (params?.fromDate) qp.set('fromDate', params.fromDate);
  if (params?.toDate) qp.set('toDate', params.toDate);
  if (params?.isOverdue) qp.set('isOverdue', 'true');
  const qs = qp.toString() ? `?${qp.toString()}` : '';
  return apiFetch<T.SayadChequeRow[]>(`/treasury/cheques${qs}`);
}

export function getChequeAnalytics(): Promise<T.ChequeAnalytics> {
  return apiFetch<T.ChequeAnalytics>('/treasury/cheques/analytics');
}

export function registerSayadCheque(body: {
  number: string;
  sayadId?: string;
  chequeType?: string;
  amount: number;
  bankName: string;
  branch?: string;
  holderName?: string;
  drawerNationalId?: string;
  dueDate: string;
  note?: string;
  customerId?: string;
  supplierId?: string;
}): Promise<T.SayadChequeRow> {
  return apiFetch<T.SayadChequeRow>('/treasury/cheques', {
    method: 'POST',
    body,
  });
}

export function depositSayadCheque(id: string, body: {
  targetAccountId: string;
  depositDate?: string;
}): Promise<T.SayadChequeRow> {
  return apiFetch<T.SayadChequeRow>(`/treasury/cheques/${encodeURIComponent(id)}/deposit`, {
    method: 'POST',
    body,
  });
}

export function clearSayadCheque(id: string, body?: {
  targetAccountId?: string;
  clearDate?: string;
}): Promise<T.SayadChequeRow> {
  return apiFetch<T.SayadChequeRow>(`/treasury/cheques/${encodeURIComponent(id)}/clear`, {
    method: 'POST',
    body: body || {},
  });
}

export function bounceSayadCheque(id: string, body: {
  bounceReason: string;
  bouncedDate?: string;
}): Promise<T.SayadChequeRow> {
  return apiFetch<T.SayadChequeRow>(`/treasury/cheques/${encodeURIComponent(id)}/bounce`, {
    method: 'POST',
    body,
  });
}

export function endorseSayadCheque(id: string, body: {
  endorsedTo: string;
  supplierId?: string;
  endorsedDate?: string;
  note?: string;
}): Promise<T.SayadChequeRow> {
  return apiFetch<T.SayadChequeRow>(`/treasury/cheques/${encodeURIComponent(id)}/endorse`, {
    method: 'POST',
    body,
  });
}

export function returnSayadCheque(id: string): Promise<T.SayadChequeRow> {
  return apiFetch<T.SayadChequeRow>(`/treasury/cheques/${encodeURIComponent(id)}/return`, {
    method: 'POST',
    body: {},
  });
}

export function updateChequeSayadStatus(
  id: string,
  sayadStatus: string,
  sayadId?: string,
): Promise<T.SayadChequeRow> {
  return apiFetch<T.SayadChequeRow>(
    `/treasury/cheques/${encodeURIComponent(id)}/sayad-status`,
    {
      method: 'PATCH',
      body: {
        sayadStatus,
        ...(sayadId?.trim() ? { sayadId: sayadId.trim() } : {}),
      },
    },
  );
}

export function transferTreasuryFunds(body: {
  sourceAccountId: string;
  targetAccountId: string;
  amount: number;
  trackingCode?: string;
  description: string;
}): Promise<T.TreasuryTransactionRow> {
  return apiFetch<T.TreasuryTransactionRow>('/treasury/transfers', {
    method: 'POST',
    body,
  });
}

export function getTreasuryTransactions(limit = 30): Promise<T.TreasuryTransactionRow[]> {
  return apiFetch<T.TreasuryTransactionRow[]>(`/treasury/transactions?limit=${limit}`);
}

// ─────────────────────────────────────────────────────────────
// قرارداد پروژه‌های صنایع چوب و پرداخت‌های مرحله‌ای (Project Contracts & Milestones)
// ─────────────────────────────────────────────────────────────

export function getProjectContract(orderId: string): Promise<T.ProjectContractRow | null> {
  return apiFetch<T.ProjectContractRow | null>(`/wood-industry/orders/${encodeURIComponent(orderId)}/contract`);
}

export function getAllProjectContracts(): Promise<T.ProjectContractRow[]> {
  return apiFetch<T.ProjectContractRow[]>('/wood-industry/contracts');
}

export function createOrUpdateProjectContract(body: {
  productionOrderId: string;
  totalAmount: number;
  discount?: number;
  tax?: number;
  terms?: string;
  warrantyMonths?: number;
  milestones?: Array<{
    stepNumber: number;
    title: string;
    percentage: number;
    amount: number;
    dueStage?: string;
    dueDate?: string;
    notes?: string;
  }>;
}): Promise<T.ProjectContractRow> {
  return apiFetch<T.ProjectContractRow>('/wood-industry/contracts', {
    method: 'POST',
    body,
  });
}

export function recordProjectPayment(body: {
  contractId: string;
  milestoneId?: string;
  amount: number;
  method?: string;
  trackingCode?: string;
  chequeNumber?: string;
  chequeDueDate?: string;
  chequeBank?: string;
  verifiedBy?: string;
  targetAccountId?: string;
  idempotencyKey?: string;
  notes?: string;
}): Promise<T.RecordProjectPaymentResult> {
  return apiFetch<T.RecordProjectPaymentResult>('/wood-industry/contracts/payments', {
    method: 'POST',
    body,
  });
}

export function authorizeProductionRelease(
  orderId: string,
  body: T.AuthorizeProductionDto
): Promise<T.ProductionOrderRow> {
  return apiFetch<T.ProductionOrderRow>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/authorize-production`,
    {
      method: 'POST',
      body,
    }
  );
}

export function recordOrderMeasurement(
  orderId: string,
  body: T.RecordOrderMeasurementDto,
): Promise<T.ProductionOrderRow> {
  return apiFetch<T.ProductionOrderRow>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/measurement`,
    {
      method: 'POST',
      body,
    },
  );
}

export function quoteOrder(
  orderId: string,
  body: T.QuoteWoodOrderDto,
): Promise<T.ProductionOrderRow> {
  return apiFetch<T.ProductionOrderRow>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/quote`,
    {
      method: 'POST',
      body,
    },
  );
}

export function confirmOrder(
  orderId: string,
  body?: T.ConfirmWoodOrderDto,
): Promise<T.ConfirmWoodOrderResponse> {
  return apiFetch<T.ConfirmWoodOrderResponse>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/confirm`,
    {
      method: 'POST',
      body: body ?? {},
    },
  );
}

export function markOrderLost(
  orderId: string,
  reason: string,
): Promise<T.ProductionOrderRow> {
  return apiFetch<T.ProductionOrderRow>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/mark-lost`,
    {
      method: 'POST',
      body: { reason },
    },
  );
}

// ══════════════════════════════════════════════════════════════════════════
// نوتیفیکیشن‌ها و پیام‌رسان داخلی پرسنل (Notifications & Internal Chat)
// ══════════════════════════════════════════════════════════════════════════

export function sendStaffNotification(body: {
  recipientId: string;
  title: string;
  message: string;
  type?: string;
  linkUrl?: string;
}): Promise<any> {
  return apiFetch('/notifications', { method: 'POST', body });
}

export function getMyNotifications(): Promise<any[]> {
  return apiFetch('/notifications/my');
}

/** مرکز اعلان‌ها — فهرست صفحه‌بندی‌شده با فیلتر وضعیت، نوع و جستجو. */
export function getMyNotificationsPaged(params?: {
  limit?: number;
  offset?: number;
  unreadOnly?: boolean;
  status?: 'all' | 'unread' | 'read';
  type?: string;
  search?: string;
}): Promise<{
  items: any[];
  total: number;
  unread: number;
  totalAll?: number;
  limit: number;
  offset: number;
}> {
  const q = new URLSearchParams();
  if (params?.limit != null) q.set('limit', String(params.limit));
  if (params?.offset != null) q.set('offset', String(params.offset));
  if (params?.unreadOnly) q.set('unreadOnly', 'true');
  if (params?.status && params.status !== 'all') q.set('status', params.status);
  if (params?.type) q.set('type', params.type);
  if (params?.search?.trim()) q.set('search', params.search.trim());
  const qs = q.toString();
  return apiFetch(`/notifications/my/paged${qs ? `?${qs}` : ''}`);
}

export function getUnreadNotificationsCount(): Promise<{ count: number }> {
  return apiFetch('/notifications/unread-count');
}

export function markNotificationAsRead(id: string): Promise<any> {
  return apiFetch(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
}

export function markNotificationAsUnread(id: string): Promise<any> {
  return apiFetch(`/notifications/${encodeURIComponent(id)}/unread`, { method: 'PATCH' });
}

export function markAllNotificationsAsRead(): Promise<any> {
  return apiFetch('/notifications/read-all', { method: 'PATCH' });
}

export function bulkUpdateNotificationsRead(
  ids: string[],
  isRead: boolean,
): Promise<{ updated: number }> {
  return apiFetch('/notifications/bulk-read', {
    method: 'PATCH',
    body: { ids, isRead },
  });
}

export function deleteNotification(id: string): Promise<{ deleted: number }> {
  return apiFetch(`/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function bulkDeleteNotifications(ids: string[]): Promise<{ deleted: number }> {
  return apiFetch('/notifications/bulk-delete', {
    method: 'POST',
    body: { ids },
  });
}

export function clearNotifications(params?: {
  readOnly?: boolean;
  type?: string;
}): Promise<{ deleted: number }> {
  const q = new URLSearchParams();
  if (params?.readOnly) q.set('readOnly', 'true');
  if (params?.type) q.set('type', params.type);
  const qs = q.toString();
  return apiFetch(`/notifications/clear${qs ? `?${qs}` : ''}`, { method: 'DELETE' });
}

export function getNotificationPreferences(): Promise<T.UserNotificationPreference> {
  return apiFetch<T.UserNotificationPreference>('/notifications/preferences');
}

export function updateNotificationPreferences(
  dto: T.UpdateUserNotificationPreferenceDto,
): Promise<T.UserNotificationPreference> {
  return apiFetch<T.UserNotificationPreference>('/notifications/preferences', {
    method: 'PATCH',
    body: dto,
  });
}

export function sendInternalMessage(body: {
  recipientId?: string;
  channelId?: string;
  content: string;
  clientMessageId?: string;
  replyToId?: string;
  attachments?: any;
}): Promise<any> {
  return apiFetch('/notifications/messages', { method: 'POST', body });
}

export function editInternalMessage(id: string, content: string) {
  return apiFetch<{ id: string; content: string; editedAt: string | null }>(
    `/notifications/messages/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: { content } },
  );
}

export type ChatReferenceEntityType =
  | 'production_order'
  | 'online_order'
  | 'crm_lead'
  | 'customer'
  | 'sale_invoice'
  | 'product'
  | 'machine'
  | 'leave_request';

export interface ChatReferenceItem {
  type: 'reference';
  entityType: ChatReferenceEntityType;
  entityId: string;
  code: string;
  name: string;
  subtitle?: string;
  status?: string;
  meta?: string;
  url: string;
  canOpen?: boolean;
  redacted?: boolean;
}

export interface ChatReactionSummary {
  emoji: string;
  count: number;
  reactedByMe: boolean;
  users?: Array<{ id: string; fullName: string }>;
}

export interface ChatPinnedItem {
  id: string;
  conversationKey: string;
  pinnedAt: string;
  pinnedBy?: { id: string; fullName: string } | null;
  message: any;
}

export interface ChatBookmarkItem {
  id: string;
  note?: string | null;
  bookmarkedAt: string;
  conversationKey: string;
  message: any;
}

export function searchChatReferences(params?: {
  q?: string;
  scope?: 'all' | 'orders' | 'cases' | 'inventory' | 'workshop' | 'hr';
  limit?: number;
}): Promise<ChatReferenceItem[]> {
  const q = new URLSearchParams();
  if (params?.q) q.set('q', params.q);
  if (params?.scope) q.set('scope', params.scope);
  if (params?.limit != null) q.set('limit', String(params.limit));
  const qs = q.toString();
  return apiFetch<ChatReferenceItem[]>(
    `/notifications/messages/references${qs ? `?${qs}` : ''}`,
  );
}

export function toggleMessageReaction(
  messageId: string,
  emoji: string,
): Promise<{
  messageId: string;
  emoji: string;
  action: 'added' | 'removed';
  reactions: ChatReactionSummary[];
}> {
  return apiFetch(`/notifications/messages/${encodeURIComponent(messageId)}/reactions`, {
    method: 'POST',
    body: { emoji },
  });
}

export function toggleMessagePin(
  messageId: string,
): Promise<{ messageId: string; conversationKey: string; isPinned: boolean }> {
  return apiFetch(`/notifications/messages/${encodeURIComponent(messageId)}/pin`, {
    method: 'POST',
  });
}

export function listPinnedMessages(conversationKey: string): Promise<ChatPinnedItem[]> {
  const q = new URLSearchParams({ conversationKey });
  return apiFetch<ChatPinnedItem[]>(`/notifications/messages/pins?${q.toString()}`);
}

export function toggleMessageBookmark(
  messageId: string,
  note?: string,
): Promise<{ messageId: string; isBookmarked: boolean }> {
  return apiFetch(`/notifications/messages/${encodeURIComponent(messageId)}/bookmark`, {
    method: 'POST',
    body: note ? { note } : {},
  });
}

export function listBookmarkedMessages(): Promise<ChatBookmarkItem[]> {
  return apiFetch<ChatBookmarkItem[]>('/notifications/messages/bookmarks');
}

export function searchChatMessages(params: {
  q: string;
  channelId?: string;
  otherUserId?: string;
  limit?: number;
}): Promise<{ query: string; total: number; items: any[] }> {
  const q = new URLSearchParams({ q: params.q });
  if (params.channelId) q.set('channelId', params.channelId);
  if (params.otherUserId) q.set('otherUserId', params.otherUserId);
  if (params.limit != null) q.set('limit', String(params.limit));
  return apiFetch(`/notifications/messages/search?${q.toString()}`);
}

export function updateConversationMute(dto: {
  conversationKey: string;
  muted?: boolean;
  mutedUntil?: string | null;
}): Promise<{ conversationKey: string; isMuted: boolean; mutedUntil: string | null }> {
  return apiFetch('/notifications/messages/mute', {
    method: 'PATCH',
    body: dto,
  });
}

export function getChannelMessages(
  channelId = 'general',
  params?: { before?: string; limit?: number },
): Promise<any[]> {
  const q = new URLSearchParams();
  if (params?.before) q.set('before', params.before);
  if (params?.limit != null) q.set('limit', String(params.limit));
  const qs = q.toString();
  return apiFetch(
    `/notifications/messages/channel/${encodeURIComponent(channelId)}${qs ? `?${qs}` : ''}`,
  );
}

export function getDirectMessages(
  otherUserId: string,
  params?: { before?: string; limit?: number },
): Promise<any[]> {
  const q = new URLSearchParams();
  if (params?.before) q.set('before', params.before);
  if (params?.limit != null) q.set('limit', String(params.limit));
  const qs = q.toString();
  return apiFetch(
    `/notifications/messages/direct/${encodeURIComponent(otherUserId)}${qs ? `?${qs}` : ''}`,
  );
}

/** خوانده‌شدن کل کانال تا همین لحظه */
export function markChannelAsRead(channelId: string): Promise<{ success: boolean }> {
  return apiFetch(`/notifications/messages/channel/${encodeURIComponent(channelId)}/read`, {
    method: 'POST',
  });
}

/** خوانده‌شدن پیام‌های مستقیم یک همکار */
export function markDirectAsRead(otherUserId: string): Promise<{ success: boolean; read: number }> {
  return apiFetch(`/notifications/messages/direct/${encodeURIComponent(otherUserId)}/read`, {
    method: 'POST',
  });
}

export interface ChatUnreadSummary {
  totalUnread: number;
  channels: Array<{
    channelId: string;
    kind?: 'default' | 'group';
    name?: string;
    icon?: string;
    description?: string | null;
    unread: number;
    isMuted?: boolean;
    mutedUntil?: string | null;
    lastMessage: {
      id: string;
      content: string;
      createdAt: string;
      senderId: string;
      senderName: string | null;
      hasAttachments: boolean;
    } | null;
  }>;
  direct: Array<{
    userId: string;
    fullName: string;
    username: string | null;
    role: string | null;
    unread: number;
    isMuted?: boolean;
    mutedUntil?: string | null;
  }>;
  mutedConversations?: Array<{
    conversationKey: string;
    mutedUntil: string;
  }>;
}

/** نمای خوانده‌نشده‌های پیام‌رسان (کانال‌ها + پیام مستقیم) */
export function getChatUnreadSummary(): Promise<ChatUnreadSummary> {
  return apiFetch('/notifications/messages/unread');
}

export type SidebarNotificationSeverity = 'URGENT' | 'WARNING' | 'TASK' | 'INFO';

export interface SidebarNotificationItem {
  id: string;
  title: string;
  reason: string;
  severity: SidebarNotificationSeverity;
  source: 'staff' | 'system';
  createdAt?: string | null;
  linkUrl?: string | null;
  notificationId?: string;
  sourceLabel?: string;
}

export interface SidebarRouteNotifications {
  count: number;
  urgentCount: number;
  systemCount?: number;
  items: SidebarNotificationItem[];
}

export interface SidebarNotificationsSummary {
  generatedAt: string;
  totalCount: number;
  dismissedCount?: number;
  globallyHiddenCount?: number;
  routes: Record<string, SidebarRouteNotifications>;
}

/** خلاصهٔ تجمیعی اعلان‌ها به تفکیک هر مسیر سایدبار */
export function getSidebarNotifications(): Promise<SidebarNotificationsSummary> {
  return apiFetch('/notifications/sidebar-summary');
}

/** پاک‌کردن یک اعلان، همهٔ اعلان‌های یک بخش یا کل اعلان‌های سایدبار */
export function dismissSidebarAlerts(body: {
  all?: boolean;
  route?: string;
  alertIds?: string[];
}): Promise<{ dismissed: boolean; scope: string; route?: string; count?: number }> {
  return apiFetch('/notifications/sidebar-dismiss', {
    method: 'POST',
    body,
  });
}

/** بازگردانی هشدارهای سیستمی پاک‌شده */
export function restoreSidebarAlerts(): Promise<{ restored: number }> {
  return apiFetch('/notifications/sidebar-restore', {
    method: 'POST',
  });
}

// ══════════════════════════════════════════════════════════════════════════
// فاز ۴: مدیریت مرکزی ابلاغ‌ها، تابلو، نظرات و سیاست سراسری هشدارها
// ══════════════════════════════════════════════════════════════════════════

export interface NotificationAudienceOptions {
  departments: Array<{
    id: string;
    name: string;
    code: string;
    memberCount: number;
  }>;
  roles: Array<{
    key: 'ADMIN' | 'MANAGER' | 'STAFF' | 'SALES';
    label: string;
  }>;
  users: Array<{
    id: string;
    fullName: string;
    username: string;
    role: string;
    departmentId: string | null;
    departmentName: string | null;
  }>;
}

export interface NotificationBulletinActor {
  id: string;
  fullName: string;
  username: string;
  role?: string;
}

export interface NotificationBulletinMyState {
  isRecipient: boolean;
  readAt: string | null;
  readVersion: number;
  isReadCurrent: boolean;
  acknowledgedAt: string | null;
  acknowledgedVersion: number;
  isAckedCurrent: boolean;
  needsAck: boolean;
}

export interface NotificationBulletinStats {
  recipientCount: number;
  readCurrentCount: number;
  ackedCurrentCount: number;
  ackedAnyCount: number;
}

export interface NotificationBulletinItem {
  id: string;
  title: string;
  message: string;
  type: 'INFO' | 'TASK' | 'WARNING' | 'URGENT' | 'ANNOUNCEMENT' | string;
  linkUrl?: string | null;
  sourceType?: string | null;
  sourceId?: string | null;
  status: 'PUBLISHED' | 'RETRACTED' | string;
  currentVersion: number;
  audienceScope: 'ALL' | 'TARGETED' | string;
  targetDepartmentIds: string[];
  targetRoles: string[];
  targetUserIds: string[];
  requiresAck: boolean;
  allowComments: boolean;
  isPinned: boolean;
  retractedAt?: string | null;
  retractReason?: string | null;
  restoredAt?: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy?: NotificationBulletinActor | null;
  updatedBy?: NotificationBulletinActor | null;
  retractedBy?: NotificationBulletinActor | null;
  commentCount: number;
  revisionCount: number;
  myState?: NotificationBulletinMyState | null;
  stats?: NotificationBulletinStats;
}

export interface NotificationBulletinRevisionItem {
  id: string;
  bulletinId: string;
  version: number;
  action: 'PUBLISHED' | 'EDITED' | 'AUDIENCE_CHANGED' | 'RETRACTED' | 'RESTORED' | string;
  title: string;
  message: string;
  type: string;
  linkUrl?: string | null;
  audienceSnapshot?: Record<string, unknown> | null;
  reason?: string | null;
  actorUserId: string;
  createdAt: string;
  actor?: NotificationBulletinActor | null;
}

export interface NotificationBulletinCommentItem {
  id: string;
  bulletinId: string;
  authorId: string;
  content: string;
  bulletinVersion: number;
  createdAt: string;
  updatedAt: string;
  author?: NotificationBulletinActor | null;
}

export interface NotificationBulletinRecipientRow {
  id: string;
  bulletinId: string;
  userId: string;
  isActive: boolean;
  deliveredAt: string;
  readAt?: string | null;
  readVersion: number;
  acknowledgedAt?: string | null;
  acknowledgedVersion: number;
  user?: NotificationBulletinActor | null;
}

export interface NotificationBulletinDetail extends Omit<NotificationBulletinItem, 'commentCount' | 'revisionCount'> {
  isRetractedView?: boolean;
  canManage: boolean;
  comments: NotificationBulletinCommentItem[];
  revisions?: NotificationBulletinRevisionItem[];
  recipients?: NotificationBulletinRecipientRow[];
  restoredBy?: NotificationBulletinActor | null;
}

export interface NotificationBulletinsListResponse {
  items: NotificationBulletinItem[];
  total: number;
  unreadCount: number;
  pendingAckCount: number;
  canManage: boolean;
  retractedIds: string[];
  limit: number;
  offset: number;
}

export interface GloballyHiddenSystemAlertItem {
  id: string;
  alertKey: string;
  scope: string;
  route?: string | null;
  title?: string | null;
  status: string;
  reason?: string | null;
  hiddenAt?: string | null;
  restoredAt?: string | null;
  actor?: NotificationBulletinActor | null;
}

export function getNotificationAudienceOptions(): Promise<NotificationAudienceOptions> {
  return apiFetch('/notifications/audience-options');
}

export function listNotificationBulletins(params?: {
  status?: 'all' | 'PUBLISHED' | 'RETRACTED';
  includeRetracted?: boolean;
  requiresAckOnly?: boolean;
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<NotificationBulletinsListResponse> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.includeRetracted) qs.set('includeRetracted', 'true');
  if (params?.requiresAckOnly) qs.set('requiresAckOnly', 'true');
  if (params?.search) qs.set('search', params.search);
  if (params?.limit != null) qs.set('limit', String(params.limit));
  if (params?.offset != null) qs.set('offset', String(params.offset));
  const query = qs.toString();
  return apiFetch(`/notifications/bulletins${query ? `?${query}` : ''}`);
}

export function getNotificationBulletin(id: string): Promise<NotificationBulletinDetail> {
  return apiFetch(`/notifications/bulletins/${encodeURIComponent(id)}`);
}

export function createNotificationBulletin(body: {
  title: string;
  message: string;
  type?: string;
  linkUrl?: string;
  sourceType?: string;
  sourceId?: string;
  audienceScope?: 'ALL' | 'TARGETED';
  targetDepartmentIds?: string[];
  targetRoles?: string[];
  targetUserIds?: string[];
  requiresAck?: boolean;
  allowComments?: boolean;
  isPinned?: boolean;
}): Promise<NotificationBulletinItem> {
  return apiFetch('/notifications/bulletins', {
    method: 'POST',
    body,
  });
}

export function updateNotificationBulletin(
  id: string,
  body: {
    title?: string;
    message?: string;
    type?: string;
    linkUrl?: string | null;
    requiresAck?: boolean;
    allowComments?: boolean;
    isPinned?: boolean;
    reason?: string;
  },
): Promise<NotificationBulletinItem> {
  return apiFetch(`/notifications/bulletins/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  });
}

export function updateNotificationBulletinAudience(
  id: string,
  body: {
    audienceScope: 'ALL' | 'TARGETED';
    targetDepartmentIds?: string[];
    targetRoles?: string[];
    targetUserIds?: string[];
    reason?: string;
  },
): Promise<NotificationBulletinItem & { recipientCount: number; addedCount: number; removedCount: number }> {
  return apiFetch(`/notifications/bulletins/${encodeURIComponent(id)}/audience`, {
    method: 'PATCH',
    body,
  });
}

export function retractNotificationBulletin(
  id: string,
  reason?: string,
): Promise<NotificationBulletinItem & { alreadyRetracted?: boolean }> {
  return apiFetch(`/notifications/bulletins/${encodeURIComponent(id)}/retract`, {
    method: 'POST',
    body: reason ? { reason } : {},
  });
}

export function restoreNotificationBulletin(
  id: string,
  reason?: string,
): Promise<NotificationBulletinItem> {
  return apiFetch(`/notifications/bulletins/${encodeURIComponent(id)}/restore`, {
    method: 'POST',
    body: reason ? { reason } : {},
  });
}

export function markNotificationBulletinRead(
  id: string,
): Promise<{ read: boolean; version: number; readAt?: string; isRecipient: boolean }> {
  return apiFetch(`/notifications/bulletins/${encodeURIComponent(id)}/read`, {
    method: 'POST',
  });
}

export function acknowledgeNotificationBulletin(
  id: string,
): Promise<{ acknowledged: boolean; version: number; acknowledgedAt: string }> {
  return apiFetch(`/notifications/bulletins/${encodeURIComponent(id)}/ack`, {
    method: 'POST',
  });
}

export function addNotificationBulletinComment(
  id: string,
  content: string,
): Promise<NotificationBulletinCommentItem> {
  return apiFetch(`/notifications/bulletins/${encodeURIComponent(id)}/comments`, {
    method: 'POST',
    body: { content },
  });
}

export function deleteNotificationBulletinComment(
  bulletinId: string,
  commentId: string,
): Promise<{ deleted: boolean; id: string }> {
  return apiFetch(
    `/notifications/bulletins/${encodeURIComponent(bulletinId)}/comments/${encodeURIComponent(commentId)}`,
    { method: 'DELETE' },
  );
}

export function listGloballyHiddenSystemAlerts(): Promise<{
  items: GloballyHiddenSystemAlertItem[];
  total: number;
}> {
  return apiFetch('/notifications/alerts/global-hidden');
}

export function hideSystemAlertGlobally(body: {
  alertKey: string;
  route?: string;
  title?: string;
  fingerprint?: string;
  reason?: string;
}): Promise<GloballyHiddenSystemAlertItem> {
  return apiFetch('/notifications/alerts/global-hide', {
    method: 'POST',
    body,
  });
}

export function restoreSystemAlertGlobally(body: {
  alertKey: string;
  reason?: string;
}): Promise<GloballyHiddenSystemAlertItem> {
  return apiFetch('/notifications/alerts/global-restore', {
    method: 'POST',
    body,
  });
}

// ══════════════════════════════════════════════════════════════════════════
// فاز ۵: فرم‌های قابل تنظیم، گردش تأیید، دبیرخانه و کارتابل اداری
// ══════════════════════════════════════════════════════════════════════════

export interface OfficeUserBrief {
  id: string;
  fullName: string;
  username: string;
  role?: string;
}

export interface WorkflowFieldSchemaItem {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'date' | 'select';
  required?: boolean;
  options?: string[];
}

export interface WorkflowStepTemplateItem {
  id?: string;
  stepOrder: number;
  title: string;
  approverKind: 'SUPERVISOR' | 'DEPARTMENT_MANAGER' | 'ROLE' | 'PERMISSION' | 'USER';
  approverRole?: string | null;
  approverPermission?: string | null;
  approverUserId?: string | null;
  approverUser?: OfficeUserBrief | null;
  slaHours?: number | null;
  allowDelegate?: boolean;
}

export interface WorkflowTemplateItem {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  category: string;
  confidentiality: 'NORMAL' | 'RESTRICTED' | 'CONFIDENTIAL' | string;
  fieldSchema?: WorkflowFieldSchemaItem[] | null;
  isActive: boolean;
  steps: WorkflowStepTemplateItem[];
}

export interface AdminRequestStepItem {
  id: string;
  stepOrder: number;
  title: string;
  approverKind: string;
  approverUserId?: string | null;
  approverRole?: string | null;
  approverPermission?: string | null;
  delegatedToUserId?: string | null;
  status: 'WAITING' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'RETURNED' | 'SKIPPED' | string;
  decidedById?: string | null;
  decidedAt?: string | null;
  comment?: string | null;
  dueAt?: string | null;
  approverUser?: OfficeUserBrief | null;
  delegatedToUser?: OfficeUserBrief | null;
  decidedBy?: OfficeUserBrief | null;
}

export interface AdminRequestHistoryItem {
  id: string;
  action: string;
  stepOrder?: number | null;
  fromStatus?: string | null;
  toStatus?: string | null;
  reason?: string | null;
  createdAt: string;
  actor?: OfficeUserBrief | null;
}

export interface AdminRequestItem {
  id: string;
  requestNumber: string;
  templateId?: string | null;
  category: string;
  title: string;
  description?: string | null;
  formData?: Record<string, unknown> | null;
  confidentiality: 'NORMAL' | 'RESTRICTED' | 'CONFIDENTIAL' | string;
  priority: 'NORMAL' | 'HIGH' | 'URGENT' | string;
  status: string;
  currentStepOrder: number;
  version: number;
  requesterUserId: string;
  sourceType?: string | null;
  sourceId?: string | null;
  submittedAt: string;
  decidedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  template?: { id: string; code: string; name: string; fieldSchema?: WorkflowFieldSchemaItem[] } | null;
  requester?: OfficeUserBrief | null;
  department?: { id: string; name: string; code: string } | null;
  steps?: AdminRequestStepItem[];
  history?: AdminRequestHistoryItem[];
  canActCurrentStep?: boolean;
  canResubmit?: boolean;
  canCancel?: boolean;
}

export interface CorrespondenceReferralItem {
  id: string;
  correspondenceId: string;
  fromUserId: string;
  toUserId: string;
  instruction: string;
  dueAt?: string | null;
  status: 'OPEN' | 'SEEN' | 'DONE' | string;
  seenAt?: string | null;
  doneAt?: string | null;
  responseNote?: string | null;
  createdAt: string;
  fromUser?: OfficeUserBrief | null;
  toUser?: OfficeUserBrief | null;
  correspondence?: {
    id: string;
    registryNumber: string;
    direction: string;
    subject: string;
    priority: string;
    confidentiality: string;
    status: string;
    createdAt: string;
  };
}

export interface CorrespondenceItem {
  id: string;
  registryNumber: string;
  direction: 'INTERNAL' | 'INCOMING' | 'OUTGOING' | string;
  subject: string;
  body: string;
  confidentiality: 'NORMAL' | 'RESTRICTED' | 'CONFIDENTIAL' | string;
  priority: 'NORMAL' | 'HIGH' | 'URGENT' | string;
  status: 'REGISTERED' | 'IN_PROGRESS' | 'ANSWERED' | 'ARCHIVED' | string;
  senderName?: string | null;
  recipientName?: string | null;
  archiveCode?: string | null;
  archivedAt?: string | null;
  parentId?: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy?: OfficeUserBrief | null;
  senderUser?: OfficeUserBrief | null;
  archivedBy?: OfficeUserBrief | null;
  department?: { id: string; name: string; code: string } | null;
  parent?: { id: string; registryNumber: string; subject: string } | null;
  replies?: Array<{
    id: string;
    registryNumber: string;
    subject: string;
    direction: string;
    status: string;
    createdAt: string;
    createdBy?: OfficeUserBrief | null;
  }>;
  referrals?: CorrespondenceReferralItem[];
  canArchive?: boolean;
  _count?: { replies: number; referrals: number };
}

export interface OfficeKartablResponse {
  pendingApprovals: Array<{
    stepId: string;
    stepOrder: number;
    stepTitle: string;
    dueAt?: string | null;
    request: {
      id: string;
      requestNumber: string;
      title: string;
      category: string;
      priority: string;
      confidentiality: string;
      status: string;
      version: number;
      requester?: OfficeUserBrief | null;
      department?: { id: string; name: string; code: string } | null;
      sourceType?: string | null;
      sourceId?: string | null;
      createdAt: string;
    };
  }>;
  openReferrals: CorrespondenceReferralItem[];
  myActiveRequests: AdminRequestItem[];
  counts: {
    pendingApprovals: number;
    openReferrals: number;
    myReturned: number;
    myActiveRequests: number;
    totalActionRequired: number;
  };
  capabilities: {
    canManageOffice: boolean;
    canRegisterCorrespondence: boolean;
  };
}

export function getOfficeKartabl(): Promise<OfficeKartablResponse> {
  return apiFetch('/office/kartabl');
}

export function listWorkflowTemplates(
  includeInactive = false,
): Promise<{ items: WorkflowTemplateItem[]; canManage: boolean }> {
  return apiFetch(`/office/templates${includeInactive ? '?includeInactive=true' : ''}`);
}

export function createWorkflowTemplate(body: {
  code: string;
  name: string;
  description?: string;
  category?: string;
  confidentiality?: string;
  fieldSchema?: WorkflowFieldSchemaItem[];
  steps: Array<{
    stepOrder: number;
    title: string;
    approverKind: 'SUPERVISOR' | 'DEPARTMENT_MANAGER' | 'ROLE' | 'PERMISSION' | 'USER';
    approverRole?: string;
    approverPermission?: string;
    approverUserId?: string;
    slaHours?: number;
    allowDelegate?: boolean;
  }>;
}): Promise<WorkflowTemplateItem> {
  return apiFetch('/office/templates', { method: 'POST', body });
}

export function listAdminRequests(params?: {
  scope?: 'all' | 'mine' | 'approvals';
  status?: string;
  category?: string;
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<{ items: AdminRequestItem[]; total: number; limit: number; offset: number }> {
  const qs = new URLSearchParams();
  if (params?.scope) qs.set('scope', params.scope);
  if (params?.status) qs.set('status', params.status);
  if (params?.category) qs.set('category', params.category);
  if (params?.search) qs.set('search', params.search);
  if (params?.limit != null) qs.set('limit', String(params.limit));
  if (params?.offset != null) qs.set('offset', String(params.offset));
  const q = qs.toString();
  return apiFetch(`/office/requests${q ? `?${q}` : ''}`);
}

export function createAdminRequest(body: {
  templateId?: string;
  category?: string;
  title: string;
  description?: string;
  formData?: Record<string, unknown>;
  confidentiality?: string;
  priority?: string;
  departmentId?: string;
  sourceType?: string;
  sourceId?: string;
  idempotencyKey?: string;
}): Promise<AdminRequestItem & { deduplicated?: boolean }> {
  return apiFetch('/office/requests', { method: 'POST', body });
}

export function getAdminRequestDetail(id: string): Promise<AdminRequestItem> {
  return apiFetch(`/office/requests/${encodeURIComponent(id)}`);
}

export function decideAdminRequest(
  id: string,
  body: { action: 'APPROVE' | 'REJECT' | 'RETURN'; comment?: string; expectedVersion?: number },
): Promise<{ id: string; status: string; version: number; currentStepOrder: number }> {
  return apiFetch(`/office/requests/${encodeURIComponent(id)}/decide`, {
    method: 'POST',
    body,
  });
}

export function resubmitAdminRequest(
  id: string,
  body: { title?: string; description?: string; formData?: Record<string, unknown>; comment?: string },
): Promise<AdminRequestItem> {
  return apiFetch(`/office/requests/${encodeURIComponent(id)}/resubmit`, {
    method: 'POST',
    body,
  });
}

export function delegateAdminRequestStep(
  id: string,
  body: { toUserId: string; reason?: string },
): Promise<{ delegated: boolean; stepOrder: number; delegatedToUserId: string }> {
  return apiFetch(`/office/requests/${encodeURIComponent(id)}/delegate`, {
    method: 'POST',
    body,
  });
}

export function cancelAdminRequest(
  id: string,
  reason?: string,
): Promise<AdminRequestItem> {
  return apiFetch(`/office/requests/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    body: reason ? { reason } : {},
  });
}

export function listCorrespondences(params?: {
  direction?: string;
  status?: string;
  confidentiality?: string;
  includeArchived?: boolean;
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<{ items: CorrespondenceItem[]; total: number; canRegister: boolean; limit: number; offset: number }> {
  const qs = new URLSearchParams();
  if (params?.direction) qs.set('direction', params.direction);
  if (params?.status) qs.set('status', params.status);
  if (params?.confidentiality) qs.set('confidentiality', params.confidentiality);
  if (params?.includeArchived) qs.set('includeArchived', 'true');
  if (params?.search) qs.set('search', params.search);
  if (params?.limit != null) qs.set('limit', String(params.limit));
  if (params?.offset != null) qs.set('offset', String(params.offset));
  const q = qs.toString();
  return apiFetch(`/office/correspondence${q ? `?${q}` : ''}`);
}

export function createCorrespondence(body: {
  direction?: 'INTERNAL' | 'INCOMING' | 'OUTGOING';
  subject: string;
  body: string;
  confidentiality?: string;
  priority?: string;
  senderName?: string;
  recipientName?: string;
  departmentId?: string;
  parentId?: string;
  linkedRequestId?: string;
  initialReferToUserIds?: string[];
  initialInstruction?: string;
}): Promise<CorrespondenceItem> {
  return apiFetch('/office/correspondence', { method: 'POST', body });
}

export function getCorrespondenceDetail(id: string): Promise<CorrespondenceItem> {
  return apiFetch(`/office/correspondence/${encodeURIComponent(id)}`);
}

export function referCorrespondence(
  id: string,
  body: { toUserIds: string[]; instruction: string; dueAt?: string },
): Promise<{ count: number; items: CorrespondenceReferralItem[] }> {
  return apiFetch(`/office/correspondence/${encodeURIComponent(id)}/refer`, {
    method: 'POST',
    body,
  });
}

export function respondToCorrespondenceReferral(
  referralId: string,
  body: { status: 'SEEN' | 'DONE'; responseNote?: string },
): Promise<CorrespondenceReferralItem> {
  return apiFetch(`/office/correspondence/referrals/${encodeURIComponent(referralId)}`, {
    method: 'PATCH',
    body,
  });
}

export function archiveCorrespondence(
  id: string,
  body?: { archiveCode?: string; reason?: string },
): Promise<CorrespondenceItem> {
  return apiFetch(`/office/correspondence/${encodeURIComponent(id)}/archive`, {
    method: 'POST',
    body: body ?? {},
  });
}

// ══════════════════════════════════════════════════════════════════════════
// فازهای ۶ تا ۹: خلاصهٔ پروندهٔ پرسنل، خرابی و حافظه ایستگاه، KPI کیفیت، نمای مدیر و تقویم یکپارچه
// ══════════════════════════════════════════════════════════════════════════

export function getEmployeeSummary(
  employeeId: string,
  params?: { from?: string; to?: string; year?: number },
): Promise<any> {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  if (params?.year != null) qs.set('year', String(params.year));
  const q = qs.toString();
  return apiFetch(`/hr/employees/${encodeURIComponent(employeeId)}/summary${q ? `?${q}` : ''}`);
}

export function createEmployeeProfileRecord(
  employeeId: string,
  body: {
    kind: string;
    title: string;
    description?: string;
    stationCode?: string;
    level?: string;
    eventDate?: string;
    expiresAt?: string;
    isConfidential?: boolean;
  },
): Promise<any> {
  return apiFetch(`/hr/employees/${encodeURIComponent(employeeId)}/records`, {
    method: 'POST',
    body,
  });
}

export function deleteEmployeeProfileRecord(recordId: string): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(`/hr/records/${encodeURIComponent(recordId)}`, {
    method: 'DELETE',
  });
}

export function getDailyAttendance(params?: {
  date?: string;
  from?: string;
  to?: string;
  departmentId?: string;
}): Promise<{ items: T.EmployeeAttendanceRow[]; total: number }> {
  const qs = new URLSearchParams();
  if (params?.date) qs.set('date', params.date);
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  if (params?.departmentId) qs.set('departmentId', params.departmentId);
  const q = qs.toString();
  return apiFetch<{ items: T.EmployeeAttendanceRow[]; total: number }>(
    `/hr/attendance${q ? `?${q}` : ''}`,
  );
}

export function getEmployeeAttendance(
  employeeId: string,
  params?: { from?: string; to?: string },
): Promise<T.EmployeeAttendanceResponse> {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  const q = qs.toString();
  return apiFetch<T.EmployeeAttendanceResponse>(
    `/hr/employees/${encodeURIComponent(employeeId)}/attendance${q ? `?${q}` : ''}`,
  );
}

export function upsertEmployeeAttendance(
  body: T.UpsertAttendanceDto,
): Promise<T.EmployeeAttendanceRow> {
  return apiFetch<T.EmployeeAttendanceRow>('/hr/attendance', {
    method: 'PUT',
    body,
  });
}

export function submitLeaveWithWorkflow(body: {
  employeeId?: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  hours?: number;
  startTime?: string;
  endTime?: string;
  reason?: string;
  medicalCertUrl?: string;
  idempotencyKey?: string;
}): Promise<any> {
  return apiFetch('/hr/leaves/workflow', { method: 'POST', body });
}

export function decideLeaveWorkflow(
  leaveId: string,
  body: { action: 'APPROVE' | 'REJECT' | 'RETURN'; comment?: string; expectedVersion?: number },
): Promise<any> {
  return apiFetch(`/hr/leaves/${encodeURIComponent(leaveId)}/decide`, { method: 'POST', body });
}

export function submitAdvanceWithWorkflow(body: {
  employeeId?: string;
  amount: number;
  periodYear: number;
  periodMonth: number;
  reason?: string;
  paymentMethod?: string;
  idempotencyKey?: string;
}): Promise<any> {
  return apiFetch('/hr/advances/workflow', { method: 'POST', body });
}

export function decideAdvanceWorkflow(
  advanceId: string,
  body: { action: 'APPROVE' | 'REJECT' | 'RETURN'; comment?: string; expectedVersion?: number },
): Promise<any> {
  return apiFetch(`/hr/advances/${encodeURIComponent(advanceId)}/decide`, { method: 'POST', body });
}

export function markAdvancePaid(
  advanceId: string,
  body: { treasuryAccountId?: string; paidDate?: string; trackingCode?: string; paymentMethod?: string; managerNotes?: string },
): Promise<any> {
  return apiFetch(`/hr/advances/${encodeURIComponent(advanceId)}/pay`, { method: 'POST', body });
}

export function getWorkshopQualityKpis(params?: {
  from?: string;
  to?: string;
  stationCode?: string;
  userId?: string;
}): Promise<any> {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  if (params?.stationCode) qs.set('stationCode', params.stationCode);
  if (params?.userId) qs.set('userId', params.userId);
  const q = qs.toString();
  return apiFetch(`/wood-industry/quality-kpis${q ? `?${q}` : ''}`);
}

export function getManagerOverview(params?: { from?: string; to?: string }): Promise<any> {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  const q = qs.toString();
  return apiFetch(`/dashboard/manager-overview${q ? `?${q}` : ''}`);
}

export function getUnifiedCalendarFeed(params: {
  from: string;
  to: string;
  includeLeaves?: boolean;
  includeShifts?: boolean;
  includeInstallations?: boolean;
  includeAppointments?: boolean;
}): Promise<{
  items: Array<{
    id: string;
    kind: 'LEAVE' | 'SHIFT' | 'INSTALLATION' | 'APPOINTMENT';
    title: string;
    startTime: string;
    endTime: string;
    allDay?: boolean;
    status?: string;
    stationCode?: string;
    employeeName?: string;
    readOnly: boolean;
  }>;
}> {
  const qs = new URLSearchParams({ from: params.from, to: params.to });
  if (params.includeLeaves === false) qs.set('includeLeaves', 'false');
  if (params.includeShifts === false) qs.set('includeShifts', 'false');
  if (params.includeInstallations === false) qs.set('includeInstallations', 'false');
  if (params.includeAppointments === false) qs.set('includeAppointments', 'false');
  return apiFetch(`/dashboard/unified-calendar?${qs.toString()}`);
}

export function getUnifiedOperationalReport(params?: {
  from?: string;
  to?: string;
}): Promise<any> {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  const q = qs.toString();
  return apiFetch(`/dashboard/unified-operational-report${q ? `?${q}` : ''}`);
}

export interface ChatAttachmentUploadResult {
  id: string;
  type: 'image' | 'file' | 'audio';
  url: string;
  name: string;
  size: string;
  mimeType: string;
}

/** آپلود فایل/تصویر/صوت پیوست پیام‌رسان — POST /notifications/messages/attachments */
export function uploadChatAttachment(file: File): Promise<ChatAttachmentUploadResult> {
  const fd = new FormData();
  fd.append('file', file);
  return apiFetch<ChatAttachmentUploadResult>('/notifications/messages/attachments', {
    method: 'POST',
    body: fd,
  });
}

function resolveChatAttachmentFetchUrl(urlOrPath: string): string {
  if (/^https?:\/\//i.test(urlOrPath)) return urlOrPath;
  if (urlOrPath.startsWith('/')) return `${apiUrl()}${urlOrPath}`;
  return `${apiUrl()}/notifications/messages/attachments/${encodeURIComponent(urlOrPath)}`;
}

export function isProtectedChatAttachmentUrl(url?: string | null): boolean {
  if (!url) return false;
  return /\/notifications\/messages\/attachments\/[0-9a-f-]{36}$/i.test(url);
}

const chatAttachmentBlobCache = new Map<string, string>();

async function fetchChatAttachmentBlob(urlOrPath: string): Promise<Blob> {
  const token = useAuthStore.getState().token;
  const res = await fetch(resolveChatAttachmentFetchUrl(urlOrPath), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: 'include',
  });
  if (!res.ok) {
    const parsed = (await parseJson(res)) as ApiErrorBody | null;
    throw new ApiException(
      res.status,
      parsed ?? {
        error: `HTTP_${res.status}`,
        message: defaultStatusMessage(res.status),
      },
    );
  }
  return res.blob();
}

/** دریافت احرازشدهٔ پیوست پیام‌رسان و ساخت Blob URL (با کش در نشست جاری). */
export async function getChatAttachmentBlobUrl(urlOrPath: string): Promise<string> {
  const cached = chatAttachmentBlobCache.get(urlOrPath);
  if (cached) return cached;
  const blob = await fetchChatAttachmentBlob(urlOrPath);
  const objectUrl = URL.createObjectURL(blob);
  chatAttachmentBlobCache.set(urlOrPath, objectUrl);
  return objectUrl;
}

/** دانلود احرازشدهٔ پیوست پیام‌رسان بدون نیاز به توکن در URL. */
export async function downloadChatAttachment(
  urlOrPath: string,
  fileName = 'attachment',
): Promise<void> {
  const blob = await fetchChatAttachmentBlob(urlOrPath);
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export interface ChatGroupMemberInfo {
  id: string;
  fullName: string;
  username: string;
  role: string;
  avatarAssetId?: string | null;
}

export interface ProjectGroupSettings {
  showProductionProgress: boolean;
  showMeasurements: boolean;
  showProjectPhotos: boolean;
  showOrderNotes: boolean;
  showCustomerName: boolean;
  showCustomerPhoneToManagers: boolean;
  showDeliveryInfo: boolean;
  allowMemberUploads: boolean;
}

export interface ProjectGroupPhotoItem {
  id: string;
  assetId: string | null;
  source: 'GROUP' | 'STAGE' | 'POST';
  title: string;
  notes?: string | null;
  url: string;
  stationCode?: string | null;
  uploaderName?: string | null;
  createdAt: string;
  canDelete: boolean;
}

export interface ProjectGroupMeasurementItem {
  id: string;
  title: string;
  dimensions?: string | null;
  notes?: string | null;
  attachmentUrl?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  createdByName?: string | null;
  createdAt: string;
  canDelete: boolean;
}

export interface ChatGroupRow {
  id: string;
  channelId: string;
  name: string;
  description: string | null;
  icon: string;
  createdById: string;
  createdBy: { id: string; fullName: string } | null;
  productionOrderId?: string | null;
  productionOrderCode?: string | null;
  productionOrderStatus?: string | null;
  projectSettings?: ProjectGroupSettings | null;
  createdAt: string;
  updatedAt: string;
  isCreator: boolean;
  canManage?: boolean;
  memberCount: number;
  members: ChatGroupMemberInfo[];
}

export interface ProjectGroupInfoResponse {
  group: {
    id: string;
    channelId: string;
    name: string;
    memberCount: number;
    members: Array<{
      id: string;
      fullName: string;
      username: string;
      role: string;
      jobTitle?: string | null;
      avatarAssetId?: string | null;
    }>;
  };
  viewer: {
    isManager: boolean;
    canManage: boolean;
    canUploadAssets: boolean;
  };
  settings: ProjectGroupSettings;
  order: {
    id: string;
    code: string;
    projectTitle?: string | null;
    productName?: string | null;
    targetQuantity: number;
    status: string;
    currentStage?: string | null;
    progressPercent: number;
    priority: number;
    startDate?: string | null;
    dueDate?: string | null;
    estimatedCompletionDate?: string | null;
    isDelayed: boolean;
    isPaused: boolean;
    pauseReason?: string | null;
    customerType?: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
    endClientName?: string | null;
    deliveryDestination?: string | null;
    deliveryAddress?: string | null;
    hardwareScope?: string | null;
    requiredServices: string[];
    assignedInstaller?: string | null;
    installerPhone?: string | null;
    notes?: string | null;
  };
  route: Array<{
    stationCode: string;
    stationName: string;
    isCurrent: boolean;
    isCompleted: boolean;
    assignedUserName?: string | null;
  }>;
  cuttingList: {
    totalRows: number;
    totalPieces: number;
    cncCount: number;
    edgeBandedCount: number;
    items: Array<{
      id: string;
      partName: string;
      materialType: string;
      dimensions: string;
      thicknessMm: number;
      quantity: number;
      edgeBanding?: string | null;
      requiresCnc: boolean;
      currentStationCode?: string | null;
      status: string;
    }>;
  };
  profiles: Array<{
    id: string;
    itemType: string;
    title: string;
    dimensions?: string | null;
    quantity: number;
    unit?: string | null;
    status?: string | null;
    notes?: string | null;
  }>;
  measurements: ProjectGroupMeasurementItem[];
  photos: ProjectGroupPhotoItem[];
  collaborators: Array<{
    id: string;
    stationCode: string;
    userId: string;
    operatorName: string;
    role: string;
    status: string;
  }>;
  recentUpdates: Array<{
    id: string;
    stationCode: string;
    title: string;
    notes?: string | null;
    photos?: string[];
    photosCount: number;
    operatorName?: string | null;
    createdAt: string;
  }>;
}

export interface DefaultChatChannelRow {
  id: string;
  name: string;
  description: string | null;
  icon: string;
}

export function listDefaultChatChannels(): Promise<DefaultChatChannelRow[]> {
  return apiFetch<DefaultChatChannelRow[]>('/notifications/default-channels');
}

export function updateDefaultChatChannel(
  channelId: string,
  dto: { name?: string; description?: string; icon?: string },
): Promise<DefaultChatChannelRow> {
  return apiFetch<DefaultChatChannelRow>(
    `/notifications/default-channels/${encodeURIComponent(channelId)}`,
    { method: 'PATCH', body: dto },
  );
}

export function listChatGroups(): Promise<ChatGroupRow[]> {
  return apiFetch<ChatGroupRow[]>('/notifications/groups');
}

export function getProjectGroupInfo(groupId: string): Promise<ProjectGroupInfoResponse> {
  return apiFetch<ProjectGroupInfoResponse>(
    `/notifications/groups/${encodeURIComponent(groupId)}/project-info`,
  );
}

export function updateProjectGroupSettings(
  groupId: string,
  dto: Partial<ProjectGroupSettings>,
): Promise<{ groupId: string; settings: ProjectGroupSettings }> {
  return apiFetch<{ groupId: string; settings: ProjectGroupSettings }>(
    `/notifications/groups/${encodeURIComponent(groupId)}/project-settings`,
    { method: 'PATCH', body: dto },
  );
}

export function createProjectGroupAsset(
  groupId: string,
  dto: {
    kind: 'PHOTO' | 'MEASUREMENT';
    title: string;
    dimensions?: string;
    notes?: string;
    attachmentUrl?: string;
  },
): Promise<ProjectGroupMeasurementItem> {
  return apiFetch<ProjectGroupMeasurementItem>(
    `/notifications/groups/${encodeURIComponent(groupId)}/project-assets`,
    { method: 'POST', body: dto },
  );
}

export function deleteProjectGroupAsset(
  groupId: string,
  assetId: string,
): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>(
    `/notifications/groups/${encodeURIComponent(groupId)}/project-assets/${encodeURIComponent(assetId)}`,
    { method: 'DELETE' },
  );
}

export function getChatGroupByOrder(
  orderId: string,
): Promise<{ id: string; channelId: string; name: string; memberCount: number } | null> {
  return apiFetch<{ id: string; channelId: string; name: string; memberCount: number } | null>(
    `/notifications/groups/by-order/${encodeURIComponent(orderId)}`,
  );
}

export function openOrderProjectChatGroup(
  orderId: string,
): Promise<{ id: string; channelId: string; name: string; memberCount: number; created: boolean }> {
  return apiFetch<{ id: string; channelId: string; name: string; memberCount: number; created: boolean }>(
    `/notifications/groups/by-order/${encodeURIComponent(orderId)}/open`,
    { method: 'POST' },
  );
}

export function ensureOrderProjectGroup(
  orderId: string,
): Promise<{ id: string; channelId: string; name: string; memberCount: number; created: boolean }> {
  return apiFetch<{ id: string; channelId: string; name: string; memberCount: number; created: boolean }>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/project-group`,
    { method: 'POST' },
  );
}

export function createChatGroup(dto: {
  name: string;
  description?: string;
  icon?: string;
  memberIds?: string[];
}): Promise<ChatGroupRow> {
  return apiFetch<ChatGroupRow>('/notifications/groups', {
    method: 'POST',
    body: dto,
  });
}

export function updateChatGroup(
  id: string,
  dto: {
    name?: string;
    description?: string;
    icon?: string;
    memberIds?: string[];
  },
): Promise<ChatGroupRow> {
  return apiFetch<ChatGroupRow>(`/notifications/groups/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: dto,
  });
}

export function deleteChatGroup(id: string): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>(`/notifications/groups/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function leaveChatGroup(id: string): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>(`/notifications/groups/${encodeURIComponent(id)}/leave`, {
    method: 'POST',
  });
}

// ───────────────────────── صنایع چوب: رهگیری و سفارشات مشتری ─────────────────────────
export function lookupCustomer(params: { phone?: string; name?: string }): Promise<{
  normalizedPhone: string | null;
  exactMatch: T.Customer | null;
  similarCustomers: T.Customer[];
}> {
  const qs = new URLSearchParams();
  if (params.phone) qs.set("phone", params.phone);
  if (params.name) qs.set("name", params.name);
  return apiFetch(`/sales/customers/lookup?${qs.toString()}`);
}

export function getPendingReleaseOrders(): Promise<T.WoodProductionOrderSummary[]> {
  return apiFetch("/wood-industry/orders/pending-release");
}

export function getVoucherReconciliation() {
  return apiFetch<{
    ok: boolean; generatedAt: string; journal: { vouchers: number; unbalanced: number };
    accounts: { account: string; label: string; fromVouchers: number; fromOperations: number | null; difference: number | null }[];
    customers: { customerId: string; fromVouchers: number; fromOperations: number; difference: number }[];
    coverage: { sourceType: string; label: string; documents: number; vouchers: number; ok: boolean }[];
  }>("/vouchers/reconcile");
}

export function getDailyTracking(day: string) {
  const start = new Date(day + "T00:00:00");
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const params = new URLSearchParams({ start: start.toISOString(), end: end.toISOString() });
  return apiFetch<{ orders: T.WoodProductionOrderSummary[]; staff: { id: string | null; name: string; count: number }[] }>(`/wood-industry/daily-tracking?${params}`);
}

export function getWoodOrders(params?: {
  customerName?: string;
  customerId?: string;
  referrerId?: string;
  intakeStage?: T.OrderIntakeStage;
}): Promise<T.WoodProductionOrderSummary[]> {
  const qs = new URLSearchParams();
  if (params?.customerId) qs.set("customerId", params.customerId);
  if (params?.referrerId) qs.set("referrerId", params.referrerId);
  if (params?.customerName) qs.set("customerName", params.customerName);
  if (params?.intakeStage) qs.set("intakeStage", params.intakeStage);
  const qStr = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<T.WoodProductionOrderSummary[]>(`/wood-industry/orders${qStr}`);
}

export function getWoodOrder(id: string): Promise<any> {
  return apiFetch(`/wood-industry/orders/${encodeURIComponent(id)}`);
}

export function getOrderCncReview(id: string): Promise<T.OrderCncReviewResponse> {
  return apiFetch<T.OrderCncReviewResponse>(`/wood-industry/orders/${encodeURIComponent(id)}/cnc-review`);
}

export function approveOrderCncOps(
  id: string,
  body: T.ApproveOrderCncOpsDto,
): Promise<T.ApproveOrderCncOpsResponse> {
  return apiFetch<T.ApproveOrderCncOpsResponse>(
    `/wood-industry/orders/${encodeURIComponent(id)}/cnc-approval`,
    {
      method: 'POST',
      body,
    },
  );
}

export function generateTrackingToken(orderId: string): Promise<{ trackingToken: string; url: string }> {
  return apiFetch<{ trackingToken: string; url: string }>(`/wood-industry/orders/${encodeURIComponent(orderId)}/tracking-token`, {
    method: 'POST',
  });
}

export function updateOrderProgress(
  orderId: string,
  body: { progressPercent: number; estimatedCompletionDate?: string },
): Promise<any> {
  return apiFetch(`/wood-industry/orders/${encodeURIComponent(orderId)}/progress`, {
    method: 'PATCH',
    body,
  });
}

export interface PendingWorkshopPiece {
  name: string;
  index: number;
  station: string;
  reason: string;
}

export function finishWorkshopPacking(orderId: string, stationCode: string, packedPieces: string[]) {
  return apiFetch<{ completed: boolean; pending: PendingWorkshopPiece[] }>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/finish-packing`,
    { method: "POST", body: { stationCode, packedPieces } },
  );
}

export function closeWoodOrder(orderId: string, notes?: string): Promise<any> {
  return apiFetch(`/wood-industry/orders/${encodeURIComponent(orderId)}/close`, {
    method: 'POST',
    body: { notes },
  });
}

export function reopenWoodOrder(orderId: string): Promise<any> {
  return apiFetch(`/wood-industry/orders/${encodeURIComponent(orderId)}/reopen`, {
    method: 'POST',
  });
}

export function pauseWoodOrder(
  orderId: string,
  body: { isPaused?: boolean; reason?: string },
): Promise<any> {
  return apiFetch(`/wood-industry/orders/${encodeURIComponent(orderId)}/pause`, {
    method: 'POST',
    body,
  });
}

export function deleteOrCancelWoodOrder(
  orderId: string,
  params?: { hardDelete?: boolean; reason?: string },
): Promise<{ success: boolean; message: string; order?: any }> {
  const qs = new URLSearchParams();
  if (params?.hardDelete) qs.set('hardDelete', 'true');
  if (params?.reason) qs.set('reason', params.reason);
  const qStr = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`/wood-industry/orders/${encodeURIComponent(orderId)}${qStr}`, {
    method: 'DELETE',
  });
}

export function addStageUpdate(orderId: string, body: T.CreateStageUpdateInput): Promise<T.ProductionStageUpdateRow> {
  return apiFetch<T.ProductionStageUpdateRow>(`/wood-industry/orders/${encodeURIComponent(orderId)}/stage-updates`, {
    method: 'POST',
    body,
  });
}

export function getStageUpdates(orderId: string): Promise<T.ProductionStageUpdateRow[]> {
  return apiFetch<T.ProductionStageUpdateRow[]>(`/wood-industry/orders/${encodeURIComponent(orderId)}/stage-updates`);
}

export function getPublicTracking(token: string): Promise<any> {
  return rawFetch(`/wood-industry/public/track/${encodeURIComponent(token)}`);
}

export function submitPublicOrderSatisfaction(
  token: string,
  body: {
    satisfactionScore: number;
    qualityScore?: number;
    installerScore?: number;
    timelinessScore?: number;
    wouldRecommend?: boolean;
    feedbackComment?: string;
    dissatisfactionReason?: string;
  },
): Promise<{
  followUp: T.AfterSalesFollowUpRow;
  ticketCreated: boolean;
  ticketNumber: string | null;
  pointsAwarded: number;
}> {
  return rawFetch(`/wood-industry/public/track/${encodeURIComponent(token)}/satisfaction`, {
    method: 'POST',
    body,
  });
}

export function sendTrackingLinkSms(orderId: string, mobile?: string): Promise<{
  success: boolean;
  mobile: string;
  trackingUrl: string;
  token: string;
  message: string;
  sentAt: string;
}> {
  return apiFetch(`/wood-industry/orders/${encodeURIComponent(orderId)}/send-tracking-sms`, {
    method: 'POST',
    body: { mobile },
  });
}

// ───────────────────────── رانندگان و ناوگان حمل‌ونقل ─────────────────────────
export function getDrivers(search?: string, activeOnly = false): Promise<T.DriverRow[]> {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (activeOnly) params.set('activeOnly', 'true');
  const qs = params.toString() ? `?${params.toString()}` : '';
  return apiFetch<T.DriverRow[]>(`/drivers${qs}`);
}

export function getDriver(id: string): Promise<T.DriverRow> {
  return apiFetch<T.DriverRow>(`/drivers/${encodeURIComponent(id)}`);
}

export function createDriver(body: T.CreateDriverInput): Promise<T.DriverRow> {
  return apiFetch<T.DriverRow>('/drivers', {
    method: 'POST',
    body,
  });
}

export function updateDriver(id: string, body: T.UpdateDriverInput): Promise<T.DriverRow> {
  return apiFetch<T.DriverRow>(`/drivers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  });
}

export function deleteDriver(id: string): Promise<any> {
  return apiFetch(`/drivers/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ───────────────────────── مدیریت مرخصی پرسنل ─────────────────────────
export function getLeaves(params?: {
  employeeId?: string;
  status?: string;
  leaveType?: string;
}): Promise<T.EmployeeLeaveRow[]> {
  const q = new URLSearchParams();
  if (params?.employeeId) q.set('employeeId', params.employeeId);
  if (params?.status) q.set('status', params.status);
  if (params?.leaveType) q.set('leaveType', params.leaveType);
  const qs = q.toString();
  return apiFetch<T.EmployeeLeaveRow[]>(`/hr/leaves${qs ? `?${qs}` : ''}`);
}

export function getLeaveBalance(
  employeeId: string,
  year?: number,
): Promise<T.LeaveBalance> {
  const qs = year ? `?year=${encodeURIComponent(year)}` : "";
  return apiFetch<T.LeaveBalance>(
    `/hr/leaves/balance/${encodeURIComponent(employeeId)}${qs}`,
  );
}

export function createLeave(body: {
  employeeId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  hours?: number;
  days?: number;
  reason?: string;
  medicalCertUrl?: string;
}): Promise<T.EmployeeLeaveRow> {
  return apiFetch<T.EmployeeLeaveRow>('/hr/leaves', {
    method: 'POST',
    body,
  });
}

export function updateLeaveStatus(
  id: string,
  body: { status: string; managerNotes?: string },
): Promise<T.EmployeeLeaveRow> {
  return apiFetch<T.EmployeeLeaveRow>(`/hr/leaves/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body,
  });
}

export function deleteLeave(id: string): Promise<any> {
  return apiFetch(`/hr/leaves/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ───────────────────────── مدیریت مساعده و وام پرسنل ─────────────────────────
export function getSalaryAdvances(params?: {
  employeeId?: string;
  periodYear?: number;
  periodMonth?: number;
  status?: string;
}): Promise<T.SalaryAdvanceRow[]> {
  const q = new URLSearchParams();
  if (params?.employeeId) q.set('employeeId', params.employeeId);
  if (params?.periodYear) q.set('periodYear', String(params.periodYear));
  if (params?.periodMonth) q.set('periodMonth', String(params.periodMonth));
  if (params?.status) q.set('status', params.status);
  const qs = q.toString();
  return apiFetch<T.SalaryAdvanceRow[]>(`/hr/advances${qs ? `?${qs}` : ''}`);
}

export function createSalaryAdvance(body: {
  employeeId: string;
  amount: number;
  periodYear: number;
  periodMonth: number;
  reason?: string;
  paymentMethod?: string;
  trackingCode?: string;
}): Promise<T.SalaryAdvanceRow> {
  return apiFetch<T.SalaryAdvanceRow>('/hr/advances', {
    method: 'POST',
    body,
  });
}

export function updateSalaryAdvanceStatus(
  id: string,
  body: { status: string; paidDate?: string },
): Promise<T.SalaryAdvanceRow> {
  return apiFetch<T.SalaryAdvanceRow>(`/hr/advances/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body,
  });
}

/** نرخ‌های قانونی حقوق (حداقل دستمزد، معافیت و پله‌های مالیات) برای یک سال. */
export function getPayrollSetting(year: number): Promise<T.PayrollSetting> {
  return apiFetch<T.PayrollSetting>(
    `/hr/payroll-settings?year=${encodeURIComponent(year)}`,
  );
}

export function updatePayrollSetting(
  year: number,
  body: T.UpdatePayrollSettingPayload,
): Promise<T.PayrollSetting> {
  return apiFetch<T.PayrollSetting>(
    `/hr/payroll-settings/${encodeURIComponent(year)}`,
    { method: 'PUT', body },
  );
}

// ───────────────────────── موتور BOM پارامتریک و خروجی برش ─────────────────────────
export function calculateParametricBom(body: T.ParametricBomDto): Promise<T.ParametricBomResult> {
  return apiFetch<T.ParametricBomResult>('/wood-industry/parametric-bom/calculate', {
    method: 'POST',
    body,
  });
}

export function applyParametricBomToOrder(
  orderId: string,
  body: T.ParametricBomDto,
): Promise<{ message: string; addedPartsCount: number }> {
  return apiFetch<{ message: string; addedPartsCount: number }>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/apply-parametric-bom`,
    {
      method: 'POST',
      body,
    },
  );
}

export function exportCutRiteCsv(orderId: string): Promise<{ csv: string; filename: string }> {
  return apiFetch<{ csv: string; filename: string }>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/export-cut-rite`,
  );
}

// ───────────────────────── امضای دیجیتال لمسی کارفرما ─────────────────────────
export function saveCustomerSignature(
  orderId: string,
  body: T.SaveCustomerSignatureDto,
): Promise<{ success: boolean; message: string }> {
  return apiFetch<{ success: boolean; message: string }>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/signature`,
    {
      method: 'POST',
      body,
    },
  );
}

export function savePublicSignature(
  token: string,
  body: T.SaveCustomerSignatureDto,
): Promise<{ success: boolean; message: string }> {
  return rawFetch<{ success: boolean; message: string }>(
    `/wood-industry/public/track/${encodeURIComponent(token)}/signature`,
    {
      method: 'POST',
      body,
    },
  );
}

// ───────────────────────── پوستر کاردو (نمایشگاه پروژه‌ها) ─────────────────────────
export function getProjectPosts(): Promise<T.ProjectPostRow[]> {
  return apiFetch<T.ProjectPostRow[]>('/wood-industry/posters');
}

export function createProjectPost(body: {
  productionOrderId?: string;
  title: string;
  description?: string;
  installerName?: string;
  category?: string;
  photos: string[];
}): Promise<T.ProjectPostRow> {
  return apiFetch<T.ProjectPostRow>('/wood-industry/posters', {
    method: 'POST',
    body,
  });
}

export function likeProjectPost(id: string): Promise<T.ProjectPostRow> {
  return apiFetch<T.ProjectPostRow>(`/wood-industry/posters/${encodeURIComponent(id)}/like`, {
    method: 'POST',
  });
}

export function addPostComment(
  id: string,
  body: { author: string; role?: string; text: string },
): Promise<T.ProjectPostCommentRow> {
  return apiFetch<T.ProjectPostCommentRow>(`/wood-industry/posters/${encodeURIComponent(id)}/comments`, {
    method: 'POST',
    body,
  });
}

// ───────────────────────── باشگاه مشتریان کاردو (Customer Loyalty Club) ─────────────────────────
export function getLoyaltyTiers(): Promise<T.CustomerLoyaltyTierRow[]> {
  return apiFetch<T.CustomerLoyaltyTierRow[]>('/customer-club/tiers');
}

export function createLoyaltyTier(body: Partial<T.CustomerLoyaltyTierRow>): Promise<T.CustomerLoyaltyTierRow> {
  return apiFetch<T.CustomerLoyaltyTierRow>('/customer-club/tiers', {
    method: 'POST',
    body,
  });
}

export function updateLoyaltyTier(id: string, body: Partial<T.CustomerLoyaltyTierRow>): Promise<T.CustomerLoyaltyTierRow> {
  return apiFetch<T.CustomerLoyaltyTierRow>(`/customer-club/tiers/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body,
  });
}

export function deleteLoyaltyTier(id: string): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>(`/customer-club/tiers/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function getClubSettings(): Promise<T.CustomerClubSettingsRow> {
  return apiFetch<T.CustomerClubSettingsRow>('/customer-club/settings');
}

export function updateClubSettings(body: Partial<T.CustomerClubSettingsRow>): Promise<T.CustomerClubSettingsRow> {
  return apiFetch<T.CustomerClubSettingsRow>('/customer-club/settings', {
    method: 'PUT',
    body,
  });
}

export function getCustomerClubProfile(customerId: string): Promise<T.CustomerClubProfile> {
  return apiFetch<T.CustomerClubProfile>(`/customer-club/customers/${encodeURIComponent(customerId)}/wallet`);
}

export function adjustCustomerPoints(
  customerId: string,
  body: { points: number; notes: string },
): Promise<{ success: boolean; newPoints: number; tier: T.CustomerLoyaltyTierRow | null; transaction: T.CustomerWalletTransactionRow }> {
  return apiFetch<{ success: boolean; newPoints: number; tier: T.CustomerLoyaltyTierRow | null; transaction: T.CustomerWalletTransactionRow }>(
    `/customer-club/customers/${encodeURIComponent(customerId)}/adjust-points`,
    {
      method: 'POST',
      body,
    },
  );
}

export function getClubMembers(filters?: {
  dormancy?: string;
  search?: string;
  onlyClubMembers?: boolean;
  sortBy?: 'priority' | 'inactivity' | 'points' | 'spend';
  page?: number;
  pageSize?: number;
}): Promise<T.CustomerClubMembersResponse> {
  const query = new URLSearchParams();
  if (filters?.dormancy) query.set('dormancy', filters.dormancy);
  if (filters?.search) query.set('search', filters.search);
  if (filters?.onlyClubMembers !== undefined) {
    query.set('onlyClubMembers', filters.onlyClubMembers ? 'true' : 'false');
  }
  if (filters?.sortBy) query.set('sortBy', filters.sortBy);
  if (filters?.page) query.set('page', String(filters.page));
  if (filters?.pageSize) query.set('pageSize', String(filters.pageSize));
  const qs = query.toString();
  return apiFetch<T.CustomerClubMembersResponse>(`/customer-club/members${qs ? `?${qs}` : ''}`);
}

export function getDormantPriorityQueue(limit = 50): Promise<T.CustomerClubMembersResponse> {
  return apiFetch<T.CustomerClubMembersResponse>(`/customer-club/dormant-priority?limit=${limit}`);
}

export function enrollCustomerInClub(
  customerId: string,
  body?: { notes?: string; awardWelcomePoints?: boolean },
): Promise<T.CustomerClubProfile> {
  return apiFetch<T.CustomerClubProfile>(
    `/customer-club/customers/${encodeURIComponent(customerId)}/enroll`,
    { method: 'POST', body: body ?? {} },
  );
}

export function grantReactivationBonus(
  customerId: string,
  body?: { points?: number; notes?: string; sendSms?: boolean; cooldownDays?: number },
): Promise<{
  success: boolean;
  pointsAwarded: number;
  newPoints: number;
  walletBalanceRials: number;
  dormancyMutedUntil: string;
  smsQueued: boolean;
}> {
  return apiFetch(
    `/customer-club/customers/${encodeURIComponent(customerId)}/reactivation-bonus`,
    { method: 'POST', body: body ?? {} },
  );
}

export function backfillInstalledToClub(): Promise<{ scanned: number; newlyEnrolled: number }> {
  return apiFetch('/customer-club/backfill-installed', { method: 'POST' });
}

// ───────────────────────── مدیریت ارتباط با مشتریان (CRM) ─────────────────────────
export function getCrmLeads(filters?: {
  page?: number;
  pageSize?: number;
  stage?: string;
  customerId?: string;
  assignedUserId?: string;
  priority?: string;
  search?: string;
  includeArchived?: boolean;
}): Promise<T.CrmLeadRow[]> {
  const query = new URLSearchParams();
  if (filters?.page) query.set('page', String(filters.page));
  if (filters?.pageSize) query.set('pageSize', String(filters.pageSize));
  if (filters?.stage) query.set('stage', filters.stage);
  if (filters?.customerId) query.set('customerId', filters.customerId);
  if (filters?.assignedUserId) query.set('assignedUserId', filters.assignedUserId);
  if (filters?.priority) query.set('priority', filters.priority);
  if (filters?.search) query.set('search', filters.search);
  if (filters?.includeArchived) query.set('includeArchived', '1');
  const qs = query.toString();
  return apiFetch<T.CrmLeadRow[]>(`/crm/leads${qs ? `?${qs}` : ''}`);
}

export function getCrmLead(id: string): Promise<T.CrmLeadRow> {
  return apiFetch<T.CrmLeadRow>(`/crm/leads/${encodeURIComponent(id)}`);
}

export function createCrmLead(body: {
  customerId?: string;
  contactName: string;
  contactPhone: string;
  title: string;
  notes?: string;
  projectType?: string;
  stage?: string;
  estimatedBudget?: number;
  winProbability?: number;
  assignedUserId?: string;
  source?: string;
  priority?: string;
  nextFollowUp?: string;
  expectedCloseDate?: string;
}): Promise<T.CrmLeadRow> {
  return apiFetch<T.CrmLeadRow>('/crm/leads', {
    method: 'POST',
    body: {
      customerId: body.customerId,
      contactName: body.contactName,
      contactPhone: body.contactPhone,
      title: body.title,
      notes: body.notes,
      stage: body.stage,
      estimatedValue: body.estimatedBudget,
      probability: body.winProbability,
      assignedUserId: body.assignedUserId,
      source: body.source,
      priority: body.priority,
      nextFollowUp: body.nextFollowUp,
      expectedCloseDate: body.expectedCloseDate,
    },
  });
}

export function updateCrmLead(
  id: string,
  body: {
    customerId?: string | null;
    contactName?: string;
    contactPhone?: string;
    title?: string;
    notes?: string;
    stage?: string;
    estimatedBudget?: number;
    winProbability?: number;
    assignedUserId?: string | null;
    source?: string | null;
    priority?: string;
    nextFollowUp?: string | null;
    expectedCloseDate?: string | null;
    lostReason?: string | null;
  },
): Promise<T.CrmLeadRow> {
  return apiFetch<T.CrmLeadRow>(`/crm/leads/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: {
      customerId: body.customerId,
      contactName: body.contactName,
      contactPhone: body.contactPhone,
      title: body.title,
      notes: body.notes,
      stage: body.stage,
      estimatedValue: body.estimatedBudget,
      probability: body.winProbability,
      assignedUserId: body.assignedUserId,
      source: body.source,
      priority: body.priority,
      nextFollowUp: body.nextFollowUp,
      expectedCloseDate: body.expectedCloseDate,
      lostReason: body.lostReason,
    },
  });
}

/** بایگانی نرم پرونده — با restore قابل بازگشت است. */
export function archiveCrmLead(id: string): Promise<T.CrmLeadRow> {
  return apiFetch<T.CrmLeadRow>(`/crm/leads/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function restoreCrmLead(id: string): Promise<T.CrmLeadRow> {
  return apiFetch<T.CrmLeadRow>(`/crm/leads/${encodeURIComponent(id)}/restore`, {
    method: 'POST',
  });
}

/** کاربران فعالی که می‌توانند مسئول پیگیری پرونده یا تیکت شوند. */
export function getCrmAssignees(): Promise<T.CrmAssigneeRow[]> {
  return apiFetch<T.CrmAssigneeRow[]>('/crm/assignees');
}

export function updateLeadStage(id: string, stage: string, note?: string): Promise<T.CrmLeadRow> {
  return apiFetch<T.CrmLeadRow>(`/crm/leads/${encodeURIComponent(id)}/stage`, {
    method: 'PATCH',
    body: { stage, notes: note },
  });
}

export function addLeadActivity(
  id: string,
  body: {
    type: string;
    description: string;
    scheduledAt?: string;
    completedAt?: string;
  },
): Promise<T.CrmLeadActivityRow> {
  return apiFetch<T.CrmLeadActivityRow>(`/crm/leads/${encodeURIComponent(id)}/activities`, {
    method: 'POST',
    body: { activityType: body.type, title: body.description.slice(0, 120), description: body.description },
  });
}

export function voiceParseCrmIntake(
  audioBlobOrText: Blob | string,
): Promise<T.VoiceCrmIntakeResult> {
  if (typeof audioBlobOrText === 'string') {
    return apiFetch<T.VoiceCrmIntakeResult>('/crm/voice-intake', {
      method: 'POST',
      body: { transcript: audioBlobOrText },
    });
  }
  const fd = new FormData();
  fd.append('file', audioBlobOrText, 'voice-intake.webm');
  return apiFetch<T.VoiceCrmIntakeResult>('/crm/voice-intake', {
    method: 'POST',
    body: fd,
  });
}

export function getCrmAnalytics(): Promise<T.CrmAnalyticsResult> {
  return apiFetch<T.CrmAnalyticsResult>('/crm/analytics');
}

export function getCrmTickets(filters?: {
  page?: number;
  pageSize?: number;
  status?: string;
  customerId?: string;
  priority?: string;
  category?: string;
  assignedUserId?: string;
  search?: string;
}): Promise<T.CustomerTicketRow[]> {
  const query = new URLSearchParams();
  if (filters?.page) query.set('page', String(filters.page));
  if (filters?.pageSize) query.set('pageSize', String(filters.pageSize));
  if (filters?.status) query.set('status', filters.status);
  if (filters?.customerId) query.set('customerId', filters.customerId);
  if (filters?.priority) query.set('priority', filters.priority);
  if (filters?.category) query.set('category', filters.category);
  if (filters?.assignedUserId) query.set('assignedUserId', filters.assignedUserId);
  if (filters?.search) query.set('search', filters.search);
  const qs = query.toString();
  return apiFetch<T.CustomerTicketRow[]>(`/crm/tickets${qs ? `?${qs}` : ''}`);
}

export function createCrmTicket(body: {
  customerId: string;
  orderId?: string;
  subject: string;
  priority?: string;
  category?: string;
  assignedUserId?: string;
  warrantyCovered?: boolean;
  message: string;
  photos?: string[];
}): Promise<T.CustomerTicketRow> {
  return apiFetch<T.CustomerTicketRow>('/crm/tickets', {
    method: 'POST',
    body,
  });
}

export function replyCrmTicket(
  id: string,
  body: {
    message: string;
    senderType?: 'STAFF' | 'CLIENT' | 'SYSTEM';
    senderName?: string;
    photos?: string[];
    isInternal?: boolean;
  },
): Promise<T.CustomerTicketMessageRow> {
  return apiFetch<T.CustomerTicketMessageRow>(`/crm/tickets/${encodeURIComponent(id)}/reply`, {
    method: 'POST',
    body,
  });
}

export function updateCrmTicket(
  id: string,
  body: {
    subject?: string;
    priority?: string;
    category?: string | null;
    assignedUserId?: string | null;
  },
): Promise<T.CustomerTicketRow> {
  return apiFetch<T.CustomerTicketRow>(`/crm/tickets/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  });
}

export function updateCrmTicketStatus(
  id: string,
  body: {
    status: string;
    assignedUserId?: string;
  },
): Promise<T.CustomerTicketRow> {
  return apiFetch<T.CustomerTicketRow>(`/crm/tickets/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body,
  });
}

// ───────────────────────── خدمات پس از فروش، هماهنگی نصب و احیای راکدها ─────────────────────────
export function getAfterSalesSummary(): Promise<T.AfterSalesSummary> {
  return apiFetch<T.AfterSalesSummary>('/crm/after-sales/summary');
}

export function getAfterSalesFollowUps(filters?: {
  assignedUserId?: string;
  type?: string;
  status?: string;
  priority?: string;
  customerId?: string;
  search?: string;
  includeCompleted?: boolean;
}): Promise<T.AfterSalesFollowUpRow[]> {
  const query = new URLSearchParams();
  if (filters?.assignedUserId) query.set('assignedUserId', filters.assignedUserId);
  if (filters?.type) query.set('type', filters.type);
  if (filters?.status) query.set('status', filters.status);
  if (filters?.priority) query.set('priority', filters.priority);
  if (filters?.customerId) query.set('customerId', filters.customerId);
  if (filters?.search) query.set('search', filters.search);
  if (filters?.includeCompleted) query.set('includeCompleted', '1');
  const qs = query.toString();
  return apiFetch<T.AfterSalesFollowUpRow[]>(`/crm/after-sales/follow-ups${qs ? `?${qs}` : ''}`);
}

export function createAfterSalesFollowUp(body: {
  assignedUserId?: string;
  customerId: string;
  type: T.AfterSalesFollowUpRow['type'];
  productionOrderId?: string;
  installationOrderId?: string;
  dueAt?: string;
  priority?: string;
  outcomeNotes?: string;
}): Promise<T.AfterSalesFollowUpRow> {
  return apiFetch<T.AfterSalesFollowUpRow>('/crm/after-sales/follow-ups', {
    method: 'POST',
    body,
  });
}

export function recordInstallScheduling(
  id: string,
  body: {
    preferredInstallDate?: string;
    siteReadyStatus: 'READY' | 'WAITING_SITE' | 'POSTPONED_BY_CUSTOMER';
    siteReadinessNotes?: string;
    nextFollowUpAt?: string;
    createInstallationOrder?: boolean;
    projectAddress?: string;
    installerLead?: string;
    driverName?: string;
    contactPhone?: string;
  },
): Promise<T.AfterSalesFollowUpRow> {
  return apiFetch<T.AfterSalesFollowUpRow>(
    `/crm/after-sales/follow-ups/${encodeURIComponent(id)}/schedule-install`,
    { method: 'POST', body },
  );
}

export function submitAfterSalesSatisfaction(
  id: string,
  body: {
    satisfactionScore: number;
    qualityScore?: number;
    installerScore?: number;
    timelinessScore?: number;
    wouldRecommend?: boolean;
    feedbackComment?: string;
    dissatisfactionReason?: string;
    schedulePeriodicCheckInDays?: number;
  },
): Promise<{
  followUp: T.AfterSalesFollowUpRow;
  ticketCreated: boolean;
  ticketNumber: string | null;
  pointsAwarded: number;
}> {
  return apiFetch(
    `/crm/after-sales/follow-ups/${encodeURIComponent(id)}/satisfaction`,
    { method: 'POST', body },
  );
}

export function recordReactivationOutcome(
  id: string,
  body: {
    outcome: 'REACTIVATED' | 'LEAD_CREATED' | 'NO_ANSWER' | 'POSTPONED' | 'DECLINED';
    outcomeNotes?: string;
    nextFollowUpAt?: string;
    grantClubBonus?: boolean;
    bonusPoints?: number;
    sendSms?: boolean;
    createLead?: boolean;
    leadTitle?: string;
    estimatedValue?: number;
  },
): Promise<{
  followUp: T.AfterSalesFollowUpRow;
  bonusAwarded: number;
  smsQueued: boolean;
  createdLeadId: string | null;
}> {
  return apiFetch(
    `/crm/after-sales/follow-ups/${encodeURIComponent(id)}/reactivation`,
    { method: 'POST', body },
  );
}

export function scanAfterSalesFollowUps(): Promise<{
  createdInstallScheduling: number;
  createdDormantReactivation: number;
}> {
  return apiFetch('/crm/after-sales/scan', { method: 'POST' });
}

// ───────────────────────── پنل سلف‌سرویس مشتریان (Customer Self-Service Portal) ─────────────────────────
const PORTAL_TOKEN_KEY = 'kardo_portal_token';

export function getPortalToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(PORTAL_TOKEN_KEY);
}

export function setPortalToken(token: string): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(PORTAL_TOKEN_KEY, token);
  }
}

export function clearPortalToken(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(PORTAL_TOKEN_KEY);
  }
}

export async function portalFetch<R>(path: string, init: ApiRequestInit = {}): Promise<R> {
  const token = getPortalToken();
  const headers: Record<string, string> = {
    ...((init.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  try {
    return await rawFetch<R>(path, { ...init, headers });
  } catch (e) {
    if (e instanceof ApiException && e.status === 401) {
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/portal/login')) {
        clearPortalToken();
        window.location.href = '/portal/login';
      }
    }
    throw e;
  }
}

export function sendPortalOtp(mobile: string): Promise<{ success: boolean; message: string; debugOtp?: string }> {
  return rawFetch<{ success: boolean; message: string; debugOtp?: string }>('/client-portal/auth/send-otp', {
    method: 'POST',
    body: { mobile },
  });
}

export function loginPortalOtp(mobile: string, code: string): Promise<{ token: string; customer: any }> {
  return rawFetch<{ token: string; customer: any }>('/client-portal/auth/login-otp', {
    method: 'POST',
    body: { mobile, code },
  });
}

export function loginPortalPassword(mobile: string, password: string): Promise<{ token: string; customer: any }> {
  return rawFetch<{ token: string; customer: any }>('/client-portal/auth/login-password', {
    method: 'POST',
    body: { mobile, password },
  });
}

export function getPortalDashboard(): Promise<T.ClientPortalDashboard> {
  return portalFetch<T.ClientPortalDashboard>('/client-portal/dashboard');
}

export function getPortalStatement(): Promise<any> {
  return portalFetch<any>('/client-portal/statement');
}

export function estimatePortalCutting(body: {
  parts: Array<{ length: number; width: number; quantity: number; pvcEdgesCount?: number }>;
  sheetPriceRials?: number;
  cutPricePerSheet?: number;
  pvcPricePerMeter?: number;
}): Promise<T.CuttingEstimateResult> {
  return portalFetch<T.CuttingEstimateResult>('/client-portal/estimate-cutting', {
    method: 'POST',
    body,
  });
}

export function getPortalTickets(): Promise<T.CustomerTicketRow[]> {
  return portalFetch<T.CustomerTicketRow[]>('/client-portal/tickets');
}

export function createPortalTicket(body: {
  orderId?: string;
  subject: string;
  priority?: string;
  warrantyCovered?: boolean;
  message: string;
  photos?: string[];
}): Promise<T.CustomerTicketRow> {
  return portalFetch<T.CustomerTicketRow>('/client-portal/tickets', {
    method: 'POST',
    body,
  });
}

export function replyPortalTicket(
  ticketId: string,
  body: { message: string; photos?: string[] },
): Promise<T.CustomerTicketMessageRow> {
  return portalFetch<T.CustomerTicketMessageRow>(
    `/client-portal/tickets/${ticketId}/reply`,
    { method: 'POST', body },
  );
}

export function submitPortalOrderSatisfaction(
  orderId: string,
  body: {
    satisfactionScore: number;
    qualityScore?: number;
    installerScore?: number;
    timelinessScore?: number;
    wouldRecommend?: boolean;
    feedbackComment?: string;
    dissatisfactionReason?: string;
  },
): Promise<{
  followUp: T.AfterSalesFollowUpRow;
  ticketCreated: boolean;
  ticketNumber: string | null;
  pointsAwarded: number;
}> {
  return portalFetch(`/client-portal/orders/${encodeURIComponent(orderId)}/satisfaction`, {
    method: 'POST',
    body,
  });
}

// ───────────────────────── پورتال طراحان آنلاین و تایید ایستگاه کارگاهی ─────────────────────────
export function createDesignerOrder(body: {
  designerName?: string;
  clientName?: string;
  clientPhone?: string;
  projectTitle?: string;
  productType?: string;
  address?: string;
  units?: Array<{ name: string; lengthMm: number; widthMm: number; count: number }>;
  notes?: string;
  renderUrl?: string;
  estimatedBudget?: number;
}): Promise<{ success: boolean; code: string; leadId: string; title: string; message: string }> {
  return apiFetch('/wood-industry/public/designer-orders', {
    method: 'POST',
    body,
  });
}

export function getDesignerOrder(code: string): Promise<{
  code: string;
  leadId: string;
  projectTitle: string;
  clientName: string;
  clientPhone: string;
  designerName: string;
  productType: string;
  address: string;
  units: Array<{ name: string; lengthMm: number; widthMm: number; count: number }>;
  renderUrl?: string;
  notes?: string;
  estimatedBudget?: number;
}> {
  return apiFetch(`/wood-industry/public/designer-orders/${encodeURIComponent(code)}`);
}

export function acceptStationWork(orderId: string, operatorName?: string): Promise<{
  success: boolean;
  order: any;
  message: string;
}> {
  return apiFetch(`/wood-industry/orders/${encodeURIComponent(orderId)}/accept-station`, {
    method: 'POST',
    body: { operatorName },
  });
}

export interface ContractLine { code: string; priceToman: number }
export interface ModuleContract { startsOn?: string | null; endsOn?: string | null; id: string; period: string; lines: ContractLine[]; createdAt: string }
export const contractCompanies = () => apiFetch<{id: string; name: string}[]>("/companies");
export const companyContracts = (id: string) => apiFetch<ModuleContract[]>(`/companies/${encodeURIComponent(id)}/module-contracts`);
export const saveModuleContract = (companyId: string, body: Omit<ModuleContract,"createdAt">) =>
  apiFetch<{id: string}>(`/companies/${encodeURIComponent(companyId)}/module-contracts`, {method:"POST", body});

export const activeCompanyModules = (company: string) => apiFetch<{day:string; modules:string[]}>(`/companies/${encodeURIComponent(company)}/active-modules`);
export const activateModuleContract = (company:string, contract:string, body:{startsOn:string; endsOn?:string}) =>
  apiFetch<{id:string}>(`/companies/${encodeURIComponent(company)}/module-contracts/${encodeURIComponent(contract)}/activation`, {method:"POST", body});
export const installationModules = () => apiFetch<{modules:string[] | null}>("/companies/installation/modules");

// ───────────────────────── انبار رول روکش / ممبران و چیدمان قطعات ─────────────────────────
export function listVeneerStock(params?: { stockKind?: string; colorCode?: string; status?: string; q?: string }): Promise<T.VeneerStockItemRow[]> {
  const sp = new URLSearchParams();
  if (params?.stockKind) sp.set("stockKind", params.stockKind);
  if (params?.colorCode) sp.set("colorCode", params.colorCode);
  if (params?.status) sp.set("status", params.status);
  if (params?.q) sp.set("q", params.q);
  const qs = sp.toString() ? `?${sp.toString()}` : "";
  return apiFetch<T.VeneerStockItemRow[]>(`/wood-industry/veneer/stock${qs}`);
}

export function getVeneerSummary(): Promise<T.VeneerSummaryResult> {
  return apiFetch<T.VeneerSummaryResult>("/wood-industry/veneer/summary");
}

export function createVeneerStock(body: T.CreateVeneerStockDto): Promise<T.VeneerStockItemRow> {
  return apiFetch<T.VeneerStockItemRow>("/wood-industry/veneer/stock", { method: "POST", body });
}

export function planVeneerRollLayout(body: {
  veneerStockId?: string;
  rollWidthMm?: number;
  remainingLengthMm?: number;
  stockKind?: string;
  grainDirection?: string;
  productionOrderId?: string;
  edgeAllowanceMm?: number;
  partGapMm?: number;
  maxBedLengthMm?: number;
  allowGrainRotation?: boolean;
  stationCode?: "VACUUM" | "VENEER_PRESS";
  colorCode?: string;
  filterByStation?: boolean;
  filterByColor?: boolean;
}): Promise<T.VeneerLayoutPlanResult> {
  return apiFetch<T.VeneerLayoutPlanResult>("/wood-industry/veneer/plan-layout", { method: "POST", body });
}

export function consumeVeneerStock(body: {
  requestId?: string;
  veneerStockId: string;
  productionOrderId?: string;
  usedLengthMm: number;
  usedLeaves?: number;
  partsCount?: number;
  netPiecesAreaSqM?: number;
  layoutSnapshot?: unknown;
  operatorName?: string;
  notes?: string;
  autoPrintLabel?: boolean;
}): Promise<T.VeneerConsumptionLogRow> {
  return apiFetch<T.VeneerConsumptionLogRow>("/wood-industry/veneer/consume", { method: "POST", body });
}

export function listVeneerConsumptions(params?: { productionOrderId?: string; veneerStockId?: string; colorCode?: string }): Promise<T.VeneerConsumptionLogRow[]> {
  const sp = new URLSearchParams();
  if (params?.productionOrderId) sp.set("productionOrderId", params.productionOrderId);
  if (params?.veneerStockId) sp.set("veneerStockId", params.veneerStockId);
  if (params?.colorCode) sp.set("colorCode", params.colorCode);
  const qs = sp.toString() ? `?${sp.toString()}` : "";
  return apiFetch<T.VeneerConsumptionLogRow[]>(`/wood-industry/veneer/consumptions${qs}`);
}

export function createHardwarePickTask(orderId: string): Promise<any> {
  return apiFetch(`/wood-industry/orders/${encodeURIComponent(orderId)}/hardware-pick-task`, { method: "POST" });
}


// ───────────────────────── مرکز کنترل یکپارچه کارگاه و پرسنل ─────────────────────────
export function getWorkshopControlCenter(): Promise<{
  summary: {
    escalatedQcCount: number;
    returnedToPrevQcCount: number;
    scrapRemakeOrderedCount?: number;
    totalActiveQcCount: number;
    pendingLeavesCount: number;
    pendingAdvancesCount: number;
    awaitingPayoutAdvancesCount?: number;
    totalActionableCount: number;
  };
  capabilities?: {
    canViewHr: boolean;
    canApproveHr: boolean;
    canPayTreasury: boolean;
    hrAccessDenied: boolean;
  };
  qcItems: Array<{
    handoverLogId: string;
    orderId: string;
    orderCode: string;
    projectTitle?: string | null;
    customerName?: string | null;
    partId: string;
    partName: string;
    partBarcode: string;
    pieceBarcode: string;
    pieceIndex: number;
    lengthMm: number;
    widthMm: number;
    thicknessMm: number;
    materialType?: string | null;
    currentStationCode: string;
    fromStationCode: string;
    toStationCode: string;
    previousStationCode: string;
    canReturnToPrevious?: boolean;
    nextStationCode: string;
    status: string;
    disposition: string;
    qcState?: "ESCALATED_TO_MANAGER" | "RETURNED_TO_PREVIOUS_STAGE" | "SCRAP_REMAKE_ORDERED";
    isEscalatedToManager: boolean;
    defectReason: string;
    defectNotes?: string | null;
    photoUrl?: string | null;
    operatorName: string;
    createdAt: string;
  }>;
  pendingLeaves: T.EmployeeLeaveRow[];
  pendingAdvances: T.SalaryAdvanceRow[];
}> {
  return apiFetch("/wood-industry/control-center");
}

export function resolveControlCenterQc(
  logId: string,
  body: {
    decision: "RETURN_TO_PREVIOUS" | "APPROVE_TO_NEXT" | "SCRAP_REMAKE";
    targetStationCode?: string;
    managerNotes?: string;
  },
): Promise<any> {
  return apiFetch(`/wood-industry/control-center/qc/${encodeURIComponent(logId)}/resolve`, {
    method: "POST",
    body,
  });
}

// ───────────────────────── پیش‌نویس‌های ویزارد ثبت سفارش ─────────────────────────
export function getWoodOrderDrafts(params?: {
  mineOnly?: boolean;
  scopeKey?: string;
}): Promise<T.WoodOrderDraftSummary[]> {
  const sp = new URLSearchParams();
  if (params?.mineOnly) sp.set("mineOnly", "true");
  if (params?.scopeKey) sp.set("scopeKey", params.scopeKey);
  const qs = sp.toString() ? `?${sp.toString()}` : "";
  return apiFetch<T.WoodOrderDraftSummary[]>(`/wood-industry/order-drafts${qs}`);
}

export function getWoodOrderDraftById(id: string): Promise<T.WoodOrderDraftDetail> {
  return apiFetch<T.WoodOrderDraftDetail>(`/wood-industry/order-drafts/${encodeURIComponent(id)}`);
}

export function createWoodOrderDraft(
  body: T.SaveWoodOrderDraftInput,
): Promise<T.WoodOrderDraftSummary> {
  return apiFetch<T.WoodOrderDraftSummary>("/wood-industry/order-drafts", {
    method: "POST",
    body,
  });
}

export function updateWoodOrderDraft(
  id: string,
  body: T.SaveWoodOrderDraftInput,
): Promise<T.WoodOrderDraftSummary> {
  return apiFetch<T.WoodOrderDraftSummary>(`/wood-industry/order-drafts/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body,
  });
}

export function upsertWoodOrderAutoSaveDraft(
  body: T.SaveWoodOrderDraftInput,
): Promise<T.WoodOrderDraftSummary> {
  return apiFetch<T.WoodOrderDraftSummary>("/wood-industry/order-drafts/autosave", {
    method: "PUT",
    body,
  });
}

export function deleteWoodOrderDraft(id: string): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(
    `/wood-industry/order-drafts/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export function clearWoodOrderAutoSaveDraft(
  scopeKey = "new",
): Promise<{ deletedCount: number }> {
  return apiFetch<{ deletedCount: number }>(
    `/wood-industry/order-drafts/autosave?${reportQs({ scopeKey })}`,
    { method: "DELETE" },
  );
}

export function updateWoodOrderDraftMeta(
  id: string,
  body: { title?: string; handoverNote?: string; expectedRevision?: number },
): Promise<T.WoodOrderDraftSummary> {
  return apiFetch<T.WoodOrderDraftSummary>(
    `/wood-industry/order-drafts/${encodeURIComponent(id)}/meta`,
    {
      method: "PATCH",
      body: {
        ...body,
        expectedRevision:
          typeof body.expectedRevision === "number" && body.expectedRevision >= 1
            ? body.expectedRevision
            : 1,
      },
    },
  );
}

export function duplicateWoodOrderDraft(
  id: string,
  body?: { title?: string },
): Promise<T.WoodOrderDraftSummary> {
  return apiFetch<T.WoodOrderDraftSummary>(
    `/wood-industry/order-drafts/${encodeURIComponent(id)}/duplicate`,
    { method: "POST", body: body ?? {} },
  );
}

export function restoreWoodOrderDraft(id: string): Promise<T.WoodOrderDraftSummary> {
  return apiFetch<T.WoodOrderDraftSummary>(
    `/wood-industry/order-drafts/${encodeURIComponent(id)}/restore`,
    { method: "POST", body: {} },
  );
}

export function bulkDeleteWoodOrderDrafts(
  ids: string[],
): Promise<{ deletedIds: string[]; deletedCount: number }> {
  return apiFetch<{ deletedIds: string[]; deletedCount: number }>(
    "/wood-industry/order-drafts/bulk-delete",
    { method: "POST", body: { ids } },
  );
}

export function bulkRestoreWoodOrderDrafts(
  ids: string[],
): Promise<{ restoredCount: number }> {
  return apiFetch<{ restoredCount: number }>(
    "/wood-industry/order-drafts/bulk-restore",
    { method: "POST", body: { ids } },
  );
}

export function lockWoodOrderDraft(
  id: string,
  body?: { force?: boolean },
): Promise<{
  draft: T.WoodOrderDraftSummary;
  conflictEditor: T.WoodOrderDraftAuthor | null;
}> {
  return apiFetch<{
    draft: T.WoodOrderDraftSummary;
    conflictEditor: T.WoodOrderDraftAuthor | null;
  }>(`/wood-industry/order-drafts/${encodeURIComponent(id)}/lock`, {
    method: "POST",
    body: body ?? {},
  });
}

export function unlockWoodOrderDraft(id: string): Promise<{ released: boolean }> {
  return apiFetch<{ released: boolean }>(
    `/wood-industry/order-drafts/${encodeURIComponent(id)}/lock`,
    { method: "DELETE" },
  );
}

// ───────────────────────── استودیو درب و نما (Stage 2 Compile / Revisions) ─────────────────────────
export interface CompileStudioDraftRequest {
  studioDraft: Record<string, unknown>;
  idempotencyKey?: string;
  expectedRevision?: number;
  acknowledgeDfmWarnings?: boolean;
  warningAcknowledgmentNote?: string;
  reason?: string;
}

export interface OrderRevisionSummaryRow {
  id: string;
  revisionNumber: number;
  status?: string;
  reason?: string | null;
  actorId?: string | null;
  createdAt?: string;
}

export interface OrderRevisionsResponse {
  orderId: string;
  orderCode?: string;
  currentRevisionNumber: number;
  activeRevisionId?: string | null;
  revisions: OrderRevisionSummaryRow[];
}

export function compileStudioDraft(
  orderId: string,
  body: CompileStudioDraftRequest,
): Promise<any> {
  // Whitelist strictly the 6 fields accepted by CompileStudioDraftDto (never send payloadHash)
  const sanitizedBody: Record<string, unknown> = {
    studioDraft: body.studioDraft,
  };
  if (typeof body.idempotencyKey === "string" && body.idempotencyKey.trim()) {
    sanitizedBody.idempotencyKey = body.idempotencyKey;
  }
  if (typeof body.expectedRevision === "number") {
    sanitizedBody.expectedRevision = body.expectedRevision;
  }
  if (typeof body.acknowledgeDfmWarnings === "boolean") {
    sanitizedBody.acknowledgeDfmWarnings = body.acknowledgeDfmWarnings;
  }
  if (
    typeof body.warningAcknowledgmentNote === "string" &&
    body.warningAcknowledgmentNote.trim()
  ) {
    sanitizedBody.warningAcknowledgmentNote = body.warningAcknowledgmentNote;
  }
  if (typeof body.reason === "string" && body.reason.trim()) {
    sanitizedBody.reason = body.reason;
  }

  return apiFetch<any>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/compile-studio-draft`,
    {
      method: "POST",
      body: sanitizedBody,
    },
  );
}

export function listOrderRevisions(
  orderId: string,
): Promise<OrderRevisionsResponse> {
  return apiFetch<OrderRevisionsResponse>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/revisions`,
  );
}

export function deleteStudioRow(
  orderId: string,
  studioRowId: string,
  opts?: {
    expectedRevision?: number;
    idempotencyKey?: string;
    reason?: string;
  },
): Promise<any> {
  const qs = new URLSearchParams();
  if (typeof opts?.expectedRevision === "number") {
    qs.set("expectedRevision", String(opts.expectedRevision));
  }
  if (opts?.idempotencyKey?.trim()) {
    qs.set("idempotencyKey", opts.idempotencyKey.trim());
  }
  if (opts?.reason?.trim()) {
    qs.set("reason", opts.reason.trim());
  }
  const query = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<any>(
    `/wood-industry/orders/${encodeURIComponent(orderId)}/studio-rows/${encodeURIComponent(studioRowId)}${query}`,
    { method: "DELETE" },
  );
}

export interface CustomFieldSchemaRow {
  id: string;
  entityType: string;
  name: string;
  label: string;
  type: string;
  options: string[];
  isRequired: boolean;
  order: number;
}

export function getCustomFieldSchema(
  entityType: string,
): Promise<CustomFieldSchemaRow[]> {
  return apiFetch<CustomFieldSchemaRow[]>(
    `/custom-fields/schema/${encodeURIComponent(entityType)}`,
  );
}

export function createCustomField(dto: {
  entityType: string;
  name: string;
  label: string;
  type?: string;
  options?: string[];
  isRequired?: boolean;
  order?: number;
}): Promise<CustomFieldSchemaRow> {
  return apiFetch<CustomFieldSchemaRow>("/custom-fields/schema", {
    method: "POST",
    body: dto,
  });
}

export function updateCustomField(
  id: string,
  dto: Partial<{
    label: string;
    options: string[];
    isRequired: boolean;
    order: number;
  }>,
): Promise<CustomFieldSchemaRow> {
  return apiFetch<CustomFieldSchemaRow>(
    `/custom-fields/schema/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: dto,
    },
  );
}

export * from "./shift-checklists-api";

export function finalizePayrollPeriod(id:string){
  return apiFetch('/hr/payroll-periods/'+encodeURIComponent(id)+'/finalize',{method:'POST'});
}

export async function downloadPayrollWorkbook(id:string) {
  const token = useAuthStore.getState().token;
  const res = await fetch(apiUrl()+'/hr/payroll-periods/'+encodeURIComponent(id)+'/export.xlsx',{
    credentials:'include',headers:token?{Authorization:'Bearer '+token}:{},
  });
  if(!res.ok) throw new Error('دریافت گزارش ناموفق بود. دسترسی ادمین لازم است.');
  const link=document.createElement('a');
  link.href=URL.createObjectURL(await res.blob());
  link.download='hr-'+id+'.xlsx';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),10000);
}

export interface FixedAssetRow {
  id:string; number:number; name:string; category:string; cost:number; residual:number;
  usefulMonths:number; postedMonths:number; accumulated:number; startedAt:string; disposedAt:string|null;
}
const assetPath="/wood-industry/fixed-assets";
export const listFixedAssets=()=>apiFetch<FixedAssetRow[]>(assetPath);
export const registerFixedAsset=(body:Pick<FixedAssetRow,"name"|"category"|"cost"|"residual"|"usefulMonths"|"startedAt">)=>
  apiFetch<FixedAssetRow>(assetPath,{method:"POST",body});
export const postFixedAsset=(asset:FixedAssetRow,action:"DEPRECIATE"|"SCRAP")=>
  apiFetch<FixedAssetRow>(assetPath+"/"+encodeURIComponent(asset.id)+"/actions",{method:"POST",body:{action,postedMonths:asset.postedMonths}});

export function getPayrollAccounts() {
  return apiFetch<Array<{id:string;name:string}>>("/hr/payroll-accounts");
}
