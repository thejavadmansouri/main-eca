"use client";

import * as React from "react";
import {
  Clock3,
  ExternalLink,
  Link2,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Trash2,
} from "lucide-react";

import {
  GOOGLE_SYNC_LABELS,
  type AppointmentSettingsRow,
  type AppointmentTypeRow,
  type GoogleCalendarConnectionRow,
} from "@/lib/appointments";
import { faDateTime, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

const WEEK_DAYS = [
  { value: 1, label: "شنبه" },
  { value: 2, label: "یکشنبه" },
  { value: 3, label: "دوشنبه" },
  { value: 4, label: "سه‌شنبه" },
  { value: 5, label: "چهارشنبه" },
  { value: 6, label: "پنجشنبه" },
  { value: 7, label: "جمعه" },
];

export interface AppointmentsSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: AppointmentSettingsRow;
  types: AppointmentTypeRow[];
  connections: GoogleCalendarConnectionRow[];
  onSaveSettings: (input: Partial<AppointmentSettingsRow>) => Promise<void>;
  onSaveType: (input: Partial<AppointmentTypeRow> & { code: string; title: string }, id?: string) => Promise<void>;
  onConnectGoogle: (calendarId: string) => Promise<void>;
  onDisconnectGoogle: (connectionId: string) => Promise<void>;
}

