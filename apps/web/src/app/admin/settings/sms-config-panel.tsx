"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send, CheckCircle2, AlertCircle } from "lucide-react";
import { getSmsConfig, updateSmsConfig, testSendSms } from "@/lib/api";
import type { SmsConfig, SmsProvider, UpdateSmsConfigDto } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card } from "@/components/ui/card";

const PROVIDER_OPTIONS: Array<{ value: SmsProvider; label: string }> = [
  { value: "console", label: "حالت آزمایشی (Console — فقط لاگ سرور)" },
  { value: "kavenegar", label: "کاوه‌نگار (Kavenegar)" },
  { value: "sms_ir", label: "SMS.ir (ایده‌پردازان)" },
  { value: "melipayamak", label: "ملی‌پیامک (Melipayamak)" },
  { value: "farazsms", label: "فراز اس‌ام‌اس / IPPanel" },
  { value: "payamresan", label: "پیام‌رسان (Payamresan)" },
  { value: "generic_http", label: "درگاه HTTP / وب‌هوک عمومی" },
];

type Draft = {
  provider: SmsProvider | string;
  apiUrl: string;
  username: string;
  patternCode: string;
  sender: string;
  otpTemplate: string;
  dailyCap: number;
  isActive: boolean;
};

const cacheKey = ["sms", "config"] as const;

