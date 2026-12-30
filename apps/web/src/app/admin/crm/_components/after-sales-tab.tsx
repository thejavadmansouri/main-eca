"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Gift,
  HeartHandshake,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
  Ticket,
  Truck,
  UserPlus,
  Wrench,
} from "lucide-react";
import { JalaliDateInput } from "@/components/jalali-date-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  getCrmAssignees, createAfterSalesFollowUp, searchCustomers,
  getAfterSalesSummary,
  getAfterSalesFollowUps,
  recordInstallScheduling,
  submitAfterSalesSatisfaction,
  recordReactivationOutcome,
  scanAfterSalesFollowUps,
} from "@/lib/api";
import { faDate, toFa } from "@/lib/format";
import type { AfterSalesFollowUpRow } from "@/lib/types";

const TYPE_META: Record<
  AfterSalesFollowUpRow["type"],
  { label: string; badge: string; icon: React.ComponentType<{ className?: string }> }
> = {
  INSTALL_SCHEDULING: {
    label: "هماهنگی زمان نصب",
    badge: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
    icon: Wrench,
  },
  POST_INSTALL_SATISFACTION: {
    label: "رضایت‌سنجی پس از نصب",
    badge: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30",
    icon: Star,
  },
  DORMANT_REACTIVATION: {
    label: "احیای مشتری راکد",
    badge: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30",
    icon: Flame,
  },
  PERIODIC_CHECKIN: {
    label: "چک‌آپ دوره‌ای",
    badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    icon: HeartHandshake,
  },
};

const PRIORITY_BADGE: Record<string, string> = {
  URGENT: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40",
  HIGH: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40",
  NORMAL: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30",
  LOW: "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/30",
};

const PRIORITY_LABEL: Record<string, string> = {
  URGENT: "فوری",
  HIGH: "بالا",
  NORMAL: "عادی",
  LOW: "کم",
};

