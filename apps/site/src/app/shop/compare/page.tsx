"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowRight,
  GitCompareArrows,
  Layers,
  Plus,
  Trash2,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";

import { Price } from "../_components/price";
import { Stars } from "../_components/stars";
import { assetUrl, getShopProductsByIds } from "@/lib/shop-api";
import { useShopCompare, MAX_COMPARE_ITEMS } from "@/lib/shop-compare";
import { useShopCart } from "@/lib/shop-cart";
import { STOCK_LABELS } from "@/lib/shop-format";
import { toFa } from "@/lib/format";
import type { ShopProduct } from "@/lib/shop-types";

export default function ShopComparePage() {
  const ids = useShopCompare((s) => s.ids);
  const remove = useShopCompare((s) => s.remove);
  const clear = useShopCompare((s) => s.clear);
  const addCart = useShopCart((s) => s.add);

  const [onlyDiff, setOnlyDiff] = React.useState(false);

  const productsQuery = useQuery({
    queryKey: ["shop", "compare", ids.join(",")],
    queryFn: () => getShopProductsByIds(ids),
    enabled: ids.length > 0,
  });

  // حفظ ترتیب انتخاب کاربر
  const products = React.useMemo(() => {
    const map = new Map((productsQuery.data ?? []).map((p) => [p.id, p]));
    return ids.map((id) => map.get(id)).filter(Boolean) as ShopProduct[];
  }, [ids, productsQuery.data]);

  const rows: {
    key: string;
    label: string;
    render: (p: ShopProduct) => React.ReactNode;
    rawValue: (p: ShopProduct) => string;
  }[] = [
    {
      key: "brand",
      label: "برند تولیدکننده",
      render: (p) => <span className="font-semibold">{p.brand ?? "—"}</span>,
      rawValue: (p) => p.brand ?? "",
    },
    {
      key: "category",
      label: "گروه کالایی",
      render: (p) => p.category ?? "—",
      rawValue: (p) => p.category ?? "",
    },
    {
      key: "sku",
      label: "کد کالا / رنگ (SKU)",
      render: (p) =>
        p.sku ? (
          <span dir="ltr" className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs">
            {p.sku}
          </span>
        ) : (
          "—"
        ),
      rawValue: (p) => p.sku ?? "",
    },
    {
      key: "unit",
      label: "واحد فروش",
      render: (p) => p.unit ?? "عدد",
      rawValue: (p) => p.unit ?? "عدد",
    },
    {
      key: "stock",
      label: "وضعیت موجودی انبار",
      render: (p) => {
        const st = STOCK_LABELS[p.stock] ?? STOCK_LABELS.OUT;
        return <Badge className={st.cls}>{st.label}</Badge>;
      },
      rawValue: (p) => p.stock,
    },
    {
      key: "rating",
      label: "امتیاز خریداران",
      render: (p) =>
        p.rating.count > 0 ? (
          <span className="inline-flex items-center gap-1.5">
            <Stars value={p.rating.average} size={13} />
            <span className="text-xs tabular-nums text-muted-foreground">
              {toFa(p.rating.average.toFixed(1))} ({toFa(p.rating.count)} نظر)
            </span>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">بدون امتیاز</span>
        ),
      rawValue: (p) => `${p.rating.average}-${p.rating.count}`,
    },
    {
      key: "partNumber",
      label: "شماره فنی / کد کارخانه",
      render: (p) =>
        p.partNumber ? (
          <span dir="ltr" className="font-mono text-xs">
            {p.partNumber}
          </span>
        ) : (
          "—"
        ),
      rawValue: (p) => p.partNumber ?? "",
    },
  ];

  const visibleRows = React.useMemo(() => {
    if (!onlyDiff || products.length < 2) return rows;
    return rows.filter((r) => {
      const vals = new Set(products.map((p) => r.rawValue(p)));
      return vals.size > 1;
    });
  }, [onlyDiff, products]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/shop"
            className="mb-1.5 inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
          >
            <ArrowRight className="size-3.5" aria-hidden />
            بازگشت به کاتالوگ
          </Link>
          <h1 className="flex items-center gap-2 text-xl font-extrabold tracking-tight sm:text-2xl">
            <GitCompareArrows className="size-6 text-primary" aria-hidden />
            مقایسه فنی محصولات
            {ids.length > 0 && (
              <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary">
                {toFa(ids.length)} از {toFa(MAX_COMPARE_ITEMS)}
              </span>
            )}
          </h1>
        </div>

        {products.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            {products.length >= 2 && (
              <span className="flex items-center gap-2 rounded-xl border bg-card px-3 py-1.5 text-xs">
                <Switch
                  id="compare-diff-only"
                  checked={onlyDiff}
                  onCheckedChange={setOnlyDiff}
                />
                <label
                  htmlFor="compare-diff-only"
                  className="cursor-pointer select-none font-semibold"
                >
                  فقط نمایش تفاوت‌ها
                </label>
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={clear}
              className="rounded-xl text-xs text-destructive hover:text-destructive"
            >
              <Trash2 className="size-3.5" aria-hidden />
              پاک کردن همه
            </Button>
          </div>
        )}
      </div>

      {ids.length === 0 ? (
        <div className="apple-card flex flex-col items-center justify-center gap-3 px-4 py-20 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <GitCompareArrows className="size-7" aria-hidden />
          </span>
          <h2 className="text-base font-bold">لیست مقایسه خالی است</h2>
          <p className="max-w-md text-sm text-muted-foreground">
            در صفحه کاتالوگ یا صفحه هر محصول روی دکمه «مقایسه» بزنید تا مشخصات تا ۴ ورق یا
            یراق را شانه به شانه بررسی کنید.
          </p>
          <Button asChild className="mt-1 rounded-xl font-bold">
            <Link href="/shop">انتخاب کالا از کاتالوگ</Link>
          </Button>
        </div>
      ) : productsQuery.isLoading ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {ids.map((id) => (
            <Skeleton key={id} className="h-80 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="apple-card overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr className="border-b bg-muted/30">
                <th className="w-44 p-4 text-right text-xs font-bold text-muted-foreground">
                  مشخصات محصول
                </th>
                {products.map((p) => (
                  <th key={p.id} className="min-w-[200px] border-r p-4 align-top text-right">
                    <div className="relative flex flex-col gap-2.5">
                      <button
                        type="button"
                        onClick={() => remove(p.id)}
                        aria-label={`حذف ${p.name} از مقایسه`}
                        className="absolute left-0 top-0 rounded-full bg-muted p-1 text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive"
                      >
                        <X className="size-3.5" aria-hidden />
                      </button>

                      <Link
                        href={`/shop/product/${p.id}`}
                        className="mx-auto flex size-28 items-center justify-center overflow-hidden rounded-xl border bg-white p-2"
                      >
                        {p.image ? (
                          <img
                            src={assetUrl(p.image)}
                            alt={p.name}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <Layers className="size-8 text-muted-foreground/40" aria-hidden />
                        )}
                      </Link>

                      <Link
                        href={`/shop/product/${p.id}`}
                        className="line-clamp-2 text-sm font-bold leading-snug hover:text-primary"
                      >
                        {p.name}
                      </Link>

                      <Price price={p.price} compareAt={p.compareAt} size="sm" />

                      <Button
                        size="sm"
                        disabled={p.price == null || p.stock === "OUT"}
                        onClick={() => {
                          addCart(p.id, 1);
                          toast.success(`«${p.name}» به سبد خرید اضافه شد`);
                        }}
                        className="mt-1 w-full rounded-xl font-bold"
                      >
                        <Plus className="size-4" aria-hidden />
                        افزودن به سبد
                      </Button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {visibleRows.map((row) => (
                <tr key={row.key} className="transition-colors hover:bg-muted/25">
                  <td className="p-3.5 text-xs font-bold text-muted-foreground">
                    {row.label}
                  </td>
                  {products.map((p) => (
                    <td key={p.id} className="border-r p-3.5 text-sm">
                      {row.render(p)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
