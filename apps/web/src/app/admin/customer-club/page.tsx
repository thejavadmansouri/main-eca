"use client";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Award,
  Crown,
  Gift,
  Coins,
  Settings,
  Sparkles,
  TrendingUp,
  Percent,
  CheckCircle2,
  Users,
  ShieldCheck,
  Plus,
  Edit2,
  Wallet,
  ArrowUpRight,
  ArrowDownRight,
  Search,
  Filter,
  Layers,
  Save,
  HelpCircle,
  RefreshCw,
  ArrowRight,
  Flame,
  Star,
  Clock,
  Phone,
  AlertTriangle,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useToast } from "@/hooks/use-toast";
import { PageHeader } from "@/components/page-header";
import {
  getLoyaltyTiers,
  createLoyaltyTier,
  updateLoyaltyTier,
  getClubSettings,
  updateClubSettings,
  getCustomerClubProfile,
  adjustCustomerPoints,
  searchCustomers,
  getClubMembers,
  enrollCustomerInClub,
  grantReactivationBonus,
  backfillInstalledToClub,
} from "@/lib/api";
import type {
  CustomerLoyaltyTierRow,
  CustomerClubSettingsRow,
  CustomerClubProfile,
  CustomerClubMemberRow,
  Customer,
} from "@/lib/types";

const DORMANCY_BADGE: Record<
  CustomerClubMemberRow["dormancyState"],
  { label: string; cls: string }
> = {
  ACTIVE: {
    label: "فعال",
    cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  },
  AT_RISK: {
    label: "در آستانه رکود",
    cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40",
  },
  DORMANT: {
    label: "راکد (اولویت احیا)",
    cls: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40",
  },
  LONG_DORMANT: {
    label: "راکد طولانی (+۱ سال)",
    cls: "bg-rose-600/20 text-rose-800 dark:text-rose-200 border-rose-600/50",
  },
};

