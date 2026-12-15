"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Clock, Search, X } from "lucide-react";

import { assetUrl, getShopArticles } from "@/lib/shop-api";
import { faDate, toFa } from "@/lib/format";

export default function ShopBlogPage() {
  const [q, setQ] = React.useState("");

  const articlesQuery = useQuery({
    queryKey: ["shop", "articles"],
    queryFn: getShopArticles,
    staleTime: 30_000,
  });

  const articles = articlesQuery.data ?? [];

  const filtered = React.useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return articles;
    return articles.filter(
      (a) =>
        a.title.toLowerCase().includes(term) ||
        a.excerpt.toLowerCase().includes(term) ||
        a.tag.toLowerCase().includes(term)
    );
  }, [articles, q]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      {/* هدر یک‌ردیفه و تمیز بدون کپسول‌های شلوغ و بدون شکستن خط جستجو */}
      <div className="mb-7 flex flex-col justify-between gap-4 border-b pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-xl font-black text-[#0C333A] sm:text-2xl dark:text-white">
            مجله و راهنمای خرید صنایع چوب
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            راهنمای فنی انتخاب ورق ام‌دی‌اف و هایگلاس، درب‌های کابینت CNC و یراق‌آلات استاندارد.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجو در مقالات…"
            aria-label="جستجو در مقالات"
            className="h-9 w-full rounded-xl border border-border bg-card pr-9 pl-7 text-xs outline-none transition-colors focus:border-[#0C333A]"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              aria-label="پاک کردن جستجو"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          )}
        </div>
      </div>

      {articlesQuery.isLoading ? (
        <div className="grid gap-5 md:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="kardo-card space-y-3 p-6">
              <div className="pc-velvet-skeleton h-4 w-28 rounded-md" />
              <div className="pc-velvet-skeleton h-6 w-3/4 rounded-lg" />
              <div className="pc-velvet-skeleton h-14 w-full rounded-lg" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="kardo-card py-14 text-center">
          <p className="text-sm font-bold text-[#0C333A]">
            مطلبی با عبارت «{q}» پیدا نشد.
          </p>
          <button
            type="button"
            onClick={() => setQ("")}
            className="pc-btn pc-btn-outline mt-3 text-xs"
          >
            نمایش همه مطالب
          </button>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {filtered.map((article) => (
            <Link
              key={article.id}
              href={`/shop/blog/${encodeURIComponent(article.slug)}`}
              className="kardo-card-interactive group flex flex-col overflow-hidden"
            >
              {article.coverImage && (
                <div className="aspect-[16/8.5] overflow-hidden border-b bg-muted">
                  <img
                    src={assetUrl(article.coverImage)}
                    alt={article.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </div>
              )}

              <div className="flex flex-1 flex-col gap-3 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="apple-pill" data-tone="turquoise">
                    {article.tag}
                  </span>
                  <div className="flex items-center gap-3">
                    <span>{faDate(article.publishedAt)}</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="size-3.5" aria-hidden />
                      {toFa(article.readingMinutes)} دقیقه
                    </span>
                  </div>
                </div>

                <h2 className="text-base font-extrabold leading-snug text-[#0C333A] transition-colors group-hover:text-[#B8643B] sm:text-lg dark:text-white">
                  {article.title}
                </h2>

                <p className="line-clamp-3 text-sm leading-7 text-muted-foreground">
                  {article.excerpt}
                </p>

                <span className="mt-auto inline-flex items-center gap-1 pt-2 text-xs font-extrabold text-[#B8643B]">
                  مطالعه کامل مطلب
                  <ArrowLeft
                    className="size-3.5 transition-transform group-hover:-translate-x-1"
                    aria-hidden
                  />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
