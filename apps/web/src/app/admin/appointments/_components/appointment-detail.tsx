"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  History,
  Link2,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  RefreshCw,
  ShieldCheck,
  User,
  Users,
  X,
} from "lucide-react";

import {
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_STATUS_COLORS,
  APPOINTMENT_SOURCE_LABELS,
  GOOGLE_SYNC_LABELS,
  GUEST_RESPONSE_LABELS,
  REMINDER_STATUS_LABELS,
  BOOKING_PURPOSE_LABELS,
  appointmentResourceNames,
  appointmentTypeTitle,
  customerName,
  customerPhone,
  getAppointment,
  getAppointmentReminders,
  participantName,
  type AppointmentBookingLinkRow,
  type AppointmentResourceRow,
  type AppointmentRow,
  type AppointmentStatus,
  type AppointmentTypeRow,
  type BookingLinkPurpose,
} from "@/lib/appointments";
import { faDate, faDateTime, faTime, toFa } from "@/lib/format";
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
import { Textarea } from "@/components/ui/textarea";

export interface AppointmentDetailDialogProps {
  appointment: AppointmentRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  types: AppointmentTypeRow[];
  resources: AppointmentResourceRow[];
  onEdit: (appointment: AppointmentRow) => void;
  onCancel: (appointment: AppointmentRow, note?: string) => Promise<void>;
  onOutcome: (
    appointment: AppointmentRow,
    input: {
      outcome: string;
      noShow: boolean;
      nextFollowUpAt: string | null;
      nextFollowUpOwnerId: string | null;
    },
  ) => Promise<void>;
  onCreateLink: (
    appointment: AppointmentRow,
    purpose: BookingLinkPurpose,
    guestId?: string,
  ) => Promise<AppointmentBookingLinkRow>;
  onRevokeLink: (link: AppointmentBookingLinkRow) => Promise<void>;
}

function statusBadge(status: AppointmentStatus) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold",
        APPOINTMENT_STATUS_COLORS[status],
      )}
    >
      {APPOINTMENT_STATUS_LABELS[status]}
    </span>
  );
}

function Section({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2 rounded-xl border p-3">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <Icon className="size-3.5" />
        {title}
      </h3>
      {children}
    </section>
  );
}

