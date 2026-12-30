"use client";

import * as React from "react";
import { getPayrollAccounts } from "@/lib/api";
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
import { convert, currencyConfig, unitLabel } from "@/lib/currency";
import { formatNumberFa, toFa } from "@/lib/format";
import { toJalali } from "@/lib/jalali";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/money-input";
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
  finalized?: boolean;
}

export function EditSlipDialog({
  slip,
  open,
  onOpenChange,
  finalized = false,
  periodYear = toJalali(new Date()).jy,
}: EditSlipDialogProps) {
  if (!open || !slip || !slip.employee) return null;

  return (
    <EditSlipDialogInner
      key={`${slip.id}-${slip.updatedAt ?? slip.createdAt}`}
      slip={slip}
      open={open}
      onOpenChange={onOpenChange}
      periodYear={periodYear}
      finalized={finalized}
    />
  );
}

function EditSlipDialogInner({
  slip,
  open,
  onOpenChange,
  finalized = false,
  periodYear = toJalali(new Date()).jy,
}: {
  slip: PayrollSlipRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  periodYear: number;
  finalized: boolean;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const panelUnit = currencyConfig().panel;
  const formatHrRial = (rialValue: number) =>
    formatNumberFa(Math.round(convert(rialValue, "RIAL", panelUnit)));

  const [workingDays, setWorkingDays] = React.useState<number>(slip.workingDays ?? 30);
  const [overtimeHours, setOvertimeHours] = React.useState<number>(slip.overtimeHours ?? 0);
  const [holidayHours, setHolidayHours] = React.useState<number>(slip.holidayHours ?? 0);
  const [nightShiftHours, setNightShiftHours] = React.useState<number>(slip.nightShiftHours ?? 0);
  const [bonusAndPerks, setBonusAndPerks] = React.useState<number>(slip.bonusAndPerks ?? 0);
  const [missionAllowance, setMissionAllowance] = React.useState<number>(slip.missionAllowance ?? 0);
  const [delayHours, setDelayHours] = React.useState<number>(slip.delayHours ?? 0);
  const [leaveDays] = React.useState<number>(slip.leaveDays ?? 0);
  const [absenceDays, setAbsenceDays] = React.useState<number>(slip.absenceDays ?? 0);
  const [loanDeductions, setLoanDeductions] = React.useState<number>(slip.loanDeductions ?? 0);
  const [otherDeductions, setOtherDeductions] = React.useState<number>(slip.otherDeductions ?? 0);
  const [slipStatus, setSlipStatus] = React.useState<string>(slip.status ?? "CONFIRMED");
  const [treasuryAccountId,setAccount]=React.useState("");
  const accounts=useQuery({queryKey:["treasury-accounts","hr"],queryFn:()=>getPayrollAccounts(), enabled:slipStatus==="PAID" && slip.netPayable > 0});
  const [paymentReference, setPaymentReference] = React.useState<string>(slip.paymentReference ?? "");

  const emp = slip.employee;
  const unpaidLeaveDays = slip.unpaidLeaveDays ?? 0;

  // نرخ‌های قانونی همان سال دوره (از سرور؛ در نبود پاسخ، پیش‌فرض مشترک).
  const ratesQuery = useQuery({
    queryKey: ["payroll-setting", periodYear],
    queryFn: () => getPayrollSetting(periodYear),
    enabled: open,
    staleTime: 5 * 60_000,
  });
  const rates = ratesQuery.data ?? FALLBACK_PAYROLL_RATES;
  const standardDays =
    rates.standardWorkingDaysPerMonth > 0
      ? rates.standardWorkingDaysPerMonth
      : 30;
  const monthlyHours =
    rates.monthlyWorkHours > 0 ? rates.monthlyWorkHours : 220;
  const workerInsPct = Math.round((rates.workerInsuranceRate ?? 0.07) * 1000) / 10;
  const employerInsPct =
    Math.round((rates.employerInsuranceRate ?? 0.23) * 1000) / 10;
  const overtimePct = Math.round((rates.overtimeMultiplier ?? 1.4) * 1000) / 10;

  // روزهای پرداخت‌شده: مرخصی بدون حقوق تأییدشده + غیبت از کارکرد کسر می‌شود (هم‌سو با سرور).
  const payableDays = Math.max(0, workingDays - absenceDays - unpaidLeaveDays);

  // مبنای محاسبه: دستمزد روزانهٔ حکم متصل به فیش یا حکم فعال، وگرنه استخراج از فیش جاری
  const contract = slip.contract ?? slip.employee?.contracts?.[0];
  const baseDaily = React.useMemo(() => {
    if (contract) {
      if (contract.baseDailySalary > 0) return contract.baseDailySalary;
      if (contract.baseMonthlySalary > 0)
        return contract.baseMonthlySalary / standardDays;
    }
    const storedDays = Math.max(
      1,
      slip.workingDays - (slip.absenceDays ?? 0) - (slip.unpaidLeaveDays ?? 0),
    );
    return slip.baseSalaryEarned / storedDays;
  }, [contract, slip, standardDays]);

  const baseSalaryEarned = Math.round(baseDaily * payableDays);

  // نرخ ساعتی پایه بر اساس ساعات کار موظفی ماهانه
  const hourlyBaseRate = React.useMemo(() => {
    return (baseDaily * standardDays) / monthlyHours;
  }, [baseDaily, standardDays, monthlyHours]);

  // اضافه‌کاری، تعطیل‌کاری و شب‌کاری بر اساس ضرایب تنظیم‌شده
  const overtimePay = Math.round(
    overtimeHours * (hourlyBaseRate * (rates.overtimeMultiplier ?? 1.4)),
  );
  const holidayPay = Math.round(
    holidayHours * (hourlyBaseRate * (rates.holidayMultiplier ?? 1.4)),
  );
  const nightShiftPay = Math.round(
    nightShiftHours * (hourlyBaseRate * (rates.nightShiftMultiplier ?? 0.35)),
  );
  const delayDeduction = Math.round(delayHours * hourlyBaseRate);

  // مزایای رفاهی به نسبت کارکرد
  const prorateRatio = Math.min(payableDays / standardDays, 1.0);
  const storedRatio = Math.min(
    Math.max(
      1,
      (slip.workingDays ?? standardDays) -
        (slip.absenceDays ?? 0) -
        (slip.unpaidLeaveDays ?? 0),
    ) / standardDays,
    1.0,
  );
  const housingAllowance = Math.round(
    (contract
      ? (contract.housingAllowance ?? 0)
      : (slip.housingAllowance ?? 0) / storedRatio) * prorateRatio,
  );
  const groceryAllowance = Math.round(
    (contract
      ? (contract.groceryAllowance ?? 0)
      : (slip.groceryAllowance ?? 0) / storedRatio) * prorateRatio,
  );
  const childAllowance = Math.round(
    (contract
      ? (emp.childrenCount ?? 0) > 0
        ? (contract.childAllowancePerChild ?? 0) * (emp.childrenCount ?? 0)
        : 0
      : (slip.childAllowance ?? 0) / storedRatio) * prorateRatio,
  );
  const maritalAllowance = Math.round(
    (contract
      ? emp.maritalStatus === "MARRIED"
        ? (contract.maritalAllowance ?? 0)
        : 0
      : (slip.maritalAllowance ?? 0) / storedRatio) * prorateRatio,
  );

  // جمع کل پاداش و کارانه (شامل تعطیل‌کاری، شب‌کاری و مأموریت برای پیش‌نمایش)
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

  // پایه مشمول بیمه تأمین اجتماعی
  const rawInsurable =
    baseSalaryEarned +
    housingAllowance +
    groceryAllowance +
    maritalAllowance +
    overtimePay +
    totalBonusAndPerks +
    ((rates.childAllowanceExemptFromInsurance ?? true) ? 0 : childAllowance);

  // سقف بیمه تأمین اجتماعی بر اساس ضریب تنظیم‌شده (۰ = بدون سقف)
  const ceilingMult = rates.insuranceCeilingMultiplier ?? 7;
  const liveInsurableEarnings =
    ceilingMult > 0
      ? Math.min(rawInsurable, rates.minimumDailyWage * ceilingMult * standardDays)
      : rawInsurable;

  // حق بیمه بر اساس نرخ‌های تنظیم‌شده (پیش‌فرض ۷٪ سهم کارمند و ۲۳٪ سهم کارفرما)
  const liveWorkerInsurance = Math.round(
    liveInsurableEarnings * (rates.workerInsuranceRate ?? 0.07),
  );
  const liveEmployerInsurance = Math.round(
    liveInsurableEarnings * (rates.employerInsuranceRate ?? 0.23),
  );

  // مالیات تصاعدی با معافیت ماهانهٔ همان سال
  const taxableEarnings = Math.max(
    0,
    liveTotalGross - liveWorkerInsurance - rates.taxExemptionMonthly,
  );
  const liveIncomeTax = computeIncomeTax(taxableEarnings, rates.taxBrackets);

  // جمع کل کسورات
  const liveTotalDeductions =
    liveWorkerInsurance +
    liveIncomeTax +
    loanDeductions +
    otherDeductions +
    delayDeduction;

  // خالص پرداختی و هزینه کارفرما
  const liveNetPayable = Math.max(0, liveTotalGross - liveTotalDeductions);
  const liveEmployerTotalCost = liveTotalGross + liveEmployerInsurance;

  const mutation = useMutation({
    mutationFn: () => {
      if (slipStatus === "PAID") {
        if (slip.netPayable === 0) return updatePayrollSlip(slip.id, { expectedUpdatedAt: slip.updatedAt, status: "PAID" });
        if (!treasuryAccountId) throw new Error("حساب پرداخت را انتخاب کنید.");
        return updatePayrollSlip(slip.id, { expectedUpdatedAt: slip.updatedAt, status: "PAID", paymentReference, treasuryAccountId });
      }
      return updatePayrollSlip(slip.id, {
        workingDays,
        overtimeHours,
        holidayHours,
        nightShiftHours,
        bonusAndPerks,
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
        description: slipStatus === "PAID" ? (slip.netPayable === 0 ? "فیش بدون انتقال وجه تسویه شد." : "پرداخت مبلغ نهایی فیش در خزانه ثبت شد.") : `خالص پرداختی ${formatHrRial(liveNetPayable)} ${unitLabel(panelUnit)} مجدداً محاسبه و اعمال گردید.`,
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
              مصوبه {toFa(periodYear)} شورای عالی کار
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
                  کارکرد موثر (روز از {toFa(standardDays)}):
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
                  ساعت اضافه‌کاری ({toFa(overtimePct)}٪):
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
                پاداش بهره‌وری، کارایی کارگاه و کارانه ({unitLabel(panelUnit)}):
              </label>
              <MoneyInput
                rialDisplayUnit={panelUnit}
                value={bonusAndPerks}
                onChange={(n) => setBonusAndPerks(Math.max(0, n))}
                className="h-8.5 font-mono text-xs font-bold"
                placeholder="۰"
              />
            </div>

            <div>
              <label className="font-semibold text-muted-foreground block mb-1">
                حق مأموریت، ایاب و ذهاب و غذا ({unitLabel(panelUnit)}):
              </label>
              <MoneyInput
                rialDisplayUnit={panelUnit}
                value={missionAllowance}
                onChange={(n) => setMissionAllowance(Math.max(0, n))}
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
                  کسر وام و مساعده ({unitLabel(panelUnit)}):
                </label>
                <MoneyInput
                  rialDisplayUnit={panelUnit}
                  value={loanDeductions}
                  onChange={(n) => setLoanDeductions(Math.max(0, n))}
                  className="h-8.5 font-mono text-xs"
                  placeholder="۰"
                />
              </div>

              <div>
                <label className="font-bold text-foreground block mb-1">
                  بیمه تکمیلی و سایر کسورات ({unitLabel(panelUnit)}):
                </label>
                <MoneyInput
                  rialDisplayUnit={panelUnit}
                  value={otherDeductions}
                  onChange={(n) => setOtherDeductions(Math.max(0, n))}
                  className="h-8.5 font-mono text-xs"
                  placeholder="۰"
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
                  <option value="PAID" disabled={!finalized || slip.status !== "CONFIRMED"}>{slip.netPayable === 0 ? "تسویه بدون انتقال وجه" : "پرداخت از خزانه"}</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  شناسه پیگیری واریز بانک:
                </label>
                {slipStatus==="PAID" && <p className="my-2">فقط مبلغ نهایی ذخیره‌شده فیش ({formatHrRial(slip.netPayable)} {unitLabel(panelUnit)}) پرداخت می‌شود. تغییرات ذخیره‌نشده در پرداخت اعمال نمی‌شود.</p>}
                {accounts.error && <p role="alert">{String(accounts.error)}</p>}
                {slipStatus==="PAID" && slip.netPayable > 0 && <select className="w-full border rounded p-2 bg-background" aria-label="حساب پرداخت" value={treasuryAccountId} onChange={e=>setAccount(e.target.value)}>
                  <option value="">حساب پرداخت را انتخاب کنید</option>
                  {accounts.data?.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
                </select>}
                <Input
                  disabled={slipStatus === "PAID" && slip.netPayable === 0}
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="PAYA-987412"
                  className="h-8.5 font-mono text-xs"
                />
              </div>
            </div>
          </div>
        </div>

        {/* جعبه تحلیل زنده محاسبات مطابق مصوبات تأمین اجتماعی و قانون کار */}
        <div className="rounded-xl border border-primary/20 bg-primary/[0.02] p-4 text-xs space-y-3">
          <div className="flex items-center justify-between border-b border-border/80 pb-2">
            <span className="font-black text-foreground flex items-center gap-1.5">
              <Calculator className="size-4 text-primary" />
              پیش‌نمایش زنده محاسبات قانونی (قانون کار و تأمین اجتماعی {toFa(periodYear)})
            </span>
            <span className="text-[11px] text-muted-foreground font-mono">
              معافیت مالیاتی ماده ۸۴: {formatHrRial(rates.taxExemptionMonthly)} {unitLabel(panelUnit)}
            </span>
          </div>

          {unpaidLeaveDays > 0 && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-800 dark:text-amber-200 font-semibold">
              مرخصی بدون حقوق تأییدشده: {toFa(unpaidLeaveDays)} روز (از کارکرد قابل پرداخت کسر می‌شود)
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-[11px]">
            <div className="p-2 rounded-lg bg-card border border-border/60">
              <span className="text-muted-foreground font-sans block text-[10px]">
                دستمزد پایه کارکرد ({toFa(payableDays)} روز):
              </span>
              <strong className="text-foreground">{formatHrRial(baseSalaryEarned)}</strong>
            </div>

            <div className="p-2 rounded-lg bg-card border border-border/60">
              <span className="text-muted-foreground font-sans block text-[10px]">
                حق مسکن و بن خواربار {toFa(periodYear)}:
              </span>
              <strong className="text-foreground">
                {formatHrRial(housingAllowance + groceryAllowance)}
              </strong>
            </div>

            <div className="p-2 rounded-lg bg-card border border-border/60">
              <span className="text-muted-foreground font-sans block text-[10px]">
                حق اولاد و عائله‌مندی (معاف بیمه):
              </span>
              <strong className="text-foreground">
                {formatHrRial(childAllowance + maritalAllowance)}
              </strong>
            </div>

            <div className="p-2 rounded-lg bg-card border border-border/60">
              <span className="text-muted-foreground font-sans block text-[10px]">
                اضافه‌کاری و پاداش کارگاه:
              </span>
              <strong className="text-foreground">
                {formatHrRial(overtimePay + totalBonusAndPerks)}
              </strong>
            </div>

            <div className="p-2 rounded-lg bg-card border border-border/60">
              <span className="text-muted-foreground font-sans block text-[10px]">
                جمع ناخالص حقوق و مزایا:
              </span>
              <strong className="text-foreground font-black text-xs">
                {formatHrRial(liveTotalGross)}
              </strong>
            </div>

            <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30">
              <span className="text-rose-700 dark:text-rose-300 font-sans block text-[10px] font-bold">
                بیمه تأمین اجتماعی سهم کارمند ({toFa(workerInsPct)}٪):
              </span>
              <strong className="text-rose-700 dark:text-rose-300 font-black">
                {formatHrRial(liveWorkerInsurance)}
              </strong>
            </div>

            <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30">
              <span className="text-rose-700 dark:text-rose-300 font-sans block text-[10px] font-bold">
                مالیات بر درآمد حقوق:
              </span>
              <strong className="text-rose-700 dark:text-rose-300 font-black">
                {formatHrRial(liveIncomeTax)}
              </strong>
            </div>

            <div className="p-2 rounded-lg bg-blue-500/10 border border-blue-500/30">
              <span className="text-blue-700 dark:text-blue-300 font-sans block text-[10px] font-bold">
                بیمه سهم کارفرما ({toFa(employerInsPct)}٪):
              </span>
              <strong className="text-blue-700 dark:text-blue-300 font-black">
                {formatHrRial(liveEmployerInsurance)}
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
                پس از کسر {toFa(workerInsPct)}٪ بیمه تأمین اجتماعی، مالیات حقوق، کسر کار و مساعده‌ها
              </span>
            </div>
            <div className="text-xl font-black font-mono text-emerald-700 dark:text-emerald-300">
              {formatHrRial(liveNetPayable)} {unitLabel(panelUnit)}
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
            disabled={mutation.isPending || slip.status === "PAID" || (finalized && slipStatus !== "PAID")}
            className="bg-primary text-primary-foreground font-bold text-xs gap-1.5 shadow-sm"
          >
            <CheckCircle2 className="size-4" />
            {mutation.isPending ? "در حال ذخیره..." : slip.status === "PAID" ? "قبلاً تسویه شده" : finalized && slipStatus !== "PAID" ? "وضعیت تسویه را انتخاب کنید" : slipStatus === "PAID" ? (slip.netPayable === 0 ? "تسویه بدون انتقال وجه" : "ثبت پرداخت") : "ذخیره و اعمال نهایی روی فیش"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
