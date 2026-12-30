"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgePercent,
  CalendarDays,
  CheckCircle2,
  Clock,
  Coins,
  Info,
  Plus,
  RotateCcw,
  Scale,
  ShieldCheck,
  Trash2,
} from "lucide-react";

import { getPayrollSetting, updatePayrollSetting } from "@/lib/api";
import { FALLBACK_PAYROLL_RATES } from "@/lib/payroll";
import type { PayrollSetting } from "@/lib/types";
import { toFa } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface TaxBracketRowForm {
  upTo: string;
  ratePercent: string;
}

interface SettingsForm {
  minimumDailyWage: string;
  housingAllowanceDefault: string;
  groceryAllowanceDefault: string;
  childAllowancePerChildDefault: string;
  maritalAllowanceDefault: string;
  seniorityAllowanceDefault: string;
  workerInsurancePercent: string;
  employerInsurancePercent: string;
  insuranceCeilingMultiplier: string;
  childAllowanceExemptFromInsurance: boolean;
  standardWorkingDaysPerMonth: string;
  monthlyWorkHours: string;
  dailyWorkHours: string;
  threshold:string;
  hourlyLimit:string;
  shifts:string;
  overtimePercent: string;
  holidayPercent: string;
  nightShiftPercent: string;
  annualLeaveEntitlementDays: string;
  taxExemptionMonthly: string;
  taminWorkshopCode: string;
  taminWorkshopName: string;
  brackets: TaxBracketRowForm[];
}

function roundClean(num: number, decimals = 4): string {
  if (!Number.isFinite(num)) return "0";
  return String(Number(num.toFixed(decimals)));
}

function buildFormFromData(data?: Partial<PayrollSetting> | null): SettingsForm {
  const src = { ...FALLBACK_PAYROLL_RATES, ...(data ?? {}) };
  const rawBrackets =
    src.taxBrackets && src.taxBrackets.length > 0
      ? src.taxBrackets
      : FALLBACK_PAYROLL_RATES.taxBrackets;

  return {
    minimumDailyWage: String(Math.round(src.minimumDailyWage)),
    housingAllowanceDefault: String(Math.round(src.housingAllowanceDefault)),
    groceryAllowanceDefault: String(Math.round(src.groceryAllowanceDefault)),
    childAllowancePerChildDefault: String(
      Math.round(src.childAllowancePerChildDefault),
    ),
    maritalAllowanceDefault: String(Math.round(src.maritalAllowanceDefault)),
    seniorityAllowanceDefault: String(
      Math.round(src.seniorityAllowanceDefault),
    ),
    workerInsurancePercent: roundClean((src.workerInsuranceRate ?? 0.07) * 100),
    employerInsurancePercent: roundClean(
      (src.employerInsuranceRate ?? 0.23) * 100,
    ),
    insuranceCeilingMultiplier: roundClean(src.insuranceCeilingMultiplier ?? 7),
    childAllowanceExemptFromInsurance:
      src.childAllowanceExemptFromInsurance ?? true,
    standardWorkingDaysPerMonth: roundClean(
      src.standardWorkingDaysPerMonth ?? 30,
    ),
    monthlyWorkHours: roundClean(src.monthlyWorkHours ?? 220),
    threshold:String(src.longTermLeaveThresholdDays??5),
    hourlyLimit:String(src.maxHourlyLeaveHoursPerDay??4),
    shifts:Array.isArray(src.shiftDefinitions)?src.shiftDefinitions.join("\n"):"",
    dailyWorkHours: roundClean(src.dailyWorkHours ?? 8),
    overtimePercent: roundClean((src.overtimeMultiplier ?? 1.4) * 100),
    holidayPercent: roundClean((src.holidayMultiplier ?? 1.4) * 100),
    nightShiftPercent: roundClean((src.nightShiftMultiplier ?? 0.35) * 100),
    annualLeaveEntitlementDays: roundClean(
      src.annualLeaveEntitlementDays ?? 30,
    ),
    taxExemptionMonthly: String(Math.round(src.taxExemptionMonthly)),
    taminWorkshopCode: (data?.taminWorkshopCode ?? "") || "",
    taminWorkshopName: (data?.taminWorkshopName ?? "") || "",
    brackets: rawBrackets.map((b, idx) => ({
      upTo:
        idx === rawBrackets.length - 1 || b.upTo === null
          ? ""
          : String(Math.round(b.upTo)),
      ratePercent: roundClean((b.rate ?? 0) * 100),
    })),
  };
}

