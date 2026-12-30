"use client";

import * as React from "react";
import { getPayrollAccounts } from "@/lib/api";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Coins,
  CreditCard,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Filter,
  PlusCircle,
  Sparkles,
  User,
  Building2,
  Calendar,
  Loader2,
  Check,
  X,
  RefreshCw,
  Wallet,
  Receipt,
  FileCheck,
} from "lucide-react";

import { getSalaryAdvances, submitAdvanceWithWorkflow, decideAdvanceWorkflow, markAdvancePaid } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import {
  buildAdvanceFingerprint,
  clearAdvanceIdempotencyKey,
  getOrCreateAdvanceIdempotencyKey,
  isDeterministicAdvanceError,
} from "./advance-idempotency";
import { EmployeeRow, SalaryAdvanceRow } from "@/lib/types";
import { convert, currencyConfig, unitLabel } from "@/lib/currency";
import { faDate, formatNumberFa, toFa } from "@/lib/format";
import { toJalali } from "@/lib/jalali";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/money-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { JalaliDateInput } from "@/components/jalali-date-input";

const ADVANCE_STATUS_META: Record<string, { label: string; badge: string }> = {
  PENDING: { label: "در انتظار بررسی", badge: "bg-amber-100 text-amber-800 border-amber-200" },
  APPROVED: { label: "تایید شده (آماده پرداخت)", badge: "bg-sky-100 text-sky-800 border-sky-200" },
  PAID: { label: "پرداخت شده", badge: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  DEDUCTED: { label: "کسر از فیش حقوقی", badge: "bg-purple-100 text-purple-800 border-purple-200" },
  REJECTED: { label: "رد شده", badge: "bg-rose-100 text-rose-800 border-rose-200" },
};

const PERSIAN_MONTHS = [
  "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
  "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"
];

function currentJalaliYearMonth(): { year: number; month: number } {
  try {
    const now = new Date();
    const y = Number(
      new Intl.DateTimeFormat("en-US-u-ca-persian", { year: "numeric" })
        .format(now)
        .replace(/\D/g, ""),
    );
    const m = Number(
      new Intl.DateTimeFormat("en-US-u-ca-persian", { month: "numeric" })
        .format(now)
        .replace(/\D/g, ""),
    );
    return {
      year: Number.isFinite(y) && y > 1300 ? y : toJalali(now).jy,
      month: Number.isFinite(m) && m >= 1 && m <= 12 ? m : toJalali(now).jm,
    };
  } catch {
    const j = toJalali(new Date());
    return { year: j.jy, month: j.jm };
  }
}

export function AdvancesTab({ employees }: { employees: EmployeeRow[] }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuthStore();
  const perms = user?.permissions ?? [];
  const isAdmin = user?.role === "ADMIN" || perms.includes("*");
  const canApproveHr =
    isAdmin || perms.includes("hr:manage") || perms.includes("hr:approve");
  const canPayTreasury =
    isAdmin || perms.includes("treasury:payroll_pay") || perms.includes("treasury:manage");
  const idempotencyScope = `admin-hr:${user?.id ?? "manager"}`;
  const initialJm = React.useMemo(() => currentJalaliYearMonth(), []);
  const panelUnit = currencyConfig().panel;
  const formatAdvanceMoney = (rialValue: number) =>
    formatNumberFa(Math.round(convert(rialValue, "RIAL", panelUnit)));

  const [selectedEmpFilter, setSelectedEmpFilter] = React.useState<string>("ALL");
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [selectedYear, setSelectedYear] = React.useState<string>(String(initialJm.year));
  const [selectedMonth, setSelectedMonth] = React.useState<string>("ALL");
  const [searchQuery, setSearchQuery] = React.useState("");

  // ثبت مساعده جدید
  const [isNewModalOpen, setIsNewModalOpen] = React.useState(false);
  const [manualEmpId, setManualEmpId] = React.useState("");
  const [manualAmount, setManualAmount] = React.useState<number>(0);
  const [manualYear, setManualYear] = React.useState<number>(initialJm.year);
  const [manualMonth, setManualMonth] = React.useState<number>(initialJm.month);
  const [manualMethod, setManualMethod] = React.useState("CARD");
  const [manualReason, setManualReason] = React.useState("");

  // ثبت واریز وجه یا تایید/رد
  const [targetAdvance, setTargetAdvance] = React.useState<SalaryAdvanceRow | null>(null);
  const [payDateInput, setPayDateInput] = React.useState(new Date().toISOString().slice(0, 10));
  const [treasuryAccountId,setAccount]=React.useState("");
  const accounts=useQuery({queryKey:["treasury-accounts","hr"],queryFn:()=>getPayrollAccounts(), enabled:canPayTreasury && !!targetAdvance});
  const [payTrackingCode, setPayTrackingCode] = React.useState("");

  const yearOptions = React.useMemo(() => {
    const base = initialJm.year;
    return [base + 1, base, base - 1, base - 2, base - 3];
  }, [initialJm.year]);

  const advancesQ = useQuery({
    queryKey: ["admin-advances", selectedEmpFilter, statusFilter, selectedYear, selectedMonth],
    queryFn: () =>
      getSalaryAdvances({
        employeeId: selectedEmpFilter !== "ALL" ? selectedEmpFilter : undefined,
        status: statusFilter !== "ALL" ? statusFilter : undefined,
        periodYear: selectedYear !== "ALL" ? Number(selectedYear) : undefined,
        periodMonth: selectedMonth !== "ALL" ? Number(selectedMonth) : undefined,
      }),
  });

  const decideStatusMut = useMutation({
    mutationFn: ({ id, action, comment }: { id: string; action: "APPROVE" | "REJECT"; comment?: string }) =>
      decideAdvanceWorkflow(id, {
        action,
        comment: comment?.trim() || (action === "REJECT" ? "عدم موافقت با مساعده" : undefined),
      }),
    onSuccess: (res, vars) => {
      const nextStatus = vars.action === "APPROVE" ? "APPROVED" : "REJECTED";
      const isFinalized = res?.finalized !== false;
      toast({
        title: "تصمیم مساعده ثبت شد",
        description: isFinalized
          ? `وضعیت به ${ADVANCE_STATUS_META[nextStatus]?.label || nextStatus} تغییر یافت و با کارتابل همگام شد.`
          : "تصمیم مرحله جاری ثبت شد و درخواست برای مرحله بعد در کارتابل باقی ماند.",
      });
      qc.invalidateQueries({ queryKey: ["admin-advances"] });
      qc.invalidateQueries({ queryKey: ["employee-summary"] });
      qc.invalidateQueries({ queryKey: ["office-kartabl"] });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در ثبت تصمیم مساعده",
        description: err.message || "عملیات با خطا مواجه شد.",
      });
    },
  });

  const payAdvanceMut = useMutation({
    mutationFn: ({ id, paidDate, trackingCode }: { id: string; paidDate?: string; trackingCode?: string }) =>
      markAdvancePaid(id, { paidDate, ...(treasuryAccountId?{treasuryAccountId}:{}), ...(trackingCode ? { trackingCode } : {}) }),
    onSuccess: () => {
      toast({
        title: "پرداخت مساعده ثبت شد",
        description: "وضعیت به پرداخت شده تغییر یافت.",
      });
      setTargetAdvance(null);
      setPayTrackingCode("");
      qc.invalidateQueries({ queryKey: ["admin-advances"] });
      qc.invalidateQueries({ queryKey: ["employee-summary"] });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در ثبت پرداخت خزانه",
        description: err.message || "عملیات پرداخت با خطا مواجه شد.",
      });
    },
  });

  const createMut = useMutation({
    mutationFn: submitAdvanceWithWorkflow,
    onSuccess: () => {
      clearAdvanceIdempotencyKey(idempotencyScope);
      toast({
        title: "درخواست مساعده ثبت شد",
        description: "درخواست مساعده در کارتابل اداری ثبت و برای بررسی ارجاع شد.",
      });
      setIsNewModalOpen(false);
      resetManualForm();
      qc.invalidateQueries({ queryKey: ["admin-advances"] });
      qc.invalidateQueries({ queryKey: ["office-kartabl"] });
      qc.invalidateQueries({ queryKey: ["employee-summary"] });
    },
    onError: (err: any) => {
      if (isDeterministicAdvanceError(err)) {
        clearAdvanceIdempotencyKey(idempotencyScope);
      }
      toast({
        variant: "destructive",
        title: "خطا در ثبت مساعده",
        description: err.message || "لطفاً اطلاعات را بازبینی فرمایید.",
      });
    },
  });

  function resetManualForm() {
    setManualEmpId("");
    setManualAmount(0);
    setManualReason("");
    setManualMethod("CARD");
  }

  function handleManualSubmit() {
    if (!manualEmpId) {
      toast({ variant: "destructive", title: "انتخاب پرسنل الزامی است" });
      return;
    }
    if (!manualAmount || manualAmount <= 0) {
      toast({ variant: "destructive", title: "مبلغ مساعده نامعتبر است" });
      return;
    }

    const fingerprint = buildAdvanceFingerprint({
      employeeId: manualEmpId,
      amountRial: manualAmount,
      periodYear: manualYear,
      periodMonth: manualMonth,
      paymentMethod: manualMethod,
      reason: manualReason,
    });
    const idempotencyKey = getOrCreateAdvanceIdempotencyKey(idempotencyScope, fingerprint);

    createMut.mutate({
      employeeId: manualEmpId,
      amount: manualAmount,
      periodYear: manualYear,
      periodMonth: manualMonth,
      reason: manualReason.trim() || undefined,
      paymentMethod: manualMethod,
      idempotencyKey,
    });
  }

  const allAdvances = advancesQ.data || [];
  const advancesErrorStatus =
    advancesQ.error && typeof advancesQ.error === "object"
      ? (advancesQ.error as { status?: unknown }).status
      : undefined;
  const isForbiddenError = advancesQ.isError && advancesErrorStatus === 403;
  const filteredAdvances = allAdvances.filter((a) => {
    if (!searchQuery) return true;
    const name = `${a.employee?.firstName || ""} ${a.employee?.lastName || ""}`.toLowerCase();
    const code = (a.employee?.personnelCode || "").toLowerCase();
    const reason = (a.reason || "").toLowerCase();
    const tracking = (a.trackingCode || "").toLowerCase();
    const q = searchQuery.toLowerCase();
    return name.includes(q) || code.includes(q) || reason.includes(q) || tracking.includes(q);
  });

  const pendingAdvances = allAdvances.filter((a) => a.status === "PENDING");
  const pendingAmount = pendingAdvances.reduce((s, a) => s + a.amount, 0);

  const paidAdvances = allAdvances.filter((a) => ["PAID", "DEDUCTED"].includes(a.status));
  const paidAmount = paidAdvances.reduce((s, a) => s + a.amount, 0);

  return (
    <div className="space-y-6">
      {/* ───────────────────────── کارت‌های آماری مساعده ───────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <Card className="border-amber-200/80 bg-amber-500/[0.04]">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs text-amber-800 font-bold">مساعده‌های در انتظار بررسی</p>
              <p className="text-lg font-black text-amber-700 font-mono">
                {advancesQ.isLoading ? (
                  "..."
                ) : advancesQ.isError ? (
                  "—"
                ) : (
                  <>
                    {formatAdvanceMoney(pendingAmount)}{" "}
                    <span className="text-[10px]">{unitLabel(panelUnit)}</span>
                  </>
                )}
              </p>
              <p className="text-[10px] text-amber-600 font-bold">
                {advancesQ.isLoading
                  ? "در حال بارگذاری..."
                  : advancesQ.isError
                    ? "نامشخص"
                    : `(${toFa(pendingAdvances.length)} فقره درخواست)`}
              </p>
            </div>
            <div className="size-11 rounded-2xl bg-amber-500/10 text-amber-700 flex items-center justify-center">
              <Clock className="size-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-emerald-200/80 bg-emerald-500/[0.04]">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs text-emerald-800 font-bold">پرداخت و کسر از فیش</p>
              <p className="text-lg font-black text-emerald-700 font-mono">
                {advancesQ.isLoading ? (
                  "..."
                ) : advancesQ.isError ? (
                  "—"
                ) : (
                  <>
                    {formatAdvanceMoney(paidAmount)}{" "}
                    <span className="text-[10px]">{unitLabel(panelUnit)}</span>
                  </>
                )}
              </p>
              <p className="text-[10px] text-emerald-600 font-bold">
                {advancesQ.isLoading
                  ? "در حال بارگذاری..."
                  : advancesQ.isError
                    ? "نامشخص"
                    : `(${toFa(paidAdvances.length)} فقره)`}
              </p>
            </div>
            <div className="size-11 rounded-2xl bg-emerald-500/10 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="size-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-blue-200/80 bg-blue-500/[0.04]">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs text-blue-800 font-bold">کسر خودکار از حقوق</p>
              <p className="text-xs text-muted-foreground leading-relaxed mt-1">
                تنها مساعده‌های پرداخت‌شده (PAID) به‌طور خودکار در ستون کسورات وام فیش حقوقی لحاظ می‌شوند.
              </p>
            </div>
            <div className="size-11 rounded-2xl bg-blue-500/10 text-blue-700 flex items-center justify-center">
              <Receipt className="size-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-purple-200/80 bg-purple-500/[0.04]">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs text-purple-800 font-bold">کل مساعده‌های ثبت‌شده</p>
              <p className="text-2xl font-black text-purple-700">
                {advancesQ.isLoading
                  ? "..."
                  : advancesQ.isError
                    ? "—"
                    : toFa(allAdvances.length)}
              </p>
            </div>
            <div className="size-11 rounded-2xl bg-purple-500/10 text-purple-700 flex items-center justify-center">
              <Coins className="size-6" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ───────────────────────── فیلترها و عملیات ───────────────────────── */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-card p-3 rounded-2xl border border-border/80 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          {/* فیلتر کارمند */}
          <Select value={selectedEmpFilter} onValueChange={setSelectedEmpFilter}>
            <SelectTrigger className="w-[180px] h-9 text-xs rounded-xl">
              <SelectValue placeholder="همه پرسنل" />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              <SelectItem value="ALL" className="text-xs">همه پرسنل</SelectItem>
              {employees.map((e) => (
                <SelectItem key={e.id} value={e.id} className="text-xs">
                  {e.firstName} {e.lastName} ({e.personnelCode})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* فیلتر سال */}
          <Select value={selectedYear} onValueChange={setSelectedYear}>
            <SelectTrigger className="w-[115px] h-9 text-xs rounded-xl font-mono">
              <SelectValue placeholder="همه سال‌ها" />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              <SelectItem value="ALL" className="text-xs">همه سال‌ها</SelectItem>
              {yearOptions.map((y) => (
                <SelectItem key={y} value={String(y)} className="text-xs font-mono">
                  {toFa(y)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* فیلتر ماه */}
          <Select value={selectedMonth} onValueChange={setSelectedMonth}>
            <SelectTrigger className="w-[120px] h-9 text-xs rounded-xl">
              <SelectValue placeholder="همه ماه‌ها" />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              <SelectItem value="ALL" className="text-xs">همه ماه‌ها</SelectItem>
              {PERSIAN_MONTHS.map((m, idx) => (
                <SelectItem key={idx + 1} value={String(idx + 1)} className="text-xs">
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* فیلتر وضعیت */}
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[150px] h-9 text-xs rounded-xl">
              <SelectValue placeholder="همه وضعیت‌ها" />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              <SelectItem value="ALL" className="text-xs">همه وضعیت‌ها</SelectItem>
              <SelectItem value="PENDING" className="text-xs">منتظر بررسی</SelectItem>
              <SelectItem value="APPROVED" className="text-xs">تایید شده</SelectItem>
              <SelectItem value="PAID" className="text-xs">پرداخت شده</SelectItem>
              <SelectItem value="DEDUCTED" className="text-xs">کسر از فیش</SelectItem>
              <SelectItem value="REJECTED" className="text-xs">رد شده</SelectItem>
            </SelectContent>
          </Select>

          {/* جستجو */}
          <div className="relative min-w-[200px] flex-1">
            <Search className="size-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="جستجو در نام، علت یا شماره پیگیری..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 pr-9 pl-3 text-xs rounded-xl"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => qc.invalidateQueries({ queryKey: ["admin-advances"] })}
            className="h-9 rounded-xl text-xs gap-1.5"
          >
            <RefreshCw className="size-3.5" />
            به‌روزرسانی
          </Button>

          <Button
            size="sm"
            onClick={() => setIsNewModalOpen(true)}
            className="h-9 rounded-xl text-xs font-bold gap-1.5 shadow-sm bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <PlusCircle className="size-4" />
            ثبت مساعده جدید
          </Button>
        </div>
      </div>

      {/* ───────────────────────── جدول مساعده‌ها ───────────────────────── */}
      <Card className="rounded-2xl border-border/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="bg-muted/50 border-b border-border/80 text-muted-foreground font-bold">
              <tr>
                <th className="p-3 text-start">پرسنل</th>
                <th className="p-3 text-start">مبلغ مساعده</th>
                <th className="p-3 text-start">دوره فیش حقوق</th>
                <th className="p-3 text-start">علت و توضیحات</th>
                <th className="p-3 text-center">شیوه پرداخت</th>
                <th className="p-3 text-center">وضعیت</th>
                <th className="p-3 text-start">رهگیری واریز</th>
                <th className="p-3 text-center">عملیات مدیریت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {advancesQ.isLoading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-muted-foreground">
                    <Loader2 className="size-6 animate-spin mx-auto mb-2 text-primary" />
                    در حال بارگذاری لیست مساعده‌ها...
                  </td>
                </tr>
              ) : isForbiddenError ? (
                <tr data-testid="advances-forbidden-state">
                  <td colSpan={8} className="py-12 text-center">
                    <p className="text-amber-700 font-bold">
                      دسترسی غیرمجاز — شما مجوز مشاهده فهرست مساعده‌ها را ندارید.
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      {advancesQ.error instanceof Error ? advancesQ.error.message : "خطای ۴۰۳"}
                    </p>
                  </td>
                </tr>
              ) : advancesQ.isError ? (
                <tr data-testid="advances-error-state">
                  <td colSpan={8} className="py-12 text-center space-y-2">
                    <p className="text-destructive font-bold">
                      خطا در دریافت فهرست مساعده‌ها: {advancesQ.error instanceof Error ? advancesQ.error.message : "خطای نامشخص"}
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => advancesQ.refetch()}
                      className="h-8 rounded-xl text-xs font-bold gap-1"
                    >
                      <RefreshCw className="size-3.5" />
                      تلاش مجدد
                    </Button>
                  </td>
                </tr>
              ) : filteredAdvances.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-muted-foreground">
                    هیچ موردی با فیلترهای جاری یافت نشد.
                  </td>
                </tr>
              ) : (
                filteredAdvances.map((adv) => {
                  const meta = ADVANCE_STATUS_META[adv.status] || { label: adv.status, badge: "bg-gray-100 text-gray-800" };

                  return (
                    <tr key={adv.id} className="hover:bg-muted/30 transition-colors">
                      {/* پرسنل */}
                      <td className="p-3">
                        <div className="font-bold text-foreground">
                          {adv.employee?.firstName} {adv.employee?.lastName}
                        </div>
                        <div className="text-[10px] text-muted-foreground font-mono flex items-center gap-1.5 mt-0.5">
                          <span>کد: {adv.employee?.personnelCode}</span>
                          <span>•</span>
                          <span>{adv.employee?.jobTitle}</span>
                        </div>
                      </td>

                      {/* مبلغ */}
                      <td className="p-3 font-mono">
                        <div className="font-black text-foreground text-sm">
                          {formatAdvanceMoney(adv.amount)} <span className="text-[10px] font-normal">{unitLabel(panelUnit)}</span>
                        </div>
                      </td>

                      {/* دوره */}
                      <td className="p-3">
                        <div className="font-bold text-foreground">
                          {PERSIAN_MONTHS[adv.periodMonth - 1]} {toFa(adv.periodYear)}
                        </div>
                        <div className="text-[10px] text-muted-foreground font-mono mt-0.5">
                          ثبت: {faDate(adv.requestDate)}
                        </div>
                      </td>

                      {/* علت */}
                      <td className="p-3 max-w-[180px]">
                        <p className="truncate text-muted-foreground" title={adv.reason || ""}>
                          {adv.reason || "—"}
                        </p>
                      </td>

                      {/* شیوه پرداخت */}
                      <td className="p-3 text-center">
                        <Badge variant="outline" className="text-[10px]">
                          {adv.paymentMethod === "CARD" ? "کارت به کارت" :
                           adv.paymentMethod === "TRANSFER" ? "پایا / شبا" :
                           adv.paymentMethod === "CASH" ? "نقدی" : adv.paymentMethod}
                        </Badge>
                      </td>

                      {/* وضعیت */}
                      <td className="p-3 text-center">
                        <Badge variant="outline" className={cn("text-[10px] font-bold px-2 py-0.5", meta.badge)}>
                          {meta.label}
                        </Badge>
                      </td>

                      {/* رهگیری واریز */}
                      <td className="p-3">
                        {adv.trackingCode ? (
                          <div className="font-mono text-[11px] font-bold text-emerald-800">
                            پیگیری: {adv.trackingCode}
                            {adv.paidDate && (
                              <div className="text-[10px] text-muted-foreground font-normal">
                                واریز: {faDate(adv.paidDate)}
                              </div>
                            )}
                          </div>
                        ) : ["PAID", "DEDUCTED"].includes(adv.status) ? (
                          <div className="font-mono text-[11px] text-emerald-800">
                            {adv.paidDate ? `واریز: ${faDate(adv.paidDate)}` : "پرداخت ثبت‌شده"}
                          </div>
                        ) : (
                          <span className="text-muted-foreground/40 text-[10px]">در انتظار واریز</span>
                        )}
                      </td>

                      {/* عملیات */}
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          {adv.status === "PENDING" && (
                            canApproveHr ? (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => decideStatusMut.mutate({ id: adv.id, action: "APPROVE" })}
                                  className="h-7 px-2 text-[11px] font-bold text-sky-700 border-sky-300 hover:bg-sky-50 gap-1"
                                >
                                  <Check className="size-3" />
                                  تایید
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => decideStatusMut.mutate({ id: adv.id, action: "REJECT" })}
                                  className="h-7 px-2 text-[11px] font-bold text-rose-700 border-rose-300 hover:bg-rose-50 gap-1"
                                >
                                  <X className="size-3" />
                                  رد
                                </Button>
                              </>
                            ) : (
                              <span className="text-[10px] text-muted-foreground">
                                در انتظار تأیید کارگزینی
                              </span>
                            )
                          )}

                          {adv.status === "APPROVED" && (
                            canPayTreasury ? (
                              <Button
                                size="sm"
                                onClick={() => {
                                  setTargetAdvance(adv);
                                  setPayDateInput(new Date().toISOString().slice(0, 10));
                                  setAccount("");
                                  setPayTrackingCode("");
                                }}
                                className="h-7 px-2.5 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                              >
                                <CheckCircle2 className="size-3" />
                                ثبت واریز
                              </Button>
                            ) : (
                              <span className="text-[10px] text-muted-foreground">
                                نیازمند مجوز پرداخت خزانه
                              </span>
                            )
                          )}

                          {["PAID", "DEDUCTED"].includes(adv.status) && (
                            <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] gap-1">
                              <Check className="size-2.5" />
                              نهایی شده
                            </Badge>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ───────────────────────── دیالوگ ثبت مساعده جدید برای پرسنل ───────────────────────── */}
      <Dialog open={isNewModalOpen} onOpenChange={setIsNewModalOpen}>
        <DialogContent className="max-w-md w-full rounded-3xl p-5" dir="rtl">
          <DialogHeader className="text-start">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Coins className="size-5 text-emerald-600" />
              ثبت مساعده حقوق برای پرسنل
            </DialogTitle>
            <DialogDescription className="text-xs">
              مبلغ این مساعده در محاسبه فیش حقوقی دوره انتخابی به عنوان کسورات وام منظور می‌گردد.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-start">
            {/* انتخاب پرسنل */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">انتخاب پرسنل:</Label>
              <Select value={manualEmpId} onValueChange={setManualEmpId}>
                <SelectTrigger className="h-10 rounded-xl text-xs">
                  <SelectValue placeholder="انتخاب کارمند..." />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {employees.map((e) => (
                    <SelectItem key={e.id} value={e.id} className="text-xs">
                      {e.firstName} {e.lastName} ({e.jobTitle} - کد: {e.personnelCode})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* مبلغ */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">مبلغ مساعده ({unitLabel(panelUnit)}):</Label>
              <MoneyInput
                rialDisplayUnit={panelUnit}
                placeholder="۰"
                value={manualAmount}
                onChange={(n) => setManualAmount(Math.max(0, n))}
                className="h-10 rounded-xl text-xs font-bold font-mono text-start"
              />
            </div>

            {/* دوره فیش حقوقی */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">ماه فیش حقوقی:</Label>
                <Select value={String(manualMonth)} onValueChange={(v) => setManualMonth(Number(v))}>
                  <SelectTrigger className="h-10 rounded-xl text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {PERSIAN_MONTHS.map((m, idx) => (
                      <SelectItem key={idx + 1} value={String(idx + 1)} className="text-xs">
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold">سال:</Label>
                <Input
                  type="number"
                  value={manualYear}
                  onChange={(e) => setManualYear(Number(e.target.value))}
                  className="h-10 rounded-xl text-xs font-bold font-mono"
                />
              </div>
            </div>

            {/* روش پرداخت */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">روش پرداخت:</Label>
              <Select value={manualMethod} onValueChange={setManualMethod}>
                <SelectTrigger className="h-10 rounded-xl text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="CARD" className="text-xs">کارت به کارت</SelectItem>
                  <SelectItem value="TRANSFER" className="text-xs">شبا / ساتنا</SelectItem>
                  <SelectItem value="CASH" className="text-xs">نقدی صندوق</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">علت و توضیحات:</Label>
              <Textarea
                placeholder="توضیحات مساعده..."
                rows={2}
                value={manualReason}
                onChange={(e) => setManualReason(e.target.value)}
                className="rounded-xl text-xs resize-none"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t border-border/40">
            <Button
              variant="outline"
              onClick={() => setIsNewModalOpen(false)}
              className="rounded-xl text-xs font-bold h-10"
            >
              انصراف
            </Button>
            <Button
              onClick={handleManualSubmit}
              disabled={createMut.isPending}
              className="rounded-xl text-xs font-bold h-10 gap-1.5 shadow-sm bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {createMut.isPending && <Loader2 className="size-3.5 animate-spin" />}
              ثبت و صدور مساعده
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ───────────────────────── دیالوگ ثبت واریز مساعده ───────────────────────── */}
      <Dialog open={!!targetAdvance} onOpenChange={(open) => !open && setTargetAdvance(null)}>
        <DialogContent className="max-w-md w-full rounded-3xl p-5" dir="rtl">
          <DialogHeader className="text-start">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <CheckCircle2 className="size-5 text-emerald-600" />
              تایید واریز وجه مساعده به پرسنل
            </DialogTitle>
            <DialogDescription className="text-xs">
              مبلغ {targetAdvance ? formatAdvanceMoney(targetAdvance.amount) : "۰"} {unitLabel(panelUnit)} به حساب {targetAdvance?.employee?.firstName} {targetAdvance?.employee?.lastName}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-start">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">تاریخ واریز وجه (شمسی):</Label>
              <JalaliDateInput
                value={payDateInput}
                onChange={(val) => setPayDateInput(val || "")}
              />
            </div>
            <div className="space-y-1.5">
              {accounts.error && <p role="alert">{String(accounts.error)}</p>}
              <select className="w-full border rounded p-2 bg-background" aria-label="حساب پرداخت" value={treasuryAccountId} onChange={e=>setAccount(e.target.value)}>
                <option value="">حساب پرداخت را انتخاب کنید</option>
                {accounts.data?.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
              <Label className="text-xs font-bold">شماره پیگیری بانکی (اختیاری):</Label>
              <Input
                type="text"
                placeholder="شماره ارجاع / پیگیری..."
                value={payTrackingCode}
                onChange={(e) => setPayTrackingCode(e.target.value)}
                className="h-10 rounded-xl text-xs font-mono"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t border-border/40">
            <Button
              variant="outline"
              onClick={() => setTargetAdvance(null)}
              className="rounded-xl text-xs font-bold h-10"
            >
              انصراف
            </Button>
            <Button
              onClick={() => {
                if (!targetAdvance) return;
                const parsed = payDateInput ? new Date(payDateInput) : null;
                if (!parsed || Number.isNaN(parsed.getTime())) {
                  toast({ variant: "destructive", title: "تاریخ واریز معتبر نیست" });
                  return;
                }
                payAdvanceMut.mutate({
                  id: targetAdvance.id,
                  paidDate: parsed.toISOString(),
                  trackingCode: payTrackingCode.trim() || undefined,
                });
              }}
              disabled={payAdvanceMut.isPending}
              className="rounded-xl text-xs font-bold h-10 gap-1.5 shadow-sm bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {payAdvanceMut.isPending && <Loader2 className="size-3.5 animate-spin" />}
              تایید واریز وجه
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
