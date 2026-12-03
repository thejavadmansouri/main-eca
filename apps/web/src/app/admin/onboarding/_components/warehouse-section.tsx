"use client";

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Warehouse as WarehouseIcon,
  Plus,
  CheckCircle2,
  AlertCircle,
  Package,
  Layers,
  ArrowLeft,
  Check,
  RefreshCw,
  Info,
  QrCode,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { createWarehouse } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import type { Warehouse } from "@/lib/types";
import { toFa } from "@/lib/format";

interface WarehouseSectionProps {
  warehouses: Warehouse[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onFinishOnboarding: () => void;
  isFormOpen: boolean;
  setIsFormOpen: (open: boolean) => void;
}

export function WarehouseSection({
  warehouses,
  isLoading,
  isError,
  onRetry,
  onFinishOnboarding,
  isFormOpen,
  setIsFormOpen,
}: WarehouseSectionProps) {
  const qc = useQueryClient();

  const [name, setName] = React.useState("");
  const [code, setCode] = React.useState("");
  const [inlineErrors, setInlineErrors] = React.useState<{ [key: string]: string }>({});
  const [lastCreatedWarehouse, setLastCreatedWarehouse] = React.useState<Warehouse | null>(null);

  const nameInputRef = React.useRef<HTMLInputElement>(null);

  // تولید کد هوشمند پیشنهادی با باز شدن فرم
  React.useEffect(() => {
    if (isFormOpen) {
      if (!code) {
        const nextIdx = warehouses.length + 1;
        const padIdx = nextIdx < 10 ? `0${nextIdx}` : `${nextIdx}`;
        setCode(`WH-${padIdx}`);
      }
      if (nameInputRef.current) {
        nameInputRef.current.focus();
      }
    }
  }, [isFormOpen, warehouses.length, code]);

  const resetForm = () => {
    setName("");
    const nextIdx = warehouses.length + 1;
    const padIdx = nextIdx < 10 ? `0${nextIdx}` : `${nextIdx}`;
    setCode(`WH-${padIdx}`);
    setInlineErrors({});
  };

  const createWarehouseMut = useMutation({
    mutationFn: () => {
      const errs: { [key: string]: string } = {};

      if (!name.trim()) {
        errs.name = "نام انبار الزامی است (مثال: انبار مرکزی متریال، انبار قطعات ساخته‌شده).";
      }

      const formattedCode = code.trim().toUpperCase();
      if (!formattedCode) {
        errs.code = "کد انبار الزامی است.";
      } else if (!/^[A-Z0-9-]+$/.test(formattedCode)) {
        errs.code = "کد انبار فقط می‌تواند شامل حروف بزرگ انگلیسی، عدد و خط تیره (-) باشد.";
      }

      if (Object.keys(errs).length > 0) {
        setInlineErrors(errs);
        throw new Error("لطفاً فیلدهای الزامی انبار را تکمیل کنید.");
      }

      setInlineErrors({});

      return createWarehouse({
        name: name.trim(),
        code: formattedCode,
      });
    },
    onSuccess: (saved) => {
      toast.success(`انبار «${saved.name}» با کد «${saved.code}» با موفقیت ایجاد شد.`);
      setLastCreatedWarehouse(saved);
      qc.invalidateQueries({ queryKey: ["warehouses"] });
      resetForm();
    },
    onError: (e: any) => {
      if (e instanceof ApiException && e.code === "WAREHOUSE_CODE_TAKEN") {
        setInlineErrors((prev) => ({
          ...prev,
          code: "این کد انبار تکراری است؛ لطفاً کد متفاوتی وارد کنید.",
        }));
        toast.error("کد انبار تکراری است.");
      } else {
        toast.error(e?.message || "خطا در ایجاد انبار");
      }
    },
  });

  const activeWarehouses = warehouses.filter((w) => w.isActive !== false);
  const hasItems = activeWarehouses.length > 0;

  return (
    <div
      id="onboarding-step-warehouses"
      className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-xs space-y-4"
    >
      {/* هدر بخش انبارها */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/70 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-purple-500/10 text-purple-600 border border-purple-500/20">
            <WarehouseIcon className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-foreground">
                ۳. انبارها و محل نگهداری اقلام
              </h2>
              {hasItems ? (
                <Badge className="bg-emerald-600/15 text-emerald-700 hover:bg-emerald-600/20 border-emerald-500/30 text-xs font-bold gap-1">
                  <CheckCircle2 className="size-3" />
                  آماده ({toFa(activeWarehouses.length)} انبار فعال)
                </Badge>
              ) : (
                <Badge variant="outline" className="border-amber-500/40 text-amber-700 bg-amber-500/10 text-xs font-bold gap-1">
                  <AlertCircle className="size-3" />
                  بدون انبار فعال
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              محل تخصیص ورق‌های MDF، یراق‌آلات، خروج متریال خط تولید و انبارش کالای نهایی
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          {!isFormOpen && (
            <Button
              size="sm"
              onClick={() => {
                setIsFormOpen(true);
                setLastCreatedWarehouse(null);
              }}
              className="gap-1.5 text-xs font-bold cursor-pointer"
            >
              <Plus className="size-4" />
              افزودن انبار جدید
            </Button>
          )}
        </div>
      </div>

      {/* وضعیت لودینگ و خطا */}
      {isLoading && (
        <div className="py-6 text-center text-xs text-muted-foreground space-y-2">
          <RefreshCw className="size-5 animate-spin mx-auto text-primary" />
          <p>در حال بارگذاری لیست انبارهای کارگاه...</p>
        </div>
      )}

      {isError && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-800 dark:text-rose-300 space-y-2">
          <div className="flex items-center gap-2 font-bold">
            <AlertCircle className="size-4" />
            خطا در دریافت لیست انبارها
          </div>
          <p>امکان بارگذاری اطلاعات انبارها میسر نشد. اطلاعات کارگاه دست‌نخورده باقی مانده است.</p>
          <Button
            variant="outline"
            size="sm"
            onClick={onRetry}
            className="text-xs font-bold border-rose-500/40 hover:bg-rose-500/20"
          >
            تلاش مجدد
          </Button>
        </div>
      )}

      {/* بنر انبار ایجاد شده */}
      {lastCreatedWarehouse && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="size-4.5" />
              انبار «{lastCreatedWarehouse.name}» (کد: {lastCreatedWarehouse.code}) با موفقیت ایجاد شد و در وضعیت فعال قرار دارد.
            </div>
            <Badge variant="outline" className="border-emerald-500/40 text-emerald-700 bg-white/60 dark:bg-card">
              فعال و قابل استفاده در سیستم
            </Badge>
          </div>

          <p className="text-[11px] text-emerald-900/80 dark:text-emerald-300/90 leading-relaxed">
            توجه: انبار با موفقیت به ساختار کارگاه افزوده شد. تعریف انبار زیرساخت فیزیکی را مهیا می‌کند، اما به معنای وجود موجودی کالا در انبار نیست؛ موجودی کالاها پس از ثبت رسید خرید یا ورود کالا شارژ می‌شود.
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-emerald-500/20">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setLastCreatedWarehouse(null);
                setIsFormOpen(true);
                resetForm();
              }}
              className="text-xs font-bold gap-1.5 bg-card hover:bg-muted cursor-pointer"
            >
              <Plus className="size-3.5" />
              افزودن مورد بعدی (انبار دوم)
            </Button>
            <Button
              size="sm"
              onClick={onFinishOnboarding}
              className="text-xs font-bold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
            >
              مشاهده وضعیت نهایی و ثبت سفارش
              <ArrowLeft className="size-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* فرم ایجاد انبار با حداقل اطلاعات مفید */}
      {isFormOpen && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-primary/20 pb-3">
            <span className="font-bold text-xs sm:text-sm text-foreground flex items-center gap-2">
              <WarehouseIcon className="size-4 text-primary" />
              تعریف انبار جدید برای کارگاه
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsFormOpen(false)}
              className="text-xs h-7 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              انصراف
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* ۱. نام انبار در ابتدای فرم */}
            <div>
              <Label htmlFor="wh-name" className="text-xs font-bold text-foreground">
                نام انبار <span className="text-rose-500">*</span>
              </Label>
              <Input
                id="wh-name"
                ref={nameInputRef}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (inlineErrors.name) {
                    setInlineErrors((prev) => {
                      const next = { ...prev };
                      delete next.name;
                      return next;
                    });
                  }
                }}
                placeholder="مثال: انبار مرکزی متریال، انبار محصولات نهایی..."
                className={`mt-1 h-9 text-xs ${inlineErrors.name ? "border-rose-500" : ""}`}
              />
              {inlineErrors.name && (
                <p className="text-[11px] text-rose-500 mt-1 font-medium">{inlineErrors.name}</p>
              )}
            </div>