function StarSelector({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-medium text-foreground">{label}</span>
      <div className="flex items-center gap-1" dir="ltr">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => onChange(star)}
            className="p-0.5 transition-transform hover:scale-110 cursor-pointer"
          >
            <Star
              className={`w-5 h-5 ${
                star <= value
                  ? "fill-amber-400 text-amber-500"
                  : "text-muted-foreground/30"
              }`}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

export function AfterSalesTab() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [typeFilter, setTypeFilter] = React.useState<string>("ALL");
  const [search, setSearch] = React.useState("");
  const [includeCompleted, setIncludeCompleted] = React.useState(false);

  // Dialog states
  const [installRow, setInstallRow] = React.useState<AfterSalesFollowUpRow | null>(null);
  const [installForm, setInstallForm] = React.useState({
    preferredInstallDate: "",
    siteReadyStatus: "READY" as "READY" | "WAITING_SITE" | "POSTPONED_BY_CUSTOMER",
    siteReadinessNotes: "",
    nextFollowUpAt: "",
    createInstallationOrder: true,
    projectAddress: "",
    installerLead: "",
    driverName: "",
    contactPhone: "",
  });

  const [surveyRow, setSurveyRow] = React.useState<AfterSalesFollowUpRow | null>(null);
  const [surveyForm, setSurveyForm] = React.useState({
    satisfactionScore: 5,
    qualityScore: 5,
    installerScore: 5,
    timelinessScore: 5,
    wouldRecommend: true,
    feedbackComment: "",
    dissatisfactionReason: "",
    schedulePeriodicCheckInDays: 90,
  });

  const [reactRow, setReactRow] = React.useState<AfterSalesFollowUpRow | null>(null);
  const [reactForm, setReactForm] = React.useState({
    outcome: "REACTIVATED" as
      | "REACTIVATED"
      | "LEAD_CREATED"
      | "NO_ANSWER"
      | "POSTPONED"
      | "DECLINED",
    outcomeNotes: "",
    nextFollowUpAt: "",
    grantClubBonus: true,
    bonusPoints: 40,
    sendSms: false,
    createLead: false,
    leadTitle: "",
    estimatedValue: 0,
  });

  const { data: summary } = useQuery({
    queryKey: ["crm-after-sales-summary"],
    queryFn: getAfterSalesSummary,
  });

  const [owner, setOwner] = React.useState("");
  const [customerSearch, setCustomerSearch] = React.useState("");
  const { data: users = [] } = useQuery({ queryKey: ["crm-assignees"], queryFn: () => getCrmAssignees() });
  const { data: matches = [] } = useQuery({
    queryKey: ["after-sales-customers", customerSearch],
    queryFn: () => searchCustomers(customerSearch.trim(), 25),
    enabled: customerSearch.trim().length >= 2,
  });
  const userOptions = users.map(u => <option key={u.id} value={u.id}>{u.fullName || u.username}</option>);
  const { data: followUps = [], isLoading } = useQuery({
    queryKey: ["crm-after-sales-followups", owner, typeFilter, search, includeCompleted],
    queryFn: () =>
      getAfterSalesFollowUps({
        assignedUserId: owner || undefined,
        ...(typeFilter !== "ALL" ? { type: typeFilter } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
        includeCompleted,
      }),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ["crm-after-sales-summary"] });
    queryClient.invalidateQueries({ queryKey: ["crm-after-sales-followups"] });
    queryClient.invalidateQueries({ queryKey: ["crm-tickets"] });
    queryClient.invalidateQueries({ queryKey: ["crm-leads"] });
    queryClient.invalidateQueries({ queryKey: ["customer-club-members"] });
  };

  const createFollowUp = useMutation({
    mutationFn: createAfterSalesFollowUp,
    onSuccess: () => {
      refreshAll();
      setCustomerSearch("");
      toast({ title: "پیگیری ثبت شد" });
    },
    onError: () => toast({ variant: "destructive", title: "ثبت پیگیری انجام نشد" }),
  });

  const scanMutation = useMutation({
    mutationFn: scanAfterSalesFollowUps,
    onSuccess: (res) => {
      refreshAll();
      toast({
        title: "اسکن و به‌روزرسانی صف انجام شد",
        description: `${toFa(res.createdInstallScheduling)} هماهنگی نصب و ${toFa(res.createdDormantReactivation)} پیگیری احیای راکد ایجاد شد.`,
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در اسکن صف پس از فروش",
        description: err?.message,
      });
    },
  });

  const installMutation = useMutation({
    mutationFn: () => {
      if (!installRow) throw new Error("ردیف انتخاب نشده");
      return recordInstallScheduling(installRow.id, {
        preferredInstallDate: installForm.preferredInstallDate || undefined,
        siteReadyStatus: installForm.siteReadyStatus,
        siteReadinessNotes: installForm.siteReadinessNotes || undefined,
        nextFollowUpAt: installForm.nextFollowUpAt || undefined,
        createInstallationOrder: installForm.createInstallationOrder,
        projectAddress: installForm.projectAddress || undefined,
        installerLead: installForm.installerLead || undefined,
        driverName: installForm.driverName || undefined,
        contactPhone: installForm.contactPhone || undefined,
      });
    },
    onSuccess: () => {
      refreshAll();
      setInstallRow(null);
      toast({
        title: "هماهنگی نصب ثبت شد",
        description: installForm.createInstallationOrder
          ? "حکم اعزام و نصب در تقویم تیم نصب ثبت گردید."
          : "پیگیری برای تاریخ بعدی زمان‌بندی شد.",
      });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا در ثبت هماهنگی", description: err?.message });
    },
  });

  const satisfactionMutation = useMutation({
    mutationFn: () => {
      if (!surveyRow) throw new Error("ردیف انتخاب نشده");
      return submitAfterSalesSatisfaction(surveyRow.id, {
        satisfactionScore: surveyForm.satisfactionScore,
        qualityScore: surveyForm.qualityScore,
        installerScore: surveyForm.installerScore,
        timelinessScore: surveyForm.timelinessScore,
        wouldRecommend: surveyForm.wouldRecommend,
        feedbackComment: surveyForm.feedbackComment || undefined,
        dissatisfactionReason:
          surveyForm.satisfactionScore <= 3
            ? surveyForm.dissatisfactionReason || undefined
            : undefined,
        schedulePeriodicCheckInDays:
          surveyForm.satisfactionScore >= 4 ? surveyForm.schedulePeriodicCheckInDays : undefined,
      });
    },
    onSuccess: (res) => {
      refreshAll();
      setSurveyRow(null);
      toast({
        title: res.ticketCreated
          ? "نارضایتی ثبت و تیکت فوری باز شد"
          : "نظرسنجی رضایت ثبت شد",
        description: res.ticketCreated
          ? `تیکت پشتیبانی #${res.ticketNumber} برای پیگیری فوری ایجاد شد.`
          : res.pointsAwarded > 0
            ? `${toFa(res.pointsAwarded)} امتیاز نظرسنجی در باشگاه مشتریان واریز شد.`
            : "بازخورد مشتری ذخیره گردید.",
      });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا در ثبت نظرسنجی", description: err?.message });
    },
  });

  const reactivationMutation = useMutation({
    mutationFn: () => {
      if (!reactRow) throw new Error("ردیف انتخاب نشده");
      return recordReactivationOutcome(reactRow.id, {
        outcome: reactForm.outcome,
        outcomeNotes: reactForm.outcomeNotes || undefined,
        nextFollowUpAt: reactForm.nextFollowUpAt || undefined,
        grantClubBonus: reactForm.grantClubBonus,
        bonusPoints: reactForm.bonusPoints,
        sendSms: reactForm.sendSms,
        createLead: reactForm.createLead || reactForm.outcome === "LEAD_CREATED",
        leadTitle: reactForm.leadTitle || undefined,
        estimatedValue: reactForm.estimatedValue || undefined,
      });
    },
    onSuccess: (res) => {
      refreshAll();
      setReactRow(null);
      toast({
        title: "نتیجه پیگیری مشتری راکد ثبت شد",
        description: [
          res.bonusAwarded > 0 ? `${toFa(res.bonusAwarded)} امتیاز هدیه باشگاه واریز شد` : null,
          res.createdLeadId ? "فرصت فروش جدید در پایپ‌لاین CRM ایجاد شد" : null,
          res.smsQueued ? "پیامک اطلاع‌رسانی در صف قرار گرفت" : null,
        ]
          .filter(Boolean)
          .join(" • ") || "وضعیت پیگیری به‌روزرسانی شد.",
      });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا در ثبت پیگیری", description: err?.message });
    },
  });

  const openInstallDialog = (row: AfterSalesFollowUpRow) => {
    setInstallRow(row);
    setInstallForm({
      preferredInstallDate: row.preferredInstallDate
        ? row.preferredInstallDate.slice(0, 10)
        : new Date().toISOString().slice(0, 10),
      siteReadyStatus: row.siteReadyStatus || "READY",
      siteReadinessNotes: row.siteReadinessNotes || "",
      nextFollowUpAt: "",
      createInstallationOrder: true,
      projectAddress: row.productionOrder?.deliveryAddress || row.customer.address || "",
      installerLead: row.productionOrder?.assignedInstaller || "",
      driverName: "",
      contactPhone:
        row.productionOrder?.customerPhone || row.customer.phones[0]?.phone || "",
    });
  };

  const openSurveyDialog = (row: AfterSalesFollowUpRow) => {
    setSurveyRow(row);
    setSurveyForm({
      satisfactionScore: row.satisfactionScore ?? 5,
      qualityScore: row.qualityScore ?? 5,
      installerScore: row.installerScore ?? 5,
      timelinessScore: row.timelinessScore ?? 5,
      wouldRecommend: row.wouldRecommend ?? true,
      feedbackComment: row.feedbackComment || "",
      dissatisfactionReason: row.dissatisfactionReason || "",
      schedulePeriodicCheckInDays: 90,
    });
  };

  const openReactDialog = (row: AfterSalesFollowUpRow) => {
    const fullName = `${row.customer.firstName} ${row.customer.lastName || ""}`.trim();
    setReactRow(row);
    setReactForm({
      outcome: "REACTIVATED",
      outcomeNotes: "",
      nextFollowUpAt: "",
      grantClubBonus: true,
      bonusPoints: 40,
      sendSms: false,
      createLead: false,
      leadTitle: `پروژه جدید — ${fullName}`,
      estimatedValue: 0,
    });
  };

  return (
    <div className="space-y-4">
      <details className="rounded-xl border bg-card p-4">
        <summary className="cursor-pointer font-bold">ثبت پیگیری جدید</summary>
        <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          createFollowUp.mutate({
            customerId: String(data.get("customerId")),
            assignedUserId: String(data.get("assignedUserId")) || undefined,
            type: data.get("type") as AfterSalesFollowUpRow["type"],
            dueAt: new Date(String(data.get("due"))).toISOString(),
          });
        }}>
          <input className="rounded-lg border bg-background p-2" aria-label="جستجوی مشتری" placeholder="نام یا شماره مشتری (حداقل دو حرف)" value={customerSearch} onChange={e => setCustomerSearch(e.target.value)} />
          <select className="rounded-lg border bg-background p-2" key={customerSearch} name="customerId" required aria-label="مشتری">
            <option value="">انتخاب مشتری</option>
            {matches.map(m => <option key={m.id} value={m.id}>{m.firstName} {m.lastName}</option>)}
          </select>
          <select className="rounded-lg border bg-background p-2" name="type" aria-label="نوع پیگیری">
            {Object.entries(TYPE_META).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
          </select>
          <select className="rounded-lg border bg-background p-2" name="assignedUserId" aria-label="مسئول پیگیری">
            <option value="">بدون مسئول</option>{userOptions}
          </select>
          <label>موعد پیگیری <input className="rounded-lg border bg-background p-2" type="datetime-local" name="due" required /></label>
          <button className="rounded-lg bg-primary p-2 text-primary-foreground" disabled={createFollowUp.isPending}>ثبت پیگیری</button>
        </form>
      </details>
      <select aria-label="فیلتر مسئول پیگیری" className="rounded-lg border bg-background p-2" value={owner} onChange={e => setOwner(e.target.value)}>
        <option value="">همه مسئولان</option>{userOptions}
      </select>
      {/* نوار شاخص‌های کلیدی خدمات پس از فروش */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-card border border-border/80 rounded-2xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>هماهنگی زمان نصب</span>
            <Wrench className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="text-xl font-black mt-1 text-foreground">
            {toFa(summary?.pendingInstallScheduling ?? 0)}
          </p>
        </div>

        <div className="bg-card border border-border/80 rounded-2xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>در انتظار رضایت‌سنجی</span>
            <Star className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-xl font-black mt-1 text-foreground">
            {toFa(summary?.pendingSatisfaction ?? 0)}
          </p>
        </div>

        <div className="bg-card border border-border/80 rounded-2xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>راکدهای اولویت‌دار</span>
            <Flame className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-xl font-black mt-1 text-rose-600 dark:text-rose-400">
            {toFa(summary?.pendingReactivation ?? 0)}
          </p>
        </div>

        <div className="bg-card border border-border/80 rounded-2xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>میانگین رضایت (از ۵)</span>
            <Sparkles className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-xl font-black mt-1 text-emerald-600 dark:text-emerald-400">
            {summary?.avgSatisfactionScore !== null && summary?.avgSatisfactionScore !== undefined
              ? `${toFa(summary.avgSatisfactionScore)} (${toFa(summary.satisfactionResponseCount)})`
              : "—"}
          </p>
        </div>

        <div className="bg-card border border-border/80 rounded-2xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>سررسیدگذشته / ناراضی باز</span>
            <ShieldAlert className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-xl font-black mt-1 text-foreground">
            {toFa(summary?.overdueCount ?? 0)} / {toFa(summary?.dissatisfiedOpenCount ?? 0)}
          </p>
        </div>
      </div>

      {/* نوار ابزار، فیلتر نوع و اسکن هوشمند */}
      <div className="bg-card border border-border/80 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: "ALL", label: "همه صف" },
            { key: "INSTALL_SCHEDULING", label: "هماهنگی نصب" },
            { key: "POST_INSTALL_SATISFACTION", label: "رضایت‌سنجی پس از نصب" },
            { key: "DORMANT_REACTIVATION", label: "احیای مشتریان راکد (اولویت)" },
            { key: "PERIODIC_CHECKIN", label: "چک‌آپ دوره‌ای" },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setTypeFilter(tab.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                typeFilter === tab.key
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-muted/50 text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute right-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو مشتری، موبایل یا کد سفارش..."
              className="bg-muted/40 border border-border/80 rounded-xl pr-8 pl-3 py-1.5 text-xs w-56 focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer px-2">
            <input
              type="checkbox"
              checked={includeCompleted}
              onChange={(e) => setIncludeCompleted(e.target.checked)}
              className="rounded border-border"
            />
            نمایش تکمیل‌شده‌ها
          </label>

          <button
            type="button"
            onClick={() => scanMutation.mutate()}
            disabled={scanMutation.isPending}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 text-xs font-bold hover:bg-amber-500/25 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanMutation.isPending ? "animate-spin" : ""}`} />
            اسکن خودکار نصب و راکدها
          </button>
        </div>
      </div>

      {/* لیست صف اولویت‌بندی شده */}
      <div className="space-y-2.5">
        {isLoading ? (
          <div className="bg-card border border-border/80 rounded-2xl p-10 text-center text-xs text-muted-foreground">
            در حال بارگذاری صف خدمات پس از فروش...
          </div>
        ) : followUps.length === 0 ? (
          <div className="bg-card border border-border/80 rounded-2xl p-10 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
            <p className="text-sm font-bold text-foreground">
              مورد باز در این صف وجود ندارد
            </p>
            <p className="text-xs text-muted-foreground">
              می‌توانید روی «اسکن خودکار نصب و راکدها» بزنید تا سفارش‌های آماده نصب و مشتریان راکد شناسایی شوند.
            </p>
          </div>
        ) : (
          followUps.map((row) => {
            const meta = TYPE_META[row.type] ?? TYPE_META.PERIODIC_CHECKIN;
            const TypeIcon = meta.icon;
            const fullName = `${row.customer.firstName} ${row.customer.lastName || ""}`.trim();
            const phone = row.customer.phones[0]?.phone;
            const isOverdue =
              ["PENDING", "IN_PROGRESS", "RESCHEDULED"].includes(row.status) &&
              new Date(row.dueAt).getTime() <= Date.now();
            const isCompleted = row.status === "COMPLETED";

            return (
              <div
                key={row.id}
                className={`bg-card border rounded-2xl p-4 shadow-xs transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                  isOverdue ? "border-amber-500/50" : "border-border/80"
                }`}
              >
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${meta.badge}`}
                    >
                      <TypeIcon className="w-3.5 h-3.5" />
                      {meta.label}
                    </span>

                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-lg border text-[11px] font-bold ${
                        PRIORITY_BADGE[row.priority] ?? PRIORITY_BADGE.NORMAL
                      }`}
                    >
                      اولویت {PRIORITY_LABEL[row.priority] ?? row.priority} ({toFa(row.priorityScore)})
                    </span>

                    {row.customer.clubStatus && row.customer.clubStatus !== "NOT_ENROLLED" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[11px] font-bold">
                        <Crown className="w-3 h-3" />
                        باشگاه: {row.customer.loyaltyTier?.name || "عضو"} ({toFa(row.customer.loyaltyPoints)} امتیاز)
                      </span>
                    )}

                    {row.autoTicket && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-[11px] font-bold">
                        <Ticket className="w-3 h-3" />
                        تیکت #{row.autoTicket.ticketNumber}
                      </span>
                    )}

                    {isCompleted && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        تکمیل‌شده
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <Link
                      href={`/admin/customers/${row.customer.id}`}
                      className="font-black text-sm text-foreground hover:text-primary transition-colors"
                    >
                      {fullName}
                    </Link>

                    {phone && (
                      <span className="inline-flex items-center gap-1 text-muted-foreground font-mono" dir="ltr">
                        <Phone className="w-3 h-3" />
                        {phone}
                      </span>
                    )}

                    {row.productionOrder && (
                      <span className="text-muted-foreground">
                        سفارش: <strong className="text-foreground">{row.productionOrder.code}</strong>
                        {row.productionOrder.projectTitle ? ` (${row.productionOrder.projectTitle})` : ""}
                      </span>
                    )}

                    {row.installationOrder && (
                      <span className="text-muted-foreground inline-flex items-center gap-1">
                        <Truck className="w-3 h-3" />
                        نصب: <strong>{row.installationOrder.orderNumber}</strong>
                      </span>
                    )}

                    <span className={`inline-flex items-center gap-1 ${isOverdue ? "text-amber-600 font-bold" : "text-muted-foreground"}`}>
                      <Clock className="w-3 h-3" />
                      موعد پیگیری: {faDate(row.dueAt)}
                    </span>
                  </div>

                  {row.outcomeNotes && (
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {row.outcomeNotes}
                    </p>
                  )}

                  {row.satisfactionScore !== null && row.satisfactionScore !== undefined && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-bold text-amber-600">
                        امتیاز رضایت: {toFa(row.satisfactionScore)} از ۵
                      </span>
                      {row.feedbackComment && (
                        <span className="text-muted-foreground">— «{row.feedbackComment}»</span>
                      )}
                    </div>
                  )}
                </div>

                {/* دکمه‌های اقدام */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {row.type === "INSTALL_SCHEDULING" && !isCompleted && (
                    <button
                      type="button"
                      onClick={() => openInstallDialog(row)}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition-colors cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      هماهنگی و زمان نصب
                    </button>
                  )}

                  {(row.type === "POST_INSTALL_SATISFACTION" || row.type === "PERIODIC_CHECKIN") &&
                    !isCompleted && (
                      <button
                        type="button"
                        onClick={() => openSurveyDialog(row)}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 text-stone-950 text-xs font-bold hover:bg-amber-600 transition-colors cursor-pointer"
                      >
                        <Star className="w-3.5 h-3.5" />
                        ثبت امتیاز رضایت
                      </button>
                    )}

                  {row.type === "DORMANT_REACTIVATION" && !isCompleted && (
                    <button
                      type="button"
                      onClick={() => openReactDialog(row)}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 transition-colors cursor-pointer"
                    >
                      <Gift className="w-3.5 h-3.5" />
                      ثبت تماس و هدیه باشگاه
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* دیالوگ ۱: هماهنگی زمان نصب */}
      <Dialog open={!!installRow} onOpenChange={(open) => !open && setInstallRow(null)}>
        <DialogContent className="max-w-lg" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wrench className="w-5 h-5 text-indigo-600" />
              هماهنگی زمان نصب با مشتری
            </DialogTitle>
            <DialogDescription>
              وضعیت آمادگی محل پروژه و تاریخ مورد نظر مشتری را ثبت کنید یا مستقیم حکم اعزام نصب بسازید.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <label className="font-bold block mb-1">وضعیت آمادگی محل پروژه</label>
              <select
                value={installForm.siteReadyStatus}
                onChange={(e) => {
                  const val = e.target.value as any;
                  setInstallForm((f) => ({
                    ...f,
                    siteReadyStatus: val,
                    createInstallationOrder: val === "READY",
                  }));
                }}
                className="w-full bg-muted/40 border border-border rounded-xl px-3 py-2"
              >
                <option value="READY">محل آماده نصب است (تعیین تاریخ نصب)</option>
                <option value="WAITING_SITE">در انتظار آماده شدن محل (کاشی/برق/رنگ)</option>
                <option value="POSTPONED_BY_CUSTOMER">مشتری تاریخ نصب را به تعویق انداخت</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">تاریخ پیشنهادی / توافق‌شده نصب</label>
                <JalaliDateInput
                  value={installForm.preferredInstallDate || undefined}
                  onChange={(iso) =>
                    setInstallForm((f) => ({ ...f, preferredInstallDate: iso }))
                  }
                />
              </div>

              {!installForm.createInstallationOrder && (
                <div>
                  <label className="font-bold block mb-1">تاریخ پیگیری مجدد</label>
                  <JalaliDateInput
                    value={installForm.nextFollowUpAt || undefined}
                    onChange={(iso) =>
                      setInstallForm((f) => ({ ...f, nextFollowUpAt: iso }))
                    }
                  />
                </div>
              )}
            </div>

            <label className="flex items-center gap-2 font-bold cursor-pointer bg-indigo-500/10 border border-indigo-500/20 rounded-xl p-2.5">
              <input
                type="checkbox"
                checked={installForm.createInstallationOrder}
                onChange={(e) =>
                  setInstallForm((f) => ({ ...f, createInstallationOrder: e.target.checked }))
                }
              />
              ثبت هم‌زمان حکم اعزام و نصب در تقویم تیم نصب
            </label>

            {installForm.createInstallationOrder && (
              <div className="space-y-2.5 border border-border/70 rounded-xl p-3 bg-muted/20">
                <div>
                  <label className="font-bold block mb-1">آدرس محل نصب</label>
                  <input
                    type="text"
                    value={installForm.projectAddress}
                    onChange={(e) =>
                      setInstallForm((f) => ({ ...f, projectAddress: e.target.value }))
                    }
                    className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold block mb-1">سرپرست نصب</label>
                    <input
                      type="text"
                      value={installForm.installerLead}
                      onChange={(e) =>
                        setInstallForm((f) => ({ ...f, installerLead: e.target.value }))
                      }
                      className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">شماره هماهنگی</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={installForm.contactPhone}
                      onChange={(e) =>
                        setInstallForm((f) => ({ ...f, contactPhone: e.target.value }))
                      }
                      className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="font-bold block mb-1">یادداشت هماهنگی</label>
              <textarea
                rows={2}
                value={installForm.siteReadinessNotes}
                onChange={(e) =>
                  setInstallForm((f) => ({ ...f, siteReadinessNotes: e.target.value }))
                }
                placeholder="مثلاً: کلید نزد سرایدار است، بعدازظهر هماهنگ شود..."
                className="w-full bg-muted/40 border border-border rounded-xl p-2.5"
              />
            </div>
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() => setInstallRow(null)}
              className="px-4 py-2 rounded-xl border border-border text-xs font-bold"
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={installMutation.isPending}
              onClick={() => installMutation.mutate()}
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
            >
              {installMutation.isPending ? "در حال ثبت..." : "ذخیره هماهنگی نصب"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* دیالوگ ۲: نظرسنجی رضایت پس از نصب */}
      <Dialog open={!!surveyRow} onOpenChange={(open) => !open && setSurveyRow(null)}>
        <DialogContent className="max-w-lg" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Star className="w-5 h-5 text-amber-500" />
              ثبت میزان رضایت مشتری پس از نصب
            </DialogTitle>
            <DialogDescription>
              امتیاز ۳ یا کمتر به‌صورت خودکار تیکت فوری گارانتی باز می‌کند؛ امتیاز ۴ و ۵ امتیاز باشگاه مشتریان هدیه می‌دهد.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="rounded-xl border border-border/80 bg-muted/20 p-3 space-y-2.5">
              <StarSelector
                label="رضایت کلی از پروژه"
                value={surveyForm.satisfactionScore}
                onChange={(n) => setSurveyForm((f) => ({ ...f, satisfactionScore: n }))}
              />
              <StarSelector
                label="کیفیت ساخت و برش/نوار"
                value={surveyForm.qualityScore}
                onChange={(n) => setSurveyForm((f) => ({ ...f, qualityScore: n }))}
              />
              <StarSelector
                label="دقت و رفتار تیم نصب"
                value={surveyForm.installerScore}
                onChange={(n) => setSurveyForm((f) => ({ ...f, installerScore: n }))}
              />
              <StarSelector
                label="خوش‌قولی در زمان تحویل"
                value={surveyForm.timelinessScore}
                onChange={(n) => setSurveyForm((f) => ({ ...f, timelinessScore: n }))}
              />
            </div>

            {surveyForm.satisfactionScore <= 3 && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 space-y-2">
                <p className="font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  حالت بازیابی خدمات: تیکت فوری گارانتی و نصب به‌صورت خودکار باز می‌شود
                </p>
                <input
                  type="text"
                  value={surveyForm.dissatisfactionReason}
                  onChange={(e) =>
                    setSurveyForm((f) => ({ ...f, dissatisfactionReason: e.target.value }))
                  }
                  placeholder="علت اصلی نارضایتی (مثلاً رگلاژ درب، خط و خش، تاخیر...)"
                  className="w-full bg-background border border-rose-500/30 rounded-lg px-2.5 py-1.5"
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={surveyForm.wouldRecommend}
                  onChange={(e) =>
                    setSurveyForm((f) => ({ ...f, wouldRecommend: e.target.checked }))
                  }
                />
                حاضر به معرفی کاردو به دیگران است
              </label>

              {surveyForm.satisfactionScore >= 4 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground">چک‌آپ بعدی (روز):</span>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={surveyForm.schedulePeriodicCheckInDays}
                    onChange={(e) =>
                      setSurveyForm((f) => ({
                        ...f,
                        schedulePeriodicCheckInDays: Number(e.target.value) || 0,
                      }))
                    }
                    className="w-16 bg-muted/40 border border-border rounded-lg px-2 py-1 text-center"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="font-bold block mb-1">نظر و توضیحات مشتری</label>
              <textarea
                rows={3}
                value={surveyForm.feedbackComment}
                onChange={(e) =>
                  setSurveyForm((f) => ({ ...f, feedbackComment: e.target.value }))
                }
                placeholder="خلاصه بازخورد مشتری پس از تماس..."
                className="w-full bg-muted/40 border border-border rounded-xl p-2.5"
              />
            </div>
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() => setSurveyRow(null)}
              className="px-4 py-2 rounded-xl border border-border text-xs font-bold"
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={satisfactionMutation.isPending}
              onClick={() => satisfactionMutation.mutate()}
              className="px-4 py-2 rounded-xl bg-amber-500 text-stone-950 text-xs font-bold hover:bg-amber-600"
            >
              {satisfactionMutation.isPending ? "در حال ثبت..." : "ثبت امتیاز و بازخورد"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* دیالوگ ۳: پیگیری و احیای مشتری راکد */}
      <Dialog open={!!reactRow} onOpenChange={(open) => !open && setReactRow(null)}>
        <DialogContent className="max-w-lg" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Flame className="w-5 h-5 text-rose-500" />
              پیگیری و احیای مشتری کم‌کار / راکد
            </DialogTitle>
            <DialogDescription>
              نتیجه تماس را ثبت کنید؛ می‌توانید امتیاز هدیه باشگاه و پیامک بازگشت ارسال یا مستقیم فرصت فروش جدید بسازید.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <label className="font-bold block mb-1">نتیجه پیگیری</label>
              <select
                value={reactForm.outcome}
                onChange={(e) => {
                  const val = e.target.value as any;
                  setReactForm((f) => ({
                    ...f,
                    outcome: val,
                    createLead: val === "LEAD_CREATED" ? true : f.createLead,
                  }));
                }}
                className="w-full bg-muted/40 border border-border rounded-xl px-3 py-2"
              >
                <option value="REACTIVATED">تماس موفق و یادآوری مزایای باشگاه</option>
                <option value="LEAD_CREATED">پروژه جدید دارد — تبدیل به فرصت فروش CRM</option>
                <option value="POSTPONED">فعلاً پروژه‌ای ندارد (پیگیری در تاریخ بعدی)</option>
                <option value="NO_ANSWER">پاسخگو نبود</option>
                <option value="DECLINED">انصراف / تمایلی به ادامه ندارد</option>
              </select>
            </div>

            {(reactForm.outcome === "POSTPONED" || reactForm.outcome === "NO_ANSWER") && (
              <div>
                <label className="font-bold block mb-1">تاریخ پیگیری بعدی</label>
                <JalaliDateInput
                  value={reactForm.nextFollowUpAt || undefined}
                  onChange={(iso) => setReactForm((f) => ({ ...f, nextFollowUpAt: iso }))}
                />
              </div>
            )}

            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={reactForm.grantClubBonus}
                  onChange={(e) =>
                    setReactForm((f) => ({ ...f, grantClubBonus: e.target.checked }))
                  }
                />
                اعطای امتیاز هدیه احیای باشگاه مشتریان
              </label>

              {reactForm.grantClubBonus && (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <div className="flex items-center gap-1.5">
                    <span>تعداد امتیاز:</span>
                    <input
                      type="number"
                      min={1}
                      value={reactForm.bonusPoints}
                      onChange={(e) =>
                        setReactForm((f) => ({
                          ...f,
                          bonusPoints: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                      className="w-20 bg-background border border-border rounded-lg px-2 py-1 text-center font-bold"
                    />
                  </div>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reactForm.sendSms}
                      onChange={(e) =>
                        setReactForm((f) => ({ ...f, sendSms: e.target.checked }))
                      }
                    />
                    ارسال پیامک هدیه احیا
                  </label>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border/80 bg-muted/20 p-3 space-y-2">
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={reactForm.createLead}
                  onChange={(e) =>
                    setReactForm((f) => ({ ...f, createLead: e.target.checked }))
                  }
                />
                <UserPlus className="w-3.5 h-3.5 text-emerald-600" />
                ثبت هم‌زمان سرنخ پروژه جدید در قیف فروش CRM
              </label>
              {reactForm.createLead && (
                <input
                  type="text"
                  value={reactForm.leadTitle}
                  onChange={(e) =>
                    setReactForm((f) => ({ ...f, leadTitle: e.target.value }))
                  }
                  placeholder="عنوان سرنخ جدید..."
                  className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5"
                />
              )}
            </div>

            <div>
              <label className="font-bold block mb-1">یادداشت تماس</label>
              <textarea
                rows={2}
                value={reactForm.outcomeNotes}
                onChange={(e) =>
                  setReactForm((f) => ({ ...f, outcomeNotes: e.target.value }))
                }
                placeholder="خلاصه صحبت با مشتری..."
                className="w-full bg-muted/40 border border-border rounded-xl p-2.5"
              />
            </div>
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() => setReactRow(null)}
              className="px-4 py-2 rounded-xl border border-border text-xs font-bold"
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={reactivationMutation.isPending}
              onClick={() => reactivationMutation.mutate()}
              className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
            >
              {reactivationMutation.isPending ? "در حال ثبت..." : "ثبت نتیجه پیگیری"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