export function AppointmentDetailDialog({
  appointment,
  open,
  onOpenChange,
  types,
  resources,
  onEdit,
  onCancel,
  onOutcome,
  onCreateLink,
  onRevokeLink,
}: AppointmentDetailDialogProps) {
  const detail = useQuery({
    queryKey: ["appointment", appointment?.id],
    queryFn: () => getAppointment(appointment!.id),
    enabled: open && !!appointment,
  });
  const reminders = useQuery({
    queryKey: ["appointment-reminders", appointment?.id],
    queryFn: () => getAppointmentReminders(appointment!.id),
    enabled: open && !!appointment,
  });

  const row = detail.data ?? appointment;
  const [outcome, setOutcome] = React.useState("");
  const [noShow, setNoShow] = React.useState(false);
  const [nextDate, setNextDate] = React.useState("");
  const [nextTime, setNextTime] = React.useState("09:00");
  const [nextOwner, setNextOwner] = React.useState("");
  const [savingOutcome, setSavingOutcome] = React.useState(false);
  const [linkBusy, setLinkBusy] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open || !row) return;
    setOutcome(row.outcome ?? "");
    setNoShow(!!row.noShow);
    setNextOwner(row.nextFollowUpOwnerId ?? "");
    if (row.nextFollowUpAt) {
      const date = new Date(row.nextFollowUpAt);
      setNextDate(
        `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
          date.getDate(),
        ).padStart(2, "0")}`,
      );
      setNextTime(
        `${String(date.getHours()).padStart(2, "0")}:${String(
          date.getMinutes(),
        ).padStart(2, "0")}`,
      );
    } else {
      setNextDate("");
      setNextTime("09:00");
    }
    setError(null);
  }, [open, row?.id, row?.outcome, row?.noShow, row?.nextFollowUpAt, row?.nextFollowUpOwnerId]);

  if (!row) return null;

  const start = new Date(row.startTime);
  const end = new Date(row.endTime);
  const duration = Math.max(0, Math.round((end.getTime() - start.getTime()) / 60_000));
  const names = appointmentResourceNames(row, resources);
  const activeReminders = reminders.data ?? row.reminders ?? [];

  const submitOutcome = async () => {
    if (!outcome.trim() && !noShow) {
      setError("نتیجهٔ قرار یا عدم حضور را ثبت کنید.");
      return;
    }
    const followUpAt =
      nextDate && nextTime
        ? new Date(`${nextDate}T${nextTime}:00`).toISOString()
        : null;
    setSavingOutcome(true);
    setError(null);
    try {
      await onOutcome(row, {
        outcome: outcome.trim(),
        noShow,
        nextFollowUpAt: followUpAt,
        nextFollowUpOwnerId: nextOwner || null,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ثبت نتیجه انجام نشد.");
    } finally {
      setSavingOutcome(false);
    }
  };

  const makeLink = async (purpose: BookingLinkPurpose, guestId?: string) => {
    const key = `${purpose}:${guestId ?? "all"}`;
    setLinkBusy(key);
    setError(null);
    try {
      await onCreateLink(row, purpose, guestId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ساخت لینک انجام نشد.");
    } finally {
      setLinkBusy(null);
    }
  };

  const linkUrl = (link: AppointmentBookingLinkRow) =>
    link.url ??
    (typeof window !== "undefined"
      ? `${window.location.origin}/book/${link.token}`
      : `/book/${link.token}`);

  const copy = async (link: AppointmentBookingLinkRow) => {
    try {
      await navigator.clipboard.writeText(linkUrl(link));
      setCopied(link.id);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setError("کپی لینک در این مرورگر ممکن نشد؛ لینک را دستی انتخاب کنید.");
    }
  };

  const requestCancel = async () => {
    const note = window.prompt("دلیل لغو (اختیاری):") ?? undefined;
    if (!window.confirm("این قرار لغو شود؟ ظرفیت منابع آزاد می‌شود.")) return;
    setError(null);
    try {
      await onCancel(row, note);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "لغو قرار انجام نشد.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[92vh] w-[min(96vw,58rem)] max-w-none overflow-y-auto p-0"
        dir="rtl"
      >
        <DialogHeader className="border-b px-5 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <DialogTitle className="flex flex-wrap items-center gap-2 text-base">
                {row.title}
                {statusBadge(row.status)}
                <Badge variant="outline">{appointmentTypeTitle(row, types)}</Badge>
              </DialogTitle>
              <DialogDescription className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1">
                  <CalendarClock className="size-3.5" />
                  {faDate(row.startTime)} · {faTime(row.startTime)} تا {faTime(row.endTime)}
                </span>
                <span>{toFa(duration)} دقیقه</span>
                <span>{row.timezone}</span>
                <span>{APPOINTMENT_SOURCE_LABELS[row.source]}</span>
              </DialogDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => onEdit(row)}>
                <Pencil className="me-1 size-4" /> ویرایش / جابه‌جایی
              </Button>
              {row.status !== "CANCELLED" && (
                <Button variant="outline" size="sm" onClick={requestCancel}>
                  <X className="me-1 size-4" /> لغو
                </Button>
              )}
            </div>
          </div>
        </DialogHeader>

        {error && (
          <p role="alert" className="mx-5 mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}

        <div className="grid gap-4 px-5 py-4 lg:grid-cols-[1.2fr_1fr]">
          <div className="space-y-3">
            <Section title="مشتری و اتصال‌ها" icon={User}>
              <div className="space-y-1 text-sm">
                <p className="font-medium">
                  {customerName(row.customer) ?? row.crmLead?.contactName ?? "بدون مشتری"}
                </p>
                {(customerPhone(row.customer) ?? row.crmLead?.contactPhone) && (
                  <p dir="ltr" className="text-xs text-muted-foreground">
                    {customerPhone(row.customer) ?? row.crmLead?.contactPhone}
                  </p>
                )}
                {row.crmLead && (
                  <p className="text-xs text-muted-foreground">فرصت فروش: {row.crmLead.title}</p>
                )}
                {row.productionOrder && (
                  <p className="text-xs text-muted-foreground">
                    سفارش کارگاه: {row.productionOrder.orderNumber ?? row.productionOrder.code ?? row.productionOrder.id}
                  </p>
                )}
              </div>
            </Section>

            <div className="grid gap-3 sm:grid-cols-2">
              <Section title="مسئول و منابع" icon={Users}>
                <p className="text-sm font-medium">
                  {row.responsibleUser?.fullName ?? row.responsibleUser?.username ?? "بدون مسئول"}
                </p>
                {names.length > 0 ? (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {names.map((name) => (
                      <Badge key={name} variant="secondary">
                        {name}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">منبعی رزرو نشده است.</p>
                )}
                {!!row.participants?.length && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    همراهان: {row.participants.map(participantName).join("، ")}
                  </p>
                )}
              </Section>

              <Section title="نشانی" icon={MapPin}>
                <p className="text-sm">{row.address || "ثبت نشده"}</p>
              </Section>
            </div>

            {row.privateNote && (
              <Section title="یادداشت خصوصی (فقط داخلی)" icon={ShieldCheck}>
                <p className="whitespace-pre-wrap text-sm">{row.privateNote}</p>
              </Section>
            )}

            <Section title="مهمانان بیرونی" icon={Users}>
              {row.guests?.length ? (
                <ul className="space-y-1.5">
                  {row.guests.map((guest) => (
                    <li key={guest.id} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{guest.name}</span>
                      <Badge variant="outline">{GUEST_RESPONSE_LABELS[guest.response]}</Badge>
                      {guest.phone && <span dir="ltr" className="text-xs text-muted-foreground">{guest.phone}</span>}
                      {guest.email && (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <Mail className="size-3" /> {guest.email}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">مهمان بیرونی ثبت نشده است.</p>
              )}
            </Section>

            <Section title="سابقهٔ تغییر" icon={History}>
              {row.history?.length ? (
                <ol className="space-y-2">
                  {row.history.slice().reverse().map((item) => (
                    <li key={item.id} className="text-xs">
                      <span className="font-medium">
                        {item.changeType}
                        {item.field ? ` · ${item.field}` : ""}
                      </span>
                      {item.oldValue || item.newValue ? (
                        <span className="text-muted-foreground">
                          {" "}
                          {item.oldValue ?? "—"} → {item.newValue ?? "—"}
                        </span>
                      ) : null}
                      <span className="block text-[11px] text-muted-foreground">
                        {faDateTime(item.createdAt)} · {item.actorUser?.fullName ?? "سیستم"}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-xs text-muted-foreground">سابقه‌ای ثبت نشده است.</p>
              )}
            </Section>
          </div>

          <div className="space-y-3">
            <Section title="یادآوری و دعوت" icon={MessageSquare}>
              {activeReminders.length ? (
                <ul className="space-y-1.5">
                  {activeReminders.map((reminder) => (
                    <li key={reminder.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1">
                        <Phone className="size-3" />
                        {reminder.channel === "SMS" ? "پیامک" : "ایمیل"}
                        <span className="text-muted-foreground">{faDateTime(reminder.scheduledFor)}</span>
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          reminder.status === "FAILED" && "border-destructive/40 text-destructive",
                          reminder.status === "DELIVERED" && "border-emerald-500/40 text-emerald-700",
                        )}
                      >
                        {REMINDER_STATUS_LABELS[reminder.status]}
                      </Badge>
                      {reminder.lastError && (
                        <span className="w-full text-[11px] text-destructive">خطا: {reminder.lastError}</span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {reminders.isLoading ? "در حال بارگذاری…" : "یادآوری‌ای برای این قرار ثبت نشده است."}
                </p>
              )}
            </Section>

            <Section title="لینک‌های رزرو و تأیید" icon={Link2}>
              <div className="flex flex-wrap gap-2">
                {(["BOOK", "CONFIRM", "CANCEL", "RESCHEDULE"] as BookingLinkPurpose[]).map(
                  (purpose) => (
                    <Button
                      key={purpose}
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={linkBusy === `${purpose}:all`}
                      onClick={() => makeLink(purpose)}
                    >
                      {BOOKING_PURPOSE_LABELS[purpose]}
                    </Button>
                  ),
                )}
              </div>
              {row.bookingLinks?.length ? (
                <ul className="mt-2 space-y-1.5">
                  {row.bookingLinks.map((link) => (
                    <li key={link.id} className="flex flex-wrap items-center gap-2 text-xs">
                      <Badge variant="outline">{BOOKING_PURPOSE_LABELS[link.purpose]}</Badge>
                      <span
                        className={cn(
                          "font-medium",
                          link.revokedAt
                            ? "text-destructive line-through"
                            : link.expiresAt && new Date(link.expiresAt).getTime() < Date.now()
                              ? "text-amber-700 line-through"
                              : "text-emerald-700",
                        )}
                      >
                        {link.revokedAt
                          ? "باطل‌شده"
                          : link.expiresAt
                            ? `انقضا ${faDate(link.expiresAt)}`
                            : "بدون انقضا"}
                      </span>
                      <Button type="button" variant="ghost" size="sm" onClick={() => copy(link)}>
                        {copied === link.id ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                        کپی
                      </Button>
                      <a
                        href={linkUrl(link)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
                      >
                        <ExternalLink className="size-3.5" /> بازکردن
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Section>

            <Section title="همگام‌سازی گوگل" icon={RefreshCw}>
              {row.googleSyncs?.length ? (
                <ul className="space-y-1 text-xs">
                  {row.googleSyncs.map((sync) => (
                    <li key={sync.id} className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{GOOGLE_SYNC_LABELS[sync.syncStatus]}</Badge>
                      {sync.googleEventId && <span className="font-mono text-[10px]">{sync.googleEventId}</span>}
                      {sync.lastSyncedAt && (
                        <span className="text-muted-foreground">{faDateTime(sync.lastSyncedAt)}</span>
                      )}
                      {sync.lastError && <span className="w-full text-destructive">{sync.lastError}</span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">این قرار به تقویم گوگل متصل نیست.</p>
              )}
            </Section>

            <Section title="نتیجه و پیگیری بعدی" icon={AlertTriangle}>
              <Textarea
                value={outcome}
                onChange={(event) => setOutcome(event.target.value)}
                rows={2}
                placeholder="نتیجهٔ جلسه، توافق‌ها یا دلیل عدم حضور…"
              />
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={noShow}
                  onChange={(event) => setNoShow(event.target.checked)}
                />
                مشتری/مهمان حاضر نشد (عدم حضور)
              </label>
              <div className="grid gap-2 sm:grid-cols-3">
                <Input
                  type="date"
                  value={nextDate}
                  onChange={(event) => setNextDate(event.target.value)}
                  aria-label="تاریخ پیگیری بعدی"
                />
                <Input
                  type="time"
                  value={nextTime}
                  onChange={(event) => setNextTime(event.target.value)}
                  aria-label="ساعت پیگیری بعدی"
                />
                <select
                  value={nextOwner}
                  onChange={(event) => setNextOwner(event.target.value)}
                  className="h-9 rounded-[10px] border bg-card px-2 text-xs"
                  aria-label="مسئول پیگیری"
                >
                  <option value="">مسئول پیگیری</option>
                  {resources
                    .filter((resource) => !!resource.userId)
                    .map((resource) => (
                      <option key={resource.id} value={resource.userId!}>
                        {resource.name}
                      </option>
                    ))}
                </select>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={savingOutcome}
                onClick={submitOutcome}
              >
                {savingOutcome ? "در حال ثبت…" : "ثبت نتیجه و پیگیری"}
                {!savingOutcome && <Check className="ms-1 size-4" />}
              </Button>
            </Section>
          </div>
        </div>

        <DialogFooter className="border-t px-5 py-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            بستن
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