export default function CustomerClubPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = React.useState<"members" | "tiers" | "settings" | "wallet">("members");

  // Members & Dormant Priority state
  const [memberDormancyFilter, setMemberDormancyFilter] = React.useState<string>("ALL");
  const [memberSearch, setMemberSearch] = React.useState("");
  const [onlyClubMembers, setOnlyClubMembers] = React.useState(true);
  const [memberSortBy, setMemberSortBy] = React.useState<"priority" | "inactivity" | "points" | "spend">("priority");
  const [reactTarget, setReactTarget] = React.useState<CustomerClubMemberRow | null>(null);
  const [reactPoints, setReactPoints] = React.useState<number>(40);
  const [reactNotes, setReactNotes] = React.useState<string>("هدیه ویژه باشگاه مشتریان جهت بازگشت و سفارش جدید");
  const [reactSendSms, setReactSendSms] = React.useState<boolean>(false);

  // State for Tier Dialog (Create / Edit)
  const [tierDialogOpen, setTierDialogOpen] = React.useState(false);
  const [editingTier, setEditingTier] = React.useState<CustomerLoyaltyTierRow | null>(null);
  const [tierForm, setTierForm] = React.useState({
    name: "",
    sortOrder: 1,
    minSpend: 0,
    minAreaSqM: 0,
    discountPercent: 0,
    pointsMultiplier: 1.0,
    color: "#f59e0b",
    perksString: "",
  });

  // State for Selected Customer for Wallet Adjustment
  const [selectedCustomerId, setSelectedCustomerId] = React.useState<string>("");
  const [searchCustomerQuery, setSearchCustomerQuery] = React.useState("");
  const [pointsDelta, setPointsDelta] = React.useState<number>(50);
  const [pointsReason, setPointsReason] = React.useState<string>("پاداش وفاداری و تسویه زودهنگام فاکتور");

  // Data Queries
  const { data: tiers = [], isLoading: isLoadingTiers } = useQuery({
    queryKey: ["customer-club-tiers"],
    queryFn: getLoyaltyTiers,
  });

  const { data: clubSettings, isLoading: isLoadingSettings } = useQuery({
    queryKey: ["customer-club-settings"],
    queryFn: getClubSettings,
  });

  const { data: membersData, isLoading: isLoadingMembers } = useQuery({
    queryKey: ["customer-club-members", memberDormancyFilter, memberSearch, onlyClubMembers, memberSortBy],
    queryFn: () =>
      getClubMembers({
        dormancy: memberDormancyFilter,
        search: memberSearch.trim() || undefined,
        onlyClubMembers,
        sortBy: memberSortBy,
        page: 1,
        pageSize: 100,
      }),
  });

  const { data: customers = [] } = useQuery({
    queryKey: ["customers-list-club", searchCustomerQuery],
    queryFn: () => searchCustomers(searchCustomerQuery, 100),
  });

  // Automatically select first customer if none selected
  React.useEffect(() => {
    if (!selectedCustomerId && customers.length > 0) {
      setSelectedCustomerId(customers[0].id);
    }
  }, [customers, selectedCustomerId]);

  const { data: customerProfile, refetch: refetchProfile } = useQuery({
    queryKey: ["customer-club-profile", selectedCustomerId],
    queryFn: () => getCustomerClubProfile(selectedCustomerId),
    enabled: !!selectedCustomerId,
  });

  // Local Settings form state synchronized with clubSettings
  const [localSettings, setLocalSettings] = React.useState<CustomerClubSettingsRow | null>(null);
  React.useEffect(() => {
    if (clubSettings) {
      setLocalSettings(clubSettings);
    }
  }, [clubSettings]);

  // Mutations
  const saveTierMutation = useMutation({
    mutationFn: async () => {
      const perks = tierForm.perksString;
      const payload = {
        name: tierForm.name,
        sortOrder: Math.max(0, Math.round(Number(tierForm.sortOrder) || 0)),
        minSpend: Number(tierForm.minSpend),
        minAreaSqM: Number(tierForm.minAreaSqM),
        discountPercent: Number(tierForm.discountPercent),
        pointsMultiplier: Number(tierForm.pointsMultiplier),
        color: tierForm.color,
        perks,
      };
      if (editingTier) {
        return updateLoyaltyTier(editingTier.id, payload);
      } else {
        return createLoyaltyTier(payload);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customer-club-tiers"] });
      setTierDialogOpen(false);
      toast({
        title: editingTier ? "رده وفاداری بروزرسانی شد" : "رده جدید ایجاد شد",
        description: "تغییرات با موفقیت ذخیره گردید و در الگوریتم محاسبه تخفیف اعمال شد.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در ذخیره رده وفاداری",
        description: err.message || "اطلاعات ارسالی نامعتبر است.",
      });
    },
  });

  const saveSettingsMutation = useMutation({
    mutationFn: async () => {
      if (!localSettings) return;
      return updateClubSettings({
        scoringBasis: localSettings.scoringBasis,
        pointsPerRial: Number(localSettings.pointsPerRial),
        pointToRialRate: Number(localSettings.pointToRialRate),
        pointsPerSheet: Number(localSettings.pointsPerSheet),
        maxDiscountPercent: Number(localSettings.maxDiscountPercent),
        onTimePaymentBonus: Number(localSettings.onTimePaymentBonus),
        referralPoints: Number(localSettings.referralPoints),
        isClubActive: localSettings.isClubActive,
        autoEnrollAfterInstall: localSettings.autoEnrollAfterInstall ?? true,
        sendAutoClubSms: localSettings.sendAutoClubSms ?? false,
        installCompletionBonus: Number(localSettings.installCompletionBonus ?? 30),
        surveyBonusPoints: Number(localSettings.surveyBonusPoints ?? 15),
        reactivationBonusPoints: Number(localSettings.reactivationBonusPoints ?? 40),
        dormantWarningDaysWholesale: Number(localSettings.dormantWarningDaysWholesale ?? 45),
        dormantCriticalDaysWholesale: Number(localSettings.dormantCriticalDaysWholesale ?? 90),
        dormantWarningDaysRetail: Number(localSettings.dormantWarningDaysRetail ?? 90),
        dormantCriticalDaysRetail: Number(localSettings.dormantCriticalDaysRetail ?? 180),
        postInstallFollowUpDelayHours: Number(localSettings.postInstallFollowUpDelayHours ?? 48),
        reactivationCooldownDays: Number(localSettings.reactivationCooldownDays ?? 30),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customer-club-settings"] });
      toast({
        title: "تنظیمات باشگاه با موفقیت ذخیره شد",
        description: "موتور امتیازدهی و ضرایب رده‌بندی بلافاصله بهینه‌سازی شدند.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در بروزرسانی تنظیمات",
        description: err.message,
      });
    },
  });

  const adjustPointsMutation = useMutation({
    mutationFn: async () => {
      if (!selectedCustomerId) throw new Error("مشتری انتخاب نشده است.");
      return adjustCustomerPoints(selectedCustomerId, {
        points: Math.round(Number(pointsDelta)),
        notes: pointsReason,
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["customer-club-profile", selectedCustomerId] });
      toast({
        title: "تغییر امتیاز با موفقیت ثبت شد",
        description: `امتیاز جدید مشتری: ${res.newPoints.toLocaleString("fa-IR")} (${res.tier ? res.tier.name : "بدون رده"})`,
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در تنظیم امتیاز",
        description: err.message,
      });
    },
  });

  const backfillMutation = useMutation({
    mutationFn: backfillInstalledToClub,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["customer-club-members"] });
      toast({
        title: "همگام‌سازی نصب‌های قبلی انجام شد",
        description: `${res.newlyEnrolled.toLocaleString("fa-IR")} مشتری دارای نصب تکمیل‌شده به باشگاه اضافه شدند.`,
      });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا در همگام‌سازی", description: err.message });
    },
  });

  const enrollMutation = useMutation({
    mutationFn: (customerId: string) =>
      enrollCustomerInClub(customerId, { awardWelcomePoints: true }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customer-club-members"] });
      toast({ title: "مشتری با موفقیت عضو باشگاه شد" });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا در عضویت", description: err.message });
    },
  });

  const reactivationBonusMutation = useMutation({
    mutationFn: () => {
      if (!reactTarget) throw new Error("مشتری انتخاب نشده");
      return grantReactivationBonus(reactTarget.customerId, {
        points: Math.max(1, Math.round(Number(reactPoints) || 1)),
        notes: reactNotes,
        sendSms: reactSendSms,
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["customer-club-members"] });
      queryClient.invalidateQueries({ queryKey: ["crm-after-sales-followups"] });
      setReactTarget(null);
      toast({
        title: "هدیه احیای باشگاه واریز شد",
        description: `${res.pointsAwarded.toLocaleString("fa-IR")} امتیاز به کیف‌پول اضافه شد${res.smsQueued ? " و پیامک اطلاع‌رسانی در صف قرار گرفت" : ""}.`,
      });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا در اعطای هدیه احیا", description: err.message });
    },
  });

  const openCreateTier = () => {
    setEditingTier(null);
    setTierForm({
      name: "",
      sortOrder: tiers.length + 1,
      minSpend: 0,
      minAreaSqM: 0,
      discountPercent: 0,
      pointsMultiplier: 1.0,
      color: "#3b82f6",
      perksString: "تخفیف ویژه خدمات برش و CNC\nاولویت در نوبت‌دهی تحویل\nگارانتی ۲۴ ماهه",
    });
    setTierDialogOpen(true);
  };

  const openEditTier = (tier: CustomerLoyaltyTierRow) => {
    setEditingTier(tier);
    setTierForm({
      name: tier.name,
      sortOrder: tier.sortOrder ?? 1,
      minSpend: tier.minSpend,
      minAreaSqM: tier.minAreaSqM,
      discountPercent: tier.discountPercent,
      pointsMultiplier: tier.pointsMultiplier,
      color: tier.color,
      perksString: tier.perks || "",
    });
    setTierDialogOpen(true);
  };

  return (
    <div className="space-y-5 bg-background text-foreground" dir="rtl">
      <PageHeader
        title="باشگاه مشتریان و رده‌های وفاداری"
        description="مدیریت رده‌های مشتریان، تخفیف‌های خدمات برش و لبه‌چسبان، شارژ خودکار کیف‌پول و پاداش وفاداری"
        icon={Crown}
        actions={
          <button
            type="button"
            onClick={openCreateTier}
            className="flex h-8 items-center gap-1.5 rounded-[10px] bg-amber-500 px-3.5 text-xs font-bold text-stone-950 shadow-xs transition-colors hover:bg-amber-600 cursor-pointer"
          >
            <Plus className="size-3.5 stroke-[2.5]" />
            تعریف رده وفاداری جدید
          </button>
        }
      />

      {/* ───────────────────────── کارت‌های وضعیت خلاصه (KPI Cards) ───────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card border border-border/80 rounded-2xl p-4 shadow-xs flex items-center gap-4 hover:border-blue-500/40 transition-colors">
          <div className="w-12 h-12 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-600 dark:text-blue-400">
            <Award className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">رده‌های فعال وفاداری</p>
            <p className="text-xl font-black text-foreground mt-0.5">{tiers.length} سطح</p>
            <p className="text-[11px] text-muted-foreground/80 mt-0.5">برنزی، نقره‌ای، طلایی، الماسی</p>
          </div>
        </div>

        <div className="bg-card border border-border/80 rounded-2xl p-4 shadow-xs flex items-center gap-4 hover:border-amber-500/40 transition-colors">
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">مبنای رتبه‌بندی فعال</p>
            <p className="text-xl font-black text-amber-600 dark:text-amber-400 mt-0.5">
              {clubSettings?.scoringBasis === "COMBINED"
                ? "ترکیبی (مالی + متراژ)"
                : clubSettings?.scoringBasis === "VOLUME"
                ? "حجمی (متراژ ورق)"
                : "مالی (گردش فاکتور)"}
            </p>
            <p className="text-[11px] text-muted-foreground/80 mt-0.5">ارزیابی خودکار با هر فاکتور</p>
          </div>
        </div>

        <div className="bg-card border border-border/80 rounded-2xl p-4 shadow-xs flex items-center gap-4 hover:border-emerald-500/40 transition-colors">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <Coins className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">نرخ تبدیل ریالی امتیاز</p>
            <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5 font-mono">
              {(clubSettings?.pointToRialRate || 1000).toLocaleString("fa-IR")} ریال
            </p>
            <p className="text-[11px] text-muted-foreground/80 mt-0.5">معادل هر ۱ امتیاز در کیف‌پول</p>
          </div>
        </div>

        <div className="bg-card border border-border/80 rounded-2xl p-4 shadow-xs flex items-center gap-4 hover:border-purple-500/40 transition-colors">
          <div className="w-12 h-12 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-600 dark:text-purple-400">
            <Wallet className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">سقف کسر از کیف‌پول</p>
            <p className="text-xl font-black text-purple-600 dark:text-purple-400 mt-0.5 font-mono">
              {clubSettings?.maxDiscountPercent || 30}٪ فاکتور
            </p>
            <p className="text-[11px] text-muted-foreground/80 mt-0.5">حداکثر سهم پرداخت با اعتبار</p>
          </div>
        </div>
      </div>

      {/* ───────────────────────── تب‌بار ناوبری صفحه ───────────────────────── */}
      <div className="flex flex-wrap items-center gap-1.5 bg-muted/50 p-1 rounded-xl border border-border/60 w-fit">
        <button
          onClick={() => setActiveTab("members")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-xs transition-all cursor-pointer ${
            activeTab === "members"
              ? "bg-card text-foreground shadow-xs border border-border/80"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Flame className="w-4 h-4 text-rose-500" />
          اعضای باشگاه و اولویت راکدها ({membersData?.summary?.totalMembers ?? 0})
        </button>

        <button
          onClick={() => setActiveTab("tiers")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-xs transition-all cursor-pointer ${
            activeTab === "tiers"
              ? "bg-card text-foreground shadow-xs border border-border/80"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Award className="w-4 h-4 text-amber-600" />
          رده‌های وفاداری و مزایا ({tiers.length})
        </button>

        <button
          onClick={() => setActiveTab("settings")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-xs transition-all ${
            activeTab === "settings"
              ? "bg-card text-foreground shadow-xs border border-border/80"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Settings className="w-4 h-4 text-primary" />
          پیکربندی هوشمند موتور امتیازدهی
        </button>

        <button
          onClick={() => setActiveTab("wallet")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-xs transition-all ${
            activeTab === "wallet"
              ? "bg-card text-foreground shadow-xs border border-border/80"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Wallet className="w-4 h-4 text-emerald-600" />
          کیف‌پول و سوابق مشتریان
        </button>
      </div>

      {/* ───────────────────────── تب ۰: اعضای باشگاه و اولویت مشتریان راکد ───────────────────────── */}
      {activeTab === "members" && (
        <div className="space-y-4">
          {/* خلاصه وضعیت اعضای باشگاه */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-card border border-border/80 rounded-2xl p-3.5 shadow-xs">
              <p className="text-[11px] text-muted-foreground">کل اعضای باشگاه</p>
              <p className="text-xl font-black mt-1 text-foreground">
                {(membersData?.summary?.totalMembers ?? 0).toLocaleString("fa-IR")}
              </p>
            </div>
            <div className="bg-card border border-border/80 rounded-2xl p-3.5 shadow-xs">
              <p className="text-[11px] text-muted-foreground">تازه‌وارد (۳۰ روز اخیر)</p>
              <p className="text-xl font-black mt-1 text-emerald-600 dark:text-emerald-400">
                {(membersData?.summary?.recentlyJoined30d ?? 0).toLocaleString("fa-IR")}
              </p>
            </div>
            <div className="bg-card border border-border/80 rounded-2xl p-3.5 shadow-xs">
              <p className="text-[11px] text-muted-foreground">در آستانه رکود</p>
              <p className="text-xl font-black mt-1 text-amber-600 dark:text-amber-400">
                {(membersData?.summary?.atRiskCount ?? 0).toLocaleString("fa-IR")}
              </p>
            </div>
            <div className="bg-card border border-border/80 rounded-2xl p-3.5 shadow-xs">
              <p className="text-[11px] text-muted-foreground">راکدهای اولویت‌دار</p>
              <p className="text-xl font-black mt-1 text-rose-600 dark:text-rose-400">
                {(membersData?.summary?.dormantCount ?? 0).toLocaleString("fa-IR")}
              </p>
            </div>
            <div className="bg-card border border-border/80 rounded-2xl p-3.5 shadow-xs">
              <p className="text-[11px] text-muted-foreground">میانگین رضایت اعضا</p>
              <p className="text-xl font-black mt-1 text-foreground">
                {membersData?.summary?.avgSatisfaction !== null &&
                membersData?.summary?.avgSatisfaction !== undefined
                  ? `${membersData.summary.avgSatisfaction.toLocaleString("fa-IR")} / ۵`
                  : "—"}
              </p>
            </div>
          </div>

          {/* نوار فیلتر و همگام‌سازی */}
          <div className="bg-card border border-border/80 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: "ALL", label: "همه" },
                { key: "PRIORITY_DORMANT", label: "راکدها و در آستانه رکود (اولویت)" },
                { key: "DORMANT", label: "فقط راکدها" },
                { key: "AT_RISK", label: "در آستانه رکود" },
                { key: "ACTIVE", label: "فعال" },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setMemberDormancyFilter(f.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    memberDormancyFilter === f.key
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/50 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="جستجو نام یا شماره..."
                  className="bg-muted/40 border border-border/80 rounded-xl pr-8 pl-3 py-1.5 text-xs w-48 focus:outline-none focus:border-primary"
                />
              </div>

              <select
                value={memberSortBy}
                onChange={(e) => setMemberSortBy(e.target.value as any)}
                className="bg-muted/40 border border-border/80 rounded-xl px-2.5 py-1.5 text-xs"
              >
                <option value="priority">مرتب‌سازی: اولویت بازگشت (راکدهای ارزشمند)</option>
                <option value="inactivity">مرتب‌سازی: بیشترین مدت بی‌خبری</option>
                <option value="spend">مرتب‌سازی: بیشترین گردش مالی</option>
                <option value="points">مرتب‌سازی: بیشترین امتیاز</option>
              </select>

              <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer px-1">
                <input
                  type="checkbox"
                  checked={!onlyClubMembers}
                  onChange={(e) => setOnlyClubMembers(!e.target.checked)}
                />
                نمایش غیرعضوها هم
              </label>

              <button
                type="button"
                onClick={() => backfillMutation.mutate()}
                disabled={backfillMutation.isPending}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 text-xs font-bold hover:bg-amber-500/25 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${backfillMutation.isPending ? "animate-spin" : ""}`} />
                عضویت خودکار نصب‌های قبلی
              </button>
            </div>
          </div>

          {/* جدول اعضا با اولویت رکود */}
          <div className="bg-card border border-border/80 rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-muted/50 text-muted-foreground border-b border-border/80">
                  <tr>
                    <th className="py-3 px-4 font-bold">مشتری / نوع</th>
                    <th className="py-3 px-3 font-bold">وضعیت باشگاه و رده</th>
                    <th className="py-3 px-3 font-bold">امتیاز اولویت</th>
                    <th className="py-3 px-3 font-bold">مدت بی‌خبری</th>
                    <th className="py-3 px-3 font-bold">رضایت / تیکت</th>
                    <th className="py-3 px-3 font-bold">امتیاز / گردش کل</th>
                    <th className="py-3 px-4 font-bold text-left">اقدام</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {isLoadingMembers ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-muted-foreground">
                        در حال تحلیل و رتبه‌بندی اعضای باشگاه...
                      </td>
                    </tr>
                  ) : !membersData?.items?.length ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-muted-foreground">
                        مشتری‌ای با این فیلتر یافت نشد. می‌توانید «عضویت خودکار نصب‌های قبلی» یا «نمایش غیرعضوها» را امتحان کنید.
                      </td>
                    </tr>
                  ) : (
                    membersData.items.map((m) => {
                      const dBadge = DORMANCY_BADGE[m.dormancyState];
                      return (
                        <tr key={m.customerId} className="hover:bg-muted/30 transition-colors">
                          <td className="py-3 px-4">
                            <Link
                              href={`/admin/customers/${m.customerId}`}
                              className="font-bold text-foreground hover:text-primary"
                            >
                              {m.fullName}
                            </Link>
                            <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
                              {m.primaryPhone && <span className="font-mono" dir="ltr">{m.primaryPhone}</span>}
                              <span className="px-1.5 py-0.2 rounded bg-muted">
                                {m.isWholesale ? "همکار / عمده" : "مصرف‌کننده"}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-3">
                            {m.isEnrolled ? (
                              <div className="space-y-1">
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-bold"
                                  style={
                                    m.loyaltyTier
                                      ? {
                                          borderColor: `${m.loyaltyTier.color}66`,
                                          color: m.loyaltyTier.color,
                                        }
                                      : undefined
                                  }
                                >
                                  <Crown className="w-3 h-3" />
                                  {m.loyaltyTier?.name || "عضو باشگاه"}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">غیرعضو</span>
                            )}
                          </td>

                          <td className="py-3 px-3">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-lg font-mono font-black ${
                                  m.priorityScore >= 70
                                    ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                    : m.priorityScore >= 45
                                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                      : "bg-muted text-muted-foreground"
                                }`}
                              >
                                {m.priorityScore.toLocaleString("fa-IR")}
                              </span>
                              {m.inCooldown && (
                                <span className="text-[10px] text-muted-foreground">(تنفس)</span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-3">
                            <div className="space-y-1">
                              <span className={`inline-flex px-2 py-0.5 rounded-lg border text-[10px] font-bold ${dBadge.cls}`}>
                                {dBadge.label}
                              </span>
                              <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {m.daysSinceLastActivity.toLocaleString("fa-IR")} روز بی‌خبری
                              </p>
                            </div>
                          </td>

                          <td className="py-3 px-3">
                            <div className="space-y-1">
                              {m.lastSatisfactionScore ? (
                                <span className="inline-flex items-center gap-1 text-amber-600 font-bold">
                                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                                  {m.lastSatisfactionScore.toLocaleString("fa-IR")} / ۵
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                              {m.needsIssueResolutionFirst && (
                                <p className="text-[10px] text-rose-600 font-bold flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3" />
                                  اول رفع تیکت باز ({m.openTicketCount.toLocaleString("fa-IR")})
                                </p>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-3 font-mono">
                            <p className="font-bold text-amber-600 dark:text-amber-400">
                              {m.loyaltyPoints.toLocaleString("fa-IR")} امتیاز
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {(m.totalSpend / 10).toLocaleString("fa-IR")} ت
                            </p>
                          </td>

                          <td className="py-3 px-4 text-left">
                            <div className="flex items-center justify-end gap-1.5">
                              {!m.isEnrolled && (
                                <button
                                  type="button"
                                  onClick={() => enrollMutation.mutate(m.customerId)}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-bold hover:bg-emerald-600/20 cursor-pointer"
                                >
                                  عضویت در باشگاه
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setReactTarget(m);
                                  setReactPoints(clubSettings?.reactivationBonusPoints ?? 40);
                                  setReactSendSms(false);
                                }}
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/30 font-bold hover:bg-rose-500/20 cursor-pointer"
                              >
                                <Gift className="w-3.5 h-3.5" />
                                هدیه احیا
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ───────────────────────── تب ۱: رده‌های وفاداری ───────────────────────── */}
      {activeTab === "tiers" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {tiers.map((tier) => {
              const perksList = tier.perks ? tier.perks.split("\n").filter(Boolean) : [];
              return (
                <div
                  key={tier.id}
                  className="group relative bg-card border border-border/80 hover:border-amber-500/50 rounded-2xl p-5 shadow-xs flex flex-col justify-between transition-all hover:-translate-y-0.5"
                >
                  {/* Tier Accent Top Border */}
                  <div
                    className="absolute top-0 right-0 left-0 h-1.5 rounded-t-2xl"
                    style={{ backgroundColor: tier.color }}
                  />

                  <div>
                    <div className="flex items-center justify-between mt-1 mb-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3.5 h-3.5 rounded-full inline-block shadow-xs"
                          style={{ backgroundColor: tier.color }}
                        />
                        <h3 className="font-black text-lg text-foreground">{tier.name}</h3>
                      </div>
                      <span className="text-xs font-mono px-2 py-0.5 rounded bg-muted text-muted-foreground">
                        ترتیب {tier.sortOrder}
                      </span>
                    </div>

                    <div className="space-y-2.5 text-xs text-foreground bg-muted/40 p-3.5 rounded-xl border border-border/60 mb-4">
                      <div className="flex justify-between items-center">
                        <span className="text-muted-foreground">تخفیف خدمات برش و لبه:</span>
                        <span className="font-bold text-amber-600 dark:text-amber-400 text-sm">
                          {tier.discountPercent}٪
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-muted-foreground">ضریب امتیازدهی:</span>
                        <span className="font-bold text-blue-600 dark:text-blue-400">{tier.pointsMultiplier}x</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-muted-foreground">حداقل خرید ریالی:</span>
                        <span className="font-mono text-foreground">
                          {tier.minSpend > 0 ? `${(tier.minSpend / 10000000).toLocaleString("fa-IR")} م.تومان` : "بدون سقف"}
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-muted-foreground">حداقل متراژ ورق:</span>
                        <span className="font-mono text-foreground">
                          {tier.minAreaSqM > 0 ? `${tier.minAreaSqM.toLocaleString("fa-IR")} m²` : "بدون شرط"}
                        </span>
                      </div>
                    </div>

                    {/* Perks List */}
                    <div className="space-y-1.5 mb-4">
                      <p className="text-[11px] font-bold text-muted-foreground">مزایای اختصاصی:</p>
                      {perksList.length > 0 ? (
                        perksList.map((perk, idx) => (
                          <div key={idx} className="flex items-center gap-1.5 text-xs text-foreground">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>{perk}</span>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-muted-foreground">مزایای استاندارد سامانه</p>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={() => openEditTier(tier)}
                    className="w-full mt-2 flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-muted hover:bg-muted/80 text-foreground text-xs font-bold transition-all border border-border/80"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    ویرایش رده و ضرایب
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ───────────────────────── تب ۲: تنظیمات پیشرفته الگوریتم ───────────────────────── */}
      {activeTab === "settings" && localSettings && (
        <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-xs space-y-6">
          <div className="flex items-center justify-between border-b border-border/80 pb-4">
            <div>
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <Settings className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                تنظیمات موتور باشگاه و قواعد ارزیابی مشتریان
              </h2>
              <p className="text-xs text-muted-foreground mt-1">
                تعیین نحوه صعود مشتریان بین رده‌ها، ارزش ریالی امتیازات در کیف‌پول و بونوس‌های تشویقی تسویه به‌موقع
              </p>
            </div>
            <button
              onClick={() => saveSettingsMutation.mutate()}
              disabled={saveSettingsMutation.isPending}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-all disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saveSettingsMutation.isPending ? "در حال ذخیره..." : "ذخیره تغییرات"}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* مبنای ارزیابی رده‌ها */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                مبنای رده‌بندی و ارتقای مشتریان (Scoring Basis)
                <span className="text-amber-500">*</span>
              </label>
              <select
                value={localSettings.scoringBasis}
                onChange={(e) =>
                  setLocalSettings({ ...localSettings, scoringBasis: e.target.value as any })
                }
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-4 py-2.5 text-xs text-foreground focus:outline-none focus:border-primary"
              >
                <option value="COMBINED">
                  الگوریتم ترکیبی هوشمند کاردو (گردش مالی فاکتورها یا متراژ ورق و نوار PVC) - پیشنهادی
                </option>
                <option value="FINANCIAL">فقط مالی (مجموع مبالغ فاکتورهای پرداخت‌شده به ریال)</option>
                <option value="VOLUME">فقط حجمی (مجموع متراژ ورق‌های چوب و طول نوار PVC)</option>
              </select>
              <p className="text-[11px] text-muted-foreground">
                در حالت ترکیبی، هر کابینت‌کار با رسیدن به حد نصاب مالی یا متراژ کاری فوراً ارتقا می‌یابد.
              </p>
            </div>

            {/* ضریب امتیاز به ازای مبلغ خرید ریالی */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                امتیاز به ازای هر ریال خرید (Points Per Rial)
              </label>
              <input
                type="number"
                min="0"
                step="0.0001"
                value={localSettings.pointsPerRial}
                onChange={(e) =>
                  setLocalSettings({ ...localSettings, pointsPerRial: Number(e.target.value) })
                }
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-4 py-2.5 text-xs text-foreground focus:outline-none focus:border-primary font-mono"
              />
              <p className="text-[11px] text-muted-foreground">
                مثال: ۰.۰۰۰۱ یعنی به ازای هر ۱۰,۰۰۰ ریال خرید، ۱ امتیاز اعطا می‌شود.
              </p>
            </div>

            {/* ارزش هر امتیاز در کیف‌پول */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                ارزش ریالی هر امتیاز در کیف‌پول (Point to Rial Rate)
              </label>
              <div className="relative">
                <input
                  type="number"
                  value={localSettings.pointToRialRate}
                  onChange={(e) =>
                    setLocalSettings({ ...localSettings, pointToRialRate: Number(e.target.value) })
                  }
                  className="w-full bg-muted/40 border border-border/80 rounded-xl px-4 py-2.5 text-xs text-foreground focus:outline-none focus:border-primary font-mono"
                />
                <span className="absolute left-3 top-2.5 text-xs text-muted-foreground">ریال</span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                مثال: هر ۱ امتیاز = ۱,۰۰۰ ریال (اعتبار خرید در فاکتورهای بعدی)
              </p>
            </div>

            {/* امتیاز به ازای هر ورق چوب */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                امتیاز وفاداری به ازای هر ورق MDF مصرف‌شده
              </label>
              <input
                type="number"
                value={localSettings.pointsPerSheet}
                onChange={(e) =>
                  setLocalSettings({ ...localSettings, pointsPerSheet: Number(e.target.value) })
                }
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-4 py-2.5 text-xs text-foreground focus:outline-none focus:border-primary font-mono"
              />
              <p className="text-[11px] text-muted-foreground">
                به ازای هر ورق استاندارد که در خط تولید برش می‌خورد.
              </p>
            </div>

            {/* سقف کسر تخفیف از فاکتور */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                حداکثر سقف تخفیف از کیف‌پول در فاکتور (درصد)
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="5"
                  max="100"
                  value={localSettings.maxDiscountPercent}
                  onChange={(e) =>
                    setLocalSettings({
                      ...localSettings,
                      maxDiscountPercent: Number(e.target.value),
                    })
                  }
                  className="w-full bg-muted/40 border border-border/80 rounded-xl px-4 py-2.5 text-xs text-foreground focus:outline-none focus:border-primary font-mono"
                />
                <span className="absolute left-3 top-2.5 text-xs text-muted-foreground">درصد</span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                جلوگیری از پرداخت بیش از حد فاکتور با اعتبار (پیش‌فرض ۳۰٪)
              </p>
            </div>

            {/* پاداش تسویه به‌موقع */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                امتیاز پاداش تسویه قبل از سررسید چک‌ها
              </label>
              <input
                type="number"
                value={localSettings.onTimePaymentBonus}
                onChange={(e) =>
                  setLocalSettings({
                    ...localSettings,
                    onTimePaymentBonus: Number(e.target.value),
                  })
                }
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-4 py-2.5 text-xs text-foreground focus:outline-none focus:border-primary font-mono"
              />
              <p className="text-[11px] text-muted-foreground">
                تشویق مشتریان خوش‌حساب با اضافه کردن امتیاز بونوس در زمان پاس شدن چک.
              </p>
            </div>

            {/* پاداش معرفی مشتری جدید */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                امتیاز بونوس معرفی همکار یا مشتری جدید
              </label>
              <input
                type="number"
                value={localSettings.referralPoints}
                onChange={(e) =>
                  setLocalSettings({
                    ...localSettings,
                    referralPoints: Number(e.target.value),
                  })
                }
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-4 py-2.5 text-xs text-foreground focus:outline-none focus:border-primary font-mono"
              />
              <p className="text-[11px] text-muted-foreground">
                امتیاز مستقیم به معرف پس از ثبت اولین فاکتور توسط مشتری معرفی‌شده.
              </p>
            </div>

            {/* ── بخش اتوماسیون پس از نصب و آستانه‌های رکود ── */}
            <div className="md:col-span-2 border-t border-border/80 pt-4 mt-2">
              <h3 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2">
                <Flame className="w-4 h-4 text-rose-500" />
                قوانین عضویت خودکار پس از نصب و اولویت مشتریان راکد
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <label className="flex items-center gap-2 text-xs font-bold p-3 rounded-xl bg-muted/40 border border-border/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={localSettings.autoEnrollAfterInstall ?? true}
                    onChange={(e) =>
                      setLocalSettings({ ...localSettings, autoEnrollAfterInstall: e.target.checked })
                    }
                  />
                  عضویت خودکار در باشگاه پس از اتمام نصب
                </label>

                <label className="flex items-center gap-2 text-xs font-bold p-3 rounded-xl bg-muted/40 border border-border/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={localSettings.sendAutoClubSms ?? false}
                    onChange={(e) =>
                      setLocalSettings({ ...localSettings, sendAutoClubSms: e.target.checked })
                    }
                  />
                  ارسال پیامک خودکار خوش‌آمدگویی باشگاه
                </label>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground block">
                    تاخیر نظرسنجی پس از نصب (ساعت)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={localSettings.postInstallFollowUpDelayHours ?? 48}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        postInstallFollowUpDelayHours: Number(e.target.value),
                      })
                    }
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground block">
                    امتیاز تکمیل نصب و عضویت
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={localSettings.installCompletionBonus ?? 30}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        installCompletionBonus: Number(e.target.value),
                      })
                    }
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground block">
                    امتیاز هدیه نظرسنجی رضایت
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={localSettings.surveyBonusPoints ?? 15}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        surveyBonusPoints: Number(e.target.value),
                      })
                    }
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground block">
                    امتیاز پیش‌فرض هدیه احیای راکدها
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={localSettings.reactivationBonusPoints ?? 40}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        reactivationBonusPoints: Number(e.target.value),
                      })
                    }
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground block">
                    هشدار بی‌خبری همکار/عمده (روز)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={localSettings.dormantWarningDaysWholesale ?? 45}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        dormantWarningDaysWholesale: Number(e.target.value),
                      })
                    }
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground block">
                    رکود بحرانی همکار/عمده (روز)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={localSettings.dormantCriticalDaysWholesale ?? 90}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        dormantCriticalDaysWholesale: Number(e.target.value),
                      })
                    }
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground block">
                    دوره تنفس پس از تماس (روز)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={localSettings.reactivationCooldownDays ?? 30}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        reactivationCooldownDays: Number(e.target.value),
                      })
                    }
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground block">
                    هشدار بی‌خبری مصرف‌کننده/خرده (روز)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={localSettings.dormantWarningDaysRetail ?? 90}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        dormantWarningDaysRetail: Number(e.target.value),
                      })
                    }
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground block">
                    رکود بحرانی مصرف‌کننده/خرده (روز)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={localSettings.dormantCriticalDaysRetail ?? 180}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        dormantCriticalDaysRetail: Number(e.target.value),
                      })
                    }
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ───────────────────────── تب ۳: کیف‌پول و سوابق مشتریان ───────────────────────── */}
      {activeTab === "wallet" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* لیست انتخاب مشتری */}
          <div className="bg-card border border-border/80 rounded-2xl p-5 shadow-xs space-y-4">
            <h3 className="font-bold text-foreground text-sm flex items-center gap-2">
              <Users className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              انتخاب مشتری کاردو
            </h3>
            <div className="relative">
              <Search className="w-4 h-4 absolute right-3 top-2.5 text-muted-foreground" />
              <input
                type="text"
                placeholder="جستجوی نام یا تلفن مشتری..."
                value={searchCustomerQuery}
                onChange={(e) => setSearchCustomerQuery(e.target.value)}
                className="w-full bg-muted/40 border border-border/80 rounded-xl pr-9 pl-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
              />
            </div>

            <div className="max-h-[460px] overflow-y-auto space-y-1.5 pr-1">
              {customers.map((cust: Customer) => {
                const isSelected = cust.id === selectedCustomerId;
                const phone = cust.phones && cust.phones[0] ? cust.phones[0].phone : "بدون شماره";
                return (
                  <button
                    key={cust.id}
                    onClick={() => setSelectedCustomerId(cust.id)}
                    className={`w-full text-right p-3 rounded-xl border transition-all flex items-center justify-between ${
                      isSelected
                        ? "bg-primary/10 border-primary/40 text-primary"
                        : "bg-muted/30 border-border/80 text-foreground hover:bg-muted/60"
                    }`}
                  >
                    <div>
                      <p className="font-bold text-xs">{cust.fullName || cust.firstName}</p>
                      <p className="text-[11px] text-muted-foreground font-mono mt-0.5">{phone}</p>
                    </div>
                    {isSelected && <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* اطلاعات کارت وفاداری و عملیات شارژ */}
          <div className="lg:col-span-2 space-y-6">
            {customerProfile ? (
              <>
                {/* کارت شکیل عضویت وفاداری مشتری */}
                <div
                  className="relative rounded-2xl p-6 overflow-hidden shadow-xs border bg-card text-foreground"
                  style={{
                    borderColor: customerProfile.loyaltyTier ? `${customerProfile.loyaltyTier.color}66` : undefined,
                  }}
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="text-[11px] font-bold tracking-wider uppercase px-2.5 py-0.5 rounded-full bg-muted text-foreground border border-border/80">
                        کارت وفاداری کاردو VIP
                      </span>
                      <h2 className="text-xl font-black mt-2 text-foreground">
                        {customerProfile.customerName}
                      </h2>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        شناسه پرونده: <span className="font-mono">{customerProfile.customerId.slice(0, 8)}</span>
                      </p>
                    </div>

                    <div className="text-left">
                      <div className="flex items-center gap-1.5 justify-end">
                        <Crown className="w-5 h-5 text-amber-500" />
                        <span className="font-black text-lg text-foreground">
                          {customerProfile.loyaltyTier ? customerProfile.loyaltyTier.name : "مشتری عادی"}
                        </span>
                      </div>
                      {customerProfile.loyaltyTier && (
                        <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold mt-1">
                          تخفیف ویژه: {customerProfile.loyaltyTier.discountPercent}٪ خدمات
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-6 border-t border-border/80">
                    <div>
                      <p className="text-[11px] text-muted-foreground">امتیاز تجمیعی</p>
                      <p className="text-lg font-black text-amber-600 dark:text-amber-400 mt-0.5 font-mono">
                        {customerProfile.loyaltyPoints.toLocaleString("fa-IR")}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">موجودی کیف‌پول</p>
                      <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-0.5 font-mono">
                        {customerProfile.walletBalanceRials.toLocaleString("fa-IR")} <span className="text-xs">ریال</span>
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">ورق مصرف‌شده</p>
                      <p className="text-lg font-black text-foreground mt-0.5 font-mono">
                        {customerProfile.totalAreaPurchased.toLocaleString("fa-IR")} <span className="text-xs">m²</span>
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">نوار PVC چسبانده</p>
                      <p className="text-lg font-black text-foreground mt-0.5 font-mono">
                        {customerProfile.totalPvcPurchased.toLocaleString("fa-IR")} <span className="text-xs">متر</span>
                      </p>
                    </div>
                  </div>
                </div>

                {/* فرم تعدیل و بونوس دستی امتیاز */}
                <div className="bg-card border border-border/80 rounded-2xl p-5 shadow-xs space-y-4">
                  <h3 className="font-bold text-foreground text-sm flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-500" />
                    شارژ دستی امتیاز و بونوس وفاداری
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">میزان تغییر امتیاز (مثبت یا منفی):</label>
                      <input
                        type="number"
                        value={pointsDelta}
                        onChange={(e) => setPointsDelta(Number(e.target.value))}
                        className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-xs text-foreground font-mono focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-xs text-muted-foreground block mb-1">علت و شرح سند:</label>
                      <input
                        type="text"
                        value={pointsReason}
                        onChange={(e) => setPointsReason(e.target.value)}
                        placeholder="تسویه زودهنگام فاکتور یا معرفی مشتری جدید"
                        className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-xs text-foreground focus:outline-none focus:border-primary"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      onClick={() => adjustPointsMutation.mutate()}
                      disabled={adjustPointsMutation.isPending}
                      className="flex items-center gap-2 px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold text-xs transition-all disabled:opacity-50"
                    >
                      <Save className="w-4 h-4" />
                      {adjustPointsMutation.isPending ? "در حال ثبت..." : "ثبت تراکنش کیف‌پول"}
                    </button>
                  </div>
                </div>

                {/* تاریخچه تراکنش‌های کیف‌پول */}
                <div className="bg-card border border-border/80 rounded-2xl p-5 shadow-xs space-y-3">
                  <h3 className="font-bold text-foreground text-sm flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    ریزتراکنش‌های کیف‌پول و سوابق امتیاز
                  </h3>

                  <div className="space-y-2">
                    {customerProfile.transactions.length > 0 ? (
                      customerProfile.transactions.map((tx) => (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between p-3 rounded-xl bg-muted/30 border border-border/70 text-xs"
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                                tx.points >= 0
                                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                                  : "bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20"
                              }`}
                            >
                              {tx.points >= 0 ? (
                                <ArrowUpRight className="w-4 h-4" />
                              ) : (
                                <ArrowDownRight className="w-4 h-4" />
                              )}
                            </div>
                            <div>
                              <p className="font-bold text-foreground">{tx.notes || tx.type}</p>
                              <p className="text-[11px] text-muted-foreground mt-0.5">
                                {new Date(tx.createdAt).toLocaleDateString("fa-IR")}
                              </p>
                            </div>
                          </div>

                          <div className="text-left font-mono">
                            <p
                              className={`font-black text-sm ${
                                tx.points >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {tx.points > 0 ? `+${tx.points}` : tx.points} امتیاز
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {(tx.amountRials || 0).toLocaleString("fa-IR")} ریال
                            </p>
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-muted-foreground py-4 text-center">
                        هنوز تراکنشی برای این مشتری ثبت نشده است.
                      </p>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="text-center py-16 bg-card border border-border/80 rounded-2xl text-muted-foreground">
                مشتری مورد نظر را از ستون کناری انتخاب کنید.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ───────────────────────── مدال تعریف / ویرایش رده وفاداری ───────────────────────── */}
      {tierDialogOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl p-6 sm:p-8 w-[96vw] max-w-4xl max-h-[92vh] overflow-y-auto shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-border/80 pb-3">
              <h3 className="font-bold text-base sm:text-lg text-foreground flex items-center gap-2">
                <Crown className="w-5 h-5 text-amber-500" />
                {editingTier ? `ویرایش رده وفاداری «${editingTier.name}»` : "تعریف رده وفاداری جدید"}
              </h3>
              <button
                onClick={() => setTierDialogOpen(false)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border hover:bg-muted text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-foreground block mb-1 font-bold">نام رده:</label>
                  <input
                    type="text"
                    value={tierForm.name}
                    onChange={(e) => setTierForm({ ...tierForm, name: e.target.value })}
                    placeholder="طلایی یا VIP"
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="text-foreground block mb-1 font-bold">ترتیب سطح (Sort Order):</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={tierForm.sortOrder}
                    onChange={(e) => setTierForm({ ...tierForm, sortOrder: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground font-mono focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-foreground block mb-1 font-bold">درصد تخفیف خدمات:</label>
                  <input
                    type="number"
                    value={tierForm.discountPercent}
                    onChange={(e) => setTierForm({ ...tierForm, discountPercent: Number(e.target.value) })}
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground font-mono focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="text-foreground block mb-1 font-bold">ضریب امتیازدهی:</label>
                  <input
                    type="number"
                    step="0.1"
                    value={tierForm.pointsMultiplier}
                    onChange={(e) => setTierForm({ ...tierForm, pointsMultiplier: Number(e.target.value) })}
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground font-mono focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-foreground block mb-1 font-bold">حداقل خرید ریالی:</label>
                  <input
                    type="number"
                    value={tierForm.minSpend}
                    onChange={(e) => setTierForm({ ...tierForm, minSpend: Number(e.target.value) })}
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground font-mono focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="text-foreground block mb-1 font-bold">حداقل متراژ ورق (m²):</label>
                  <input
                    type="number"
                    value={tierForm.minAreaSqM}
                    onChange={(e) => setTierForm({ ...tierForm, minAreaSqM: Number(e.target.value) })}
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground font-mono focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div>
                <label className="text-foreground block mb-1 font-bold">رنگ نمادین رده (Hex):</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={tierForm.color}
                    onChange={(e) => setTierForm({ ...tierForm, color: e.target.value })}
                    className="w-10 h-8 rounded-lg cursor-pointer bg-muted border border-border"
                  />
                  <input
                    type="text"
                    value={tierForm.color}
                    onChange={(e) => setTierForm({ ...tierForm, color: e.target.value })}
                    className="flex-1 bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground font-mono focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div>
                <label className="text-foreground block mb-1 font-bold">مزایای اختصاصی (هر خط یک مورد):</label>
                <textarea
                  rows={4}
                  value={tierForm.perksString}
                  onChange={(e) => setTierForm({ ...tierForm, perksString: e.target.value })}
                  placeholder="مثال: اولویت نوبت برش CNC&#10;طراحی سه‌بعدی رایگان&#10;گارانتی ۲۴ ماهه"
                  className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-border/80">
              <button
                onClick={() => setTierDialogOpen(false)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border bg-muted hover:bg-muted/80 text-foreground text-xs font-bold transition-colors"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </button>
              <button
                onClick={() => saveTierMutation.mutate()}
                disabled={saveTierMutation.isPending || !tierForm.name}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 text-xs font-bold disabled:opacity-50"
              >
                {saveTierMutation.isPending ? "در حال ذخیره..." : "ثبت و تأیید رده"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ───────────────────────── مدال هدیه احیای مشتری راکد ───────────────────────── */}
      {reactTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <h3 className="font-bold text-base text-foreground flex items-center gap-2">
              <Gift className="w-5 h-5 text-rose-500" />
              اعطای هدیه بازگشت به «{reactTarget.fullName}»
            </h3>
            <p className="text-xs text-muted-foreground">
              {reactTarget.daysSinceLastActivity.toLocaleString("fa-IR")} روز بدون سفارش جدید — با ثبت هدیه، امتیاز به کیف‌پول اضافه شده و مشتری وارد دوره تنفس پیگیری می‌شود.
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold block mb-1">امتیاز هدیه احیا:</label>
                <input
                  type="number"
                  min={1}
                  value={reactPoints}
                  onChange={(e) => setReactPoints(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full bg-muted/40 border border-border rounded-xl px-3 py-2 font-mono font-bold"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">توضیح سند باشگاه:</label>
                <input
                  type="text"
                  value={reactNotes}
                  onChange={(e) => setReactNotes(e.target.value)}
                  className="w-full bg-muted/40 border border-border rounded-xl px-3 py-2"
                />
              </div>
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={reactSendSms}
                  onChange={(e) => setReactSendSms(e.target.checked)}
                />
                ارسال پیامک دعوت به بازگشت و اعلام امتیاز هدیه
              </label>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/80">
              <button
                type="button"
                onClick={() => setReactTarget(null)}
                className="px-4 py-2 rounded-xl border border-border text-xs font-bold"
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={reactivationBonusMutation.isPending}
                onClick={() => reactivationBonusMutation.mutate()}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
              >
                {reactivationBonusMutation.isPending ? "در حال ثبت..." : "واریز هدیه احیا"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
