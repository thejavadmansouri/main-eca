"use client";

import * as React from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { DirectionProvider } from "@radix-ui/react-direction";
import { useLiveEvents } from "@/lib/use-live-events";
import { currencyConfig, setCurrencyConfig } from "@/lib/currency";
import { clearClientMediaCaches, getShopSettings } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { clearChatLocalStateForUser } from "@/lib/chat-offline-store";
import {
  clearKioskStationBinding,
  useKioskOperatorStore,
} from "@/lib/kiosk-operator-store";
import {
  clearFastCheckoutMethod,
  clearSavedCarts,
} from "@/app/admin/pos/_lib/carts-persist";

/**
 * ایزوله‌سازی کامل کش React Query، کش رسانه‌های Blob و پیش‌نویس/صف آفلاین چت به حساب کاربر جاری.
 * با هر تغییر حساب یا خروج روی مرورگر/تبلت مشترک، کل دادهٔ محلی کاربر قبلی پاک می‌شود (STAB-58).
 */
function SessionIsolationBridge({ client }: { client: QueryClient }) {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const prevUserIdRef = React.useRef<string | null | undefined>(undefined);

  React.useEffect(() => {
    const prev = prevUserIdRef.current;
    prevUserIdRef.current = userId;
    if (prev !== undefined && prev !== userId) {
      if (prev) {
        clearChatLocalStateForUser(prev);
        clearKioskStationBinding(prev);
      }
      clearSavedCarts(undefined, prev);
      clearFastCheckoutMethod();
      client.clear();
      clearClientMediaCaches();
      useKioskOperatorStore.getState().clear();
    }
  }, [userId, client]);

  return null;
}

/**
 * داخلِ Provider mount می‌شود تا useQueryClient از context به همان client برسد.
 * چیزی render نمی‌کند؛ فقط سوکتِ realtime را نگه می‌دارد.
 */
function LiveEventsBridge() {
  useLiveEvents();
  return null;
}

/**
 * واحدِ پولِ نمایش را یک بار از تنظیمات فروشگاه می‌خواند و در `lib/currency`
 * می‌نشاند.
 *
 * چیزی render نمی‌کند و عمداً منتظرش نمی‌مانیم: تا وقتی پاسخ نرسیده، پیش‌فرضِ
 * «تبدیل نکن» برقرار است، یعنی بدترین حالتْ همان رفتار قبلیِ برنامه است نه یک
 * عددِ ده‌برابرشده. با رسیدنِ پاسخ، `setState` رندرِ دوباره را می‌اندازد تا
 * مبلغ‌هایی که قبلِ آن کشیده شده‌اند هم با واحد درست بازنویسی شوند.
 */
function CurrencyBridge({ onConversionActive }: { onConversionActive: () => void }) {
  const settings = useQuery({
    queryKey: ["shop-settings"],
    queryFn: getShopSettings,
    staleTime: Infinity,
  });

  const lastSynced = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!settings.data) return;

    const stored = settings.data.storedUnit ?? "RIAL";
    const panel = settings.data.panelUnit ?? "RIAL";
    const sig = `${stored}:${panel}`;
    if (lastSynced.current === sig) return;

    const prev = currencyConfig();
    lastSynced.current = sig;
    setCurrencyConfig({ stored, panel });

    if (prev.stored !== stored || prev.panel !== panel || stored !== panel) {
      onConversionActive();
    }
  }, [settings.data, onConversionActive]);

  return null;
}

export function QueryProvider({ children }: { children: React.ReactNode }) {
  /*
   * تنظیمِ واحدِ پولِ پنل همیشه لازم است: این اپ فقط پنلِ مغازه است و سایتِ
   * عمومی (`/shop`) به اپِ جداگانه‌ی `apps/site` منتقل شده. آنجا واحدِ پول از
   * `ShopSettingsProvider` (endpoint عمومیِ `/shop/settings`) می‌آید؛ اینجا
   * از `/shop-settings` کارکنان که endpointِ انبار است.
   */
  const [client] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            refetchOnWindowFocus: false,
            staleTime: 30_000,
          },
        },
      })
  );

  // با فعال‌شدنِ تبدیلِ واحد یک بار بالا می‌رود تا درختِ زیرین دوباره ساخته شود.
  const [currencyEpoch, setCurrencyEpoch] = React.useState(0);
  const bumpEpoch = React.useCallback(() => setCurrencyEpoch((n) => n + 1), []);

  return (
    <QueryClientProvider client={client}>
      <DirectionProvider dir="rtl">
        <SessionIsolationBridge client={client} />
        <LiveEventsBridge />
        <CurrencyBridge onConversionActive={bumpEpoch} />
        <React.Fragment key={currencyEpoch}>{children}</React.Fragment>
      </DirectionProvider>
    </QueryClientProvider>
  );
}
