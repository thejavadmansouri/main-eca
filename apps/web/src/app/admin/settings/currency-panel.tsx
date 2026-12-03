"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Coins,
  DollarSign,
  CheckCircle2,
  ShieldAlert,
  Calculator,
  Sparkles,
  ArrowRightLeft,
  Check,
  RefreshCw,
} from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { LoadingState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MoneyInput } from "@/components/money-input";

import { getShopSettings, updateShopSettings } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import type { CurrencyUnit, ShopSettings } from "@/lib/types";
import { setCurrencyConfig, toDisplay, convert } from "@/lib/currency";
import { money, numberToWordsFa, formatNumberFa } from "@/lib/format";
import { cn } from "@/lib/utils";

export function CurrencyPanel({ embedded }: { embedded?: boolean } = {}) {
  const qc = useQueryClient();
  const settings = useQuery({
    queryKey: ["shop-settings"],
    queryFn: getShopSettings,
  });

  const [panelUnit, setPanelUnit] = React.useState<CurrencyUnit | null>(null);
  const [siteUnit, setSiteUnit] = React.useState<CurrencyUnit | null>(null);

  // عدد تستی برای شبیه‌ساز زنده تبدیل و جداسازی ۳ رقم ۳ رقم (پیش‌فرض: ۲۵,۰۰۰,۰۰۰ ریال)
  const [testAmount, setTestAmount] = React.useState<number>(25000000);

  const currentSettings = settings.data;
  const currentPanelUnit = panelUnit ?? currentSettings?.panelUnit ?? "TOMAN";
  const currentSiteUnit = siteUnit ?? currentSettings?.siteUnit ?? "TOMAN";
  const storedUnit = currentSettings?.storedUnit ?? "RIAL";

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!currentSettings) return;
      return updateShopSettings({
        name: currentSettings.name,
        phone: currentSettings.phone,
        address: currentSettings.address,
        cardNumber: currentSettings.cardNumber,
        cardHolder: currentSettings.cardHolder,
        footer: currentSettings.footer,
        chequeRateBp: currentSettings.chequeRateBp,
        chequeRateMode: currentSettings.chequeRateMode,
        storedUnit: currentSettings.storedUnit,
        panelUnit: currentPanelUnit,
        siteUnit: currentSiteUnit,
        watermarkEnabled: currentSettings.watermarkEnabled ?? true,
        watermarkText: currentSettings.watermarkText ?? "",
        watermarkOpacity: currentSettings.watermarkOpacity ?? 25,
        watermarkPosition: currentSettings.watermarkPosition ?? "bottom-right",
        autoPublishOnline: currentSettings.autoPublishOnline ?? false,
      });
    },
    onSuccess: () => {
      // به‌روزرسانی پیکربندی فعال در حافظه جاری کلاینت
      setCurrencyConfig({
        stored: storedUnit,
        panel: currentPanelUnit,
      });
      toast.success("تنظیمات واحد پول و نمایش ارقام با موفقیت ذخیره شد");
      qc.invalidateQueries({ queryKey: ["shop-settings"] });
    },
    onError: (e: unknown) => {
      toast.error(e instanceof ApiException ? e.message : "ذخیره تنظیمات ارز ناموفق بود");
    },
  });

  if (settings.isLoading) return <LoadingState />;
  if (settings.isError) return <ErrorState onRetry={() => settings.refetch()} />;

  // محاسبات پیش‌نمایش زنده برای شبیه‌ساز ۳ رقم ۳ رقم
  const testToman = convert(testAmount, storedUnit, "TOMAN");
  const testRial = convert(testAmount, storedUnit, "RIAL");
  const activeTestConverted = convert(testAmount, storedUnit, currentPanelUnit);

  return (
    <div className="space-y-6">
      <PageHeader
        compact={embedded}
        title="تنظیمات ارز، واحد پول و قالب‌بندی ارقام"
        description="مدیریت نحوه محاسبات مالی به ریال یا تومان، جداسازی سه رقم سه رقم مبالغ و نمایش یکپارچه در پنل، کارگاه و سایت"
        icon={Coins}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ستون اول و دوم: انتخابگرهای اصلی واحد پول */}
        <div className="lg:col-span-2 space-y-6">
          {/* ۱. انتخاب واحد پول پنل مدیریت، صندوق و سفارشات کارگاه */}
          <Card className="p-5 border-border/80 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <Calculator className="size-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">واحد پول پنل مدیریت، صندوق و فاکتورها</h3>
                  <p className="text-xs text-muted-foreground">تمامی قیمت‌ها، صورت‌حساب‌ها، پیش‌فاکتورها و قراردادها با این واحد نشان داده می‌شوند</p>
                </div>
              </div>
              <Badge variant="outline" className="text-xs font-mono font-bold">
                فعلی: {currentPanelUnit === "TOMAN" ? "تومان" : "ریال"}
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
              {/* کارت انتخاب تومان */}
              <button
                type="button"
                onClick={() => setPanelUnit("TOMAN")}
                className={cn(
                  "flex flex-col text-right p-4 rounded-xl border transition-all relative cursor-pointer",
                  currentPanelUnit === "TOMAN"
                    ? "border-primary bg-primary/5 ring-1 ring-primary/30 shadow-xs"
                    : "border-border/70 hover:border-primary/50 hover:bg-muted/30"
                )}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-base font-black text-foreground flex items-center gap-1.5">
                    <Coins className="size-4 text-amber-500" />
                    تومان (پیشنهادی)
                  </span>
                  {currentPanelUnit === "TOMAN" && (
                    <div className="size-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
                      <Check className="size-3 stroke-[3]" />
                    </div>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                  استاندارد رایج و عرفی بازار ایران. مبالغ بر ۱۰ تقسیم شده و با پسوند «تومان» همراه با جداسازی سه رقم سه رقم نمایش می‌یابند.
                </p>
                <div className="mt-3 pt-2.5 border-t border-border/50 text-[11px] font-mono font-bold text-primary flex items-center justify-between">
                  <span>نمونه نمایش:</span>
                  <span>{formatNumberFa(12500000)} تومان</span>
                </div>
              </button>

              {/* کارت انتخاب ریال */}
              <button
                type="button"
                onClick={() => setPanelUnit("RIAL")}
                className={cn(
                  "flex flex-col text-right p-4 rounded-xl border transition-all relative cursor-pointer",
                  currentPanelUnit === "RIAL"
                    ? "border-primary bg-primary/5 ring-1 ring-primary/30 shadow-xs"
                    : "border-border/70 hover:border-primary/50 hover:bg-muted/30"
                )}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-base font-black text-foreground flex items-center gap-1.5">
                    <DollarSign className="size-4 text-emerald-600" />
                    ریال (رسمی بانکی)
                  </span>
                  {currentPanelUnit === "RIAL" && (
                    <div className="size-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
                      <Check className="size-3 stroke-[3]" />
                    </div>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                  واحد رسمی اسناد رسمی بانکی و مالیاتی. مبالغ بدون تغییر و مستقیماً به ریال با کامای جداکننده نشان داده می‌شوند.
                </p>
                <div className="mt-3 pt-2.5 border-t border-border/50 text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400 flex items-center justify-between">
                  <span>نمونه نمایش:</span>
                  <span>{formatNumberFa(125000000)} ریال</span>
                </div>
              </button>
            </div>
          </Card>

          {/* ۲. انتخاب واحد پول سایت و فروشگاه عمومی */}
          <Card className="p-5 border-border/80 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <div className="size-8 rounded-lg bg-indigo-500/10 text-indigo-600 flex items-center justify-center">
                  <ArrowRightLeft className="size-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">واحد پول فروشگاه آنلاین و وب‌سایت</h3>
                  <p className="text-xs text-muted-foreground">قیمت کالاها و سبد خرید در فروشگاه اینترنتی به این واحد برای مشتریان نمایش داده می‌شود</p>
                </div>
              </div>
              <Badge variant="outline" className="text-xs font-mono font-bold">
                فعلی: {currentSiteUnit === "TOMAN" ? "تومان" : "ریال"}
              </Badge>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setSiteUnit("TOMAN")}
                className={cn(
                  "flex-1 p-3.5 rounded-xl border text-right transition-all cursor-pointer flex items-center justify-between",
                  currentSiteUnit === "TOMAN"
                    ? "border-primary bg-primary/5 ring-1 ring-primary/30 font-bold text-foreground shadow-2xs"
                    : "border-border/70 hover:bg-muted/40 text-muted-foreground"
                )}
              >
                <div className="flex items-center gap-2">
                  <Coins className="size-4 text-amber-500" />
                  <span className="text-xs font-bold">نمایش به تومان در سایت</span>
                </div>
                {currentSiteUnit === "TOMAN" && <Check className="size-4 text-primary" />}
              </button>

              <button
                type="button"
                onClick={() => setSiteUnit("RIAL")}
                className={cn(
                  "flex-1 p-3.5 rounded-xl border text-right transition-all cursor-pointer flex items-center justify-between",
                  currentSiteUnit === "RIAL"
                    ? "border-primary bg-primary/5 ring-1 ring-primary/30 font-bold text-foreground shadow-2xs"
                    : "border-border/70 hover:bg-muted/40 text-muted-foreground"
                )}
              >
                <div className="flex items-center gap-2">
                  <DollarSign className="size-4 text-emerald-600" />
                  <span className="text-xs font-bold">نمایش به ریال در سایت</span>
                </div>
                {currentSiteUnit === "RIAL" && <Check className="size-4 text-primary" />}
              </button>
            </div>
          </Card>

          {/* ۳. وضعیت ایمن پایگاه داده */}
          <div className="p-4 rounded-xl border border-blue-500/20 bg-blue-50/50 dark:bg-blue-950/20 flex items-start gap-3">
            <ShieldAlert className="size-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <div className="font-bold text-blue-900 dark:text-blue-300 flex items-center gap-2">
                <span>واحد پایه پایگاه‌داده (Database Ground Truth):</span>
                <span className="font-mono bg-blue-500/10 px-2 py-0.5 rounded text-blue-700 dark:text-blue-300">
                  {storedUnit === "RIAL" ? "ریال (تضمین پایداری)" : "تومان"}
                </span>
              </div>
              <p className="text-muted-foreground text-[11px] leading-relaxed">
                تمام ارقام مالی در پایگاه‌داده PostgreSQL به این واحد ثبت می‌شوند. این تفکیک معماری باعث می‌شود تغییر بین ریال و تومان در پنل یا سایت هیچ آسیبی به تراکنش‌های گذشته، مانده‌حساب مشتریان یا دفاتر دوبل مالی نزند و عملیات تبدیل به‌صورت آنی و امن در لایه فرانت‌اند انجام گیرد.
              </p>
            </div>
          </div>

          {/* دکمه ذخیره تنظیمات */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending}
              className="gap-2 text-xs font-bold h-9 px-6 bg-primary text-primary-foreground shadow-xs cursor-pointer"
            >
              {saveMutation.isPending ? (
                <>
                  <RefreshCw className="size-3.5 animate-spin" />
                  <span>در حال ذخیره...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="size-3.5" />
                  <span>ذخیره و اعمال تنظیمات واحد پول</span>
                </>
              )}
            </Button>
          </div>
        </div>

        {/* ستون سوم: ماشین‌حساب و شبیه‌ساز زنده جداسازی سه رقم سه رقم */}
        <div className="space-y-4">
          <Card className="p-5 border-border/80 shadow-xs bg-gradient-to-br from-card via-card to-amber-500/5 space-y-4">
            <div className="flex items-center gap-2 border-b pb-3">
              <div className="size-7 rounded-lg bg-amber-500/15 text-amber-600 flex items-center justify-center">
                <Sparkles className="size-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-foreground">شبیه‌ساز زنده ۳ رقم ۳ رقم</h4>
                <p className="text-[10px] text-muted-foreground">تست جداکننده کاما در حین تایپ و تبدیل</p>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[11px] font-bold text-foreground flex items-center justify-between">
                <span>تایپ مبلغ دلخواه برای تست:</span>
                <span className="text-[10px] font-mono text-muted-foreground">با کامای لحظه‌ای</span>
              </label>
              <MoneyInput
                value={testAmount}
                onChange={setTestAmount}
                className="h-10 text-sm font-mono font-bold text-primary bg-background shadow-2xs text-left"
                placeholder="مبلغ را تایپ کنید..."
              />
              <p className="text-[10px] text-muted-foreground">
                همان لحظه تایپ، ارقام ۳ رقم ۳ رقم با کاما جدا می‌شوند و مکان‌نما حفظ می‌گردد.
              </p>
            </div>

            {/* نتایج زنده تبدیل */}
            <div className="space-y-2.5 pt-2 border-t border-border/60">
              <div className="p-2.5 rounded-lg bg-background border flex items-center justify-between text-xs">
                <span className="text-muted-foreground">معادل به تومان:</span>
                <strong className="font-mono text-amber-600 font-bold">
                  {formatNumberFa(testToman)} تومان
                </strong>
              </div>

              <div className="p-2.5 rounded-lg bg-background border flex items-center justify-between text-xs">
                <span className="text-muted-foreground">معادل به ریال:</span>
                <strong className="font-mono text-emerald-600 font-bold">
                  {formatNumberFa(testRial)} ریال
                </strong>
              </div>

              {/* خوانش به حروف */}
              <div className="p-3 rounded-lg bg-muted/30 border space-y-1">
                <span className="text-[10px] font-bold text-muted-foreground block">
                  خوانش حروفی رسمی ({currentPanelUnit === "TOMAN" ? "تومان" : "ریال"}):
                </span>
                <p className="text-xs font-semibold text-foreground leading-relaxed">
                  {numberToWordsFa(activeTestConverted)} {currentPanelUnit === "TOMAN" ? "تومان" : "ریال"}
                </p>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}