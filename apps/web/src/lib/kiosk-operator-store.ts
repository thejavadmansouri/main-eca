"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export interface ActiveKioskOperator {
  employeeId: string;
  linkedUserId: string | null;
  personnelCode: string;
  fullName: string;
  jobTitle: string;
  departmentId: string | null;
  departmentName: string | null;
  avatarAssetId: string | null;
}

export const KIOSK_EXPIRY_WARNING_MS = 30 * 60 * 1000; // هشدار ۳۰ دقیقه پیش از انقضا

export const KIOSK_EXPIRED_OPERATOR_MESSAGE =
  "اعتبار پین اپراتور ایستگاه به پایان رسیده است — برای ادامه، دوباره پین وارد کنید یا نوبت را پایان دهید.";

export const MISSING_OPERATOR_IDENTITY_MESSAGE =
  "هویت اپراتور معتبر برای ثبت اسکن مشخص نیست. لطفاً با حساب کاربری معتبر وارد شوید یا پین اپراتور را فعال کنید.";

export const SCAN_OFFLINE_UNSENT_MESSAGE =
  "ارتباط با سرور قطع است — اسکن ارسال نشد. پس از برقراری اتصال دوباره اسکن کنید.";

export const SCAN_SESSION_CHANGED_MESSAGE =
  "هویت یا نشست اپراتور پیش از ارسال اسکن تغییر کرد — اسکن ارسال نشد. لطفاً دوباره اسکن کنید.";

export const SCAN_NETWORK_UNKNOWN_OUTCOME_MESSAGE =
  "ارتباط پس از ارسال اسکن قطع شد و نتیجه ثبت نامعلوم است — وضعیت اسکن را در فید بررسی کنید و در صورت ثبت‌نشدن دوباره اسکن کنید.";

export type ScanClientPreconditionCode =
  | "SCAN_OFFLINE_UNSENT"
  | "SCAN_SESSION_CHANGED"
  | "OPERATOR_TOKEN_EXPIRED"
  | "MISSING_OPERATOR_IDENTITY";

export class ScanClientPreconditionError extends Error {
  readonly code: ScanClientPreconditionCode;
  readonly status?: number;

  constructor(
    code: ScanClientPreconditionCode,
    message: string,
    status?: number,
  ) {
    super(message);
    this.name = "ScanClientPreconditionError";
    this.code = code;
    this.status = status;
  }
}

export interface WorkshopScanSessionBinding {
  authEpoch: number;
  kioskEpoch: number;
  stationUserId: string | null;
  hasAuthToken: boolean;
  source: "kiosk" | "user";
  kioskEmployeeId: string | null;
  kioskExpiresAt: string | null;
}

export function createWorkshopScanSessionBinding(params: {
  authState:
    | {
        token?: string | null;
        user?: { id?: string | null } | null;
        sessionEpoch?: number;
      }
    | null
    | undefined;
  kioskState:
    | {
        expiresAt?: string | null;
        operator?: ActiveKioskOperator | null;
        sessionEpoch?: number;
      }
    | null
    | undefined;
  source: "kiosk" | "user";
}): WorkshopScanSessionBinding {
  const { authState, kioskState, source } = params;
  return {
    authEpoch: authState?.sessionEpoch ?? 0,
    kioskEpoch: kioskState?.sessionEpoch ?? 0,
    stationUserId: authState?.user?.id ?? null,
    hasAuthToken: Boolean(authState?.token),
    source,
    kioskEmployeeId:
      source === "kiosk" ? (kioskState?.operator?.employeeId ?? null) : null,
    kioskExpiresAt:
      source === "kiosk" ? (kioskState?.expiresAt ?? null) : null,
  };
}