export function AppointmentsSettingsDialog({
  open,
  onOpenChange,
  settings,
  types,
  connections,
  onSaveSettings,
  onSaveType,
  onConnectGoogle,
  onDisconnectGoogle,
}: AppointmentsSettingsDialogProps) {
  const [form, setForm] = React.useState(settings);
  const [calendarId, setCalendarId] = React.useState("primary");
  const [saving, setSaving] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [newType, setNewType] = React.useState({ title: "", durationMinutes: 60, color: "#0ea5e9" });

  React.useEffect(() => {
    if (open) {
      setForm(settings);
      setMessage(null);
      setError(null);
    }
  }, [open, settings]);

  const toggleDay = (value: number) => {
    setForm((current) => ({
      ...current,
      workingDays: current.workingDays.includes(value)
        ? current.workingDays.filter((day) => day !== value)
        : [...current.workingDays, value].sort((a, b) => a - b),
    }));
  };

  const saveSettings = async () => {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await onSaveSettings({
        defaultReminderHoursBefore: form.defaultReminderHoursBefore,
        sameDayOnlyConfirmation: form.sameDayOnlyConfirmation,
        timezone: form.timezone,
        workingHoursStart: form.workingHoursStart,
        workingHoursEnd: form.workingHoursEnd,
        workingDays: form.workingDays,
        holidays: form.holidays.filter(Boolean),
        bookingLeadMinutes: form.bookingLeadMinutes,
      });
      setMessage("تنظیمات تقویم ذخیره شد.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ذخیرهٔ تنظیمات انجام نشد.");
    } finally {
      setSaving(false);
    }
  };

  const addType = async () => {
    if (!newType.title.trim()) return;
    setError(null);
    try {
      await onSaveType({
        code: newType.title.trim().toUpperCase().replace(/\s+/g, "_"),
        title: newType.title.trim(),
        durationMinutes: Number(newType.durationMinutes) || 60,
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        color: newType.color,
        isActive: true,
      });
      setNewType({ title: "", durationMinutes: 60, color: "#0ea5e9" });
      setMessage("نوع قرار جدید اضافه شد.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "افزودن نوع قرار انجام نشد.");
    }
  };

  const updateTypeDuration = async (type: AppointmentTypeRow, durationMinutes: number) => {
    setError(null);
    try {
      await onSaveType(
        {
          code: type.code,
          title: type.title,
          durationMinutes,
          bufferBeforeMinutes: type.bufferBeforeMinutes,
          bufferAfterMinutes: type.bufferAfterMinutes,
          color: type.color,
          isActive: type.isActive,
        },
        type.id,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ویرایش نوع قرار انجام نشد.");
    }
  };

  const connect = async () => {
    setError(null);
    try {
      await onConnectGoogle(calendarId.trim() || "primary");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "اتصال گوگل آغاز نشد.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[min(96vw,54rem)] max-w-none overflow-y-auto p-0" dir="rtl">
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Settings2 className="size-5 text-primary" /> تنظیمات تقویم و قرارها
          </DialogTitle>
          <DialogDescription>
            ساعات کاری، تعطیلی، قالب یادآوری، انواع قرار و اتصال تقویم گوگل.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 px-5 py-4 lg:grid-cols-2">
          <section className="space-y-3 rounded-xl border p-3">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Clock3 className="size-3.5" /> ساعات کاری و ظرفیت
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-muted-foreground">شروع</span>
                <Input
                  type="time"
                  value={form.workingHoursStart}
                  onChange={(event) => setForm({ ...form, workingHoursStart: event.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-muted-foreground">پایان</span>
                <Input
                  type="time"
                  value={form.workingHoursEnd}
                  onChange={(event) => setForm({ ...form, workingHoursEnd: event.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-muted-foreground">منطقهٔ زمانی</span>
                <Input
                  value={form.timezone}
                  onChange={(event) => setForm({ ...form, timezone: event.target.value })}
                  dir="ltr"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-muted-foreground">حداقل فاصلهٔ رزرو (دقیقه)</span>
                <Input
                  type="number"
                  min={0}
                  value={form.bookingLeadMinutes}
                  onChange={(event) => setForm({ ...form, bookingLeadMinutes: Number(event.target.value) || 0 })}
                  dir="ltr"
                />
              </label>
            </div>

            <div>
              <p className="mb-1 text-xs text-muted-foreground">روزهای کاری</p>
              <div className="flex flex-wrap gap-2">
                {WEEK_DAYS.map((day) => (
                  <label
                    key={day.value}
                    className={cn(
                      "flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px]",
                      form.workingDays.includes(day.value)
                        ? "border-primary/40 bg-primary/10 text-primary"
                        : "text-muted-foreground",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={form.workingDays.includes(day.value)}
                      onChange={() => toggleDay(day.value)}
                    />
                    {day.label}
                  </label>
                ))}
              </div>
            </div>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">تعطیلی‌ها (YYYY-MM-DD، با کاما جدا کنید)</span>
              <Input
                value={form.holidays.join(", ")}
                onChange={(event) =>
                  setForm({ ...form, holidays: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) })
                }
                placeholder="2026-03-20, 2026-03-21"
                dir="ltr"
              />
            </label>

            <div className="grid gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-muted-foreground">یادآوری پیش‌فرض (ساعت قبل)</span>
                <Input
                  type="number"
                  min={0}
                  value={form.defaultReminderHoursBefore}
                  onChange={(event) => setForm({ ...form, defaultReminderHoursBefore: Number(event.target.value) || 0 })}
                  dir="ltr"
                />
              </label>
              <label className="mt-5 flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={form.sameDayOnlyConfirmation}
                  onChange={(event) => setForm({ ...form, sameDayOnlyConfirmation: event.target.checked })}
                />
                قرار همان روز فقط تأییدیه بگیرد
              </label>
            </div>

            <Button type="button" size="sm" onClick={saveSettings} disabled={saving}>
              {saving ? "در حال ذخیره…" : "ذخیرهٔ تنظیمات"}
              {!saving && <ShieldCheck className="ms-1 size-4" />}
            </Button>
          </section>

          <section className="space-y-3 rounded-xl border p-3">
            <h3 className="text-xs font-semibold text-muted-foreground">انواع قرار و مدت</h3>
            <div className="space-y-1.5">
              {types.map((type) => (
                <div key={type.id} className="flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs">
                  <span className="size-3 rounded-full" style={{ backgroundColor: type.color }} />
                  <span className="min-w-0 flex-1 truncate font-medium">{type.title}</span>
                  <Input
                    type="number"
                    min={5}
                    step={5}
                    value={type.durationMinutes}
                    onChange={(event) => updateTypeDuration(type, Number(event.target.value) || 5)}
                    className="h-7 w-20"
                    dir="ltr"
                    aria-label={`مدت ${type.title}`}
                  />
                  <span className="text-muted-foreground">دقیقه</span>
                  {!type.isActive && <Badge variant="outline">غیرفعال</Badge>}
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed p-2">
              <label className="flex flex-1 flex-col gap-1 text-[11px]">
                <span className="text-muted-foreground">نوع جدید</span>
                <Input
                  value={newType.title}
                  onChange={(event) => setNewType({ ...newType, title: event.target.value })}
                  placeholder="مثلاً بازدید فنی"
                />
              </label>
              <Input
                type="number"
                min={5}
                step={5}
                value={newType.durationMinutes}
                onChange={(event) => setNewType({ ...newType, durationMinutes: Number(event.target.value) || 60 })}
                className="w-20"
                dir="ltr"
                aria-label="مدت نوع جدید"
              />
              <Input
                type="color"
                value={newType.color}
                onChange={(event) => setNewType({ ...newType, color: event.target.value })}
                className="h-9 w-12 p-1"
                aria-label="رنگ نوع جدید"
              />
              <Button type="button" size="sm" onClick={addType} disabled={!newType.title.trim()}>
                <Plus className="me-1 size-4" /> افزودن
              </Button>
            </div>
          </section>

          <section className="space-y-3 rounded-xl border p-3 lg:col-span-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <RefreshCw className="size-3.5" /> اتصال تقویم گوگل
            </h3>
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-1 flex-col gap-1 text-[11px]">
                <span className="text-muted-foreground">شناسهٔ تقویم مقصد (calendarId)</span>
                <Input value={calendarId} onChange={(event) => setCalendarId(event.target.value)} dir="ltr" placeholder="primary" />
              </label>
              <Button type="button" size="sm" onClick={connect}>
                <ExternalLink className="me-1 size-4" /> اتصال امن با OAuth
              </Button>
            </div>
            {connections.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                هیچ اتصال گوگلی ثبت نشده است. در نبود اتصال، وضعیت همگام‌سازی هر قرار «متصل نیست» نمایش داده می‌شود.
              </p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {connections.map((connection) => (
                  <li key={connection.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs">
                    <span dir="ltr" className="font-medium">{connection.googleEmail}</span>
                    <span dir="ltr" className="text-muted-foreground">{connection.calendarName || connection.calendarId}</span>
                    <Badge
                      variant="outline"
                      className={cn(
                        connection.syncStatus === "SYNCED" && "border-emerald-500/40 text-emerald-700",
                        (connection.syncStatus === "ERROR" || connection.syncStatus === "NEEDS_ATTENTION") &&
                          "border-destructive/40 text-destructive",
                      )}
                    >
                      {GOOGLE_SYNC_LABELS[connection.syncStatus]}
                    </Badge>
                    {connection.lastSyncAt && (
                      <span className="text-muted-foreground">آخرین همگام‌سازی: {faDateTime(connection.lastSyncAt)}</span>
                    )}
                    {connection.lastError && <span className="w-full text-destructive">{connection.lastError}</span>}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="ms-auto text-destructive"
                      onClick={() => onDisconnectGoogle(connection.id)}
                    >
                      <Trash2 className="me-1 size-3.5" /> قطع اتصال
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-[11px] text-muted-foreground">
              توکن‌ها فقط سمت سرور و رمزنگاری‌شده نگهداری می‌شوند؛ این صفحه هیچ توکنی دریافت نمی‌کند.
            </p>
          </section>
        </div>

        {(message || error) && (
          <p role={error ? "alert" : "status"} className={cn("mx-5 mb-3 rounded-lg px-3 py-2 text-xs", error ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-700")}>
            {error ?? message}
          </p>
        )}

        <DialogFooter className="border-t px-5 py-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            بستن
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
