"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";
import {
  APPOINTMENT_RESOURCE_KIND_LABELS, getReminderConfigs, saveAppointmentResource,
  type AppointmentResourceRow, type AppointmentResourceKind, type AppointmentTypeRow,
  type GoogleCalendarConnectionRow, type ReminderChannel,
} from "@/lib/appointments";

type Mail = {
  host: string; port: number; username: string; fromAddress: string;
  fromName: string; secure: boolean; isActive: boolean;
};

export function CalendarTools({ types, connections, resources }: {
  types: AppointmentTypeRow[];
  connections: GoogleCalendarConnectionRow[];
  resources: AppointmentResourceRow[];
}) {
  const client = useQueryClient();
  const configs = useQuery({ queryKey: ["appointment-configs"], queryFn: getReminderConfigs });
  const mail = useQuery({ queryKey: ["appointment-mail"], queryFn: () => apiFetch<Mail | null>("/appointments/email/config") });
  const [editing, setEditing] = React.useState<AppointmentResourceRow>();
  const action = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: async () => {
      await Promise.all(["appointment-public-links", "appointment-resources", "appointment-configs", "appointment-mail",
        "appointment-google-connections", "appointments", "appointment-reminders"].map(key =>
          client.invalidateQueries({ queryKey: [key] })));
    },
  });
  const post = (path: string, body = {}) => apiFetch("/appointments/" + path, { method: "POST", body });
  const links = useQuery({
    queryKey: ["appointment-public-links"],
    queryFn: () => apiFetch<{ id: string; token: string; typeId?: string; resourceId?: string; revokedAt?: string }[]>("/appointments/booking-links?standalone=1"),
  });
  const cfg = mail.data;
  return (
    <fieldset disabled={action.isPending} className="mt-4 min-w-0 space-y-4 rounded-xl border bg-card p-4 text-sm">
      <h3 className="font-bold">نیروها و فضاهای تقویم</h3>
      {resources.map(r => (
        <div key={r.id} className="flex flex-wrap items-center gap-2">
          <span className="flex-1">{r.name} · {APPOINTMENT_RESOURCE_KIND_LABELS[r.kind]}</span>
          <Button size="sm" variant="outline" onClick={() => setEditing(r)}>ویرایش</Button>
          <Button size="sm" variant="outline" onClick={() => action.mutate(() =>
            saveAppointmentResource({ name: r.name, kind: r.kind, isActive: !r.isActive }, r.id)
          )}>{r.isActive ? "غیرفعال کردن" : "فعال کردن"}</Button>
        </div>
      ))}
      <form key={editing?.id ?? "new"} className="flex flex-wrap gap-2" onSubmit={e => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        action.mutate(async () => {
          await saveAppointmentResource({ name: String(data.get("name")).trim(), kind: data.get("kind") as AppointmentResourceKind }, editing?.id);
          form.reset();
          setEditing(undefined);
        });
      }}>
        <Input className="w-48" aria-label="نام منبع" name="name" required minLength={2} maxLength={120} defaultValue={editing?.name} placeholder="نام نیرو یا فضا" />
        <select className="rounded-md border bg-background" aria-label="نوع منبع" name="kind" defaultValue={editing?.kind}>
          {Object.entries(APPOINTMENT_RESOURCE_KIND_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <Button type="submit">{editing ? "ذخیره تغییرات" : "افزودن منبع"}</Button>
        {editing && <Button type="button" variant="outline" onClick={() => setEditing(undefined)}>انصراف</Button>}
      </form>
      <h3 className="border-t pt-4 font-bold">رزرو عمومی بدون قرار قبلی</h3>
      <form className="flex flex-wrap gap-2" onSubmit={e => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        action.mutate(async () => {
          await apiFetch("/appointments/booking-links", {
            method: "POST", body: { purpose: "BOOK", typeId: data.get("type"), resourceId: data.get("resource") },
          });

        });
      }}>
        <select className="rounded border bg-background" name="type" required aria-label="نوع قرار عمومی">
          <option value="">نوع قرار</option>
          {types.filter(t => t.isActive).map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
        </select>
        <select className="rounded border bg-background" name="resource" required aria-label="منبع رزرو عمومی">
          <option value="">نیرو یا فضا</option>
          {resources.filter(r => r.isActive).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <Button type="submit">ساخت لینک رزرو</Button>
      </form>
      {links.data?.filter(link => link.typeId && !link.revokedAt).map(publicLink => <div key={publicLink.id} className="flex flex-wrap gap-2">
        <span>{types.find(t => t.id === publicLink.typeId)?.title} · {resources.find(r => r.id === publicLink.resourceId)?.name}</span>
        <Input readOnly dir="ltr" aria-label="لینک رزرو" onFocus={e => e.target.select()} value={window.location.origin + "/book/" + publicLink.token} />
        <Button variant="outline" onClick={() => action.mutate(async () => {
          await post("booking-links/" + publicLink.id + "/revoke");

        })}>ابطال لینک</Button>
      </div>)}
      <h3 className="border-t pt-4 font-bold">کانال پیش‌فرض یادآوری</h3>
      <p>اگر کانالی انتخاب نشود، پیامک ارسال می‌شود.</p>
      {configs.isError && <p role="alert">دریافت تنظیمات یادآوری انجام نشد.</p>}
      {configs.data && types.map(t => (
        <div key={t.id} className="flex flex-wrap items-center gap-4">
          <span className="flex-1">{t.title}</span>
          {(["SMS", "EMAIL"] as ReminderChannel[]).map(channel => {
            const row = configs.data.find(r => r.typeId === t.id && r.channel === channel);
            return <label key={channel}>
              <input type="checkbox" checked={!!row?.isActive} onChange={() => action.mutate(() => row
                ? apiFetch("/appointments/reminder-configs/" + row.id, { method: "PATCH", body: { isActive: !row.isActive } })
                : post("reminder-configs", { typeId: t.id, channel }))} />
              {channel === "SMS" ? " پیامک" : " ایمیل"}
            </label>;
          })}
        </div>
      ))}
      <Button variant="outline" onClick={() => action.mutate(() => post("reminders/reconcile"))}>بررسی رسیدهای تحویل</Button>
      {connections.map(conn => <Button key={conn.id} variant="outline" onClick={() => action.mutate(() =>
        post("google/connections/" + encodeURIComponent(conn.id) + "/sync").then(result => {
          const response = result as { skipped?: boolean; status?: string };
          if (response.skipped || response.status === "ERROR") throw new Error("Google sync failed");
        }))}>دریافت از گوگل · {conn.googleEmail}</Button>)}
      <h3 className="border-t pt-4 font-bold">سرور ایمیل (SMTP)</h3>
      {mail.isError && <p role="alert">دریافت تنظیمات ایمیل انجام نشد.</p>}
      {mail.isSuccess && <form className="grid gap-3 sm:grid-cols-2" onSubmit={e => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        action.mutate(async () => {
          await post("email/config", {
            ...Object.fromEntries(data), port: Number(data.get("port")),
            secure: data.has("secure"), isActive: data.has("isActive"),
            password: data.get("password") || undefined,
          });
          (form.elements.namedItem("password") as HTMLInputElement).value = "";
        });
      }}>
        <label>سرور<Input dir="ltr" name="host" required defaultValue={cfg?.host} /></label>
        <label>پورت<Input name="port" type="number" min={1} max={65535} required defaultValue={cfg?.port ?? 587} /></label>
        <label>نام کاربری<Input dir="ltr" name="username" defaultValue={cfg?.username} /></label>
        <label>رمز جدید (خالی یعنی بدون تغییر)<Input dir="ltr" name="password" type="password" autoComplete="new-password" /></label>
        <label>نام فرستنده<Input name="fromName" defaultValue={cfg?.fromName} /></label>
        <label>ایمیل فرستنده<Input dir="ltr" name="fromAddress" type="email" required defaultValue={cfg?.fromAddress} /></label>
        <label><input type="checkbox" name="secure" defaultChecked={cfg?.secure} /> TLS مستقیم (در غیر این صورت STARTTLS)</label>
        <label><input type="checkbox" name="isActive" defaultChecked={cfg?.isActive} /> ارسال ایمیل فعال باشد</label>
        <Button type="submit">ذخیره تنظیمات ایمیل</Button>
      </form>}
      <p role="status">{action.isPending ? "در حال انجام…" : action.isError ? "درخواست انجام نشد. تنظیمات و دسترسی را بررسی کنید." : action.isSuccess ? "درخواست انجام شد." : ""}</p>
    </fieldset>
  );
}