export function verifyWorkshopScanSessionBinding(params: {
  binding: WorkshopScanSessionBinding;
  authState:
    | {
        token?: string | null;
        user?: {
          id?: string | null;
          fullName?: string | null;
          username?: string | null;
        } | null;
        sessionEpoch?: number;
      }
    | null
    | undefined;
  kioskState:
    | {
        stationUserId?: string | null;
        operatorToken?: string | null;
        expiresAt?: string | null;
        operator?: ActiveKioskOperator | null;
        expiredOperator?: ActiveKioskOperator | null;
        sessionEpoch?: number;
      }
    | null
    | undefined;
  nowMs?: number;
}):
  | { ok: true }
  | {
      ok: false;
      code: ScanClientPreconditionCode;
      message: string;
      shouldMarkExpired?: boolean;
    } {
  const { binding, authState, kioskState, nowMs = Date.now() } = params;
  const currentAuthEpoch = authState?.sessionEpoch ?? 0;
  const currentStationUserId = authState?.user?.id ?? null;
  const currentHasAuthToken = Boolean(authState?.token);
  if (
    currentAuthEpoch !== binding.authEpoch ||
    currentStationUserId !== binding.stationUserId ||
    currentHasAuthToken !== binding.hasAuthToken
  ) {
    return {
      ok: false,
      code: "SCAN_SESSION_CHANGED",
      message: SCAN_SESSION_CHANGED_MESSAGE,
    };
  }

  const currentKioskEpoch = kioskState?.sessionEpoch ?? 0;
  if (currentKioskEpoch !== binding.kioskEpoch) {
    return {
      ok: false,
      code: "SCAN_SESSION_CHANGED",
      message: SCAN_SESSION_CHANGED_MESSAGE,
    };
  }

  const liveIdentity = resolveWorkshopOperatorIdentity({
    user: authState?.user,
    kioskState,
    nowMs,
  });
  if (liveIdentity.status === "expired") {
    return {
      ok: false,
      code: "OPERATOR_TOKEN_EXPIRED",
      message: liveIdentity.message,
      shouldMarkExpired: true,
    };
  }
  if (liveIdentity.status === "missing") {
    return {
      ok: false,
      code: "MISSING_OPERATOR_IDENTITY",
      message: liveIdentity.message,
    };
  }
  if (liveIdentity.source !== binding.source) {
    return {
      ok: false,
      code: "SCAN_SESSION_CHANGED",
      message: SCAN_SESSION_CHANGED_MESSAGE,
    };
  }
  if (
    binding.source === "kiosk" &&
    ((kioskState?.operator?.employeeId ?? null) !== binding.kioskEmployeeId ||
      (kioskState?.expiresAt ?? null) !== binding.kioskExpiresAt ||
      (kioskState?.stationUserId ?? null) !== binding.stationUserId ||
      !kioskState?.operatorToken)
  ) {
    return {
      ok: false,
      code: "SCAN_SESSION_CHANGED",
      message: SCAN_SESSION_CHANGED_MESSAGE,
    };
  }

  return { ok: true };
}

export const KIOSK_STATION_BINDING_KEY = "kardo-kiosk-station-binding";

export interface KioskStationBinding {
  stationUserId: string;
  operatorRequired: true;
}

