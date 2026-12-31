"use client";

import { PayaReviewDialog } from "./paya-review-dialog";
import { requestPayaExport } from "./paya-export";
import { usePageTab } from "@/hooks/use-page-tab";
import * as React from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Award,
  BadgeCheck,
  Building2,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Coins,
  CreditCard,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Filter,
  HardHat,
  Layers,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  User,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";

import {
  calculatePayrollSlip,
  downloadPayrollWorkbook, finalizePayrollPeriod, batchCalculatePayrollSlips,
  createDepartment,
  updateDepartment,
  createPayrollPeriod,
  getAvailableEmployeeAccounts,
  getDepartments,
  getEmployees,
  getContracts,
  getHrRulingTypes,
  getPayrollPeriods,
  getPayrollSetting,
  getPayrollSlips,
  getHrStats,
  getTaminDiskette,
  getPayaPaymentFile,
  deleteEmployee,
  deleteContract,
} from "@/lib/api";
import { faDate, money, toFa } from "@/lib/format";
import { jalaliMonthLength, toGregorian } from "@/lib/jalali";
import { cn } from "@/lib/utils";
import type {
  DepartmentRow,
  EmployeeContractRow,
  EmployeeRow,
  HrRulingTypeRow,
  PayrollPeriodRow,
  PayrollSlipRow,
} from "@/lib/types";

import { PageHeader } from "@/components/page-header";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/lib/auth-store";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { EmployeeDialog } from "./employee-dialog";
import { DecreeDialog } from "./decree-dialog";
import { DecreePrintDialog } from "./decree-print-dialog";
import { PayslipPrintDialog } from "./payslip-print-dialog";
import { ReverseSalaryDialog } from "./reverse-salary-dialog";
import { EditSlipDialog } from "./edit-slip-dialog";
import { PayrollSettingsDialog } from "./payroll-settings-dialog";
import { LeavesTab } from "./leaves-tab";
import { AdvancesTab } from "./advances-tab";
import { AttendanceTab } from "./attendance-tab";
import { RulingTypesSettingsTab } from "./ruling-types-settings-tab";

const DECREE_TYPE_LABELS: Record<string, string> = {
  INITIAL: "استخدام اولیه",
  ANNUAL_INCREASE: "افزایش سالانه",
  PROMOTION: "ارتقای رتبه",
  TITLE_CHANGE: "تغییر سمت",
  TRANSFER: "انتقال واحد",
  RENEWAL: "تمدید قرارداد",
  TERMINATION: "خاتمه خدمت",
};

/** پیام خطای سرور (ApiException) را برای نمایش در toast آماده می‌کند. */
function apiErrorMessage(err: unknown): string {
  return err instanceof Error && err.message ? err.message : "خطای غیرمنتظره رخ داد";
}

