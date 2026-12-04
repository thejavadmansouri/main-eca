"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calculator,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  FileCheck2,
  HardHat,
  Percent,
  Receipt,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  User,
  Zap,
} from "lucide-react";
import { updatePayrollSlip, getPayrollSetting } from "@/lib/api";
import type { PayrollSlipRow } from "@/lib/types";
import { FALLBACK_PAYROLL_RATES, computeIncomeTax } from "@/lib/payroll";
import { money, toFa } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface EditSlipDialogProps {
  slip: PayrollSlipRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  periodYear?: number;
}

export function EditSlipDialog({
  slip,
  open,
  onOpenChange,
  periodYear = 1405,
}: EditSlipDialogProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [workingDays, setWorkingDays] = React.useState<number>(30);
  const [overtimeHours, setOvertimeHours] = React.useState<number>(0);
  const [holidayHours, setHolidayHours] = React.useState<number>(0);
  const [nightShiftHours, setNightShiftHours] = React.useState<number>(0);
  const [bonusAndPerks, setBonusAndPerks] = React.useState<number>(0);
  const [missionAllowance, setMissionAllowance] = React.useState<number>(0);
  const [delayHours, setDelayHours] = React.useState<number>(0);
  const [leaveDays, setLeaveDays] = React.useState<number>(0);
  const [absenceDays, setAbsenceDays] = React.useState<number>(0);
  const [loanDeductions, setLoanDeductions] = React.useState<number>(0);
  const [otherDeductions, setOtherDeductions] = React.useState<number>(0);
  const [slipStatus, setSlipStatus] = React.useState<string>("CONFIRMED");
  const [paymentReference, setPaymentReference] = React.useState<string>("");

  React.useEffect(() => {
    if (slip) {
      setWorkingDays(slip.workingDays ?? 30);
      setOvertimeHours(slip.overtimeHours ?? 0);
      setHolidayHours(0);
      setNightShiftHours(0);
      setBonusAndPerks(slip.bonusAndPerks ?? 0);
      setMissionAllowance(0);
      setDelayHours(slip.delayHours ?? 0);
      setLeaveDays(slip.leaveDays ?? 0);
      setAbsenceDays(slip.absenceDays ?? 0);
      setLoanDeductions(slip.loanDeductions ?? 0);
      setOtherDeductions(slip.otherDeductions ?? 0);
      setSlipStatus(slip.status ?? "CONFIRMED");
      setPaymentReference(slip.paymentReference ?? "");
    }
  }, [slip, open]);

  const emp = slip?.employee;

  // نرخ‌های قانونی همان سال دوره (از سرور؛ در نبود پاسخ، پیش‌فرض مشترک).
  const ratesQuery = useQuery({
    queryKey: ["payroll-setting", periodYear],
    queryFn: () => getPayrollSetting(periodYear),
    enabled: open,
    staleTime: 5 * 60_000,
  });
  const rates = ratesQuery.data ?? FALLBACK_PAYROLL_RATES;

  // روزهای پرداخت‌شده: غیبت از کارکرد کسر می‌شود (هم‌سو با سرور).
  const payableDays = Math.max(0, workingDays - absenceDays);

  // مبنای محاسبه: دستمزد روزانهٔ حکم فعال، وگرنه استخراج از فیش جاری
  const baseDaily = React.useMemo(() => {
    const contract = slip?.employee?.contracts?.[0];
    if (contract) {
      if (contract.baseDailySalary > 0) return contract.baseDailySalary;
      if (contract.baseMonthlySalary > 0) return contract.baseMonthlySalary / 30;
    }
    if (!slip) return rates.minimumDailyWage;
    // فیش قبلی ممکن است کسورات کارکرد داشته باشد؛ همان‌ها را برمی‌گردانیم.
    const storedDays = Math.max(1, slip.workingDays - (slip.absenceDays ?? 0));
    return slip.baseSalaryEarned / storedDays;
  }, [slip, rates.minimumDailyWage]);

  const baseSalaryEarned = Math.round(baseDaily * payableDays);

  // نرخ ساعتی پایه بر اساس ۲۲۰ ساعت کارکرد ماهانه (از دستمزد روزانه)
  const hourlyBaseRate = React.useMemo(() => {
    return (baseDaily * 30) / 220;
  }, [baseDaily]);

  // اضافه‌کاری ۱۴۰٪
  const overtimePay = Math.round(overtimeHours * (hourlyBaseRate * 1.4));
  // تعطیل‌کاری / جمعه‌کاری ۱۴۰٪
  const holidayPay = Math.round(holidayHours * (hourlyBaseRate * 1.4));
  // نوبت‌کاری و شب‌کاری ۳۵٪
  const nightShiftPay = Math.round(nightShiftHours * (hourlyBaseRate * 0.35));

  // مزایای رفاهی به نسبت کارکرد
  const prorateRatio = Math.min(payableDays / 30, 1.0);
  const housingAllowance = Math.round((slip?.housingAllowance || 12000000) * prorateRatio);
  const groceryAllowance = Math.round((slip?.groceryAllowance || 18000000) * prorateRatio);
  const childAllowance = Math.round((slip?.childAllowance || 0) * prorateRatio);
  const maritalAllowance = Math.round((slip?.maritalAllowance || 0) * prorateRatio);

  // جمع کل پاداش و کارانه
  const totalBonusAndPerks =
    bonusAndPerks + holidayPay + nightShiftPay + missionAllowance;

  // جمع ناخالص
  const liveTotalGross =
    baseSalaryEarned +
    housingAllowance +
    groceryAllowance +
    childAllowance +
    maritalAllowance +
    overtimePay +
    totalBonusAndPerks;

  // پایه مشمول بیمه تأمین اجتماعی (حق اولاد ماده ۸۶ قانون تأمین اجتماعی معاف است)
  const rawInsurable =
    baseSalaryEarned +
    housingAllowance +
    groceryAllowance +
    maritalAllowance +
    overtimePay +
    totalBonusAndPerks;

  // سقف بیمه تأمین اجتماعی: ۷ برابر حداقل دستمزد روزانهٔ قانونی
  const maxInsurableCeiling = rates.minimumDailyWage * 7 * 30;
  const liveInsurableEarnings = Math.min(rawInsurable, maxInsurableCeiling);

  // حق بیمه ۷٪ سهم کارگر و ۲۳٪ سهم کارفرما (۲۰٪ عادی + ۳٪ بیمه بیکاری)
  const liveWorkerInsurance = Math.round(liveInsurableEarnings * 0.07);
  const liveEmployerInsurance = Math.round(liveInsurableEarnings * 0.23);

  // مالیات تصاعدی با معافیت ماهانهٔ همان سال
  const taxableEarnings = Math.max(
    0,
    liveTotalGross - liveWorkerInsurance - rates.taxExemptionMonthly,
  );
  const liveIncomeTax = computeIncomeTax(taxableEarnings, rates.taxBrackets);

  // جمع کل کسورات
  const liveTotalDeductions =
    liveWorkerInsurance + liveIncomeTax + loanDeductions + otherDeductions;

  // خالص پرداختی و هزینه کارفرما
  const liveNetPayable = Math.max(0, liveTotalGross - liveTotalDeductions);
  const liveEmployerTotalCost = liveTotalGross + liveEmployerInsurance;

  const mutation = useMutation({
    mutationFn: () => {
      if (!slip) throw new Error("فیش حقوقی انتخاب نشده است");
      return updatePayrollSlip(slip.id, {
        workingDays,
        overtimeHours,
        holidayHours,
        nightShiftHours,
        bonusAndPerks: totalBonusAndPerks,
        missionAllowance,
        delayHours,
        leaveDays,
        absenceDays,
        loanDeductions,
        otherDeductions,
        status: slipStatus,
        paymentReference,
      });
    },
    onSuccess: () => {
      toast({
        title: "فیش حقوقی با موفقیت به‌روزرسانی شد",
        description: `خالص پرداختی ${money(liveNetPayable)} ریال مجدداً محاسبه و اعمال گردید.`,
      });
      queryClient.invalidateQueries({ queryKey: ["payroll-slips"] });
      queryClient.invalidateQueries({ queryKey: ["payroll-periods"] });
      onOpenChange(false);
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ویرایش فیش حقوقی",
        description: err?.message || "خطایی رخ داده است.",
        variant: "destructive",
      });
    },
  });

  if (!slip || !emp) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-5 font-sans">
        <DialogHeader className="border-b pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-primary/10 text-primary">
                <Receipt className="size-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-black">
                  تنظیم و بازبینی جزئیات فیش حقوقی (سال {toFa(periodYear)})
                </DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  کنترل کامل اقلام دستمزد، کارکرد، مزایا و مصوبات تأمین اجتماعی برای{" "}
                  <strong className="text-foreground">
                    {emp.firstName} {emp.lastName}
                  </strong>{" "}
                  (کد: <span className="font-mono">{emp.personnelCode}</span>)
                </DialogDescription>
              </div>
            </div>
            <Badge
              variant="outline"
              className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-xs px-2.5 py-1 font-bold"
            >
              مصوبه ۱۴۰۵ شورای عالی کار
            </Badge>
          </div>
        </DialogHeader>

        {/* خلاصه پرونده کارگزینی پرسنل */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 p-3 rounded-xl bg-muted/40 border border-border/70 text-xs">
          <div>
            <span className="text-muted-foreground block text-[11px]">واحد سازمانی:</span>
            <strong className="text-foreground font-semibold">
              {emp.department?.name || "عمومی / نامشخص"}
            </strong>
          </div>
          <div>
            <span className="text-muted-foreground block text-[11px]">سمت شغلی:</span>
            <strong className="text-foreground font-semibold">{emp.jobTitle}</strong>
          </div>
          <div>
            <span className="text-muted-foreground block text-[11px]">شماره بیمه تأمین اجتماعی:</span>
            <span className="font-mono font-bold text-blue-600">
              {emp.insuranceNumber || "فاقد شماره بیمه"}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground block text-[11px]">شماره شبا بانک:</span>
            <span className="font-mono text-[10px] text-muted-foreground truncate block">
              {emp.iban || "ثبت نشده"}
            </span>
          </div>
        </div>

        {/* فرم ویرایش اقلام فیش در دو ستون */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* ستون ۱: کارکرد، ساعات اضافه کاری و مزایا */}
          <div className="space-y-3 p-3.5 rounded-xl border border-border/80 bg-card">
            <div className="flex items-center gap-1.5 font-bold text-foreground border-b pb-2 text-xs">
              <Clock className="size-4 text-emerald-600" />
              <span>کارکرد، اضافه‌کاری و مزایای انگیزشی</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-foreground block mb-1">
                  کارکرد موثر (روز از ۳۰):
                </label>
                <Input
                  type="number"
                  min={0}
                  max={31}
                  value={workingDays}
                  onChange={(e) => setWorkingDays(Number(e.target.value) || 0)}
                  className="h-8.5 font-mono text-xs font-bold"
                />
              </div>

              <div>
                <label className="font-bold text-foreground block mb-1">
                  ساعت اضافه‌کاری (۱۴۰٪):
                </label>
                <Input
                  type="number"
                  min={0}
                  step={0.5}
                  value={overtimeHours}
                  onChange={(e) => setOvertimeHours(Number(e.target.value) || 0)}
                  className="h-8.5 font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  تعطیل‌کاری / جمعه‌کاری (ساعت):
                </label>
                <Input
                  type="number"
                  min={0}
                  step={0.5}
                  value={holidayHours}
                  onChange={(e) => setHolidayHours(Number(e.target.value) || 0)}
                  className="h-8.5 font-mono text-xs"
                />
              </div>

              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  شب‌کاری / نوبت‌کاری (ساعت):
                </label>
                <Input
                  type="number"
                  min={0}
                  step={0.5}
                  value={nightShiftHours}
                  onChange={(e) => setNightShiftHours(Number(e.target.value) || 0)}
                  className="h-8.5 font-mono text-xs"
                />
              </div>
            </div>

            <div>
              <label className="font-bold text-foreground block mb-1">
                پاداش بهره‌وری، کارایی کارگاه و کارانه (ریال):
              </label>
              <Input
                type="number"
                value={bonusAndPerks}
                onChange={(e) => setBonusAndPerks(Number(e.target.value) || 0)}
                className="h-8.5 font-mono text-xs font-bold"
                placeholder="۲۰۰۰۰۰۰۰"
              />
            </div>

            <div>
              <label className="font-semibold text-muted-foreground block mb-1">
                حق مأموریت، ایاب و ذهاب و غذا (ریال):
              </label>
              <Input
                type="number"
                value={missionAllowance}
                onChange={(e) => setMissionAllowance(Number(e.target.value) || 0)}
                className="h-8.5 font-mono text-xs"
                placeholder="۰"
              />
            </div>
          </div>

          {/* ستون ۲: کسورات، انضباطی و وضعیت پرداخت */}
          <div className="space-y-3 p-3.5 rounded-xl border border-border/80 bg-card">
            <div className="flex items-center gap-1.5 font-bold text-foreground border-b pb-2 text-xs">
              <TrendingDown className="size-4 text-rose-600" />
              <span>کسورات، جرایم انضباطی و وضعیت پرداخت</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  کسر کار و تأخیر (ساعت):
                </label>
                <Input
                  type="number"
                  min={0}
                  step={0.5}
                  value={delayHours}
                  onChange={(e) => setDelayHours(Number(e.target.value) || 0)}
                  className="h-8.5 font-mono text-xs"
                />
              </div>

              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  غیبت غیرموجه (روز):
                </label>
                <Input
                  type="number"
                  min={0}
                  value={absenceDays}
                  onChange={(e) => setAbsenceDays(Number(e.target.value) || 0)}
                  className="h-8.5 font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-foreground block mb-1">
                  کسر وام و مساعده (ریال):
                </label>
                <Input
                  type="number"
                  value={loanDeductions}
                  onChange={(e) => setLoanDeductions(Number(e.target.value) || 0)}
                  className="h-8.5 font-mono text-xs"
                />
              </div>

              <div>
                <label className="font-bold text-foreground block mb-1">
                  بیمه تکمیلی و سایر کسورات (ریال):
                </label>
                <Input
                  type="number"
                  value={otherDeductions}
                  onChange={(e) => setOtherDeductions(Number(e.target.value) || 0)}
                  className="h-8.5 font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-foreground block mb-1">
                  وضعیت فیش حقوقی:
                </label>
                <select
                  value={slipStatus}
                  onChange={(e) => setSlipStatus(e.target.value)}
                  className="h-8.5 w-full rounded-lg border border-input bg-background px-2.5 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="DRAFT">پیش‌نویس (DRAFT)</option>
                  <option value="CONFIRMED">تأیید شده نهایی (CONFIRMED)</option>
                  <option value="PAID">واریز شده به حساب (PAID)</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  شناسه پیگیری واریز بانک:
                </label>
                <Input
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="PAYA-987412"
                  className="h-8.5 font-mono text-xs"
                />
              </div>
            </div>
          </div>
        </div>

        {/* جعبه تحلیل زنده محاسبات مطابق مصوبات تأمین اجتماعی و قانون کار ۱۴۰۵ */}
        <div className="rounded-xl border border-primary/20 bg-primary/[0.02] p-4 text-xs space-y-3">
          <div className="flex items-center justify-between border-b border-border/80 pb-2">
            <span className="font-black text-foreground flex items-center gap-1.5">
              <Calculator className="size-4 text-primary" />
              پیش‌نمایش زنده محاسبات قانونی (قانون کار و تأمین اجتماعی ۱۴۰۵)
            </span>
            <span className="text-[11px] text-muted-foreground font-mono">
              معافیت مالیاتی ماده ۸۴: {money(rates.taxExemptionMonthly)} ریال
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-[11px]">
            <div className="p-2 rounded-lg bg-card border border-border/60">
              <span className="text-muted-foreground font-sans block text-[10px]">
                دستمزد پایه کارکرد ({toFa(workingDays)} روز):
              </span>
              <strong className="text-foreground">{money(baseSalaryEarned)}</strong>
            </div>

            <div className="p-2 rounded-lg bg-card border border-border/60">
              <span className="text-muted-foreground font-sans block text-[10px]">
                حق مسکن و بن خواربار ۱۴۰۵:
              </span>
              <strong className="text-foreground">
                {money(housingAllowance + groceryAllowance)}
              </strong>
            </div>

            <div className="p-2 rounded-lg bg-card border border-border/60">
              <span className="text-muted-foreground font-sans block text-[10px]">
                حق اولاد و عائله‌مندی (معاف بیمه):
              </span>
              <strong className="text-foreground">
                {money(childAllowance + maritalAllowance)}
              </strong>
            </div>

            <div className="p-2 rounded-lg bg-card border border-border/60">
              <span className="text-muted-foreground font-sans block text-[10px]">
                اضافه‌کاری و پاداش کارگاه:
              </span>
              <strong className="text-foreground">
                {money(overtimePay + totalBonusAndPerks)}
              </strong>
            </div>

            <div className="p-2 rounded-lg bg-card border border-border/60">
              <span className="text-muted-foreground font-sans block text-[10px]">
                جمع ناخالص حقوق و مزایا:
              </span>
              <strong className="text-foreground font-black text-xs">
                {money(liveTotalGross)}
              </strong>
            </div>

            <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30">
              <span className="text-rose-700 dark:text-rose-300 font-sans block text-[10px] font-bold">
                بیمه تأمین اجتماعی سهم کارگر (۷٪):
              </span>
              <strong className="text-rose-700 dark:text-rose-300 font-black">
                {money(liveWorkerInsurance)}
              </strong>
            </div>

            <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30">
              <span className="text-rose-700 dark:text-rose-300 font-sans block text-[10px] font-bold">
                مالیات بر درآمد حقوق:
              </span>
              <strong className="text-rose-700 dark:text-rose-300 font-black">
                {money(liveIncomeTax)}
              </strong>
            </div>

            <div className="p-2 rounded-lg bg-blue-500/10 border border-blue-500/30">
              <span className="text-blue-700 dark:text-blue-300 font-sans block text-[10px] font-bold">
                بیمه سهم کارفرما (۲۳٪):
              </span>
              <strong className="text-blue-700 dark:text-blue-300 font-black">
                {money(liveEmployerInsurance)}
              </strong>
            </div>
          </div>

          {/* باکس برجسته خالص پرداختی */}
          <div className="p-3 rounded-xl bg-gradient-to-r from-emerald-500/15 via-teal-500/10 to-emerald-500/15 border-2 border-emerald-500/30 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-foreground block">
                مبلغ نهایی خالص قابل پرداخت به کارمند (Net Pay):
              </span>
              <span className="text-[10px] text-muted-foreground font-sans">
                پس از کسر ۷٪ بیمه تأمین اجتماعی، مالیات حقوق و مساعده‌ها
              </span>
            </div>
            <div className="text-xl font-black font-mono text-emerald-700 dark:text-emerald-300">
              {money(liveNetPayable)} ریال
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0 pt-3 border-t">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            انصراف
          </Button>
          <Button
            size="sm"
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending}
            className="bg-primary text-primary-foreground font-bold text-xs gap-1.5 shadow-sm"
          >
            <CheckCircle2 className="size-4" />
            {mutation.isPending ? "در حال ذخیره..." : "ذخیره و اعمال نهایی روی فیش"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
