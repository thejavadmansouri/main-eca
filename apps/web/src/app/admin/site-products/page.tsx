"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Globe, ImagePlus, Check, Search, ExternalLink, Sparkles } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { LoadingState, ErrorState, EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import {
  apiUrl,
  listSiteReadyProducts,
  promoteInventoryPhotos,
  publishProductSitePage,
  type SiteReadyProduct,
} from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { qty, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";

type FilterTab = "ALL" | "READY" | "PUBLISHED" | "INCOMPLETE";

function thumbSrc(path: string | null): string | null {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  const clean = path.replace(/^\/+/, "");
  return `${apiUrl()}/admin/product-images/file/${clean}`;
}

export default function SiteProductsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = React.useState("");
  const [filterTab, setFilterTab] = React.useState<FilterTab>("ALL");

  const list = useQuery({
    queryKey: ["site-ready-products"],
    queryFn: () => listSiteReadyProducts(150),
  });

  const promote = useMutation({
    mutationFn: (id: string) => promoteInventoryPhotos(id),
    onSuccess: (res) => {
      toast.success(
        res.promoted > 0
          ? `${toFa(res.promoted)} تصویر برای انتشار آماده شد`
          : "تصویر جدیدی برای تبدیل یافت نشد",
      );
      if (res.published) toast.success("صفحهٔ کالا در سایت منتشر شد");
      qc.invalidateQueries({ queryKey: ["site-ready-products"] });
    },
    onError: (e: unknown) =>
      toast.error(e instanceof ApiException ? e.message : "تبدیل عکس ناموفق بود"),
  });

  const publish = useMutation({
    mutationFn: (id: string) => publishProductSitePage(id),
    onSuccess: (res) => {
      if (res.published) toast.success("صفحهٔ کالا در سایت منتشر شد");
      else toast.message(res.reason ?? "پیش‌نیازهای انتشار هنوز تکمیل نیست");
      qc.invalidateQueries({ queryKey: ["site-ready-products"] });
    },
    onError: (e: unknown) =>
      toast.error(e instanceof ApiException ? e.message : "انتشار ناموفق بود"),
  });

  const allRows: SiteReadyProduct[] = list.data?.data ?? [];
  const busyId =
    promote.isPending || publish.isPending
      ? (promote.variables ?? publish.variables)
      : null;

  // فیلترینگ بر اساس جستجو و تب فعال
  const filteredRows = React.useMemo(() => {
    return allRows.filter((p) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchName = p.name.toLowerCase().includes(q);
        const matchSku = p.sku.toLowerCase().includes(q);
        if (!matchName && !matchSku) return false;
      }

      if (filterTab === "READY") return p.ready && !p.showOnline;
      if (filterTab === "PUBLISHED") return p.showOnline;
      if (filterTab === "INCOMPLETE") return !p.ready && !p.showOnline;
      return true;
    });
  }, [allRows, search, filterTab]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="انتشار صفحهٔ سایت کالاها"
        description="آماده‌سازی تصاویر، بررسی چک‌لیست موجودی و لیبل، و انتشار در کاتالوگ آنلاین"
        icon={Globe}
      />

      {/* نوار جستجو و تب‌های وضعیت */}
      <Card className="p-3 border shadow-xs bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 rounded-lg bg-muted/60 p-1 border">
            {[
              { id: "ALL", label: "همه کالاها", count: allRows.length },
              {
                id: "READY",
                label: "آماده انتشار",
                count: allRows.filter((p) => p.ready && !p.showOnline).length,
              },
              {
                id: "PUBLISHED",
                label: "منتشر شده",
                count: allRows.filter((p) => p.showOnline).length,
              },
              {
                id: "INCOMPLETE",
                label: "نیازمند تکمیل",
                count: allRows.filter((p) => !p.ready && !p.showOnline).length,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id as FilterTab)}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-all select-none cursor-pointer",
                  filterTab === tab.id
                    ? "bg-background text-foreground shadow-xs font-bold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
                <Badge variant="secondary" className="text-[10px] h-4 px-1 font-mono">
                  {toFa(tab.count)}
                </Badge>
              </button>
            ))}
          </div>

          <div className="relative w-72">
            <Search className="size-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="جستجو با نام کالا یا SKU..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 pe-8 text-xs bg-background"
            />
          </div>
        </div>
      </Card>

      {list.isLoading ? (
        <LoadingState />
      ) : list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !filteredRows.length ? (
        <Card className="p-12 text-center text-xs text-muted-foreground border">
          کالایی با این مشخصات یافت نشد. پس از ورود کالا به انبار و ثبت تصویر، در این لیست قرار می‌گیرد.
        </Card>
      ) : (
        <Card className="overflow-hidden border shadow-xs bg-card">
          <Table className="text-xs">
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="font-bold">محصول و شناسه</TableHead>
                <TableHead className="w-28 font-bold">موجودی انبار</TableHead>
                <TableHead className="font-bold">چک‌لیست الزامات انتشار</TableHead>
                <TableHead className="w-48 text-start font-bold">اقدام و وضعیت</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((p) => {
                const src = thumbSrc(p.image);
                const isPending = busyId === p.id;
                return (
                  <TableRow key={p.id} className="hover:bg-muted/20">
                    {/* ستون ادغام‌شده: عکس + نام + SKU */}
                    <TableCell>
                      <div className="flex items-center gap-3">
                        {src ? (
                          <img
                            src={src}
                            alt=""
                            className="size-11 rounded-md border object-cover shrink-0"
                          />
                        ) : (
                          <div className="flex size-11 shrink-0 items-center justify-center rounded-md border border-dashed bg-muted text-muted-foreground">
                            <ImagePlus className="size-4" />
                          </div>
                        )}
                        <div>
                          <p className="font-bold text-foreground text-[13px]">{p.name}</p>
                          <div className="flex items-center gap-2 mt-0.5" dir="ltr">
                            <span className="font-mono text-xs text-muted-foreground bg-muted/60 px-1 rounded">
                              {p.sku}
                            </span>
                          </div>
                        </div>
                      </div>
                    </TableCell>

                    {/* ستون موجودی */}
                    <TableCell className="font-mono font-bold text-xs text-foreground">
                      {qty(p.stock)}
                    </TableCell>

                    {/* چک‌لیست افقی و شکیل الزامات انتشار */}
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border",
                            p.stock > 0
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300"
                              : "bg-muted/60 text-muted-foreground border-border",
                          )}
                        >
                          {p.stock > 0 ? "✓ موجودی انبار" : "○ کسری موجودی"}
                        </span>

                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border",
                            p.hasImage
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300"
                              : "bg-muted/60 text-muted-foreground border-border",
                          )}
                        >
                          {p.hasImage ? "✓ تصویر سایت" : "○ بدون عکس"}
                        </span>

                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border",
                            p.hasLabel
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300"
                              : "bg-muted/60 text-muted-foreground border-border",
                          )}
                        >
                          {p.hasLabel ? "✓ لیبل بارکد" : "○ بدون لیبل"}
                        </span>
                      </div>
                    </TableCell>

                    {/* عملیات متناسب با مرحله فعلی */}
                    <TableCell>
                      {p.showOnline ? (
                        <div className="flex items-center gap-2">
                          <Badge className="bg-emerald-600 text-white gap-1 text-[10px]">
                            <Check className="size-3" />
                            منتشر شده
                          </Badge>
                          {p.sitePath && (
                            <span className="font-mono text-[11px] text-muted-foreground truncate max-w-[140px]" dir="ltr">
                              {p.sitePath}
                            </span>
                          )}
                        </div>
                      ) : !p.hasImage ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1.5 text-xs font-semibold"
                          disabled={isPending}
                          onClick={() => promote.mutate(p.id)}
                        >
                          <Sparkles className="size-3 text-purple-600" />
                          آماده‌سازی عکس
                        </Button>
                      ) : p.ready ? (
                        <Button
                          size="sm"
                          className="h-8 gap-1.5 text-xs font-bold bg-primary text-primary-foreground shadow-xs"
                          disabled={isPending}
                          onClick={() => publish.mutate(p.id)}
                        >
                          <Globe className="size-3" />
                          انتشار در سایت
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          در انتظار تکمیل پیش‌نیازها
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
