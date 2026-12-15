"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Clock } from "lucide-react";

import { assetUrl, getShopArticles } from "@/lib/shop-api";
import { faDate, toFa } from "@/lib/format";

export function LatestArticlesStrip() {
  const articlesQuery = useQuery({
    queryKey: ["shop", "articles"],
    queryFn: getShopArticles,
    staleTime: 60_000,
  });

  const articles = (articlesQuery.data ?? []).slice(0, 3);
  if (articles.length === 0) return null;

  return (
    <section aria-label="راهنمای خرید و مقالات" className="mx-auto max-w-7xl px-4 pb-8">
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <h2 className="text-base font-extrabold text-[#0C333A] dark:text-white">
          راهنمای خرید و مقالات فنی
        </h2>
        <Link
          href="/shop/blog"
          className="inline-flex items-center gap-1 text-xs font-bold text-[#B8643B] hover:underline"
        >
          همه مقالات
          <ArrowLeft className="size-3.5" aria-hidden />
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {articles.map((art) => (
          <Link
            key={art.id}
            href={`/shop/blog/${encodeURIComponent(art.slug)}`}
            className="kardo-card-interactive group flex flex-col overflow-hidden"
          >
            {art.coverImage && (
              <div className="aspect-[16/8.5] overflow-hidden border-b bg-muted">
                <img
                  src={assetUrl(art.coverImage)}
                  alt={art.title}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </div>
            )}
            <div className="flex flex-1 flex-col gap-2.5 p-5">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="apple-pill" data-tone="turquoise">
                  {art.tag}
                </span>
                <span>{faDate(art.publishedAt)}</span>
              </div>
              <h3 className="line-clamp-2 text-sm font-extrabold leading-snug text-[#0C333A] group-hover:text-[#B8643B] dark:text-white">
                {art.title}
              </h3>
              <p className="line-clamp-2 text-xs leading-6 text-muted-foreground">
                {art.excerpt}
              </p>
              <div className="mt-auto flex items-center justify-between pt-2 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="size-3" aria-hidden />
                  {toFa(art.readingMinutes)} دقیقه
                </span>
                <span className="font-bold text-[#B8643B]">مطالعه ←</span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
