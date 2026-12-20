"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  FileCheck2,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  createContract,
  getHrRulingTypes,
  getPayrollSetting,
  updateContract,
} from "@/lib/api";
import type { EmployeeContractRow, EmployeeRow, HrRulingTypeRow } from "@/lib/types";
import { FALLBACK_PAYROLL_RATES } from "@/lib/payroll";
import { money, toFa } from "@/lib/format";
import { toJalali } from "@/lib/jalali";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { JalaliDateInput } from "@/components/jalali-date-input";

interface DecreeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employees: EmployeeRow[];
  preselectedEmployeeId?: string | null;
  editDecree?: EmployeeContractRow | null;
}

const DEFAULT_DECREE_TYPES = [
  { value: "INITIAL", label: "استخدام اولیه" },
  { value: "ANNUAL_INCREASE", label: "افزایش سالانه شورای عالی کار" },
  { value: "PROMOTION", label: "ارتقای رتبه و ترفیع شغلی" },
  { value: "TITLE_CHANGE", label: "تغییر شغل و سمت سازمانی" },
  { value: "TRANSFER", label: "انتقال بین‌واحدی" },
  { value: "RENEWAL", label: "تمدید قرارداد کار" },
  { value: "TERMINATION", label: "خاتمه خدمت و قطع همکاری" },
];

const DEFAULT_CONTRACT_TYPES = [
  { value: "FIXED_TERM", label: "قرارداد کار معین / مدت موقت (Fixed Term)" },
  { value: "PERMANENT", label: "استخدام رسمی / دائم (Permanent)" },
  { value: "PROBATION", label: "دوره آزمایشی (Probation)" },
  { value: "CONTRACTOR", label: "پیمانکاری / پروژه‌ای (Contractor)" },
];

function jalaliYearFromIso(iso?: string): number {
  const d = iso ? new Date(iso) : new Date();
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  const y = Number(
    new Intl.DateTimeFormat("en-US-u-ca-persian", { year: "numeric" })
      .format(safe)
      .replace(/\D/g, ""),
  );
  return Number.isFinite(y) && y > 1300 ? y : toJalali(new Date()).jy;
}

export function DecreeDialog({
  open,
  onOpenChange,
  employees,
  preselectedEmployeeId,
  editDecree,
}: DecreeDialogProps) {
  const { data: rulingTypes = [] } = useQuery<HrRulingTypeRow[]>({
    queryKey: ["hr-ruling-types"],
    queryFn: () => getHrRulingTypes(),
    enabled: open,
  });

  const defaultRatesYear = editDecree?.startDate
    ? jalaliYearFromIso(editDecree.startDate)
    : jalaliYearFromIso();

  const initialRatesQuery = useQuery({
    queryKey: ["payroll-setting", defaultRatesYear],
    queryFn: () => getPayrollSetting(defaultRatesYear),
    enabled: open && !editDecree,
    staleTime: 60_000,
  });

  if (!open) return null;

  const formKey = `${editDecree?.id ?? "new"}-${preselectedEmployeeId ?? "none"}-${!editDecree && initialRatesQuery.isFetched ? "loaded" : "init"}`;

  return (
    <DecreeDialogForm
      key={formKey}
      open={open}
      onOpenChange={onOpenChange}
      employees={employees}
      preselectedEmployeeId={preselectedEmployeeId}
      editDecree={editDecree}
      rulingTypes={rulingTypes}
      initialRates={initialRatesQuery.data ?? FALLBACK_PAYROLL_RATES}
    />
  );
}

