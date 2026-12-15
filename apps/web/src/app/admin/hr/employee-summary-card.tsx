"use client";

import * as React from "react";
import {
  Activity,
  AlertTriangle,
  Award,
  Building2,
  Calendar,
  Clock,
  Database,
  GraduationCap,
  Lock,
  Plus,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Trash2,
  User,
  Wallet,
  Wrench,
  X,
} from "lucide-react";

import { faDate, faDateTime, formatNumberFa, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type SummaryAvailability = "OK" | "MISSING_DATA" | "UNAUTHORIZED";

export interface SummarySection<T> {
  availability: SummaryAvailability;
  data: T | null;
  missingReason?: string;
}

export interface EmployeeSummaryLeaveData {
  hourlyCount: number;
  hourlyHours: number;
  dailyDays: number;
  longTermCount: number;
  longTermDays: number;
  sickDays: number;
  unpaidDays: number;
  pendingCount: number;
  annualEntitledDays: number;
  annualUsedDays: number;
  annualRemainingDays: number;
  longTermThresholdDays: number;
  maxHourlyLeaveHoursPerDay: number;
}

export interface EmployeeSummaryAdvancesData {
  pendingTotal: number;
  pendingCount?: number;
  approvedUnpaidTotal: number;
  approvedUnpaidCount?: number;
  paidOpenTotal: number;
  paidOpenCount?: number;
  deductedTotal: number;
  deductedCount?: number;
  rejectedCount?: number;
  totalReceived?: number;
  currency: "RIAL";
}

export interface EmployeeSummaryAttendanceData {
  presentDays: number;
  lateDays: number;
  earlyLeaveDays?: number;
  leaveDays: number;
  unpaidLeaveDays?: number;
  unauthorizedAbsenceDays: number;
  holidayDays?: number;
  totalWorkedMinutes: number;
  totalDelayMinutes: number;
  totalOvertimeMinutes: number;
  recordedDays: number;
}

export interface EmployeeSummaryWorkloadQualityData {
  sessionsCount: number;
  durationMinutes: number;
  acceptedCount: number;
  confirmedDefectsCount: number;
  confirmedDefectsReworkMinutes?: number;
  stationsWorked?: string[];
}

export interface EmployeeSummaryProfileRecordItem {
  id: string;
  employeeId?: string;
  kind: string;
  title: string;
  description?: string | null;
  stationCode?: string | null;
  level?: string | null;
  eventDate?: string | null;
  expiresAt?: string | null;
  isConfidential?: boolean;
  recordedById?: string | null;
  recordedByName?: string | null;
  createdAt?: string | null;
}

export interface EmployeeSummaryRecordsData {
  positive: EmployeeSummaryProfileRecordItem[];
  skills: EmployeeSummaryProfileRecordItem[];
  training: EmployeeSummaryProfileRecordItem[];
  notes: EmployeeSummaryProfileRecordItem[];
}

export interface EmployeeSummaryAssignedToolItem {
  id: string;
  code: string;
  name: string;
  toolType: string;
  status: string;
  machineName?: string | null;
  location?: string | null;
  updatedAt?: string | null;
}

export interface EmployeeSummaryData {
  employee: {
    id: string;
    personnelCode: string;
    firstName: string;
    lastName: string;
    fullName: string;
    jobTitle: string;
    isActive: boolean;
    hireDate?: string;
    userId?: string | null;
    supervisorUserId?: string | null;
    supervisorName?: string | null;
    department?: {
      id: string;
      name: string;
      code: string;
    } | null;
  };
  range: {
    from: string;
    to: string;
    year: number;
  };
  policies?: {
    longTermLeaveThresholdDays: number;
    maxHourlyLeaveHoursPerDay: number;
    dailyWorkHours: number;
    annualLeaveEntitlementDays: number;
  };
  leave: SummarySection<EmployeeSummaryLeaveData>;
  advances: SummarySection<EmployeeSummaryAdvancesData>;
  attendance: SummarySection<EmployeeSummaryAttendanceData>;
  workloadAndQuality: SummarySection<EmployeeSummaryWorkloadQualityData>;
  records: SummarySection<EmployeeSummaryRecordsData>;
  assignedTools: EmployeeSummaryAssignedToolItem[];
  permissions?: {
    canViewAdvances: boolean;
    canViewConfidential: boolean;
    canManageRecords: boolean;
  };
}

export interface AddProfileRecordPayload {
  kind: string;
  title: string;
  description?: string;
  stationCode?: string;
  level?: string;
  isConfidential?: boolean;
}

export interface EmployeeSummaryCardProps {
  summary?: EmployeeSummaryData | null;
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  from: string;
  to: string;
  onRangeChange?: (from: string, to: string) => void;
  canAddRecord?: boolean;
  onAddRecord?: (payload: AddProfileRecordPayload) => Promise<void> | void;
  canDeleteRecord?: boolean;
  onDeleteRecord?: (recordId: string) => Promise<void> | void;
}

type RecordTabKey = "positive" | "skills" | "training" | "tools" | "notes";

const TOOL_STATUS_LABELS: Record<string, { label: string; className: string }> = {
  ACTIVE: {
    label: "فعال",
    className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  NEEDS_SHARPENING: {
    label: "نیازمند تیزکاری",
    className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  IN_SHARPENING: {
    label: "در حال تیزکاری",
    className: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  RETIRED: {
    label: "خارج از رده",
    className: "border-muted-foreground/30 bg-muted text-muted-foreground",
  },
};

const LEVEL_LABELS: Record<string, string> = {
  BEGINNER: "مقدماتی",
  INTERMEDIATE: "متوسط",
  EXPERT: "پیشرفته / متخصص",
};

const RECORD_KIND_OPTIONS = [
  { value: "POSITIVE", label: "سابقه مثبت و تقدیر" },
  { value: "SKILL", label: "مهارت فنی" },
  { value: "TRAINING", label: "دوره آموزشی" },
  { value: "NOTE", label: "یادداشت پرونده" },
] as const;

function formatRial(value: number): string {
  return `${formatNumberFa(Math.round(value))} ریال`;
}

function formatHoursFromMinutes(minutes: number): string {
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${toFa(hours)} ساعت`;
}

function toIsoDateOnly(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function SectionUnavailableState({
  availability,
  reason,
}: {
  availability: "MISSING_DATA" | "UNAUTHORIZED";
  reason?: string;
}) {
  if (availability === "UNAUTHORIZED") {
    return (
      <div
        data-availability="UNAUTHORIZED"
        className="flex flex-col items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/5 p-4 text-right"
      >
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
          <Badge
            variant="outline"
            className="border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
          >
            فاقد دسترسی
          </Badge>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {reason || "شما مجوز مشاهدهٔ اطلاعات این بخش را ندارید."}
        </p>
      </div>
    );
  }

  return (
    <div
      data-availability="MISSING_DATA"
      className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-amber-500/35 bg-amber-500/5 p-4 text-right"
    >
      <div className="flex items-center gap-2">
        <Database className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <Badge
          variant="outline"
          className="border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300"
        >
          داده ثبت نشده
        </Badge>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {reason || "در این بازهٔ زمانی داده‌ای برای این بخش ثبت نشده است."}
      </p>
    </div>
  );
}

export function EmployeeSummaryCard({
  summary,
  isLoading = false,
  isError = false,
  errorMessage,
  from,
  to,
  onRangeChange,
  canAddRecord = false,
  onAddRecord,
  canDeleteRecord = false,
  onDeleteRecord,
}: EmployeeSummaryCardProps) {
  const [activeTab, setActiveTab] = React.useState<RecordTabKey>("positive");
  const [showAddForm, setShowAddForm] = React.useState(false);
  const [recordKind, setRecordKind] = React.useState<string>("POSITIVE");
  const [recordTitle, setRecordTitle] = React.useState("");
  const [recordDescription, setRecordDescription] = React.useState("");
  const [recordStationCode, setRecordStationCode] = React.useState("");
  const [recordLevel, setRecordLevel] = React.useState("");
  const [recordConfidential, setRecordConfidential] = React.useState(false);
  const [submittingRecord, setSubmittingRecord] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const applyPresetDays = (days: number) => {
    if (!onRangeChange) return;
    const end = new Date();
    const start = new Date(end.getTime() - days * 86_400_000);
    onRangeChange(toIsoDateOnly(start), toIsoDateOnly(end));
  };

  const handleSubmitRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddRecord) return;
    const trimmedTitle = recordTitle.trim();
    if (!trimmedTitle) {
      setFormError("وارد کردن عنوان رکورد الزامی است.");
      return;
    }
    setFormError(null);
    setSubmittingRecord(true);
    try {
      await onAddRecord({
        kind: recordKind,
        title: trimmedTitle,
        description: recordDescription.trim() || undefined,
        stationCode: recordStationCode.trim() || undefined,
        level: recordLevel.trim() || undefined,
        isConfidential: recordConfidential,
      });
      setRecordTitle("");
      setRecordDescription("");
      setRecordStationCode("");
      setRecordLevel("");
      setRecordConfidential(false);
      setShowAddForm(false);
      if (recordKind === "POSITIVE") setActiveTab("positive");
      else if (recordKind === "SKILL") setActiveTab("skills");
      else if (recordKind === "TRAINING") setActiveTab("training");
      else setActiveTab("notes");
    } catch (err) {
      setFormError(
        err instanceof Error && err.message
          ? err.message
          : "ثبت رکورد با خطا مواجه شد.",
      );
    } finally {
      setSubmittingRecord(false);
    }
  };

  const effectiveCanAddRecord = summary?.permissions
    ? Boolean(summary.permissions.canManageRecords)
    : Boolean(canAddRecord);
  const canMarkConfidential = Boolean(summary?.permissions?.canViewConfidential);

  if (isLoading) {
    return (
      <section
        dir="rtl"
        role="status"
        aria-live="polite"
        aria-label="در حال بارگذاری خلاصه عملکرد کارمند"
        className="space-y-4"
      >
        <Card className="border-border/60 bg-card/80 backdrop-blur-md">
          <CardHeader className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="h-6 w-52 animate-pulse rounded-lg bg-muted" />
              <div className="h-5 w-32 animate-pulse rounded-full bg-muted" />
            </div>
            <p className="text-xs text-muted-foreground">
              در حال بارگذاری خلاصه عملکرد و پروندهٔ کارمند…
            </p>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-36 animate-pulse rounded-2xl border border-border/50 bg-muted/40"
              />
            ))}
          </CardContent>
        </Card>
      </section>
    );
  }

  if (isError) {
    const handleResetRange = () => {
      if (!onRangeChange) return;
      const todayIso = new Date().toISOString().slice(0, 10);
      const fromDefault = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
      onRangeChange(fromDefault, todayIso);
    };
    return (
      <section dir="rtl" role="alert" className="space-y-4">
        <Card className="border-rose-500/35 bg-rose-500/5">
          <CardContent className="space-y-3 p-5">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                  خطا در دریافت خلاصهٔ پروندهٔ کارمند
                </h3>
                <p className="text-xs text-muted-foreground">
                  {errorMessage || "امکان دریافت اطلاعات خلاصه عملکرد در این لحظه وجود ندارد."}
                </p>
              </div>
            </div>
            {onRangeChange && (
              <div className="flex flex-wrap items-end gap-2 border-t border-rose-500/20 pt-3">
                <div className="space-y-1">
                  <Label htmlFor="summary-err-from" className="text-[11px] text-muted-foreground">
                    تاریخ شروع ({faDate(from)})
                  </Label>
                  <Input
                    id="summary-err-from"
                    type="date"
                    dir="ltr"
                    value={from}
                    onChange={(e) => onRangeChange(e.target.value, to)}
                    className="h-8 w-36 bg-background text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="summary-err-to" className="text-[11px] text-muted-foreground">
                    تاریخ پایان ({faDate(to)})
                  </Label>
                  <Input
                    id="summary-err-to"
                    type="date"
                    dir="ltr"
                    value={to}
                    onChange={(e) => onRangeChange(from, e.target.value)}
                    className="h-8 w-36 bg-background text-xs"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleResetRange}
                  className="h-8 text-xs font-bold"
                >
                  بازنشانی بازه
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </section>
    );
  }

  if (!summary) {
    return (
      <section dir="rtl" className="space-y-4">
        <Card className="border-dashed border-border/70 bg-card/60">
          <CardContent className="flex flex-col items-center justify-center gap-2 py-10 text-center">
            <Database className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">
              اطلاعات خلاصهٔ پرونده در دسترس نیست.
            </p>
            <p className="text-xs text-muted-foreground">
              پس از انتخاب پرسنل یا بازهٔ زمانی معتبر، گزارش در این بخش نمایش داده می‌شود.
            </p>
          </CardContent>
        </Card>
      </section>
    );
  }

  const leave = summary.leave;
  const advances = summary.advances;
  const attendance = summary.attendance;
  const workload = summary.workloadAndQuality;
  const recordsData = summary.records.data ?? {
    positive: [],
    skills: [],
    training: [],
    notes: [],
  };
  const assignedTools = summary.assignedTools ?? [];

  const tabs: Array<{
    key: RecordTabKey;
    label: string;
    count: number;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: "positive", label: "سوابق مثبت", count: recordsData.positive.length, icon: Award },
    { key: "skills", label: "مهارت‌ها", count: recordsData.skills.length, icon: Sparkles },
    { key: "training", label: "آموزش", count: recordsData.training.length, icon: GraduationCap },
    { key: "tools", label: "ابزارهای تحویلی", count: assignedTools.length, icon: Wrench },
    { key: "notes", label: "یادداشت‌ها", count: recordsData.notes.length, icon: StickyNote },
  ];

  const activeRecordsList: EmployeeSummaryProfileRecordItem[] =
    activeTab === "positive"
      ? recordsData.positive
      : activeTab === "skills"
        ? recordsData.skills
        : activeTab === "training"
          ? recordsData.training
          : activeTab === "notes"
            ? recordsData.notes
            : [];

  return (
    <section
      dir="rtl"
      aria-label="خلاصه عملکرد و پرونده کارمند"
      className="space-y-4"
    >
      {/* نوار بالایی هویت کارمند و فیلتر بازهٔ زمانی */}
      <Card className="border-border/60 bg-card/85 shadow-sm backdrop-blur-md">
        <CardHeader className="flex flex-col gap-4 pb-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <User className="h-5 w-5 text-primary" aria-hidden="true" />
              <CardTitle className="text-lg font-bold tracking-tight">
                {summary.employee.fullName ||
                  `${summary.employee.firstName} ${summary.employee.lastName}`.trim()}
              </CardTitle>
              <Badge variant="outline" className="font-mono text-xs">
                کد پرسنلی: {toFa(summary.employee.personnelCode)}
              </Badge>
              <Badge
                variant="outline"
                className={
                  summary.employee.isActive
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                }
              >
                {summary.employee.isActive ? "شاغل / فعال" : "غیرفعال"}
              </Badge>
            </div>
            <CardDescription className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <span>{summary.employee.jobTitle}</span>
              {summary.employee.department ? (
                <span className="inline-flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                  واحد: {summary.employee.department.name}
                </span>
              ) : null}
              {summary.employee.supervisorName ? (
                <span>سرپرست: {summary.employee.supervisorName}</span>
              ) : null}
              <span className="inline-flex items-center gap-1 text-foreground/80">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                بازهٔ گزارش: {faDate(from)} تا {faDate(to)} (سال {toFa(summary.range.year)})
              </span>
            </CardDescription>
          </div>

          {onRangeChange ? (
            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1">
                <Label htmlFor="summary-range-from" className="text-[11px] text-muted-foreground">
                  تاریخ شروع ({faDate(from)})
                </Label>
                <Input
                  id="summary-range-from"
                  type="date"
                  dir="ltr"
                  value={from}
                  onChange={(e) => onRangeChange(e.target.value, to)}
                  className="h-8 w-36 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="summary-range-to" className="text-[11px] text-muted-foreground">
                  تاریخ پایان ({faDate(to)})
                </Label>
                <Input
                  id="summary-range-to"
                  type="date"
                  dir="ltr"
                  value={to}
                  onChange={(e) => onRangeChange(from, e.target.value)}
                  className="h-8 w-36 text-xs"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 px-2.5 text-xs"
                  onClick={() => applyPresetDays(30)}
                >
                  ۳۰ روز اخیر
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 px-2.5 text-xs"
                  onClick={() => applyPresetDays(90)}
                >
                  ۹۰ روز اخیر
                </Button>
              </div>
            </div>
          ) : null}
        </CardHeader>
      </Card>

      {/* شبکهٔ ۴ کارت شاخص‌های اصلی (با وضعیت‌های صریح OK / MISSING_DATA / UNAUTHORIZED) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* ۱) مرخصی‌ها */}
        <Card className="border-border/60 bg-card/85 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <CardTitle className="text-sm font-semibold">مرخصی‌ها و مانده استحقاقی</CardTitle>
            </div>
            {leave.availability === "OK" && leave.data ? (
              <Badge variant="outline" className="text-[11px]">
                آستانه بلندمدت: {toFa(leave.data.longTermThresholdDays)} روز
              </Badge>
            ) : null}
          </CardHeader>
          <CardContent>
            {leave.availability !== "OK" || !leave.data ? (
              <SectionUnavailableState
                availability={
                  leave.availability === "UNAUTHORIZED" ? "UNAUTHORIZED" : "MISSING_DATA"
                }
                reason={leave.missingReason}
              />
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/20 bg-sky-500/5 px-3.5 py-2.5">
                  <div>
                    <div className="text-[11px] text-muted-foreground">مانده مرخصی استحقاقی سالانه</div>
                    <div className="text-base font-bold text-sky-700 dark:text-sky-300">
                      {toFa(leave.data.annualRemainingDays)} روز
                    </div>
                  </div>
                  <div className="text-left text-xs text-muted-foreground">
                    <div>سهمیه سالانه: {toFa(leave.data.annualEntitledDays)} روز</div>
                    <div>مصرف تأییدشده: {toFa(leave.data.annualUsedDays)} روز</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-xl border border-border/50 bg-muted/25 p-2.5">
                    <div className="text-[11px] text-muted-foreground">مرخصی ساعتی</div>
                    <div className="mt-0.5 text-sm font-semibold">
                      {toFa(leave.data.hourlyHours)} ساعت
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {toFa(leave.data.hourlyCount)} مورد (سقف روزانه {toFa(leave.data.maxHourlyLeaveHoursPerDay)} ساعت)
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/50 bg-muted/25 p-2.5">
                    <div className="text-[11px] text-muted-foreground">مرخصی روزانه</div>
                    <div className="mt-0.5 text-sm font-semibold">
                      {toFa(leave.data.dailyDays)} روز
                    </div>
                    <div className="text-[11px] text-muted-foreground">فقط موارد تأییدشده</div>
                  </div>

                  <div className="rounded-xl border border-border/50 bg-muted/25 p-2.5">
                    <div className="text-[11px] text-muted-foreground">مرخصی بلندمدت</div>
                    <div className="mt-0.5 text-sm font-semibold">
                      {toFa(leave.data.longTermDays)} روز
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {toFa(leave.data.longTermCount)} مورد
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/50 bg-muted/25 p-2.5">
                    <div className="text-[11px] text-muted-foreground">استعلاجی</div>
                    <div className="mt-0.5 text-sm font-semibold">
                      {toFa(leave.data.sickDays)} روز
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/50 bg-muted/25 p-2.5">
                    <div className="text-[11px] text-muted-foreground">بدون حقوق</div>
                    <div className="mt-0.5 text-sm font-semibold">
                      {toFa(leave.data.unpaidDays)} روز
                    </div>
                  </div>

                  <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-2.5">
                    <div className="text-[11px] text-amber-700 dark:text-amber-300">
                      در انتظار تأیید
                    </div>
                    <div className="mt-0.5 text-sm font-semibold">
                      {toFa(leave.data.pendingCount)} مورد
                    </div>
                    <div className="text-[10px] text-muted-foreground">در مانده لحاظ نشده</div>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ۲) مساعده و وضعیت مالی (جداسازی کامل تأییدشده در انتظار پرداخت از پرداخت‌شده و کسرشده) */}
        <Card className="border-border/60 bg-card/85 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <CardTitle className="text-sm font-semibold">مساعده و تسویه مالی</CardTitle>
            </div>
            {advances.availability === "OK" && advances.data ? (
              <Badge variant="outline" className="text-[11px]">
                واحد: ریال
              </Badge>
            ) : null}
          </CardHeader>
          <CardContent>
            {advances.availability !== "OK" || !advances.data ? (
              <SectionUnavailableState
                availability={
                  advances.availability === "UNAUTHORIZED" ? "UNAUTHORIZED" : "MISSING_DATA"
                }
                reason={advances.missingReason}
              />
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div
                    data-testid="advance-approved-unpaid"
                    className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-3"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-medium text-sky-800 dark:text-sky-300">
                        تأییدشده در انتظار پرداخت
                      </span>
                      <Badge
                        variant="outline"
                        className="border-sky-500/30 text-[10px] text-sky-700 dark:text-sky-300"
                      >
                        واریز نشده
                      </Badge>
                    </div>
                    <div className="mt-1.5 text-sm font-bold text-foreground">
                      {formatRial(advances.data.approvedUnpaidTotal)}
                    </div>
                    <div className="mt-0.5 text-[10px] text-muted-foreground">
                      جزو دریافتی یا کسر حقوق محاسبه نمی‌شود
                    </div>
                  </div>

                  <div
                    data-testid="advance-paid-open"
                    className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                        پرداخت‌شده (باز برای کسر)
                      </span>
                      <Badge
                        variant="outline"
                        className="border-emerald-500/30 text-[10px] text-emerald-700 dark:text-emerald-300"
                      >
                        پرداخت واقعی
                      </Badge>
                    </div>
                    <div className="mt-1.5 text-sm font-bold text-foreground">
                      {formatRial(advances.data.paidOpenTotal)}
                    </div>
                    <div className="mt-0.5 text-[10px] text-muted-foreground">
                      آمادهٔ کسر در فیش حقوقی بعدی
                    </div>
                  </div>

                  <div
                    data-testid="advance-deducted"
                    className="rounded-xl border border-violet-500/25 bg-violet-500/5 p-3"
                  >
                    <div className="text-[11px] font-medium text-violet-800 dark:text-violet-300">
                      کسرشده در فیش
                    </div>
                    <div className="mt-1.5 text-sm font-bold text-foreground">
                      {formatRial(advances.data.deductedTotal)}
                    </div>
                    <div className="mt-0.5 text-[10px] text-muted-foreground">
                      تسویه‌شده در فیش حقوقی
                    </div>
                  </div>

                  <div
                    data-testid="advance-pending"
                    className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3"
                  >
                    <div className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                      در انتظار تأیید
                    </div>
                    <div className="mt-1.5 text-sm font-bold text-foreground">
                      {formatRial(advances.data.pendingTotal)}
                    </div>
                    <div className="mt-0.5 text-[10px] text-muted-foreground">
                      در جریان گردش تأیید اداری
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 bg-muted/25 px-3 py-2 text-xs">
                  <span className="text-muted-foreground">
                    جمع دریافت‌شدهٔ واقعی (فقط پرداخت‌شده و کسرشده):
                  </span>
                  <span className="font-bold text-foreground">
                    {formatRial(
                      advances.data.totalReceived ??
                        advances.data.paidOpenTotal + advances.data.deductedTotal,
                    )}
                  </span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ۳) حضور و غیاب رسمی */}
        <Card className="border-border/60 bg-card/85 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <CardTitle className="text-sm font-semibold">حضور و غیاب رسمی</CardTitle>
            </div>
            {attendance.availability === "OK" && attendance.data ? (
              <Badge variant="outline" className="text-[11px]">
                {toFa(attendance.data.recordedDays)} روز ثبت‌شده
              </Badge>
            ) : null}
          </CardHeader>
          <CardContent>
            {attendance.availability !== "OK" || !attendance.data ? (
              <SectionUnavailableState
                availability={
                  attendance.availability === "UNAUTHORIZED" ? "UNAUTHORIZED" : "MISSING_DATA"
                }
                reason={attendance.missingReason}
              />
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-2.5">
                    <div className="text-[11px] text-muted-foreground">روز حضور</div>
                    <div className="mt-0.5 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                      {toFa(attendance.data.presentDays)} روز
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-2.5">
                    <div className="text-[11px] text-muted-foreground">روز تأخیر</div>
                    <div className="mt-0.5 text-sm font-bold text-amber-700 dark:text-amber-300">
                      {toFa(attendance.data.lateDays)} روز
                    </div>
                  </div>
                  <div className="rounded-xl border border-sky-500/20 bg-sky-500/5 p-2.5">
                    <div className="text-[11px] text-muted-foreground">مرخصی</div>
                    <div className="mt-0.5 text-sm font-bold text-sky-700 dark:text-sky-300">
                      {toFa(attendance.data.leaveDays)} روز
                    </div>
                  </div>
                  <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-2.5">
                    <div className="text-[11px] text-muted-foreground">غیبت غیرموجه</div>
                    <div className="mt-0.5 text-sm font-bold text-rose-700 dark:text-rose-300">
                      {toFa(attendance.data.unauthorizedAbsenceDays)} روز
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl border border-border/50 bg-muted/20 p-2.5 text-xs">
                  <div>
                    <div className="text-[11px] text-muted-foreground">کارکرد ثبت‌شده</div>
                    <div className="font-semibold">
                      {formatHoursFromMinutes(attendance.data.totalWorkedMinutes)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">مجموع تأخیر</div>
                    <div className="font-semibold">
                      {toFa(attendance.data.totalDelayMinutes)} دقیقه
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">اضافه‌کاری</div>
                    <div className="font-semibold">
                      {toFa(attendance.data.totalOvertimeMinutes)} دقیقه
                    </div>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ۴) عملکرد کارگاهی و کیفیت (مجزا از مالی و مرخصی) */}
        <Card className="border-border/60 bg-card/85 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-teal-600 dark:text-teal-400" aria-hidden="true" />
              <CardTitle className="text-sm font-semibold">عملکرد کارگاهی و کیفیت</CardTitle>
            </div>
            <Badge variant="outline" className="text-[10px]">
              صرفاً عملیاتی و مستند
            </Badge>
          </CardHeader>
          <CardContent>
            {workload.availability !== "OK" || !workload.data ? (
              <SectionUnavailableState
                availability={
                  workload.availability === "UNAUTHORIZED" ? "UNAUTHORIZED" : "MISSING_DATA"
                }
                reason={workload.missingReason}
              />
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-xl border border-border/50 bg-muted/25 p-3">
                    <div className="text-[11px] text-muted-foreground">نشست‌های کاری ایستگاه</div>
                    <div className="mt-1 text-sm font-bold">
                      {toFa(workload.data.sessionsCount)} مورد
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {formatHoursFromMinutes(workload.data.durationMinutes)} ({toFa(workload.data.durationMinutes)} دقیقه)
                    </div>
                  </div>

                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
                    <div className="text-[11px] text-muted-foreground">تحویل‌های تأییدشده</div>
                    <div className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                      {toFa(workload.data.acceptedCount)} مورد
                    </div>
                    <div className="text-[11px] text-muted-foreground">تحویل بین‌ایستگاهی</div>
                  </div>

                  <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3">
                    <div className="text-[11px] text-muted-foreground">
                      خرابی منتسب تأییدشده
                    </div>
                    <div className="mt-1 text-sm font-bold">
                      {toFa(workload.data.confirmedDefectsCount)} مورد
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      فقط پرونده‌های مستند و تأییدشده
                    </div>
                  </div>
                </div>

                {workload.data.stationsWorked && workload.data.stationsWorked.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-muted-foreground">ایستگاه‌های فعالیت:</span>
                    {workload.data.stationsWorked.map((st) => (
                      <Badge key={st} variant="secondary" className="text-[11px]">
                        {st}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* تب‌های سوابق مثبت، مهارت‌ها، آموزش، ابزارهای تحویلی و یادداشت‌ها */}
      <Card className="border-border/60 bg-card/85 shadow-sm">
        <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
              سوابق پرونده، مهارت‌ها و ابزارهای تحویلی
            </CardTitle>
            <CardDescription className="text-xs">
              مشاهدهٔ سوابق مثبت، مهارت‌های شغلی، دوره‌های آموزشی، ابزارهای امانی و یادداشت‌های پرونده
            </CardDescription>
          </div>

          {effectiveCanAddRecord && onAddRecord ? (
            <Button
              type="button"
              size="sm"
              variant={showAddForm ? "outline" : "default"}
              onClick={() => {
                setShowAddForm((prev) => !prev);
                setFormError(null);
              }}
              className="gap-1.5 text-xs"
            >
              {showAddForm ? (
                <>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  بستن فرم
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  افزودن رکورد پرونده
                </>
              )}
            </Button>
          ) : null}
        </CardHeader>

        <CardContent className="space-y-4">
          {showAddForm && effectiveCanAddRecord && onAddRecord ? (
            <form
              onSubmit={handleSubmitRecord}
              className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="record-kind-select" className="text-xs">
                    نوع رکورد
                  </Label>
                  <select
                    id="record-kind-select"
                    value={recordKind}
                    onChange={(e) => setRecordKind(e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                  >
                    {RECORD_KIND_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="record-title-input" className="text-xs">
                    عنوان رکورد
                  </Label>
                  <Input
                    id="record-title-input"
                    value={recordTitle}
                    onChange={(e) => setRecordTitle(e.target.value)}
                    placeholder="مثلاً: تقدیر بابت دقت برش یا گواهینامه ایمنی"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="record-station-input" className="text-xs">
                    کد ایستگاه (اختیاری)
                  </Label>
                  <Input
                    id="record-station-input"
                    value={recordStationCode}
                    onChange={(e) => setRecordStationCode(e.target.value)}
                    placeholder="مثلاً: CNC یا CUTTING"
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="record-desc-input" className="text-xs">
                    توضیحات (اختیاری)
                  </Label>
                  <Textarea
                    id="record-desc-input"
                    value={recordDescription}
                    onChange={(e) => setRecordDescription(e.target.value)}
                    placeholder="شرح جزئیات سابقه، مهارت یا دوره…"
                    rows={2}
                    className="text-xs"
                  />
                </div>

                <div className="space-y-2">
                  <div className="space-y-1">
                    <Label htmlFor="record-level-input" className="text-xs">
                      سطح / درجه (اختیاری)
                    </Label>
                    <Input
                      id="record-level-input"
                      value={recordLevel}
                      onChange={(e) => setRecordLevel(e.target.value)}
                      placeholder="EXPERT / INTERMEDIATE"
                      className="h-9 text-xs"
                    />
                  </div>
                  {canMarkConfidential && (
                    <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs">
                      <input
                        type="checkbox"
                        checked={recordConfidential}
                        onChange={(e) => setRecordConfidential(e.target.checked)}
                        className="h-4 w-4 rounded border-input"
                      />
                      <span>محرمانه (فقط مدیر کارگزینی)</span>
                    </label>
                  )}
                </div>
              </div>

              {formError ? (
                <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                  {formError}
                </p>
              ) : null}

              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowAddForm(false)}
                  disabled={submittingRecord}
                >
                  انصراف
                </Button>
                <Button type="submit" size="sm" disabled={submittingRecord}>
                  {submittingRecord ? "در حال ثبت…" : "ثبت رکورد"}
                </Button>
              </div>
            </form>
          ) : null}

          {/* نوار تب‌ها */}
          <div
            role="tablist"
            aria-label="بخش‌های سوابق پرونده"
            className="flex flex-wrap gap-1.5 rounded-xl border border-border/60 bg-muted/35 p-1"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                    isSelected
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px]">
                    {toFa(tab.count)}
                  </span>
                </button>
              );
            })}
          </div>

          {/* محتوای تب فعال */}
          <div role="tabpanel" className="space-y-2.5">
            {activeTab === "tools" ? (
              assignedTools.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border/70 py-6 text-center text-xs text-muted-foreground">
                  ابزاری به نام این کارمند تحویل ثبت نشده است.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {assignedTools.map((tool) => {
                    const statusMeta = TOOL_STATUS_LABELS[tool.status] ?? {
                      label: tool.status,
                      className: "border-border bg-muted text-muted-foreground",
                    };
                    return (
                      <div
                        key={tool.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-border/60 bg-background/70 p-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-foreground">
                              {tool.name}
                            </span>
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {toFa(tool.code)}
                            </Badge>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                            {tool.machineName ? <span>دستگاه: {tool.machineName}</span> : null}
                            {tool.location ? <span>محل استقرار: {tool.location}</span> : null}
                            {tool.updatedAt ? (
                              <span>بروزرسانی: {faDateTime(tool.updatedAt)}</span>
                            ) : null}
                          </div>
                        </div>
                        <Badge variant="outline" className={cn("shrink-0 text-[10px]", statusMeta.className)}>
                          {statusMeta.label}
                        </Badge>
                      </div>
                    );
                  })}
                </div>
              )
            ) : summary.records.availability !== "OK" ? (
              <SectionUnavailableState
                availability={
                  summary.records.availability === "UNAUTHORIZED"
                    ? "UNAUTHORIZED"
                    : "MISSING_DATA"
                }
                reason={summary.records.missingReason}
              />
            ) : activeRecordsList.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border/70 py-6 text-center text-xs text-muted-foreground">
                موردی در این بخش ثبت نشده است.
              </div>
            ) : (
              <div className="space-y-2">
                {activeRecordsList.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-border/60 bg-background/70 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-foreground">
                          {item.title}
                        </span>
                        {item.stationCode ? (
                          <Badge variant="secondary" className="text-[10px]">
                            ایستگاه: {item.stationCode}
                          </Badge>
                        ) : null}
                        {item.level ? (
                          <Badge variant="outline" className="text-[10px]">
                            سطح: {LEVEL_LABELS[item.level] ?? item.level}
                          </Badge>
                        ) : null}
                        {item.isConfidential ? (
                          <Badge
                            variant="outline"
                            className="gap-1 border-rose-500/35 bg-rose-500/10 text-[10px] text-rose-700 dark:text-rose-300"
                          >
                            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                            محرمانه
                          </Badge>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        {item.eventDate ? (
                          <span>تاریخ: {faDate(item.eventDate)}</span>
                        ) : item.createdAt ? (
                          <span>ثبت: {faDate(item.createdAt)}</span>
                        ) : null}
                        {item.expiresAt ? (
                          <span>انقضا: {faDate(item.expiresAt)}</span>
                        ) : null}
                        {canDeleteRecord && onDeleteRecord && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`حذف سابقه «${item.title}» از پرونده؟`)) {
                                void onDeleteRecord(item.id);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-destructive hover:bg-destructive/10 cursor-pointer"
                            title="حذف سابقه"
                          >
                            <Trash2 className="h-3 w-3" />
                            حذف
                          </button>
                        )}
                      </div>
                    </div>

                    {item.description ? (
                      <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                        {item.description}
                      </p>
                    ) : null}

                    {item.recordedByName ? (
                      <div className="mt-1.5 text-[10px] text-muted-foreground">
                        ثبت‌کننده: {item.recordedByName}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
