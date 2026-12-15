"use client";

import { BadgeCheck, CreditCard, Ruler, Truck } from "lucide-react";

const ITEMS = [
  {
    icon: BadgeCheck,
    title: "ضمانت اصالت ورق و یراق",
    desc: "مغزی پرتراکم و یراق‌آلات استاندارد شرکتی",
  },
  {
    icon: Ruler,
    title: "تولید درب CNC به ابعاد سفارشی",
    desc: "۳۴ کد طرح ممبران و پلی‌اورتان با برش میلی‌متری",
  },
  {
    icon: Truck,
    title: "بسته‌بندی ایمن و ارسال سراسری",
    desc: "محافظت گوشه درب‌ها و پالت ورق تا مقصد",
  },
  {
    icon: CreditCard,
    title: "تسویه آنلاین شتاب یا در محل",
    desc: "درگاه اینترنتی، کارت‌به‌کارت و پرداخت تحویل",
  },
];

export function TrustStrip() {
  return (
    <section
      aria-label="مزایای خرید از فروشگاه"
      className="border-t border-[#0C333A]/10 bg-[#E3F2F3]/55 dark:bg-[#0C333A]/40"
    >
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-4 px-4 py-7 sm:grid-cols-2 lg:grid-cols-4">
        {ITEMS.map(({ icon: Icon, title, desc }) => (
          <div
            key={title}
            className="kardo-card flex items-center gap-3.5 p-3.5"
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-[#D88C63]/40 bg-[#0C333A] text-[#EBAA84]">
              <Icon className="size-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-extrabold text-[#0C333A] dark:text-white">
                {title}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {desc}
              </span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
