"use client";

import * as React from "react";
import {
  Users,
  Wallet,
  Warehouse,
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
  hasCustomers: boolean;
  hasAccounts: boolean;
  hasWarehouses: boolean;
  customersCount: number;
  accountsCount: number;
  warehousesCount: number;
  onNavigateToStep: (stepKey: OnboardingStepKey, autoOpenForm?: boolean) => void;
  isDismissed?: boolean;
  onToggleDismiss?: () => void;
}

export function SetupGuideCard({
  hasCustomers,
  hasAccounts,
  hasWarehouses,
  customersCount,
  accountsCount,
  warehousesCount,
  onNavigateToStep,
  isDismissed = false,
  onToggleDismiss,
}: SetupGuideCardProps) {
  const [expandedStep, setExpandedStep] = React.useState<OnboardingStepKey | null>("customers");

  const steps = [
    {
      key: "customers" as OnboardingStepKey,
      title: "۱. تعریف مشتریان و خریداران",
      icon: Users,
      isComplete: hasCustomers,
      count: customersCount,
      countLabel: `${toFa(customersCount)} مشتری ثبت‌شده`,
      why: "برای ثبت هر سفارش ساخت، پیش‌فاکتور فروشگاهی یا قرارداد، سیستم به یک طرف‌حساب معتبر نیاز دارد تا پیامک پیشرفت، آدرس تحویل و مانده‌حساب مالی دقیقاً به او تخصیص یابد.",
      whatToDo: "نام و شماره همراه مشتری را در فرم ثبت سریع وارد کنید. اگر مشتری قبلاً در سیستم ثبت شده، همان را انتخاب کنید.",
      buttonLabel: hasCustomers ? "مشاهده و افزودن مشتری دیگر" : "باز کردن فرم مشتری و ثبت اولین مورد",
    },
    {
      key: "accounts" as OnboardingStepKey,
      title: "۲. حساب‌های دریافت و روش‌های تسویه",
      icon: Wallet,
      isComplete: hasAccounts,
      count: accountsCount,
      countLabel: `${toFa(accountsCount)} حساب فعال`,
      why: "هنگام دریافت بیعانه، ثبت چک صیادی یا تسویه اقساط قرارداد، پول باید در قالب یک حساب مشخص (حساب بانکی، کارتخوان POS یا صندوق نقدی) ثبت و وارد چرخه خزانه‌داری کارگاه شود.",
      whatToDo: "نوع دریافت خود (نقدی، چکی صیادی یا اقساطی) را مشخص نموده و حساب بانکی یا صندوق متناظر آن را تعریف کنید.",
      buttonLabel: hasAccounts ? "مدیریت حساب‌ها و روش‌های دریافت" : "تعریف حساب دریافت وجه",
    },
    {
      key: "warehouses" as OnboardingStepKey,
      title: "۳. تعریف انبار اصلی کارگاه",
      icon: Warehouse,
      isComplete: hasWarehouses,
      count: warehousesCount,
      countLabel: `${toFa(warehousesCount)} انبار فعال`,
      why: "برای رهگیری حواله خروج ورق‌های MDF، یراق‌آلات، و ثبت موجودی قطعات ساخته‌شده در سفارش، تعریف حداقل یک انبار فعال الزامی است.",
      whatToDo: "نام انبار و کد مربوط به آن را در فرم انبار تأیید یا ویرایش کنید تا به خط تولید و انبارش کالا متصل شود.",
      buttonLabel: hasWarehouses ? "مشاهده و افزودن انبار دیگر" : "ایجاد اولین انبار کارگاه",
    },
  ];

  if (isDismissed) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-dashed border-border p-3.5 bg-muted/20 text-xs">
        <span className="text-muted-foreground flex items-center gap-2">
          <HelpCircle className="size-4 text-primary" />
          راهنمای تعاملی ۳ گانه پنهان شده است. برای مرور مراحل می‌توانید مجدداً آن را باز کنید.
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
            راهنمای گام‌به‌گام راه‌اندازی (الگوی چک‌لیست وظایف کارگاه)
          </h2>
        </div>
        {onToggleDismiss && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onToggleDismiss}
            className="h-8 text-xs text-muted-foreground hover:text-foreground gap-1 cursor-pointer"
            title="بستن موقت راهنما"
          >
            <X className="size-3.5" />
            بستن راهنما
          </Button>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        توجه: زدن دکمه‌ها یا مطالعه توضیحات به خودی خود مرحله را تکمیل نمی‌کند؛ تکمیل هر گام صرفاً پس از وجود داده واقعی در سیستم یا ذخیره موفق ثبت می‌شود.
      </p>

      <div className="space-y-3">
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
              {/* سطر اصلی آیتم */}
              <div
                className="flex items-center justify-between p-3.5 sm:p-4 cursor-pointer select-none"
                onClick={() => setExpandedStep(isExpanded ? null : st.key)}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex size-8 items-center justify-center rounded-lg border ${
                      st.isComplete
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600"
                        : "bg-muted border-border text-muted-foreground"
                    }`}
                  >
                    <StepIcon className="size-4" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-foreground">
                      {st.title}
                    </h3>
                    <span className="text-[11px] text-muted-foreground">
                      {st.countLabel}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <Badge
                    variant="outline"
                    className={
                      st.isComplete
                        ? "border-emerald-500/40 text-emerald-700 bg-emerald-500/10 text-[10px] sm:text-xs font-bold gap-1"
                        : "border-amber-500/40 text-amber-700 bg-amber-500/10 text-[10px] sm:text-xs font-bold gap-1"
                    }
                  >
                    {st.isComplete ? (
                      <>
                        <CheckCircle2 className="size-3" />
                        تکمیل شده
                      </>
                    ) : (
                      <>
                        <AlertCircle className="size-3" />
                        نیازمند اقدام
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

              {/* پنل توضیحات بازشونده */}
              {isExpanded && (
                <div className="border-t border-border/60 p-4 pt-3 space-y-3 bg-muted/20 rounded-b-xl text-xs">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3 bg-card rounded-lg border border-border/70 space-y-1">
                      <span className="font-bold text-foreground block">
                        💡 چرا این اطلاعات لازم است؟
                      </span>
                      <p className="text-muted-foreground leading-relaxed">
                        {st.why}
                      </p>
                    </div>

                    <div className="p-3 bg-card rounded-lg border border-border/70 space-y-1">
                      <span className="font-bold text-foreground block">
                        🎯 حالا چه کاری انجام بدهم؟
                      </span>
                      <p className="text-muted-foreground leading-relaxed">
                        {st.whatToDo}
                      </p>
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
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
