"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  DoorOpen,
  ListTree,
  Ruler,
  Share2,
} from "lucide-react";

import { assetUrl, getShopArticle, getShopArticles } from "@/lib/shop-api";
import { faDate, toFa } from "@/lib/format";

export default function ShopBlogArticlePage() {
  const params = useParams<{ slug: string }>();
  const slug = decodeURIComponent(params?.slug ?? "");

  const articleQuery = useQuery({
    queryKey: ["shop", "article", slug],
    queryFn: () => getShopArticle(slug),
    enabled: Boolean(slug),
  });

  const allArticlesQuery = useQuery({
    queryKey: ["shop", "articles"],
    queryFn: getShopArticles,
    staleTime: 60_000,
  });

  const a = articleQuery.data;

  const paragraphs = React.useMemo(() => {
    if (!a) return [];
    return a.body
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
  }, [a]);

  const headings = React.useMemo(() => {
    return paragraphs
      .map((para, idx) => {
        const match = /^([۰-۹0-9]+[\.\-\)]|##\s*)\s*([^:\n]{4,75})/.exec(para);
        if (!match) return null;
        return { idx, title: match[2].trim() };
      })
      .filter(Boolean) as { idx: number; title: string }[];
  }, [paragraphs]);

  const related = React.useMemo(() => {
    return (allArticlesQuery.data ?? [])
      .filter((item) => item.slug !== slug)
      .slice(0, 3);
  }, [allArticlesQuery.data, slug]);

  const copyLink = () => {
    if (typeof window !== "undefined") {
      navigator.clipboard?.writeText(window.location.href);
      toast.success("لینک مقاله کپی شد");
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-5 flex items-center justify-between">
        <Link
          href="/shop/blog"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#195A63] hover:text-[#B8643B]"
        >
          <ArrowRight className="size-4" aria-hidden />
          همه مقالات
        </Link>

        <button
          type="button"
          onClick={copyLink}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-[#0C333A] hover:border-[#0C333A]"
        >
          <Share2 className="size-3.5" aria-hidden />
          کپی لینک
        </button>
      </div>

      {articleQuery.isLoading ? (
        <div className="kardo-card space-y-4 p-6 sm:p-10">
          <div className="pc-velvet-skeleton h-7 w-3/4 rounded-lg" />
          <div className="pc-velvet-skeleton h-4 w-40 rounded-md" />
          <div className="pc-velvet-skeleton h-52 w-full rounded-xl" />
        </div>
      ) : articleQuery.isError || !a ? (
        <div className="kardo-card py-14 text-center">
          <p className="text-base font-bold">این مطلب پیدا نشد</p>
          <Link href="/shop/blog" className="pc-btn pc-btn-outline mt-3 text-xs">
            مشاهده فهرست مقالات
          </Link>
        </div>
      ) : (
        <>
          <article className="kardo-card overflow-hidden">
            {a.coverImage && (
              <div className="aspect-[21/9] overflow-hidden border-b bg-muted">
                <img
                  src={assetUrl(a.coverImage)}
                  alt={a.title}
                  className="h-full w-full object-cover"
                />
              </div>
            )}

            <div className="p-6 sm:p-10">
              <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="apple-pill" data-tone="turquoise">
                  {a.tag}
                </span>
                <span>{faDate(a.publishedAt)}</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="size-3.5" aria-hidden />
                  {toFa(a.readingMinutes)} دقیقه مطالعه
                </span>
              </div>

              <h1 className="text-xl font-black leading-snug text-[#0C333A] sm:text-2xl lg:text-3xl dark:text-white">
                {a.title}
              </h1>

              {a.excerpt && (
                <p className="mt-4 rounded-xl border-r-4 border-[#0C333A] bg-muted/50 p-4 text-sm font-medium leading-7 text-foreground/90">
                  {a.excerpt}
                </p>
              )}

              {headings.length >= 2 && (
                <nav
                  aria-label="سرفصل‌های مقاله"
                  className="mt-6 rounded-xl border bg-background p-4"
                >
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-extrabold text-[#0C333A]">
                    <ListTree className="size-4 text-[#B8643B]" aria-hidden />
                    سرفصل‌های این مطلب:
                  </p>
                  <ul className="grid gap-1.5 sm:grid-cols-2">
                    {headings.map((h, i) => (
                      <li key={h.idx}>
                        <a
                          href={`#sec-${h.idx}`}
                          className="text-xs font-semibold text-[#195A63] hover:text-[#B8643B] hover:underline"
                        >
                          {toFa(i + 1)}. {h.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
              )}

              <div className="mt-7 space-y-5 text-[15px] leading-8 text-foreground/95">
                {paragraphs.map((para, idx) =>
                  /^##\s+/.test(para) ? (
                    <h2
                      key={idx}
                      id={`sec-${idx}`}
                      className="pt-2 text-lg font-extrabold text-[#0C333A] dark:text-white"
                    >
                      {para.replace(/^##\s+/, "")}
                    </h2>
                  ) : (
                    <p key={idx} id={`sec-${idx}`} className="whitespace-pre-line">
                      {para}
                    </p>
                  )
                )}
              </div>

              <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-muted/40 p-5">
                <div>
                  <p className="text-sm font-extrabold text-[#0C333A]">
                    مشاهده محصولات و ثبت سفارش ابعاد
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    مدل‌های درب CNC یا لیست برش ورق پروژه خود را آنلاین ثبت کنید.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href="/shop/doors" className="pc-btn pc-btn-outline py-2 text-xs">
                    <DoorOpen className="size-4" aria-hidden />
                    کاتالوگ درب‌های CNC
                  </Link>
                  <Link href="/shop/custom-order" className="pc-btn pc-btn-copper py-2 text-xs">
                    <Ruler className="size-4" aria-hidden />
                    ثبت سفارش برش
                  </Link>
                </div>
              </div>
            </div>
          </article>

          {related.length > 0 && (
            <section aria-label="مطالب مرتبط" className="mt-8">
              <h2 className="mb-3 text-sm font-extrabold text-[#0C333A]">
                سایر مطالب راهنما
              </h2>
              <div className="grid gap-3.5 sm:grid-cols-3">
                {related.map((r) => (
                  <Link
                    key={r.id}
                    href={`/shop/blog/${encodeURIComponent(r.slug)}`}
                    className="kardo-card-interactive flex flex-col justify-between gap-2.5 p-4"
                  >
                    <h3 className="line-clamp-2 text-xs font-extrabold leading-relaxed text-[#0C333A] sm:text-sm">
                      {r.title}
                    </h3>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#B8643B]">
                      مطالعه
                      <ArrowLeft className="size-3.5" aria-hidden />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
