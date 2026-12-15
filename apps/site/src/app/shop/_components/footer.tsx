"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CreditCard, Layers, MapPin, Phone } from "lucide-react";

import { useShopSettings } from "./settings";
import { getShopPages } from "@/lib/shop-api";
import { toFa } from "@/lib/format";

const BASE_LINKS = [
  { href: "/shop", label: "فروشگاه" },
  { href: "/shop/doors", label: "کاتالوگ درب‌های CNC" },
  { href: "/shop/custom-order", label: "سفارش برش و درب" },
  { href: "/shop/blog", label: "مجله و راهنما" },
  { href: "/admin", label: "پنل مدیریت سایت" },
];

export function ShopFooter() {
  const { settings } = useShopSettings();
  const pagesQuery = useQuery({
    queryKey: ["shop", "pages"],
    queryFn: getShopPages,
    staleTime: 60_000,
  });
  const quickLinks = [
    ...BASE_LINKS,
    ...(pagesQuery.data ?? []).map((p) => ({
      href: `/shop/page/${encodeURIComponent(p.slug)}`,
      label: p.title,
    })),
  ];
  const name = settings?.name ?? "فروشگاه صنایع چوب";
  const year = toFa(new Date().getFullYear());

  return (
    <footer className="border-t border-[#D88C63]/40 bg-[#071F24] pb-20 text-[#E3F2F3] sm:pb-0">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <p className="flex items-center gap-2.5 text-base font-extrabold text-white">
            <span className="flex size-8 items-center justify-center rounded-xl bg-[#0C333A] text-[#EBAA84]">
              <Layers className="size-4" aria-hidden />
            </span>
            <span>{name}</span>
          </p>
          <p className="mt-3 text-sm leading-7 text-[#B8D5D7]">
            {settings?.footer
              ? settings.footer
              : "تأمین مستقیم ورق ام‌دی‌اف و هایگلاس، تولید سفارشی درب کابینت CNC، نوارلبه PVC و یراق‌آلات استاندارد کابینت."}
          </p>
        </div>

        <nav aria-label="دسترسی سریع">
          <p className="mb-3 text-sm font-bold text-[#EBAA84]">دسترسی سریع</p>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-2">
            {quickLinks.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  className="text-xs text-[#CBE2E3] transition-colors hover:text-[#EBAA84] sm:text-sm"
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <p className="mb-3 text-sm font-bold text-[#EBAA84]">تماس و تسویه</p>
          <ul className="space-y-2.5 text-sm text-[#CBE2E3]">
            {settings?.address && (
              <li className="flex items-start gap-2">
                <MapPin className="mt-1 size-4 shrink-0 text-[#EBAA84]" aria-hidden />
                <span>{settings.address}</span>
              </li>
            )}
            {settings?.phone && (
              <li className="flex items-center gap-2">
                <Phone className="size-4 shrink-0 text-[#EBAA84]" aria-hidden />
                <a
                  href={`tel:${settings.phone}`}
                  dir="ltr"
                  className="font-bold text-white hover:text-[#EBAA84]"
                >
                  {settings.phone}
                </a>
              </li>
            )}
            {settings?.cardNumber && settings?.cardHolder && (
              <li className="flex items-start gap-2 rounded-xl border border-white/10 bg-[#0C333A]/70 p-3 text-xs">
                <CreditCard className="mt-0.5 size-4 shrink-0 text-[#EBAA84]" aria-hidden />
                <span>
                  شماره کارت:{" "}
                  <span dir="ltr" className="font-mono font-bold text-white">
                    {settings.cardNumber}
                  </span>
                  {" — "}
                  {settings.cardHolder}
                </span>
              </li>
            )}
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10 bg-black/20">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-[#9ABCC0]">
          <span>
            © {year} {name} — تمامی حقوق محفوظ است.
          </span>
          <span>پشتیبانی نرم‌افزاری کاردو</span>
        </div>
      </div>
    </footer>
  );
}
