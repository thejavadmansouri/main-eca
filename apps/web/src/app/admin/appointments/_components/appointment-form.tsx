"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarDays, Check, Plus, Search, Trash2, UserPlus } from "lucide-react";

import { searchCustomers } from "@/lib/api";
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
import type { Customer } from "@/lib/types";
import { useAuthStore } from "@/lib/auth-store";

import { JalaliDateInput } from "@/components/jalali-date-input";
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
      defaults?.participants
        ?.map((participant) => participant.userId)
        .filter((value): value is string => !!value) ?? [],
    guests,
    channels: defaults?.inviteChannels ?? ["SMS"],
    reminderHoursBefore:
      defaults?.reminderHoursBefore ??
      settings.defaultReminderHoursBefore ??
      24,
    sendConfirmation: defaults?.sendConfirmation ?? true,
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
  const [selectedLead, setSelectedLead] = React.useState<{
    id: string;
    title: string;
  } | null>(
    defaults?.crmLeadId
      ? {
          id: defaults.crmLeadId,
          title: defaults.crmLeadTitle ?? "فرصت فروش انتخاب‌شده",
        }
      : null,
  );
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
        ? { id: appointment.crmLead.id, title: appointment.crmLead.title }
        : defaults?.crmLeadId
          ? {
              id: defaults.crmLeadId,
              title: defaults.crmLeadTitle ?? "فرصت فروش انتخاب‌شده",
            }
          : null,
    );
    setCustomerSearch("");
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

    const payload: CreateAppointmentInput = {
      typeId: form.typeId,
      title: form.title.trim(),
      customerId: form.customerId || undefined,
      crmLeadId: form.crmLeadId || undefined,
      productionOrderId: form.productionOrderId || undefined,
      responsibleUserId: form.responsibleUserId || undefined,
      address: form.address || undefined,
      privateNote: form.privateNote || undefined,
      status: form.status as CreateAppointmentInput["status"],
      startTime: startDate.toISOString(),
      endTime: endDate.toISOString(),
      timezone: form.timezone,
      source: appointment?.source ?? "INTERNAL",
      resourceIds: form.resourceIds,
      participants:
        form.participantUserIds.length > 0
          ? form.participantUserIds.map((userId) => ({ userId }))
          : undefined,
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
      idempotencyKey: appointment ? undefined : idempotencyKey.current,
    };

    setSaving(true);
    try {
      if (appointment) {
        await onSave(
          { ...payload, version: appointment.version } satisfies UpdateAppointmentInput,
          appointment.id,
        );
      } else {
        await onSave(payload);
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
        className="max-h-[92vh] w-[min(96vw,56rem)] max-w-none overflow-y-auto p-0"
        dir="rtl"
      >
        <form onSubmit={submit} className="flex flex-col">
          <DialogHeader className="border-b px-5 py-4">
            <DialogTitle className="flex items-center gap-2 text-base">
              <CalendarDays className="size-5 text-primary" />
              {appointment ? "ویرایش قرار" : "ثبت قرار جدید"}
            </DialogTitle>
            <DialogDescription>
              زمان مطلق ذخیره می‌شود و در تقویم شمسی با منطقهٔ زمانی کارگاه نمایش داده می‌شود.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-5 px-5 py-4 lg:grid-cols-[1.4fr_1fr]">
            <div className="space-y-4">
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

              <div className="grid gap-3 sm:grid-cols-[1fr_0.8fr_0.7fr]">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-medium text-muted-foreground">تاریخ شمسی</span>
                  <JalaliDateInput value={form.date} onChange={(date) => set("date", date)} />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-medium text-muted-foreground">ساعت شروع</span>
                  <Input
                    type="time"
                    value={form.start}
                    onChange={(event) => set("start", event.target.value)}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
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
                      <Search className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={customerSearch}
                        onChange={(event) => setCustomerSearch(event.target.value)}
                        placeholder="جست‌وجوی مشتری با نام یا تلفن (اختیاری)"
                        className="pe-9"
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

                <div className="flex flex-wrap gap-2 text-xs">
                  {selectedLead && (
                    <Badge variant="outline" className="gap-1">
                      فرصت: {selectedLead.title}
                    </Badge>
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
                        <label key={resource.id} className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={form.resourceIds.includes(resource.id)}
                            onChange={() => toggleResource(resource.id)}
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
                        <label key={resource.id} className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={form.resourceIds.includes(resource.id)}
                            onChange={() => toggleResource(resource.id)}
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
                      <label key={resource.id} className="flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={form.participantUserIds.includes(resource.userId!)}
                          onChange={() => toggleParticipant(resource.userId!)}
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
                  <label className="mt-2 flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={overrideConflicts}
                      onChange={(event) => setOverrideConflicts(event.target.checked)}
                    />
                    با وجود تداخل، ثبت شود
                  </label>
                </div>
              )}

              <fieldset className="rounded-xl border p-3">
                <legend className="px-1 text-xs font-medium text-muted-foreground">
                  دعوت و یادآوری
                </legend>
                <div className="flex flex-wrap gap-3 text-xs">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={form.sendConfirmation}
                      onChange={(event) => set("sendConfirmation", event.target.checked)}
                    />
                    ارسال تأییدیه
                  </label>
                  {(["SMS", "EMAIL"] as ReminderChannel[]).map((channel) => (
                    <label key={channel} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={form.channels.includes(channel)}
                        onChange={() => toggleChannel(channel)}
                      />
                      {channel === "SMS" ? "پیامک" : "ایمیل"}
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

          {submitError && (
            <p role="alert" className="mx-5 mb-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {submitError}
            </p>
          )}

          <DialogFooter className="border-t px-5 py-3">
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
