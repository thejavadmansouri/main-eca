"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarCheck,
  CalendarClock,
  Check,
  Clock,
  Loader2,
  MapPin,
  Phone,
  ShieldCheck,
  User,
  X,
} from "lucide-react";

import {
  APPOINTMENT_STATUS_LABELS,
  BOOKING_PURPOSE_LABELS,
  bookPublicAppointment,
  cancelPublicAppointment,
  respondPublicAppointment,
  confirmPublicAppointment,
  getPublicAvailability,
  getPublicBooking,
  reschedulePublicAppointment,
  type PublicBookingContext,
} from "@/lib/appointments";
import {
  addDays,
  dateKey,
  jalaliFullDate,
  startOfDay,
  timeLabel,
  weekdayLabel,
} from "@/lib/appointments-calendar";
import { faDate, faTime, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

function appointmentSummary(context: PublicBookingContext | undefined) {
  const appointment = context?.appointment;
  if (!appointment) return null;
  const start = appointment.startTime ? new Date(appointment.startTime) : null;
  const end = appointment.endTime ? new Date(appointment.endTime) : null;
  return (
    <div className="space-y-2 rounded-xl border bg-muted/20 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold">{appointment.title}</span>
        {appointment.type?.title && <Badge variant="outline">{appointment.type.title}</Badge>}
        {appointment.status && (
          <Badge variant="secondary">{APPOINTMENT_STATUS_LABELS[appointment.status]}</Badge>
        )}
      </div>
      {start && end && (
        <p className="flex items-center gap-1.5 text-muted-foreground">
          <CalendarClock className="size-4" />
          {faDate(appointment.startTime!)} · {faTime(appointment.startTime!)} تا {faTime(appointment.endTime!)}
        </p>
      )}
      {appointment.responsibleName && (
        <p className="flex items-center gap-1.5 text-muted-foreground">
          <User className="size-4" /> {appointment.responsibleName}
        </p>
      )}
      {appointment.address && (
        <p className="flex items-center gap-1.5 text-muted-foreground">
          <MapPin className="size-4" /> {appointment.address}
        </p>
      )}
    </div>
  );
}

export default function PublicBookingPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";
  const queryClient = useQueryClient();
  const [selectedDate, setSelectedDate] = React.useState<string>(() => dateKey(new Date()));
  const [selectedStart, setSelectedStart] = React.useState<string | null>(null);
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [success, setSuccess] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const booking = useQuery({
    queryKey: ["public-booking", token],
    queryFn: () => getPublicBooking(token),
    enabled: !!token,
    retry: false,
  });

  const context = booking.data;
  const needsTime =
    context?.purpose === "BOOK" ||
    context?.purpose === "RESCHEDULE" ||
    !!context?.canReschedule;

  React.useEffect(() => {
    if (!context) return;
    setName((current) => current || context.guest?.name || "");
    setPhone((current) => current || context.guest?.phone || "");
    setEmail((current) => current || context.guest?.email || "");
    if (context.appointment?.startTime) {
      const start = new Date(context.appointment.startTime);
      setSelectedDate(dateKey(start));
      setSelectedStart(context.appointment.startTime);
    }
  }, [context]);

  const availability = useQuery({
    queryKey: ["public-availability", token, selectedDate],
    queryFn: () => getPublicAvailability(token, selectedDate),
    enabled: !!token && needsTime,
    retry: false,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["public-booking", token] });
    queryClient.invalidateQueries({ queryKey: ["public-availability", token] });
  };

  const bookMutation = useMutation({
    mutationFn: () =>
      context?.purpose === "RESCHEDULE"
        ? reschedulePublicAppointment(token, { startTime: selectedStart! })
        : bookPublicAppointment(token, {
            startTime: selectedStart!,
            name: name.trim() || undefined,
            phone: phone || undefined,
            email: email || undefined,
          }),
    onSuccess: () => {
      setSuccess(
        context?.purpose === "RESCHEDULE"
          ? "زمان قرار با موفقیت تغییر کرد. پیام تأیید برای شما ارسال می‌شود."
          : "درخواست رزرو شما ثبت شد. پیام تأیید برای شما ارسال می‌شود.",
      );
      setError(null);
      refresh();
    },
    onError: (cause) => {
      setError(cause instanceof Error ? cause.message : "ثبت رزرو انجام نشد.");
    },
  });

  const confirmMutation = useMutation({
    mutationFn: () => confirmPublicAppointment(token),
    onSuccess: () => {
      setSuccess("حضور شما تأیید شد.");
      setError(null);
      refresh();
    },
    onError: (cause) => setError(cause instanceof Error ? cause.message : "تأیید انجام نشد."),
  });

  const cancelMutation = useMutation({
    mutationFn: () => context?.purpose === "CONFIRM" ? respondPublicAppointment(token, "DECLINED") : cancelPublicAppointment(token, {}),
    onSuccess: () => {
      setSuccess(context?.purpose === "CONFIRM" ? "عدم حضور شما ثبت شد." : "این قرار لغو شد.");
      setError(null);
      refresh();
    },
    onError: (cause) => setError(cause instanceof Error ? cause.message : "ثبت درخواست انجام نشد."),
  });

  const days = React.useMemo(
    () => Array.from({ length: 14 }, (_, index) => addDays(startOfDay(new Date()), index)),
    [],
  );

  const slots = availability.data?.slots ?? [];

  if (!token) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-muted/20 p-4">
        <Card className="w-full max-w-md p-8 text-center">
          <X className="mx-auto mb-3 size-10 text-destructive" />
          <h1 className="text-lg font-bold">لینک رزرو معتبر نیست</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            لطفاً لینک ارسال‌شده در پیام یا ایمیل را دوباره باز کنید.
          </p>
        </Card>
      </main>
    );
  }

  if (booking.isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-muted/20 p-4">
        <Loader2 className="size-8 animate-spin text-primary" />
      </main>
    );
  }

  if (booking.isError || !context) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-muted/20 p-4">
        <Card className="w-full max-w-md p-8 text-center">
          <Clock className="mx-auto mb-3 size-10 text-amber-600" />
          <h1 className="text-lg font-bold">این لینک معتبر نیست یا منقضی شده است</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            برای دریافت لینک جدید با کارگاه تماس بگیرید. بازکردن لینک در پیش‌نمایش پیام‌رسان وضعیت قرار را تغییر
            نمی‌دهد.
          </p>
          <Button className="mt-5 w-full" variant="outline" onClick={() => booking.refetch()}>
            تلاش مجدد
          </Button>
        </Card>
      </main>
    );
  }

  const expired =
    (context.expiresAt && new Date(context.expiresAt).getTime() < Date.now()) ||
    !!context.revokedAt;

  if (expired) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-muted/20 p-4">
        <Card className="w-full max-w-md p-8 text-center">
          <Clock className="mx-auto mb-3 size-10 text-amber-600" />
          <h1 className="text-lg font-bold">این لینک منقضی یا باطل شده است</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            برای هماهنگی دوباره با کارگاه تماس بگیرید.
          </p>
        </Card>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-muted/20 px-4 py-8 text-foreground">
      <div className="mx-auto max-w-2xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-primary/70 text-white">
              <CalendarCheck className="size-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold">
                {context.businessName || "کاردو — رزرو وقت کارگاه"}
              </h1>
              <p className="text-xs text-muted-foreground">
                {BOOKING_PURPOSE_LABELS[context.purpose]}
              </p>
            </div>
          </div>
          <Badge variant="outline" className="gap-1">
            <ShieldCheck className="size-3.5" /> لینک اختصاصی و محدود
          </Badge>
        </header>

        {!context.appointment && context.type && (
          <p className="text-center font-bold">{context.type.title} · {context.type.durationMinutes.toLocaleString("fa-IR")} دقیقه</p>
        )}
        {appointmentSummary(context)}

        {success ? (
          <Card className="p-6 text-center">
            <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
              <Check className="size-6" />
            </div>
            <h2 className="text-base font-bold">انجام شد</h2>
            <p className="mt-2 text-sm text-muted-foreground">{success}</p>
            <p className="mt-3 text-[11px] text-muted-foreground">
              جزئیات فقط برای همین قرار و همین مهمان است و در دسترس دیگران قرار نمی‌گیرد.
            </p>
          </Card>
        ) : context.purpose === "CONFIRM" ? (
          <Card className="space-y-3 p-5">
            <h2 className="text-sm font-semibold">تأیید حضور</h2>
            <p className="text-xs text-muted-foreground">
              با تأیید، وضعیت پاسخ شما برای مسئول قرار ثبت می‌شود. بازکردن این صفحه به‌تنهایی چیزی را تغییر نمی‌دهد.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => confirmMutation.mutate()} disabled={confirmMutation.isPending || cancelMutation.isPending}>
                {confirmMutation.isPending ? "در حال ثبت…" : "حضور را تأیید می‌کنم"}
                {!confirmMutation.isPending && <Check className="ms-1 size-4" />}
              </Button>
              <Button
                variant="outline"
                onClick={() => cancelMutation.mutate()}
                disabled={confirmMutation.isPending || cancelMutation.isPending}
              >
                نمی‌توانم شرکت کنم
              </Button>
            </div>
          </Card>
        ) : context.purpose === "CANCEL" ? (
          <Card className="space-y-3 p-5">
            <h2 className="text-sm font-semibold">لغو قرار</h2>
            <p className="text-xs text-muted-foreground">
              با لغو، ظرفیت این زمان آزاد می‌شود. اگر اشتباه شده، با کارگاه تماس بگیرید.
            </p>
            <Button
              variant="destructive"
              onClick={() => cancelMutation.mutate()}
              disabled={confirmMutation.isPending || cancelMutation.isPending}
            >
              {cancelMutation.isPending ? "در حال لغو…" : "قرار را لغو می‌کنم"}
            </Button>
          </Card>
        ) : (
          <Card className="space-y-4 p-5">
            <div>
              <h2 className="text-sm font-semibold">
                {context.purpose === "RESCHEDULE" ? "انتخاب زمان جدید" : "انتخاب وقت آزاد"}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                فقط ساعت‌های آزاد نمایش داده می‌شود؛ ثبت نهایی همان کنترل تداخل داخلی را اجرا می‌کند.
              </p>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1">
              {days.map((day) => {
                const key = dateKey(day);
                const active = key === selectedDate;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setSelectedDate(key);
                      setSelectedStart(null);
                    }}
                    className={cn(
                      "flex min-w-20 shrink-0 flex-col items-center rounded-xl border px-3 py-2 text-xs transition-colors",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card hover:bg-muted/60",
                    )}
                  >
                    <span className={active ? "text-primary-foreground/80" : "text-muted-foreground"}>
                      {weekdayLabel(day)}
                    </span>
                    <span className="font-bold">{jalaliFullDate(day)}</span>
                  </button>
                );
              })}
            </div>

            {availability.isLoading ? (
              <p className="py-6 text-center text-xs text-muted-foreground">در حال دریافت ساعت‌های آزاد…</p>
            ) : availability.isError ? (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                دریافت ساعت‌های آزاد انجام نشد. روز دیگری را امتحان کنید.
              </p>
            ) : slots.length === 0 ? (
              <p className="rounded-lg bg-muted/50 px-3 py-4 text-center text-xs text-muted-foreground">
                برای این روز وقت آزادی نیست. روز دیگری را انتخاب کنید.
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {slots.map((slot) => {
                  const active = selectedStart === slot.startTime;
                  return (
                    <button
                      key={slot.startTime}
                      type="button"
                      onClick={() => setSelectedStart(slot.startTime)}
                      className={cn(
                        "rounded-lg border px-2 py-2 text-xs font-medium transition-colors",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-card hover:bg-muted/60",
                      )}
                    >
                      {timeLabel(new Date(slot.startTime))}
                    </button>
                  );
                })}
              </div>
            )}

            {context.purpose === "BOOK" && (
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-muted-foreground">نام و نام خانوادگی</span>
                  <Input value={name} onChange={(event) => setName(event.target.value)} />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-muted-foreground">تلفن</span>
                  <Input value={phone} onChange={(event) => setPhone(event.target.value)} dir="ltr" />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-muted-foreground">ایمیل (اختیاری)</span>
                  <Input value={email} onChange={(event) => setEmail(event.target.value)} dir="ltr" />
                </label>
              </div>
            )}

            <Button
              className="w-full"
              disabled={!selectedStart || bookMutation.isPending || (context.purpose === "BOOK" && name.trim().length < 2)}
              onClick={() => bookMutation.mutate()}
            >
              {bookMutation.isPending ? (
                "در حال ثبت…"
              ) : context.purpose === "RESCHEDULE" ? (
                "ثبت زمان جدید"
              ) : (
                "تأیید رزرو"
              )}
            </Button>
          </Card>
        )}

        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Phone className="size-3" /> برای هماهنگی با کارگاه تماس بگیرید
          </span>
          <span>این لینک فقط برای همین دعوت معتبر است.</span>
        </footer>
      </div>
    </main>
  );
}
