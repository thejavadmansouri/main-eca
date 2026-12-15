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

interface KioskOperatorState {
  stationUserId: string | null;
  operatorToken: string | null;
  expiresAt: string | null;
  operator: ActiveKioskOperator | null;
  /** اپراتوری که اعتبار توکنش وسط شیفت تمام شده و تا تأیید مجدد پین یا «پایان نوبت» قفل می‌ماند. */
  expiredOperator: ActiveKioskOperator | null;
  expiredAt: string | null;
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
      setOperatorSession: ({
        stationUserId,
        operatorToken,
        expiresAt,
        operator,
      }) =>
        set({
          stationUserId,
          operatorToken,
          expiresAt,
          operator,
          expiredOperator: null,
          expiredAt: null,
        }),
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
        set({
          stationUserId: s.stationUserId,
          operatorToken: null,
          expiresAt: null,
          operator: null,
          expiredOperator: expiredOp,
          expiredAt: s.expiresAt ?? s.expiredAt ?? new Date().toISOString(),
        });
      },
      clear: () =>
        set({
          stationUserId: null,
          operatorToken: null,
          expiresAt: null,
          operator: null,
          expiredOperator: null,
          expiredAt: null,
        }),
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
