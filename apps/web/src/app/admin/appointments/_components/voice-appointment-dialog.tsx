"use client";

import * as React from "react";
import { AlertTriangle, CalendarCheck2, Check, Mic, UserCheck, Volume2 } from "lucide-react";

import {
  type AppointmentSettingsRow,
  type AppointmentTypeRow,
  type VoiceAppointmentIntakeResult,
  voiceIntakeAppointment,
} from "@/lib/appointments";
import { faDate, faTime, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AppointmentFormDefaults } from "./appointment-form";

import { VoiceCapturePanel } from "@/components/voice-capture-panel";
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

export interface VoiceAppointmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  types: AppointmentTypeRow[];
  settings: AppointmentSettingsRow;
  onConfirm: (defaults: AppointmentFormDefaults) => void;
}

export function VoiceAppointmentDialog({
  open,
  onOpenChange,
  types,
  settings,
  onConfirm,
}: VoiceAppointmentDialogProps) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<VoiceAppointmentIntakeResult | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = React.useState<string>("");
  const [selectedLeadId, setSelectedLeadId] = React.useState<string>("");

  React.useEffect(() => {
    if (!open) {
      setError(null);
      setResult(null);
      setSelectedCustomerId("");
      setSelectedLeadId("");
    }
  }, [open]);

  const handleAnalyze = async (payload: {
    transcript: string;
    audioFile: File | null;
    saveAudio: boolean;
  }) => {
    setBusy(true);
    setError(null);
    try {
      const intake = await voiceIntakeAppointment({
        transcript: payload.transcript,
        file: payload.audioFile,
        saveAudio: payload.saveAudio,
      });
      setResult(intake);
      setSelectedCustomerId(intake.matchedCustomers[0]?.id ?? "");
      setSelectedLeadId(intake.matchedLeads[0]?.id ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "پردازش دستور صوتی انجام نشد.");
    } finally {
      setBusy(false);
    }
  };

  const confirmAndOpenForm = () => {
    if (!result) return;
    const customer = result.matchedCustomers.find((c) => c.id === selectedCustomerId);
    const lead = result.matchedLeads.find((l) => l.id === selectedLeadId);
    const guestName = result.extracted.contactName || customer?.fullName || lead?.contactName;
    const guestPhone =
      result.extracted.contactPhone || customer?.phone || lead?.contactPhone || "";

    const defaults: AppointmentFormDefaults = {
      title: result.extracted.title,
      typeId: result.extracted.typeId ?? types.find((t) => t.isActive)?.id,
      startTime: result.extracted.startTime ?? undefined,
      endTime: result.extracted.endTime ?? undefined,
      address: result.extracted.address ?? customer?.address ?? undefined,
      customerId: customer?.id ?? lead?.customerId ?? undefined,
      crmLeadId: lead?.id ?? undefined,
      crmLeadTitle: lead?.title ?? undefined,
      crmLeadContactName: lead?.contactName ?? undefined,
      crmLeadContactPhone: lead?.contactPhone ?? undefined,
      guests:
        guestName || guestPhone
          ? [{ name: guestName || "مشتری", phone: guestPhone || undefined }]
          : undefined,
      reminderHoursBefore: result.extracted.reminderHoursBefore ?? undefined,
      sourceTranscript: result.transcript || null,
      voiceAudioPath: result.audio?.path ?? null,
      voiceAudioMime: result.audio?.mime ?? null,
      voiceAudioExpiresAt: result.audio?.expiresAt ?? null,
    };

    onOpenChange(false);
    onConfirm(defaults);
  };

  const matchedTypeTitle =
    types.find((t) => t.id === result?.extracted.typeId)?.title ?? "تعیین‌نشده";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[min(96vw,46rem)] max-w-none sm:max-w-[min(96vw,46rem)] overflow-hidden p-0 gap-0"
        dir="rtl"
      >
        <DialogHeader className="shrink-0 border-b px-5 py-3.5">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Mic className="size-5 text-primary" />
            ثبت صوتی قرار
          </DialogTitle>
          <DialogDescription>
            عبارت قرار را بگویید یا بنویسید تا زمان، مشتری، سرنخ CRM، تداخل و یادآوری استخراج و برای تأیید آماده شود.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <VoiceCapturePanel
            busy={busy}
            allowAudioStorage={settings.voiceAudioStorageEnabled !== false}
            retentionDays={settings.voiceAudioRetentionDays ?? 30}
            onSubmit={handleAnalyze}
          />

          {error && (
            <p
              role="alert"
              className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {error}
            </p>
          )}

          {result && (
            <div className="space-y-3 rounded-xl border bg-muted/20 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                  <CalendarCheck2 className="size-4 text-primary" />
                  پیش‌نمایش اطلاعات استخراج‌شده
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {result.audio ? (
                    <Badge variant="secondary" className="gap-1">
                      <Volume2 className="size-3" /> صوت ذخیره شد (انقضا: {faDate(result.audio.expiresAt)})
                    </Badge>
                  ) : (
                    <Badge variant="outline">فقط متن ذخیره می‌شود</Badge>
                  )}
                </div>
              </div>

              {result.audioSkippedReason === "STORAGE_DISABLED" && (
                <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800">
                  ذخیرهٔ فایل صوتی در تنظیمات تقویم غیرفعال است؛ متن گفتار حفظ شد و فایل صوتی نگهداری نشد.
                </p>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg border bg-card px-2.5 py-2">
                  <span className="text-[11px] text-muted-foreground">عنوان پیشنهادی</span>
                  <p className="mt-0.5 font-medium">{result.extracted.title}</p>
                </div>
                <div className="rounded-lg border bg-card px-2.5 py-2">
                  <span className="text-[11px] text-muted-foreground">نوع قرار و مدت</span>
                  <p className="mt-0.5 font-medium">
                    {matchedTypeTitle} · {toFa(result.extracted.durationMinutes)} دقیقه
                  </p>
                </div>
                <div className="rounded-lg border bg-card px-2.5 py-2">
                  <span className="text-[11px] text-muted-foreground">زمان پیشنهادی</span>
                  <p className="mt-0.5 font-medium">
                    {result.extracted.startTime
                      ? `${faDate(result.extracted.startTime)} · ساعت ${faTime(result.extracted.startTime)}`
                      : "تاریخ یا ساعت مشخصی یافت نشد (در فرم تعیین کنید)"}
                  </p>
                </div>
                <div className="rounded-lg border bg-card px-2.5 py-2">
                  <span className="text-[11px] text-muted-foreground">مخاطب و یادآوری</span>
                  <p className="mt-0.5 font-medium">
                    {result.extracted.contactName ?? "نامشخص"}
                    {result.extracted.contactPhone ? ` (${result.extracted.contactPhone})` : ""}
                    {result.extracted.reminderHoursBefore !== null
                      ? ` · یادآوری ${toFa(result.extracted.reminderHoursBefore)} ساعت قبل`
                      : ""}
                  </p>
                </div>
              </div>

              {result.matchedCustomers.length > 0 && (
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                    <UserCheck className="size-3.5" /> مشتریان هم‌نام / هم‌شماره
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {result.matchedCustomers.map((c) => {
                      const active = selectedCustomerId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedCustomerId(active ? "" : c.id)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors",
                            active
                              ? "border-primary bg-primary/10 font-medium text-primary"
                              : "bg-card hover:bg-muted/60",
                          )}
                        >
                          {active && <Check className="size-3" />}
                          {c.fullName}
                          {c.phone ? ` · ${c.phone}` : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {result.matchedLeads.length > 0 && (
                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    فرصت‌های فروش (CRM) مرتبط
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {result.matchedLeads.map((l) => {
                      const active = selectedLeadId === l.id;
                      return (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => setSelectedLeadId(active ? "" : l.id)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors",
                            active
                              ? "border-primary bg-primary/10 font-medium text-primary"
                              : "bg-card hover:bg-muted/60",
                          )}
                        >
                          {active && <Check className="size-3" />}
                          {l.title} ({l.contactName})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {result.conflicts.length > 0 && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-amber-900">
                  <p className="flex items-center gap-1 font-semibold">
                    <AlertTriangle className="size-3.5" />
                    تداخل زمانی احتمالی در بازهٔ پیشنهادی:
                  </p>
                  <ul className="mt-1 space-y-0.5 text-[11px]">
                    {result.conflicts.map((c) => (
                      <li key={c.id}>
                        • {c.title} ({faTime(c.startTime)} تا {faTime(c.endTime)}
                        {c.responsibleUserName ? ` · ${c.responsibleUserName}` : ""}
                        {c.isSameUser ? " — در برنامهٔ شما" : ""})
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="shrink-0 border-t px-5 py-3">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            بستن
          </Button>
          {result && (
            <Button type="button" onClick={confirmAndOpenForm}>
              تأیید و بازکردن فرم قرار
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