export default function HrPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const user = useAuthStore((s) => s.user);

  // همان سیاست گارد سمت API: ADMIN همیشه؛
  // hr:view/hr:manage/* برای پرونده‌ها و احکام؛ hr:payroll/hr:manage/* برای حقوق و دستمزد.
  const canViewHr = React.useMemo(() => {
    if (!user) return false;
    if (user.role === "ADMIN") return true;
    const perms = user.permissions ?? [];
    return perms.includes("*") || perms.includes("hr:view") || perms.includes("hr:manage");
  }, [user]);

  const canViewPayroll = React.useMemo(() => {
    if (!user) return false;
    if (user.role === "ADMIN") return true;
    const perms = user.permissions ?? [];
    return perms.includes("*") || perms.includes("hr:payroll") || perms.includes("hr:manage");
  }, [user]);

  const canAccessHr = canViewHr || canViewPayroll;

  const canManageHr = React.useMemo(() => {
    if (!user) return false;
    if (user.role === "ADMIN") return true;
    const perms = user.permissions ?? [];
    return perms.includes("*") || perms.includes("hr:manage");
  }, [user]);

  const canApproveHr = React.useMemo(() => {
    if (!user) return false;
    if (user.role === "ADMIN") return true;
    const perms = user.permissions ?? [];
    return perms.includes("*") || perms.includes("hr:manage") || perms.includes("hr:approve");
  }, [user]);

  const allowedTabs = React.useMemo(() => {
    const tabs: string[] = [];
    if (canViewHr) tabs.push("employees", "attendance", "decrees", "departments");
    if (canViewPayroll) tabs.push("payroll");
    if (canViewHr) tabs.push("leaves", "advances", "settings");
    return tabs;
  }, [canViewHr, canViewPayroll]);

  const defaultTab = canViewHr ? "employees" : "payroll";
  const [activeTab, setActiveTab] = usePageTab(
    defaultTab,
    allowedTabs.length > 0 ? allowedTabs : ["payroll"],
  );
  const [searchTerm, setSearchTerm] = React.useState("");
  const [departmentFilter, setDepartmentFilter] = React.useState<string>("ALL");
  const [decreeTypeFilter, setDecreeTypeFilter] = React.useState<string>("ALL");
  const [selectedPeriodId, setSelectedPeriodId] = React.useState<string | null>(null);

  // دیالوگ‌های پرسنل
  const [isNewEmployeeOpen, setIsNewEmployeeOpen] = React.useState(false);
  const [editingEmployee, setEditingEmployee] = React.useState<EmployeeRow | null>(null);

  // دیالوگ‌های حکم کارگزینی
  const [isNewDecreeOpen, setIsNewDecreeOpen] = React.useState(false);
  const [preselectedEmployeeId, setPreselectedEmployeeId] = React.useState<string | null>(null);
  const [editingDecree, setEditingDecree] = React.useState<EmployeeContractRow | null>(null);
  const [printDecree, setPrintDecree] = React.useState<EmployeeContractRow | null>(null);

  // دیالوگ‌های فیش حقوقی
  const [printSlip, setPrintSlip] = React.useState<PayrollSlipRow | null>(null);
  const [returnSlip, setReturnSlip] = React.useState<PayrollSlipRow | null>(null);
  const [editingSlip, setEditingSlip] = React.useState<PayrollSlipRow | null>(null);
  const [isCalcSlipOpen, setIsCalcSlipOpen] = React.useState(false);
  const [selectedEmployeeForSlip, setSelectedEmployeeForSlip] = React.useState<string>("");
  const [isBatchCalcOpen, setIsBatchCalcOpen] = React.useState(false);

  // دیالوگ‌های دپارتمان و دوره
  const [isNewDepartmentOpen, setIsNewDepartmentOpen] = React.useState(false);
  const [editingDepartment, setEditingDepartment] = React.useState<DepartmentRow | null>(null);
  const [isNewPeriodOpen, setIsNewPeriodOpen] = React.useState(false);
  const [isDownloadingTamin, setIsDownloadingTamin] = React.useState(false);
  const [isDownloadingPaya, setIsDownloadingPaya] = React.useState(false);
  const [isPayrollSettingsOpen, setIsPayrollSettingsOpen] = React.useState(false);

  function triggerDownload(content: string, filename: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function handleDownloadTaminDiskette() {
    if (!effectivePeriodId) return;
    setIsDownloadingTamin(true);
    try {
      const res = await getTaminDiskette(effectivePeriodId);
      triggerDownload(res.dskworContent, res.dskworFilename, "text/plain;charset=utf-8");
      setTimeout(() => {
        triggerDownload(res.dskkarContent, res.dskkarFilename, "text/plain;charset=utf-8");
      }, 500);
      toast({
        title: "دیسکت بیمه تأمین اجتماعی آماده شد",
        description: `فایل‌های ${res.dskworFilename} و ${res.dskkarFilename} برای ${toFa(res.insuredCount)} نفر بیمه‌شده دانلود شدند.`,
      });
    } catch (err: any) {
      toast({
        title: "خطا در تولید دیسکت بیمه",
        description: err?.message || "مشکلی در تولید فایل‌های بیمه رخ داد.",
        variant: "destructive",
      });
    } finally {
      setIsDownloadingTamin(false);
    }
  }

  async function handleDownloadPayaFile() {
    if (!effectivePeriodId) return;
    setIsDownloadingPaya(true);
    try {
      const res = await requestPayaExport(
        previousId => getPayaPaymentFile(effectivePeriodId, previousId),
        message => window.confirm(message),
      );
      if (!res) return;
      triggerDownload(res.csvContent, res.fileName, "text/csv;charset=utf-8");
      toast({
        title: "فایل واریز گروهی شبا (پایا) دانلود شد",
        description:
          `شامل ${toFa(res.recordCount)} رکورد به مبلغ ${money(res.totalAmount)} ریال.` +
          (res.skippedPaidCount && res.skippedPaidCount > 0
            ? ` (${toFa(res.skippedPaidCount)} فیش پرداخت‌شده قبلی حذف شد)`
            : "") +
          (res.missingIbanCount > 0 ? ` (توجه: ${toFa(res.missingIbanCount)} نفر شبای معتبر نداشتند و به فایل اضافه نشدند)` : ""),
      });
    } catch (err: any) {
      toast({
        title: "خطا در تولید فایل پایا",
        description: err?.message || "مشکلی در تولید فایل بانکی رخ داد.",
        variant: "destructive",
      });
    } finally {
      setIsDownloadingPaya(false);
    }
  }

  // فرم‌های جانبی
  const [depForm, setDepForm] = React.useState({
    name: "",
    code: "",
    description: "",
    managerUserId: "", managerName: "",
  });

  const [periodForm, setPeriodForm] = React.useState({
    year: 1405,
    month: 8,
    title: "حقوق و دستمزد آبان ۱۴۰۵",
  });

  const [slipForm, setSlipForm] = React.useState({
    workingDays: "",
    overtimeHours: "", delayHours: "", absenceDays: "", holidayHours: "", nightShiftHours: "", missionAllowance: "", bonusAndPerks: "",
    loanDeductions: 0,
    otherDeductions: 0,
  });

  // کوئری‌ها
  const { data: stats, refetch: refetchStats } = useQuery({
    queryKey: ["hr-stats"],
    queryFn: getHrStats,
    refetchInterval: 8000,
    enabled: canViewHr,
  });

  const { data: employees = [], refetch: refetchEmployees } = useQuery({
    queryKey: ["employees", searchTerm, departmentFilter],
    queryFn: () =>
      getEmployees({
        search: searchTerm || undefined,
        departmentId: departmentFilter !== "ALL" ? departmentFilter : undefined,
      }),
    enabled: canViewHr,
  });

  // فهرست کامل و بدون فیلترِ پرسنل برای تب‌های مرخصی، مساعده، احکام و صدور فیش
  const { data: allEmployees = [] } = useQuery({
    queryKey: ["employees", "all"],
    queryFn: () => getEmployees(),
    enabled: canViewHr || canViewPayroll,
  });

  const { data: contracts = [], refetch: refetchContracts } = useQuery({
    queryKey: ["contracts"],
    queryFn: () => getContracts(),
    refetchInterval: 8000,
    enabled: canViewHr,
  });

  const {data: freeAccounts=[]}=useQuery({
    queryKey:["hr-free-accounts"],queryFn:()=>getAvailableEmployeeAccounts(),enabled:isNewDepartmentOpen,
  });
  const managerOptions=[
    ...employees.filter(e=>e.userId).map(e=>({id:e.userId!,name:e.firstName+" "+e.lastName})),
    ...freeAccounts.map(u=>({id:u.id,name:u.fullName||u.username})),
  ];
  const { data: departments = [], refetch: refetchDepartments } = useQuery({
    queryKey: ["departments"],
    queryFn: getDepartments,
    enabled: canViewHr,
  });

  const { data: rulingTypes = [] } = useQuery<HrRulingTypeRow[]>({
    queryKey: ["hr-ruling-types"],
    queryFn: () => getHrRulingTypes(),
    enabled: canViewHr,
  });

  const decreeLabelMap = React.useMemo(() => {
    const map: Record<string, string> = { ...DECREE_TYPE_LABELS };
    for (const r of rulingTypes) {
      if (r.category === "DECREE") {
        map[r.code] = r.label;
      }
    }
    return map;
  }, [rulingTypes]);

  const { data: periods = [], refetch: refetchPeriods } = useQuery({
    queryKey: ["payroll-periods"],
    queryFn: getPayrollPeriods,
    enabled: canViewPayroll,
  });

  const effectivePeriodId = selectedPeriodId ?? periods[0]?.id ?? null;

  const { data: slips = [], refetch: refetchSlips } = useQuery({
    queryKey: ["payroll-slips", effectivePeriodId],
    queryFn: () => (effectivePeriodId ? getPayrollSlips(effectivePeriodId) : Promise.resolve([])),
    enabled: canViewPayroll && !!effectivePeriodId,
  });

  const activePeriod = periods.find((p) => p.id === effectivePeriodId);

  const { data: activePayrollSetting } = useQuery({
    queryKey: ["payroll-setting", activePeriod?.year ?? 1405],
    queryFn: () => getPayrollSetting(activePeriod?.year ?? 1405),
    enabled: canAccessHr,
  });
  const standardDaysForPeriod =
    activePayrollSetting?.standardWorkingDaysPerMonth &&
    activePayrollSetting.standardWorkingDaysPerMonth > 0
      ? activePayrollSetting.standardWorkingDaysPerMonth
      : 30;
  function resetSlipForm() {
    setSelectedEmployeeForSlip("");
    setSlipForm({
      workingDays: "",
      overtimeHours: "", delayHours: "", absenceDays: "", holidayHours: "", nightShiftHours: "", missionAllowance: "", bonusAndPerks: "",
      loanDeductions: 0,
      otherDeductions: 0,
    });
  }
  const activeWorkerInsPct =
    Math.round((activePayrollSetting?.workerInsuranceRate ?? 0.07) * 1000) / 10;
  const activeEmployerInsPct =
    Math.round((activePayrollSetting?.employerInsuranceRate ?? 0.23) * 1000) / 10;

  // میوتیشن‌ها
  const deleteEmpMutation = useMutation({
    mutationFn: (id: string) => deleteEmployee(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      queryClient.invalidateQueries({ queryKey: ["hr-stats"] });
      toast({ title: "وضعیت پرسنل به‌روز شد", description: "پرونده پرسنلی غیرفعال/خاتمه خدمت گردید." });
    },
  });

  const deleteContractMutation = useMutation({
    mutationFn: (id: string) => deleteContract(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["contracts"] });
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      queryClient.invalidateQueries({ queryKey: ["hr-stats"] });
      toast({ title: "حکم کارگزینی حذف شد" });
    },
    onError: (err) => {
      toast({
        variant: "destructive",
        title: "حذف حکم انجام نشد",
        description: apiErrorMessage(err),
      });
    },
  });

  const createDepMutation = useMutation({
    mutationFn: () => {
      if (editingDepartment) {
        return updateDepartment(editingDepartment.id, depForm);
      }
      return createDepartment(depForm);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["departments"] });
      queryClient.invalidateQueries({ queryKey: ["hr-stats"] });
      setIsNewDepartmentOpen(false);
      setEditingDepartment(null);
      setDepForm({ name: "", code: "", description: "", managerUserId: "", managerName: "" });
      toast({ title: "واحد سازمانی ثبت/ویرایش شد" });
    },
  });

  const createPeriodMutation = useMutation({
    mutationFn: () => createPayrollPeriod(periodForm),
    onSuccess: (newPer) => {
      queryClient.invalidateQueries({ queryKey: ["payroll-periods"] });
      setSelectedPeriodId(newPer.id);
      setIsNewPeriodOpen(false);
      toast({ title: "دوره حقوق جدید ایجاد شد" });
    },
  });

  const calcSlipMutation = useMutation({
    mutationFn: () => {
      if (!effectivePeriodId || !selectedEmployeeForSlip) {
        throw new Error("دوره یا پرسنل انتخاب نشده است");
      }
      return calculatePayrollSlip({
        periodId: effectivePeriodId,
        employeeId: selectedEmployeeForSlip,
        ...(slipForm.workingDays.trim() !== ""
          ? { workingDays: Number(slipForm.workingDays) }
          : {}),
        ...Object.fromEntries(Object.entries(slipForm).filter(([key,value])=>key!=="workingDays" && value!=="").map(([key,value])=>[key,Number(value)])),
        loanDeductions: Number(slipForm.loanDeductions),
        otherDeductions: Number(slipForm.otherDeductions),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["payroll-slips", effectivePeriodId] });
      queryClient.invalidateQueries({ queryKey: ["payroll-periods"] });
      setIsCalcSlipOpen(false);
      resetSlipForm();
      toast({ title: "فیش حقوقی با موفقیت صادر شد" });
    },
    onError: (err) => {
      toast({
        variant: "destructive",
        title: "محاسبهٔ فیش انجام نشد",
        description: apiErrorMessage(err),
      });
    },
  });

  const batchCalcMutation = useMutation({
    mutationFn: () => {
      if (!effectivePeriodId) throw new Error("دوره‌ای انتخاب نشده است");
      return batchCalculatePayrollSlips({
        periodId: effectivePeriodId,
        defaultWorkingDays: standardDaysForPeriod,
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["payroll-slips", effectivePeriodId] });
      queryClient.invalidateQueries({ queryKey: ["payroll-periods"] });
      setIsBatchCalcOpen(false);
      toast({ title: "محاسبه دسته‌جمعی تکمیل شد", description: res.message });
    },
    onError: (err) => {
      toast({
        variant: "destructive",
        title: "محاسبهٔ دسته‌جمعی انجام نشد",
        description: apiErrorMessage(err),
      });
    },
  });

  // فیلتر احکام کارگزینی
  const filteredContracts = contracts.filter((c) => {
    if (decreeTypeFilter !== "ALL" && c.decreeType !== decreeTypeFilter) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      const empName = `${c.employee?.firstName || ""} ${c.employee?.lastName || ""}`.toLowerCase();
      const code = (c.contractNumber || "").toLowerCase();
      const title = (c.decreeTitle || "").toLowerCase();
      return empName.includes(q) || code.includes(q) || title.includes(q);
    }
    return true;
  });

  if (!canAccessHr) {
    return (
      <div className="flex flex-col gap-5 p-5 sm:p-6">
        <PageHeader
          title="مدیریت منابع انسانی، پرونده پرسنلی و احکام کارگزینی"
          description="سامانه هوشمند صدور احکام استخدامی، پرونده الکترونیک و محاسبه فیش حقوقی"
          icon={Users}
        />
        <Card className="p-6 text-sm leading-7 text-muted-foreground">
          برای مشاهدهٔ این بخش به مجوز «مشاهدهٔ کارگزینی» (hr:view) یا «حقوق و دستمزد» (hr:payroll)
          نیاز دارید. برای دریافت دسترسی با مدیر ارشد سامانه تماس بگیرید.
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 transition-all select-none">
      <PageHeader
        title="مدیریت منابع انسانی، پرونده پرسنلی و احکام کارگزینی"
        description="سامانه صدور احکام استخدامی، افزایش سالانه شورای عالی کار، پرونده الکترونیک و محاسبه فیش حقوقی"
        icon={Users}
        onRefresh={() => {
          if (canViewHr) {
            refetchStats();
            refetchEmployees();
            refetchContracts();
            refetchDepartments();
          }
          if (canViewPayroll) {
            refetchPeriods();
            refetchSlips();
          }
        }}
        actions={
          <div className="flex items-center gap-2">
            {activeTab === "employees" && (
              <Button
                size="sm"
                onClick={() => {
                  setEditingEmployee(null);
                  setIsNewEmployeeOpen(true);
                }}
                className="gap-1.5 text-xs h-8 bg-primary hover:bg-primary/90 text-primary-foreground font-bold shadow-xs"
              >
                <UserPlus className="size-3.5" />
                استخدام و ثبت پرسنل جدید
              </Button>
            )}

            {activeTab === "decrees" && (
              <Button
                size="sm"
                onClick={() => {
                  setEditingDecree(null);
                  setPreselectedEmployeeId(null);
                  setIsNewDecreeOpen(true);
                }}
                className="gap-1.5 text-xs h-8 bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs"
              >
                <FileCheck2 className="size-3.5" />
                صدور حکم کارگزینی جدید
              </Button>
            )}

            {activeTab === "departments" && (
              <Button
                size="sm"
                onClick={() => {
                  setEditingDepartment(null);
                  setDepForm({ name: "", code: "", description: "", managerUserId: "", managerName: "" });
                  setIsNewDepartmentOpen(true);
                }}
                className="gap-1.5 text-xs h-8 bg-primary hover:bg-primary/90 text-primary-foreground font-bold shadow-xs"
              >
                <Plus className="size-3.5" />
                واحد سازمانی جدید
              </Button>
            )}

            {activeTab === "payroll" && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsNewPeriodOpen(true)}
                  className="gap-1.5 text-xs h-8"
                >
                  <Calendar className="size-3.5" />
                  دوره حقوق جدید
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsPayrollSettingsOpen(true)}
                  className="gap-1.5 text-xs h-8"
                  title="ویرایش قوانین، درصدهای بیمه (۲۳٪/۷٪)، ضرایب، مرخصی و مالیات همان سال"
                >
                  <SlidersHorizontal className="size-3.5" />
                  قوانین و نرخ‌های حقوق
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setIsBatchCalcOpen(true)}
                  className="gap-1.5 text-xs h-8 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 font-bold"
                >
                  <Sparkles className="size-3.5 text-amber-500" />
                  محاسبه دسته‌جمعی پرسنل
                </Button>

                <Button
                  size="sm"
                  onClick={() => {
                    resetSlipForm();
                    setIsCalcSlipOpen(true);
                  }}
                  className="gap-1.5 text-xs h-8 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  <Plus className="size-3.5" />
                  محاسبه فیش تکی
                </Button>
              </>
            )}
          </div>
        }
      />

      {/* ۱. کارت‌های شاخص عملکرد (KPI Cards) با هاور مدرن و ریتم بصری دقیق */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {canViewHr && (
          <>
            {/* کل پرسنل شاغل */}
            <div className="kardo-card-interactive flex flex-col justify-between p-4.5 bg-gradient-to-br from-card via-card to-blue-500/5 border-border/80">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground">پرسنل شاغل و فعال</span>
                <div className="rounded-xl bg-blue-500/10 p-2.5 text-blue-600 ring-1 ring-blue-500/20 shadow-xs">
                  <Users className="size-4.5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-black tracking-tight text-foreground">
                  {toFa(stats?.totalActiveEmployees ?? employees.length)}{" "}
                  <span className="text-xs font-normal text-muted-foreground">نفر مستخدم</span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground pt-1.5 border-t border-border/40">
                  <span>بیمه‌شدگان تأمین اجتماعی:</span>
                  <span className="font-bold text-emerald-600 px-1.5 py-0.5 rounded bg-emerald-500/10">
                    {toFa(stats?.insuredCount ?? 0)} نفر
                  </span>
                </div>
              </div>
            </div>

            {/* احکام فعال کارگزینی */}
            <div className="kardo-card-interactive flex flex-col justify-between p-4.5 bg-gradient-to-br from-card via-card to-emerald-500/5 border-border/80">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground">احکام کارگزینی جاری</span>
                <div className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-600 ring-1 ring-emerald-500/20 shadow-xs">
                  <FileCheck2 className="size-4.5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-black text-emerald-600 tracking-tight">
                  {toFa(stats?.totalActiveContracts ?? contracts.filter((c) => c.isActive).length)}{" "}
                  <span className="text-xs font-normal text-muted-foreground">حکم معتبر</span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground pt-1.5 border-t border-border/40">
                  <span>میانگین حقوق مندرج در حکم:</span>
                  <strong className="font-mono text-foreground font-bold">
                    {stats?.averageSalary ? money(stats.averageSalary) : "—"}
                  </strong>
                </div>
              </div>
            </div>

            {/* کل بار مالی ماهانه حقوق */}
            <div className="kardo-card-interactive flex flex-col justify-between p-4.5 bg-gradient-to-br from-card via-card to-amber-500/5 border-border/80">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground">بار مالی ناخالص احکام ماهانه</span>
                <div className="rounded-xl bg-amber-500/10 p-2.5 text-amber-600 ring-1 ring-amber-500/20 shadow-xs">
                  <Wallet className="size-4.5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-black text-amber-600 dark:text-amber-400 tracking-tight font-mono">
                  {stats?.totalMonthlyPayrollCost ? money(stats.totalMonthlyPayrollCost) : "—"}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground pt-1.5 border-t border-border/40">
                  <span>شامل:</span>
                  <span>مزد پایه + بن + مسکن + سنوات + تخصص</span>
                </div>
              </div>
            </div>
          </>
        )}

        {/* خالص پرداختی دوره جاری */}
        {canViewPayroll && (
          <div className="kardo-card-interactive flex flex-col justify-between p-4.5 bg-gradient-to-br from-card via-card to-indigo-500/5 border-border/80">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground">خالص پرداختی دوره جاری</span>
              <div className="rounded-xl bg-indigo-500/10 p-2.5 text-indigo-600 ring-1 ring-indigo-500/20 shadow-xs">
                <Receipt className="size-4.5" />
              </div>
            </div>
            <div className="mt-3">
              <div className="text-2xl font-black text-indigo-600 tracking-tight font-mono">
                {activePeriod ? money(activePeriod.totalNetPay) : "—"}
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground pt-1.5 border-t border-border/40">
                <span>دوره محاسباتی:</span>
                <strong className="text-foreground truncate max-w-[160px]">
                  {activePeriod?.title || "انتخاب نشده"}
                </strong>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ۲. تب‌بار کپسولی مدرن (Modern Segmented Pill Bar) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
        <div className="flex items-center gap-1.5 rounded-2xl bg-muted/60 p-1.5 border border-border/60 shadow-2xs">
          {canViewHr && (
            <>
              <button
                onClick={() => setActiveTab("employees")}
                className={cn(
                  "kardo-pill-tab whitespace-nowrap",
                  activeTab === "employees"
                    ? "bg-card text-foreground shadow-xs border-border font-bold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Users className="size-3.5 text-blue-600" />
                پرسنل
                <Badge variant="secondary" className="text-[10px] h-4.5 px-1.5 font-mono">
                  {toFa(employees.length)}
                </Badge>
              </button>

              <button
                onClick={() => setActiveTab("attendance")}
                className={cn(
                  "kardo-pill-tab whitespace-nowrap",
                  activeTab === "attendance"
                    ? "bg-card text-foreground shadow-xs border-border font-bold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <ClipboardCheck className="size-3.5 text-teal-600" />
                حضور و غیاب و رمز کارگاه
              </button>

              <button
                onClick={() => setActiveTab("decrees")}
                className={cn(
                  "kardo-pill-tab whitespace-nowrap",
                  activeTab === "decrees"
                    ? "bg-card text-foreground shadow-xs border-border font-bold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <FileCheck2 className="size-3.5 text-emerald-600" />
                احکام
                <Badge variant="secondary" className="text-[10px] h-4.5 px-1.5 font-mono">
                  {toFa(contracts.length)}
                </Badge>
              </button>

              <button
                onClick={() => setActiveTab("departments")}
                className={cn(
                  "kardo-pill-tab whitespace-nowrap",
                  activeTab === "departments"
                    ? "bg-card text-foreground shadow-xs border-border font-bold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Building2 className="size-3.5 text-indigo-600" />
                ساختار
                <Badge variant="secondary" className="text-[10px] h-4.5 px-1.5 font-mono">
                  {toFa(departments.length)}
                </Badge>
              </button>
            </>
          )}

          {canViewPayroll && (
            <button
              onClick={() => setActiveTab("payroll")}
              className={cn(
                "kardo-pill-tab whitespace-nowrap",
                activeTab === "payroll"
                  ? "bg-card text-foreground shadow-xs border-border font-bold"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <FileSpreadsheet className="size-3.5 text-amber-600" />
              حقوق
              {activePeriod && (
                <Badge variant="outline" className="text-[10px] h-4.5 px-1.5 bg-emerald-500/10 text-emerald-700 border-emerald-500/30">
                  {toFa(activePeriod.month)}/{toFa(activePeriod.year)}
                </Badge>
              )}
            </button>
          )}

          {canViewHr && (
            <>
              <button
                onClick={() => setActiveTab("leaves")}
                className={cn(
                  "kardo-pill-tab whitespace-nowrap",
                  activeTab === "leaves"
                    ? "bg-card text-foreground shadow-xs border-border font-bold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <CalendarDays className="size-3.5 text-teal-600" />
                مرخصی
              </button>

              <button
                onClick={() => setActiveTab("advances")}
                className={cn(
                  "kardo-pill-tab whitespace-nowrap",
                  activeTab === "advances"
                    ? "bg-card text-foreground shadow-xs border-border font-bold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Coins className="size-3.5 text-emerald-600" />
                وام
              </button>

              <button
                onClick={() => setActiveTab("settings")}
                className={cn(
                  "kardo-pill-tab whitespace-nowrap",
                  activeTab === "settings"
                    ? "bg-card text-foreground shadow-xs border-border font-bold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <SlidersHorizontal className="size-3.5 text-primary" />
                تنظیمات
              </button>
            </>
          )}
        </div>

        {/* فیلترها و سرچ در هدر تب */}
        <div className="flex items-center gap-2">
          {(activeTab === "employees" || activeTab === "decrees") && (
            <div className="relative">
              <Search className="size-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
              <Input
                type="search"
                name="hr-employees-filter-query"
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                readOnly={isNewEmployeeOpen || Boolean(editingEmployee)}
                placeholder="جستجو در نام، کدملی، شماره حکم..."
                value={searchTerm}
                onChange={(e) => {
                  if (isNewEmployeeOpen || editingEmployee) return;
                  setSearchTerm(e.target.value);
                }}
                className="h-8 w-56 pe-8 text-xs bg-background rounded-lg border-border/80"
              />
            </div>
          )}

          {activeTab === "employees" && (
            <select
              className="h-8 rounded-lg border border-input bg-card px-2.5 text-xs font-semibold text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-2xs"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
            >
              <option value="ALL">همه دپارتمان‌ها</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}

          {activeTab === "decrees" && (
            <select
              className="h-8 rounded-lg border border-input bg-card px-2.5 text-xs font-semibold text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-2xs"
              value={decreeTypeFilter}
              onChange={(e) => setDecreeTypeFilter(e.target.value)}
            >
              <option value="ALL">همه انواع احکام</option>
              {Object.entries(decreeLabelMap).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* ───────────────────────── TAB 1: پرونده جامع پرسنل ───────────────────────── */}
      {canViewHr && activeTab === "employees" && (
        <Card className="overflow-hidden border-border/80 shadow-xs">
          <div className="flex items-center justify-between border-b border-border/80 bg-muted/40 p-3.5">
            <div className="flex items-center gap-2">
              <Users className="size-4 text-primary" />
              <span className="text-xs font-bold text-foreground">فهرست پرونده‌های پرسنلی و اطلاعات استخدامی</span>
            </div>
            <div className="text-xs text-muted-foreground font-mono">
              تعداد پرونده‌های منطبق: {toFa(employees.length)} نفر
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-muted/75 text-muted-foreground font-bold border-b border-border/80 select-none">
                <tr>
                  <th className="py-3 px-3.5">نام و کد پرسنلی</th>
                  <th className="py-3 px-3">واحد و سمت شغلی</th>
                  <th className="py-3 px-3">تماس</th>
                  <th className="py-3 px-3 text-center">وضعیت حکم</th>
                  <th className="py-3 px-3 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50 font-medium">
                {employees.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-14 text-center text-muted-foreground">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Users className="size-8 text-muted-foreground/40 stroke-1" />
                        <p className="text-xs">پرسنلی متناسب با فیلتر انتخابی یافت نشد.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  employees.map((emp) => {
                    const activeContract = emp.contracts?.[0];
                    return (
                      <tr key={emp.id} className="hover:bg-primary/[0.03] transition-colors group">
                        <td className="py-3 px-3.5">
                          <div className="flex items-center gap-2.5">
                            <ProfileAvatar
                              assetId={emp.avatarAssetId}
                              name={`${emp.firstName} ${emp.lastName}`}
                              initials={`${emp.firstName.charAt(0)}${emp.lastName.charAt(0)}`}
                              className="size-9 border border-primary/20 shadow-2xs"
                              fallbackClassName="text-xs font-black"
                            />
                            <div className="flex flex-col gap-0.5">
                              <Link
                                href={`/admin/hr/employees/${emp.id}`}
                                className="font-bold text-foreground text-xs hover:text-primary hover:underline transition-colors"
                                title="مشاهده پرونده پرسنلی"
                              >
                                {emp.firstName} {emp.lastName}
                              </Link>
                              <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                                <span className="font-mono bg-muted/70 px-1 rounded text-foreground font-bold">
                                  {emp.personnelCode}
                                </span>
                                <span className="font-mono" dir="ltr">
                                  {emp.nationalId}
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <div className="flex flex-col gap-1">
                            <span className="font-bold text-foreground text-xs">{emp.jobTitle}</span>
                            {emp.department ? (
                              <Badge variant="outline" className="text-[10px] h-4.5 px-2 bg-muted/60 w-fit">
                                {emp.department.name}
                              </Badge>
                            ) : (
                              <span className="text-[10px] text-muted-foreground">ستاد مرکزی</span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <span className="font-bold text-foreground font-mono block text-xs" dir="ltr">
                            {emp.mobile}
                          </span>
                          {emp.emergencyPhone && (
                            <span className="text-[10px] text-muted-foreground font-mono" dir="ltr">
                              اضطراری: {emp.emergencyPhone}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-center">
                          {activeContract ? (
                            <div className="flex flex-col items-center gap-0.5">
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/30">
                                <span className="size-1.5 rounded-full bg-emerald-600 animate-pulse" />
                                حکم جاری
                              </span>
                              <span className="font-mono text-[10px] text-muted-foreground">
                                {faDate(activeContract.startDate)}
                              </span>
                            </div>
                          ) : (
                            <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-500/30">
                              فاقد حکم فعال
                            </Badge>
                          )}
                        </td>

                        <td className="py-3 px-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <Link
                              href={`/admin/hr/employees/${emp.id}`}
                              className="h-7 text-[11px] px-2.5 inline-flex items-center gap-1 rounded-lg bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground border border-primary/20 shadow-2xs font-bold transition-all"
                              title="مشاهده پرونده و سوابق جامع پرسنل"
                            >
                              <User className="size-3" />
                              پرونده
                            </Link>

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setEditingEmployee(emp);
                                setIsNewEmployeeOpen(true);
                              }}
                              className="h-7 text-[11px] px-2.5 gap-1 rounded-lg border-border hover:border-primary/50 shadow-2xs font-semibold"
                              title="ویرایش اطلاعات هویتی و پرونده"
                            >
                              <Pencil className="size-3" />
                              ویرایش
                            </Button>

                            <Button
                              size="sm"
                              onClick={() => {
                                setPreselectedEmployeeId(emp.id);
                                setEditingDecree(null);
                                setIsNewDecreeOpen(true);
                              }}
                              className="h-7 text-[11px] px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white gap-1 rounded-lg shadow-2xs font-semibold"
                              title="صدور حکم کارگزینی جدید برای این پرسنل"
                            >
                              <FileCheck2 className="size-3" />
                              صدور حکم
                            </Button>

                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                if (confirm(`آیا از خاتمه خدمت پرسنل ${emp.firstName} ${emp.lastName} اطمینان دارید؟`)) {
                                  deleteEmpMutation.mutate(emp.id);
                                }
                              }}
                              className="size-7 text-muted-foreground hover:text-rose-600 rounded-lg hover:bg-rose-500/10"
                              title="خاتمه خدمت / تسویه حساب پرسنل"
                            >
                              <UserMinus className="size-3.5" />
                            </Button>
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
      )}

      {/* ───────────────────────── TAB 2: احکام کارگزینی و قراردادها ───────────────────────── */}
      {canViewHr && activeTab === "decrees" && (
        <Card className="overflow-hidden border-border/80 shadow-xs">
          <div className="flex items-center justify-between border-b border-border/80 bg-muted/40 p-3.5">
            <div className="flex items-center gap-2">
              <FileCheck2 className="size-4 text-emerald-600" />
              <span className="text-xs font-bold text-foreground">احکام کارگزینی رسمی مندرج در سوابق پرسنلی</span>
            </div>
            <div className="text-xs text-muted-foreground font-mono">
              تعداد احکام ثبت‌شده: {toFa(filteredContracts.length)} حکم
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-muted/75 text-muted-foreground font-bold border-b border-border/80 select-none">
                <tr>
                  <th className="py-3 px-3.5">شماره حکم</th>
                  <th className="py-3 px-3.5">نوع و عنوان حکم</th>
                  <th className="py-3 px-3.5">مستخدم و کد پرسنلی</th>
                  <th className="py-3 px-3 text-center">تاریخ اجرا و صدور</th>
                  <th className="py-3 px-3 text-left">مزد پایه ماهانه</th>
                  <th className="py-3 px-3 text-left">مزایای مصوب (مسکن+بن)</th>
                  <th className="py-3 px-3 text-left">اولاد و تأهل</th>
                  <th className="py-3 px-3 text-left">ناخالص کل ماهانه</th>
                  <th className="py-3 px-3 text-center">وضعیت حکم</th>
                  <th className="py-3 px-3 text-center">عملیات و چاپ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50 font-medium">
                {filteredContracts.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-14 text-center text-muted-foreground">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <FileCheck2 className="size-8 text-muted-foreground/40 stroke-1" />
                        <p className="text-xs">هیچ حکم کارگزینی متناسب با این فیلتر ثبت نشده است.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredContracts.map((cnt) => {
                    const emp = cnt.employee;
                    const childTotal =
                      emp && emp.childrenCount > 0 ? cnt.childAllowancePerChild * emp.childrenCount : 0;
                    const maritalTotal = emp?.maritalStatus === "MARRIED" ? cnt.maritalAllowance : 0;
                    const grossTotal =
                      cnt.baseMonthlySalary +
                      cnt.housingAllowance +
                      cnt.groceryAllowance +
                      childTotal +
                      maritalTotal +
                      (cnt.seniorityAllowance || 0) +
                      (cnt.responsibilityAllowance || 0) +
                      cnt.specialAllowance;

                    return (
                      <tr key={cnt.id} className="hover:bg-primary/[0.03] transition-colors group">
                        <td className="py-3 px-3.5">
                          <span className="font-mono font-bold text-emerald-700 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20 text-xs">
                            {cnt.contractNumber}
                          </span>
                        </td>

                        <td className="py-3 px-3.5">
                          <div className="flex flex-col gap-0.5">
                            <span className="font-bold text-foreground text-xs group-hover:text-primary transition-colors">
                              {cnt.decreeTitle || cnt.customDecreeLabel || decreeLabelMap[cnt.decreeType || "INITIAL"] || "حکم کارگزینی"}
                            </span>
                            <Badge variant="outline" className="text-[9px] h-4 px-1.5 bg-muted/60 w-fit">
                              {cnt.customDecreeLabel || decreeLabelMap[cnt.decreeType || "INITIAL"] || "استخدام"}
                            </Badge>
                          </div>
                        </td>

                        <td className="py-3 px-3.5">
                          <div className="flex flex-col gap-0.5">
                            {emp ? (
                              <Link
                                href={`/admin/hr/employees/${cnt.employeeId}`}
                                className="font-bold text-foreground text-xs hover:text-primary hover:underline transition-colors"
                                title="مشاهده پروفایل پرسنلی"
                              >
                                {emp.firstName} {emp.lastName}
                              </Link>
                            ) : (
                              <span className="font-bold text-foreground text-xs">—</span>
                            )}
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {emp?.personnelCode} | {emp?.jobTitle}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-center font-mono">
                          <div className="flex flex-col gap-0.5 text-xs">
                            <span className="font-bold text-foreground">{faDate(cnt.startDate)}</span>
                            {cnt.endDate && (
                              <span className="text-[10px] text-muted-foreground">تا {faDate(cnt.endDate)}</span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3 text-left font-mono font-bold text-foreground">
                          {money(cnt.baseMonthlySalary)}
                        </td>

                        <td className="py-3 px-3 text-left font-mono text-muted-foreground">
                          {money(cnt.housingAllowance + cnt.groceryAllowance)}
                        </td>

                        <td className="py-3 px-3 text-left font-mono text-muted-foreground">
                          {money(childTotal + maritalTotal)}
                        </td>

                        <td className="py-3 px-3 text-left font-mono font-black text-emerald-700 dark:text-emerald-300 text-xs">
                          {money(grossTotal)}
                        </td>

                        <td className="py-3 px-3 text-center">
                          {cnt.isActive ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 border border-emerald-500/30">
                              <span className="size-1.5 rounded-full bg-emerald-600 animate-pulse" />
                              حکم جاری فعال
                            </span>
                          ) : (
                            <Badge variant="outline" className="text-[10px] text-muted-foreground">
                              منقضی / قبلی
                            </Badge>
                          )}
                        </td>

                        <td className="py-3 px-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <Button
                              size="sm"
                              onClick={() => setPrintDecree(cnt)}
                              className="h-7 text-[11px] px-2.5 bg-primary hover:bg-primary/90 text-primary-foreground gap-1 rounded-lg shadow-2xs font-bold"
                              title="چاپ برگ رسمی حکم کارگزینی A4"
                            >
                              <Printer className="size-3" />
                              برگ حکم (A4)
                            </Button>

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setEditingDecree(cnt);
                                setIsNewDecreeOpen(true);
                              }}
                              className="h-7 text-[11px] px-2 gap-1 rounded-lg border-border hover:border-primary/50 shadow-2xs"
                              title="ویرایش حکم"
                            >
                              <Pencil className="size-3" />
                            </Button>

                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={cnt.isActive}
                              onClick={() => {
                                if (confirm(`آیا از حذف حکم ${cnt.contractNumber} اطمینان دارید؟`)) {
                                  deleteContractMutation.mutate(cnt.id);
                                }
                              }}
                              className="size-7 text-muted-foreground hover:text-rose-600 rounded-lg hover:bg-rose-500/10 disabled:opacity-35 disabled:pointer-events-none"
                              title={
                                cnt.isActive
                                  ? "حکم جاری فعال قابل حذف نیست؛ ابتدا حکم جدید صادر کنید"
                                  : "حذف حکم"
                              }
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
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
      )}

      {/* ───────────────────────── TAB 3: چارت و واحدهای سازمانی ───────────────────────── */}
      {canViewHr && activeTab === "departments" && (
        <div>
          {departments.length === 0 ? (
            <Card className="p-12 text-center border-border/80 shadow-xs flex flex-col items-center justify-center gap-3">
              <Building2 className="size-10 text-muted-foreground/40 stroke-1" />
              <p className="text-sm font-bold text-foreground">هنوز هیچ واحد سازمانی تعریف نشده است</p>
              <p className="text-xs text-muted-foreground max-w-md">
                می‌توانید واحدهای پیش‌فرض یک کارگاه صنایع چوب و ام‌دی‌اف را به صورت خودکار ایجاد کنید یا واحد جدید بیفزایید.
              </p>
              <div className="flex items-center gap-2 mt-2">
                <Button
                  size="sm"
                  onClick={async () => {
                    const defaults = [
                      { name: "خط برش و CNC", code: "CUT-01", description: "ایستگاه برش چوب، ورق ام‌دی‌اف و خدمات CNC", managerUserId: "", managerName: "" },
                      { name: "نوارکاری و لبه‌چسبان", code: "EDG-01", description: "ایستگاه نوارکاری پی‌وی‌سی و ابزار زنی", managerUserId: "", managerName: "" },
                      { name: "مونتاژ و یراق‌آلات", code: "ASY-01", description: "ایستگاه مونتاژ باکس و نصب یراق‌آلات", managerUserId: "", managerName: "" },
                      { name: "انبار مواد و یراق", code: "WHS-01", description: "انبار متریال اولیه چوب و اتصالات", managerUserId: "", managerName: "" },
                    ];
                    try {
                      for (const dep of defaults) {
                        await createDepartment(dep);
                      }
                      queryClient.invalidateQueries({ queryKey: ["departments"] });
                      toast({ title: "واحدهای پیش‌فرض کارگاه با موفقیت ایجاد شدند" });
                    } catch (e: any) {
                      toast({ title: "خطا در ایجاد واحدها", variant: "destructive" });
                    }
                  }}
                  className="gap-1.5 text-xs bg-primary text-primary-foreground font-bold"
                >
                  <Plus className="size-3.5" />
                  + ایجاد واحدهای پیش‌فرض کارگاه
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setEditingDepartment(null);
                    setDepForm({ name: "", code: "", description: "", managerUserId: "", managerName: "" });
                    setIsNewDepartmentOpen(true);
                  }}
                  className="gap-1.5 text-xs"
                >
                  تعریف دستی واحد
                </Button>
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {departments.map((dep) => (
                <div key={dep.id} className="kardo-card-interactive p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between">
                      <Badge variant="outline" className="font-mono text-xs border-primary/30 text-primary font-bold">
                        {dep.code}
                      </Badge>
                      <div className="rounded-xl bg-primary/10 p-2 text-primary shadow-2xs">
                        <Building2 className="size-5" />
                      </div>
                    </div>
                    <h3 className="mt-2.5 text-base font-black text-foreground">{dep.name}</h3>
                    <Button variant="outline" size="sm" onClick={()=>{setEditingDepartment(dep); setDepForm({name:dep.name,code:dep.code,description:dep.description??"",managerName:dep.managerName??"",managerUserId:dep.managerUserId??""});setIsNewDepartmentOpen(true)}}>ویرایش واحد</Button>
                    <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed line-clamp-2">
                      {dep.description || "بدون شرح وظایف تعریف‌شده"}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">مدیر واحد: <strong className="text-foreground">{dep.managerName || "تعیین‌نشده"}</strong></span>
                    <span className="font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-full font-mono">
                      {toFa(dep._count?.employees || 0)} نفر مستخدم
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ───────────────────────── TAB 4: حقوق، دستمزد و فیش‌ها ───────────────────────── */}
      {canViewPayroll && activeTab === "payroll" && (
        <div className="flex flex-col gap-5">
          {/* انتخابگر دوره محاسباتی با اطلاعات تجمیعی */}
          <div className="flex flex-wrap items-center justify-between rounded-2xl border border-border/80 bg-card p-4 shadow-2xs gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 shadow-2xs">
                <Calendar className="size-5" />
              </div>
              <div>
                <span className="text-xs font-bold text-muted-foreground block">دوره حقوق و دستمزد محاسباتی:</span>
                <select
                  className="mt-1 h-8.5 rounded-lg border border-input bg-background px-3 text-xs font-bold text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-2xs"
                  value={effectivePeriodId || ""}
                  onChange={(e) => setSelectedPeriodId(e.target.value)}
                >
                  {periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({toFa(p.slipsCount)} فیش حقوقی)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {activePeriod && (
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
                {activePeriod.status}
                {user?.role==="ADMIN" && <Button variant="outline" size="sm" onClick={()=>downloadPayrollWorkbook(activePeriod.id).catch(e=>alert(e.message))}>اکسل دوره</Button>}
                {["DRAFT","CALCULATED"].includes(activePeriod.status) && slips.length>0 && <Button size="sm" onClick={async()=>{
                  if(!confirm("با نهایی شدن دوره امکان تغییر فیش‌ها وجود ندارد. ادامه می‌دهید؟")) return;
                  try{await finalizePayrollPeriod(activePeriod.id);await queryClient.invalidateQueries({queryKey:["payroll-periods"]})}catch(error){alert(String(error))}
                }}>نهایی کردن دوره</Button>}
                <div className="p-2 rounded-lg bg-muted/60 border border-border/60">
                  <span className="text-[10px] text-muted-foreground font-sans block">جمع ناخالص کل:</span>
                  <strong className="text-foreground text-xs">{money(activePeriod.totalGrossPay)}</strong>
                </div>
                <div className="p-2 rounded-lg bg-muted/60 border border-border/60">
                  <span className="text-[10px] text-muted-foreground font-sans block">بیمه کارفرما ({toFa(activeEmployerInsPct)}٪):</span>
                  <strong className="text-blue-600 text-xs">{money(activePeriod.totalEmployerInsurance)}</strong>
                </div>
                <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                  <span className="text-[10px] text-emerald-800 dark:text-emerald-300 font-sans block font-bold">خالص کل پرداختی:</span>
                  <strong className="text-emerald-700 dark:text-emerald-300 text-sm font-black">{money(activePeriod.totalNetPay)}</strong>
                </div>

                <div className="flex flex-wrap items-center gap-2 mr-auto font-sans">
                  {["FINALIZED","PAID"].includes(activePeriod.status) && (
                    <PayaReviewDialog key={activePeriod.id} year={activePeriod.year} month={activePeriod.month} />
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleDownloadTaminDiskette}
                    disabled={isDownloadingTamin || slips.length === 0}
                    className="h-8.5 text-xs font-bold gap-1.5 border-blue-500/40 text-blue-700 hover:bg-blue-500/10 shadow-2xs"
                    title="دانلود فایل‌های DSKWOR00 و DSKKAR00 برای سامانه بیمه تأمین اجتماعی"
                  >
                    <Download className="size-3.5" />
                    {isDownloadingTamin ? "در حال ایجاد..." : "دیسکت بیمه (DSK)"}
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleDownloadPayaFile}
                    disabled={isDownloadingPaya || activePeriod.status !== "FINALIZED" || !slips.some(s => s.status === "CONFIRMED" && s.netPayable > 0)}
                    className="h-8.5 text-xs font-bold gap-1.5 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 shadow-2xs"
                    title={activePeriod.status !== "FINALIZED" ? "ابتدا دوره را نهایی کنید" : "دانلود فایل پایا برای فیش‌های تأییدشده و پرداخت‌نشده"}
                  >
                    <CreditCard className="size-3.5" />
                    {isDownloadingPaya ? "در حال ایجاد..." : "فایل واریز شبا (پایا)"}
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* جدول فیش‌های حقوقی ۶ ستونه استاندارد بدون اسکرول افقی */}
          <Card className="overflow-hidden border-border/80 shadow-xs">
            <div className="flex items-center justify-between border-b border-border/80 bg-muted/40 p-3.5">
              <div className="flex items-center gap-2">
                <Receipt className="size-4 text-primary" />
                <span className="text-xs font-bold text-foreground">فیش‌های حقوقی صادرشده برای دوره جاری</span>
              </div>
              <div className="text-xs text-muted-foreground font-mono">
                تعداد فیش‌های محاسبه‌شده: {toFa(slips.length)} فیش
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-muted/75 text-muted-foreground font-bold border-b border-border/80 select-none">
                  <tr>
                    <th className="py-3 px-3.5">کارمند و کد پرسنلی</th>
                    <th className="py-3 px-3 text-center">کارکرد و اضافه‌کار</th>
                    <th className="py-3 px-3 text-left">ناخالص کل</th>
                    <th className="py-3 px-3 text-left text-rose-600">کسورات قانونی</th>
                    <th className="py-3 px-3 text-left text-emerald-600 font-black">خالص پرداختی</th>
                    <th className="py-3 px-3 text-center">عملیات و چاپ فیش</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50 font-medium">
                  {slips.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-14 text-center text-muted-foreground">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <Receipt className="size-8 text-muted-foreground/40 stroke-1" />
                          <p className="text-xs">هنوز فیش حقوقی برای این دوره صادر نشده است. روی «محاسبه دسته‌جمعی پرسنل» کلیک کنید.</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    slips.map((slip) => {
                      const deductions =
                        slip.totalDeductions ??
                        (slip.workerInsurance || 0) +
                          (slip.incomeTax || 0) +
                          (slip.loanDeductions || 0) +
                          (slip.otherDeductions || 0) +
                          (slip.delayDeduction || 0);

                      return (
                        <tr key={slip.id} className="hover:bg-primary/[0.03] transition-colors group">
                          <td className="py-3 px-3.5">
                            <div className="flex flex-col">
                              <Link
                                href={`/admin/hr/employees/${slip.employeeId}`}
                                className="font-bold text-foreground text-xs hover:text-primary hover:underline transition-colors"
                                title="مشاهده پروفایل پرسنل"
                              >
                                {slip.employee.firstName} {slip.employee.lastName}
                              </Link>
                              <span className="font-mono text-[10px] text-muted-foreground">
                                {slip.employee.personnelCode}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <div className="flex flex-col items-center gap-0.5 font-mono text-xs">
                              <span className="font-semibold text-foreground">{toFa(slip.workingDays)} روز</span>
                              {slip.overtimeHours > 0 ? (
                                <span className="text-[10px] text-emerald-600 bg-emerald-500/10 px-1.5 py-0.2 rounded font-sans">
                                  +{toFa(slip.overtimeHours)} ساعت اضافه‌کار
                                </span>
                              ) : (
                                <span className="text-[10px] text-muted-foreground">بدون اضافه‌کار</span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-left">
                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono font-bold text-foreground text-xs">
                                {money(slip.totalGrossSalary)}
                              </span>
                              <span className="text-[10px] text-muted-foreground font-mono">
                                پایه: {money(slip.baseSalaryEarned)}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-left">
                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono font-bold text-rose-600 text-xs">
                                {money(deductions)}
                              </span>
                              <span className="text-[10px] text-muted-foreground font-mono">
                                بیمه {toFa(activeWorkerInsPct)}٪: {money(slip.workerInsurance)}
                                {slip.delayDeduction && slip.delayDeduction > 0
                                  ? ` | کسر کار: ${money(slip.delayDeduction)}`
                                  : ""}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-left">
                            <span className="font-mono font-black text-emerald-700 dark:text-emerald-300 text-sm">
                              {money(slip.netPayable)}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              {user?.role === "ADMIN" && slip.status === "PAID" && slip.voucherId && (
                                <Button variant="outline" size="sm" className="h-7 text-xs text-destructive"
                                  onClick={() => setReturnSlip(slip)}>برگشت پرداخت</Button>
                              )}
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setEditingSlip(slip)}
                                className="h-7 text-[11px] px-2 gap-1 rounded-lg border-primary/40 text-primary hover:bg-primary/10 shadow-2xs font-bold"
                                title="تنظیم دستی و جزئیات فیش حقوقی"
                              >
                                <Sliders className="size-3" />
                                تنظیم فیش
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setPrintSlip(slip)}
                                className="h-7 text-[11px] px-2 gap-1 rounded-lg border-border hover:border-primary/50 shadow-2xs font-semibold"
                                title="چاپ فیش حقوقی رسمی پرسنل"
                              >
                                <Printer className="size-3" />
                                چاپ فیش
                              </Button>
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
        </div>
      )}

      {/* ───────────────────────── TAB 1.5: حضور و غیاب و رمز تبلت کارگاه ───────────────────────── */}
      {canViewHr && activeTab === "attendance" && (
        <AttendanceTab
          employees={allEmployees}
          departments={departments}
          canManagePin={canManageHr}
          canApproveAttendance={canApproveHr}
        />
      )}

      {/* ───────────────────────── TAB 5: مدیریت مرخصی‌ها و کاردکس ───────────────────────── */}
      {canViewHr && activeTab === "leaves" && <LeavesTab employees={allEmployees} />}

      {/* ───────────────────────── TAB 6: مدیریت مساعده و وام پرسنل ───────────────────────── */}
      {canViewHr && activeTab === "advances" && <AdvancesTab employees={allEmployees} />}

      {/* ───────────────────────── TAB 7: تنظیمات قوانین حقوق و انواع احکام ───────────────────────── */}
      {canViewHr && activeTab === "settings" && (
        <RulingTypesSettingsTab
          activeYear={activePeriod?.year ?? periods[0]?.year ?? null}
        />
      )}

      {/* ───────────────────────── DIALOGS ───────────────────────── */}

      {/* ۱. مودال ثبت/ویرایش پرسنل */}
      <EmployeeDialog
        open={isNewEmployeeOpen}
        onOpenChange={setIsNewEmployeeOpen}
        departments={departments}
        editEmployee={editingEmployee}
      />

      {/* ۲. مودال ثبت/ویرایش حکم کارگزینی */}
      <DecreeDialog
        open={isNewDecreeOpen}
        onOpenChange={setIsNewDecreeOpen}
        employees={allEmployees}
        preselectedEmployeeId={preselectedEmployeeId}
        editDecree={editingDecree}
      />

      {/* ۳. مودال چاپ رسمی حکم کارگزینی A4 */}
      <DecreePrintDialog
        decree={printDecree}
        open={!!printDecree}
        onOpenChange={(op) => !op && setPrintDecree(null)}
      />

      {/* ۴. مودال چاپ فیش حقوقی رسمی */}
      <PayslipPrintDialog
        slip={printSlip}
        open={!!printSlip}
        onOpenChange={(op) => !op && setPrintSlip(null)}
      />

      {/* ۴.۱ مودال تنظیم و ویرایش دقیق جزئیات فیش حقوقی */}
      {returnSlip && <ReverseSalaryDialog slip={returnSlip} close={() => setReturnSlip(null)} />}
      <EditSlipDialog
        slip={editingSlip}
        open={!!editingSlip}
        onOpenChange={(op) => !op && setEditingSlip(null)}
        periodYear={activePeriod?.year || 1405}
      />

      {/* ۴.۲ مودال نرخ‌های قانونی حقوق همان سال */}
      <PayrollSettingsDialog
        open={isPayrollSettingsOpen}
        onOpenChange={setIsPayrollSettingsOpen}
        year={activePeriod?.year ?? periods[0]?.year ?? null}
      />

      {/* ۵. مودال محاسبه دسته‌جمعی پرسنل در دوره جاری */}
      <Dialog open={isBatchCalcOpen} onOpenChange={setIsBatchCalcOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="size-5 text-amber-500" />
              محاسبه خودکار و دسته‌جمعی حقوق کلیه پرسنل
            </DialogTitle>
            <DialogDescription className="text-xs">
              سامانه برای کلیه پرسنل فعال دارای حکم کارگزینی در دوره «{activePeriod?.title}»، فیش حقوقی قانون کار را با کارکرد {toFa(standardDaysForPeriod)} روز محاسبه خواهد کرد (فیش‌های پرداخت‌شده یا اصلاح‌شده دستی دست‌نخورده می‌مانند).
            </DialogDescription>
          </DialogHeader>
          <div className="p-3 bg-muted/40 rounded-xl border border-border/60 text-xs leading-relaxed">
            <span className="font-bold text-foreground block mb-1">شامل محاسبات:</span>
            <ul className="list-disc list-inside text-muted-foreground flex flex-col gap-1">
              <li>دستمزد پایه، حق مسکن، بن خواربار و حق تاهل</li>
              <li>حق اولاد به تفکیک تعداد فرزندان هر پرسنل</li>
              <li>کسر ۷٪ حق بیمه تأمین اجتماعی سهم کارمند</li>
              <li>محاسبه ۲۳٪ سهم بیمه کارفرما و مالیات ماده ۸۴</li>
            </ul>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsBatchCalcOpen(false)}>
              انصراف
            </Button>
            <Button
              size="sm"
              onClick={() => batchCalcMutation.mutate()}
              disabled={batchCalcMutation.isPending}
              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              <CheckCircle2 className="size-3.5" />
              {batchCalcMutation.isPending ? "در حال محاسبه..." : "تأیید و صدور فیش‌های دوره"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ۶. مودال ایجاد دوره جدید */}
      <Dialog open={isNewPeriodOpen} onOpenChange={setIsNewPeriodOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>ایجاد دوره حقوق و دستمزد</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3 text-xs">
            <div>
              <label className="font-semibold block mb-1">سال:</label>
              <Input
                type="number"
                value={periodForm.year}
                onChange={(e) => setPeriodForm({ ...periodForm, year: Number(e.target.value) || 1405 })}
                className="h-8.5 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">ماه:</label>
              <select
                className="h-8.5 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-semibold"
                value={periodForm.month}
                onChange={(e) => {
                  const m = Number(e.target.value);
                  const monthNames = [
                    "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
                    "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
                  ];
                  setPeriodForm({
                    ...periodForm,
                    month: m,
                    title: `حقوق و دستمزد ${monthNames[m - 1]} ${periodForm.year}`,
                  });
                }}
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => (
                  <option key={m} value={m}>
                    ماه {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">عنوان دوره:</label>
              <Input
                value={periodForm.title}
                onChange={(e) => setPeriodForm({ ...periodForm, title: e.target.value })}
                className="h-8.5 font-bold"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsNewPeriodOpen(false)}>
              انصراف
            </Button>
            <Button
              size="sm"
              onClick={() => createPeriodMutation.mutate()}
              disabled={createPeriodMutation.isPending}
              className="bg-primary text-primary-foreground font-bold"
            >
              ایجاد دوره
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ۷. مودال ایجاد واحد سازمانی */}
      <Dialog open={isNewDepartmentOpen} onOpenChange={setIsNewDepartmentOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{editingDepartment?"ویرایش واحد سازمانی":"تعریف واحد سازمانی جدید"}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3 text-xs">
            <div>
              <label className="font-semibold block mb-1">نام واحد سازمانی *</label>
              <Input
                placeholder="واحد مونتاژ و نجاری"
                value={depForm.name}
                onChange={(e) => setDepForm({ ...depForm, name: e.target.value })}
                className="h-8.5"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">کد واحد سازمانی *</label>
              <Input
                placeholder="DEP-WOOD"
                value={depForm.code}
                onChange={(e) => setDepForm({ ...depForm, code: e.target.value })}
                className="h-8.5 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">مدیر یا سرپرست واحد</label>
              <select aria-label="حساب کاربری مدیر" className="w-full rounded border bg-background p-2" value={depForm.managerUserId} onChange={e=>{
                const manager=managerOptions.find(row=>row.id===e.target.value);
                setDepForm({...depForm,managerUserId:e.target.value,managerName:manager?.name??""})
              }}>
                <option value="">بدون حساب کاربری</option>
                {depForm.managerUserId && !managerOptions.some(row=>row.id===depForm.managerUserId) && <option value={depForm.managerUserId}>{depForm.managerName || "مدیر فعلی"}</option>}
                {managerOptions.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
              <Input
                placeholder="نام مدیر..."
                value={depForm.managerName}
                onChange={(e) => setDepForm({ ...depForm, managerName: e.target.value })}
                className="h-8.5"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">شرح وظایف</label>
              <Input
                placeholder="توضیحات اختیاری..."
                value={depForm.description}
                onChange={(e) => setDepForm({ ...depForm, description: e.target.value })}
                className="h-8.5"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsNewDepartmentOpen(false)}>
              انصراف
            </Button>
            <Button
              size="sm"
              onClick={() => createDepMutation.mutate()}
              disabled={createDepMutation.isPending || !depForm.name || !depForm.code}
              className="bg-primary text-primary-foreground font-bold"
            >
              {editingDepartment?"ذخیره تغییرات":"ثبت واحد"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ۸. مودال محاسبه فیش تکی */}
      <Dialog
        open={isCalcSlipOpen}
        onOpenChange={(next) => {
          setIsCalcSlipOpen(next);
          if (!next) resetSlipForm();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>محاسبه فیش حقوقی پرسنل</DialogTitle>
            <DialogDescription className="text-xs">
              کارکرد ماهانه و ساعات اضافه کاری را جهت صدور فیش وارد کنید.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 text-xs">
            <div>
              <label className="font-bold block mb-1">انتخاب پرسنل *</label>
              <select
                className="h-8.5 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-semibold"
                value={selectedEmployeeForSlip}
                onChange={(e) => setSelectedEmployeeForSlip(e.target.value)}
              >
                <option value="">انتخاب پرسنل...</option>
                {(allEmployees.length > 0
                  ? allEmployees.filter((emp) => {
                      if (slips.some((s) => s.employeeId === emp.id)) return true;
                      if (!activePeriod) return emp.isActive || Boolean(emp.terminationDate);
                      try {
                        const pStart = toGregorian(activePeriod.year, activePeriod.month, 1);
                        const pEnd = toGregorian(
                          activePeriod.year,
                          activePeriod.month,
                          jalaliMonthLength(activePeriod.year, activePeriod.month),
                        );
                        pEnd.setHours(23, 59, 59, 999);
                        if (emp.hireDate && new Date(emp.hireDate) > pEnd) return false;
                        if (emp.isActive) return true;
                        return Boolean(emp.terminationDate && new Date(emp.terminationDate) >= pStart);
                      } catch {
                        return emp.isActive || Boolean(emp.terminationDate);
                      }
                    })
                  : Array.from(
                      new Map(slips.map((s) => [s.employeeId, s.employee])).values(),
                    )
                ).map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.personnelCode} — {emp.firstName} {emp.lastName} ({emp.jobTitle})
                    {emp.isActive === false ? " [خاتمه‌خدمت]" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">
                  روزهای کارکرد (استاندارد {toFa(standardDaysForPeriod)}):
                </label>
                <Input
                  type="number"
                  min={0}
                  max={31}
                  placeholder={`خودکار (استاندارد ${toFa(standardDaysForPeriod)})`}
                  value={slipForm.workingDays}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSlipForm({
                      ...slipForm,
                      workingDays:
                        v === ""
                          ? ""
                          : String(Math.max(0, Math.min(31, Number(v) || 0))),
                    });
                  }}
                  className="h-8.5 font-mono"
                />
              </div>
              {([["overtimeHours","اضافه‌کاری (ساعت)"],["delayHours","تأخیر (ساعت)"],["absenceDays","غیبت (روز)"],["holidayHours","تعطیل‌کاری (ساعت)"],["nightShiftHours","شب‌کاری (ساعت)"],["missionAllowance","مأموریت (ریال)"],["bonusAndPerks","پاداش (ریال)"]] as const).map(([key,label])=><label key={key}>{label}<Input type="number" min={0} step="any" placeholder="خودکار" value={slipForm[key]} onChange={e=>setSlipForm({...slipForm,[key]:e.target.value})}/></label>)}
              <div>
                <label className="font-semibold block mb-1">کسر وام و مساعده (ریال):</label>
                <Input
                  type="number"
                  min={0}
                  value={slipForm.loanDeductions}
                  onChange={(e) =>
                    setSlipForm({
                      ...slipForm,
                      loanDeductions: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="h-8.5 font-mono"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">سایر کسورات (ریال):</label>
                <Input
                  type="number"
                  min={0}
                  value={slipForm.otherDeductions}
                  onChange={(e) =>
                    setSlipForm({
                      ...slipForm,
                      otherDeductions: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="h-8.5 font-mono"
                />
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setIsCalcSlipOpen(false);
                resetSlipForm();
              }}
            >
              انصراف
            </Button>
            <Button
              size="sm"
              onClick={() => calcSlipMutation.mutate()}
              disabled={calcSlipMutation.isPending || !selectedEmployeeForSlip}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              محاسبه و صدور فیش
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
