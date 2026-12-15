"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  GitCompareArrows,
  Layers,
  LogOut,
  Package,
  Search,
  ShoppingBag,
  UserRound,
  X,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { useShopSettings } from "./settings";
import { OtpDialog } from "./otp-dialog";
import { cartCount, useShopCart } from "@/lib/shop-cart";
import { useShopCompare } from "@/lib/shop-compare";
import { useShopAuth } from "@/lib/shop-auth";
import { useShopLogin } from "@/lib/shop-login-ui";
import { toFa } from "@/lib/format";

const NAV_LINKS = [
  { href: "/shop", label: "فروشگاه", exact: true },
  { href: "/shop/doors", label: "درب‌های CNC", exact: false },
  { href: "/shop/custom-order", label: "سفارش برش", exact: false },
  { href: "/shop/blog", label: "مجله و راهنما", exact: false },
];

export function ShopNavbar() {
  const { settings } = useShopSettings();
  const router = useRouter();
  const pathname = usePathname();
  const items = useShopCart((s) => s.items);
  const compareIds = useShopCompare((s) => s.ids);
  const { token, customer, clear } = useShopAuth();
  const [q, setQ] = React.useState("");
  const loginOpen = useShopLogin((s) => s.open);
  const requestLogin = useShopLogin((s) => s.request);
  const setLoginOpen = useShopLogin((s) => s.setOpen);
  const loginOnSuccess = useShopLogin((s) => s.onSuccess);

  const count = cartCount(items);
  const compareCount = compareIds.length;

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    router.push(term ? `/shop?q=${encodeURIComponent(term)}` : "/shop");
  };

  return (
    <header className="kardo-glass sticky top-0 z-40">
      <div className="mx-auto flex h-15 max-w-7xl items-center gap-4 px-4">
        {/* لوگو و نام فروشگاه */}
        <Link
          href="/shop"
          className="flex shrink-0 items-center gap-2.5 font-extrabold tracking-tight text-[#0C333A] transition-opacity hover:opacity-85 dark:text-white"
        >
          <span className="flex size-8.5 items-center justify-center rounded-xl bg-[#0C333A] text-[#EBAA84]">
            <Layers className="size-4" aria-hidden />
          </span>
          <span className="max-w-[170px] truncate text-sm sm:max-w-none sm:text-[15px]">
            {settings?.name ?? "فروشگاه صنایع چوب"}
          </span>
        </Link>

        {/* لینک‌های یکدست ناوبری */}
        <nav aria-label="بخش‌های فروشگاه" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map(({ href, label, exact }) => {
            const active = exact ? pathname === href : pathname?.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                  active
                    ? "bg-[#0C333A] text-white"
                    : "text-foreground/80 hover:bg-muted hover:text-foreground"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        {/* جستجوی دسکتاپ با عرض کافی تا متن بریده نشود */}
        <form onSubmit={submitSearch} className="relative mx-auto hidden max-w-md flex-1 sm:block">
          <Search
            className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            className="h-9 rounded-xl border-border bg-card pr-9 pl-8 text-xs focus:border-[#0C333A]"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجوی ورق، یراق یا کد کالا…"
            aria-label="جستجوی کالا"
          />
          {q && (
            <button
              type="button"
              onClick={() => {
                setQ("");
                router.push("/shop");
              }}
              aria-label="پاک کردن جستجو"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          )}
        </form>

        {/* اکشن‌های سمت چپ */}
        <div className="ms-auto flex shrink-0 items-center gap-1.5 sm:ms-0">
          <Link
            href="/shop/compare"
            aria-label="مقایسه کالاها"
            className="relative hidden h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold text-foreground/85 transition-colors hover:bg-muted sm:inline-flex"
          >
            <GitCompareArrows className="size-4 text-[#195A63]" aria-hidden />
            <span className="hidden xl:inline">مقایسه</span>
            {compareCount > 0 && (
              <Badge className="h-4.5 min-w-4.5 rounded-full bg-[#B8643B] px-1.5 text-[11px] font-bold text-white">
                {toFa(compareCount)}
              </Badge>
            )}
          </Link>

          <Link
            href="/shop/orders"
            className="hidden h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold text-foreground/85 transition-colors hover:bg-muted md:inline-flex"
          >
            <Package className="size-4 text-[#195A63]" aria-hidden />
            <span>سفارش‌ها</span>
          </Link>

          <Link
            href="/shop/cart"
            aria-label="سبد خرید"
            className="relative flex size-9 items-center justify-center rounded-xl border border-border bg-card text-[#0C333A] transition-colors hover:border-[#0C333A]"
          >
            <ShoppingBag className="size-4.5" aria-hidden />
            {count > 0 && (
              <span className="absolute -left-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#B8643B] px-1 text-[11px] font-black text-white">
                {toFa(count)}
              </span>
            )}
          </Link>

          {token ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="منوی حساب مشتری"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-bold text-foreground hover:border-[#0C333A]"
                >
                  <UserRound className="size-4" aria-hidden />
                  <span className="hidden sm:inline">
                    {customer?.firstName ?? "حساب من"}
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52 rounded-2xl">
                <DropdownMenuLabel className="font-mono text-xs" dir="ltr">
                  {customer?.phone}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/shop/account">حساب کاربری و علاقه‌مندی‌ها</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/shop/orders">سفارش‌های من</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/shop/custom-order">ثبت سفارش برش و درب</Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive"
                  onSelect={() => clear()}
                >
                  <LogOut className="size-4" aria-hidden /> خروج از حساب
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <button
              type="button"
              onClick={() => requestLogin()}
              className="pc-btn pc-btn-primary h-9 rounded-xl px-3.5 py-1 text-xs"
            >
              ورود
            </button>
          )}
        </div>
      </div>

      {/* جستجوی موبایل */}
      <form onSubmit={submitSearch} className="border-t border-border/60 px-4 py-2 sm:hidden">
        <div className="relative">
          <Search
            className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            className="h-9 rounded-xl border-border bg-card pr-9 pl-8 text-xs"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجوی ورق، یراق یا کد کالا…"
            aria-label="جستجوی کالا در موبایل"
          />
        </div>
      </form>

      <OtpDialog
        open={loginOpen}
        onOpenChange={setLoginOpen}
        onSuccess={loginOnSuccess ?? undefined}
      />
    </header>
  );
}