export function readKioskStationBinding(): KioskStationBinding | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KIOSK_STATION_BINDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<KioskStationBinding> | null;
    if (
      parsed &&
      typeof parsed.stationUserId === "string" &&
      parsed.stationUserId.trim() !== "" &&
      parsed.operatorRequired === true
    ) {
      return {
        stationUserId: parsed.stationUserId,
        operatorRequired: true,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function writeKioskStationBinding(stationUserId: string): void {
  if (typeof window === "undefined" || !stationUserId.trim()) return;
  try {
    const payload: KioskStationBinding = {
      stationUserId,
      operatorRequired: true,
    };
    window.localStorage.setItem(
      KIOSK_STATION_BINDING_KEY,
      JSON.stringify(payload),
    );
  } catch {
    /* ignore storage errors on SSR/locked mode */
  }
}

export function clearKioskStationBinding(
  onlyIfStationUserId?: string | null,
): void {
  if (typeof window === "undefined") return;
  try {
    if (onlyIfStationUserId) {
      const current = readKioskStationBinding();
      if (current && current.stationUserId !== onlyIfStationUserId) {
        return;
      }
    }
    window.localStorage.removeItem(KIOSK_STATION_BINDING_KEY);
  } catch {
    /* ignore storage errors on SSR/locked mode */
  }
}

export function isKioskStationLocked(
  stationUserId?: string | null,
  binding?: KioskStationBinding | null,
): boolean {
  if (!stationUserId) return false;
  const resolved = binding === undefined ? readKioskStationBinding() : binding;
  return Boolean(
    resolved &&
      resolved.operatorRequired === true &&
      resolved.stationUserId === stationUserId,
  );
}

export type ResolvedOperatorIdentity =
  | {
      status: "valid";
      source: "kiosk" | "user";
      name: string;
    }
  | {
      status: "expired";
      source: "kiosk";
      message: string;
      expiredOperator: ActiveKioskOperator;
    }
  | {
      status: "missing";
      source: "none";
      message: string;
    };

export function resolveWorkshopOperatorIdentity(params: {
  user?: {
    id?: string | null;
    fullName?: string | null;
    username?: string | null;
    isSharedKiosk?: boolean | null;
  } | null;
  kioskState?: {
    stationUserId?: string | null;
    operatorToken?: string | null;
    expiresAt?: string | null;
    operator?: ActiveKioskOperator | null;
    expiredOperator?: ActiveKioskOperator | null;
  } | null;
  kioskBinding?: KioskStationBinding | null;
  nowMs?: number;
}): ResolvedOperatorIdentity {
  const { user, kioskState, nowMs = Date.now() } = params;
  const stationUserId = user?.id ?? null;
  const isSameStation = Boolean(
    stationUserId &&
      kioskState?.stationUserId &&
      kioskState.stationUserId === stationUserId,
  );

  if (isSameStation && kioskState) {
    const expMs = kioskState.expiresAt ? Date.parse(kioskState.expiresAt) : NaN;
    const isActiveToken = Boolean(
      kioskState.operatorToken && Number.isFinite(expMs) && expMs > nowMs,
    );

    if (isActiveToken && kioskState.operator) {
      const kioskName =
        (kioskState.operator.fullName ?? "").trim() ||
        (kioskState.operator.personnelCode ?? "").trim();
      if (!kioskName) {
        return {
          status: "missing",
          source: "none",
          message: MISSING_OPERATOR_IDENTITY_MESSAGE,
        };
      }
      return {
        status: "valid",
        source: "kiosk",
        name: kioskName,
      };
    }

    const expiredOp =
      kioskState.expiredOperator ??
      (kioskState.operator &&
      (Boolean(kioskState.operatorToken) || Boolean(kioskState.expiresAt)) &&
      (!Number.isFinite(expMs) || expMs <= nowMs)
        ? kioskState.operator
        : null);

    if (expiredOp) {
      return {
        status: "expired",
        source: "kiosk",
        message: KIOSK_EXPIRED_OPERATOR_MESSAGE,
        expiredOperator: expiredOp,
      };
    }
  }

  if (
    user?.isSharedKiosk === true ||
    isKioskStationLocked(stationUserId, params.kioskBinding)
  ) {
    return {
      status: "missing",
      source: "none",
      message: MISSING_OPERATOR_IDENTITY_MESSAGE,
    };
  }

  const userName =
    (user?.fullName ?? "").trim() || (user?.username ?? "").trim();
  if (userName) {
    return {
      status: "valid",
      source: "user",
      name: userName,
    };
  }

  return {
    status: "missing",
    source: "none",
    message: MISSING_OPERATOR_IDENTITY_MESSAGE,
  };
}

interface KioskOperatorState {
  stationUserId: string | null;
  operatorToken: string | null;
  expiresAt: string | null;
  operator: ActiveKioskOperator | null;
  /** اپراتوری که اعتبار توکنش وسط شیفت تمام شده و تا تأیید مجدد پین یا «پایان نوبت» قفل می‌ماند. */
  expiredOperator: ActiveKioskOperator | null;
  expiredAt: string | null;
  sessionEpoch: number;
  setOperatorSession: (params: {
    stationUserId: string;
    operatorToken: string;
    expiresAt: string;
    operator: ActiveKioskOperator;
  }) => void;
  markExpired: (currentStationUserId?: string | null) => void;
  clear: () => void;
  getValidToken: (currentStationUserId?: string | null) => string | null;
  getValidOperator: (
    currentStationUserId?: string | null,
  ) => ActiveKioskOperator | null;
  isSessionExpired: (currentStationUserId?: string | null) => boolean;
  getRemainingMs: (currentStationUserId?: string | null) => number | null;
  isExpiringSoon: (
    currentStationUserId?: string | null,
    warningWindowMs?: number,
  ) => boolean;
}

const noopStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

/**
 * وضعیت اپراتور فعال روی تبلت مشترک کارگاه (DEC-02).
 *
 * عمداً در `sessionStorage` نگهداری می‌شود (نه `localStorage` ماندگار) و به
 * `stationUserId` مقید است؛ با تغییر حساب ایستگاه یا خروج به‌صورت خودکار پاک می‌شود
 * و هنگام انقضای میانهٔ شیفت، تا تأیید مجدد پین یا «پایان نوبت» وضعیت انقضا را نگه می‌دارد
 * تا عملیات کارگاه بی‌صدا به نام حساب ایستگاه ثبت نشوند (STAB-28 Addendum).
 */
export const useKioskOperatorStore = create<KioskOperatorState>()(
  persist(
    (set, get) => ({
      stationUserId: null,
      operatorToken: null,
      expiresAt: null,
      operator: null,
      expiredOperator: null,
      expiredAt: null,
      sessionEpoch: 0,
      setOperatorSession: ({
        stationUserId,
        operatorToken,
        expiresAt,
        operator,
      }) => {
        writeKioskStationBinding(stationUserId);
        set((s) => ({
          stationUserId,
          operatorToken,
          expiresAt,
          operator,
          expiredOperator: null,
          expiredAt: null,
          sessionEpoch: s.sessionEpoch + 1,
        }));
      },
      markExpired: (currentStationUserId) => {
        const s = get();
        if (
          currentStationUserId &&
          s.stationUserId &&
          s.stationUserId !== currentStationUserId
        ) {
          get().clear();
          return;
        }
        const expiredOp = s.operator ?? s.expiredOperator;
        if (!expiredOp || !s.stationUserId) {
          get().clear();
          return;
        }
        set((cur) => ({
          stationUserId: cur.stationUserId,
          operatorToken: null,
          expiresAt: null,
          operator: null,
          expiredOperator: expiredOp,
          expiredAt: cur.expiresAt ?? cur.expiredAt ?? new Date().toISOString(),
          sessionEpoch: cur.sessionEpoch + 1,
        }));
      },
      clear: () =>
        set((s) => ({
          stationUserId: null,
          operatorToken: null,
          expiresAt: null,
          operator: null,
          expiredOperator: null,
          expiredAt: null,
          sessionEpoch: s.sessionEpoch + 1,
        })),
      getValidToken: (currentStationUserId) => {
        const s = get();
        if (!s.stationUserId) return null;
        if (currentStationUserId && s.stationUserId !== currentStationUserId) {
          get().clear();
          return null;
        }
        if (!s.operatorToken || !s.expiresAt) return null;
        const expMs = Date.parse(s.expiresAt);
        if (!Number.isFinite(expMs) || Date.now() >= expMs) {
          get().markExpired(currentStationUserId);
          return null;
        }
        return s.operatorToken;
      },
      getValidOperator: (currentStationUserId) => {
        const token = get().getValidToken(currentStationUserId);
        return token ? get().operator : null;
      },
      isSessionExpired: (currentStationUserId) => {
        const s = get();
        if (!s.stationUserId) return false;
        if (currentStationUserId && s.stationUserId !== currentStationUserId) {
          get().clear();
          return false;
        }
        if (s.operatorToken && s.expiresAt) {
          const expMs = Date.parse(s.expiresAt);
          if (!Number.isFinite(expMs) || Date.now() >= expMs) {
            get().markExpired(currentStationUserId);
            return Boolean(get().expiredOperator);
          }
          return false;
        }
        return Boolean(s.expiredOperator);
      },
      getRemainingMs: (currentStationUserId) => {
        const s = get();
        if (!s.operatorToken || !s.expiresAt || !s.stationUserId) return null;
        if (currentStationUserId && s.stationUserId !== currentStationUserId) {
          return null;
        }
        const expMs = Date.parse(s.expiresAt);
        if (!Number.isFinite(expMs)) return 0;
        return Math.max(0, expMs - Date.now());
      },
      isExpiringSoon: (
        currentStationUserId,
        warningWindowMs = KIOSK_EXPIRY_WARNING_MS,
      ) => {
        const rem = get().getRemainingMs(currentStationUserId);
        return rem !== null && rem > 0 && rem <= warningWindowMs;
      },
    }),
    {
      name: "kardo-kiosk-operator",
      storage: createJSONStorage(() =>
        typeof window !== "undefined" ? window.sessionStorage : noopStorage,
      ),
      partialize: (s) => ({
        stationUserId: s.stationUserId,
        operatorToken: s.operatorToken,
        expiresAt: s.expiresAt,
        operator: s.operator,
        expiredOperator: s.expiredOperator,
        expiredAt: s.expiredAt,
      }),
    },
  ),
);

useKioskOperatorStore.subscribe((state, prevState) => {
  const sessionChanged =
    state.operatorToken !== prevState.operatorToken ||
    state.stationUserId !== prevState.stationUserId ||
    state.expiresAt !== prevState.expiresAt ||
    (state.operator?.employeeId ?? null) !==
      (prevState.operator?.employeeId ?? null) ||
    (state.expiredOperator?.employeeId ?? null) !==
      (prevState.expiredOperator?.employeeId ?? null);
  if (sessionChanged && state.sessionEpoch === prevState.sessionEpoch) {
    useKioskOperatorStore.setState({ sessionEpoch: state.sessionEpoch + 1 });
  }
});