export function SmsConfigPanel({ compact }: { compact?: boolean } = {}) {
  const client = useQueryClient();
  const [draft, setDraft] = React.useState<Partial<Draft>>({});
  const pendingKey = React.useRef("");
  const pendingPass = React.useRef("");
  const [apiKey, setApiKey] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [saved, setSaved] = React.useState(false);

  const [testPhone, setTestPhone] = React.useState("");
  const [testMessage, setTestMessage] = React.useState(
    "پیامک آزمایشی سامانه کاردو (Warehouse OS)",
  );
  const [testFeedback, setTestFeedback] = React.useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const config = useQuery({
    queryKey: cacheKey,
    queryFn: getSmsConfig,
    retry: false,
  });

  const save = useMutation({
    gcTime: 0,
    mutationFn: (values: Draft) => {
      const key = pendingKey.current;
      const pass = pendingPass.current;
      pendingKey.current = "";
      pendingPass.current = "";
      const payload: UpdateSmsConfigDto = {
        provider: values.provider,
        apiUrl: values.apiUrl.trim() || null,
        username: values.username.trim() || null,
        patternCode: values.patternCode.trim() || null,
        sender: values.sender.trim(),
        otpTemplate: values.otpTemplate.trim(),
        dailyCap: Number.isFinite(values.dailyCap) ? values.dailyCap : 200,
        isActive: values.isActive,
        ...(key ? { apiKey: key } : {}),
        ...(pass ? { password: pass } : {}),
      };
      return updateSmsConfig(payload);
    },
    onSuccess(value: SmsConfig) {
      client.setQueryData(cacheKey, value);
      setDraft({});
      setApiKey("");
      setPassword("");
      setSaved(true);
    },
    onError() {
      setApiKey("");
      setPassword("");
      setSaved(false);
    },
  });

  const testMut = useMutation({
    mutationFn: () => testSendSms(testPhone.trim(), testMessage.trim()),
    onSuccess(res) {
      setTestFeedback({
        ok: res.ok,
        message: res.message || (res.ok ? "ارسال آزمایشی موفق بود" : "ارسال آزمایشی ناموفق بود"),
      });
    },
    onError(err: any) {
      setTestFeedback({
        ok: false,
        message: err?.message || "ارسال پیامک آزمایشی با خطا مواجه شد.",
      });
    },
  });

  if (config.isPending) return <p role="status">در حال خواندن تنظیمات پیامک…</p>;
  if (config.isError || !config.data) {
    return (
      <div className="space-y-2">
        <p role="alert">خواندن تنظیمات پیامک ممکن نشد.</p>
        <Button type="button" variant="outline" onClick={() => void config.refetch()}>
          تلاش دوباره
        </Button>
      </div>
    );
  }

  const state = config.data;
  const form: Draft = {
    provider: draft.provider ?? state.provider ?? "console",
    apiUrl: draft.apiUrl ?? state.apiUrl ?? "",
    username: draft.username ?? state.username ?? "",
    patternCode: draft.patternCode ?? state.patternCode ?? "",
    sender: draft.sender ?? state.sender ?? "",
    otpTemplate: draft.otpTemplate ?? state.otpTemplate ?? "",
    dailyCap: draft.dailyCap ?? state.dailyCap ?? 200,
    isActive: draft.isActive ?? state.isActive ?? false,
  };

  const isConsole = form.provider === "console";
  const showUserPass =
    form.provider === "melipayamak" ||
    form.provider === "farazsms" ||
    form.provider === "generic_http";
  const showApiUrl =
    form.provider === "generic_http" ||
    form.provider === "sms_ir" ||
    form.provider === "farazsms" ||
    form.provider === "melipayamak" ||
    form.provider === "payamresan";
  const showPattern = form.provider !== "console";

  const hasApiKey = !!apiKey.trim() || !!state.keyUsable;
  const hasUserPass =
    !!form.username.trim() && (!!password.trim() || !!state.hasPassword);
  const hasCredentials =
    isConsole ||
    (form.provider === "generic_http"
      ? !!form.apiUrl.trim()
      : form.provider === "melipayamak" || form.provider === "farazsms"
        ? hasApiKey || hasUserPass
        : hasApiKey);

  const change = (next: Partial<Draft>) => {
    setDraft((prev) => ({ ...prev, ...next }));
    setSaved(false);
    save.reset();
  };
  const disabled = save.isPending || (form.isActive && !isConsole && !hasCredentials);

  return (
    <div className="grid gap-5 max-w-3xl" dir="rtl">
      <Card className={compact ? "space-y-4 p-4" : "space-y-4 p-5"}>
        <header>
          <h2 className="text-base font-bold">تنظیمات درگاه و API پیامک</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            انتخاب ارائه‌دهنده، اطلاعات احراز هویت رمزنگاری‌شده، خط فرستنده و سقف روزانه
          </p>
        </header>

        <form
          autoComplete="off"
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (disabled) return;
            setSaved(false);
            pendingKey.current = apiKey.trim();
            pendingPass.current = password.trim();
            setApiKey("");
            setPassword("");
            save.mutate(form);
          }}
        >
          <fieldset disabled={save.isPending} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="sms-provider" className="text-xs font-bold">
                  ارائه‌دهنده (درگاه پیامک)
                </Label>
                <select
                  id="sms-provider"
                  value={form.provider}
                  onChange={(e) => change({ provider: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-semibold"
                >
                  {PROVIDER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sms-sender" className="text-xs font-bold">
                  خط فرستنده
                </Label>
                <Input
                  id="sms-sender"
                  dir="ltr"
                  maxLength={24}
                  value={form.sender}
                  onChange={(event) => change({ sender: event.target.value })}
                  placeholder="3000..."
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>

            {!isConsole && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="sms-api-key" className="text-xs font-bold">
                    کلید API (API Key)
                  </Label>
                  <Input
                    id="sms-api-key"
                    dir="ltr"
                    type="password"
                    autoComplete="new-password"
                    disabled={!state.canStoreApiKey}
                    maxLength={512}
                    value={apiKey}
                    onChange={(event) => {
                      setApiKey(event.target.value);
                      setSaved(false);
                      save.reset();
                    }}
                    placeholder={state.keyUsable ? "•••••• (تنظیم‌شده)" : "وارد کردن کلید جدید"}
                    className="h-9 font-mono text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    {state.keyUsable
                      ? "کلید فعلی ذخیره شده است؛ برای حفظ آن خالی بگذارید."
                      : state.hasApiKey
                        ? "کلید ذخیره‌شده توسط سرور قابل خواندن نیست."
                        : "کلید API ثبت نشده است."}
                    {!state.canStoreApiKey && " (رمزنگاری سمت سرور فعال نیست)"}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sms-daily-cap" className="text-xs font-bold">
                    سقف ارسال روزانه (۰ = بدون محدودیت)
                  </Label>
                  <Input
                    id="sms-daily-cap"
                    type="number"
                    min={0}
                    max={1000000}
                    dir="ltr"
                    value={form.dailyCap}
                    onChange={(e) =>
                      change({ dailyCap: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="h-9 font-mono text-xs"
                  />
                </div>
              </div>
            )}

            {showUserPass && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="sms-username" className="text-xs font-bold">
                    نام کاربری پنل
                  </Label>
                  <Input
                    id="sms-username"
                    dir="ltr"
                    value={form.username}
                    onChange={(e) => change({ username: e.target.value })}
                    placeholder="username"
                    className="h-9 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sms-password" className="text-xs font-bold">
                    رمز عبور پنل
                  </Label>
                  <Input
                    id="sms-password"
                    type="password"
                    dir="ltr"
                    autoComplete="new-password"
                    disabled={!state.canStoreApiKey}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setSaved(false);
                      save.reset();
                    }}
                    placeholder={state.hasPassword ? "•••••• (تنظیم‌شده)" : "رمز عبور جدید"}
                    className="h-9 font-mono text-xs"
                  />
                </div>
              </div>
            )}

            {showApiUrl && (
              <div className="space-y-1.5">
                <Label htmlFor="sms-api-url" className="text-xs font-bold">
                  آدرس وب‌سرویس (API URL){form.provider === "generic_http" ? " *" : " (اختیاری)"}
                </Label>
                <Input
                  id="sms-api-url"
                  dir="ltr"
                  value={form.apiUrl}
                  onChange={(e) => change({ apiUrl: e.target.value })}
                  placeholder="https://api.example.com/sms/send"
                  className="h-9 font-mono text-xs"
                />
              </div>
            )}

            {showPattern && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="sms-pattern-code" className="text-xs font-bold">
                    کد الگو / پترن (Pattern Code)
                  </Label>
                  <Input
                    id="sms-pattern-code"
                    dir="ltr"
                    maxLength={100}
                    value={form.patternCode}
                    onChange={(e) => change({ patternCode: e.target.value })}
                    placeholder="مثلاً 10045 یا kardo-otp"
                    className="h-9 font-mono text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sms-otp-template" className="text-xs font-bold">
                    نام قالب کد ورود (OTP Template)
                  </Label>
                  <Input
                    id="sms-otp-template"
                    dir="ltr"
                    maxLength={100}
                    value={form.otpTemplate}
                    onChange={(event) => change({ otpTemplate: event.target.value })}
                    placeholder="verify-otp"
                    className="h-9 font-mono text-xs"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between rounded-xl border border-border/80 bg-muted/20 px-3.5 py-2.5">
              <div>
                <span className="text-xs font-bold text-foreground block">
                  ارسال واقعی پیامک با درگاه انتخاب‌شده فعال باشد
                </span>
                <span className="text-[11px] text-muted-foreground">
                  در حالت غیرفعال، پیامک‌ها فقط در لاگ سرور ثبت می‌شوند.
                </span>
              </div>
              <Switch
                aria-label="ارسال واقعی پیامک فعال باشد"
                checked={form.isActive}
                onCheckedChange={(checked) => change({ isActive: checked })}
              />
            </div>
          </fieldset>

          {form.isActive && !isConsole && !hasCredentials && (
            <p className="text-xs text-amber-600 font-semibold">
              برای فعال‌سازی ارسال واقعی، اطلاعات احراز هویت درگاه را وارد کنید.
            </p>
          )}

          <div className="flex items-center gap-3">
            <Button type="submit" disabled={disabled} className="text-xs font-bold">
              {save.isPending ? "در حال ذخیره…" : "ذخیرهٔ تنظیمات درگاه"}
            </Button>
            {saved && (
              <span role="status" className="text-xs text-emerald-600 font-semibold">
                تنظیمات درگاه ذخیره شد.
              </span>
            )}
            {save.isError && (
              <span role="alert" className="text-xs text-destructive font-semibold">
                ذخیره تنظیمات ناموفق بود.
              </span>
            )}
          </div>
        </form>
      </Card>

      {/* تست ارسال پیامک */}
      <Card className="p-4 sm:p-5 space-y-3 border-border/80">
        <div>
          <h3 className="text-sm font-bold">ارسال پیامک آزمایشی (Test Gateway)</h3>
          <p className="text-xs text-muted-foreground">
            پس از ذخیره تنظیمات، یک پیامک آزمایشی برای بررسی اتصال درگاه ارسال کنید.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-4 space-y-1">
            <Label htmlFor="sms-test-phone" className="text-xs font-bold">
              شماره موبایل گیرنده
            </Label>
            <Input
              id="sms-test-phone"
              dir="ltr"
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              placeholder="09123456789"
              className="h-9 font-mono text-xs"
            />
          </div>
          <div className="sm:col-span-6 space-y-1">
            <Label htmlFor="sms-test-msg" className="text-xs font-bold">
              متن پیامک آزمایشی
            </Label>
            <Input
              id="sms-test-msg"
              value={testMessage}
              onChange={(e) => setTestMessage(e.target.value)}
              className="h-9 text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <Button
              type="button"
              variant="outline"
              disabled={!testPhone.trim() || testMut.isPending}
              onClick={() => testMut.mutate()}
              className="w-full h-9 text-xs font-bold gap-1.5"
            >
              <Send className="size-3.5" />
              ارسال تست
            </Button>
          </div>
        </div>

        {testFeedback && (
          <div
            role="status"
            className={`flex items-center gap-2 text-xs font-semibold rounded-lg p-2.5 border ${
              testFeedback.ok
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700"
                : "border-rose-500/30 bg-rose-500/10 text-rose-700"
            }`}
          >
            {testFeedback.ok ? (
              <CheckCircle2 className="size-4 shrink-0" />
            ) : (
              <AlertCircle className="size-4 shrink-0" />
            )}
            <span>{testFeedback.message}</span>
          </div>
        )}
      </Card>
    </div>
  );
}
