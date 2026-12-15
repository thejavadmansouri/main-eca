"use client";

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Store, CheckCircle2, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { updateShopSettings } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import type { ShopSettings } from "@/lib/types";

interface ShopSectionProps {
  shopSettings?: ShopSettings;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onContinueSetup: () => void;
}

export function ShopSection({
  shopSettings,
  isLoading,
  isError,
  onRetry,
  onContinueSetup,
}: ShopSectionProps) {
  const qc = useQueryClient();
  const [name, setName] = React.useState(shopSettings?.name ?? "");
  const [phone, setPhone] = React.useState(shopSettings?.phone ?? "");
  const [address, setAddress] = React.useState(shopSettings?.address ?? "");

  React.useEffect(() => {
    if (shopSettings) {
      setName((prev) => prev || shopSettings.name || "");
      setPhone((prev) => prev || shopSettings.phone || "");
      setAddress((prev) => prev || shopSettings.address || "");
    }
  }, [shopSettings]);

  const saveMut = useMutation({
    mutationFn: () =>
      updateShopSettings({
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
      }),
    onSuccess: (updated) => {
      toast.success(`نام فروشگاه «${updated.name}» ذخیره شد`);
      qc.invalidateQueries({ queryKey: ["shop-settings"] });
    },
    onError: (e: unknown) => {
      toast.error(e instanceof ApiException ? e.message : "ذخیره اطلاعات فروشگاه ناموفق بود");
    },
  });

  const isComplete = !!shopSettings?.name?.trim();

  return (
    <section
      id="onboarding-step-shop"
      className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-xs space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
            <Store className="size-4.5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-foreground">
              ۱. نام و مشخصات فروشگاه / کارگاه
            </h2>
            <p className="text-xs text-muted-foreground">
              در سربرگ فاکتورها و پیامک‌های مشتری چاپ می‌شود.
            </p>
          </div>
        </div>

        <Badge
          variant="outline"
          className={
            isComplete
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 text-xs font-bold gap-1"
              : "border-amber-500/40 bg-amber-500/10 text-amber-700 text-xs font-bold"
          }
        >
          {isComplete ? (
            <>
              <CheckCircle2 className="size-3.5" />
              ثبت‌شده: {shopSettings?.name}
            </>
          ) : (
            "نیازمند تکمیل"
          )}
        </Badge>
      </div>

      {isLoading ? (
        <p className="text-xs text-muted-foreground">در حال خواندن مشخصات...</p>
      ) : isError ? (
        <Button size="sm" variant="outline" onClick={onRetry}>
          تلاش دوباره
        </Button>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 items-end">
          <div className="space-y-1.5">
            <Label htmlFor="onb-shop-name" className="text-xs font-bold">
              نام فروشگاه / کارگاه *
            </Label>
            <Input
              id="onb-shop-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: صنایع چوب و دکوراسیون کاردو"
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="onb-shop-phone" className="text-xs font-bold">
              شماره تماس
            </Label>
            <Input
              id="onb-shop-phone"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="02188888888"
              className="h-9 text-xs font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="onb-shop-address" className="text-xs font-bold">
              آدرس
            </Label>
            <Input
              id="onb-shop-address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="آدرس کارگاه یا نمایشگاه"
              className="h-9 text-xs"
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
        <Button
          size="sm"
          disabled={!name.trim() || saveMut.isPending}
          onClick={() => saveMut.mutate()}
          className="text-xs font-bold"
        >
          {saveMut.isPending ? "در حال ذخیره..." : "ذخیره مشخصات فروشگاه"}
        </Button>
        {isComplete && (
          <Button
            size="sm"
            variant="outline"
            onClick={onContinueSetup}
            className="text-xs font-bold gap-1"
          >
            ادامه به مشتریان
            <ArrowLeft className="size-3.5" />
          </Button>
        )}
      </div>
    </section>
  );
}
