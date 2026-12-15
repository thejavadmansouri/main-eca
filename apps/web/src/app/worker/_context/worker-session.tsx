"use client";

// طبق بخش ب سند افزونه — Context اشتراک و پایداری سشن شیفت کاری بین صفحات worker
// سشن فعال در localStorage بر اساس user.id ذخیره می‌شود تا با رفرش یا ورود مستقیم به /worker/scan حفظ بماند.
import * as React from "react";
import { useAuthStore } from "@/lib/auth-store";

const STORAGE_KEY_PREFIX = "kardo.worker-session:";

export interface ActiveWorkerShift {
  sessionId: string;
  startedAt: string;
  warehouseId?: string;
}

interface WorkerSessionState {
  sessionId: string | null;
  shift: ActiveWorkerShift | null;
  setSessionId: (
    id: string | null,
    info?: { startedAt?: string; warehouseId?: string },
  ) => void;
  clearSession: () => void;
}

const WorkerSessionContext = React.createContext<WorkerSessionState | null>(
  null,
);

function storageKeyForUser(userId: string | null | undefined): string | null {
  return userId ? `${STORAGE_KEY_PREFIX}${userId}` : null;
}

function readStoredShift(userId: string | null | undefined): ActiveWorkerShift | null {
  if (typeof window === "undefined") return null;
  const key = storageKeyForUser(userId);
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveWorkerShift> | string | null;
    if (typeof parsed === "string" && parsed.trim()) {
      return { sessionId: parsed, startedAt: new Date().toISOString() };
    }
    if (parsed && typeof parsed === "object" && typeof parsed.sessionId === "string" && parsed.sessionId.trim()) {
      return {
        sessionId: parsed.sessionId,
        startedAt: typeof parsed.startedAt === "string" ? parsed.startedAt : new Date().toISOString(),
        ...(typeof parsed.warehouseId === "string" ? { warehouseId: parsed.warehouseId } : {}),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredShift(
  userId: string | null | undefined,
  shift: ActiveWorkerShift | null,
): void {
  if (typeof window === "undefined") return;
  const key = storageKeyForUser(userId);
  if (!key) return;
  try {
    if (!shift) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(shift));
    }
  } catch {
    // در صورت محدودیت مرورگر (مثلاً حالت خصوصی)، سشن در حافظه حفظ می‌شود.
  }
}

export function WorkerSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const [shift, setShift] = React.useState<ActiveWorkerShift | null>(() =>
    readStoredShift(userId),
  );
  const prevUserIdRef = React.useRef<string | null>(userId);

  React.useEffect(() => {
    const prevUserId = prevUserIdRef.current;
    if (prevUserId === userId) return;

    // هنگام خروج کاربر یا تغییر حساب، سشن ذخیره‌شده کاربر قبلی پاک می‌شود.
    if (prevUserId) {
      writeStoredShift(prevUserId, null);
    }
    prevUserIdRef.current = userId;
    setShift(readStoredShift(userId));
  }, [userId]);

  const setSessionId = React.useCallback(
    (
      id: string | null,
      info?: { startedAt?: string; warehouseId?: string },
    ) => {
      if (!id) {
        writeStoredShift(userId, null);
        setShift(null);
        return;
      }
      const next: ActiveWorkerShift = {
        sessionId: id,
        startedAt: info?.startedAt ?? new Date().toISOString(),
        ...(info?.warehouseId ? { warehouseId: info.warehouseId } : {}),
      };
      writeStoredShift(userId, next);
      setShift(next);
    },
    [userId],
  );

  const clearSession = React.useCallback(() => {
    writeStoredShift(userId, null);
    setShift(null);
  }, [userId]);

  const value = React.useMemo(
    () => ({
      sessionId: shift?.sessionId ?? null,
      shift,
      setSessionId,
      clearSession,
    }),
    [shift, setSessionId, clearSession],
  );

  return (
    <WorkerSessionContext.Provider value={value}>
      {children}
    </WorkerSessionContext.Provider>
  );
}

export function useWorkerSession(): WorkerSessionState {
  const ctx = React.useContext(WorkerSessionContext);
  if (!ctx) {
    throw new Error(
      "useWorkerSession باید داخل WorkerSessionProvider استفاده شود",
    );
  }
  return ctx;
}
