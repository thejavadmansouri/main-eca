"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Store, Coins, Image as ImageIcon, Sliders } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { LoadingState, ErrorState } from "@/components/states";
import { ContextualSaveBar } from "@/components/contextual-save-bar";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";

import { getShopSettings, updateShopSettings } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import type { CurrencyUnit, ShopSettings } from "@/lib/types";
import { unitLabel } from "@/lib/currency";
import { bpToPercent, percentToBp } from "@/lib/cheque-charge";
import { faToEn } from "@/lib/format";

const EMPTY: ShopSettings = {
  name: "",
  phone: "",
  address: "",
  cardNumber: "",
  cardHolder: "",
  footer: "",
  chequeRateBp: 0,
  chequeRateMode: "MONTHLY",
  storedUnit: "RIAL",
  panelUnit: "TOMAN",
  siteUnit: "TOMAN",
  watermarkEnabled: true,
  watermarkText: "",
  watermarkOpacity: 25,
  watermarkPosition: "bottom-right",
  autoPublishOnline: false,
};

const WATERMARK_POSITIONS = [
  ["bottom-right", "پایین راست"],
  ["bottom-left", "پایین چپ"],
  ["center", "وسط"],
] as const;

function formatUnitBadge(unit: CurrencyUnit): string {
  return `${unitLabel(unit)} (${unit})`;
}

/**
 * پیکربندی کارگاه و فروشگاه — منطبق بر استاندارد Shopify Polaris
 * ۳ کارت مجزا، نوار ذخیره ContextualSaveBar، و حفظ کامل حقیقت واحد پول سرور
 */