function currentPersianYear(): number {
  const y = Number(
    new Intl.DateTimeFormat("en-US-u-ca-persian", { year: "numeric" })
      .format(new Date())
      .replace(/\D/g, ""),
  );
  return Number.isFinite(y) && y > 1300 ? y : 1405;
}

export interface PayrollLawsEditorProps {
  /** سال اولیه؛ کاربر می‌تواند سال را هم عوض کند. */
  initialYear?: number | null;
  /** آیا کاربر اجازه ذخیره دارد (ADMIN / مدیر کل / hr:manage / hr:payroll). */
  canEdit?: boolean;
  /** وقتی داخل دیالوگ است با ذخیره بسته شود. */
  onSaved?: () => void;
  onCancel?: () => void;
}

export function PayrollLawsEditor({
  initialYear,
  canEdit = true,
  onSaved,
  onCancel,
}: PayrollLawsEditorProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const defaultYear = initialYear && initialYear > 1300 ? initialYear : currentPersianYear();
  const [userSelectedYear, setUserSelectedYear] = React.useState<number | null>(null);
  const selectedYear = userSelectedYear ?? defaultYear;
  const setSelectedYear = (y: number) => setUserSelectedYear(y);

  const settingsQuery = useQuery({
    queryKey: ["payroll-setting", selectedYear],
    queryFn: () => getPayrollSetting(selectedYear),
    staleTime: 30_000,
  });

  const dataKey = `${selectedYear}-${settingsQuery.dataUpdatedAt}-${settingsQuery.isFetched}`;
  const [draft, setDraft] = React.useState<{ key: string; form: SettingsForm } | null>(null);
  const form = React.useMemo(
    () => (draft?.key === dataKey ? draft.form : buildFormFromData(settingsQuery.data ?? null)),
    [draft, dataKey, settingsQuery.data],
  );
  const setForm = React.useCallback(
    (updater: SettingsForm | ((prev: SettingsForm) => SettingsForm)) => {
      setDraft((prev) => {
        const base =
          prev?.key === dataKey
            ? prev.form
            : buildFormFromData(settingsQuery.data ?? null);
        const next = typeof updater === "function" ? updater(base) : updater;
        return { key: dataKey, form: next };
      });
    },
    [dataKey, settingsQuery.data],
  );

  const saveMutation = useMutation({
    mutationFn: () => {
      const minimumDailyWage = Number(form.minimumDailyWage);
      if (!Number.isFinite(minimumDailyWage) || minimumDailyWage <= 0) {
        throw new Error("حداقل دستمزد روزانه باید بزرگ‌تر از صفر باشد.");
      }

      const workerRate = Number(form.workerInsurancePercent) / 100;
      const employerRate = Number(form.employerInsurancePercent) / 100;
      if (
        !Number.isFinite(workerRate) ||
        workerRate < 0 ||
        workerRate > 1 ||
        !Number.isFinite(employerRate) ||
        employerRate < 0 ||
        employerRate > 1
      ) {
        throw new Error(
          "درصد بیمه سهم کارمند و کارفرما باید بین ۰ تا ۱۰۰ درصد باشد.",
        );
      }

      const ceilingMult = Number(form.insuranceCeilingMultiplier);
      if (!Number.isFinite(ceilingMult) || ceilingMult < 0 || ceilingMult > 100) {
        throw new Error("ضریب سقف بیمه باید بین ۰ تا ۱۰۰ باشد (۰ یعنی بدون سقف).");
      }

      const standardDays = Number(form.standardWorkingDaysPerMonth);
      if (!Number.isFinite(standardDays) || standardDays < 1 || standardDays > 31) {
        throw new Error("تعداد روز مبنای ماه باید بین ۱ تا ۳۱ روز باشد.");
      }

      const monthlyHours = Number(form.monthlyWorkHours);
      if (!Number.isFinite(monthlyHours) || monthlyHours < 1 || monthlyHours > 744) {
        throw new Error("ساعات کار موظفی ماهانه معتبر نیست.");
      }

      const dailyHours = Number(form.dailyWorkHours);
      if (!Number.isFinite(dailyHours) || dailyHours < 1 || dailyHours > 24) {
        throw new Error("ساعات کار روزانه باید بین ۱ تا ۲۴ ساعت باشد.");
      }

      const overtimeMult = Number(form.overtimePercent) / 100;
      const holidayMult = Number(form.holidayPercent) / 100;
      const nightShiftMult = Number(form.nightShiftPercent) / 100;
      if (
        !Number.isFinite(overtimeMult) ||
        overtimeMult < 0 ||
        !Number.isFinite(holidayMult) ||
        holidayMult < 0 ||
        !Number.isFinite(nightShiftMult) ||
        nightShiftMult < 0
      ) {
        throw new Error("ضرایب اضافه‌کاری، تعطیل‌کاری و شب‌کاری نمی‌توانند منفی باشند.");
      }

      const leaveEntitlement = Number(form.annualLeaveEntitlementDays);
      if (
        !Number.isFinite(leaveEntitlement) ||
        leaveEntitlement < 0 ||
        leaveEntitlement > 366
      ) {
        throw new Error("سهمیه مرخصی سالانه باید بین ۰ تا ۳۶۶ روز باشد.");
      }

      const taxExemptionMonthly = Number(form.taxExemptionMonthly);
      if (!Number.isFinite(taxExemptionMonthly) || taxExemptionMonthly < 0) {
        throw new Error("معافیت مالیاتی ماهانه نمی‌تواند منفی باشد.");
      }

      if (form.brackets.length === 0) {
        throw new Error("حداقل یک پله مالیاتی لازم است.");
      }

      let prevCeiling = 0;
      const taxBrackets = form.brackets.map((b, idx) => {
        const isLast = idx === form.brackets.length - 1;
        const rate = Number(b.ratePercent) / 100;
        if (!Number.isFinite(rate) || rate < 0 || rate > 1) {
          throw new Error(`نرخ پلهٔ ${idx + 1} مالیات باید بین ۰ تا ۱۰۰ درصد باشد.`);
        }
        if (isLast) {
          return { upTo: null, rate };
        }
        const upTo = Number(b.upTo);
        if (!Number.isFinite(upTo) || upTo <= prevCeiling) {
          throw new Error(
            `سقف پله‌های مالیات باید صعودی و بزرگ‌تر از پلهٔ قبلی باشد (خطا در پلهٔ ${idx + 1}).`,
          );
        }
        prevCeiling = upTo;
        return { upTo, rate };
      });

      const workshopCodeClean = form.taminWorkshopCode.replace(/\D/g, "");
      if (
        form.taminWorkshopCode.trim().length > 0 &&
        (workshopCodeClean.length !== 10 || workshopCodeClean === "0000000000")
      ) {
        throw new Error("کد کارگاه تأمین اجتماعی باید دقیقاً ۱۰ رقم معتبر باشد.");
      }

      return updatePayrollSetting(selectedYear, {
        minimumDailyWage,
        housingAllowanceDefault: Math.max(
          0,
          Number(form.housingAllowanceDefault) || 0,
        ),
        groceryAllowanceDefault: Math.max(
          0,
          Number(form.groceryAllowanceDefault) || 0,
        ),
        childAllowancePerChildDefault: Math.max(
          0,
          Number(form.childAllowancePerChildDefault) || 0,
        ),
        maritalAllowanceDefault: Math.max(
          0,
          Number(form.maritalAllowanceDefault) || 0,
        ),
        seniorityAllowanceDefault: Math.max(
          0,
          Number(form.seniorityAllowanceDefault) || 0,
        ),
        workerInsuranceRate: workerRate,
        employerInsuranceRate: employerRate,
        insuranceCeilingMultiplier: ceilingMult,
        childAllowanceExemptFromInsurance:
          form.childAllowanceExemptFromInsurance,
        standardWorkingDaysPerMonth: standardDays,
        monthlyWorkHours: monthlyHours,
        dailyWorkHours: dailyHours,
        longTermLeaveThresholdDays:Number(form.threshold),
        maxHourlyLeaveHoursPerDay:Number(form.hourlyLimit),
        ...(form.shifts!==buildFormFromData(settingsQuery.data).shifts?{shiftDefinitions: form.shifts.split("\n").map(s=>s.trim()).filter(Boolean)}:{}),
        overtimeMultiplier: overtimeMult,
        holidayMultiplier: holidayMult,
        nightShiftMultiplier: nightShiftMult,
        annualLeaveEntitlementDays: leaveEntitlement,
        taxExemptionMonthly,
        taxBrackets,
        taminWorkshopCode: workshopCodeClean,
        taminWorkshopName: form.taminWorkshopName.trim(),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["payroll-setting"] });
      queryClient.invalidateQueries({ queryKey: ["leave-balance"] });
      queryClient.invalidateQueries({ queryKey: ["cardex-balance"] });
      queryClient.invalidateQueries({ queryKey: ["profile-leave-balance"] });
      toast({
        title: "قوانین و ضرایب حقوق و دستمزد ذخیره شد",
        description: `کلیه احکام، درصدها و قوانین سال ${toFa(selectedYear)} با موفقیت به‌روزرسانی گردید.`,
      });
      onSaved?.();
    },
    onError: (err) => {
      toast({
        variant: "destructive",
        title: "ذخیرهٔ قوانین انجام نشد",
        description: err instanceof Error ? err.message : "خطای غیرمنتظره",
      });
    },
  });

  const isCustom = settingsQuery.data?.isCustom;
  const yearOptions = [1403, 1404, 1405, 1406, 1407, 1408];
  if (!yearOptions.includes(selectedYear)) {
    yearOptions.push(selectedYear);
    yearOptions.sort((a, b) => a - b);
  }

  const addBracket = () => {
    setForm((prev) => {
      const next = [...prev.brackets];
      const lastIdx = next.length - 1;
      const prevCeiling =
        lastIdx > 0 ? Number(next[lastIdx - 1].upTo) || 25000000 : 0;
      const suggested = prevCeiling + 25000000;
      if (lastIdx >= 0) {
        next[lastIdx] = { ...next[lastIdx], upTo: String(suggested) };
      }
      next.push({ upTo: "", ratePercent: "30" });
      return { ...prev, brackets: next };
    });
  };

  const removeBracket = (idx: number) => {
    setForm((prev) => {
      if (prev.brackets.length <= 1) return prev;
      const next = prev.brackets.filter((_, i) => i !== idx);
      next[next.length - 1] = { ...next[next.length - 1], upTo: "" };
      return { ...prev, brackets: next };
    });
  };

  return (
    <Card className="p-4 sm:p-5 border-border/80 shadow-xs space-y-4 text-xs">
      {/* هدر و انتخاب سال */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
        <div className="flex items-start gap-2.5">
          <div className="rounded-xl bg-primary/10 p-2 text-primary">
            <Scale className="size-5" />
          </div>
          <div>
            <h2 className="text-sm font-black text-foreground flex items-center gap-2 flex-wrap">
              <span>قوانین، درصدها و ضرایب حقوق، دستمزد، بیمه و مرخصی</span>
              {isCustom ? (
                <Badge
                  variant="outline"
                  className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-300"
                >
                  سفارشی‌شده برای سال {toFa(selectedYear)}
                </Badge>
              ) : (
                <Badge variant="secondary" className="text-[10px]">
                  پیش‌فرض سیستم ({toFa(selectedYear)})
                </Badge>
              )}
            </h2>
            <p className="text-[11px] text-muted-foreground mt-0.5 leading-5">
              تمامی درصدها (از جمله ۲۳٪ بیمه کارفرما، ۷٪ بیمه کارمند، ضرایب اضافه‌کاری و مالیات)، مبالغ پایهٔ احکام و سهمیه مرخصی سالانه برای ادمین و مدیر کل قابل ویرایش است.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="font-bold text-muted-foreground whitespace-nowrap">
            سال شمسی:
          </label>
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="h-8.5 rounded-lg border border-input bg-background px-3 text-xs font-bold font-mono focus:outline-none focus:ring-1 focus:ring-primary"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {toFa(y)}
              </option>
            ))}
          </select>

          {canEdit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setForm(buildFormFromData(null))}
              className="h-8.5 text-[11px] gap-1"
              title="بازگردانی مقادیر فرم به پیش‌فرض استاندارد قانون کار"
            >
              <RotateCcw className="size-3.5" />
              پیش‌فرض قانون کار
            </Button>
          )}
        </div>
      </div>

      {isCustom === false && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] leading-5 text-amber-800 dark:text-amber-200">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            برای سال {toFa(selectedYear)} هنوز تنظیمات اختصاصی ذخیره نشده و سامانه از مقادیر پیش‌فرض استفاده می‌کند. در صورت تغییر هر کدام از درصدها یا مبالغ زیر، دکمهٔ «ذخیره قوانین» را بزنید.
          </span>
        </div>
      )}

      {/* بخش ۱: قوانین و درصدهای بیمه تأمین اجتماعی */}
      <div className="rounded-xl border border-blue-500/25 bg-blue-500/[0.03] p-3.5 space-y-3">
        <div className="flex items-center gap-2 font-bold text-foreground">
          <ShieldCheck className="size-4 text-blue-600" />
          <span>۱. قوانین و درصدهای بیمه تأمین اجتماعی (سهم کارفرما، کارمند و سقف بیمه)</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="mb-1 block font-bold text-foreground">
              حق بیمه سهم کارفرما (٪) *
            </label>
            <Input
              type="number"
              min={0}
              max={100}
              step={0.1}
              disabled={!canEdit}
              value={form.employerInsurancePercent}
              onChange={(e) =>
                setForm({ ...form, employerInsurancePercent: e.target.value })
              }
              className="h-8.5 font-mono font-bold"
            />
            <span className="text-[10px] text-muted-foreground mt-0.5 block">
              پیش‌فرض ۲۳٪ (۲۰٪ عادی + ۳٪ بیکاری؛ یا ۲۰٪/۰٪ معافیت کارگاهی)
            </span>
          </div>

          <div>
            <label className="mb-1 block font-bold text-foreground">
              حق بیمه سهم کارمند / کارگر (٪) *
            </label>
            <Input
              type="number"
              min={0}
              max={100}
              step={0.1}
              disabled={!canEdit}
              value={form.workerInsurancePercent}
              onChange={(e) =>
                setForm({ ...form, workerInsurancePercent: e.target.value })
              }
              className="h-8.5 font-mono font-bold"
            />
            <span className="text-[10px] text-muted-foreground mt-0.5 block">
              پیش‌فرض قانون تأمین اجتماعی: ۷٪
            </span>
          </div>

          <div>
            <label className="mb-1 block font-bold text-foreground">
              ضریب سقف دستمزد مشمول بیمه
            </label>
            <Input
              type="number"
              min={0}
              max={100}
              step={0.5}
              disabled={!canEdit}
              value={form.insuranceCeilingMultiplier}
              onChange={(e) =>
                setForm({ ...form, insuranceCeilingMultiplier: e.target.value })
              }
              className="h-8.5 font-mono font-bold"
            />
            <span className="text-[10px] text-muted-foreground mt-0.5 block">
              پیش‌فرض ۷ برابر حداقل دستمزد (۰ = بدون سقف)
            </span>
          </div>

          <div className="flex flex-col justify-between rounded-lg border border-border/70 bg-card p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-foreground text-[11px]">
                معافیت حق اولاد از بیمه
              </span>
              <Switch
                disabled={!canEdit}
                checked={form.childAllowanceExemptFromInsurance}
                onCheckedChange={(checked) =>
                  setForm({
                    ...form,
                    childAllowanceExemptFromInsurance: checked,
                  })
                }
              />
            </div>
            <span className="text-[10px] text-muted-foreground mt-1">
              طبق ماده ۸۶ تأمین اجتماعی، کمک‌هزینه اولاد از کسر بیمه معاف است.
            </span>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block font-bold text-foreground">
              کد کارگاه تأمین اجتماعی (۱۰ رقمی)
            </label>
            <Input
              type="text"
              maxLength={10}
              dir="ltr"
              disabled={!canEdit}
              placeholder="مثلاً 0123456789"
              value={form.taminWorkshopCode}
              onChange={(e) =>
                setForm({ ...form, taminWorkshopCode: e.target.value.replace(/\D/g, "") })
              }
              className="h-8.5 font-mono font-bold text-left"
            />
            <span className="text-[10px] text-muted-foreground mt-0.5 block">
              الزامی برای صدور فایل دیسکت بیمه (DSKKAR00)
            </span>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block font-bold text-foreground">
              نام کارگاه در دیسکت بیمه
            </label>
            <Input
              type="text"
              maxLength={120}
              disabled={!canEdit}
              placeholder="نام رسمی کارگاه یا شرکت..."
              value={form.taminWorkshopName}
              onChange={(e) =>
                setForm({ ...form, taminWorkshopName: e.target.value })
              }
              className="h-8.5"
            />
          </div>
        </div>
      </div>

      {/* بخش ۲: ساعات کار، ضرایب اضافه‌کاری، تعطیل‌کاری، شب‌کاری و سهمیه مرخصی */}
      <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.03] p-3.5 space-y-3">
        <div className="flex items-center gap-2 font-bold text-foreground">
          <Clock className="size-4 text-amber-600" />
          <span>۲. ضرایب اضافه‌کاری، تعطیل‌کاری، شب‌کاری، ساعات کار و سهمیه مرخصی</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="mb-1 block font-bold text-foreground">
              ضریب نرخ ساعت اضافه‌کاری (٪)
            </label>
            <Input
              type="number"
              min={0}
              max={1000}
              step={1}
              disabled={!canEdit}
              value={form.overtimePercent}
              onChange={(e) =>
                setForm({ ...form, overtimePercent: e.target.value })
              }
              className="h-8.5 font-mono font-bold"
            />
            <span className="text-[10px] text-muted-foreground mt-0.5 block">
              پیش‌فرض ۱۴۰٪ مزد ساعتی (۴۰٪ فوق‌العاده)
            </span>
          </div>

          <div>
            <label className="mb-1 block font-bold text-foreground">
              ضریب تعطیل‌کاری / جمعه‌کاری (٪)
            </label>
            <Input
              type="number"
              min={0}
              max={1000}
              step={1}
              disabled={!canEdit}
              value={form.holidayPercent}
              onChange={(e) =>
                setForm({ ...form, holidayPercent: e.target.value })
              }
              className="h-8.5 font-mono font-bold"
            />
            <span className="text-[10px] text-muted-foreground mt-0.5 block">
              پیش‌فرض ۱۴۰٪ مزد ساعتی پایه
            </span>
          </div>

          <div>
            <label className="mb-1 block font-bold text-foreground">
              فوق‌العاده شب‌کاری / نوبت‌کاری (٪)
            </label>
            <Input
              type="number"
              min={0}
              max={1000}
              step={1}
              disabled={!canEdit}
              value={form.nightShiftPercent}
              onChange={(e) =>
                setForm({ ...form, nightShiftPercent: e.target.value })
              }
              className="h-8.5 font-mono font-bold"
            />
            <span className="text-[10px] text-muted-foreground mt-0.5 block">
              پیش‌فرض ۳۵٪ به ازای هر ساعت شب‌کاری
            </span>
          </div>

          <div>
            <label className="mb-1 block font-bold text-foreground">
              سهمیه مرخصی استحقاقی سالانه (روز)
            </label>
            <Input
              type="number"
              min={0}
              max={366}
              step={0.5}
              disabled={!canEdit}
              value={form.annualLeaveEntitlementDays}
              onChange={(e) =>
                setForm({ ...form, annualLeaveEntitlementDays: e.target.value })
              }
              className="h-8.5 font-mono font-bold"
            />
            <span className="text-[10px] text-muted-foreground mt-0.5 block">
              پیش‌فرض ۳۰ روز در سال (۲.۵ روز در ماه)
            </span>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-foreground">
              روزهای مبنای ماه حقوقی
            </label>
            <Input
              type="number"
              min={1}
              max={31}
              step={1}
              disabled={!canEdit}
              value={form.standardWorkingDaysPerMonth}
              onChange={(e) =>
                setForm({
                  ...form,
                  standardWorkingDaysPerMonth: e.target.value,
                })
              }
              className="h-8.5 font-mono"
            />
            <span className="text-[10px] text-muted-foreground mt-0.5 block">
              پیش‌فرض ۳۰ روز
            </span>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-foreground">
              ساعات کار موظفی ماهانه
            </label>
            <Input
              type="number"
              min={1}
              max={744}
              step={1}
              disabled={!canEdit}
              value={form.monthlyWorkHours}
              onChange={(e) =>
                setForm({ ...form, monthlyWorkHours: e.target.value })
              }
              className="h-8.5 font-mono"
            />
            <span className="text-[10px] text-muted-foreground mt-0.5 block">
              مبنای مزد ساعتی و کسر کار (پیش‌فرض ۲۲۰ ساعت)
            </span>
          </div>

          <label>حد مرخصی بلندمدت (روز)<Input type="number" min={1} max={90} disabled={!canEdit} value={form.threshold} onChange={e=>setForm({...form,threshold:e.target.value})}/></label>
          <label>سقف مرخصی ساعتی روزانه<Input type="number" min={1} max={12} disabled={!canEdit} value={form.hourlyLimit} onChange={e=>setForm({...form,hourlyLimit:e.target.value})}/></label>
          <label>شیفت‌ها (هر خط یک شیفت)<textarea className="block w-full border bg-background" disabled={!canEdit} value={form.shifts} onChange={e=>setForm({...form,shifts:e.target.value})}/></label>
          <div>
            <label className="mb-1 block font-semibold text-foreground">
              ساعات کار موظفی روزانه
            </label>
            <Input
              type="number"
              min={1}
              max={24}
              step={0.01}
              disabled={!canEdit}
              value={form.dailyWorkHours}
              onChange={(e) =>
                setForm({ ...form, dailyWorkHours: e.target.value })
              }
              className="h-8.5 font-mono"
            />
            <span className="text-[10px] text-muted-foreground mt-0.5 block">
              مبنای تبدیل مرخصی ساعتی به روز (پیش‌فرض ۸ ساعت)
            </span>
          </div>
        </div>
      </div>

      {/* بخش ۳: ارقام پایه و مزایای مصوب احکام کارگزینی */}
      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.03] p-3.5 space-y-3">
        <div className="flex items-center gap-2 font-bold text-foreground">
          <Coins className="size-4 text-emerald-600" />
          <span>۳. ارقام پایه مصوب احکام کارگزینی (ریال — مبنای سقف بیمه و پیش‌فرض صدور حکم)</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="mb-1 block font-bold text-foreground">
              حداقل دستمزد روزانه مصوب (ریال) *
            </label>
            <Input
              type="number"
              min={1}
              disabled={!canEdit}
              value={form.minimumDailyWage}
              onChange={(e) =>
                setForm({ ...form, minimumDailyWage: e.target.value })
              }
              className="h-8.5 font-mono font-bold"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-foreground">
              حق مسکن مصوب ماهانه (ریال)
            </label>
            <Input
              type="number"
              min={0}
              disabled={!canEdit}
              value={form.housingAllowanceDefault}
              onChange={(e) =>
                setForm({ ...form, housingAllowanceDefault: e.target.value })
              }
              className="h-8.5 font-mono"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-foreground">
              بن خواربار و اقلام مصرفی ماهانه (ریال)
            </label>
            <Input
              type="number"
              min={0}
              disabled={!canEdit}
              value={form.groceryAllowanceDefault}
              onChange={(e) =>
                setForm({ ...form, groceryAllowanceDefault: e.target.value })
              }
              className="h-8.5 font-mono"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-foreground">
              حق اولاد ماهانه به ازای هر فرزند (ریال)
            </label>
            <Input
              type="number"
              min={0}
              disabled={!canEdit}
              value={form.childAllowancePerChildDefault}
              onChange={(e) =>
                setForm({
                  ...form,
                  childAllowancePerChildDefault: e.target.value,
                })
              }
              className="h-8.5 font-mono"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-foreground">
              حق عائله‌مندی / تأهل ماهانه (ریال)
            </label>
            <Input
              type="number"
              min={0}
              disabled={!canEdit}
              value={form.maritalAllowanceDefault}
              onChange={(e) =>
                setForm({ ...form, maritalAllowanceDefault: e.target.value })
              }
              className="h-8.5 font-mono"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-foreground">
              پایه سنوات ماهانه مصوب (ریال)
            </label>
            <Input
              type="number"
              min={0}
              disabled={!canEdit}
              value={form.seniorityAllowanceDefault}
              onChange={(e) =>
                setForm({ ...form, seniorityAllowanceDefault: e.target.value })
              }
              className="h-8.5 font-mono"
            />
          </div>
        </div>
      </div>

      {/* بخش ۴: معافیت و پله‌های مالیات بر درآمد حقوق */}
      <div className="rounded-xl border border-border/80 bg-muted/20 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-foreground">
            <BadgePercent className="size-4 text-primary" />
            <span>۴. معافیت ماهانه و پله‌های مالیات تصاعدی حقوق</span>
          </div>

          {canEdit && form.brackets.length < 10 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addBracket}
              className="h-7.5 text-[11px] gap-1 font-bold"
            >
              <Plus className="size-3.5" />
              افزودن پله مالیاتی
            </Button>
          )}
        </div>

        <div className="max-w-sm">
          <label className="mb-1 block font-bold text-foreground">
            سقف معافیت ماهانهٔ مالیات حقوق (ریال) *
          </label>
          <Input
            type="number"
            min={0}
            disabled={!canEdit}
            value={form.taxExemptionMonthly}
            onChange={(e) =>
              setForm({ ...form, taxExemptionMonthly: e.target.value })
            }
            className="h-8.5 font-mono font-bold"
          />
        </div>

        <div className="space-y-2">
          {form.brackets.map((b, idx) => {
            const isLast = idx === form.brackets.length - 1;
            return (
              <div
                key={`bracket-${idx}`}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end rounded-lg border border-border/60 bg-card p-2.5"
              >
                <div className="sm:col-span-2 font-bold text-muted-foreground flex items-center h-8.5">
                  پلهٔ {toFa(idx + 1)}
                </div>

                <div className="sm:col-span-5">
                  <label className="mb-1 block text-[10px] font-semibold text-muted-foreground">
                    {isLast
                      ? "سقف پلهٔ آخر (مازاد بر پلهٔ قبل)"
                      : "سقف مازاد بر معافیت تا (ریال)"}
                  </label>
                  {isLast ? (
                    <div className="flex h-8.5 items-center rounded-lg border border-dashed border-border bg-muted/50 px-2.5 text-[11px] text-muted-foreground">
                      بدون سقف (تا بی‌نهایت)
                    </div>
                  ) : (
                    <Input
                      type="number"
                      min={1}
                      disabled={!canEdit}
                      value={b.upTo}
                      onChange={(e) => {
                        const next = [...form.brackets];
                        next[idx] = { ...next[idx], upTo: e.target.value };
                        setForm({ ...form, brackets: next });
                      }}
                      className="h-8.5 font-mono"
                    />
                  )}
                </div>

                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[10px] font-semibold text-muted-foreground">
                    نرخ مالیات این پله (٪)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    disabled={!canEdit}
                    value={b.ratePercent}
                    onChange={(e) => {
                      const next = [...form.brackets];
                      next[idx] = { ...next[idx], ratePercent: e.target.value };
                      setForm({ ...form, brackets: next });
                    }}
                    className="h-8.5 font-mono font-bold"
                  />
                </div>

                <div className="sm:col-span-1 flex justify-end">
                  {canEdit && form.brackets.length > 1 && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() => removeBracket(idx)}
                      className="size-8 text-muted-foreground hover:text-destructive"
                      title="حذف این پله"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* فوتر ذخیره */}
      {canEdit && (
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
          {onCancel && (
            <Button variant="outline" size="sm" onClick={onCancel}>
              انصراف
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending || settingsQuery.isLoading}
            className="bg-primary font-bold text-primary-foreground gap-1.5 px-5"
          >
            <CheckCircle2 className="size-4" />
            {saveMutation.isPending
              ? "در حال ذخیره..."
              : `ذخیره قوانین و ضرایب سال ${toFa(selectedYear)}`}
          </Button>
        </div>
      )}
    </Card>
  );
}

interface PayrollSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** سال شمسیِ دورهٔ انتخاب‌شده؛ اگر نباشد سال جاری. */
  year?: number | null;
}

export function PayrollSettingsDialog({
  open,
  onOpenChange,
  year,
}: PayrollSettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-[92vh] overflow-y-auto p-5">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-black">
            <CalendarDays className="size-5 text-primary" />
            تنظیمات جامع قوانین، ضرایب و احکام حقوق و دستمزد
          </DialogTitle>
          <DialogDescription className="text-xs leading-6">
            کلیه درصدهای بیمه (سهم کارفرما و کارمند)، ضرایب اضافه‌کاری/تعطیل‌کاری/شب‌کاری، ساعات کار، سهمیه مرخصی، ارقام مصوب احکام و پله‌های مالیاتی قابل ویرایش است. پس از ذخیره، محاسبات فیش‌ها و احکام جدید بر اساس همین قوانین انجام می‌شود.
          </DialogDescription>
        </DialogHeader>

        <PayrollLawsEditor
          initialYear={year}
          canEdit={true}
          onSaved={() => onOpenChange(false)}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
