"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  KeyRound,
  Lock,
  Pencil,
  Search,
  ShieldCheck,
  TabletSmartphone,
  Trash2,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import {
  getDailyAttendance,
  setEmployeeKioskPin,
  upsertEmployeeAttendance,
} from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { faDate, faTime, toFa } from "@/lib/format";
import type {
  DepartmentRow,
  EmployeeAttendanceRow,
  EmployeeAttendanceStatus,
  EmployeeRow,
} from "@/lib/types";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { KardoStatusPill, type KardoTone } from "@/components/kardo-ds";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";

const ATTENDANCE_META: Record<
  EmployeeAttendanceStatus,
  { label: string; tone: KardoTone }
> = {
  PRESENT: { label: "حاضر", tone: "success" },
  LATE: { label: "تأخیر ورود", tone: "warning" },
  EARLY_LEAVE: { label: "تعجیل خروج", tone: "warning" },
  LEAVE: { label: "مرخصی با حقوق", tone: "info" },
  UNPAID_LEAVE: { label: "مرخصی بدون حقوق", tone: "neutral" },
  UNAUTHORIZED_ABSENCE: { label: "غیبت غیرموجه", tone: "danger" },
  HOLIDAY: { label: "تعطیل رسمی", tone: "brand" },
  OFF: { label: "استراحت / OFF", tone: "neutral" },
};

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  const base = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0)
    : new Date();
  base.setDate(base.getDate() + deltaDays);
  const y = base.getFullYear();
  const mo = String(base.getMonth() + 1).padStart(2, "0");
  const da = String(base.getDate()).padStart(2, "0");
  return `${y}-${mo}-${da}`;
}

