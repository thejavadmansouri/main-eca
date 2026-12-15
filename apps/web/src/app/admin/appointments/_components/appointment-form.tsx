"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarDays, Check, Mic, Plus, Search, Trash2, UserPlus } from "lucide-react";

import { getCrmLeads, searchCustomers } from "@/lib/api";
import {
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_RESOURCE_KIND_LABELS,
  type AppointmentResourceRow,
  type AppointmentLaunchDefaults,
  type AppointmentRow,
  type AppointmentSettingsRow,
  type AppointmentTypeRow,
  type CreateAppointmentInput,
  type ReminderChannel,
  type UpdateAppointmentInput,
  customerName,
  customerPhone,
  newIdempotencyKey,
} from "@/lib/appointments";
import {
  addMinutes,
  findConflicts,
  formatMinutesAsTime,
  minutesOfDay,
  parseTimeToMinutes,
  planReminders,
} from "@/lib/appointments-calendar";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CrmLeadRow, Customer } from "@/lib/types";
import { useAuthStore } from "@/lib/auth-store";

import { JalaliDateInput } from "@/components/jalali-date-input";
import { TimeInput } from "@/components/time-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface GuestDraft {
  id: string;
  name: string;
  phone: string;
  email: string;
}

interface FormState {
  typeId: string;
  title: string;
  customerId: string;
  crmLeadId: string;
  crmLeadTitle: string;
  productionOrderId: string;
  responsibleUserId: string;
  address: string;
  privateNote: string;
  status: string;
  date: string;
  start: string;
  duration: number;
  timezone: string;
  resourceIds: string[];
  participantUserIds: string[];
  guests: GuestDraft[];
  channels: ReminderChannel[];
  reminderHoursBefore: number;
  sendConfirmation: boolean;
  sourceTranscript: string | null;
  voiceAudioPath: string | null;
  voiceAudioMime: string | null;
  voiceAudioExpiresAt: string | null;
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function fromIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

function timeValue(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes(),
  ).padStart(2, "0")}`;
}

function durationBetween(start: Date, end: Date): number {
  return Math.max(5, Math.round((end.getTime() - start.getTime()) / 60_000));
}

function guestDraft(id?: string): GuestDraft {
  return { id: id ?? newIdempotencyKey(), name: "", phone: "", email: "" };
}

function initialForm(
  appointment: AppointmentRow | null,
  defaults: AppointmentFormDefaults | undefined,
  types: AppointmentTypeRow[],
  settings: AppointmentSettingsRow,
  currentUserId?: string,
): FormState {
  const sourceStart = new Date(
    appointment?.startTime ??
      defaults?.startTime ??
      new Date().toISOString(),
  );
  const typeId =
    appointment?.typeId ??
    defaults?.typeId ??
    types.find((type) => type.isActive)?.id ??
    "";
  const type = types.find((item) => item.id === typeId);
  const startTime = appointment?.startTime ?? defaults?.startTime;
  const endTime = appointment?.endTime ?? defaults?.endTime;
  const start = startTime ? new Date(startTime) : sourceStart;
  if (!startTime) {
    const current = minutesOfDay(new Date());
    const rounded = Math.ceil(current / 15) * 15;
    start.setHours(0, 0, 0, 0);
    start.setMinutes(rounded);
  }
  const end = endTime
    ? new Date(endTime)
    : addMinutes(start, type?.durationMinutes ?? 60);

  const providedGuests =
    appointment?.guests?.map((guest) => ({
      id: guest.id,
      name: guest.name,
      phone: guest.phone ?? "",
      email: guest.email ?? "",
    })) ??
    (defaults?.guests ?? []).map((guest) => ({
      id: newIdempotencyKey(),
      name: guest.name,
      phone: guest.phone ?? "",
      email: guest.email ?? "",
    }));

  // مخاطبِ تأییدیه/یادآوری از همان فرصت فروشِ CRM ازپیش پر می‌شود؛
  // وگرنه پیامک/ایمیل بدون گیرنده در صف می‌ماند.
  const leadContactName = defaults?.crmLeadContactName?.trim();
  const leadContactPhone = defaults?.crmLeadContactPhone?.trim();
  const guests =
    !appointment &&
    providedGuests.length === 0 &&
    defaults?.crmLeadId &&
    (leadContactName || leadContactPhone)
      ? [
          {
            id: newIdempotencyKey(),
            name: leadContactName || defaults?.crmLeadTitle || "مهمان",
            phone: leadContactPhone ?? "",
            email: "",
          },
        ]
      : providedGuests;

  return {
    typeId,
    title: appointment?.title ?? defaults?.title ?? "",
    customerId: appointment?.customerId ?? defaults?.customerId ?? "",
    crmLeadId: appointment?.crmLeadId ?? defaults?.crmLeadId ?? "",
    crmLeadTitle: appointment?.crmLead?.title ?? defaults?.crmLeadTitle ?? "",
    productionOrderId:
      appointment?.productionOrderId ?? defaults?.productionOrderId ?? "",
    responsibleUserId:
      appointment?.responsibleUserId ?? defaults?.responsibleUserId ?? currentUserId ?? "",
    address:
      appointment?.address ??
      defaults?.address ??
      "",
    privateNote: appointment?.privateNote ?? defaults?.privateNote ?? "",
    status: appointment?.status ?? defaults?.status ?? "SCHEDULED",
    date: toIsoDate(start),
    start: timeValue(start),
    duration: durationBetween(start, end),
    timezone: appointment?.timezone ?? defaults?.timezone ?? settings.timezone ?? "Asia/Tehran",
    resourceIds:
      appointment?.resourceAssignments?.map((assignment) => assignment.resourceId) ??
      defaults?.resourceIds ??
      [],
    participantUserIds:
      (appointment?.participants ?? defaults?.participants ?? [])
        .map((participant) => participant.userId)
        .filter((value): value is string => !!value),
    guests,
    channels: defaults?.inviteChannels ?? ["SMS"],
    reminderHoursBefore:
      defaults?.reminderHoursBefore ??
      settings.defaultReminderHoursBefore ??
      24,
    sendConfirmation: defaults?.sendConfirmation ?? true,
    sourceTranscript:
      appointment?.sourceTranscript ?? defaults?.sourceTranscript ?? null,
    voiceAudioPath:
      appointment?.voiceAudioPath ?? defaults?.voiceAudioPath ?? null,
    voiceAudioMime:
      appointment?.voiceAudioMime ?? defaults?.voiceAudioMime ?? null,
    voiceAudioExpiresAt:
      appointment?.voiceAudioExpiresAt ?? defaults?.voiceAudioExpiresAt ?? null,
  };
}

export type AppointmentFormDefaults = Partial<CreateAppointmentInput> &
  AppointmentLaunchDefaults;

export interface AppointmentFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment: AppointmentRow | null;
  defaults?: AppointmentFormDefaults;
  types: AppointmentTypeRow[];
  resources: AppointmentResourceRow[];
  existing: AppointmentRow[];
  settings: AppointmentSettingsRow;
  onSave: (
    input: CreateAppointmentInput | UpdateAppointmentInput,
    id?: string,
  ) => Promise<void>;
}

export function AppointmentFormDialog({
  open,
  onOpenChange,
  appointment,
  defaults,
  types,
  resources,
  existing,
  settings,
  onSave,
}: AppointmentFormDialogProps) {
  const user = useAuthStore((state) => state.user);
  const [form, setForm] = React.useState<FormState>(() =>
    initialForm(appointment, defaults, types, settings, user?.id),
  );
  const [customerSearch, setCustomerSearch] = React.useState("");
  const [selectedCustomer, setSelectedCustomer] = React.useState<Customer | null>(
    null,
  );
  const [leadSearch, setLeadSearch] = React.useState("");
  const [selectedLead, setSelectedLead] = React.useState<{
    id: string;
    title: string;
    nextFollowUp?: string | null;
  } | null>(
    defaults?.crmLeadId
      ? {
          id: defaults.crmLeadId,
          title: defaults.crmLeadTitle ?? "فرصت فروش انتخاب‌شده",
        }
      : null,
  );
  const [createCrmLead, setCreateCrmLead] = React.useState(false);
  const [syncCrmFollowUp, setSyncCrmFollowUp] = React.useState(false);
  const [overrideConflicts, setOverrideConflicts] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const idempotencyKey = React.useRef(newIdempotencyKey());
  const wasOpen = React.useRef(false);
  const appliedDefaults = React.useRef<AppointmentFormDefaults | undefined>(
    undefined,
  );

  // فرم همیشه در صفحه سوار است؛ بدون این بازنشانی، پیش‌فرض‌های تازه
  // (مشتری/فرصت/مخاطبِ CRM) هرگز روی useState اولیه اعمال نمی‌شدند.
  React.useEffect(() => {
    if (!open) {
      wasOpen.current = false;
      return;
    }
    const opening = !wasOpen.current;
    const defaultsChanged = defaults !== appliedDefaults.current;
    if (!opening && !defaultsChanged) return;

    wasOpen.current = true;
    appliedDefaults.current = defaults;
    setForm(initialForm(appointment, defaults, types, settings, user?.id));
    setSelectedCustomer(null);
    setSelectedLead(
      appointment?.crmLead
        ? {
            id: appointment.crmLead.id,
            title: appointment.crmLead.title,
            nextFollowUp: appointment.crmLead.nextFollowUp ?? null,
          }
        : defaults?.crmLeadId
          ? {
              id: defaults.crmLeadId,
              title: defaults.crmLeadTitle ?? "فرصت فروش انتخاب‌شده",
            }
          : null,
    );
    setCustomerSearch("");
    setLeadSearch("");
    setCreateCrmLead(false);
    setSyncCrmFollowUp(false);
    setOverrideConflicts(false);
    setSubmitError(null);
    setSaving(false);
    idempotencyKey.current = newIdempotencyKey();
  }, [open, appointment, defaults, types, settings, user?.id]);

  const customersQuery = useQuery({
    queryKey: ["appointment-customers", customerSearch],
    queryFn: () => searchCustomers(customerSearch, 12),
    enabled: open && customerSearch.trim().length > 0,
  });

  const leadsQuery = useQuery({
    queryKey: ["appointment-crm-leads", leadSearch],
    queryFn: () => getCrmLeads({ search: leadSearch }),
    enabled: open && leadSearch.trim().length > 0,
  });

  const activeTypes = types.filter((type) => type.isActive || type.id === form.typeId);
  const startDate = React.useMemo(() => {
    const day = fromIsoDate(form.date);
    if (!day) return null;
    const minutes = parseTimeToMinutes(form.start);
    return new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      Math.floor(minutes / 60),
      minutes % 60,
    );
  }, [form.date, form.start]);
  const endDate = startDate ? addMinutes(startDate, form.duration) : null;

  const conflicts = React.useMemo(() => {
    if (!startDate || !endDate) return [];
    return findConflicts(
      {
        id: appointment?.id,
        startTime: startDate,
        endTime: endDate,
        resourceIds: form.resourceIds,
        responsibleUserId: form.responsibleUserId || null,
        status: form.status,
      },
      existing,
      resources,
    );
  }, [startDate, endDate, form.resourceIds, form.responsibleUserId, form.status, appointment?.id, existing, resources]);

  const reminderPlan = React.useMemo(() => {
    if (!startDate) return null;
    return planReminders({
      appointmentId: appointment?.id ?? "new",
      version: (appointment?.version ?? 0) + 1,
      startTime: startDate,
      settings,
      channels: form.channels,
    });
  }, [startDate, appointment?.id, appointment?.version, settings, form.channels]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const toggleResource = (id: string) => {
    setForm((current) => ({
      ...current,
      resourceIds: current.resourceIds.includes(id)
        ? current.resourceIds.filter((item) => item !== id)
        : [...current.resourceIds, id],
    }));
  };

  const toggleParticipant = (id: string) => {
    setForm((current) => ({
      ...current,
      participantUserIds: current.participantUserIds.includes(id)
        ? current.participantUserIds.filter((item) => item !== id)
        : [...current.participantUserIds, id],
    }));
  };

  const toggleChannel = (channel: ReminderChannel) => {
    setForm((current) => ({
      ...current,
      channels: current.channels.includes(channel)
        ? current.channels.filter((item) => item !== channel)
        : [...current.channels, channel],
    }));
  };

  const updateGuest = (id: string, patch: Partial<GuestDraft>) => {
    setForm((current) => ({
      ...current,
      guests: current.guests.map((guest) =>
        guest.id === id ? { ...guest, ...patch } : guest,
      ),
    }));
  };

  const chooseCustomer = (customer: Customer) => {
    setSelectedCustomer(customer);
    setForm((current) => ({
      ...current,
      customerId: customer.id,
      address: current.address || customer.address || "",
      title: current.title || customer.fullName || customerName(customer) || "",
    }));
    setCustomerSearch("");
  };

  const chooseLead = (lead: CrmLeadRow) => {
    setSelectedLead({
      id: lead.id,
      title: lead.title,
      nextFollowUp: lead.nextFollowUp ?? null,
    });
    setCreateCrmLead(false);
    setSyncCrmFollowUp(false);
    setForm((current) => {
      const hasGuests = current.guests.some((g) => g.name.trim() || g.phone.trim());
      const nextGuests =
        !hasGuests && (lead.contactName || lead.contactPhone)
          ? [
              {
                id: newIdempotencyKey(),
                name: lead.contactName || lead.title,
                phone: lead.contactPhone && lead.contactPhone !== "نامشخص" ? lead.contactPhone : "",
                email: "",
              },
            ]
          : current.guests;
      return {
        ...current,
        crmLeadId: lead.id,
        crmLeadTitle: lead.title,
        customerId: current.customerId || lead.customerId || "",
        title: current.title || lead.title,
        guests: nextGuests,
      };
    });
    setLeadSearch("");
  };

  const staffResources = resources.filter(
    (resource) =>
      resource.kind === "STAFF" || resource.kind === "INSTALLER" || resource.kind === "OTHER",
  );
  const roomResources = resources.filter(
    (resource) => resource.kind === "ROOM" || resource.kind === "SHOWROOM",
  );
  const ownerCandidates = staffResources.filter(
    (resource) => !!resource.userId,
  );

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitError(null);
    if (!form.typeId) {
      setSubmitError("نوع قرار را انتخاب کنید.");
      return;
    }
    if (!startDate || !endDate) {
      setSubmitError("تاریخ و ساعت شروع معتبر نیست.");
      return;
    }
    if (endDate.getTime() <= startDate.getTime()) {
      setSubmitError("پایان قرار باید بعد از شروع باشد.");
      return;
    }
    if (conflicts.length > 0 && !overrideConflicts) {
      setSubmitError("این زمان با منبع یا مسئول دیگری تداخل دارد. زمان را عوض کنید یا ثبت با تداخل را تأیید کنید.");
      return;
    }
    if (!form.title.trim()) {
      setSubmitError("عنوان قرار را وارد کنید.");
      return;
    }

    const commonFields = {
      typeId: form.typeId,
      title: form.title.trim(),
      customerId: form.customerId || null,
      crmLeadId: form.crmLeadId || null,
      productionOrderId: form.productionOrderId || null,
      responsibleUserId: form.responsibleUserId || null,
      address: form.address || null,
      privateNote: form.privateNote || null,
      status: form.status as CreateAppointmentInput["status"],
      startTime: startDate.toISOString(),
      endTime: endDate.toISOString(),
      timezone: form.timezone,
      resourceIds: form.resourceIds,
      participants: form.participantUserIds.map((userId) => ({ userId })),
      guests: form.guests
        .filter((guest) => guest.name.trim())
        .map((guest) => ({
          name: guest.name.trim(),
          phone: guest.phone.trim() || undefined,
          email: guest.email.trim() || undefined,
        })),
      inviteChannels: form.channels,
      reminderHoursBefore: form.reminderHoursBefore,
      sendConfirmation: form.sendConfirmation,
      syncCrmFollowUp: form.crmLeadId ? syncCrmFollowUp : undefined,
    };

    setSaving(true);
    try {
      if (appointment) {
        const updatePayload: UpdateAppointmentInput = {
          ...commonFields,
          version: appointment.version,
        };
        await onSave(updatePayload, appointment.id);
      } else {
        const createPayload: CreateAppointmentInput = {
          ...commonFields,
          customerId: commonFields.customerId ?? undefined,
          crmLeadId: commonFields.crmLeadId ?? undefined,
          createCrmLead: !commonFields.crmLeadId && createCrmLead ? true : undefined,
          productionOrderId: commonFields.productionOrderId ?? undefined,
          responsibleUserId: commonFields.responsibleUserId ?? undefined,
          address: commonFields.address ?? undefined,
          privateNote: commonFields.privateNote ?? undefined,
          participants:
            commonFields.participants.length > 0
              ? commonFields.participants
              : undefined,
          source: "INTERNAL",
          sourceTranscript: form.sourceTranscript || undefined,
          voiceAudioPath: form.voiceAudioPath || undefined,
          voiceAudioMime: form.voiceAudioMime || undefined,
          voiceAudioExpiresAt: form.voiceAudioExpiresAt || undefined,
          idempotencyKey: idempotencyKey.current,
        };
        await onSave(createPayload);
      }
      onOpenChange(false);
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "ثبت قرار انجام نشد.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[min(96vw,64rem)] max-w-none sm:max-w-[min(96vw,64rem)] overflow-hidden p-0 gap-0"
        dir="rtl"
      >
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogHeader className="shrink-0 border-b px-5 py-3.5">
            <DialogTitle className="flex items-center gap-2 text-base">
              <CalendarDays className="size-5 text-primary" />
              {appointment ? "ویرایش قرار" : "ثبت قرار جدید"}
            </DialogTitle>
            <DialogDescription>
              زمان مطلق ذخیره می‌شود و در تقویم شمسی با منطقهٔ زمانی کارگاه نمایش داده می‌شود.
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {form.sourceTranscript && (
              <div className="mb-3 flex items-start gap-2 rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs">
                <Mic className="mt-0.5 size-3.5 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <span className="font-semibold text-primary">متن دستور صوتی:</span>{" "}
                  <span className="text-muted-foreground">{form.sourceTranscript}</span>
                </div>
              </div>
            )}
            <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
            <div className="min-w-0 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-medium text-muted-foreground">نوع قرار</span>
                  <select
                    value={form.typeId}
                    onChange={(event) => {
                      const typeId = event.target.value;
                      const type = types.find((item) => item.id === typeId);
                      setForm((current) => ({
                        ...current,
                        typeId,
                        duration: type?.durationMinutes ?? current.duration,
                      }));
                    }}
                    className="h-9 rounded-[10px] border bg-card px-3 text-sm"
                    required
                  >
                    <option value="">انتخاب کنید…</option>
                    {activeTypes.map((type) => (
                      <option key={type.id} value={type.id}>
                        {type.title} ({toFa(type.durationMinutes)} دقیقه)
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-medium text-muted-foreground">مسئول قرار</span>
                  <select
                    value={form.responsibleUserId}
                    onChange={(event) => set("responsibleUserId", event.target.value)}
                    className="h-9 rounded-[10px] border bg-card px-3 text-sm"
                  >
                    <option value="">بدون مسئول</option>
                    {ownerCandidates.map((resource) => (
                      <option key={resource.userId} value={resource.userId!}>
                        {resource.name}
                      </option>
                    ))}
                    {user && !ownerCandidates.some((r) => r.userId === user.id) && (
                      <option value={user.id}>{user.fullName || user.username} (من)</option>
                    )}
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-muted-foreground">عنوان قرار</span>
                <Input
                  value={form.title}
                  onChange={(event) => set("title", event.target.value)}
                  placeholder="مثلاً بازدید اندازه‌گیری پروژهٔ آقای رضایی"
                  required
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[auto_minmax(8.5rem,1fr)_minmax(6.5rem,0.75fr)]">
                <div className="flex min-w-0 flex-col gap-1 text-xs">
                  <span className="font-medium text-muted-foreground">تاریخ شمسی</span>
                  <JalaliDateInput value={form.date} onChange={(date) => set("date", date)} />
                </div>
                <div className="flex min-w-0 flex-col gap-1 text-xs">
                  <span className="font-medium text-muted-foreground">ساعت شروع</span>
                  <TimeInput
                    value={form.start}
                    onChange={(time) => set("start", time)}
                    aria-label="ساعت شروع"
                    required
                  />
                </div>
                <label className="flex min-w-0 flex-col gap-1 text-xs sm:col-span-2 xl:col-span-1">
                  <span className="font-medium text-muted-foreground">مدت (دقیقه)</span>
                  <Input
                    type="number"
                    min={5}
                    step={5}
                    value={form.duration}
                    onChange={(event) => set("duration", Number(event.target.value) || 5)}
                    dir="ltr"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-muted-foreground">مدت سریع:</span>
                {[30, 45, 60, 90, 120].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => set("duration", mins)}
                    className={cn(
                      "rounded-md border px-2 py-0.5 transition-colors",
                      form.duration === mins
                        ? "border-primary bg-primary/10 font-semibold text-primary"
                        : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {toFa(mins)} د
                  </button>
                ))}
              </div>

              {startDate && endDate && (
                <p className="text-xs text-muted-foreground">
                  پایان: <span className="font-medium text-foreground">{formatMinutesAsTime(minutesOfDay(endDate))}</span>
                  {" · "}
                  منطقهٔ زمانی: {form.timezone}
                </p>
              )}

              <div className="space-y-2 rounded-xl border p-3">
                <span className="text-xs font-medium text-muted-foreground">مشتری و اتصال‌ها</span>
                {form.customerId ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">
                      {selectedCustomer
                        ? selectedCustomer.fullName || customerName(selectedCustomer)
                        : "مشتری انتخاب‌شده"}
                    </Badge>
                    {selectedCustomer && (
                      <span dir="ltr" className="text-xs text-muted-foreground">
                        {customerPhone(selectedCustomer) ?? ""}
                      </span>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        set("customerId", "");
                        setSelectedCustomer(null);
                      }}
                    >
                      تغییر
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={customerSearch}
                        onChange={(event) => setCustomerSearch(event.target.value)}
                        placeholder="جست‌وجوی مشتری با نام یا تلفن (اختیاری)"
                        className="ps-9"
                      />
                    </div>
                    {customerSearch.trim() && (
                      <div className="max-h-40 overflow-y-auto rounded-lg border">
                        {customersQuery.isLoading ? (
                          <p className="p-3 text-xs text-muted-foreground">در حال جست‌وجو…</p>
                        ) : (customersQuery.data ?? []).length === 0 ? (
                          <p className="p-3 text-xs text-muted-foreground">
                            مشتری پیدا نشد؛ می‌توانید مهمان بیرونی ثبت کنید.
                          </p>
                        ) : (
                          (customersQuery.data ?? []).map((customer) => (
                            <button
                              key={customer.id}
                              type="button"
                              onClick={() => chooseCustomer(customer)}
                              className="flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-start text-xs last:border-b-0 hover:bg-muted/60"
                            >
                              <span className="font-medium">{customer.fullName}</span>
                              <span dir="ltr" className="text-muted-foreground">
                                {customerPhone(customer) ?? ""}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </>
                )}

                <div className="space-y-2 border-t pt-2 text-xs">
                  <span className="block font-medium text-muted-foreground">اتصال به فرصت فروش CRM (اختیاری)</span>
                  {form.crmLeadId && selectedLead ? (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="gap-1">
                          فرصت: {selectedLead.title}
                        </Badge>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            set("crmLeadId", "");
                            set("crmLeadTitle", "");
                            setSelectedLead(null);
                            setSyncCrmFollowUp(false);
                          }}
                        >
                          تغییر / حذف
                        </Button>
                      </div>
                      {selectedLead.nextFollowUp && (
                        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-muted-foreground">
                          <Checkbox
                            checked={syncCrmFollowUp}
                            onCheckedChange={(checked) => setSyncCrmFollowUp(checked === true)}
                          />
                          <span>به‌روزرسانی تاریخ پیگیری CRM با زمان این قرار (بدون جایگزینی خودکار)</span>
                        </label>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="relative">
                        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          value={leadSearch}
                          onChange={(event) => setLeadSearch(event.target.value)}
                          placeholder="جست‌وجوی فرصت فروش در CRM با عنوان، نام یا تلفن"
                          className="ps-9"
                        />
                      </div>
                      {leadSearch.trim() && (
                        <div className="max-h-36 overflow-y-auto rounded-lg border">
                          {leadsQuery.isLoading ? (
                            <p className="p-2.5 text-xs text-muted-foreground">در حال جست‌وجو…</p>
                          ) : (leadsQuery.data ?? []).length === 0 ? (
                            <p className="p-2.5 text-xs text-muted-foreground">فرصت فروشی پیدا نشد.</p>
                          ) : (
                            (leadsQuery.data ?? []).slice(0, 10).map((lead) => (
                              <button
                                key={lead.id}
                                type="button"
                                onClick={() => chooseLead(lead)}
                                className="flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-start text-xs last:border-b-0 hover:bg-muted/60"
                              >
                                <span className="truncate font-medium">{lead.title}</span>
                                <span className="shrink-0 text-muted-foreground">{lead.contactName}</span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                      {!appointment && (
                        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-muted-foreground">
                          <Checkbox
                            checked={createCrmLead}
                            onCheckedChange={(checked) => setCreateCrmLead(checked === true)}
                          />
                          <span>ایجاد هم‌زمان فرصت فروش در CRM برای این قرار</span>
                        </label>
                      )}
                    </>
                  )}
                  {form.productionOrderId && (
                    <Badge variant="outline">سفارش کارگاه: {form.productionOrderId.slice(0, 8)}</Badge>
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {staffResources.length > 0 && (
                  <fieldset className="rounded-xl border p-3">
                    <legend className="px-1 text-xs font-medium text-muted-foreground">
                      نیرو و نصاب
                    </legend>
                    <div className="mt-1 max-h-32 space-y-1 overflow-y-auto">
                      {staffResources.map((resource) => (
                        <label key={resource.id} className="flex cursor-pointer items-center gap-2 text-xs">
                          <Checkbox
                            checked={form.resourceIds.includes(resource.id)}
                            onCheckedChange={() => toggleResource(resource.id)}
                          />
                          <span>{resource.name}</span>
                          <span className="text-muted-foreground">
                            {APPOINTMENT_RESOURCE_KIND_LABELS[resource.kind]}
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}

                {roomResources.length > 0 && (
                  <fieldset className="rounded-xl border p-3">
                    <legend className="px-1 text-xs font-medium text-muted-foreground">
                      اتاق و شوروم
                    </legend>
                    <div className="mt-1 max-h-32 space-y-1 overflow-y-auto">
                      {roomResources.map((resource) => (
                        <label key={resource.id} className="flex cursor-pointer items-center gap-2 text-xs">
                          <Checkbox
                            checked={form.resourceIds.includes(resource.id)}
                            onCheckedChange={() => toggleResource(resource.id)}
                          />
                          <span>{resource.name}</span>
                          <span className="text-muted-foreground">
                            {APPOINTMENT_RESOURCE_KIND_LABELS[resource.kind]}
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
              </div>

              {ownerCandidates.length > 0 && (
                <fieldset className="rounded-xl border p-3">
                  <legend className="px-1 text-xs font-medium text-muted-foreground">
                    شرکت‌کنندگان داخلی
                  </legend>
                  <div className="mt-1 flex max-h-24 flex-wrap gap-x-4 gap-y-1 overflow-y-auto">
                    {ownerCandidates.map((resource) => (
                      <label key={resource.id} className="flex cursor-pointer items-center gap-2 text-xs">
                        <Checkbox
                          checked={form.participantUserIds.includes(resource.userId!)}
                          onCheckedChange={() => toggleParticipant(resource.userId!)}
                        />
                        <span>{resource.name}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}

              <fieldset className="rounded-xl border p-3">
                <legend className="flex items-center gap-1 px-1 text-xs font-medium text-muted-foreground">
                  <UserPlus className="size-3.5" /> مهمان بیرونی
                </legend>
                <div className="space-y-2">
                  {form.guests.map((guest) => (
                    <div key={guest.id} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                      <Input
                        value={guest.name}
                        onChange={(event) => updateGuest(guest.id, { name: event.target.value })}
                        placeholder="نام مهمان"
                      />
                      <Input
                        value={guest.phone}
                        onChange={(event) => updateGuest(guest.id, { phone: event.target.value })}
                        placeholder="تلفن"
                        dir="ltr"
                      />
                      <Input
                        value={guest.email}
                        onChange={(event) => updateGuest(guest.id, { email: event.target.value })}
                        placeholder="ایمیل"
                        dir="ltr"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                          setForm((current) => ({
                            ...current,
                            guests: current.guests.filter((item) => item.id !== guest.id),
                          }))
                        }
                        aria-label="حذف مهمان"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        guests: [...current.guests, guestDraft()],
                      }))
                    }
                  >
                    <Plus className="size-4" /> افزودن مهمان
                  </Button>
                </div>
              </fieldset>
            </div>

            <div className="space-y-4">
              {conflicts.length > 0 && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                  <p className="flex items-center gap-1.5 font-semibold text-amber-700">
                    <AlertTriangle className="size-4" /> تداخل پیش از ثبت
                  </p>
                  <ul className="mt-1 space-y-1 text-amber-800">
                    {conflicts.map(({ appointment: row, reasons }) => (
                      <li key={row.id}>
                        {row.title} — {reasons.join("، ")}
                      </li>
                    ))}
                  </ul>
                  <label className="mt-2 flex cursor-pointer items-center gap-2 font-medium">
                    <Checkbox
                      checked={overrideConflicts}
                      onCheckedChange={(checked) => setOverrideConflicts(checked === true)}
                    />
                    <span>با وجود تداخل، ثبت شود</span>
                  </label>
                </div>
              )}

              <fieldset className="rounded-xl border p-3">
                <legend className="px-1 text-xs font-medium text-muted-foreground">
                  دعوت و یادآوری
                </legend>
                <div className="flex flex-wrap gap-3 text-xs">
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={form.sendConfirmation}
                      onCheckedChange={(checked) => set("sendConfirmation", checked === true)}
                    />
                    <span>ارسال تأییدیه</span>
                  </label>
                  {(["SMS", "EMAIL"] as ReminderChannel[]).map((channel) => (
                    <label key={channel} className="flex cursor-pointer items-center gap-2">
                      <Checkbox
                        checked={form.channels.includes(channel)}
                        onCheckedChange={() => toggleChannel(channel)}
                      />
                      <span>{channel === "SMS" ? "پیامک" : "ایمیل"}</span>
                    </label>
                  ))}
                </div>
                <label className="mt-2 flex items-center gap-2 text-xs">
                  <span className="text-muted-foreground">یادآوری</span>
                  <select
                    value={form.reminderHoursBefore}
                    onChange={(event) => set("reminderHoursBefore", Number(event.target.value))}
                    className="h-8 rounded-lg border bg-card px-2"
                  >
                    <option value={1}>۱ ساعت قبل</option>
                    <option value={2}>۲ ساعت قبل</option>
                    <option value={4}>۴ ساعت قبل</option>
                    <option value={24}>۲۴ ساعت قبل</option>
                    <option value={48}>۴۸ ساعت قبل</option>
                  </select>
                </label>
                {reminderPlan && (
                  <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                    {reminderPlan.reminders.length === 0
                      ? "قرار همان روز است؛ فقط تأییدیهٔ اولیه ارسال می‌شود."
                      : reminderPlan.reminders
                          .map(
                            (item) =>
                              `${item.channel === "SMS" ? "پیامک" : "ایمیل"} ${item.scheduledFor.toLocaleString("fa-IR")}${
                                item.suppressed === "PAST" ? " (زمان گذشته — ارسال فوری)" : ""
                              }`,
                          )
                          .join(" · ")}
                  </p>
                )}
              </fieldset>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-muted-foreground">نشانی</span>
                <Input
                  value={form.address}
                  onChange={(event) => set("address", event.target.value)}
                  placeholder="نشانی محل بازدید یا نصب"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-muted-foreground">یادداشت خصوصی (فقط داخلی)</span>
                <Textarea
                  value={form.privateNote}
                  onChange={(event) => set("privateNote", event.target.value)}
                  rows={3}
                  placeholder="این متن هرگز به مهمان یا لینک عمومی نشان داده نمی‌شود."
                />
              </label>

              {appointment && (
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-medium text-muted-foreground">وضعیت</span>
                  <select
                    value={form.status}
                    onChange={(event) => set("status", event.target.value)}
                    className="h-9 rounded-[10px] border bg-card px-3 text-sm"
                  >
                    {APPOINTMENT_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {APPOINTMENT_STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                  <span className="text-[11px] text-muted-foreground">
                    نسخهٔ {toFa(appointment.version)} — تغییر هم‌زمان دو کاربر بی‌صدا بازنویسی نمی‌شود.
                  </span>
                </label>
              )}
            </div>
          </div>
          </div>

          {submitError && (
            <p role="alert" className="mx-5 mb-2 shrink-0 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {submitError}
            </p>
          )}

          <DialogFooter className="shrink-0 border-t px-5 py-3">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              انصراف
            </Button>
            <Button type="submit" disabled={saving || (conflicts.length > 0 && !overrideConflicts)}>
              {saving ? "در حال ثبت…" : appointment ? "ذخیرهٔ تغییرات" : "ثبت قرار"}
              {!saving && <Check className="ms-1 size-4" />}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
