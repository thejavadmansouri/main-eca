"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Save, Settings } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { getAdminSiteSettings, updateAdminSiteSettings } from "@/lib/api";
import { convert, setCurrencyConfig, unitLabel } from "@/lib/currency";
import { faToEn, toFa } from "@/lib/format";

export default function AdminSiteSettingsPage() {
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: ["site-admin", "settings"],
    queryFn: getAdminSiteSettings,
  });

  const [onlineEnabled, setOnlineEnabled] = React.useState(true);
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [cardNumber, setCardNumber] = React.useState("");
  const [cardHolder, setCardHolder] = React.useState("");
  const [footer, setFooter] = React.useState("");
  const [shippingFee, setShippingFee] = React.useState("0");
  const [freeShipOver, setFreeShipOver] = React.useState("0");
  const [showUnpriced, setShowUnpriced] = React.useState(true);

  React.useEffect(() => {
    const s = settingsQuery.data;
    if (!s) return;
    setCurrencyConfig({ stored: s.storedUnit, panel: s.siteUnit });
    setOnlineEnabled(s.onlineEnabled);
    setName(s.name ?? "");
    setPhone(s.phone ?? "");
    setAddress(s.address ?? "");
    setCardNumber(s.cardNumber ?? "");
    setCardHolder(s.cardHolder ?? "");
    setFooter(s.footer ?? "");
    setShippingFee(
      String(convert(s.shippingFee ?? 0, s.storedUnit, s.siteUnit))
    );
    setFreeShipOver(
      String(convert(s.freeShipOver ?? 0, s.storedUnit, s.siteUnit))
    );
    setShowUnpriced(s.showUnpriced);
  }, [settingsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const storedUnit = settingsQuery.data?.storedUnit ?? "RIAL";
      const siteUnit = settingsQuery.data?.siteUnit ?? "TOMAN";
      return updateAdminSiteSettings({
        onlineEnabled,
        name,
        phone: phone || null,
        address: address || null,
        cardNumber: cardNumber || null,
        cardHolder: cardHolder || null,
        footer: footer || null,
        shippingFee: convert(
          Number(faToEn(shippingFee)) || 0,
          siteUnit,
          storedUnit
        ),
        freeShipOver: convert(
          Number(faToEn(freeShipOver)) || 0,
          siteUnit,
          storedUnit
        ),
        showUnpriced,
      });
    },
    onSuccess: () => {
      toast.success("تنظیمات عمومی فروشگاه ذخیره شد");
      queryClient.invalidateQueries({ queryKey: ["site-admin", "settings"] });
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "ذخیره تنظیمات ناموفق بود"),
  });

  if (settingsQuery.isLoading) {
    return <div className="pc-velvet-skeleton h-80 w-full rounded-3xl" />;
  }

  const displayUnitLabel = unitLabel(
    settingsQuery.data?.siteUnit ?? "TOMAN"
  );

  return (
    <div className="space-y-6">
      <div className="kardo-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-black text-[#0C333A]">
            <Settings className="size-5 text-[#B8643B]" aria-hidden />
            تنظیمات عمومی فروشگاه اینترنتی
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            مشخصات برند، اطلاعات تماس، شماره کارت تسویه، هزینه پایه ارسال و وضعیت فعال بودن سایت.
          </p>
        </div>

        <div className="flex items-center gap-2.5 rounded-2xl border bg-background px-4 py-2">
          <Switch
            id="shop-online-toggle"
            checked={onlineEnabled}
            onCheckedChange={setOnlineEnabled}
          />
          <Label htmlFor="shop-online-toggle" className="cursor-pointer text-xs font-extrabold">
            {onlineEnabled ? "فروشگاه آنلاین فعال است" : "فروشگاه موقتاً غیرفعال است"}
          </Label>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        className="kardo-card space-y-5 p-6"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs font-bold">نام فروشگاه / برند</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="پلاس چوب"
              className="rounded-xl"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold">تلفن تماس پشتیبانی و فروش</Label>
            <Input
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="021-55000000"
              className="rounded-xl text-right"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-bold">آدرس کارخانه / نمایشگاه</Label>
          <Input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="تهران، شهرک صنعتی چهاردانگه…"
            className="rounded-xl"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs font-bold">شماره کارت جهت پرداخت کارت‌به‌کارت</Label>
            <Input
              dir="ltr"
              value={cardNumber}
              onChange={(e) => setCardNumber(e.target.value)}
              placeholder="6037-9975-0000-0000"
              className="rounded-xl font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold">نام صاحب حساب</Label>
            <Input
              value={cardHolder}
              onChange={(e) => setCardHolder(e.target.value)}
              placeholder="شرکت صنایع چوب پلاس چوب"
              className="rounded-xl"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs font-bold">
              هزینه پایه ارسال ({displayUnitLabel})
            </Label>
            <Input
              inputMode="numeric"
              dir="ltr"
              value={shippingFee}
              onChange={(e) =>
                setShippingFee(faToEn(e.target.value).replace(/[^\d]/g, ""))
              }
              className="rounded-xl font-mono tabular-nums"
            />
            {Number(shippingFee) > 0 && (
              <p className="text-[11px] text-muted-foreground">
                نمایش به مشتری:{" "}
                {toFa(Number(shippingFee).toLocaleString("en-US"))}{" "}
                {displayUnitLabel}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold">
              سقف خرید برای ارسال رایگان ({displayUnitLabel} — صفر یعنی غیرفعال)
            </Label>
            <Input
              inputMode="numeric"
              dir="ltr"
              value={freeShipOver}
              onChange={(e) =>
                setFreeShipOver(faToEn(e.target.value).replace(/[^\d]/g, ""))
              }
              className="rounded-xl font-mono tabular-nums"
            />
            {Number(freeShipOver) > 0 && (
              <p className="text-[11px] text-muted-foreground">
                سفارش‌های بالای{" "}
                {toFa(Number(freeShipOver).toLocaleString("en-US"))}{" "}
                {displayUnitLabel} رایگان ارسال می‌شوند
              </p>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-bold">متن معرفی فوتر سایت</Label>
          <Textarea
            rows={3}
            value={footer}
            onChange={(e) => setFooter(e.target.value)}
            placeholder="توضیح کوتاه معرفی فروشگاه در پایین تمام صفحات سایت…"
            className="rounded-xl text-xs leading-6"
          />
        </div>

        <div className="flex items-center justify-between border-t pt-4">
          <span className="flex items-center gap-2 text-xs">
            <Switch
              id="show-unpriced-toggle"
              checked={showUnpriced}
              onCheckedChange={setShowUnpriced}
            />
            <Label htmlFor="show-unpriced-toggle" className="cursor-pointer font-semibold">
              نمایش کالاهای بدون قیمت با برچسب «استعلام قیمت / تماس بگیرید»
            </Label>
          </span>

          <button
            type="submit"
            disabled={saveMutation.isPending}
            className="pc-btn pc-btn-copper"
          >
            {saveMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Save className="size-4" aria-hidden />
            )}
            ذخیره تنظیمات سایت
          </button>
        </div>
      </form>
    </div>
  );
}
