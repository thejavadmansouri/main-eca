"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Minus, Plus, ShieldCheck, ShoppingCart, Trash2, Truck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";

import { useShopSettings } from "../_components/settings";
import { assetUrl, getShopProductsByIds } from "@/lib/shop-api";
import { cartCount, useShopCart } from "@/lib/shop-cart";
import { shopMoney } from "@/lib/shop-format";
import { faToEn, toFa } from "@/lib/format";

export function CartView() {
  const { settings } = useShopSettings();
  const unit = settings?.unit ?? "TOMAN";
  const items = useShopCart((s) => s.items);
  const setQuantity = useShopCart((s) => s.setQuantity);
  const remove = useShopCart((s) => s.remove);

  const ids = items.map((i) => i.productId);
  const detailsQuery = useQuery({
    queryKey: ["shop", "cart-details", ids.slice().sort().join(",")],
    queryFn: () => getShopProductsByIds(ids),
    enabled: ids.length > 0,
  });

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <div className="kardo-card py-14">
          <ShoppingCart className="mx-auto mb-3 size-11 text-muted-foreground/40" aria-hidden />
          <p className="text-base font-bold">سبد خرید شما خالی است</p>
          <Link href="/shop" className="pc-btn pc-btn-primary mt-4 text-xs">
            مشاهده کالاهای فروشگاه
          </Link>
        </div>
      </div>
    );
  }

  const byId = new Map((detailsQuery.data ?? []).map((p) => [p.id, p]));

  const pricedLines = items.filter((i) => {
    const p = byId.get(i.productId);
    return p && p.price != null;
  });
  const subtotal = pricedLines.reduce(
    (s, it) => s + byId.get(it.productId)!.price! * it.quantity,
    0
  );

  const qtyInputCtl = (id: string, v: string) => {
    const n = parseInt(faToEn(v).replace(/[^\d]/g, "") || "1", 10);
    setQuantity(id, Math.max(1, Math.min(999, n)));
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <h1 className="mb-4 text-xl font-black text-[#0C333A]">
        سبد خرید ({toFa(cartCount(items))} قلم)
      </h1>

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-3">
          {detailsQuery.isLoading ? (
            <div className="space-y-2.5">
              {items.map((it) => (
                <Skeleton key={it.productId} className="h-24 w-full rounded-2xl" />
              ))}
            </div>
          ) : (
            items.map((it) => {
              const p = byId.get(it.productId);
              return (
                <div key={it.productId} className="kardo-card p-3.5">
                  <div className="flex items-start gap-3">
                    {p?.image ? (
                      <img
                        src={assetUrl(p.image)}
                        alt={p.name}
                        className="size-16 shrink-0 rounded-xl border bg-white object-contain p-1"
                      />
                    ) : (
                      <div className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground/40">
                        <ShoppingCart className="size-6" aria-hidden />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/shop/product/${it.productId}`}
                          className="line-clamp-2 text-sm font-bold hover:text-[#B8643B]"
                        >
                          {p?.name ?? "کالا در دسترس نیست"}
                        </Link>
                        <button
                          type="button"
                          aria-label="حذف از سبد"
                          className="shrink-0 rounded-lg p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => {
                            remove(it.productId);
                            toast.info("از سبد خرید حذف شد");
                          }}
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      </div>

                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {p?.price != null
                          ? `${shopMoney(p.price, unit)} / ${p.unit ?? "واحد"}`
                          : "قیمت استعلامی"}
                      </p>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center rounded-xl border bg-background">
                          <button
                            type="button"
                            aria-label="کم کردن"
                            className="p-1.5 disabled:opacity-40"
                            disabled={it.quantity <= 1}
                            onClick={() => setQuantity(it.productId, it.quantity - 1)}
                          >
                            <Minus className="size-3.5" aria-hidden />
                          </button>
                          <input
                            aria-label="تعداد"
                            inputMode="numeric"
                            className="h-8 w-11 border-0 bg-transparent text-center text-sm font-bold tabular-nums focus:outline-none"
                            value={toFa(it.quantity)}
                            onChange={(e) => qtyInputCtl(it.productId, e.target.value)}
                          />
                          <button
                            type="button"
                            aria-label="زیاد کردن"
                            className="p-1.5"
                            onClick={() => setQuantity(it.productId, it.quantity + 1)}
                          >
                            <Plus className="size-3.5" aria-hidden />
                          </button>
                        </div>

                        <span className="text-sm font-extrabold tabular-nums text-[#0C333A]">
                          {p?.price != null ? shopMoney(p.price * it.quantity, unit) : "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* خلاصه سبد با لینک معتبر asChild */}
        <div className="kardo-card h-fit space-y-3 p-5">
          <h2 className="font-extrabold text-[#0C333A]">خلاصه سبد خرید</h2>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">جمع کالاها</span>
            <span className="font-semibold tabular-nums">{shopMoney(subtotal, unit)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">هزینه ارسال</span>
            <span className="text-xs text-muted-foreground">محاسبه در مرحله بعد</span>
          </div>
          <Separator />
          <div className="flex justify-between text-base font-extrabold">
            <span>مبلغ قابل پرداخت</span>
            <span className="tabular-nums text-[#0C333A]">{shopMoney(subtotal, unit)}</span>
          </div>

          <Button asChild size="lg" className="w-full rounded-xl font-bold">
            <Link href="/shop/checkout">ادامه و ثبت سفارش</Link>
          </Button>

          <Link
            href="/shop"
            className="block pt-1 text-center text-xs font-bold text-muted-foreground hover:text-[#0C333A]"
          >
            ادامه خرید از فروشگاه
          </Link>

          <div className="mt-2 space-y-1.5 border-t pt-3 text-xs text-muted-foreground">
            <p className="flex items-center gap-1.5">
              <Truck className="size-3.5 text-[#195A63]" aria-hidden /> ارسال به سراسر کشور
            </p>
            <p className="flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-[#1D7A5F]" aria-hidden /> پرداخت آنلاین، کارت‌به‌کارت یا در محل
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