function extractTimeInput(iso?: string | null, fallback = ""): string {
  if (!iso) return fallback;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function AttendanceTab({
  employees,
  departments,
  canManagePin,
  canApproveAttendance,
}: {
  employees: EmployeeRow[];
  departments: DepartmentRow[];
  canManagePin: boolean;
  canApproveAttendance: boolean;
}) {
  const queryClient = useQueryClient();
  const [selectedDate, setSelectedDate] = React.useState<string>(todayIsoDate);
  const [searchTerm, setSearchTerm] = React.useState("");
  const [departmentFilter, setDepartmentFilter] = React.useState<string>("ALL");
  const [pinFilter, setPinFilter] = React.useState<"ALL" | "WITH_PIN" | "WITHOUT_PIN">("ALL");

  // دیالوگ تنظیم / تغییر / حذف رمز تبلت کارگاه
  const [pinTarget, setPinTarget] = React.useState<EmployeeRow | null>(null);
  const [pinValue, setPinValue] = React.useState("");
  const [pinConfirm, setPinConfirm] = React.useState("");
  const [pinError, setPinError] = React.useState<string | null>(null);

  // دیالوگ ویرایش کامل تردد روزانه
  const [attTarget, setAttTarget] = React.useState<EmployeeRow | null>(null);
  const [attStatus, setAttStatus] = React.useState<EmployeeAttendanceStatus>("PRESENT");
  const [checkInTime, setCheckInTime] = React.useState("08:00");
  const [checkOutTime, setCheckOutTime] = React.useState("17:00");
  const [workedMinutes, setWorkedMinutes] = React.useState("");
  const [delayMinutes, setDelayMinutes] = React.useState("");
  const [overtimeMinutes, setOvertimeMinutes] = React.useState("");
  const [attNotes, setAttNotes] = React.useState("");
  const [attError, setAttError] = React.useState<string | null>(null);

  const dailyQ = useQuery({
    queryKey: ["hr-daily-attendance", selectedDate, departmentFilter],
    queryFn: () =>
      getDailyAttendance({
        date: selectedDate,
        departmentId: departmentFilter !== "ALL" ? departmentFilter : undefined,
      }),
    enabled: Boolean(selectedDate),
  });

  const attendanceMap = React.useMemo(() => {
    const map = new Map<string, EmployeeAttendanceRow>();
    for (const row of dailyQ.data?.items ?? []) {
      map.set(row.employeeId, row);
    }
    return map;
  }, [dailyQ.data]);

  const activeEmployees = React.useMemo(
    () => employees.filter((e) => e.isActive !== false),
    [employees],
  );

  const filteredEmployees = React.useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return activeEmployees.filter((emp) => {
      if (departmentFilter !== "ALL" && emp.departmentId !== departmentFilter) {
        return false;
      }
      const hasPin = Boolean((emp as any).hasKioskPin);
      if (pinFilter === "WITH_PIN" && !hasPin) return false;
      if (pinFilter === "WITHOUT_PIN" && hasPin) return false;
      if (!q) return true;
      const fullName = `${emp.firstName} ${emp.lastName}`.toLowerCase();
      return (
        fullName.includes(q) ||
        emp.personnelCode.toLowerCase().includes(q) ||
        (emp.jobTitle ?? "").toLowerCase().includes(q)
      );
    });
  }, [activeEmployees, departmentFilter, pinFilter, searchTerm]);

  const summary = React.useMemo(() => {
    let present = 0;
    let absent = 0;
    let leave = 0;
    let withPin = 0;
    for (const emp of activeEmployees) {
      if ((emp as any).hasKioskPin) withPin += 1;
      const rec = attendanceMap.get(emp.id);
      if (!rec) continue;
      if (rec.status === "PRESENT" || rec.status === "LATE" || rec.status === "EARLY_LEAVE") {
        present += 1;
      } else if (rec.status === "UNAUTHORIZED_ABSENCE") {
        absent += 1;
      } else if (rec.status === "LEAVE" || rec.status === "UNPAID_LEAVE") {
        leave += 1;
      }
    }
    return {
      total: activeEmployees.length,
      present,
      absent,
      leave,
      withPin,
      withoutPin: Math.max(0, activeEmployees.length - withPin),
    };
  }, [activeEmployees, attendanceMap]);

  const pinMut = useMutation({
    mutationFn: ({
      employeeId,
      body,
    }: {
      employeeId: string;
      body: { pin?: string; clear?: boolean };
    }) => setEmployeeKioskPin(employeeId, body),
    onSuccess: (res) => {
      setPinError(null);
      setPinValue("");
      setPinConfirm("");
      setPinTarget(null);
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      toast.success(res.hasKioskPin ? "رمز تبلت کارگاه ثبت شد." : "رمز تبلت کارگاه حذف شد.");
    },
    onError: (e: unknown) => {
      const msg = e instanceof ApiException ? e.message : "ثبت رمز تبلت ناموفق بود.";
      setPinError(msg);
    },
  });

  const quickStatusMut = useMutation({
    mutationFn: ({
      employeeId,
      status,
    }: {
      employeeId: string;
      status: EmployeeAttendanceStatus;
    }) =>
      upsertEmployeeAttendance({
        employeeId,
        workDate: new Date(`${selectedDate}T00:00:00`).toISOString(),
        status,
        checkInAt:
          status === "PRESENT" ? new Date(`${selectedDate}T08:00:00`).toISOString() : undefined,
        source: "MANUAL",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["hr-daily-attendance", selectedDate] });
      toast.success("وضعیت حضور ثبت شد.");
    },
    onError: (e: unknown) => {
      toast.error(e instanceof ApiException ? e.message : "ثبت حضور و غیاب ناموفق بود.");
    },
  });

  const detailedAttMut = useMutation({
    mutationFn: () => {
      if (!attTarget) throw new Error("کارمند انتخاب نشده است.");
      const checkInAt =
        checkInTime && /^\d{2}:\d{2}$/.test(checkInTime)
          ? new Date(`${selectedDate}T${checkInTime}:00`).toISOString()
          : undefined;
      const checkOutAt =
        checkOutTime && /^\d{2}:\d{2}$/.test(checkOutTime)
          ? new Date(`${selectedDate}T${checkOutTime}:00`).toISOString()
          : undefined;

      return upsertEmployeeAttendance({
        employeeId: attTarget.id,
        workDate: new Date(`${selectedDate}T00:00:00`).toISOString(),
        status: attStatus,
        checkInAt,
        checkOutAt,
        workedMinutes: workedMinutes.trim() ? Number(workedMinutes) : undefined,
        delayMinutes: delayMinutes.trim() ? Number(delayMinutes) : undefined,
        overtimeMinutes: overtimeMinutes.trim() ? Number(overtimeMinutes) : undefined,
        source: "MANUAL",
        notes: attNotes.trim() || undefined,
      } as any);
    },
    onSuccess: () => {
      setAttError(null);
      setAttTarget(null);
      queryClient.invalidateQueries({ queryKey: ["hr-daily-attendance", selectedDate] });
      toast.success("تردد روزانه ذخیره شد.");
    },
    onError: (e: unknown) => {
      setAttError(e instanceof ApiException ? e.message : "ذخیره تردد ناموفق بود.");
    },
  });

  const openPinDialog = (emp: EmployeeRow) => {
    setPinError(null);
    setPinValue("");
    setPinConfirm("");
    setPinTarget(emp);
  };

  const openAttendanceDialog = (emp: EmployeeRow, existing?: EmployeeAttendanceRow) => {
    setAttError(null);
    setAttTarget(emp);
    setAttStatus(existing?.status ?? "PRESENT");
    setCheckInTime(extractTimeInput(existing?.checkInAt, "08:00"));
    setCheckOutTime(extractTimeInput(existing?.checkOutAt, "17:00"));
    setWorkedMinutes(existing?.workedMinutes != null ? String(existing.workedMinutes) : "");
    setDelayMinutes(existing?.delayMinutes ? String(existing.delayMinutes) : "");
    setOvertimeMinutes(existing?.overtimeMinutes ? String(existing.overtimeMinutes) : "");
    setAttNotes((existing as any)?.notes ?? existing?.note ?? "");
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinTarget || pinMut.isPending) return;
    if (!/^\d{4,6}$/.test(pinValue.trim())) {
      setPinError("رمز تبلت کارگاه باید عددی و بین ۴ تا ۶ رقم باشد.");
      return;
    }
    if (pinValue.trim() !== pinConfirm.trim()) {
      setPinError("تکرار رمز با مقدار واردشده یکسان نیست.");
      return;
    }
    setPinError(null);
    pinMut.mutate({ employeeId: pinTarget.id, body: { pin: pinValue.trim() } });
  };

  return (
    <div className="space-y-4">
      {/* نوار خلاصه و کنترل تاریخ */}
      <Card className="border-border shadow-2xs">
        <CardContent className="p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-9"
                title="روز قبل"
                onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
              >
                <ChevronRight className="size-4" />
              </Button>
              <div className="w-44">
                <JalaliDateInput value={selectedDate} onChange={setSelectedDate} />
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-9"
                title="روز بعد"
                onClick={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
              >
                <ChevronLeft className="size-4" />
              </Button>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-9 text-xs"
              onClick={() => setSelectedDate(todayIsoDate())}
            >
              امروز ({faDate(todayIsoDate())})
            </Button>
            <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 text-xs">
              <Link href="/admin/shop-floor">
                <TabletSmartphone className="size-3.5 text-primary" />
                <span>باز کردن تبلت کارگاه</span>
                <ExternalLink className="size-3" />
              </Link>
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="outline" className="gap-1 bg-emerald-500/10 text-emerald-700 border-emerald-500/30">
              <CheckCircle2 className="size-3" />
              حاضر: {toFa(summary.present)}
            </Badge>
            <Badge variant="outline" className="gap-1 bg-rose-500/10 text-rose-700 border-rose-500/30">
              <XCircle className="size-3" />
              غیبت: {toFa(summary.absent)}
            </Badge>
            <Badge variant="outline" className="gap-1 bg-sky-500/10 text-sky-700 border-sky-500/30">
              <Clock className="size-3" />
              مرخصی: {toFa(summary.leave)}
            </Badge>
            <Badge variant="outline" className="gap-1 bg-primary/10 text-primary border-primary/30">
              <KeyRound className="size-3" />
              دارای رمز تبلت: {toFa(summary.withPin)} از {toFa(summary.total)}
            </Badge>
          </div>
        </CardContent>
      </Card>

      {/* فیلترهای جستجو و واحد */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="size-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="جستجوی نام، کد پرسنلی یا سمت..."
            className="h-9 pr-9 text-xs"
          />
        </div>

        <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
          <SelectTrigger className="h-9 w-48 text-xs">
            <SelectValue placeholder="همه واحدها" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همه واحدها</SelectItem>
            {departments.map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={pinFilter} onValueChange={(v) => setPinFilter(v as typeof pinFilter)}>
          <SelectTrigger className="h-9 w-48 text-xs">
            <SelectValue placeholder="وضعیت رمز تبلت" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همه پرسنل ({toFa(summary.total)})</SelectItem>
            <SelectItem value="WITH_PIN">دارای رمز تبلت ({toFa(summary.withPin)})</SelectItem>
            <SelectItem value="WITHOUT_PIN">بدون رمز تبلت ({toFa(summary.withoutPin)})</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* جدول جامع حضور و غیاب روزانه + مدیریت رمز تبلت کارگاه */}
      <Card className="border-border shadow-2xs overflow-hidden">
        <CardHeader className="border-b border-border bg-muted/30 py-3 px-4 flex flex-row items-center justify-between">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <CalendarCheck className="size-4 text-primary" />
            <span>حضور و غیاب روز {faDate(selectedDate)} و مدیریت رمز تبلت کارگاه</span>
          </CardTitle>
          <span className="text-xs text-muted-foreground">
            {toFa(filteredEmployees.length)} نفر
          </span>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {filteredEmployees.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground space-y-1.5">
              <Users className="mx-auto size-7 opacity-60" />
              <p className="font-semibold text-foreground">پرسنلی با این فیلتر یافت نشد.</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>نام و کد پرسنلی</TableHead>
                  <TableHead>واحد / سمت</TableHead>
                  <TableHead className="text-center">وضعیت حضور</TableHead>
                  <TableHead className="text-center">ساعت ورود / خروج</TableHead>
                  <TableHead className="text-center">رمز تبلت کارگاه</TableHead>
                  <TableHead className="text-left">ثبت سریع و تنظیمات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredEmployees.map((emp) => {
                  const rec = attendanceMap.get(emp.id);
                  const meta = rec
                    ? ATTENDANCE_META[rec.status] ?? { label: rec.status, tone: "neutral" as KardoTone }
                    : null;
                  const hasPin = Boolean((emp as any).hasKioskPin);

                  return (
                    <TableRow key={emp.id}>
                      <TableCell>
                        <Link
                          href={`/admin/hr/employees/${emp.id}`}
                          className="font-semibold text-xs text-foreground hover:text-primary hover:underline"
                        >
                          {emp.firstName} {emp.lastName}
                        </Link>
                        <div className="text-[11px] text-muted-foreground font-mono">
                          کد {toFa(emp.personnelCode)}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        <div>{emp.jobTitle || "—"}</div>
                        {emp.department?.name && (
                          <div className="text-[11px] opacity-80">{emp.department.name}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        {meta ? (
                          <KardoStatusPill tone={meta.tone} label={meta.label} />
                        ) : (
                          <span className="text-[11px] text-muted-foreground">ثبت‌نشده</span>
                        )}
                      </TableCell>
                      <TableCell className="text-center text-xs font-mono tabular-nums">
                        {rec ? (
                          <span>
                            {rec.checkInAt ? faTime(rec.checkInAt) : "—"} تا{" "}
                            {rec.checkOutAt ? faTime(rec.checkOutAt) : "—"}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        <div className="inline-flex items-center gap-1.5">
                          {hasPin ? (
                            <KardoStatusPill tone="success" icon={ShieldCheck} label="رمز فعال" />
                          ) : (
                            <KardoStatusPill tone="neutral" label="تنظیم‌نشده" />
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {canApproveAttendance && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant={rec?.status === "PRESENT" ? "default" : "outline"}
                                disabled={quickStatusMut.isPending}
                                onClick={() =>
                                  quickStatusMut.mutate({ employeeId: emp.id, status: "PRESENT" })
                                }
                                className="h-7 px-2 text-[11px]"
                              >
                                حاضر
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant={rec?.status === "UNAUTHORIZED_ABSENCE" ? "destructive" : "outline"}
                                disabled={quickStatusMut.isPending}
                                onClick={() =>
                                  quickStatusMut.mutate({
                                    employeeId: emp.id,
                                    status: "UNAUTHORIZED_ABSENCE",
                                  })
                                }
                                className="h-7 px-2 text-[11px]"
                              >
                                غایب
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant={rec?.status === "LEAVE" ? "secondary" : "outline"}
                                disabled={quickStatusMut.isPending}
                                onClick={() =>
                                  quickStatusMut.mutate({ employeeId: emp.id, status: "LEAVE" })
                                }
                                className="h-7 px-2 text-[11px]"
                              >
                                مرخصی
                              </Button>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                title="ویرایش ساعت و جزئیات تردد"
                                onClick={() => openAttendanceDialog(emp, rec)}
                                className="size-7"
                              >
                                <Pencil className="size-3.5" />
                              </Button>
                            </>
                          )}
                          {canManagePin && (
                            <Button
                              type="button"
                              size="sm"
                              variant={hasPin ? "outline" : "default"}
                              onClick={() => openPinDialog(emp)}
                              className="h-7 gap-1 px-2.5 text-[11px] font-semibold"
                            >
                              <KeyRound className="size-3" />
                              <span>{hasPin ? "تغییر رمز" : "تعیین رمز"}</span>
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* دیالوگ تنظیم / تغییر / حذف رمز تبلت کارگاه */}
      <Dialog open={Boolean(pinTarget)} onOpenChange={(v) => !v && setPinTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              رمز تبلت کارگاه — {pinTarget?.firstName} {pinTarget?.lastName}
            </DialogTitle>
            <DialogDescription className="text-xs">
              این رمز ۴ تا ۶ رقمی به‌صورت رمزنگاری‌شده ذخیره می‌شود و کارمند با آن روی تبلت مشترک کارگاه وارد نوبت خود می‌شود.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handlePinSubmit} className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <Label htmlFor="hr-tablet-pin-input">رمز جدید (۴ تا ۶ رقم)</Label>
              <Input
                id="hr-tablet-pin-input"
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinValue}
                onChange={(e) => setPinValue(e.target.value)}
                placeholder="مثلاً 1234"
                dir="ltr"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hr-tablet-pin-confirm">تکرار رمز</Label>
              <Input
                id="hr-tablet-pin-confirm"
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinConfirm}
                onChange={(e) => setPinConfirm(e.target.value)}
                placeholder="تکرار رمز جدید"
                dir="ltr"
              />
            </div>

            {pinError && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription className="text-xs">{pinError}</AlertDescription>
              </Alert>
            )}

            <DialogFooter className="flex flex-wrap items-center justify-between gap-2 pt-2">
              {pinTarget && Boolean((pinTarget as any).hasKioskPin) ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={pinMut.isPending}
                  onClick={() => {
                    setPinError(null);
                    pinMut.mutate({ employeeId: pinTarget.id, body: { clear: true } });
                  }}
                  className="gap-1"
                >
                  <Trash2 className="size-3.5" />
                  حذف رمز
                </Button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setPinTarget(null)}>
                  انصراف
                </Button>
                <Button type="submit" size="sm" disabled={pinMut.isPending}>
                  {pinMut.isPending ? "در حال ذخیره..." : "ذخیره رمز"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* دیالوگ ثبت/ویرایش جزئیات تردد روزانه */}
      <Dialog open={Boolean(attTarget)} onOpenChange={(v) => !v && setAttTarget(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              جزئیات حضور و غیاب — {attTarget?.firstName} {attTarget?.lastName} ({faDate(selectedDate)})
            </DialogTitle>
            <DialogDescription className="text-xs">
              ثبت ساعت دقیق ورود و خروج، تأخیر، اضافه‌کار و توضیحات روزانه.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!detailedAttMut.isPending) detailedAttMut.mutate();
            }}
            className="space-y-3 text-xs"
          >
            <div className="space-y-1.5">
              <Label>وضعیت حضور</Label>
              <Select
                value={attStatus}
                onValueChange={(v) => setAttStatus(v as EmployeeAttendanceStatus)}
              >
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(ATTENDANCE_META).map(([key, meta]) => (
                    <SelectItem key={key} value={key}>
                      {meta.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="att-checkin">ساعت ورود</Label>
                <Input
                  id="att-checkin"
                  type="time"
                  value={checkInTime}
                  onChange={(e) => setCheckInTime(e.target.value)}
                  dir="ltr"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="att-checkout">ساعت خروج</Label>
                <Input
                  id="att-checkout"
                  type="time"
                  value={checkOutTime}
                  onChange={(e) => setCheckOutTime(e.target.value)}
                  dir="ltr"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1.5">
                <Label>کارکرد (دقیقه)</Label>
                <Input
                  type="number"
                  min={0}
                  value={workedMinutes}
                  onChange={(e) => setWorkedMinutes(e.target.value)}
                  placeholder="خودکار"
                  dir="ltr"
                />
              </div>
              <div className="space-y-1.5">
                <Label>تأخیر (دقیقه)</Label>
                <Input
                  type="number"
                  min={0}
                  value={delayMinutes}
                  onChange={(e) => setDelayMinutes(e.target.value)}
                  placeholder="۰"
                  dir="ltr"
                />
              </div>
              <div className="space-y-1.5">
                <Label>اضافه‌کار (دقیقه)</Label>
                <Input
                  type="number"
                  min={0}
                  value={overtimeMinutes}
                  onChange={(e) => setOvertimeMinutes(e.target.value)}
                  placeholder="۰"
                  dir="ltr"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>یادداشت</Label>
              <Textarea
                rows={2}
                value={attNotes}
                onChange={(e) => setAttNotes(e.target.value)}
                placeholder="توضیح یا دلیل تأخیر / مأموریت..."
              />
            </div>

            {attError && (
              <Alert variant="destructive">
                <Lock className="h-4 w-4" />
                <AlertDescription className="text-xs">{attError}</AlertDescription>
              </Alert>
            )}

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setAttTarget(null)}>
                انصراف
              </Button>
              <Button type="submit" size="sm" disabled={detailedAttMut.isPending}>
                {detailedAttMut.isPending ? "در حال ذخیره..." : "ثبت تردد"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
