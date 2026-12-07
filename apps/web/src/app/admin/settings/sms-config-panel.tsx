"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";

type Status = {
  provider: string;
  isActive: boolean;
  sender: string;
  otpTemplate: string;
  hasApiKey: boolean;
  keyUsable: boolean;
  canStoreApiKey: boolean;
  source: "database" | "environment";
  dailyCap: number | null;
};

type Draft = { isActive: boolean; sender: string; otpTemplate: string };
const endpoint = "/sms/config";
const cacheKey = ["sms", "config"] as const;

export function SmsConfigPanel() {
  const client = useQueryClient();
  const [draft, setDraft] = React.useState<Partial<Draft>>({});
  const pendingKey = React.useRef("");
  const [apiKey, setApiKey] = React.useState("");
  const [saved, setSaved] = React.useState(false);
  const config = useQuery({
    queryKey: cacheKey,
    queryFn: () => apiFetch<Status>(endpoint, { cache: "no-store" }),
    retry: false,
  });
  const save = useMutation({
    gcTime: 0,
    mutationFn: (values: Draft) => {
      const key = pendingKey.current;
      pendingKey.current = "";
      return apiFetch<Status>(endpoint, {
        method: "PATCH",
        body: JSON.stringify({ provider: "kavenegar", ...values, ...(key ? { apiKey: key } : {}) }),
      });
    },
    onSuccess(value) {
      client.setQueryData(cacheKey, value);
      setDraft({});
      setApiKey("");
      setSaved(true);
    },
    onError() {
      // Do not echo the request or an upstream error that could include a key.
      setApiKey("");
      setSaved(false);
    },
  });
  if (config.isPending) return <p role="status">در حال خواندن تنظیمات پیامک…</p>;
  if (config.isError || !config.data) {
    return (
      <div className="space-y-2">
        <p role="alert">خواندن تنظیمات پیامک ممکن نشد.</p>
        <Button type="button" variant="outline" onClick={() => void config.refetch()}>تلاش دوباره</Button>
      </div>
    );
  }

  const state = config.data;
  const form: Draft = {
    sender: draft.sender ?? state.sender,
    otpTemplate: draft.otpTemplate ?? state.otpTemplate,
    isActive: draft.isActive ?? (state.provider === "kavenegar" && state.isActive),
  };
  const effectiveKey = !!apiKey.trim() || state.keyUsable;
  const change = (next: Partial<Draft>) => { setDraft((prev) => ({ ...prev, ...next })); setSaved(false); save.reset(); };
  const disabled = save.isPending || (form.isActive && !effectiveKey);

  return (
    <Card dir="rtl" className="max-w-2xl space-y-4 p-5">
      <header>
        <h2 className="text-lg font-semibold">تنظیمات پنل پیامکی</h2>
        <p className="text-sm text-muted-foreground">تنظیمات خط فرستنده، کلید API و قالب کد ورود. ذخیرهٔ تنظیمات، پیامک آزمایشی نمی‌فرستد.</p>
      </header>
      <form autoComplete="off" className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        if (disabled) return;
        setSaved(false);
        pendingKey.current = apiKey.trim();
        setApiKey("");
        save.mutate(form);
      }}>
        <fieldset disabled={save.isPending} className="space-y-4">
          <div>
            <label htmlFor="sms-provider" className="block text-sm font-medium">ارائه‌دهنده</label>
            <select id="sms-provider" defaultValue="kavenegar" className="mt-1 w-full rounded-md border bg-background p-2">
              <option value="kavenegar">کاوه‌نگار</option>
              <option value="smsir" disabled>SMS.ir (اتصال هنوز آماده نیست)</option>
              <option value="melipayamak" disabled>ملی پیامک (اتصال هنوز آماده نیست)</option>
              <option value="other" disabled>سایر ارائه‌دهنده‌ها (نیاز به اتصال اختصاصی)</option>
            </select>
          </div>
          <div>
            <label htmlFor="sms-api-key" className="block text-sm font-medium">کلید API جدید</label>
            <Input id="sms-api-key" dir="ltr" type="password" autoComplete="new-password"
              disabled={!state.canStoreApiKey} maxLength={512} value={apiKey}
              onChange={(event) => { setApiKey(event.target.value); setSaved(false); save.reset(); }} />
            <p className="text-sm text-muted-foreground">
              {state.keyUsable ? "کلید تنظیم شده و قابل خواندن است. برای حفظ آن این فیلد را خالی بگذارید."
                : state.hasApiKey ? "کلید ذخیره‌شده توسط سرور قابل خواندن نیست." : "کلید تنظیم نشده است."}
              {!state.canStoreApiKey && " ثبت کلید جدید به فعال‌کردن رمزنگاری سمت سرور نیاز دارد."}
            </p>
          </div>
          <div>
            <label htmlFor="sms-sender" className="block text-sm font-medium">خط فرستنده</label>
            <Input id="sms-sender" dir="ltr" maxLength={21} value={form.sender}
              onChange={(event) => change({ sender: event.target.value })} />
          </div>
          <div>
            <label htmlFor="sms-otp-template" className="block text-sm font-medium">نام قالب کد ورود (اختیاری)</label>
            <Input id="sms-otp-template" dir="ltr" maxLength={100} value={form.otpTemplate}
              onChange={(event) => change({ otpTemplate: event.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.isActive}
              onChange={(event) => change({ isActive: event.target.checked })} />
            ارسال واقعی با کاوه‌نگار فعال باشد
          </label>
        </fieldset>
        <p className="text-sm text-muted-foreground">
          سقف پردازش پیامک‌های صف: {state.dailyCap === 0 ? "بدون سقف" : state.dailyCap ?? "نیاز به بررسی سرور"}.
          این سقف از تنظیمات سرور خوانده می‌شود و اینجا فقط نمایش داده می‌شود.
          {form.isActive && !effectiveKey && " برای فعال‌سازی، یک کلید قابل خواندن لازم است."}
        </p>
        <Button type="submit" disabled={disabled}>{save.isPending ? "در حال ذخیره…" : "ذخیرهٔ تنظیمات"}</Button>
        {saved && <p role="status" className="text-sm">تنظیمات ذخیره شد. ارسال واقعی آزمایش نشده است.</p>}
        {save.isError && <p role="alert" className="text-sm text-destructive">تنظیمات ذخیره نشد. ورودی‌ها و پیکربندی سرور را بررسی کنید.</p>}
      </form>
    </Card>
  );
}
