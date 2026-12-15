"use client";

import * as React from "react";
import {
  Store,
  Users,
  Wallet,
  Warehouse,
  HardHat,
  BadgeCheck,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  X,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toFa } from "@/lib/format";
import type { OnboardingStepKey } from "../_lib/onboarding-types";

interface SetupGuideCardProps {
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
  onNavigateToStep: (stepKey: OnboardingStepKey, autoOpenForm?: boolean) => void;
  isDismissed?: boolean;
  onToggleDismiss?: () => void;
}

export function SetupGuideCard({
  hasShopName = false,
  shopName,
  hasCustomers,
  hasAccounts,
  hasWarehouses,
  hasEmployees = false,
  hasWorkers = false,
  customersCount,
  accountsCount,
  warehousesCount,
  employeesCount = 0,
  workersCount = 0,
  onNavigateToStep,
  isDismissed = false,
  onToggleDismiss,
}: SetupGuideCardProps) {
  const [expandedStep, setExpandedStep] = React.useState<OnboardingStepKey | null>(
    !hasShopName ? "shop" : "customers",
  );

  const steps = [
    {
      key: "shop" as OnboardingStepKey,
      title: "۱. نام و مشخصات فروشگاه / کارگاه",
      icon: Store,
      isComplete: hasShopName,
      countLabel: hasShopName && shopName ? shopName : "هنوز ثبت نشده",
      summary: "نام کارگاه در سربرگ فاکتورها، پیش‌فاکتورها و پیامک‌های اطلاع‌رسانی درج می‌شود.",
      buttonLabel: hasShopName ? "ویرایش مشخصات فروشگاه" : "ثبت نام فروشگاه",
    },
    {
      key: "customers" as OnboardingStepKey,
      title: "۲. تعریف مشتریان و خریداران",
      icon: Users,
      isComplete: hasCustomers,
      countLabel: `${toFa(customersCount)} مشتری ثبت‌شده`,
      summary: "برای ثبت سفارش ساخت، فاکتور یا پیش‌فاکتور، حداقل یک مشتری در سیستم لازم است.",
      buttonLabel: hasCustomers ? "مشاهده و افزودن مشتری" : "ثبت اولین مشتری",
    },
    {
      key: "accounts" as OnboardingStepKey,
      title: "۳. حساب‌های دریافت و تسویه",
      icon: Wallet,
      isComplete: hasAccounts,
      countLabel: `${toFa(accountsCount)} حساب فعال`,
      summary: "حساب بانکی، کارتخوان یا صندوق نقدی برای ثبت بیعانه، چک و تسویه.",
      buttonLabel: hasAccounts ? "مدیریت حساب‌ها" : "تعریف حساب دریافت",
    },
    {
      key: "warehouses" as OnboardingStepKey,
      title: "۴. تعریف انبار اصلی کارگاه",
      icon: Warehouse,
      isComplete: hasWarehouses,
      countLabel: `${toFa(warehousesCount)} انبار فعال`,
      summary: "برای حواله خروج ورق‌های MDF، یراق‌آلات و ورود محصولات تولیدی.",
      buttonLabel: hasWarehouses ? "مدیریت انبارها" : "ایجاد اولین انبار",
    },
    {
      key: "employees" as OnboardingStepKey,
      title: "۵. ثبت پرسنل کارگاه و فروش",
      icon: BadgeCheck,
      isComplete: hasEmployees,
      countLabel: `${toFa(employeesCount)} پرسنل ثبت‌شده`,
      summary: "پرونده پرسنلی برای مدیریت کارگزینی، دریافتی‌ها و اتصال حساب کاربری.",
      buttonLabel: hasEmployees ? "افزودن پرسنل جدید" : "ثبت اولین پرسنل",
    },
    {
      key: "workers" as OnboardingStepKey,
      title: "۶. تعریف حساب کارگران و کاربران کارگاه",
      icon: HardHat,
      isComplete: hasWorkers,
      countLabel: `${toFa(workersCount)} کاربر فعال`,
      summary: "ساخت نام کاربری و رمز برای کارگران خط تولید، انباردارها و فروشنده‌ها.",
      buttonLabel: hasWorkers ? "افزودن کاربر کارگاه" : "تعریف اولین کاربر / کارگر",
    },
  ];

  if (isDismissed) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-dashed border-border p-3.5 bg-muted/20 text-xs">
        <span className="text-muted-foreground flex items-center gap-2">
          <HelpCircle className="size-4 text-primary" />
          راهنمای راه‌اندازی پنهان است.
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={onToggleDismiss}
          className="text-xs font-bold gap-1 h-7"
        >
          <RotateCcw className="size-3.5" />
          نمایش راهنما
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-xs space-y-4">
      <div className="flex items-center justify-between border-b border-border/70 pb-3">
        <div className="flex items-center gap-2">
          <HelpCircle className="size-5 text-primary" />
          <h2 className="text-sm sm:text-base font-bold text-foreground">
            چک‌لیست گام‌به‌گام راه‌اندازی کاردو
          </h2>
        </div>
        {onToggleDismiss && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onToggleDismiss}
            className="h-8 text-xs text-muted-foreground hover:text-foreground gap-1 cursor-pointer"
          >
            <X className="size-3.5" />
            بستن راهنما
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {steps.map((st) => {
          const isExpanded = expandedStep === st.key;
          const StepIcon = st.icon;

          return (
            <div
              key={st.key}
              className={`rounded-xl border transition-all ${
                st.isComplete
                  ? "border-emerald-500/30 bg-emerald-50/30 dark:bg-emerald-950/10"
                  : "border-border bg-card hover:border-primary/40"
              }`}
            >
              <div
                className="flex items-center justify-between p-3.5 cursor-pointer select-none"
                onClick={() => setExpandedStep(isExpanded ? null : st.key)}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`flex size-8 shrink-0 items-center justify-center rounded-lg border ${
                      st.isComplete
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600"
                        : "bg-muted border-border text-muted-foreground"
                    }`}
                  >
                    <StepIcon className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-bold text-foreground truncate">
                      {st.title}
                    </h3>
                    <span className="text-[11px] text-muted-foreground truncate block">
                      {st.countLabel}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Badge
                    variant="outline"
                    className={
                      st.isComplete
                        ? "border-emerald-500/40 text-emerald-700 bg-emerald-500/10 text-[10px] font-bold gap-1"
                        : "border-amber-500/40 text-amber-700 bg-amber-500/10 text-[10px] font-bold gap-1"
                    }
                  >
                    {st.isComplete ? (
                      <>
                        <CheckCircle2 className="size-3" />
                        تکمیل
                      </>
                    ) : (
                      <>
                        <AlertCircle className="size-3" />
                        منتظر
                      </>
                    )}
                  </Badge>

                  {isExpanded ? (
                    <ChevronUp className="size-4 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="size-4 text-muted-foreground" />
                  )}
                </div>
              </div>

              {isExpanded && (
                <div className="border-t border-border/60 p-3.5 space-y-2.5 bg-muted/20 rounded-b-xl text-xs">
                  <p className="text-muted-foreground leading-relaxed">{st.summary}</p>
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      onClick={() => onNavigateToStep(st.key, true)}
                      className="gap-1.5 text-xs font-bold cursor-pointer"
                    >
                      <span>{st.buttonLabel}</span>
                      <ArrowLeft className="size-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