function DecreeDialogForm({
  open,
  onOpenChange,
  employees,
  preselectedEmployeeId,
  editDecree,
  rulingTypes,
  initialRates,
}: DecreeDialogProps & {
  rulingTypes: HrRulingTypeRow[];
  initialRates: typeof FALLBACK_PAYROLL_RATES;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const initialYr = jalaliYearFromIso();
  const initialTodayIso = new Date().toISOString().split("T")[0];
  const initialNextYearIso = new Date(Date.now() + 365 * 86400000)
    .toISOString()
    .split("T")[0];
  const initialDays =
    initialRates.standardWorkingDaysPerMonth > 0
      ? initialRates.standardWorkingDaysPerMonth
      : 30;

  const [employeeId, setEmployeeId] = React.useState<string>(() =>
    editDecree ? editDecree.employeeId : preselectedEmployeeId || (employees[0]?.id ?? ""),
  );
  const [contractNumber, setContractNumber] = React.useState<string>(() =>
    editDecree
      ? editDecree.contractNumber
      : `DEC-${initialYr}-${Math.floor(1000 + Math.random() * 9000)}`,
  );
  const [decreeType, setDecreeType] = React.useState<string>(() =>
    editDecree ? editDecree.decreeType || "ANNUAL_INCREASE" : "ANNUAL_INCREASE",
  );
  const [decreeTitle, setDecreeTitle] = React.useState<string>(() =>
    editDecree
      ? editDecree.decreeTitle || ""
      : `حکم کارگزینی برقراری حقوق و دستمزد سالانه ${toFa(initialYr)}`,
  );
  const [contractType, setContractType] = React.useState<string>(() =>
    editDecree ? editDecree.contractType || "FIXED_TERM" : "FIXED_TERM",
  );
  const [issueDate, setIssueDate] = React.useState<string>(() =>
    editDecree
      ? editDecree.issueDate
        ? editDecree.issueDate.split("T")[0]
        : editDecree.createdAt
          ? editDecree.createdAt.split("T")[0]
          : initialTodayIso
      : initialTodayIso,
  );
  const [startDate, setStartDate] = React.useState<string>(() =>
    editDecree
      ? editDecree.startDate
        ? editDecree.startDate.split("T")[0]
        : ""
      : initialTodayIso,
  );
  const [endDate, setEndDate] = React.useState<string>(() =>
    editDecree
      ? editDecree.endDate
        ? editDecree.endDate.split("T")[0]
        : ""
      : initialNextYearIso,
  );
  const [baseDailySalary, setBaseDailySalary] = React.useState<number>(() =>
    editDecree ? editDecree.baseDailySalary : initialRates.minimumDailyWage,
  );
  const [baseMonthlySalary, setBaseMonthlySalary] = React.useState<number>(() =>
    editDecree
      ? editDecree.baseMonthlySalary > 0
        ? editDecree.baseMonthlySalary
        : Math.round(editDecree.baseDailySalary * 30)
      : Math.round(initialRates.minimumDailyWage * initialDays),
  );
  const [housingAllowance, setHousingAllowance] = React.useState<number>(() =>
    editDecree ? editDecree.housingAllowance : initialRates.housingAllowanceDefault,
  );
  const [groceryAllowance, setGroceryAllowance] = React.useState<number>(() =>
    editDecree ? editDecree.groceryAllowance : initialRates.groceryAllowanceDefault,
  );
  const [childAllowancePerChild, setChildAllowancePerChild] =
    React.useState<number>(() =>
      editDecree
        ? editDecree.childAllowancePerChild
        : initialRates.childAllowancePerChildDefault,
    );
  const [maritalAllowance, setMaritalAllowance] = React.useState<number>(() =>
    editDecree ? editDecree.maritalAllowance : initialRates.maritalAllowanceDefault,
  );
  const [seniorityAllowance, setSeniorityAllowance] = React.useState<number>(() =>
    editDecree
      ? editDecree.seniorityAllowance || 0
      : initialRates.seniorityAllowanceDefault,
  );
  const [responsibilityAllowance, setResponsibilityAllowance] =
    React.useState<number>(() =>
      editDecree ? editDecree.responsibilityAllowance || 0 : 0,
    );
  const [specialAllowance, setSpecialAllowance] = React.useState<number>(() =>
    editDecree ? editDecree.specialAllowance || 0 : 0,
  );
  const [educationDegree, setEducationDegree] = React.useState<string>(() =>
    editDecree ? editDecree.educationDegree || "کارشناسی" : "کارشناسی",
  );
  const [notes, setNotes] = React.useState<string>(() =>
    editDecree
      ? editDecree.notes || ""
      : "این حکم بر اساس آخرین مصوبات شورای عالی کار و آیین‌نامه‌های استخدامی شرکت صادر شده است.",
  );
  const [isActive, setIsActive] = React.useState<boolean>(() =>
    editDecree ? (editDecree.isActive ?? true) : true,
  );

  const decreeYear = React.useMemo(
    () => jalaliYearFromIso(startDate),
    [startDate],
  );

  const ratesQuery = useQuery({
    queryKey: ["payroll-setting", decreeYear],
    queryFn: () => getPayrollSetting(decreeYear),
    enabled: open,
    staleTime: 60_000,
  });
  const rates = ratesQuery.data ?? initialRates;
  const standardDays =
    rates.standardWorkingDaysPerMonth > 0
      ? rates.standardWorkingDaysPerMonth
      : 30;

  const decreeOptions = React.useMemo(() => {
    const active = rulingTypes.filter(
      (r) =>
        r.category === "DECREE" &&
        (r.isActive || (editDecree && r.code === editDecree.decreeType)),
    );
    if (active.length > 0) {
      return active.map((r) => ({
        value: r.code,
        label: r.label,
        isSystem: r.isSystem,
      }));
    }
    return DEFAULT_DECREE_TYPES.map((d) => ({ ...d, isSystem: true }));
  }, [rulingTypes, editDecree]);

  const contractOptions = React.useMemo(() => {
    const active = rulingTypes.filter(
      (r) =>
        r.category === "CONTRACT" &&
        (r.isActive || (editDecree && r.code === editDecree.contractType)),
    );
    if (active.length > 0) {
      return active.map((r) => ({
        value: r.code,
        label: r.label,
        isSystem: r.isSystem,
      }));
    }
    return DEFAULT_CONTRACT_TYPES.map((c) => ({ ...c, isSystem: true }));
  }, [rulingTypes, editDecree]);

  const selectedEmployee = employees.find((e) => e.id === employeeId);

  const handleDailyChange = (daily: number) => {
    setBaseDailySalary(daily);
    setBaseMonthlySalary(Math.round(daily * standardDays));
  };

  const handleMonthlyChange = (monthly: number) => {
    setBaseMonthlySalary(monthly);
    setBaseDailySalary(Math.round(monthly / standardDays));
  };

  const childTotal =
    selectedEmployee && selectedEmployee.childrenCount > 0
      ? childAllowancePerChild * selectedEmployee.childrenCount
      : 0;
  const maritalTotal =
    selectedEmployee?.maritalStatus === "MARRIED" ? maritalAllowance : 0;

  const totalMonthlyGross =
    baseMonthlySalary +
    housingAllowance +
    groceryAllowance +
    childTotal +
    maritalTotal +
    seniorityAllowance +
    responsibilityAllowance +
    specialAllowance;

  const applyLaborLawPreset = () => {
    const daily = rates.minimumDailyWage;
    setBaseDailySalary(daily);
    setBaseMonthlySalary(Math.round(daily * standardDays));
    setHousingAllowance(rates.housingAllowanceDefault);
    setGroceryAllowance(rates.groceryAllowanceDefault);
    setChildAllowancePerChild(rates.childAllowancePerChildDefault);
    setMaritalAllowance(rates.maritalAllowanceDefault);
    setSeniorityAllowance(rates.seniorityAllowanceDefault);
    toast({
      title: `ارقام مصوب سال ${toFa(decreeYear)} بارگذاری شد`,
      description:
        "مقادیر پایه از بخش قوانین و نرخ‌های حقوق و دستمزد سامانه خوانده شدند.",
    });
  };

  const mutation = useMutation({
    mutationFn: async () => {
      const selectedDecreeOpt = decreeOptions.find((o) => o.value === decreeType);
      const selectedContractOpt = contractOptions.find(
        (o) => o.value === contractType,
      );
      const customDecreeLabel =
        selectedDecreeOpt && !selectedDecreeOpt.isSystem
          ? selectedDecreeOpt.label
          : undefined;
      const customContractLabel =
        selectedContractOpt && !selectedContractOpt.isSystem
          ? selectedContractOpt.label
          : undefined;

      if (editDecree) {
        return updateContract(editDecree.id, {
          contractNumber: contractNumber.trim(),
          contractType,
          decreeType,
          decreeTitle,
          ...(customDecreeLabel ? { customDecreeLabel } : {}),
          ...(customContractLabel ? { customContractLabel } : {}),
          issueDate: issueDate || undefined,
          startDate,
          endDate: endDate || undefined,
          baseDailySalary: Number(baseDailySalary),
          baseMonthlySalary: Number(baseMonthlySalary),
          housingAllowance: Number(housingAllowance),
          groceryAllowance: Number(groceryAllowance),
          childAllowancePerChild: Number(childAllowancePerChild),
          maritalAllowance: Number(maritalAllowance),
          seniorityAllowance: Number(seniorityAllowance),
          responsibilityAllowance: Number(responsibilityAllowance),
          specialAllowance: Number(specialAllowance),
          educationDegree,
          notes,
          isActive,
        });
      }

      return createContract({
        contractNumber: contractNumber.trim(),
        employeeId,
        contractType,
        decreeType,
        decreeTitle,
        ...(customDecreeLabel ? { customDecreeLabel } : {}),
        ...(customContractLabel ? { customContractLabel } : {}),
        issueDate: issueDate || undefined,
        startDate,
        endDate: endDate || undefined,
        baseDailySalary: Number(baseDailySalary),
        baseMonthlySalary: Number(baseMonthlySalary),
        housingAllowance: Number(housingAllowance),
        groceryAllowance: Number(groceryAllowance),
        childAllowancePerChild: Number(childAllowancePerChild),
        maritalAllowance: Number(maritalAllowance),
        seniorityAllowance: Number(seniorityAllowance),
        responsibilityAllowance: Number(responsibilityAllowance),
        specialAllowance: Number(specialAllowance),
        educationDegree,
        notes,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["contracts"] });
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      queryClient.invalidateQueries({ queryKey: ["employee"] });
      queryClient.invalidateQueries({ queryKey: ["hr-stats"] });
      toast({
        title: editDecree
          ? "حکم کارگزینی به‌روزرسانی شد"
          : "حکم جدید با موفقیت صادر شد",
        description: "حکم در سوابق پرسنلی و سیستم حقوق و دستمزد ثبت گردید.",
      });
      onOpenChange(false);
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت حکم",
        description: err?.message || "خطایی رخ داد.",
        variant: "destructive",
      });
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto p-6 font-sans">
        <DialogHeader className="border-b pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <FileCheck2 className="size-5 text-primary" />
              {editDecree
                ? "ویرایش کامل حکم کارگزینی"
                : "صدور حکم کارگزینی جدید مستخدم"}
            </DialogTitle>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={applyLaborLawPreset}
              className="gap-1.5 text-xs h-7.5 border-primary/40 text-primary hover:bg-primary/10 rounded-lg"
            >
              <Sparkles className="size-3 text-amber-500" />
              بارگذاری ارقام مصوب سال {toFa(decreeYear)}
            </Button>
          </div>
          <DialogDescription className="text-xs">
            تمامی اقلام حقوقی، شماره و تاریخ حکم، حق اولاد، مسکن، بن، سنوات و وضعیت حکم قابل ویرایش است
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 text-xs mt-2">
          {/* بخش ۱: پرسنل و مشخصات عمومی حکم */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-muted/40 rounded-xl border border-border/60">
            <div>
              <label className="font-bold text-foreground block mb-1">
                پرسنل مستخدم *
              </label>
              <select
                className="h-8.5 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-primary"
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                disabled={!!editDecree}
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.personnelCode} — {emp.firstName} {emp.lastName} ({emp.jobTitle})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-bold text-foreground block mb-1">
                شماره رسمی حکم *
              </label>
              <Input
                value={contractNumber}
                onChange={(e) => setContractNumber(e.target.value)}
                placeholder="DEC-1405-001"
                className="h-8.5 text-xs font-mono font-bold"
              />
            </div>

            <div>
              <label className="font-semibold text-muted-foreground block mb-1">
                نوع حکم کارگزینی
              </label>
              <select
                className="h-8.5 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-primary"
                value={decreeType}
                onChange={(e) => setDecreeType(e.target.value)}
              >
                {decreeOptions.map((dt) => (
                  <option key={dt.value} value={dt.value}>
                    {dt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-semibold text-muted-foreground block mb-1">
                نوع قرارداد استخدامی
              </label>
              <select
                className="h-8.5 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-primary"
                value={contractType}
                onChange={(e) => setContractType(e.target.value)}
              >
                {contractOptions.map((ct) => (
                  <option key={ct.value} value={ct.value}>
                    {ct.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="font-semibold text-muted-foreground block mb-1">
                عنوان حکم
              </label>
              <Input
                value={decreeTitle}
                onChange={(e) => setDecreeTitle(e.target.value)}
                placeholder="حکم افزایش سالانه حقوق و ارتقای رتبه شغلی ۱۴۰۵"
                className="h-8.5 text-xs font-semibold"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:col-span-2">
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  تاریخ صدور حکم (شمسی)
                </label>
                <JalaliDateInput
                  value={issueDate}
                  onChange={(val) => setIssueDate(val || "")}
                />
              </div>

              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  تاریخ شروع و اجرا (شمسی) *
                </label>
                <JalaliDateInput
                  value={startDate}
                  onChange={(val) => setStartDate(val || "")}
                />
              </div>

              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  تاریخ پایان قرارداد (شمسی)
                </label>
                <JalaliDateInput
                  value={endDate}
                  onChange={(val) => setEndDate(val || "")}
                />
              </div>
            </div>

            {editDecree && (
              <div className="sm:col-span-2 flex items-center justify-between rounded-lg border border-border/70 bg-card px-3 py-2">
                <div>
                  <span className="font-bold text-foreground block">
                    وضعیت حکم کارگزینی در محاسبات حقوق:
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    با فعال کردن این حکم، سایر احکام فعال این پرسنل به‌صورت خودکار آرشیو می‌شوند.
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold">
                    {isActive ? "حکم جاری فعال" : "غیرفعال / آرشیو"}
                  </span>
                  <Switch checked={isActive} onCheckedChange={setIsActive} />
                </div>
              </div>
            )}
          </div>

          {/* بخش ۲: مبانی حقوق و مزایای ریالی مندرج در حکم */}
          <div className="p-3.5 bg-card rounded-xl border border-border/80 flex flex-col gap-3 shadow-2xs">
            <div className="flex items-center justify-between border-b pb-2">
              <span className="font-bold text-xs text-foreground flex items-center gap-1.5">
                <TrendingUp className="size-4 text-emerald-600" />
                جدول اقلام حقوقی و مزایای مندرج در حکم (ریال)
              </span>
              <span className="text-[11px] font-mono text-muted-foreground">
                مبنای ماه: {toFa(standardDays)} روز
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-foreground block mb-1">
                  دستمزد پایه روزانه (ریال) *
                </label>
                <Input
                  type="number"
                  min={0}
                  value={baseDailySalary}
                  onChange={(e) => handleDailyChange(Number(e.target.value) || 0)}
                  className="h-8.5 text-xs font-mono font-bold"
                />
                <span className="text-[10px] text-muted-foreground mt-0.5 block font-mono">
                  {money(baseDailySalary)} ریال در روز
                </span>
              </div>

              <div>
                <label className="font-bold text-foreground block mb-1">
                  دستمزد پایه ماهانه ({toFa(standardDays)} روزه - ریال) *
                </label>
                <Input
                  type="number"
                  min={0}
                  value={baseMonthlySalary}
                  onChange={(e) =>
                    handleMonthlyChange(Number(e.target.value) || 0)
                  }
                  className="h-8.5 text-xs font-mono font-bold"
                />
                <span className="text-[10px] text-muted-foreground mt-0.5 block font-mono">
                  {money(baseMonthlySalary)} ریال در ماه
                </span>
              </div>

              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  کمک‌هزینه مسکن (حق مسکن)
                </label>
                <Input
                  type="number"
                  min={0}
                  value={housingAllowance}
                  onChange={(e) =>
                    setHousingAllowance(Number(e.target.value) || 0)
                  }
                  className="h-8.5 text-xs font-mono"
                />
              </div>

              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  بن خواربار و اقلام مصرفی
                </label>
                <Input
                  type="number"
                  min={0}
                  value={groceryAllowance}
                  onChange={(e) =>
                    setGroceryAllowance(Number(e.target.value) || 0)
                  }
                  className="h-8.5 text-xs font-mono"
                />
              </div>

              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  حق اولاد ماهانه (به ازای هر فرزند)
                </label>
                <Input
                  type="number"
                  min={0}
                  value={childAllowancePerChild}
                  onChange={(e) =>
                    setChildAllowancePerChild(Number(e.target.value) || 0)
                  }
                  className="h-8.5 text-xs font-mono"
                />
                {selectedEmployee && selectedEmployee.childrenCount > 0 && (
                  <span className="text-[10px] text-emerald-700 mt-0.5 block font-mono">
                    {toFa(selectedEmployee.childrenCount)} فرزند ={" "}
                    {money(childTotal)} ریال
                  </span>
                )}
              </div>

              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  حق عائله‌مندی (تأهل)
                </label>
                <Input
                  type="number"
                  min={0}
                  value={maritalAllowance}
                  onChange={(e) =>
                    setMaritalAllowance(Number(e.target.value) || 0)
                  }
                  className="h-8.5 text-xs font-mono"
                />
              </div>

              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  پایه سنوات تجمیعی
                </label>
                <Input
                  type="number"
                  min={0}
                  value={seniorityAllowance}
                  onChange={(e) =>
                    setSeniorityAllowance(Number(e.target.value) || 0)
                  }
                  className="h-8.5 text-xs font-mono"
                />
              </div>

              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  حق مسئولیت / سرپرستی
                </label>
                <Input
                  type="number"
                  min={0}
                  value={responsibilityAllowance}
                  onChange={(e) =>
                    setResponsibilityAllowance(Number(e.target.value) || 0)
                  }
                  className="h-8.5 text-xs font-mono"
                />
              </div>

              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  فوق‌العاده شغل و تخصص
                </label>
                <Input
                  type="number"
                  min={0}
                  value={specialAllowance}
                  onChange={(e) =>
                    setSpecialAllowance(Number(e.target.value) || 0)
                  }
                  className="h-8.5 text-xs font-mono"
                />
              </div>

              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  مدرک تحصیلی مندرج در حکم
                </label>
                <Input
                  value={educationDegree}
                  onChange={(e) => setEducationDegree(e.target.value)}
                  placeholder="لیسانس مهندسی صنایع"
                  className="h-8.5 text-xs"
                />
              </div>
            </div>

            {/* جمع ناخالص کل */}
            <div className="mt-2 p-3 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-between">
              <div>
                <span className="font-bold text-xs text-foreground block">
                  جمع کل ناخالص مستمر ماهانه حکم:
                </span>
                <span className="text-[10px] text-muted-foreground">
                  شامل مزد پایه + بن + مسکن + اولاد + تأهل + سنوات + مسئولیت + تخصص
                </span>
              </div>
              <div className="text-lg font-black font-mono text-primary">
                {money(totalMonthlyGross)} ریال
              </div>
            </div>
          </div>

          {/* تبصره‌ها */}
          <div>
            <label className="font-semibold text-muted-foreground block mb-1">
              شرایط، مفاد و توضیحات انضباطی حکم
            </label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="توضیحات و تعهدات..."
              className="text-xs resize-none rounded-lg"
            />
          </div>
        </div>

        <DialogFooter className="mt-4 gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="rounded-lg"
          >
            انصراف
          </Button>
          <Button
            size="sm"
            onClick={() => mutation.mutate()}
            disabled={
              mutation.isPending ||
              !employeeId ||
              !contractNumber.trim() ||
              baseDailySalary <= 0
            }
            className="gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-lg px-5 shadow-xs"
          >
            <CheckCircle2 className="size-3.5" />
            {mutation.isPending
              ? "در حال ثبت..."
              : editDecree
                ? "ذخیره تغییرات حکم"
                : "صدور رسمی حکم کارگزینی"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
