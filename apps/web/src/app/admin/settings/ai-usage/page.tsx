"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, ExternalLink, Layers, RefreshCw, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { faDateTime, formatNumberFa, formatToman } from "@/lib/format";

interface UsageSummaryResponse {
  exchangeRate: number;
  monthlyBudgetToman: number | null;
  today: { costToman: number; costUsd: number; totalTokens: number; calls: number };
  month: { costToman: number; costUsd: number; totalTokens: number; calls: number };
  total: {
    costToman: number;
    costUsd: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    calls: number;
    aiCalls: number;
    quickAnswers: number;
  };
  byModel: Array<{
    provider: string;
    model: string;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    costUsd: number;
    costToman: number;
  }>;
  byDraft: Array<{
    draftId: string;
    title: string;
    customerName: string | null;
    approvalStatus: string | null;
    revision: number | null;
    callsCount: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    costUsd: number;
    costToman: number;
    lastUsedAt: string | null;
  }>;
}

interface UsageLogItem {
  id: string;
  createdAt: string;
  source: string;
  purpose: string;
  intent: string | null;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  thoughtsTokens: number;
  totalTokens: number;
  costUsd: number;
  costToman: number;
  durationMs: number | null;
  ok: boolean;
  errorMessage: string | null;
  user: { id: string; fullName: string; username: string };
  draft: { id: string; title: string; customerName: string | null } | null;
}

interface UsageListResponse {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  items: UsageLogItem[];
}

const SOURCE_LABELS: Record<string, string> = {
  ai: "هوش مصنوعی",
  quick_answer: "پاسخ سریع (رایگان)",
  webhook: "وب‌هوک خارجی",
};

const PURPOSE_LABELS: Record<string, string> = {
  general: "دستیار عمومی",
  design: "طراحی استودیو",
  project_brief: "توضیح پروژه",
  quick_answer: "پاسخ سریع",
};

