"use client";

import Link from "next/link";
import { GitCompareArrows, Layers, Minus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { toFa } from "@/lib/format";
import { Button } from "@/components/ui/button";

import { Price } from "./price";
import { FavoriteButton } from "./favorites";
import { Stars } from "./stars";
import { assetUrl } from "@/lib/shop-api";
import { useShopCart } from "@/lib/shop-cart";
import { MAX_COMPARE_ITEMS, useShopCompare } from "@/lib/shop-compare";
import type { ShopProduct } from "@/lib/shop-types";

const TONAL_STOCK: Record<string, { label: string; cls: string }> = {
  IN: {
    label: "موجود در انبار",
    cls: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  },
  LOW: {
    label: "موجودی محدود",
    cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  },
  OUT: {
    label: "ناموجود",
    cls: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
  },
};

export function ProductCard({ product }: { product: ShopProduct }) {
  const items = useShopCart((s) => s.items);
  const add = useShopCart((s) => s.add);
  const setQty = useShopCart((s) => s.setQuantity);

  const compareIds = useShopCompare((s) => s.ids);
  const toggleCompare = useShopCompare((s) => s.toggle);
  const isCompared = compareIds.includes(product.id);

  const inCartQty =
    items.find((it) => it.productId === product.id)?.quantity ?? 0;

  const stock = TONAL_STOCK[product.stock] ?? TONAL_STOCK.OUT;
  const img = product.image ? assetUrl(product.image) : null;
  const offPercent =
    product.compareAt != null &&
    product.price != null &&
    product.compareAt > product.price
      ? Math.round((1 - product.price / product.compareAt) * 100)
      : 0;

  const addToCart = () => {
    if (product.price == null || product.stock === "OUT") return;
    add(product.id, 1);
    toast.success(`«${product.name}» به سبد خرید اضافه شد`, {
      position: "bottom-left",
    });
  };

  const handleCompare = () => {
    const res = toggleCompare(product.id);
    if (res.full) {
      toast.error(`حداکثر ${toFa(MAX_COMPARE_ITEMS)} کالا قابل مقایسه هم‌زمان است`);
    } else if (res.added) {
      toast.success("به لیست مقایسه اضافه شد");
    }
  };

  return (
    <article className="apple-card apple-card-interactive group flex h-full flex-col overflow-hidden">
      <div className="relative aspect-square overflow-hidden border-b border-border/50 bg-white">
        <Link
          href={`/shop/product/${product.id}`}
          className="block h-full w-full"
        >
          {img ? (
            <img
              src={img}
              alt={product.name}
              loading="lazy"
              width={320}
              height={320}
              className="h-full w-full object-contain p-3 transition-transform duration-200 group-hover:scale-[1.04]"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-50 p-4 text-center">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/8 text-primary/60">
                <Layers className="size-6" aria-hidden />
              </span>
              <span className="text-[11px] font-medium text-slate-500">
                تصویر محصول به‌زودی
              </span>
            </div>
          )}
        </Link>

        {/* نشان‌های وضعیت موجودی و درصد تخفیف */}
        <div className="pointer-events-none absolute right-2.5 top-2.5 flex flex-col items-start gap-1">
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold backdrop-blur-md ${stock.cls}`}
          >
            {stock.label}
          </span>
          {offPercent > 0 && (
            <span className="inline-flex items-center rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white shadow-xs">
              {toFa(offPercent)}٪ تخفیف
            </span>
          )}
        </div>

        {/* اکشن‌های شناور علاقه‌مندی و مقایسه */}
        <div className="absolute left-2 top-2 flex flex-col gap-1">
          <div className="rounded-full bg-white/90 shadow-xs backdrop-blur-md">
            <FavoriteButton productId={product.id} />
          </div>
          <button
            type="button"
            onClick={handleCompare}
            aria-pressed={isCompared}
            aria-label={`مقایسه ${product.name}`}
            title={isCompared ? "حذف از مقایسه" : "افزودن به مقایسه"}
            className={`flex size-8 items-center justify-center rounded-full shadow-xs backdrop-blur-md transition-colors ${
              isCompared
                ? "bg-primary text-primary-foreground"
                : "bg-white/90 text-slate-600 hover:text-primary"
            }`}
          >
            <GitCompareArrows className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-3.5">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          {product.category && (
            <span className="truncate font-medium">{product.category}</span>
          )}
          {product.category && product.brand && <span>•</span>}
          {product.brand && (
            <span className="truncate font-semibold text-foreground/80">
              {product.brand}
            </span>
          )}
        </div>

        <Link href={`/shop/product/${product.id}`} className="min-w-0">
          <h3 className="line-clamp-2 text-sm font-bold leading-snug text-foreground transition-colors group-hover:text-primary">
            {product.name}
          </h3>
        </Link>

        <div className="flex items-center justify-between gap-2">
          {product.sku ? (
            <span
              dir="ltr"
              className="truncate rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
            >
              {product.sku}
            </span>
          ) : (
            <span />
          )}

          {product.rating.count > 0 && (
            <span className="flex items-center gap-1">
              <Stars value={product.rating.average} size={12} />
              <span className="text-[11px] tabular-nums text-muted-foreground">
                ({toFa(product.rating.count)})
              </span>
            </span>
          )}
        </div>

        <div className="mt-auto flex flex-col gap-2.5 pt-2.5">
          <div className="flex items-baseline justify-between gap-1">
            <Price price={product.price} compareAt={product.compareAt} size="sm" />
            {product.unit && product.price != null && (
              <span className="text-[11px] text-muted-foreground">
                / {product.unit}
              </span>
            )}
          </div>

          {inCartQty > 0 ? (
            <div className="flex h-9 items-center justify-between rounded-xl border border-primary/30 bg-primary/[0.06] px-1.5">
              <button
                type="button"
                onClick={() => add(product.id, 1)}
                aria-label="افزایش تعداد"
                className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground transition-opacity hover:opacity-90"
              >
                <Plus className="size-3.5" aria-hidden />
              </button>
              <span className="text-sm font-extrabold tabular-nums text-primary">
                {toFa(inCartQty)} {product.unit ?? "عدد"}
              </span>
              <button
                type="button"
                onClick={() => setQty(product.id, inCartQty - 1)}
                aria-label={inCartQty === 1 ? "حذف از سبد" : "کاهش تعداد"}
                className="flex size-7 items-center justify-center rounded-lg bg-card text-foreground shadow-2xs transition-colors hover:text-destructive"
              >
                {inCartQty === 1 ? (
                  <Trash2 className="size-3.5 text-destructive" aria-hidden />
                ) : (
                  <Minus className="size-3.5" aria-hidden />
                )}
              </button>
            </div>
          ) : (
            <Button
              size="sm"
              onClick={addToCart}
              disabled={product.price == null || product.stock === "OUT"}
              aria-label={`افزودن ${product.name} به سبد`}
              className="h-9 w-full rounded-xl font-bold"
            >
              {product.stock === "OUT" ? (
                "ناموجود"
              ) : product.price == null ? (
                "استعلام قیمت"
              ) : (
                <>
                  <Plus className="size-4" aria-hidden /> افزودن به سبد
                </>
              )}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
