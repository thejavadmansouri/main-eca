"use client";

import * as React from "react";
import {
  Clock3,
  ExternalLink,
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
  type SaveAppointmentTypeInput,
} from "@/lib/appointments";
import { faDateTime } from "@/lib/format";
import { formatJalali, parseJalali, toGregorian, toIsoLocalDate } from "@/lib/jalali";
import { cn } from "@/lib/utils";

import { Badge } from "@/components/ui/badge";
import { TimeInput } from "@/components/time-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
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

/** تبدیل آرایه تاریخ‌های ISO ذخیره‌شده به رشته خوانای شمسی («۱۴۰۵/۰۱/۰۱، ۱۴۰۵/۰۱/۰۲»). */
function holidaysToJalaliText(holidays: string[]): string {
  return holidays
    .map((raw) => {
      const trimmed = raw.trim();
      if (!trimmed) return "";
      if (/^1[34]\d{2}[/-]\d{1,2}[/-]\d{1,2}$/.test(trimmed)) return trimmed;
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
      if (match) {
        const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        if (!Number.isNaN(d.getTime())) return formatJalali(d);
      }
      return trimmed;
    })
    .filter(Boolean)
    .join("، ");
}

/** پارس ورودی شمسی («۱۴۰۵/۰۱/۰۱، 1405-01-02») به آرایهٔ استاندارد ISO جهت ارسال به سرور. */
function parseJalaliHolidaysInput(text: string): string[] {
  return text
    .split(/[،,]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map((token) => {
      const parsed = parseJalali(token);
      if (parsed) {
        return toIsoLocalDate(toGregorian(parsed.jy, parsed.jm, parsed.jd));
      }
      return token;
    });
}

export interface AppointmentsSettingsPanelProps {
  settings: AppointmentSettingsRow;
  types: AppointmentTypeRow[];
  connections: GoogleCalendarConnectionRow[];
  onSaveSettings: (input: Partial<AppointmentSettingsRow>) => Promise<void>;
  onSaveType: (input: SaveAppointmentTypeInput, id?: string) => Promise<void>;
  onConnectGoogle: (calendarId: string) => Promise<void>;
  onDisconnectGoogle: (connectionId: string) => Promise<void>;
  active?: boolean;
}

export function AppointmentsSettingsPanel({
  settings,
  types,
  connections,
  onSaveSettings,
  onSaveType,
  onConnectGoogle,
  onDisconnectGoogle,
  active = true,
}: AppointmentsSettingsPanelProps) {
  const [form, setForm] = React.useState(settings);
  const [holidaysInput, setHolidaysInput] = React.useState(() => holidaysToJalaliText(settings.holidays));
  const [calendarId, setCalendarId] = React.useState("primary");
  const [saving, setSaving] = React.useState(false);
  const [addingType, setAddingType] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [newType, setNewType] = React.useState({ title: "", durationMinutes: 60, color: "#0ea5e9" });

  React.useEffect(() => {
    if (active) {
      setForm(settings);
      setHolidaysInput(holidaysToJalaliText(settings.holidays));
      setMessage(null);
      setError(null);
    }
  }, [active, settings]);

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
        holidays: parseJalaliHolidaysInput(holidaysInput),
        bookingLeadMinutes: form.bookingLeadMinutes,
        voiceAudioStorageEnabled: form.voiceAudioStorageEnabled ?? true,
        voiceAudioRetentionDays: form.voiceAudioRetentionDays ?? 30,
      });
      setMessage("تنظیمات تقویم ذخیره شد.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ذخیرهٔ تنظیمات انجام نشد.");
    } finally {
      setSaving(false);
    }
  };

  const addType = async () => {
    const trimmedTitle = newType.title.trim();
    if (trimmedTitle.length < 2 || addingType) return;
    setAddingType(true);
    setError(null);
    setMessage(null);
    try {
      await onSaveType({
        code: trimmedTitle.toUpperCase().replace(/\s+/g, "_"),
        title: trimmedTitle,
        durationMinutes: Math.max(5, Number(newType.durationMinutes) || 60),
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        color: newType.color,
        isActive: true,
      });
      setNewType({ title: "", durationMinutes: 60, color: "#0ea5e9" });
      setMessage("نوع قرار جدید اضافه شد.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "افزودن نوع قرار انجام نشد.");
    } finally {
      setAddingType(false);
    }
  };

  const updateTypeDuration = async (type: AppointmentTypeRow, durationMinutes: number) => {
    setError(null);
    try {
      await onSaveType(
        {
          title: type.title,
          durationMinutes: Math.max(5, durationMinutes),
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
    <div className="space-y-4">
      {(message || error) && (
        <p
          role={error ? "alert" : "status"}
          className={cn(
            "rounded-lg px-3 py-2 text-xs",
            error ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-700",
          )}
        >
          {error ?? message}
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <Clock3 className="size-3.5" /> ساعات کاری، ظرفیت و روزهای تعطیل
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">ساعت شروع کار</span>
              <TimeInput
                value={form.workingHoursStart}
                onChange={(time) => setForm({ ...form, workingHoursStart: time })}
                aria-label="ساعت شروع کار"
                required
              />
            </div>
            <div className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">ساعت پایان کار</span>
              <TimeInput
                value={form.workingHoursEnd}
                onChange={(time) => setForm({ ...form, workingHoursEnd: time })}
                aria-label="ساعت پایان کار"
                required
              />
            </div>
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
            <p className="mb-1.5 text-xs text-muted-foreground">روزهای کاری کارگاه و تیم فروش</p>
            <div className="flex flex-wrap gap-2">
              {WEEK_DAYS.map((day) => {
                const checked = form.workingDays.includes(day.value);
                return (
                  <label
                    key={day.value}
                    className={cn(
                      "flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors",
                      checked
                        ? "border-primary/40 bg-primary/10 text-primary"
                        : "text-muted-foreground hover:bg-muted/50",
                    )}
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => toggleDay(day.value)}
                    />
                    <span>{day.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">تعطیلی‌های رسمی (تاریخ شمسی ۱۴۰۵/۰۱/۰۱، با کاما جدا کنید)</span>
            <Input
              value={holidaysInput}
              onChange={(event) => setHolidaysInput(event.target.value)}
              placeholder="1405/01/01, 1405/01/02"
              dir="ltr"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2 items-center">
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
            <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
              <span>قرار همان روز فقط تأییدیه بگیرد</span>
              <Switch
                checked={form.sameDayOnlyConfirmation}
                onCheckedChange={(checked) => setForm({ ...form, sameDayOnlyConfirmation: checked })}
              />
            </div>
          </div>

          <div className="space-y-2 rounded-lg border bg-muted/20 p-3 text-xs">
            <span className="block font-medium text-muted-foreground">تنظیمات ثبت صوتی</span>
            <div className="grid gap-3 sm:grid-cols-2 items-center">
              <label className="flex cursor-pointer items-center gap-2">
                <Checkbox
                  checked={form.voiceAudioStorageEnabled ?? true}
                  onCheckedChange={(checked) =>
                    setForm({ ...form, voiceAudioStorageEnabled: Boolean(checked) })
                  }
                />
                <span>اجازهٔ ذخیرهٔ اختیاری فایل صوتی</span>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-muted-foreground">مدت نگهداری صدا (روز)</span>
                <Input
                  type="number"
                  min={0}
                  max={3650}
                  value={form.voiceAudioRetentionDays ?? 30}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      voiceAudioRetentionDays: Math.max(0, Number(event.target.value) || 0),
                    })
                  }
                  dir="ltr"
                />
              </label>
            </div>
          </div>

          <Button type="button" size="sm" onClick={saveSettings} disabled={saving}>
            {saving ? "در حال ذخیره…" : "ذخیرهٔ تنظیمات"}
            {!saving && <ShieldCheck className="ms-1 size-4" />}
          </Button>
        </section>

        <section className="space-y-3 rounded-xl border bg-card p-4">
          <h3 className="text-xs font-semibold text-muted-foreground">انواع قرار و مدت استاندارد</h3>
          <div className="max-h-52 space-y-1.5 overflow-y-auto pe-1">
            {types.map((type) => (
              <div key={type.id} className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs">
                <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: type.color }} />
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
          <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed p-2.5">
            <label className="flex flex-1 flex-col gap-1 text-[11px]">
              <span className="text-muted-foreground">نوع قرار جدید</span>
              <Input
                value={newType.title}
                onChange={(event) => setNewType({ ...newType, title: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void addType();
                  }
                }}
                placeholder="مثلاً بازدید فنی یا اندازه‌گیری"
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
            <Button
              type="button"
              size="sm"
              onClick={addType}
              disabled={addingType || newType.title.trim().length < 2}
            >
              <Plus className="me-1 size-4" />
              {addingType ? "در حال افزودن…" : "افزودن"}
            </Button>
          </div>
        </section>

        <section className="space-y-3 rounded-xl border bg-card p-4 lg:col-span-2">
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
    </div>
  );
}

export interface AppointmentsSettingsDialogProps {
  children?: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: AppointmentSettingsRow;
  types: AppointmentTypeRow[];
  connections: GoogleCalendarConnectionRow[];
  onSaveSettings: (input: Partial<AppointmentSettingsRow>) => Promise<void>;
  onSaveType: (input: SaveAppointmentTypeInput, id?: string) => Promise<void>;
  onConnectGoogle: (calendarId: string) => Promise<void>;
  onDisconnectGoogle: (connectionId: string) => Promise<void>;
}

export function AppointmentsSettingsDialog({
  children,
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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(96vw,64rem)] max-w-none sm:max-w-[min(96vw,64rem)] overflow-hidden p-0 gap-0" dir="rtl">
        <DialogHeader className="shrink-0 border-b px-5 py-3.5">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Settings2 className="size-5 text-primary" /> تنظیمات تقویم و قرارها
          </DialogTitle>
          <DialogDescription>
            ساعات کاری، تعطیلی‌های شمسی، یادآوری، انواع قرار و اتصال تقویم گوگل.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <AppointmentsSettingsPanel
            settings={settings}
            types={types}
            connections={connections}
            onSaveSettings={onSaveSettings}
            onSaveType={onSaveType}
            onConnectGoogle={onConnectGoogle}
            onDisconnectGoogle={onDisconnectGoogle}
            active={open}
          />
          {children}
        </div>

        <DialogFooter className="shrink-0 border-t px-5 py-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            بستن
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
