"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, Info, Scale } from "lucide-react";

import { getPayrollSetting, updatePayrollSetting } from "@/lib/api";
import { FALLBACK_PAYROLL_RATES } from "@/lib/payroll";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface PayrollSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** سال شمسیِ دورهٔ انتخاب‌شده؛ اگر نباشد سال جاری. */
  year?: number | null;
}

interface SettingsForm {
  minimumDailyWage: string;
  taxExemptionMonthly: string;
  ceilings: [string, string, string];
  rates: [string, string, string, string];
}

const EMPTY_FORM: SettingsForm = {
  minimumDailyWage: "",
  taxExemptionMonthly: "",
  ceilings: ["", "", ""],
  rates: ["10", "15", "20", "30"],
};

export function PayrollSettingsDialog({
  open,
  onOpenChange,
  year,
}: PayrollSettingsDialogProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  // سال شمسی جاری (fallback) — بدون وابستگی به تقویم میلادی مرورگر.
  const currentJalaliYear = Number(
    new Intl.DateTimeFormat("en-US-u-ca-persian", { year: "numeric" })
      .format(new Date())
      .replace(/\D/g, ""),
  );
  const targetYear = year ?? currentJalaliYear;

  const [form, setForm] = React.useState<SettingsForm>(EMPTY_FORM);

  const settingsQuery = useQuery({
    queryKey: ["payroll-setting", targetYear],
    queryFn: () => getPayrollSetting(targetYear),
    enabled: open,
    staleTime: 30_000,
  });

  // پر کردن فرم از دادهٔ سرور (یا پیش‌فرض مشترک وقتی رکوردی ثبت نشده).
  React.useEffect(() => {
    if (!open) return;
    const data = settingsQuery.data;
    if (data) {
      const brackets = data.taxBrackets ?? [];
      const ceilings = brackets.slice(0, 3).map((b) => b.upTo);
      setForm({
        minimumDailyWage: String(Math.round(data.minimumDailyWage)),
        taxExemptionMonthly: String(Math.round(data.taxExemptionMonthly)),
        ceilings: [
          String(ceilings[0] ?? ""),
          String(ceilings[1] ?? ""),
          String(ceilings[2] ?? ""),
        ],
        rates: [
          String(Math.round((brackets[0]?.rate ?? 0.1) * 100)),
          String(Math.round((brackets[1]?.rate ?? 0.15) * 100)),
          String(Math.round((brackets[2]?.rate ?? 0.2) * 100)),
          String(Math.round((brackets[3]?.rate ?? 0.3) * 100)),
        ],
      });
    } else if (settingsQuery.isFetched) {
      setForm({
        ...EMPTY_FORM,
        minimumDailyWage: String(FALLBACK_PAYROLL_RATES.minimumDailyWage),
        taxExemptionMonthly: String(FALLBACK_PAYROLL_RATES.taxExemptionMonthly),
        rates: ["10", "15", "20", "30"],
      });
    }
  }, [open, settingsQuery.data, settingsQuery.isFetched]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const ceilings = form.ceilings.map((c) => Number(c));
      if (ceilings.some((c) => !Number.isFinite(c) || c <= 0)) {
        throw new Error("سقف پله‌های مالیات باید عددی بزرگ‌تر از صفر باشد.");
      }
      if (!(ceilings[0] < ceilings[1] && ceilings[1] < ceilings[2])) {
        throw new Error("سقف پله‌ها باید صعودی باشد (پلهٔ اول < دوم < سوم).");
      }
      const rates = form.rates.map((r) => Number(r) / 100);
      if (rates.some((r) => !Number.isFinite(r) || r < 0 || r > 1)) {
        throw new Error("نرخ مالیات باید بین ۰ تا ۱۰۰ درصد باشد.");
      }
      const minimumDailyWage = Number(form.minimumDailyWage);
      const taxExemptionMonthly = Number(form.taxExemptionMonthly);
      if (!(minimumDailyWage > 0)) {
        throw new Error("حداقل دستمزد روزانه باید بزرگ‌تر از صفر باشد.");
      }
      if (!(taxExemptionMonthly >= 0)) {
        throw new Error("معافیت ماهانه نمی‌تواند منفی باشد.");
      }

      return updatePayrollSetting(targetYear, {
        minimumDailyWage,
        taxExemptionMonthly,
        taxBrackets: [
          { upTo: ceilings[0], rate: rates[0] },
          { upTo: ceilings[1], rate: rates[1] },
          { upTo: ceilings[2], rate: rates[2] },
          { upTo: null, rate: rates[3] },
        ],
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["payroll-setting", targetYear] });
      onOpenChange(false);
      toast({
        title: "نرخ‌های حقوق ذخیره شد",
        description: `نرخ‌های سال ${targetYear} برای محاسبهٔ فیش‌های جدید استفاده می‌شوند.`,
      });
    },
    onError: (err) => {
      toast({
        variant: "destructive",
        title: "ذخیرهٔ نرخ‌ها انجام نشد",
        description: err instanceof Error ? err.message : "خطای غیرمنتظره",
      });
    },
  });

  const isCustom = settingsQuery.data?.isCustom;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-black">
            <Scale className="size-5 text-primary" />
            نرخ‌های قانونی حقوق — سال {targetYear}
          </DialogTitle>
          <DialogDescription className="text-xs leading-6">
            این اعداد مبنای سقف بیمه و مالیات تصاعدی فیش‌های همین سال هستند. مقادیر
            به <b>ریال</b> وارد شوند. پس از تغییر، فیش‌های محاسبه‌شدهٔ قبلی خودکار
            بازمحاسبه نمی‌شوند.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-1 flex flex-col gap-4 text-xs">
          {isCustom === false && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] leading-5 text-amber-800 dark:text-amber-200">
              <Info className="mt-0.5 size-4 shrink-0" />
              <span>
                برای این سال هنوز نرخ رسمی ثبت نشده و سامانه از پیش‌فرض‌های داخلی
                استفاده می‌کند. پیش از صدور فیش، ارقام بخشنامهٔ همان سال را ثبت کنید.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 rounded-xl border border-border/60 bg-muted/40 p-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold text-foreground">
                حداقل دستمزد روزانه (ریال) *
              </label>
              <Input
                type="number"
                min={1}
                value={form.minimumDailyWage}
                onChange={(e) =>
                  setForm({ ...form, minimumDailyWage: e.target.value })
                }
                className="h-8.5 font-mono font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold text-foreground">
                معافیت ماهانهٔ مالیات (ریال) *
              </label>
              <Input
                type="number"
                min={0}
                value={form.taxExemptionMonthly}
                onChange={(e) =>
                  setForm({ ...form, taxExemptionMonthly: e.target.value })
                }
                className="h-8.5 font-mono font-bold"
              />
            </div>
          </div>

          <div className="rounded-xl border border-border/60 p-3.5">
            <div className="mb-3 flex items-center gap-2">
              <BadgePercent className="size-4 text-primary" />
              <span className="font-bold text-foreground">
                پله‌های مالیات تصاعدی (روی مبلغ مشمول پس از معافیت)
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              {[0, 1, 2].map((i) => (
                <div key={`c-${i}`}>
                  <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">
                    سقف پلهٔ {i + 1} (ریال)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    value={form.ceilings[i]}
                    onChange={(e) => {
                      const next = [...form.ceilings] as SettingsForm["ceilings"];
                      next[i] = e.target.value;
                      setForm({ ...form, ceilings: next });
                    }}
                    className="h-8.5 font-mono"
                  />
                </div>
              ))}
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">
                  بالاتر از پلهٔ ۳
                </label>
                <div className="flex h-8.5 items-center rounded-lg border border-dashed border-border bg-muted/50 px-2.5 text-[11px] text-muted-foreground">
                  بدون سقف
                </div>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={`r-${i}`}>
                  <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">
                    نرخ پلهٔ {i + 1} (٪)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={form.rates[i]}
                    onChange={(e) => {
                      const next = [...form.rates] as SettingsForm["rates"];
                      next[i] = e.target.value;
                      setForm({ ...form, rates: next });
                    }}
                    className="h-8.5 font-mono"
                  />
                </div>
              ))}
            </div>
          </div>

          {isCustom && (
            <Badge
              variant="outline"
              className="w-fit border-emerald-500/40 text-[10px] text-emerald-700 dark:text-emerald-300"
            >
              نرخ رسمی این سال ثبت شده است
            </Badge>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            انصراف
          </Button>
          <Button
            size="sm"
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending || settingsQuery.isLoading}
            className="bg-primary font-bold text-primary-foreground"
          >
            ذخیرهٔ نرخ‌ها
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
