"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  AlertTriangle,
  PlayCircle,
  Users,
  Wallet,
  Warehouse,
  ShoppingCart,
  ArrowLeft,
  LayoutDashboard,
  Sparkles,
  Info,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toFa } from "@/lib/format";
import type { OnboardingStepKey } from "../_lib/onboarding-types";

interface OnboardingReadinessFooterProps {
  hasCustomers: boolean;
  hasAccounts: boolean;
  hasWarehouses: boolean;
  customersCount: number;
  accountsCount: number;
  warehousesCount: number;
  onOpenStepForm: (stepKey: OnboardingStepKey) => void;
  onDismiss: () => void;
}

export function OnboardingReadinessFooter({
  hasCustomers,
  hasAccounts,
  hasWarehouses,
  customersCount,
  accountsCount,
  warehousesCount,
  onOpenStepForm,
  onDismiss,
}: OnboardingReadinessFooterProps) {
  // تنها در صورتی شروع خود سفارش مسدود است که هیچ مشتری‌ای در سیستم نباشد
  const canStartOrder = hasCustomers;
  const isAllReady = hasCustomers && hasAccounts && hasWarehouses;

  return (
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-7 shadow-xs space-y-6">
      <div className="border-b border-border/70 pb-3">
        <h3 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
          <Sparkles className="size-5 text-primary" />
          ارزیابی جامع آمادگی کارگاه کاردو (وضعیت ۳ ستون کلیدی)
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          تفکیک آمادگی سفارش‌گیری، دریافت وجوه و عملیات انبارداری به‌همراه اقدام مستقیم برای هر کمبود
        </p>
      </div>

      {/* سه ستون ارزیابی آمادگی */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* ۱. آمادگی شروع سفارش */}
        <div
          className={`rounded-xl border p-4 space-y-3 flex flex-col justify-between ${
            hasCustomers
              ? "border-emerald-500/30 bg-emerald-50/20 dark:bg-emerald-950/10"
              : "border-rose-500/30 bg-rose-50/20 dark:bg-rose-950/10"
          }`}
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs sm:text-sm text-foreground flex items-center gap-2">
                <Users className="size-4 text-blue-600" />
                آمادگی شروع سفارش
              </span>
              <Badge
                variant="outline"
                className={
                  hasCustomers
                    ? "border-emerald-500/40 text-emerald-700 bg-emerald-500/10 text-[10px] font-bold gap-1"
                    : "border-rose-500/40 text-rose-700 bg-rose-500/10 text-[10px] font-bold gap-1"
                }
              >
                {hasCustomers ? (
                  <>
                    <CheckCircle2 className="size-3" />
                    آماده ({toFa(customersCount)})
                  </>
                ) : (
                  <>
                    <AlertTriangle className="size-3" />
                    مسدود (بدون مشتری)
                  </>
                )}
              </Badge>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              {hasCustomers
                ? "طرف‌حساب برای درج در برگه سفارش و قرارداد موجود است. مرحله اول ویزارد به درستی باز می‌شود."
                : "برای شروع ثبت سفارش، ثبت حداقل یک مشتری حقیقی یا حقوقی در سامانه کاردو الزامی است."}
            </p>
          </div>

          {!hasCustomers && (
            <Button
              size="sm"
              onClick={() => onOpenStepForm("customers")}
              className="w-full text-xs font-bold gap-1 bg-rose-600 hover:bg-rose-700 text-white cursor-pointer h-8"
            >
              افزودن سریع مشتری
            </Button>
          )}
        </div>

        {/* ۲. آمادگی دریافت وجه */}
        <div
          className={`rounded-xl border p-4 space-y-3 flex flex-col justify-between ${
            hasAccounts
              ? "border-emerald-500/30 bg-emerald-50/20 dark:bg-emerald-950/10"
              : "border-amber-500/30 bg-amber-50/20 dark:bg-amber-950/10"
          }`}
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs sm:text-sm text-foreground flex items-center gap-2">
                <Wallet className="size-4 text-emerald-600" />
                دریافت وجه و تسویه
              </span>
              <Badge
                variant="outline"
                className={
                  hasAccounts
                    ? "border-emerald-500/40 text-emerald-700 bg-emerald-500/10 text-[10px] font-bold gap-1"
                    : "border-amber-500/40 text-amber-700 bg-amber-500/10 text-[10px] font-bold gap-1"
                }
              >
                {hasAccounts ? (
                  <>
                    <CheckCircle2 className="size-3" />
                    حساب فعال ({toFa(accountsCount)})
                  </>
                ) : (
                  <>
                    <AlertTriangle className="size-3" />
                    نیازمند حساب
                  </>
                )}
              </Badge>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              {hasAccounts
                ? "حساب بانکی، کارتخوان یا صندوق نقدی در خزانه‌داری فعال است و مبالغ بیعانه و فاکتورها قابل ثبت است."
                : "در صورت ثبت سفارش، دریافت بیعانه یا چک نیازمند یک حساب فعال جهت واریز خواهد بود."}
            </p>
          </div>

          {!hasAccounts && (
            <Button
              size="sm"
              onClick={() => onOpenStepForm("accounts")}
              className="w-full text-xs font-bold gap-1 bg-amber-600 hover:bg-amber-700 text-white cursor-pointer h-8"
            >
              تعریف حساب دریافت
            </Button>
          )}
        </div>

        {/* ۳. عملیات انبارداری */}
        <div
          className={`rounded-xl border p-4 space-y-3 flex flex-col justify-between ${
            hasWarehouses
              ? "border-emerald-500/30 bg-emerald-50/20 dark:bg-emerald-950/10"
              : "border-amber-500/30 bg-amber-50/20 dark:bg-amber-950/10"
          }`}
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs sm:text-sm text-foreground flex items-center gap-2">
                <Warehouse className="size-4 text-purple-600" />
                عملیات انبار و تخصیص
              </span>
              <Badge
                variant="outline"
                className={
                  hasWarehouses
                    ? "border-emerald-500/40 text-emerald-700 bg-emerald-500/10 text-[10px] font-bold gap-1"
                    : "border-amber-500/40 text-amber-700 bg-amber-500/10 text-[10px] font-bold gap-1"
                }
              >
                {hasWarehouses ? (
                  <>
                    <CheckCircle2 className="size-3" />
                    انبار فعال ({toFa(warehousesCount)})
                  </>
                ) : (
                  <>
                    <AlertTriangle className="size-3" />
                    نیازمند انبار
                  </>
                )}
              </Badge>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              {hasWarehouses
                ? "انبار کارگاه آماده ثبت حواله خروج ورق و یراق‌آلات و ورود سفارشات ساخته‌شده است."
                : "بدون انبار فعال، تخصیص ورق و صدور حواله خروج متریال با خطا مواجه خواهد شد."}
            </p>
          </div>

          {!hasWarehouses && (
            <Button
              size="sm"
              onClick={() => onOpenStepForm("warehouses")}
              className="w-full text-xs font-bold gap-1 bg-amber-600 hover:bg-amber-700 text-white cursor-pointer h-8"
            >
              ایجاد اولین انبار
            </Button>
          )}
        </div>
      </div>

      {/* نوار اقدام پایانی: شروع اولین سفارش و گزینه‌ها */}
      <div className="pt-3 border-t border-border flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="text-xs text-muted-foreground">
          {canStartOrder ? (
            <span className="flex items-center gap-1.5 text-foreground font-medium">
              <CheckCircle2 className="size-4 text-emerald-600" />
              پیش‌شرط‌های اصلی مهیاست. با کلیک بر روی دکمه مقابل، وارد میز کار ثبت سفارش جدید می‌شوید.
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-rose-600 font-medium">
              <AlertTriangle className="size-4" />
              برای فعال شدن ثبت سفارش، ابتدا حداقل یک مشتری در بخش اول ثبت یا انتخاب کنید.
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="text-xs font-bold gap-1.5 h-10 hover:bg-muted"
          >
            <Link href="/admin/pos">
              <ShoppingCart className="size-3.5" />
              فاکتور فروشگاهی (POS)
            </Link>
          </Button>

          <Button
            asChild={canStartOrder}
            disabled={!canStartOrder}
            size="default"
            className={
              isAllReady
                ? "bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs sm:text-sm h-10 px-5 shadow-sm gap-2"
                : canStartOrder
                ? "bg-primary hover:bg-primary/90 text-primary-foreground font-black text-xs sm:text-sm h-10 px-5 shadow-sm gap-2"
                : "bg-muted text-muted-foreground font-bold text-xs h-10 px-4 cursor-not-allowed"
            }
          >
            {canStartOrder ? (
              <Link href="/admin/wood-industry?newOrder=1">
                <PlayCircle className="size-4.5" />
                شروع اولین سفارش کارگاه
                <ArrowLeft className="size-4" />
              </Link>
            ) : (
              <span>شروع سفارش (نیازمند مشتری)</span>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
