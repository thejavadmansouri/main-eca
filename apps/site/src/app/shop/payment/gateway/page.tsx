"use client";

import * as React from "react";
import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCircle2,
  CreditCard,
  Loader2,
  Lock,
  ShieldCheck,
  XCircle,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { verifyShopPayment } from "@/lib/shop-api";
import { useShopSettings } from "../../_components/settings";
import { toFa } from "@/lib/format";
import type { VerifyPaymentResponse } from "@/lib/shop-types";

export default function PaymentGatewayPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-lg px-4 py-16 text-center">در حال بارگذاری درگاه…</div>}>
      <PaymentGatewayInner />
    </Suspense>
  );
}

function PaymentGatewayInner() {
  const searchParams = useSearchParams();
  const { settings } = useShopSettings();

  // Zarinpal returns `Authority` & `Status`; internal sandbox sends `authority`
  const externalAuthority = searchParams.get("Authority");
  const externalStatus = searchParams.get("Status") as "OK" | "NOK" | null;
  const sandboxAuthority = searchParams.get("authority") ?? "";
  const authority = externalAuthority ?? sandboxAuthority;

  const orderId = searchParams.get("orderId") ?? "";
  const orderNumber = searchParams.get("orderNumber") ?? "";
  const amountToman = Number(searchParams.get("amount") ?? "0");

  const [busy, setBusy] = React.useState(Boolean(externalAuthority));
  const [receipt, setReceipt] = React.useState<VerifyPaymentResponse | null>(
    null
  );
  const [cardPin, setCardPin] = React.useState("");

  // اگر برگشت از درگاه واقعی بانکی (زرین‌پال) است، خودکار verify شود
  React.useEffect(() => {
    if (!externalAuthority) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await verifyShopPayment(
          externalAuthority,
          externalStatus === "OK" ? "OK" : "NOK"
        );
        if (!cancelled) setReceipt(res);
      } catch (err) {
        if (!cancelled) {
          toast.error(
            err instanceof Error ? err.message : "تأیید تراکنش ناموفق بود"
          );
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [externalAuthority, externalStatus]);

  const handleSandboxSettle = async (status: "OK" | "NOK") => {
    if (!authority) return;
    setBusy(true);
    try {
      const res = await verifyShopPayment(authority, status);
      setReceipt(res);
      if (res.ok) {
        toast.success("پرداخت آنلاین با موفقیت انجام شد");
      } else {
        toast.error(res.message);
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "خطا در پردازش درگاه پرداخت"
      );
    } finally {
      setBusy(false);
    }
  };

  if (receipt) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12">
        <div className="apple-card space-y-5 p-6 text-center sm:p-8">
          {receipt.ok ? (
            <span className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600">
              <CheckCircle2 className="size-9" aria-hidden />
            </span>
          ) : (
            <span className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-600">
              <XCircle className="size-9" aria-hidden />
            </span>
          )}

          <h1 className="text-xl font-extrabold">
            {receipt.ok ? "رسید پرداخت موفق اینترنتی" : "پرداخت انجام نشد"}
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {receipt.message}
          </p>

          <div className="space-y-2 rounded-2xl border bg-muted/30 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">شماره سفارش</span>
              <span className="font-bold tabular-nums">
                #{toFa(receipt.orderNumber)}
              </span>
            </div>
            {receipt.refId && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">کد پیگیری بانکی</span>
                <span dir="ltr" className="font-mono font-extrabold text-emerald-600">
                  {receipt.refId}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Button asChild className="rounded-xl font-bold">
              <Link href={`/shop/orders/${receipt.orderId}`}>
                مشاهده جزئیات و پیگیری سفارش
              </Link>
            </Button>
            <Button asChild variant="outline" className="rounded-xl">
              <Link href="/shop">بازگشت به فروشگاه</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <div className="apple-card overflow-hidden">
        {/* نوار امنیت شاپرک */}
        <div className="flex items-center justify-between border-b bg-slate-900 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2 text-xs font-bold">
            <Lock className="size-4 text-emerald-400" aria-hidden />
            <span>درگاه پرداخت اینترنتی شتاب (محیط تست امن)</span>
          </div>
          <span dir="ltr" className="font-mono text-[11px] text-slate-300">
            {authority || "SHAPARAK-GATEWAY"}
          </span>
        </div>

        <div className="space-y-5 p-6">
          {/* خلاصه پذیرنده و مبلغ */}
          <div className="grid gap-3 rounded-2xl border bg-muted/35 p-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground">نام پذیرنده</p>
              <p className="mt-0.5 font-extrabold">
                {settings?.name ?? "فروشگاه تخصصی ورق و یراق کابینت"}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">مبلغ قابل پرداخت</p>
              <p className="mt-0.5 font-extrabold tabular-nums text-primary">
                {amountToman > 0
                  ? `${toFa(amountToman.toLocaleString("en-US"))} تومان`
                  : "طبق فاکتور سفارش"}
              </p>
              {amountToman > 0 && (
                <p className="text-[11px] tabular-nums text-muted-foreground">
                  معادل {toFa((amountToman * 10).toLocaleString("en-US"))} ریال
                </p>
              )}
            </div>
          </div>

          {orderNumber && (
            <p className="text-xs text-muted-foreground">
              بابت تسویه سفارش آنلاین شماره{" "}
              <span className="font-bold text-foreground">#{toFa(orderNumber)}</span>
            </p>
          )}

          {/* فرم شبیه‌ساز کارت بانکی */}
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">شماره کارت ۱۶ رقمی عضو شتاب (تست)</Label>
              <div className="relative">
                <CreditCard
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  dir="ltr"
                  placeholder="---- - ---- - ---- - ----"
                  className="rounded-xl pl-9 text-center font-mono tracking-wider"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">CVV2</Label>
                <Input
                  dir="ltr"
                  placeholder="---"
                  className="rounded-xl text-center font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">تاریخ انقضا</Label>
                <Input
                  dir="ltr"
                  placeholder="MM/YY"
                  className="rounded-xl text-center font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">رمز پویا</Label>
                <Input
                  dir="ltr"
                  type="password"
                  value={cardPin}
                  onChange={(e) => setCardPin(e.target.value)}
                  className="rounded-xl text-center font-mono"
                />
              </div>
            </div>
          </div>

          <div className="grid gap-2.5 pt-2 sm:grid-cols-[1.6fr_1fr]">
            <Button
              type="button"
              size="lg"
              disabled={busy || !authority}
              onClick={() => handleSandboxSettle("OK")}
              className="rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-700"
            >
              {busy ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  در حال پردازش بانک…
                </>
              ) : (
                "پرداخت و تکمیل خرید"
              )}
            </Button>

            <Button
              type="button"
              size="lg"
              variant="outline"
              disabled={busy || !authority}
              onClick={() => handleSandboxSettle("NOK")}
              className="rounded-xl text-destructive hover:text-destructive"
            >
              انصراف از پرداخت
            </Button>
          </div>

          {orderId && (
            <div className="pt-1 text-center">
              <Link
                href={`/shop/orders/${orderId}`}
                className="text-xs text-muted-foreground hover:text-primary"
              >
                مشاهده سفارش بدون پرداخت فوری
              </Link>
            </div>
          )}

          <p className="flex items-center justify-center gap-1.5 border-t pt-3 text-[11px] text-muted-foreground">
            <ShieldCheck className="size-3.5 text-emerald-600" aria-hidden />
            با اتصال متغیر ZARINPAL_MERCHANT_ID در سرور، این صفحه خودکار به درگاه رسمی شاپرک متصل می‌شود.
          </p>
        </div>
      </div>
    </div>
  );
}
