"use client";

import { createContext, useContext, type ReactNode } from "react";

import { useAuthStore } from "@/lib/auth-store";
import { useCarts } from "./carts";

/**
 * تب‌های فاکتورِ در جریان، بالاتر از صفحه‌ی صندوق نگه داشته می‌شوند.
 *
 * چرا Context و نه state داخلِ خودِ `PosPage`: در App Router وقتی کاربر از صندوق
 * به هر صفحه‌ی دیگری می‌رود، `PosPage` از درخت unmount می‌شود و هر state محلی‌اش
 * — یعنی همه‌ی تب‌ها — پاک می‌شود. layoutِ ادمین هنگام جابه‌جایی بین صفحات
 * unmount نمی‌شود، پس این Provider همان‌جا می‌نشیند و تب‌ها بین رفت‌وآمدها زنده
 * می‌مانند. با تغییر کاربر یا خروج، کل Provider بر اساس `userId` بازنشانی می‌شود (02.05-F06).
 */
type CartsApi = ReturnType<typeof useCarts>;

const CartsContext = createContext<CartsApi | null>(null);

function CartsProviderInner({ children }: { children: ReactNode }) {
  const value = useCarts();
  return <CartsContext.Provider value={value}>{children}</CartsContext.Provider>;
}

export function CartsProvider({ children }: { children: ReactNode }) {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  return (
    <CartsProviderInner key={userId ?? "__anon__"}>
      {children}
    </CartsProviderInner>
  );
}

export function useCartsContext(): CartsApi {
  const ctx = useContext(CartsContext);
  if (!ctx) {
    throw new Error("useCartsContext باید داخل <CartsProvider> استفاده شود");
  }
  return ctx;
}
