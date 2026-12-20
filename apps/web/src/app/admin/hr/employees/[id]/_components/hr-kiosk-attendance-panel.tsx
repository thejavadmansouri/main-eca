"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CalendarCheck,
  Clock,
  ExternalLink,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  TabletSmartphone,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import {
  getEmployeeAttendance,
  setEmployeeKioskPin,
  upsertEmployeeAttendance,
} from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { faDate, faTime, toFa } from "@/lib/format";
import type {
  EmployeeAttendanceSource,
  EmployeeAttendanceStatus,
  EmployeeRow,
} from "@/lib/types";
import { KardoStatusPill, type KardoTone } from "@/components/kardo-ds";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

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

const SOURCE_LABELS: Record<EmployeeAttendanceSource, string> = {
  MANUAL: "ثبت دستی",
  DEVICE: "دستگاه تردد",
  LEAVE_SYNC: "همگام‌سازی مرخصی",
};

export function HrKioskAttendancePanel({
  employee,
  canManagePin,
  canApproveAttendance,
}: {
  employee: EmployeeRow;
  canManagePin: boolean;
  canApproveAttendance: boolean;
}) {
  const queryClient = useQueryClient();

  // بازه تاریخ حضور و غیاب
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");

  // دیالوگ پین کیوسک
  const [pinDialogOpen, setPinDialogOpen] = React.useState(false);
  const [pinValue, setPinValue] = React.useState("");
  const [pinConfirm, setPinConfirm] = React.useState("");
  const [pinError, setPinError] = React.useState<{ text: string; isReadOnly?: boolean } | null>(null);

  // دیالوگ ثبت/ویرایش تردد رسمی
  const [attDialogOpen, setAttDialogOpen] = React.useState(false);
  const [workDate, setWorkDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [attStatus, setAttStatus] = React.useState<EmployeeAttendanceStatus>("PRESENT");
  const [checkInTime, setCheckInTime] = React.useState("08:00");
  const [checkOutTime, setCheckOutTime] = React.useState("17:00");
  const [workedMinutes, setWorkedMinutes] = React.useState("");
  const [delayMinutes, setDelayMinutes] = React.useState("");
  const [overtimeMinutes, setOvertimeMinutes] = React.useState("");
  const [attNote, setAttNote] = React.useState("");
  const [attError, setAttError] = React.useState<{ text: string; isReadOnly?: boolean } | null>(null);

  const attendanceQ = useQuery({
    queryKey: ["employee-attendance", employee.id, fromDate, toDate],
    queryFn: () =>
      getEmployeeAttendance(employee.id, {
        from: fromDate || undefined,
        to: toDate || undefined,
      }),
    enabled: Boolean(employee.id),
  });

  const pinMut = useMutation({
    mutationFn: (body: { pin?: string; clear?: boolean }) =>
      setEmployeeKioskPin(employee.id, body),
    onSuccess: (res) => {
      setPinError(null);
      setPinValue("");
      setPinConfirm("");
      setPinDialogOpen(false);
      queryClient.invalidateQueries({ queryKey: ["employee", employee.id] });
      toast.success(res.hasKioskPin ? "رمز تبلت کارگاه ثبت شد." : "رمز تبلت کارگاه حذف شد.");
    },
    onError: (e: unknown) => {
      const isRo =
        e instanceof ApiException &&
        (e.code === "PREVIEW_READ_ONLY" || (e.status === 403 && e.message.includes("پیش‌نمایش")));
      const msg = e instanceof ApiException ? e.message : "به‌روزرسانی رمز تبلت کارگاه ناموفق بود.";
      setPinError({ text: msg, isReadOnly: isRo });
    },
  });

  const attMut = useMutation({
    mutationFn: () => {
      const baseDate = workDate || new Date().toISOString().slice(0, 10);
      const checkInAt =
        checkInTime && /^\d{2}:\d{2}$/.test(checkInTime)
          ? new Date(`${baseDate}T${checkInTime}:00`).toISOString()
          : undefined;
      const checkOutAt =
        checkOutTime && /^\d{2}:\d{2}$/.test(checkOutTime)
          ? new Date(`${baseDate}T${checkOutTime}:00`).toISOString()
          : undefined;

      return upsertEmployeeAttendance({
        employeeId: employee.id,
        workDate: new Date(`${baseDate}T00:00:00`).toISOString(),
        status: attStatus,
        checkInAt,
        checkOutAt,
        workedMinutes: workedMinutes.trim() ? Number(workedMinutes) : undefined,
        delayMinutes: delayMinutes.trim() ? Number(delayMinutes) : undefined,
        overtimeMinutes: overtimeMinutes.trim() ? Number(overtimeMinutes) : undefined,
        source: "MANUAL",
        note: attNote.trim() || undefined,
      });
    },
    onSuccess: () => {
      setAttError(null);
      setAttDialogOpen(false);
      setAttNote("");
      queryClient.invalidateQueries({ queryKey: ["employee-attendance", employee.id] });
      queryClient.invalidateQueries({ queryKey: ["employee-summary", employee.id] });
      toast.success("رکورد حضور و غیاب رسمی ثبت شد.");
    },
    onError: (e: unknown) => {
      const isRo =
        e instanceof ApiException &&
        (e.code === "PREVIEW_READ_ONLY" || (e.status === 403 && e.message.includes("پیش‌نمایش")));
      const msg = e instanceof ApiException ? e.message : "ثبت حضور و غیاب ناموفق بود.";
      setAttError({ text: msg, isReadOnly: isRo });
    },
  });

  const handlePinSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinMut.isPending) return;
    if (!/^\d{4,6}$/.test(pinValue.trim())) {
      setPinError({ text: "رمز تبلت کارگاه باید عددی و بین ۴ تا ۶ رقم باشد." });
      return;
    }
    if (pinValue.trim() !== pinConfirm.trim()) {
      setPinError({ text: "تکرار رمز با مقدار واردشده یکسان نیست." });
      return;
    }
    setPinError(null);
    pinMut.mutate({ pin: pinValue.trim() });
  };

  const handleAttSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (attMut.isPending) return;
    if (!workDate) {
      setAttError({ text: "تاریخ کارکرد را انتخاب کنید." });
      return;
    }
    setAttError(null);
    attMut.mutate();
  };

  const attItems = attendanceQ.data?.items ?? [];

  return (
    <div className="space-y-4">
      {/* ۱. کارت مدیریت پین کیوسک کارگاه */}
      <Card className="border-border shadow-2xs">
        <CardHeader className="pb-3 flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <KeyRound className="size-4" />
            </div>
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <span>رمز تبلت خط تولید</span>
                {(employee as any).hasKioskPin ? (
                  <KardoStatusPill tone="success" icon={ShieldCheck} label="رمز فعال است" />
                ) : (
                  <KardoStatusPill tone="neutral" label="تنظیم‌نشده" />
                )}
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                اپراتور با این رمز ۴ تا ۶ رقمی روی تبلت مشترک کارگاه بدون ورود مجدد حساب جابه‌جا می‌شود.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
              <Link href="/admin/shop-floor">
                <TabletSmartphone className="size-3.5" />
                <span>تبلت خط تولید</span>
                <ExternalLink className="size-3" />
              </Link>
            </Button>
            {canManagePin && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setPinError(null);
                  setPinValue("");
                  setPinConfirm("");
                  setPinDialogOpen(true);
                }}
                className="h-8 gap-1.5 text-xs font-semibold"
              >
                <KeyRound className="size-3.5" />
                {(employee as any).hasKioskPin ? "تغییر / حذف رمز" : "تنظیم رمز تبلت"}
              </Button>
            )}
          </div>
        </CardHeader>
      </Card>

      {/* ۲. پنل حضور و غیاب رسمی */}
      <Card className="border-border shadow-2xs overflow-hidden">
        <CardHeader className="border-b border-border bg-muted/30 pb-3 flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div className="flex items-center gap-2">
            <CalendarCheck className="size-4 text-primary" />
            <div>
              <CardTitle className="text-sm font-bold">
                سوابق حضور و غیاب رسمی ({toFa(attendanceQ.data?.total ?? attItems.length)} روز)
              </CardTitle>
              <p className="text-[11px] text-muted-foreground">
                متصل به <code className="font-mono">GET /hr/employees/:id/attendance</code>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-muted-foreground">از:</span>
              <div className="w-36">
                <JalaliDateInput value={fromDate} onChange={(v) => setFromDate(v || "")} />
              </div>
              <span className="text-muted-foreground">تا:</span>
              <div className="w-36">
                <JalaliDateInput value={toDate} onChange={(v) => setToDate(v || "")} />
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => attendanceQ.refetch()}
              disabled={attendanceQ.isFetching}
              className="h-8 gap-1 text-xs"
            >
              <RefreshCw className={`size-3.5 ${attendanceQ.isFetching ? "animate-spin" : ""}`} />
              به‌روزرسانی
            </Button>
            {canApproveAttendance && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setAttError(null);
                  setAttDialogOpen(true);
                }}
                className="h-8 gap-1.5 text-xs font-semibold"
              >
                <Plus className="size-3.5" />
                ثبت / اصلاح تردد روزانه
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {attendanceQ.isLoading ? (
            <div className="p-6 text-xs text-muted-foreground">در حال دریافت سوابق حضور و غیاب...</div>
          ) : attendanceQ.isError ? (
            <div className="p-4">
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription className="text-xs">
                  {attendanceQ.error instanceof ApiException
                    ? attendanceQ.error.message
                    : "بارگذاری سوابق حضور و غیاب ناموفق بود."}
                </AlertDescription>
              </Alert>
            </div>
          ) : attItems.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground space-y-1">
              <Clock className="mx-auto size-6 text-muted-foreground/70" />
              <p className="font-semibold text-foreground">
                {attendanceQ.data?.missingReason || "رکورد حضور و غیاب رسمی در این بازه ثبت نشده است."}
              </p>
              {canApproveAttendance && (
                <p>با دکمه «ثبت / اصلاح تردد روزانه» می‌توانید حضور روزانه این همکار را ثبت کنید.</p>
              )}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>تاریخ کارکرد</TableHead>
                  <TableHead className="text-center">وضعیت</TableHead>
                  <TableHead className="text-center">ورود / خروج</TableHead>
                  <TableHead className="text-center">کارکرد / تأخیر / اضافه‌کار</TableHead>
                  <TableHead>منبع / ثبت‌کننده</TableHead>
                  <TableHead>یادداشت</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {attItems.map((row) => {
                  const meta = ATTENDANCE_META[row.status] ?? {
                    label: row.status,
                    tone: "neutral" as KardoTone,
                  };
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="text-xs font-semibold tabular-nums">
                        {faDate(row.workDate)}
                      </TableCell>
                      <TableCell className="text-center">
                        <KardoStatusPill tone={meta.tone} label={meta.label} />
                      </TableCell>
                      <TableCell className="text-center text-xs font-mono tabular-nums">
                        {row.checkInAt ? faTime(row.checkInAt) : "—"} تا{" "}
                        {row.checkOutAt ? faTime(row.checkOutAt) : "—"}
                      </TableCell>
                      <TableCell className="text-center text-xs tabular-nums">
                        <span>کارکرد: {row.workedMinutes != null ? `${toFa(row.workedMinutes)} د` : "—"}</span>
                        {(row.delayMinutes ?? 0) > 0 && (
                          <span className="text-amber-700 dark:text-amber-400 ms-2">
                            تأخیر: {toFa(row.delayMinutes ?? 0)} د
                          </span>
                        )}
                        {(row.overtimeMinutes ?? 0) > 0 && (
                          <span className="text-emerald-700 dark:text-emerald-400 ms-2">
                            اضافه‌کار: {toFa(row.overtimeMinutes ?? 0)} د
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {(row.source && SOURCE_LABELS[row.source]) ?? row.source ?? "—"}
                        {row.recordedBy?.fullName ? ` · ${row.recordedBy.fullName}` : ""}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-[180px] truncate">
                        {row.note || "—"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* دیالوگ تنظیم پین کیوسک */}
      <Dialog open={pinDialogOpen} onOpenChange={setPinDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              تنظیم رمز تبلت کارگاه — {employee.firstName} {employee.lastName}
            </DialogTitle>
            <DialogDescription className="text-xs">
              این رمز به صورت رمزنگاری‌شده ذخیره می‌شود و در صفحه تبلت خط تولید برای احراز اپراتور استفاده می‌شود.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handlePinSave} className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <Label htmlFor="kiosk-pin-input">رمز جدید (۴ تا ۶ رقم)</Label>
              <Input
                id="kiosk-pin-input"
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
              <Label htmlFor="kiosk-pin-confirm">تکرار رمز</Label>
              <Input
                id="kiosk-pin-confirm"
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
              <Alert variant={pinError.isReadOnly ? "default" : "destructive"}>
                {pinError.isReadOnly ? <Lock className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
                <AlertDescription className="text-xs">
                  {pinError.isReadOnly
                    ? `${pinError.text} — حالت پیش‌نمایش فقط‌خواندنی است.`
                    : pinError.text}
                </AlertDescription>
              </Alert>
            )}

            <DialogFooter className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={pinMut.isPending}
                onClick={() => {
                  setPinError(null);
                  pinMut.mutate({ clear: true });
                }}
                className="gap-1"
              >
                <Trash2 className="size-3.5" />
                حذف رمز
              </Button>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setPinDialogOpen(false)}>
                  انصراف
                </Button>
                <Button type="submit" size="sm" disabled={pinMut.isPending}>
                  {pinMut.isPending ? "در حال ثبت..." : "ذخیره رمز"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* دیالوگ ثبت/اصلاح تردد روزانه */}
      <Dialog open={attDialogOpen} onOpenChange={setAttDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              ثبت یا اصلاح تردد رسمی — {employee.firstName} {employee.lastName}
            </DialogTitle>
            <DialogDescription className="text-xs">
              اطلاعات به مسیر <code className="font-mono">PUT /hr/attendance</code> ارسال می‌شود و مستقیماً در محاسبه خلاصه عملکرد لحاظ می‌گردد.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAttSubmit} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>تاریخ کارکرد (شمسی) *</Label>
                <JalaliDateInput value={workDate} onChange={(v) => setWorkDate(v || "")} />
              </div>
              <div className="space-y-1.5">
                <Label>وضعیت تردد *</Label>
                <Select
                  value={attStatus}
                  onValueChange={(v) => setAttStatus(v as EmployeeAttendanceStatus)}
                >
                  <SelectTrigger className="w-full text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(ATTENDANCE_META).map(([k, m]) => (
                      <SelectItem key={k} value={k}>
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="att-in">ساعت ورود</Label>
                <Input
                  id="att-in"
                  type="time"
                  value={checkInTime}
                  onChange={(e) => setCheckInTime(e.target.value)}
                  dir="ltr"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="att-out">ساعت خروج</Label>
                <Input
                  id="att-out"
                  type="time"
                  value={checkOutTime}
                  onChange={(e) => setCheckOutTime(e.target.value)}
                  dir="ltr"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label htmlFor="att-work">کارکرد (دقیقه)</Label>
                <Input
                  id="att-work"
                  type="number"
                  min={0}
                  max={1440}
                  value={workedMinutes}
                  onChange={(e) => setWorkedMinutes(e.target.value)}
                  dir="ltr"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="att-delay">تأخیر (دقیقه)</Label>
                <Input
                  id="att-delay"
                  type="number"
                  min={0}
                  max={1440}
                  value={delayMinutes}
                  onChange={(e) => setDelayMinutes(e.target.value)}
                  dir="ltr"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="att-over">اضافه‌کار (دقیقه)</Label>
                <Input
                  id="att-over"
                  type="number"
                  min={0}
                  max={1440}
                  value={overtimeMinutes}
                  onChange={(e) => setOvertimeMinutes(e.target.value)}
                  dir="ltr"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="att-note">توضیحات</Label>
              <Textarea
                id="att-note"
                rows={2}
                value={attNote}
                onChange={(e) => setAttNote(e.target.value)}
                placeholder="علت تأخیر، مأموریت یا توضیحات کارکرد..."
              />
            </div>

            {attError && (
              <Alert variant={attError.isReadOnly ? "default" : "destructive"}>
                {attError.isReadOnly ? <Lock className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
                <AlertDescription className="text-xs">
                  {attError.isReadOnly
                    ? `${attError.text} — حالت پیش‌نمایش فقط‌خواندنی است.`
                    : attError.text}
                </AlertDescription>
              </Alert>
            )}

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setAttDialogOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" size="sm" disabled={attMut.isPending}>
                {attMut.isPending ? "در حال ثبت..." : "ثبت تردد"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
