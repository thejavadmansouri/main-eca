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
  Sparkles,
  Store,
  BadgeCheck,
  HardHat,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toFa } from "@/lib/format";
import type { OnboardingStepKey } from "../_lib/onboarding-types";

interface OnboardingReadinessFooterProps {
  hasShopName?: boolean;
  shopName?: string;
  hasCustomers: boolean;
  hasAccounts: boolean;
  hasWarehouses: boolean;
  hasEmployees?: boolean;
  hasWorkers?: boolean;
  customersCount: number;
  accountsCount: number;
  warehousesCount: number;
  employeesCount?: number;
  workersCount?: number;
  onOpenStepForm: (stepKey: OnboardingStepKey) => void;
  onDismiss: () => void;
}

export function OnboardingReadinessFooter({
  hasShopName = true,
  shopName,
  hasCustomers,
  hasAccounts,
  hasWarehouses,
  hasEmployees = true,
  hasWorkers = true,
  customersCount,
  accountsCount,
  warehousesCount,
  employeesCount = 0,
  workersCount = 0,
  onOpenStepForm,
}: OnboardingReadinessFooterProps) {
  const canStartOrder = hasCustomers;
  const isAllReady =
    hasShopName &&
    hasCustomers &&
    hasAccounts &&
    hasWarehouses &&
    hasEmployees &&
    hasWorkers;

  return (
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-7 shadow-xs space-y-6">
      <div className="border-b border-border/70 pb-3">
        <h3 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
          <Sparkles className="size-5 text-primary" />
          ارزیابی آمادگی راه‌اندازی کارگاه کاردو
        </h3>
      </div>

      {/* ستون‌های ارزیابی آمادگی */}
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
                ? "طرف‌حساب برای درج در برگه سفارش و قرارداد موجود است."
                : "برای شروع ثبت سفارش، ثبت حداقل یک مشتری در کاردو الزامی است."}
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
                ? "حساب بانکی، کارتخوان یا صندوق نقدی در خزانه‌داری فعال است."
                : "ثبت بیعانه یا چک نیازمند یک حساب فعال جهت واریز است."}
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
                ? "انبار کارگاه آماده ثبت حواله خروج و ورود متریال است."
                : "بدون انبار فعال، تخصیص ورق و صدور حواله با خطا مواجه می‌شود."}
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

        {/* ۴. مشخصات فروشگاه / کارگاه */}
        <div
          className={`rounded-xl border p-4 space-y-3 flex flex-col justify-between ${
            hasShopName
              ? "border-emerald-500/30 bg-emerald-50/20 dark:bg-emerald-950/10"
              : "border-amber-500/30 bg-amber-50/20 dark:bg-amber-950/10"
          }`}
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs sm:text-sm text-foreground flex items-center gap-2">
                <Store className="size-4 text-primary" />
                نام فروشگاه / کارگاه
              </span>
              <Badge
                variant="outline"
                className={
                  hasShopName
                    ? "border-emerald-500/40 text-emerald-700 bg-emerald-500/10 text-[10px] font-bold gap-1"
                    : "border-amber-500/40 text-amber-700 bg-amber-500/10 text-[10px] font-bold gap-1"
                }
              >
                {hasShopName ? shopName || "ثبت شده" : "ثبت نشده"}
              </Badge>
            </div>
          </div>
          {!hasShopName && (
            <Button
              size="sm"
              onClick={() => onOpenStepForm("shop")}
              className="w-full text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white h-8"
            >
              تکمیل نام فروشگاه
            </Button>
          )}
        </div>

        {/* ۵. پرسنل کارگاه */}
        <div
          className={`rounded-xl border p-4 space-y-3 flex flex-col justify-between ${
            hasEmployees
              ? "border-emerald-500/30 bg-emerald-50/20 dark:bg-emerald-950/10"
              : "border-amber-500/30 bg-amber-50/20 dark:bg-amber-950/10"
          }`}
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs sm:text-sm text-foreground flex items-center gap-2">
                <BadgeCheck className="size-4 text-indigo-600" />
                پرسنل ثبت‌شده
              </span>
              <Badge
                variant="outline"
                className={
                  hasEmployees
                    ? "border-emerald-500/40 text-emerald-700 bg-emerald-500/10 text-[10px] font-bold gap-1"
                    : "border-amber-500/40 text-amber-700 bg-amber-500/10 text-[10px] font-bold gap-1"
                }
              >
                {hasEmployees ? `${toFa(employeesCount)} نفر` : "بدون پرسنل"}
              </Badge>
            </div>
          </div>
          {!hasEmployees && (
            <Button
              size="sm"
              onClick={() => onOpenStepForm("employees")}
              className="w-full text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white h-8"
            >
              ثبت پرسنل
            </Button>
          )}
        </div>

        {/* ۶. کارگران و کاربران کارگاه */}
        <div
          className={`rounded-xl border p-4 space-y-3 flex flex-col justify-between ${
            hasWorkers
              ? "border-emerald-500/30 bg-emerald-50/20 dark:bg-emerald-950/10"
              : "border-amber-500/30 bg-amber-50/20 dark:bg-amber-950/10"
          }`}
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs sm:text-sm text-foreground flex items-center gap-2">
                <HardHat className="size-4 text-emerald-600" />
                حساب کارگران و کاربران
              </span>
              <Badge
                variant="outline"
                className={
                  hasWorkers
                    ? "border-emerald-500/40 text-emerald-700 bg-emerald-500/10 text-[10px] font-bold gap-1"
                    : "border-amber-500/40 text-amber-700 bg-amber-500/10 text-[10px] font-bold gap-1"
                }
              >
                {hasWorkers ? `${toFa(workersCount)} کاربر` : "بدون کاربر کارگر"}
              </Badge>
            </div>
          </div>
          {!hasWorkers && (
            <Button
              size="sm"
              onClick={() => onOpenStepForm("workers")}
              className="w-full text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white h-8"
            >
              تعریف کاربر / کارگر
            </Button>
          )}
        </div>
      </div>

      {/* نوار اقدام پایانی */}
      <div className="pt-3 border-t border-border flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="text-xs text-muted-foreground">
          {canStartOrder ? (
            <span className="flex items-center gap-1.5 text-foreground font-medium">
              <CheckCircle2 className="size-4 text-emerald-600" />
              پیش‌شرط‌های اصلی مهیاست.
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-rose-600 font-medium">
              <AlertTriangle className="size-4" />
              برای فعال شدن ثبت سفارش، ابتدا حداقل یک مشتری ثبت کنید.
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
