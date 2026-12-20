"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  BarChart3,
  Bot,
  Check,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, apiUrl } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { formatToman } from "@/lib/format";

interface TokenItem {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  lastUsedAt?: string | null;
  expiresAt?: string | null;
  revokedAt?: string | null;
  createdAt: string;
}

interface AgentStatus {
  enabled: boolean;
  provider: string;
  model: string | null;
  designModel?: string | null;
  source?: "db" | "env";
  configured: boolean;
  telegramEnabled: boolean;
  mcpEndpointPath: string;
}

interface AiModelPriceRow {
  id: string;
  provider: string;
  model: string;
  displayName: string;
  inputPer1mUsd: number;
  outputPer1mUsd: number;
  notes?: string | null;
  isEstimated: boolean;
}

interface MaskedAiSettings {
  source: "db" | "env";
  provider: "gemini" | "openai" | "openai-compatible" | "anthropic" | "webhook" | "disabled";
  model: string;
  designModel: string;
  baseUrl: string;
  webhookUrl: string;
  hasApiKey: boolean;
  apiKeyLast4: string | null;
  hasWebhookSecret: boolean;
  usdToTomanRate: number;
  monthlyBudgetToman: number | null;
  lastTestedAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
  prices: AiModelPriceRow[];
}

interface ProviderModelOption {
  id: string;
  displayName: string;
}

interface QuickProviderPreset {
  id: string;
  label: string;
  hint: string;
  provider: MaskedAiSettings["provider"];
  baseUrl: string;
  model: string;
  designModel: string;
}

const QUICK_PROVIDER_PRESETS: QuickProviderPreset[] = [
  {
    id: "gemini",
    label: "Gemini",
    hint: "رایگان با سهمیه روزانه",
    provider: "gemini",
    baseUrl: "",
    model: "gemini-2.5-flash",
    designModel: "gemini-2.5-pro",
  },
  {
    id: "avalai",
    label: "AvalAI (ایران)",
    hint: "پرداخت ریالی از داخل ایران",
    provider: "openai-compatible",
    baseUrl: "https://api.avalai.ir/v1",
    model: "gpt-4o-mini",
    designModel: "gemini-2.5-pro",
  },
  {
    id: "openrouter",
    label: "OpenRouter (رایگان/چندمدله)",
    hint: "مدل‌های :free بدون هزینه",
    provider: "openai-compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "google/gemini-2.0-flash-exp:free",
    designModel: "deepseek/deepseek-chat-v3-0324:free",
  },
  {
    id: "groq",
    label: "Groq (سریع/رایگان)",
    hint: "سرعت بسیار بالا",
    provider: "openai-compatible",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile",
    designModel: "llama-3.3-70b-versatile",
  },
  {
    id: "ollama",
    label: "Ollama (محلی/آفلاین)",
    hint: "اجرا روی سرور شخصی",
    provider: "openai-compatible",
    baseUrl: "http://localhost:11434/v1",
    model: "qwen2.5:14b",
    designModel: "qwen2.5:14b",
  },
];