export default function AiUsageReportPage() {
  const hasRole = useAuthStore((s) => s.hasRole);
  const canEditRate = hasRole("ADMIN");
  const [summary, setSummary] = React.useState<UsageSummaryResponse | null>(null);
  const [logs, setLogs] = React.useState<UsageListResponse | null>(null);
  const [page, setPage] = React.useState(1);
  const [sourceFilter, setSourceFilter] = React.useState("");
  const [purposeFilter, setPurposeFilter] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [rateInput, setRateInput] = React.useState("100000");
  const [savingRate, setSavingRate] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: "20",
      });
      if (sourceFilter) qs.set("source", sourceFilter);
      if (purposeFilter) qs.set("purpose", purposeFilter);

      const [sumRes, logRes] = await Promise.all([
        apiFetch<UsageSummaryResponse>("/studio-agent/usage/summary"),
        apiFetch<UsageListResponse>(`/studio-agent/usage?${qs.toString()}`),
      ]);
      setSummary(sumRes);
      setRateInput(String(sumRes.exchangeRate ?? 100000));
      setLogs(logRes);
    } finally {
      setLoading(false);
    }
  }, [page, sourceFilter, purposeFilter]);

  const handleSaveExchangeRate = async () => {
    const parsed = Number(rateInput);
    if (!Number.isFinite(parsed) || parsed < 1000) {
      toast.error("نرخ دلار باید حداقل ۱,۰۰۰ تومان باشد.");
      return;
    }
    setSavingRate(true);
    try {
      await apiFetch("/studio-agent/settings/exchange-rate", {
        method: "PATCH",
        body: { usdToTomanRate: Math.round(parsed) },
      });
      toast.success("نرخ دلار به‌روزرسانی شد.");
      await loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "خطا در ذخیره نرخ دلار");
    } finally {
      setSavingRate(false);
    }
  };

  React.useEffect(() => {
    let active = true;
    const qs = new URLSearchParams({
      page: String(page),
      pageSize: "20",
    });
    if (sourceFilter) qs.set("source", sourceFilter);
    if (purposeFilter) qs.set("purpose", purposeFilter);

    Promise.all([
      apiFetch<UsageSummaryResponse>("/studio-agent/usage/summary"),
      apiFetch<UsageListResponse>(`/studio-agent/usage?${qs.toString()}`),
    ])
      .then(([sumRes, logRes]) => {
        if (!active) return;
        setSummary(sumRes);
        setRateInput(String(sumRes.exchangeRate ?? 100000));
        setLogs(logRes);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, sourceFilter, purposeFilter]);

  const budgetPct =
    summary?.monthlyBudgetToman && summary.monthlyBudgetToman > 0
      ? Math.min(
          100,
          Math.round((summary.month.costToman / summary.monthlyBudgetToman) * 100),
        )
      : null;

  return (
    <div dir="rtl" className="mx-auto max-w-6xl space-y-5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageHeader
          title="گزارش مصرف و هزینه هوش مصنوعی (تومان)"
          description="مشاهده هزینه هر طراحی، آمار پاسخ‌های سریع رایگان و جزئیات فراخوانی API"
          icon={BarChart3}
        />
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => void loadData()}>
            <RefreshCw className={`ml-1 size-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>بروزرسانی</span>
          </Button>
          <Link
            href="/admin/settings?tab=studio-agent"
            className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
          >
            <ArrowRight className="size-3.5" />
            <span>بازگشت به تنظیمات AI</span>
          </Link>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-3 md:grid-cols-4">
        <Card className="p-4 space-y-1">
          <div className="text-xs text-muted-foreground">هزینه امروز</div>
          <div className="text-lg font-bold" data-testid="ai-usage-today-toman">
            {formatToman(summary?.today.costToman ?? 0)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {formatNumberFa(summary?.today.calls ?? 0)} فراخوانی ·{" "}
            {formatNumberFa(summary?.today.totalTokens ?? 0)} توکن
          </div>
        </Card>

        <Card className="p-4 space-y-1">
          <div className="text-xs text-muted-foreground">هزینه این ماه (شمسی)</div>
          <div className="text-lg font-bold text-sky-700" data-testid="ai-usage-month-toman">
            {formatToman(summary?.month.costToman ?? 0)}
          </div>
          {budgetPct !== null && summary?.monthlyBudgetToman ? (
            <div className="space-y-1 pt-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full ${budgetPct >= 90 ? "bg-rose-500" : "bg-sky-500"}`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
              <div className="text-[10.5px] text-muted-foreground">
                {formatNumberFa(budgetPct)}٪ از سقف {formatToman(summary.monthlyBudgetToman)}
              </div>
            </div>
          ) : (
            <div className="text-[11px] text-muted-foreground">سقف ماهانه تنظیم نشده است</div>
          )}
        </Card>

        <Card className="p-4 space-y-1.5">
          <div className="text-xs text-muted-foreground">جمع کل هزینه تا امروز</div>
          <div className="text-lg font-bold">
            {formatToman(summary?.total.costToman ?? 0)}
          </div>
          {canEditRate ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] text-muted-foreground">نرخ روز دلار (تومان):</span>
              <Input
                type="number"
                min={1000}
                max={100000000}
                dir="ltr"
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value)}
                data-testid="ai-usage-exchange-rate-input"
                className="h-7 w-24 px-2 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={savingRate}
                onClick={() => void handleSaveExchangeRate()}
                data-testid="ai-usage-exchange-rate-save"
                className="h-7 px-2 text-[11px]"
              >
                <Save className="ml-1 size-3" />
                <span>ثبت</span>
              </Button>
            </div>
          ) : (
            <div
              className="text-[11px] text-muted-foreground"
              data-testid="ai-usage-exchange-rate-readonly"
            >
              نرخ مبنا: {formatToman(summary?.exchangeRate ?? 100000)} / دلار
            </div>
          )}
        </Card>

        <Card className="p-4 space-y-1">
          <div className="text-xs text-muted-foreground">پاسخ سریع رایگان vs هوش مصنوعی</div>
          <div className="text-lg font-bold text-emerald-700">
            {formatNumberFa(summary?.total.quickAnswers ?? 0)} پاسخ رایگان
          </div>
          <div className="text-[11px] text-muted-foreground">
            در برابر {formatNumberFa(summary?.total.aiCalls ?? 0)} فراخوانی AI
          </div>
        </Card>
      </div>

      {/* By-Design Table */}
      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Layers className="size-4 text-sky-600" />
          <span>هزینه API به تفکیک هر طراحی (پروژه‌های استودیو)</span>
        </div>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-right text-xs" data-testid="ai-usage-by-draft-table">
            <thead className="bg-muted/60 text-muted-foreground">
              <tr>
                <th className="p-2.5">عنوان طراحی</th>
                <th className="p-2.5">مشتری</th>
                <th className="p-2.5">تعداد فراخوانی</th>
                <th className="p-2.5">توکن مصرفی</th>
                <th className="p-2.5">هزینه (تومان)</th>
                <th className="p-2.5">آخرین استفاده</th>
                <th className="p-2.5 text-center">استودیو</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {!summary?.byDraft?.length ? (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-muted-foreground">
                    هنوز هزینه‌ای به پیش‌نویس‌های استودیو متصل نشده است.
                  </td>
                </tr>
              ) : (
                summary.byDraft.map((d) => (
                  <tr key={d.draftId}>
                    <td className="p-2.5 font-semibold">{d.title}</td>
                    <td className="p-2.5 text-muted-foreground">{d.customerName || "—"}</td>
                    <td className="p-2.5">{formatNumberFa(d.callsCount)}</td>
                    <td className="p-2.5">{formatNumberFa(d.totalTokens)}</td>
                    <td className="p-2.5 font-bold text-sky-700">{formatToman(d.costToman)}</td>
                    <td className="p-2.5 text-muted-foreground">{faDateTime(d.lastUsedAt)}</td>
                    <td className="p-2.5 text-center">
                      <Link
                        href={`/admin/wood-industry/studio-preview?draftId=${encodeURIComponent(d.draftId)}`}
                        className="inline-flex items-center gap-1 rounded bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
                      >
                        <ExternalLink className="size-3" />
                        <span>باز کردن</span>
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* By-Model Breakdown */}
      {summary?.byModel && summary.byModel.length > 0 && (
        <Card className="p-4 space-y-2">
          <div className="text-sm font-bold">مصرف به تفکیک مدل</div>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-right text-xs">
              <thead className="bg-muted/60 text-muted-foreground">
                <tr>
                  <th className="p-2">مدل</th>
                  <th className="p-2">تعداد</th>
                  <th className="p-2">توکن ورودی</th>
                  <th className="p-2">توکن خروجی</th>
                  <th className="p-2">هزینه دلاری</th>
                  <th className="p-2">هزینه (تومان)</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {summary.byModel.map((m) => (
                  <tr key={`${m.provider}-${m.model}`}>
                    <td dir="ltr" className="p-2 text-left font-mono">
                      {m.provider}/{m.model}
                    </td>
                    <td className="p-2">{formatNumberFa(m.calls)}</td>
                    <td className="p-2">{formatNumberFa(m.inputTokens)}</td>
                    <td className="p-2">{formatNumberFa(m.outputTokens)}</td>
                    <td dir="ltr" className="p-2 text-left font-mono">
                      ${m.costUsd.toFixed(5)}
                    </td>
                    <td className="p-2 font-semibold">{formatToman(m.costToman)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Detailed Log Table */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-bold">لیست دقیق تمام درخواست‌ها (تک‌به‌تک)</div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={sourceFilter}
              onChange={(e) => {
                setPage(1);
                setSourceFilter(e.target.value);
              }}
              className="h-8 rounded-md border bg-background px-2"
            >
              <option value="">همه منابع</option>
              <option value="ai">هوش مصنوعی (API)</option>
              <option value="quick_answer">پاسخ سریع (رایگان)</option>
              <option value="webhook">وب‌هوک</option>
            </select>
            <select
              value={purposeFilter}
              onChange={(e) => {
                setPage(1);
                setPurposeFilter(e.target.value);
              }}
              className="h-8 rounded-md border bg-background px-2"
            >
              <option value="">همه بخش‌ها</option>
              <option value="general">دستیار عمومی</option>
              <option value="design">طراحی استودیو</option>
              <option value="project_brief">توضیح پروژه</option>
              <option value="quick_answer">پاسخ سریع</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-right text-[11px]" data-testid="ai-usage-logs-table">
            <thead className="bg-muted/60 text-muted-foreground">
              <tr>
                <th className="p-2">زمان</th>
                <th className="p-2">کاربر</th>
                <th className="p-2">نوع / بخش</th>
                <th className="p-2">مدل / Intent</th>
                <th className="p-2">طراحی مرتبط</th>
                <th className="p-2">توکن (ورود / خروج)</th>
                <th className="p-2">هزینه (تومان)</th>
                <th className="p-2">وضعیت</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {!logs?.items?.length ? (
                <tr>
                  <td colSpan={8} className="p-4 text-center text-muted-foreground">
                    رکوردی برای نمایش وجود ندارد.
                  </td>
                </tr>
              ) : (
                logs.items.map((item) => (
                  <tr key={item.id}>
                    <td className="p-2 whitespace-nowrap">{faDateTime(item.createdAt)}</td>
                    <td className="p-2">{item.user?.fullName || item.user?.username || "—"}</td>
                    <td className="p-2">
                      <div>{SOURCE_LABELS[item.source] ?? item.source}</div>
                      <div className="text-[10px] text-muted-foreground">
                        {PURPOSE_LABELS[item.purpose] ?? item.purpose}
                      </div>
                    </td>
                    <td dir="ltr" className="p-2 text-left font-mono">
                      {item.source === "quick_answer"
                        ? item.intent || "quick"
                        : `${item.provider}/${item.model}`}
                    </td>
                    <td className="p-2">
                      {item.draft ? (
                        <Link
                          href={`/admin/wood-industry/studio-preview?draftId=${encodeURIComponent(item.draft.id)}`}
                          className="text-sky-700 hover:underline"
                        >
                          {item.draft.title}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="p-2">
                      {formatNumberFa(item.inputTokens)} / {formatNumberFa(item.outputTokens)}
                    </td>
                    <td className="p-2 font-semibold">
                      {item.source === "quick_answer" ? (
                        <span className="text-emerald-700">۰ تومان (رایگان)</span>
                      ) : (
                        formatToman(item.costToman)
                      )}
                    </td>
                    <td className="p-2">
                      {item.ok ? (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800">
                          موفق
                        </span>
                      ) : (
                        <span
                          title={item.errorMessage || ""}
                          className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] text-rose-800"
                        >
                          خطا
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {logs && logs.totalPages > 1 && (
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              صفحه {formatNumberFa(logs.page)} از {formatNumberFa(logs.totalPages)} (کل:{" "}
              {formatNumberFa(logs.total)})
            </span>
            <div className="flex gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                قبلی
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page >= logs.totalPages}
                onClick={() => setPage((p) => Math.min(logs.totalPages, p + 1))}
              >
                بعدی
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