export function ShopSettingsPanel({ embedded }: { embedded?: boolean } = {}) {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ["shop-settings"], queryFn: getShopSettings });
  const [form, setForm] = React.useState<ShopSettings | null>(null);

  const value = form ?? settings.data ?? EMPTY;
  const set = <K extends keyof ShopSettings>(k: K, v: ShopSettings[K]) =>
    setForm({ ...value, [k]: v });

  const save = useMutation({
    mutationFn: () =>
      updateShopSettings({
        name: value.name,
        phone: value.phone,
        address: value.address,
        cardNumber: value.cardNumber,
        cardHolder: value.cardHolder,
        footer: value.footer,
        chequeRateBp: value.chequeRateBp,
        chequeRateMode: value.chequeRateMode,
        watermarkEnabled: value.watermarkEnabled ?? true,
        watermarkText: value.watermarkText ?? "",
        watermarkOpacity: value.watermarkOpacity ?? 25,
        watermarkPosition: value.watermarkPosition ?? "bottom-right",
        autoPublishOnline: value.autoPublishOnline ?? false,
      }),
    onSuccess: () => {
      toast.success("تنظیمات کارگاه و فروشگاه با موفقیت ذخیره شد");
      setForm(null);
      qc.invalidateQueries({ queryKey: ["shop-settings"] });
    },
    onError: (e: unknown) =>
      toast.error(e instanceof ApiException ? e.message : "ذخیره ناموفق بود"),
  });

  if (settings.isLoading) return <LoadingState />;
  if (settings.isError) return <ErrorState onRetry={() => settings.refetch()} />;

  return (
    <div className="space-y-6">
      <ContextualSaveBar
        isDirty={form !== null}
        isSaving={save.isPending}
        message="تغییرات ذخیره‌نشده در پیکربندی کارگاه دارید"
        onSave={() => save.mutate()}
        onDiscard={() => setForm(null)}
      />

      <PageHeader
        compact={embedded}
        title="پیکربندی فروشگاه و کارگاه"
        description="اطلاعات سربرگ فاکتورها، نرخ‌های مالی و تنظیمات انتشار"
        icon={Store}
      />

      <div className="grid max-w-4xl gap-6">
        {/* ۱. مشخصات کارگاه و فاکتور */}
        <Card className="border border-border/80 bg-card shadow-xs">
          <CardHeader className="border-b bg-muted/20 pb-4">
            <div className="flex items-center gap-2">
              <Store className="size-4 text-primary" />
              <CardTitle className="text-base font-bold">مشخصات کارگاه و فاکتور</CardTitle>
            </div>
            <CardDescription className="text-xs">
              این مشخصات در سربرگ فاکتور رسمی، پیش‌فاکتور و برگه حواله انبار چاپ می‌شود.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pt-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="نام کارگاه / فروشگاه">
                <Input
                  value={value.name}
                  onChange={(e) => set("name", e.target.value)}
                  placeholder="مثال: صنایع چوب و دکوراسیون کاردو"
                />
              </Field>

              <Field label="شماره تماس کارگاه">
                <Input
                  dir="ltr"
                  className="font-mono text-left"
                  value={value.phone}
                  onChange={(e) => set("phone", e.target.value)}
                  placeholder="۰۲۱-۸۸۸۸۸۸۸۸"
                />
              </Field>
            </div>

            <Field label="آدرس کارگاه یا دفتر مرکزی">
              <Input
                value={value.address}
                onChange={(e) => set("address", e.target.value)}
                placeholder="تهران، شهرک صنعتی..."
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="شماره کارت جهت واریز وجه">
                <Input
                  dir="ltr"
                  className="font-mono text-left tabular-nums"
                  value={value.cardNumber}
                  onChange={(e) => set("cardNumber", e.target.value)}
                  placeholder="6037-9918-..."
                />
              </Field>
              <Field label="نام صاحب حساب">
                <Input
                  value={value.cardHolder}
                  onChange={(e) => set("cardHolder", e.target.value)}
                  placeholder="نام و نام خانوادگی صاحب حساب"
                />
              </Field>
            </div>

            <Field label="یادداشت پایین فاکتور (فوتر چاپ)">
              <Input
                value={value.footer}
                onChange={(e) => set("footer", e.target.value)}
                placeholder="مثال: اقلام سفارشی پس از برش یا رنگ‌آمیزی امکان عودت ندارند."
              />
            </Field>
          </CardContent>
        </Card>

        {/* ۲. تنظیمات مالی و تسویه */}
        <Card className="border border-border/80 bg-card shadow-xs">
          <CardHeader className="border-b bg-muted/20 pb-4">
            <div className="flex items-center gap-2">
              <Coins className="size-4 text-emerald-600" />
              <CardTitle className="text-base font-bold">تنظیمات مالی و واحد پول</CardTitle>
            </div>
            <CardDescription className="text-xs">
              واحد ذخیره و نمایش پول از پیکربندی سرور خوانده می‌شود. نرخ پیش‌فرض محاسبه چک را تعیین کنید.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-emerald-50/50 p-4 dark:bg-emerald-950/20">
              <div className="space-y-0.5">
                <span className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  واحد پول سازمانی کاردو ERP
                </span>
                <p className="text-xs text-muted-foreground">
                  مبالغ در پایگاه داده به واحد «{unitLabel(value.storedUnit)}» ذخیره و در پنل به «{unitLabel(value.panelUnit)}» نمایش داده می‌شوند.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="border-emerald-500/40 bg-emerald-100 font-bold text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200">
                  نمایش پنل: {formatUnitBadge(value.panelUnit)}
                </Badge>
                <Badge variant="outline" className="border-border bg-background font-medium text-muted-foreground">
                  ذخیره دیتابیس: {formatUnitBadge(value.storedUnit)}
                </Badge>
                <Badge variant="outline" className="border-border bg-background font-medium text-muted-foreground">
                  سایت: {formatUnitBadge(value.siteUnit)}
                </Badge>
              </div>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4">
              <p className="mb-1 text-sm font-medium">سود و کارمزد پیش‌فرض فروش مدت‌دار (چک صیادی)</p>
              <p className="mb-3 text-xs text-muted-foreground">
                پیشنهاد اولیه به فروشنده در صندوق فروش. در صورت وجود نرخ اختصاصی برای مشتری، نرخ مشتری اولویت دارد.
              </p>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="نرخ کارمزد (درصد)">
                  <Input
                    dir="ltr"
                    className="font-mono text-left tabular-nums"
                    inputMode="decimal"
                    value={bpToPercent(value.chequeRateBp)}
                    onChange={(e) => set("chequeRateBp", percentToBp(faToEn(e.target.value)))}
                    placeholder="۲.۵"
                  />
                </Field>

                <Field label="نحوه‌ی محاسبه">
                  <div className="flex gap-2">
                    {(
                      [
                        ["MONTHLY", "درصد ماهانه"],
                        ["FLAT", "درصد ثابت کل"],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => set("chequeRateMode", mode)}
                        className={`h-9 flex-1 rounded-md border text-xs font-semibold transition-all cursor-pointer ${
                          value.chequeRateMode === mode
                            ? "border-primary bg-primary text-primary-foreground shadow-2xs"
                            : "hover:border-primary/50 hover:bg-muted/50"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </Field>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ۳. سایت و واترمارک تصاویر */}
        <Card className="border border-border/80 bg-card shadow-xs">
          <CardHeader className="border-b bg-muted/20 pb-4">
            <div className="flex items-center gap-2">
              <ImageIcon className="size-4 text-purple-600" />
              <CardTitle className="text-base font-bold">آلبوم تصاویر و واترمارک کارگاه</CardTitle>
            </div>
            <CardDescription className="text-xs">
              تنظیم واترمارک اتوماتیک روی تصاویر پروژه‌ها و کالاهای سایت
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pt-5">
            <div className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/20 px-3.5 py-2.5">
              <span className="text-sm font-medium">
                درج خودکار واترمارک روی تصاویر خروجی فعال باشد
              </span>
              <Switch
                aria-label="درج خودکار واترمارک"
                checked={value.watermarkEnabled ?? true}
                onCheckedChange={(checked) => set("watermarkEnabled", checked)}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="متن واترمارک">
                <Input
                  value={value.watermarkText ?? ""}
                  onChange={(e) => set("watermarkText", e.target.value)}
                  placeholder="خالی = نام کارگاه"
                  disabled={!(value.watermarkEnabled ?? true)}
                />
              </Field>

              <Field label={`شفافیت واترمارک: ${value.watermarkOpacity ?? 25}٪`}>
                <div className="flex items-center gap-3 pt-2">
                  <span className="text-xs text-muted-foreground">۱۰٪</span>
                  <input
                    type="range"
                    min="5"
                    max="100"
                    step="5"
                    value={value.watermarkOpacity ?? 25}
                    onChange={(e) => set("watermarkOpacity", Number(e.target.value))}
                    disabled={!(value.watermarkEnabled ?? true)}
                    className="h-2 w-full cursor-pointer accent-primary"
                  />
                  <span className="text-xs text-muted-foreground">۱۰۰٪</span>
                </div>
              </Field>
            </div>

            <Field label="موقعیت قرارگیری واترمارک">
              <div className="flex gap-2">
                {WATERMARK_POSITIONS.map(([pos, label]) => (
                  <button
                    key={pos}
                    type="button"
                    disabled={!(value.watermarkEnabled ?? true)}
                    onClick={() => set("watermarkPosition", pos)}
                    className={`h-9 flex-1 rounded-md border text-xs font-semibold transition-all cursor-pointer ${
                      (value.watermarkPosition ?? "bottom-right") === pos
                        ? "border-primary bg-primary text-primary-foreground shadow-2xs"
                        : "hover:border-primary/50 hover:bg-muted/50"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </Field>

            <div className="pt-2">
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/20 px-3.5 py-2.5">
                <span className="text-sm text-muted-foreground">
                  انتشار خودکار در کاتالوگ آنلاین پس از تکمیل عکس، لیبل و موجودی انبار
                </span>
                <Switch
                  aria-label="انتشار خودکار در کاتالوگ آنلاین"
                  checked={value.autoPublishOnline ?? false}
                  onCheckedChange={(checked) => set("autoPublishOnline", checked)}
                />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-foreground/80">{label}</label>
      {children}
    </div>
  );
}

export default function ShopSettingsPage() {
  return <ShopSettingsPanel />;
}