export function StudioAgentSettingsPanel({ embedded = false }: { embedded?: boolean }) {
  const hasRole = useAuthStore((s) => s.hasRole);
  const isAdmin = hasRole("ADMIN");
  const isManagerOrAdmin = hasRole("ADMIN", "MANAGER");

  const [status, setStatus] = React.useState<AgentStatus | null>(null);
  const [tokens, setTokens] = React.useState<TokenItem[]>([]);
  const [tokenName, setTokenName] = React.useState("Claude / Cursor Local");
  const [readOnlyScope, setReadOnlyScope] = React.useState(false);
  const [createdToken, setCreatedToken] = React.useState<string | null>(null);
  const [telegramCode, setTelegramCode] = React.useState<string | null>(null);
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);

  // AI provider & key form
  const [settingsSource, setSettingsSource] = React.useState<"db" | "env">("env");
  const [provider, setProvider] = React.useState<MaskedAiSettings["provider"]>("gemini");
  const [model, setModel] = React.useState("gemini-3.5-flash-lite");
  const [designModel, setDesignModel] = React.useState("gemini-3.5-flash");
  const [baseUrl, setBaseUrl] = React.useState("");
  const [apiKeyInput, setApiKeyInput] = React.useState("");
  const [clearApiKey, setClearApiKey] = React.useState(false);
  const [apiKeyLast4, setApiKeyLast4] = React.useState<string | null>(null);
  const [hasApiKey, setHasApiKey] = React.useState(false);
  const [webhookUrl, setWebhookUrl] = React.useState("");
  const [webhookSecretInput, setWebhookSecretInput] = React.useState("");
  const [usdToTomanRate, setUsdToTomanRate] = React.useState("100000");
  const [monthlyBudgetToman, setMonthlyBudgetToman] = React.useState("");
  const [lastTestInfo, setLastTestInfo] = React.useState<{
    ok: boolean | null;
    message: string | null;
    latencyMs?: number;
  } | null>(null);
  const [savingSettings, setSavingSettings] = React.useState(false);
  const [testingConn, setTestingConn] = React.useState(false);
  const [fetchingModels, setFetchingModels] = React.useState(false);
  const [availableModels, setAvailableModels] = React.useState<ProviderModelOption[]>([]);

  // Model pricing table
  const [prices, setPrices] = React.useState<AiModelPriceRow[]>([]);
  const [savingPriceKey, setSavingPriceKey] = React.useState<string | null>(null);

  const applySettingsPayload = React.useCallback((cfg: MaskedAiSettings) => {
    setSettingsSource(cfg.source);
    setProvider(cfg.provider);
    setModel(cfg.model || "");
    setDesignModel(cfg.designModel || cfg.model || "");
    setBaseUrl(cfg.baseUrl || "");
    setHasApiKey(cfg.hasApiKey);
    setApiKeyLast4(cfg.apiKeyLast4);
    setWebhookUrl(cfg.webhookUrl || "");
    setUsdToTomanRate(String(cfg.usdToTomanRate ?? 100000));
    setMonthlyBudgetToman(
      cfg.monthlyBudgetToman ? String(cfg.monthlyBudgetToman) : "",
    );
    setLastTestInfo(
      cfg.lastTestMessage
        ? { ok: cfg.lastTestOk, message: cfg.lastTestMessage }
        : null,
    );
    setPrices(Array.isArray(cfg.prices) ? cfg.prices : []);
  }, []);

  const loadAll = React.useCallback(async () => {
    try {
      const [st, tk] = await Promise.all([
        apiFetch<AgentStatus>("/studio-agent/status"),
        apiFetch<TokenItem[]>("/studio-agent/tokens"),
      ]);
      setStatus(st);
      setTokens(Array.isArray(tk) ? tk : []);
      if (isManagerOrAdmin) {
        const cfg = await apiFetch<MaskedAiSettings>("/studio-agent/settings");
        applySettingsPayload(cfg);
      }
    } catch {
      // ignore load error
    }
  }, [applySettingsPayload, isManagerOrAdmin]);

  React.useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<AgentStatus>("/studio-agent/status"),
      apiFetch<TokenItem[]>("/studio-agent/tokens"),
      isManagerOrAdmin
        ? apiFetch<MaskedAiSettings>("/studio-agent/settings").catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([st, tk, cfg]) => {
        if (!active) return;
        setStatus(st);
        setTokens(Array.isArray(tk) ? tk : []);
        if (cfg) applySettingsPayload(cfg);
      })
      .catch(() => {
        // ignore initial load error
      });
    return () => {
      active = false;
    };
  }, [applySettingsPayload, isManagerOrAdmin]);

  const mcpHttpUrl = React.useMemo(() => {
    return `${apiUrl().replace(/\/+$/, "")}/mcp`;
  }, []);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      toast.error("کپی انجام نشد.");
    }
  };

  const handleSaveAiSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSavingSettings(true);
    try {
      const rateNum = Number(usdToTomanRate) || 100000;
      const budgetNum = monthlyBudgetToman.trim()
        ? Number(monthlyBudgetToman)
        : null;
      const updated = await apiFetch<MaskedAiSettings>("/studio-agent/settings", {
        method: "PUT",
        body: {
          provider,
          model: model.trim(),
          designModel: designModel.trim() || undefined,
          baseUrl: baseUrl.trim() || undefined,
          ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
          clearApiKey,
          webhookUrl: webhookUrl.trim() || undefined,
          ...(webhookSecretInput.trim()
            ? { webhookSecret: webhookSecretInput.trim() }
            : {}),
          usdToTomanRate: rateNum,
          monthlyBudgetToman: budgetNum,
        },
      });
      setApiKeyInput("");
      setWebhookSecretInput("");
      setClearApiKey(false);
      applySettingsPayload(updated);
      const st = await apiFetch<AgentStatus>("/studio-agent/status");
      setStatus(st);
      toast.success("تنظیمات کلید و مدل هوش مصنوعی ذخیره شد.");
    } catch (err: any) {
      toast.error(err?.message || "خطا در ذخیره تنظیمات هوش مصنوعی");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        latencyMs: number;
        message: string;
      }>("/studio-agent/settings/test", {
        method: "POST",
        body: {
          provider,
          model: model.trim() || undefined,
          baseUrl: baseUrl.trim() || undefined,
          ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
          webhookUrl: webhookUrl.trim() || undefined,
        },
      });
      setLastTestInfo({
        ok: res.ok,
        message: res.message,
        latencyMs: res.latencyMs,
      });
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    } catch (err: any) {
      toast.error(err?.message || "تست اتصال ناموفق بود.");
    } finally {
      setTestingConn(false);
    }
  };

  const handleFetchModels = async () => {
    setFetchingModels(true);
    try {
      const list = await apiFetch<ProviderModelOption[]>("/studio-agent/settings/models", {
        method: "POST",
        body: {
          provider,
          baseUrl: baseUrl.trim() || undefined,
          ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
        },
      });
      setAvailableModels(Array.isArray(list) ? list : []);
      toast.success(`${list.length} مدل دریافت شد.`);
    } catch (err: any) {
      toast.error(err?.message || "خطا در دریافت لیست مدل‌ها");
    } finally {
      setFetchingModels(false);
    }
  };

  const handleSavePriceRow = async (row: AiModelPriceRow) => {
    setSavingPriceKey(row.id);
    try {
      await apiFetch("/studio-agent/pricing", {
        method: "PUT",
        body: {
          provider: row.provider,
          model: row.model,
          displayName: row.displayName,
          inputPer1mUsd: Number(row.inputPer1mUsd),
          outputPer1mUsd: Number(row.outputPer1mUsd),
          notes: row.notes || undefined,
          isEstimated: false,
        },
      });
      toast.success(`تعرفه مدل ${row.model} ذخیره شد.`);
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "خطا در ذخیره تعرفه");
    } finally {
      setSavingPriceKey(null);
    }
  };

  const handleCreateToken = async () => {
    if (!tokenName.trim()) return;
    try {
      const res = await apiFetch<{ token: string }>("/studio-agent/tokens", {
        method: "POST",
        body: {
          name: tokenName.trim(),
          scopes: readOnlyScope ? ["studio:read"] : ["studio:read", "studio:write"],
        },
      });
      setCreatedToken(res.token);
      toast.success("توکن جدید ساخته شد. همین الان آن را کپی کنید.");
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "خطا در ساخت توکن");
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      await apiFetch(`/studio-agent/tokens/${encodeURIComponent(id)}`, { method: "DELETE" });
      toast.success("توکن باطل شد.");
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "خطا در ابطال توکن");
    }
  };

  const handleTelegramCode = async () => {
    try {
      const res = await apiFetch<{ code: string }>("/studio-agent/telegram/link-code", {
        method: "POST",
        body: {},
      });
      setTelegramCode(res.code);
    } catch (err: any) {
      toast.error(err?.message || "خطا در تولید کد اتصال");
    }
  };

  const sampleToken = createdToken || "<KARDO_MCP_TOKEN>";
  const claudeStdioSnippet = JSON.stringify(
    {
      mcpServers: {
        "kardo-studio": {
          command: "node",
          args: ["C:/warehouse-os/packages/kardo-studio-mcp/bin/kardo-studio-mcp.mjs"],
          env: {
            KARDO_MCP_URL: mcpHttpUrl,
            KARDO_MCP_TOKEN: sampleToken,
          },
        },
      },
    },
    null,
    2,
  );

  const httpAgentSnippet = JSON.stringify(
    {
      mcpServers: {
        "kardo-studio": {
          type: "http",
          url: mcpHttpUrl,
          headers: {
            Authorization: `Bearer ${sampleToken}`,
          },
        },
      },
    },
    null,
    2,
  );

  const rateVal = Number(usdToTomanRate) || 100000;

  return (
    <div dir="rtl" className={embedded ? "space-y-4" : "mx-auto max-w-5xl space-y-5 p-4"}>
      <Card className="p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Bot className="size-4 text-sky-600" />
            <span>وضعیت دستیار هوشمند کاردو (چت‌باکس شناور و استودیو)</span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/admin/settings/ai-usage"
              className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold hover:bg-muted"
            >
              <BarChart3 className="size-3.5 text-sky-600" />
              <span>گزارش مصرف و هزینه API (تومان)</span>
            </Link>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                status?.enabled
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {status?.enabled
                ? `فعال (${status.provider}${status.model ? ` · ${status.model}` : ""})`
                : `فقط سوالات آماده (${status?.provider ?? "disabled"})`}
            </span>
          </div>
        </div>
      </Card>

      {isManagerOrAdmin && (
        <Card className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <KeyRound className="size-4 text-sky-600" />
              <span>اتصال کلید API و مدل هوش مصنوعی</span>
            </div>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
              منبع فعال: {settingsSource === "db" ? "تنظیمات پنل (دیتابیس)" : "فایل سرور (.env)"}
            </span>
          </div>

          <form onSubmit={handleSaveAiSettings} className="space-y-3 text-xs">
            <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-2.5 space-y-1.5">
              <div className="text-[11px] font-semibold text-sky-900">
                پریست‌های سریع (ایران و مدل‌های رایگان):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PROVIDER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={!isAdmin}
                    data-testid={`ai-preset-${preset.id}`}
                    title={preset.hint}
                    onClick={() => {
                      setProvider(preset.provider);
                      setBaseUrl(preset.baseUrl);
                      setModel(preset.model);
                      setDesignModel(preset.designModel);
                    }}
                    className="rounded-md border border-sky-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-sky-100 disabled:opacity-50"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block font-semibold">ارائه‌دهنده (Provider)</label>
                <select
                  value={provider}
                  disabled={!isAdmin}
                  onChange={(e) => {
                    const next = e.target.value as MaskedAiSettings["provider"];
                    setProvider(next);
                    if (next === "gemini") {
                      setModel("gemini-3.5-flash-lite");
                      setDesignModel("gemini-3.5-flash");
                    } else if (next === "openai") {
                      setModel("gpt-4o-mini");
                      setDesignModel("gpt-4.1-mini");
                    } else if (next === "anthropic") {
                      setModel("claude-sonnet-4-20250514");
                      setDesignModel("claude-sonnet-4-20250514");
                    }
                  }}
                  className="h-9 w-full rounded-md border bg-background px-2.5 text-xs"
                >
                  <option value="gemini">Google Gemini (پیشنهادی)</option>
                  <option value="openai">OpenAI (GPT)</option>
                  <option value="openai-compatible">OpenAI-Compatible (Ollama / Groq / Local)</option>
                  <option value="anthropic">Anthropic Claude</option>
                  <option value="webhook">Webhook خارجی (n8n / سرویس اختصاصی)</option>
                  <option value="disabled">غیرفعال (فقط سوالات آماده رایگان)</option>
                </select>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="font-semibold">مدل گفتگوهای عمومی</label>
                  <button
                    type="button"
                    onClick={() => void handleFetchModels()}
                    disabled={fetchingModels}
                    className="inline-flex items-center gap-1 text-[10.5px] text-sky-600 hover:underline"
                  >
                    {fetchingModels ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />}
                    <span>دریافت مدل‌ها</span>
                  </button>
                </div>
                <Input
                  dir="ltr"
                  list="kardo-ai-models"
                  disabled={!isAdmin}
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="gemini-3.5-flash-lite"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold">مدل دقیق طراحی و توضیح پروژه</label>
                <Input
                  dir="ltr"
                  list="kardo-ai-models"
                  disabled={!isAdmin}
                  value={designModel}
                  onChange={(e) => setDesignModel(e.target.value)}
                  placeholder="gemini-3.5-flash"
                />
              </div>
            </div>

            <datalist id="kardo-ai-models">
              {availableModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName}
                </option>
              ))}
              {prices.map((p) => (
                <option key={`${p.provider}-${p.model}`} value={p.model}>
                  {p.displayName}
                </option>
              ))}
            </datalist>

            <div className="grid gap-3 md:grid-cols-2">
              {provider !== "webhook" && provider !== "disabled" && (
                <div>
                  <label className="mb-1 block font-semibold">کلید API (رمزنگاری‌شده ذخیره می‌شود)</label>
                  <Input
                    type="password"
                    dir="ltr"
                    disabled={!isAdmin}
                    value={apiKeyInput}
                    onChange={(e) => {
                      setApiKeyInput(e.target.value);
                      if (e.target.value) setClearApiKey(false);
                    }}
                    placeholder={
                      hasApiKey && apiKeyLast4
                        ? `ذخیره‌شده: ••••${apiKeyLast4}`
                        : "کلید API جدید را اینجا بچسبانید..."
                    }
                  />
                  {hasApiKey && isAdmin && (
                    <label className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={clearApiKey}
                        onChange={(e) => setClearApiKey(e.target.checked)}
                      />
                      <span>حذف کلید ذخیره‌شده فعلی</span>
                    </label>
                  )}
                </div>
              )}

              {(provider === "openai-compatible" ||
                provider === "gemini" ||
                provider === "openai" ||
                provider === "anthropic") && (
                <div>
                  <label className="mb-1 block font-semibold">آدرس پایه سرویس (Base URL - اختیاری)</label>
                  <Input
                    dir="ltr"
                    disabled={!isAdmin}
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="پیش‌فرض سرویس‌دهنده (یا آدرس پراکسی / Ollama)"
                  />
                </div>
              )}

              {provider === "webhook" && (
                <>
                  <div>
                    <label className="mb-1 block font-semibold">آدرس وب‌هوک (Webhook URL)</label>
                    <Input
                      dir="ltr"
                      disabled={!isAdmin}
                      value={webhookUrl}
                      onChange={(e) => setWebhookUrl(e.target.value)}
                      placeholder="https://n8n.example.com/webhook/kardo-agent"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">راز امضای HMAC (Webhook Secret)</label>
                    <Input
                      type="password"
                      dir="ltr"
                      disabled={!isAdmin}
                      value={webhookSecretInput}
                      onChange={(e) => setWebhookSecretInput(e.target.value)}
                      placeholder="در صورت نیاز به تغییر مقدار جدید وارد کنید"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold">نرخ تبدیل دلار به تومان (برای محاسبه هزینه)</label>
                <Input
                  type="number"
                  dir="ltr"
                  min={1000}
                  disabled={!isAdmin}
                  value={usdToTomanRate}
                  onChange={(e) => setUsdToTomanRate(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">سقف بودجه ماهانه (تومان — اختیاری)</label>
                <Input
                  type="number"
                  dir="ltr"
                  min={0}
                  disabled={!isAdmin}
                  value={monthlyBudgetToman}
                  onChange={(e) => setMonthlyBudgetToman(e.target.value)}
                  placeholder="مثلاً 500000 (خالی = بدون سقف)"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {isAdmin && (
                <Button type="submit" size="sm" disabled={savingSettings}>
                  {savingSettings ? (
                    <Loader2 className="ml-1 size-3.5 animate-spin" />
                  ) : (
                    <Save className="ml-1 size-3.5" />
                  )}
                  <span>ذخیره تنظیمات</span>
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={testingConn}
                data-testid="test-ai-connection-btn"
                onClick={() => void handleTestConnection()}
              >
                {testingConn ? (
                  <Loader2 className="ml-1 size-3.5 animate-spin" />
                ) : (
                  <Activity className="ml-1 size-3.5" />
                )}
                <span>تست اتصال</span>
              </Button>
              {lastTestInfo?.message && (
                <span
                  data-testid="ai-connection-test-result"
                  className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                    lastTestInfo.ok
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                  }`}
                >
                  {lastTestInfo.message}
                  {typeof lastTestInfo.latencyMs === "number"
                    ? ` (${lastTestInfo.latencyMs}ms)`
                    : ""}
                </span>
              )}
            </div>
          </form>

          {/* Editable Pricing Table */}
          <div className="border-t pt-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold">
                جدول تعرفه مدل‌ها (دلار به ازای هر ۱ میلیون توکن و معادل تومان)
              </div>
              <span className="text-[11px] text-muted-foreground">
                تعرفه‌های پیش‌فرض قابل ویرایش توسط مدیر هستند.
              </span>
            </div>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-right text-[11px]">
                <thead className="bg-muted/60 text-muted-foreground">
                  <tr>
                    <th className="p-2">ارائه‌دهنده / مدل</th>
                    <th className="p-2">ورودی ($ / 1M)</th>
                    <th className="p-2">خروجی ($ / 1M)</th>
                    <th className="p-2">معادل تومان (ورودی / خروجی هر 1M)</th>
                    {isAdmin && <th className="p-2 text-center">عملیات</th>}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {prices.map((row) => (
                    <tr key={row.id}>
                      <td className="p-2">
                        <div className="font-semibold">{row.displayName}</div>
                        <div dir="ltr" className="text-left font-mono text-[10px] text-muted-foreground">
                          {row.provider}/{row.model}
                        </div>
                      </td>
                      <td className="p-2">
                        <Input
                          type="number"
                          step="0.01"
                          dir="ltr"
                          disabled={!isAdmin}
                          value={row.inputPer1mUsd}
                          onChange={(e) =>
                            setPrices((prev) =>
                              prev.map((p) =>
                                p.id === row.id
                                  ? { ...p, inputPer1mUsd: Number(e.target.value) }
                                  : p,
                              ),
                            )
                          }
                          className="h-7 w-24 text-xs"
                        />
                      </td>
                      <td className="p-2">
                        <Input
                          type="number"
                          step="0.01"
                          dir="ltr"
                          disabled={!isAdmin}
                          value={row.outputPer1mUsd}
                          onChange={(e) =>
                            setPrices((prev) =>
                              prev.map((p) =>
                                p.id === row.id
                                  ? { ...p, outputPer1mUsd: Number(e.target.value) }
                                  : p,
                              ),
                            )
                          }
                          className="h-7 w-24 text-xs"
                        />
                      </td>
                      <td className="p-2 text-muted-foreground">
                        {formatToman(row.inputPer1mUsd * rateVal)} /{" "}
                        {formatToman(row.outputPer1mUsd * rateVal)}
                      </td>
                      {isAdmin && (
                        <td className="p-2 text-center">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={savingPriceKey === row.id}
                            onClick={() => void handleSavePriceRow(row)}
                            className="h-7 px-2 text-[11px]"
                          >
                            {savingPriceKey === row.id ? "..." : "ذخیره"}
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Card>
      )}

      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold">
          <KeyRound className="size-4 text-sky-600" />
          <span>توکن‌های اتصال به هر ایجنت بیرونی (MCP Access Tokens)</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={tokenName}
            onChange={(e) => setTokenName(e.target.value)}
            placeholder="نام توکن (مثلاً Claude Desktop)"
            className="max-w-xs"
          />
          <label className="flex items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              checked={readOnlyScope}
              onChange={(e) => setReadOnlyScope(e.target.checked)}
            />
            <span>فقط خواندنی (studio:read)</span>
          </label>
          <Button type="button" size="sm" onClick={() => void handleCreateToken()}>
            <Plus className="ml-1 size-3.5" />
            <span>ساخت توکن جدید</span>
          </Button>
        </div>

        {createdToken && (
          <div className="rounded-lg border border-emerald-400 bg-emerald-50 p-3 text-xs text-emerald-950 space-y-1.5">
            <div className="font-bold">
              این توکن فقط همین یک‌بار نمایش داده می‌شود؛ آن را در جای امن کپی کنید:
            </div>
            <div className="flex items-center gap-2">
              <code dir="ltr" className="flex-1 break-all rounded bg-white px-2 py-1 font-mono text-[11px]">
                {createdToken}
              </code>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void copyText("rawToken", createdToken)}
              >
                {copiedKey === "rawToken" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              </Button>
            </div>
          </div>
        )}

        <div className="divide-y rounded-lg border text-xs">
          {tokens.length === 0 ? (
            <div className="p-3 text-muted-foreground">هنوز توکنی ساخته نشده است.</div>
          ) : (
            tokens.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5">
                <div>
                  <div className="font-semibold">{t.name}</div>
                  <div className="font-mono text-[11px] text-muted-foreground">
                    {t.prefix}... · {t.scopes.join(", ")}
                    {t.revokedAt ? " · باطل‌شده" : ""}
                  </div>
                </div>
                {!t.revokedAt && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleRevoke(t.id)}
                    className="text-rose-600 hover:text-rose-700"
                  >
                    <Trash2 className="ml-1 size-3.5" />
                    <span>ابطال</span>
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </Card>

      <Card className="p-4 space-y-3">
        <div className="text-sm font-bold">کانفیگ آماده اتصال ایجنت‌ها به سرور MCP</div>
        <div className="text-xs text-muted-foreground">
          آدرس مستقیم MCP (Streamable HTTP):{" "}
          <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5 font-mono">
            {mcpHttpUrl}
          </code>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>۱. Claude Desktop / ابزارهای stdio</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void copyText("stdio", claudeStdioSnippet)}
              >
                {copiedKey === "stdio" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              </Button>
            </div>
            <pre dir="ltr" className="overflow-auto rounded-lg bg-slate-950 p-3 text-[11px] text-slate-100">
              {claudeStdioSnippet}
            </pre>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>۲. Cursor / Antigravity / HTTP MCP</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void copyText("http", httpAgentSnippet)}
              >
                {copiedKey === "http" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              </Button>
            </div>
            <pre dir="ltr" className="overflow-auto rounded-lg bg-slate-950 p-3 text-[11px] text-slate-100">
              {httpAgentSnippet}
            </pre>
          </div>
        </div>
      </Card>

      <Card className="p-4 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Link2 className="size-4 text-sky-600" />
            <span>زیرساخت اتصال ربات تلگرام</span>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
            {status?.telegramEnabled ? "فعال" : "به‌زودی (زیرساخت آماده)"}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          پس از فعال‌سازی ربات تلگرام در تنظیمات سرور (<code className="font-mono">TELEGRAM_BOT_ENABLED=true</code>)، می‌توانید با دستور{" "}
          <code dir="ltr" className="font-mono">/link CODE</code> اکانت تلگرام خود را به کاردو وصل کنید.
        </p>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => void handleTelegramCode()}>
            تولید کد اتصال ۶ رقمی
          </Button>
          {telegramCode && (
            <code dir="ltr" className="rounded bg-slate-900 px-3 py-1 font-mono text-sm font-bold text-emerald-300">
              /link {telegramCode}
            </code>
          )}
        </div>
      </Card>
    </div>
  );
}
