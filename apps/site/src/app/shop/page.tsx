import * as React from "react";
import { Suspense } from "react";
import Link from "next/link";
import { CatalogHome } from "./_components/catalog-home";
import { LatestArticlesStrip } from "./_components/latest-articles";

export default function ShopPage() {
  return (
    <>
      <Suspense fallback={<div className="mx-auto max-w-7xl px-4 py-8" />}>
        <CatalogHome />
      </Suspense>
      <LatestArticlesStrip />
      <ShopSeoText />
    </>
  );
}

function ShopSeoText() {
  return (
    <section className="mx-auto max-w-7xl px-4 pb-12">
      <div className="kardo-card p-6">
        <h2 className="text-base font-extrabold text-[#0C333A] sm:text-lg dark:text-white">
          خرید آنلاین ورق ام‌دی‌اف، درب کابینت CNC و یراق‌آلات
        </h2>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">
          کلیه ورق‌های ام‌دی‌اف، هایگلاس و فوق‌مات، نوارلبه PVC همرنگ، صفحات کابینت و
          یراق‌آلات استاندارد (لولا آرام‌بند، ریل کشو و جک کابینت) با قیمت روز و موجودی
          لحظه‌ای انبار عرضه می‌شوند. برای سفارش قطعات برش‌خورده یا درب کابینت با ابعاد
          دلخواه، از{" "}
          <Link
            href="/shop/custom-order"
            className="font-bold text-[#0C333A] underline underline-offset-4 hover:text-[#B8643B]"
          >
            فرم سفارش برش و درب سفارشی
          </Link>{" "}
          یا{" "}
          <Link
            href="/shop/doors"
            className="font-bold text-[#0C333A] underline underline-offset-4 hover:text-[#B8643B]"
          >
            کاتالوگ ۳۴ مدل درب CNC
          </Link>{" "}
          استفاده کنید.
        </p>
      </div>
    </section>
  );
}
