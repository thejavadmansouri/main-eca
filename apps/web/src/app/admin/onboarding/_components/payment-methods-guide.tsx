"use client";

import * as React from "react";
import {
  Banknote,
  FileCheck2,
  CalendarClock,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Landmark,
  CreditCard,
  Building,
  Info,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toFa } from "@/lib/format";
import type { TreasuryAccountRow } from "@/lib/types";
import type { PaymentMethodType } from "../_lib/onboarding-types";

interface PaymentMethodsGuideProps {
  accounts: TreasuryAccountRow[];
  selectedMethod: PaymentMethodType;
  onSelectMethod: (method: PaymentMethodType) => void;
  onOpenAccountFormWithPrefill: (type: "BANK" | "CASH_DESK" | "PETTY_CASH") => void;
}

export function PaymentMethodsGuide({
  accounts,
  selectedMethod,
  onSelectMethod,
  onOpenAccountFormWithPrefill,
}: PaymentMethodsGuideProps) {
  // محاسبات آمادگی واقعی بر اساس حساب‌های فعال
  const activeAccounts = accounts.filter((a) => a.isActive !== false);
  const activeBankAccounts = activeAccounts.filter((a) => a.type === "BANK");
  const activeCashDesks = activeAccounts.filter((a) => a.type === "CASH_DESK");

  const isCashReady = activeCashDesks.length > 0 || activeBankAccounts.length > 0;
  const isChequeReady = activeBankAccounts.length > 0;
  const isInstallmentReady = activeBankAccounts.length > 0 || activeCashDesks.length > 0;

  const methods = [
    {
      key: "CASH" as PaymentMethodType,
      title: "۱. دریافت نقدی و کارتخوان",
      icon: Banknote,
      isReady: isCashReady,
      needed: "حداقل یک «صندوق نقدی» یا «حساب بانکی متصل به کارتخوان POS» فعال",
      readinessText: isCashReady
        ? `آماده است (${toFa(activeCashDesks.length)} صندوق و ${toFa(activeBankAccounts.length)} حساب بانکی فعال)`
        : "کمبود: هنوز هیچ صندوق نقدی یا حساب بانکی در سیستم تعریف نشده است.",
      actionLabel: "افزودن صندوق نقدی یا پایانه",
      prefillType: "CASH_DESK" as const,
      explanation:
        "در تسویه نقدی و کارتخوان، وجوه دریافتی مستقیماً به موجودی صندوق کارگاه یا حساب متصل به کارتخوان افزوده می‌شود.",
    },
    {
      key: "CHEQUE" as PaymentMethodType,
      title: "۲. چک‌های صیادی (بنفش)",
      icon: FileCheck2,
      isReady: isChequeReady,
      needed: "حداقل یک «حساب بانکی فعال نزد بانک» جهت ثبت، واگذاری و وصول چک صیادی",
      readinessText: isChequeReady
        ? `آماده است (${toFa(activeBankAccounts.length)} حساب بانکی جهت خواباندن چک به حساب)`
        : "کمبود: وصول چک صیادی حتماً نیاز به حساب بانکی دارد (صندوق نقدی کفایت نمی‌کند).",
      actionLabel: "افزودن حساب بانکی جهت چک",
      prefillType: "BANK" as const,
      explanation:
        "ثبت چک در سفارشات کاردو شامل شناسه صیاد و سررسید در زمان ثبت سفارش است؛ اما برای شروع دریافت چکی، داشتن حساب بانکی مقصد در خزانه‌داری الزامی است.",
    },
    {
      key: "INSTALLMENT" as PaymentMethodType,
      title: "۳. اقساط و قراردادهای مرحله‌ای",
      icon: CalendarClock,
      isReady: isInstallmentReady,
      needed: "حساب بانکی کارگاه برای واریز پیش‌پرداخت (۴۰٪)، مرحله برش (۴۰٪) و تحویل نهایی (۲۰٪)",
      readinessText: isInstallmentReady
        ? `آماده است (${toFa(activeBankAccounts.length)} حساب بانکی فعال جهت واریز اقساط)`
        : "کمبود: حسابی برای ثبت واریز اقساط تعریف نشده است.",
      actionLabel: "افزودن حساب بانکی برای اقساط",
      prefillType: "BANK" as const,
      explanation:
        "توجه: حساب مقصد دریافت (بانک کارگاه) با حساب بدهی/دفتری مشتری کاملاً تفکیک شده است. جزئیات سررسید اقساط در برگه سفارش مشتری تعیین خواهد شد.",
    },
  ];

  const current = methods.find((m) => m.key === selectedMethod) || methods[0];

  return (
    <div className="rounded-xl border border-border bg-card p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div>
          <h3 className="text-xs sm:text-sm font-bold text-foreground flex items-center gap-2">
            <CreditCard className="size-4 text-primary" />
            چطور از مشتری پول می‌گیرید؟ (ارتباط روش پرداخت با حساب مقصد)
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            برای هر روش، شرایط لازم در خزانه‌داری را بررسی کنید و کمبود آن را با یک کلیک برطرف نمایید.
          </p>
        </div>
      </div>

      {/* تب‌های انتخاب روش پرداخت */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {methods.map((m) => {
          const isSelected = m.key === selectedMethod;
          const MethodIcon = m.icon;
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => onSelectMethod(m.key)}
              className={`p-3 rounded-xl border text-right transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                isSelected
                  ? "border-primary bg-primary/5 shadow-2xs ring-1 ring-primary/30"
                  : "border-border hover:border-border/80 bg-background"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold text-xs text-foreground">
                  <MethodIcon className="size-4 text-primary" />
                  <span>{m.title}</span>
                </div>
                {m.isReady ? (
                  <span className="flex size-2 rounded-full bg-emerald-500" title="آماده" />
                ) : (
                  <span className="flex size-2 rounded-full bg-amber-500 animate-pulse" title="نیازمند حساب" />
                )}
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <span className="text-muted-foreground">وضعیت:</span>
                <span
                  className={
                    m.isReady
                      ? "text-emerald-700 font-bold"
                      : "text-amber-700 font-bold"
                  }
                >
                  {m.isReady ? "آماده دریافت" : "نیازمند حساب"}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* جزئیات ۳ موردی روش انتخاب‌شده: چه چیزی لازم است / آیا فراهم است / دکمه رفع کمبود */}
      <div className="rounded-xl border border-border/80 bg-muted/20 p-4 text-xs space-y-3.5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* ۱. چه چیزی لازم است */}
          <div className="p-3 bg-card rounded-lg border border-border/70 space-y-1">
            <span className="font-bold text-foreground block flex items-center gap-1.5">
              <Info className="size-3.5 text-primary" />
              ۱. چه چیزی لازم است؟
            </span>
            <p className="text-muted-foreground leading-relaxed text-[11px]">
              {current.needed}
            </p>
          </div>

          {/* ۲. آیا اکنون فراهم است */}
          <div className="p-3 bg-card rounded-lg border border-border/70 space-y-1">
            <span className="font-bold text-foreground block flex items-center gap-1.5">
              {current.isReady ? (
                <CheckCircle2 className="size-3.5 text-emerald-600" />
              ) : (
                <AlertTriangle className="size-3.5 text-amber-500" />
              )}
              ۲. آیا اکنون فراهم است؟
            </span>
            <p
              className={`leading-relaxed text-[11px] font-medium ${
                current.isReady ? "text-emerald-700" : "text-amber-700"
              }`}
            >
              {current.readinessText}
            </p>
          </div>

          {/* ۳. اقدام مدیر و رفع کمبود */}
          <div className="p-3 bg-card rounded-lg border border-border/70 flex flex-col justify-between gap-2">
            <div>
              <span className="font-bold text-foreground block">
                ۳. اقدام مدیر و رفع کمبود:
              </span>
              <p className="text-muted-foreground text-[11px]">
                {current.isReady
                  ? "حساب متناظر فعال است و در سفارشات قابل انتخاب خواهد بود."
                  : "با کلیک بر روی دکمه زیر، حساب مورد نیاز این روش را تعریف کنید."}
              </p>
            </div>

            <div className="pt-1">
              {current.isReady ? (
                <Badge className="bg-emerald-600/15 text-emerald-700 hover:bg-emerald-600/20 border-emerald-500/30 text-[11px] font-bold gap-1 w-full justify-center py-1">
                  <CheckCircle2 className="size-3.5" />
                  آماده دریافت وجه
                </Badge>
              ) : (
                <Button
                  size="sm"
                  onClick={() => onOpenAccountFormWithPrefill(current.prefillType)}
                  className="w-full text-xs font-bold gap-1.5 bg-amber-600 hover:bg-amber-700 text-white cursor-pointer h-8"
                >
                  <Plus className="size-3.5" />
                  {current.actionLabel}
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* توضیح تخصصی تمایز حساب‌ها */}
        <p className="text-[11px] text-muted-foreground border-t border-border/50 pt-2 flex items-center gap-1.5">
          <Info className="size-3 shrink-0 text-primary" />
          <span>{current.explanation}</span>
        </p>
      </div>
    </div>
  );
}
