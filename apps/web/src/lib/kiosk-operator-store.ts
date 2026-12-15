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

interface KioskOperatorState {
  stationUserId: string | null;
  operatorToken: string | null;
  expiresAt: string | null;
  operator: ActiveKioskOperator | null;
  setOperatorSession: (params: {
    stationUserId: string;
    operatorToken: string;
    expiresAt: string;
    operator: ActiveKioskOperator;
  }) => void;
  clear: () => void;
  getValidToken: (currentStationUserId?: string | null) => string | null;
  getValidOperator: (
    currentStationUserId?: string | null,
  ) => ActiveKioskOperator | null;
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
 * `stationUserId` مقید است؛ با تغییر حساب ایستگاه، خروج یا انقضای توکن به‌صورت
 * خودکار پاک می‌شود.
 */
export const useKioskOperatorStore = create<KioskOperatorState>()(
  persist(
    (set, get) => ({
      stationUserId: null,
      operatorToken: null,
      expiresAt: null,
      operator: null,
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
        }),
      clear: () =>
        set({
          stationUserId: null,
          operatorToken: null,
          expiresAt: null,
          operator: null,
        }),
      getValidToken: (currentStationUserId) => {
        const s = get();
        if (!s.operatorToken || !s.expiresAt || !s.stationUserId) return null;
        if (currentStationUserId && s.stationUserId !== currentStationUserId) {
          get().clear();
          return null;
        }
        const expMs = Date.parse(s.expiresAt);
        if (!Number.isFinite(expMs) || Date.now() >= expMs) {
          get().clear();
          return null;
        }
        return s.operatorToken;
      },
      getValidOperator: (currentStationUserId) => {
        const token = get().getValidToken(currentStationUserId);
        return token ? get().operator : null;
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
      }),
    },
  ),
);
