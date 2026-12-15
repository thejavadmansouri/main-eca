"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, DoorOpen, Ruler } from "lucide-react";

import { assetUrl, getShopArticle, getShopPages } from "@/lib/shop-api";
import { faDate } from "@/lib/format";

const SHORT_PAGE_TITLES: Record<string, string> = {
  "about-us": "درباره ما",
  "shipping-guide": "شرایط ارسال و بسته‌بندی",
  "quality-warranty": "ضمانت و مرجوعی",
};

export default function ShopStaticContentPage() {
  const params = useParams<{ slug: string }>();
  const slug = decodeURIComponent(params?.slug ?? "");

  const pageQuery = useQuery({
    queryKey: ["shop", "page", slug],
    queryFn: () => getShopArticle(slug),
    enabled: Boolean(slug),
  });

  const pagesListQuery = useQuery({
    queryKey: ["shop", "pages"],
    queryFn: getShopPages,
    staleTime: 60_000,
  });

  const page = pageQuery.data;
  const allPages = pagesListQuery.data ?? [];

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/shop"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#195A63] hover:text-[#B8643B]"
        >
          <ArrowRight className="size-4" aria-hidden />
          بازگشت به فروشگاه
        </Link>

        {allPages.length > 1 && (
          <nav aria-label="صفحات راهنما" className="flex flex-wrap gap-1.5">
            {allPages.map((pg) => {
              const active = pg.slug === slug;
              return (
                <Link
                  key={pg.slug}
                  href={`/shop/page/${encodeURIComponent(pg.slug)}`}
                  className={`rounded-full px-3 py-1 text-xs font-bold transition-colors ${
                    active
                      ? "bg-[#0C333A] text-white"
                      : "border border-border bg-card text-foreground hover:border-[#0C333A]/40"
                  }`}
                >
                  {SHORT_PAGE_TITLES[pg.slug] ?? pg.title}
                </Link>
              );
            })}
          </nav>
        )}
      </div>

      {pageQuery.isLoading ? (
        <div className="kardo-card space-y-4 p-8">
          <div className="pc-velvet-skeleton h-7 w-2/3 rounded-lg" />
          <div className="pc-velvet-skeleton h-48 w-full rounded-xl" />
        </div>
      ) : pageQuery.isError || !page ? (
        <div className="kardo-card py-14 text-center">
          <p className="text-base font-bold">این صفحه پیدا نشد</p>
          <Link href="/shop" className="pc-btn pc-btn-outline mt-3 text-xs">
            صفحه اصلی فروشگاه
          </Link>
        </div>
      ) : (
        <article className="kardo-card overflow-hidden">
          {page.coverImage && (
            <div className="aspect-[21/8] overflow-hidden border-b bg-muted">
              <img
                src={assetUrl(page.coverImage)}
                alt={page.title}
                className="h-full w-full object-cover"
              />
            </div>
          )}

          <div className="p-6 sm:p-10">
            <p className="text-xs text-muted-foreground">
              بروزرسانی: {faDate(page.publishedAt)}
            </p>
            <h1 className="mt-1.5 text-xl font-black text-[#0C333A] sm:text-2xl dark:text-white">
              {page.title}
            </h1>

            {page.excerpt && (
              <p className="mt-4 rounded-xl border-r-4 border-[#0C333A] bg-muted/50 p-4 text-sm font-medium leading-7">
                {page.excerpt}
              </p>
            )}

            <div className="mt-6 space-y-4 text-[15px] leading-8 text-foreground/95">
              {page.body
                .split(/\n{2,}/)
                .map((p) => p.trim())
                .filter(Boolean)
                .map((para, idx) => (
                  <p key={idx} className="whitespace-pre-line">
                    {para}
                  </p>
                ))}
            </div>

            <div className="mt-9 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-muted/40 p-4">
              <span className="text-xs font-bold text-[#0C333A]">
                مشاهده کاتالوگ درب‌های CNC یا ثبت لیست ابعاد برش:
              </span>
              <div className="flex flex-wrap gap-2">
                <Link href="/shop/doors" className="pc-btn pc-btn-outline py-2 text-xs">
                  <DoorOpen className="size-4" aria-hidden />
                  کاتالوگ درب‌ها
                </Link>
                <Link href="/shop/custom-order" className="pc-btn pc-btn-copper py-2 text-xs">
                  <Ruler className="size-4" aria-hidden />
                  ثبت سفارش برش
                </Link>
              </div>
            </div>
          </div>
        </article>
      )}
    </div>
  );
}