            {/* ۲. کد انبار (پیشنهادی خودکار، قابل تغییر) */}
            <div>
              <div className="flex items-center justify-between">
                <Label htmlFor="wh-code" className="text-xs font-bold text-foreground">
                  کد یکتای انبار <span className="text-rose-500">*</span>
                </Label>
                <span className="text-[10px] text-muted-foreground">
                  پیشنهاد خودکار (قابل تغییر)
                </span>
              </div>
              <Input
                id="wh-code"
                dir="ltr"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  if (inlineErrors.code) {
                    setInlineErrors((prev) => {
                      const next = { ...prev };
                      delete next.code;
                      return next;
                    });
                  }
                }}
                placeholder="WH-01"
                className={`mt-1 h-9 font-mono text-xs text-right ${
                  inlineErrors.code ? "border-rose-500" : ""
                }`}
              />
              {inlineErrors.code ? (
                <p className="text-[11px] text-rose-500 mt-1 font-medium">{inlineErrors.code}</p>
              ) : (
                <p className="text-[11px] text-muted-foreground mt-1">
                  کد انبار به عنوان پیشوند در برچسب‌های بارکد و آدرس قفسه‌ها چاپ می‌شود (فقط حروف انگلیسی، عدد و -).
                </p>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-border/80 bg-background/60 p-3 text-xs text-muted-foreground flex items-center gap-2">
            <Info className="size-4 shrink-0 text-primary" />
            <span>
              نکته: ساخت انبار صرفاً ساختار مکان‌های انبارش را فعال می‌سازد و به منزله وجود موجودی کالا در انبار نیست.
            </span>
          </div>

          {/* دکمه‌های ثبت و لغو */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border/80">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsFormOpen(false)}
              className="text-xs font-bold h-9"
              disabled={createWarehouseMut.isPending}
            >
              انصراف
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => createWarehouseMut.mutate()}
              disabled={createWarehouseMut.isPending}
              className="text-xs font-bold h-9 px-4 gap-1.5 cursor-pointer"
            >
              {createWarehouseMut.isPending ? (
                <>
                  <RefreshCw className="size-3.5 animate-spin" />
                  در حال ثبت...
                </>
              ) : (
                <>
                  <Check className="size-3.5" />
                  ایجاد انبار کارگاه
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* نمایش لیست انبارهای فعال موجود */}
      {hasItems && !isFormOpen && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>انبارهای فعال و آماده کارگاه:</span>
            <span>کل: {toFa(activeWarehouses.length)} انبار</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {activeWarehouses.map((w) => (
              <div
                key={w.id}
                className="rounded-xl border border-border/70 bg-muted/20 p-3 text-xs flex flex-col justify-between hover:bg-muted/40 transition-colors"
              >
                <div className="space-y-1">
                  <div className="font-bold text-foreground flex items-center justify-between">
                    <span className="truncate">{w.name}</span>
                    <Badge variant="outline" className="text-[10px] py-0 px-1.5 h-4 font-mono">
                      {w.code}
                    </Badge>
                  </div>
                  <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <QrCode className="size-3 text-muted-foreground" />
                    <span>کد سازمانی: <strong className="font-mono text-foreground">{w.code}</strong></span>
                  </div>
                </div>

                <div className="mt-2 pt-1 border-t border-border/40 flex items-center justify-between text-[11px]">
                  <span className="text-emerald-700 font-bold flex items-center gap-1">
                    <CheckCircle2 className="size-3" />
                    آماده تخصیص
                  </span>
                  <span className="text-muted-foreground">
                    {w.locationCount !== undefined ? `${toFa(w.locationCount)} قفسه/موقعیت` : "آماده بارگذاری"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
