"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  DoorOpen,
  Layers,
  Ruler,
  ShoppingBag,
  UserRound,
} from "lucide-react";

import { cartCount, useShopCart } from "@/lib/shop-cart";
import { toFa } from "@/lib/format";

export function ShopMobileNav() {
  const pathname = usePathname();
  const cartItems = useShopCart((s) => s.items);
  const count = cartCount(cartItems);

  const tabs = [
    { href: "/shop", label: "فروشگاه", icon: Layers, exact: true, badge: 0 },
    {
      href: "/shop/doors",
      label: "درب CNC",
      icon: DoorOpen,
      exact: false,
      badge: 0,
    },
    {
      href: "/shop/custom-order",
      label: "سفارش برش",
      icon: Ruler,
      exact: false,
      badge: 0,
    },
    {
      href: "/shop/cart",
      label: "سبد خرید",
      icon: ShoppingBag,
      exact: false,
      badge: count,
    },
    {
      href: "/shop/account",
      label: "حساب من",
      icon: UserRound,
      exact: false,
      badge: 0,
    },
  ];

  return (
    <nav
      aria-label="نوار پیمایش موبایل"
      className="kardo-glass fixed inset-x-0 bottom-0 z-40 border-t border-[#D88C63]/35 sm:hidden"
    >
      <div className="grid grid-cols-5 px-1 py-1.5">
        {tabs.map(({ href, label, icon: Icon, exact, badge }) => {
          const active = exact ? pathname === href : pathname?.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[11px] transition-colors ${
                active
                  ? "font-extrabold text-[#B8643B]"
                  : "font-medium text-[#4B676B] hover:text-[#0C333A]"
              }`}
            >
              <span className="relative">
                <Icon className="size-5" aria-hidden />
                {badge > 0 && (
                  <span className="absolute -left-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#B8643B] px-1 text-[10px] font-bold text-white">
                    {toFa(badge)}
                  </span>
                )}
              </span>
              <span className="truncate">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
