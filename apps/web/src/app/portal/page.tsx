"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Crown,
  Award,
  Wallet,
  Calculator,
  FileText,
  ShieldCheck,
  LogOut,
  Sparkles,
  Scissors,
  CheckCircle2,
  Clock,
  Layers,
  ArrowRight,
  TrendingUp,
  AlertCircle,
  Plus,
  Trash2,
  ExternalLink,
  MessageSquare,
  Send,
  Boxes,
  HelpCircle,
  Star,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  getPortalDashboard,
  getPortalStatement,
  estimatePortalCutting,
  getPortalTickets,
  createPortalTicket,
  replyPortalTicket,
  submitPortalOrderSatisfaction,
  clearPortalToken,
  getPortalToken,
} from "@/lib/api";
import type {
  ClientPortalDashboard,
  CuttingEstimateResult,
  CustomerTicketRow,
} from "@/lib/types";

interface CuttingPartRow {
  length: number;
  width: number;
  quantity: number;
  pvcEdgesCount: number;
}

export default function ClientPortalDashboardPage() {
  const router = useRouter();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = React.useState<"overview" | "estimator" | "statement" | "warranty">("overview");

  // Authentication check
  React.useEffect(() => {
    const token = getPortalToken();
    if (!token) {
      router.push("/portal/login");
    }
  }, [router]);

  // Dashboard Query
  const {
    data: dashboard,
    isLoading: isLoadingDashboard,
    error: dashboardError,
  } = useQuery({
    queryKey: ["portal-dashboard"],
    queryFn: getPortalDashboard,
    retry: 1,
  });

  // Statement Query
  const {
    data: statement,
    isLoading: isStatementLoading,
    isError: isStatementError,
    refetch: refetchStatement,
  } = useQuery({
    queryKey: ["portal-statement"],
    queryFn: getPortalStatement,
    enabled: activeTab === "statement",
  });

  // Tickets Query
  const {
    data: tickets = [],
    isLoading: isTicketsLoading,
    isError: isTicketsError,
    refetch: refetchTickets,
  } = useQuery({
    queryKey: ["portal-tickets"],
    queryFn: getPortalTickets,
    enabled: activeTab === "warranty",
  });

  // Cutting Estimator State
  const [parts, setParts] = React.useState<CuttingPartRow[]>([
    { length: 720, width: 300, quantity: 4, pvcEdgesCount: 4 }, // بدنه
    { length: 864, width: 300, quantity: 2, pvcEdgesCount: 1 }, // کف و طاق
    { length: 716, width: 446, quantity: 2, pvcEdgesCount: 4 }, // درب‌ها
  ]);

  const [sheetPrice, setSheetPrice] = React.useState<number | undefined>(undefined);
  const [cutPrice, setCutPrice] = React.useState<number | undefined>(undefined);
  const [pvcPrice, setPvcPrice] = React.useState<number | undefined>(undefined);

  const [estimateResult, setEstimateResult] = React.useState<CuttingEstimateResult | null>(null);

  // Estimator Mutation
  const estimateMutation = useMutation({
    mutationFn: async () => {
      return estimatePortalCutting({
        parts,
        sheetPriceRials: sheetPrice,
        cutPricePerSheet: cutPrice,
        pvcPricePerMeter: pvcPrice,
      });
    },
    onSuccess: (data) => {
      setEstimateResult(data);
      toast({
        title: "محاسبه متراژ و هزینه با موفقیت انجام شد",
        description: `تخمین ورق: ${data.estimatedSheets} ورق | تخفیف رده وفاداری شما اعمال گردید.`,
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در برآورد",
        description: err.message,
      });
    },
  });



  // New Ticket State
  const [newTicketModalOpen, setNewTicketModalOpen] = React.useState(false);
  const [ticketSubject, setTicketSubject] = React.useState("");
  const [ticketMessage, setTicketMessage] = React.useState("");
  const [ticketWarranty, setTicketWarranty] = React.useState(true);
  const [replyDrafts, setReplyDrafts] = React.useState<Record<string, string>>({});
  const [ratingOrderId, setRatingOrderId] = React.useState<string | null>(null);
  const [ratingScore, setRatingScore] = React.useState<number>(5);
  const [ratingComment, setRatingComment] = React.useState<string>("");

  const submitSatisfactionMutation = useMutation({
    mutationFn: () => {
      if (!ratingOrderId) throw new Error("سفارش انتخاب نشده");
      return submitPortalOrderSatisfaction(ratingOrderId, {
        satisfactionScore: ratingScore,
        feedbackComment: ratingComment.trim() || undefined,
        dissatisfactionReason:
          ratingScore <= 3 ? ratingComment.trim() || "نیاز به بررسی پس از نصب" : undefined,
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["portal-dashboard"] });
      setRatingOrderId(null);
      setRatingComment("");
      toast({
        title: res.ticketCreated
          ? "بازخورد ثبت و تیکت پیگیری فوری ایجاد شد"
          : "با تشکر! امتیاز رضایت شما ثبت شد",
        description: res.ticketCreated
          ? `تیکت #${res.ticketNumber} برای پیگیری تیم فنی ثبت گردید.`
          : res.pointsAwarded > 0
            ? `${res.pointsAwarded.toLocaleString("fa-IR")} امتیاز هدیه به کیف‌پول باشگاه شما اضافه شد.`
            : undefined,
      });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا در ثبت نظر", description: err?.message });
    },
  });

  const createTicketMutation = useMutation({
    mutationFn: async () => {
      return createPortalTicket({
        subject: ticketSubject,
        message: ticketMessage,
        warrantyCovered: ticketWarranty,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["portal-tickets"] });
      setNewTicketModalOpen(false);
      setTicketSubject("");
      setTicketMessage("");
      toast({
        title: "درخواست شما با موفقیت ثبت شد",
        description: "کارشناس فنی کارگاه در اسرع وقت پاسخ شما را ثبت خواهد کرد.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در ثبت درخواست",
        description: err.message,
      });
    },
  });

  const replyMutation = useMutation({
    mutationFn: ({ ticketId, message }: { ticketId: string; message: string }) =>
      replyPortalTicket(ticketId, { message }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["portal-tickets"] });
      setReplyDrafts((prev) => ({ ...prev, [variables.ticketId]: "" }));
      toast({
        title: "پاسخ شما ثبت شد",
        description: "کارشناس پشتیبانی به‌زودی پیگیری می‌کند.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در ارسال پاسخ",
        description: err.message,
      });
    },
  });

  const handleLogout = () => {
    clearPortalToken();
    router.push("/portal/login");
  };

  const addPartRow = () => {
    setParts([...parts, { length: 600, width: 400, quantity: 1, pvcEdgesCount: 4 }]);
  };

  const removePartRow = (index: number) => {
    setParts(parts.filter((_, i) => i !== index));
  };

  const updatePartRow = (index: number, field: keyof CuttingPartRow, value: number) => {
    const updated = [...parts];
    updated[index] = { ...updated[index], [field]: value };
    setParts(updated);
  };

  if (isLoadingDashboard) {
    return (
      <div className="min-h-screen bg-stone-950 text-white flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-zinc-400">در حال بارگذاری پرتال مشتری...</p>
        </div>
      </div>
    );
  }

  if (dashboardError || !dashboard) {
    return (
      <div className="min-h-screen bg-stone-950 text-white flex flex-col items-center justify-center p-4">
        <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-8 max-w-md text-center space-y-4">
          <AlertCircle className="w-12 h-12 text-rose-500 mx-auto" />
          <h2 className="text-lg font-bold text-white">خطا در احراز هویت یا دسترسی</h2>
          <p className="text-xs text-zinc-400">نشست شما منقضی شده است. لطفاً دوباره وارد شوید.</p>
          <button
            onClick={handleLogout}
            className="w-full py-2.5 rounded-xl bg-amber-500 text-stone-950 font-bold text-xs"
          >
            ورود مجدد
          </button>
        </div>
      </div>
    );
  }

  const { customer, recentOrders, walletTransactions, activeOrdersCount, openTicketsCount } = dashboard;
  const loyaltyTier = customer.loyaltyTier;

  return (
    <div className="min-h-screen bg-stone-950 text-white pb-12" dir="rtl">
      {/* ───────────────────────── هدر ناوبری پرتال ───────────────────────── */}
      <header className="border-b border-zinc-800 bg-zinc-900/60 backdrop-blur-xl sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-white text-base">کاردو OS</span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300">
                  پرتال همکاران و مشتریان
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                خوش‌آمدید، <strong className="text-zinc-200">{customer.name}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {loyaltyTier && (
              <div
                className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold"
                style={{
                  backgroundColor: `${loyaltyTier.color}15`,
                  borderColor: `${loyaltyTier.color}40`,
                  color: loyaltyTier.color,
                }}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>عضو رده {loyaltyTier.name}</span>
                <span className="bg-black/30 px-1.5 py-0.5 rounded text-[10px]">
                  {loyaltyTier.discountPercent}٪ تخفیف
                </span>
              </div>
            )}

            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs transition-all border border-zinc-700"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </div>

        {/* منوی تب‌های پرتال */}
        <div className="max-w-7xl mx-auto px-6 flex gap-2 overflow-x-auto pb-2 pt-1 border-t border-zinc-800/60">
          <button
            onClick={() => setActiveTab("overview")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              activeTab === "overview"
                ? "bg-amber-500 text-stone-950 shadow-md"
                : "text-zinc-400 hover:text-white hover:bg-zinc-800"
            }`}
          >
            <Crown className="w-4 h-4" />
            پیشخوان و وضعیت عضویت
          </button>

          <button
            onClick={() => setActiveTab("estimator")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              activeTab === "estimator"
                ? "bg-amber-500 text-stone-950 shadow-md"
                : "text-zinc-400 hover:text-white hover:bg-zinc-800"
            }`}
          >
            <Calculator className="w-4 h-4" />
            استعلام آنلاین برش و محاسبه ورق (B2B)
          </button>

          <button
            onClick={() => setActiveTab("statement")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              activeTab === "statement"
                ? "bg-amber-500 text-stone-950 shadow-md"
                : "text-zinc-400 hover:text-white hover:bg-zinc-800"
            }`}
          >
            <FileText className="w-4 h-4" />
            صورت‌حساب مالی و وضعیت چک‌ها
          </button>

          <button
            onClick={() => setActiveTab("warranty")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              activeTab === "warranty"
                ? "bg-amber-500 text-stone-950 shadow-md"
                : "text-zinc-400 hover:text-white hover:bg-zinc-800"
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            گارانتی دیجیتال ۲۴ ماهه و تیکت‌ها ({openTicketsCount})
          </button>
        </div>
      </header>

      {/* ───────────────────────── بدنه اصلی صفحه ───────────────────────── */}
      <main className="max-w-7xl mx-auto px-6 pt-6 space-y-6">
        {/* ──────── TAB 1: پیشخوان و وضعیت عضویت ──────── */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            {!!dashboard.upcomingAppointments?.length && (
              <section className="rounded-2xl border bg-card p-5">
                <h2 className="font-bold">قرارهای پیش رو (به وقت تهران)</h2>
                {dashboard.upcomingAppointments.map(item => (
                  <div key={item.id} className="flex flex-wrap justify-between gap-2 border-b py-3 last:border-0">
                    <span>{item.type.title}</span>
                    <time dateTime={item.startTime}>
                      {new Date(item.startTime).toLocaleString("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "full", timeStyle: "short" })}
                      {" تا "}{new Date(item.endTime).toLocaleTimeString("fa-IR", { timeZone: "Asia/Tehran", timeStyle: "short" })}
                    </time>
                  </div>
                ))}
              </section>
            )}
            {/* ردیف کارت عضویت VIP و خلاصه مالی */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* کارت دیجیتال وفاداری مشتری */}
              <div
                className="lg:col-span-2 relative rounded-3xl p-7 text-white overflow-hidden shadow-2xl border"
                style={{
                  background: loyaltyTier
                    ? `linear-gradient(135deg, ${loyaltyTier.color}25 0%, #1c1917 100%)`
                    : "linear-gradient(135deg, #292524 0%, #0c0a09 100%)",
                  borderColor: loyaltyTier ? `${loyaltyTier.color}66` : "#44403c",
                }}
              >
                <div className="absolute top-0 left-0 w-64 h-64 bg-white/5 rounded-full blur-3xl pointer-events-none" />

                <div className="flex justify-between items-start relative z-10">
                  <div>
                    <span className="text-[10px] font-black tracking-widest uppercase px-2.5 py-1 rounded-full bg-white/10 text-zinc-300 border border-white/10">
                      KARDO CLUB DIGITAL CARD
                    </span>
                    <h2 className="text-2xl font-black mt-3 text-white">
                      {customer.name}
                    </h2>
                    <p className="text-xs text-zinc-400 mt-1">
                      شماره پرونده: <span className="font-mono text-zinc-300">{customer.id.slice(0, 8)}</span>
                      {customer.clubStatus && customer.clubStatus !== "NOT_ENROLLED" && (
                        <span className="mr-2 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300 border border-emerald-500/30">
                          عضو رسمی باشگاه کاردو
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="text-left relative z-10">
                    <div className="flex items-center gap-2 justify-end">
                      <Crown className="w-6 h-6 text-amber-400" />
                      <span className="font-black text-xl text-amber-300">
                        {loyaltyTier ? loyaltyTier.name : "مشتری عادی"}
                      </span>
                    </div>
                    {loyaltyTier && (
                      <p className="text-xs text-emerald-400 font-bold mt-1">
                        {loyaltyTier.discountPercent}٪ تخفیف ویژه در کلیه خدمات
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-8 pt-6 border-t border-white/10 relative z-10">
                  <div>
                    <p className="text-[11px] text-zinc-400">امتیاز تجمیعی کاردو</p>
                    <p className="text-xl font-black text-amber-300 mt-0.5 font-mono">
                      {customer.loyaltyPoints.toLocaleString("fa-IR")}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-zinc-400">اعتبار ریالی کیف‌پول</p>
                    <p className="text-xl font-black text-emerald-400 mt-0.5 font-mono">
                      {(customer.walletBalanceRials || 0).toLocaleString("fa-IR")}{" "}
                      <span className="text-xs font-normal">ریال</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-zinc-400">سقف اعتبار نسیه</p>
                    <p className="text-xl font-black text-blue-300 mt-0.5 font-mono">
                      {(customer.creditLimit / 10000000).toLocaleString("fa-IR")}{" "}
                      <span className="text-xs font-normal">م.ت</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-zinc-400">مهلت تسویه حساب</p>
                    <p className="text-xl font-black text-purple-300 mt-0.5 font-mono">
                      {customer.creditDays || 0} <span className="text-xs font-normal">روز</span>
                    </p>
                  </div>
                </div>
              </div>

              {/* مانده حساب و چک‌های صیادی */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-xl flex flex-col justify-between">
                <div>
                  <h3 className="font-bold text-white text-sm flex items-center gap-2 mb-4">
                    <Wallet className="w-4 h-4 text-emerald-400" />
                    خلاصه وضعیت مالی کارفرما
                  </h3>

                  <div className="space-y-4">
                    <div className="p-4 rounded-2xl bg-zinc-800/40 border border-zinc-800">
                      <p className="text-xs text-zinc-400">مانده حساب فعلی:</p>
                      <p
                        className={`text-2xl font-black mt-1 font-mono ${
                          customer.currentBalance > 0
                            ? "text-rose-400"
                            : customer.currentBalance < 0
                            ? "text-emerald-400"
                            : "text-zinc-200"
                        }`}
                      >
                        {customer.currentBalance > 0
                          ? `${customer.currentBalance.toLocaleString("fa-IR")} ریال بدهکار`
                          : customer.currentBalance < 0
                          ? `${Math.abs(customer.currentBalance).toLocaleString("fa-IR")} ریال بستانکار`
                          : "تسویه کامل (صفر)"}
                      </p>
                    </div>

                    <div className="flex justify-between items-center text-xs text-zinc-300 pt-2">
                      <span className="text-zinc-400">سفارشات در دست ساخت:</span>
                      <span className="font-bold text-amber-400">{activeOrdersCount} سفارش فعال</span>
                    </div>

                    <div className="flex justify-between items-center text-xs text-zinc-300">
                      <span className="text-zinc-400">تیکت‌های خدمات و گارانتی:</span>
                      <span className="font-bold text-blue-400">{openTicketsCount} تیکت</span>
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => setActiveTab("statement")}
                  className="w-full mt-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold transition-all border border-zinc-700 flex items-center justify-center gap-2"
                >
                  <FileText className="w-3.5 h-3.5" />
                  مشاهده ریز صورت‌حساب و فاکتورها
                </button>
              </div>
            </div>

            {/* سفارشات اخیر و رهگیری آنلاین */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-white text-base flex items-center gap-2">
                  <Boxes className="w-5 h-5 text-amber-400" />
                  سفارشات تولید و وضعیت پیشرفت خط کارگاه
                </h3>
                <span className="text-xs text-zinc-400">
                  مانیتورینگ لحظه‌ای مراحل برش، پی‌وی‌سی، CNC، رنگ، مونتاژ و نصب
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {recentOrders.map((order) => (
                  <div
                    key={order.id}
                    className="p-5 rounded-2xl bg-zinc-800/40 border border-zinc-800 space-y-3 hover:border-amber-500/40 transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-zinc-400">#{order.code}</span>
                      <span className="text-xs font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
                        {order.currentStage}
                      </span>
                    </div>

                    <h4 className="font-bold text-sm text-white line-clamp-1">
                      {order.projectTitle || "سفارش ساخت MDF"}
                    </h4>

                    {/* Progress Bar */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-zinc-400">
                        <span>پیشرفت تولید:</span>
                        <span className="font-mono text-zinc-200">{order.progressPercent}٪</span>
                      </div>
                      <div className="w-full bg-zinc-700 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-gradient-to-r from-amber-500 to-emerald-400 h-full rounded-full transition-all"
                          style={{ width: `${order.progressPercent}%` }}
                        />
                      </div>
                    </div>

                    {order.trackingToken && (
                      <a
                        href={`/track/${order.trackingToken}`}
                        target="_blank"
                        rel="noreferrer"
                        className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-bold transition-all border border-amber-500/30"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        مشاهده مدل سه‌بعدی و سیر زنده
                      </a>
                    )}

                    {(order.currentStage === "INSTALLED" || order.status === "COMPLETED") && (
                      order.satisfaction?.status === "COMPLETED" ? (
                        <div className="flex items-center justify-between text-[11px] rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 text-emerald-300">
                          <span>امتیاز رضایت ثبت‌شده:</span>
                          <span className="font-bold flex items-center gap-1">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                            {(order.satisfaction.satisfactionScore || 5).toLocaleString("fa-IR")} / ۵
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setRatingOrderId(order.id);
                            setRatingScore(5);
                            setRatingComment("");
                          }}
                          className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-bold transition-all border border-emerald-500/30 cursor-pointer"
                        >
                          <Star className="w-3.5 h-3.5" />
                          ثبت امتیاز رضایت پس از نصب (دریافت امتیاز باشگاه)
                        </button>
                      )
                    )}
                  </div>
                ))}
              </div>
            </div>

            {ratingOrderId && (
              <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 w-full max-w-md space-y-4">
                  <h3 className="font-bold text-base text-white flex items-center gap-2">
                    <Star className="w-5 h-5 text-amber-400 fill-amber-400" />
                    ثبت رضایت از پروژه و نصب
                  </h3>
                  <div className="flex items-center justify-center gap-2 py-2" dir="ltr">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRatingScore(star)}
                        className="p-1 cursor-pointer"
                      >
                        <Star
                          className={`w-7 h-7 ${
                            star <= ratingScore ? "fill-amber-400 text-amber-400" : "text-zinc-600"
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={3}
                    value={ratingComment}
                    onChange={(e) => setRatingComment(e.target.value)}
                    placeholder="توضیحات یا پیشنهاد شما..."
                    className="w-full bg-zinc-800 border border-zinc-700 rounded-xl p-3 text-xs text-white"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setRatingOrderId(null)}
                      className="px-4 py-2 rounded-xl border border-zinc-700 text-xs text-zinc-300"
                    >
                      انصراف
                    </button>
                    <button
                      type="button"
                      disabled={submitSatisfactionMutation.isPending}
                      onClick={() => submitSatisfactionMutation.mutate()}
                      className="px-4 py-2 rounded-xl bg-amber-500 text-stone-950 text-xs font-bold"
                    >
                      {submitSatisfactionMutation.isPending ? "در حال ثبت..." : "ثبت امتیاز"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* سوابق تراکنش‌های کیف‌پول */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-xl space-y-4">
              <h3 className="font-bold text-white text-sm flex items-center gap-2">
                <Wallet className="w-4 h-4 text-emerald-400" />
                سوابق کش‌بک و شارژ کیف‌پول
              </h3>

              <div className="space-y-2">
                {walletTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between p-3.5 rounded-2xl bg-zinc-800/30 border border-zinc-800 text-xs"
                  >
                    <div>
                      <p className="font-bold text-zinc-200">{tx.notes || tx.type}</p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        {new Date(tx.createdAt).toLocaleDateString("fa-IR")}
                      </p>
                    </div>

                    <div className="text-left font-mono">
                      <p className="font-bold text-emerald-400">
                        +{tx.points} امتیاز وفاداری
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        {(tx.amountRials || 0).toLocaleString("fa-IR")} ریال اعتبار
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ──────── TAB 2: ماشین‌حساب هوشمند برش و متراژ MDF (B2B) ──────── */}
        {activeTab === "estimator" && (
          <div className="space-y-6">
            <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-xl space-y-6">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-zinc-800 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <Scissors className="w-5 h-5 text-amber-400" />
                    ماشین‌حساب هوشمند و تخمین‌گر ورق و نوار PVC (ویژه همکاران B2B)
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    ابعاد قطعات یونیت‌های خود را وارد کنید؛ تعداد ورق با احتساب پرت بهینه و هزینه کل با کسر تخفیف رده وفاداری شما آنی محاسبه می‌شود.
                  </p>
                </div>

                <button
                  onClick={() => estimateMutation.mutate()}
                  disabled={estimateMutation.isPending || [sheetPrice, cutPrice, pvcPrice].some(value => value == null || value < 0)}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-black text-xs shadow-lg shadow-amber-500/20 disabled:opacity-50"
                >
                  <Calculator className="w-4 h-4" />
                  {estimateMutation.isPending ? "در حال محاسبه..." : "محاسبه مجدد هزینه و ورق"}
                </button>
              </div>

              {/* نرخ‌های پایه خدمات */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-zinc-800/30 p-4 rounded-2xl border border-zinc-800 text-xs">
                <div>
                  <label className="text-zinc-400 block mb-1">قیمت هر ورق خام MDF:</label>
                  <input
                    type="number"
                    min="0" placeholder="تعیین نشده" value={sheetPrice ?? ""}
                    onChange={(e) => setSheetPrice(e.target.value === "" ? undefined : Number(e.target.value))}
                    className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-1.5 text-white font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="text-zinc-400 block mb-1">دستمزد برش CNC هر ورق:</label>
                  <input
                    type="number"
                    min="0" placeholder="تعیین نشده" value={cutPrice ?? ""}
                    onChange={(e) => setCutPrice(e.target.value === "" ? undefined : Number(e.target.value))}
                    className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-1.5 text-white font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="text-zinc-400 block mb-1">دستمزد نوار PVC هر متر:</label>
                  <input
                    type="number"
                    min="0" placeholder="تعیین نشده" value={pvcPrice ?? ""}
                    onChange={(e) => setPvcPrice(e.target.value === "" ? undefined : Number(e.target.value))}
                    className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-1.5 text-white font-mono text-xs"
                  />
                </div>
              </div>

              {/* جدول قطعات */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-xs text-zinc-300">لیست قطعات و ابعاد (میلی‌متر):</h4>
                  <button
                    onClick={addPartRow}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold border border-zinc-700"
                  >
                    <Plus className="w-3.5 h-3.5 text-amber-400" />
                    افزودن ردیف قطعه
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-right">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-400">
                        <th className="py-2.5 pr-3">طول (mm)</th>
                        <th className="py-2.5">عرض (mm)</th>
                        <th className="py-2.5">تعداد</th>
                        <th className="py-2.5">تعداد اضلاع PVC</th>
                        <th className="py-2.5 text-center">عملیات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60 font-mono">
                      {parts.map((p, idx) => (
                        <tr key={idx} className="hover:bg-zinc-800/30">
                          <td className="py-2 pr-3">
                            <input
                              type="number"
                              value={p.length}
                              onChange={(e) => updatePartRow(idx, "length", Number(e.target.value))}
                              className="w-24 bg-zinc-800 border border-zinc-700 rounded-lg px-2 py-1 text-white text-xs"
                            />
                          </td>
                          <td className="py-2">
                            <input
                              type="number"
                              value={p.width}
                              onChange={(e) => updatePartRow(idx, "width", Number(e.target.value))}
                              className="w-24 bg-zinc-800 border border-zinc-700 rounded-lg px-2 py-1 text-white text-xs"
                            />
                          </td>
                          <td className="py-2">
                            <input
                              type="number"
                              value={p.quantity}
                              onChange={(e) => updatePartRow(idx, "quantity", Number(e.target.value))}
                              className="w-16 bg-zinc-800 border border-zinc-700 rounded-lg px-2 py-1 text-white text-xs"
                            />
                          </td>
                          <td className="py-2">
                            <select
                              value={p.pvcEdgesCount}
                              onChange={(e) => updatePartRow(idx, "pvcEdgesCount", Number(e.target.value))}
                              className="bg-zinc-800 border border-zinc-700 rounded-lg px-2 py-1 text-white text-xs font-sans"
                            >
                              <option value={0}>بدون نوار</option>
                              <option value={1}>۱ ضلع</option>
                              <option value={2}>۲ ضلع</option>
                              <option value={3}>۳ ضلع</option>
                              <option value={4}>۴ ضلع کامل</option>
                            </select>
                          </td>
                          <td className="py-2 text-center">
                            <button
                              onClick={() => removePartRow(idx)}
                              className="p-1 text-rose-400 hover:text-rose-300"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* جعبه نتیجه آنالیز و قیمت تمام‌شده */}
              {estimateResult && (
                <div className="bg-gradient-to-br from-amber-950/30 to-zinc-900 border border-amber-500/30 rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-amber-500/20 pb-3">
                    <h4 className="font-bold text-sm text-amber-300 flex items-center gap-2">
                      <Sparkles className="w-4 h-4" />
                      نتیجه آنالیز و برآورد پیش‌فاکتور برش
                    </h4>
                    {estimateResult.costs.customerTierDiscountPercent > 0 && (
                      <span className="text-xs bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2.5 py-0.5 rounded-full font-bold">
                        تخفیف وفاداری {estimateResult.costs.customerTierDiscountPercent}٪ اعمال شد
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-mono">
                    <div className="bg-zinc-900/80 p-3.5 rounded-xl border border-zinc-800">
                      <span className="text-zinc-400 font-sans block text-[11px]">کل تعداد قطعات:</span>
                      <span className="text-base font-black text-white mt-1 block">
                        {estimateResult.totalParts} قطعه
                      </span>
                    </div>

                    <div className="bg-zinc-900/80 p-3.5 rounded-xl border border-zinc-800">
                      <span className="text-zinc-400 font-sans block text-[11px]">مساحت خالص یونیت‌ها:</span>
                      <span className="text-base font-black text-white mt-1 block">
                        {estimateResult.totalAreaSqM} m²
                      </span>
                    </div>

                    <div className="bg-zinc-900/80 p-3.5 rounded-xl border border-zinc-800">
                      <span className="text-zinc-400 font-sans block text-[11px]">ورق تخمینی (2800x1220):</span>
                      <span className="text-base font-black text-amber-400 mt-1 block">
                        {estimateResult.estimatedSheets} ورق
                      </span>
                    </div>

                    <div className="bg-zinc-900/80 p-3.5 rounded-xl border border-zinc-800">
                      <span className="text-zinc-400 font-sans block text-[11px]">طول کل نوار PVC:</span>
                      <span className="text-base font-black text-blue-400 mt-1 block">
                        {estimateResult.totalPvcMeters} متر
                      </span>
                    </div>
                  </div>

                  {/* خلاصه ریالی */}
                  <div className="bg-zinc-900/90 p-4 rounded-xl border border-zinc-800 space-y-2 text-xs">
                    <div className="flex justify-between text-zinc-300">
                      <span>هزینه ورق خام:</span>
                      <span className="font-mono">{estimateResult.costs.rawMaterialCost.toLocaleString("fa-IR")} ریال</span>
                    </div>
                    <div className="flex justify-between text-zinc-300">
                      <span>هزینه خدمات (برش + نوار PVC):</span>
                      <span className="font-mono">{estimateResult.costs.baseServicesCost.toLocaleString("fa-IR")} ریال</span>
                    </div>
                    {estimateResult.costs.loyaltyDiscountAmount > 0 && (
                      <div className="flex justify-between text-emerald-400 font-bold">
                        <span>تخفیف وفاداری رده {loyaltyTier?.name}:</span>
                        <span className="font-mono">-{estimateResult.costs.loyaltyDiscountAmount.toLocaleString("fa-IR")} ریال</span>
                      </div>
                    )}
                    <div className="flex justify-between text-base font-black text-amber-300 pt-2 border-t border-zinc-800">
                      <span>جمع کل برآورد سفارش:</span>
                      <span className="font-mono">{estimateResult.costs.totalEstimate.toLocaleString("fa-IR")} ریال</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ──────── TAB 3: صورت‌حساب مالی و چک‌ها ──────── */}
        {activeTab === "statement" && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-xl space-y-6">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <FileText className="w-5 h-5 text-amber-400" />
              صورت‌حساب مالی، چک‌های صیادی و فاکتورها
            </h2>

            {statement ? (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-2xl bg-zinc-800/40 border border-zinc-800">
                    <p className="text-xs text-zinc-400">جمع کل فاکتورها:</p>
                    <p className="text-xl font-black text-white mt-1 font-mono">
                      {(statement.totalPurchases || 0).toLocaleString("fa-IR")} ریال
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl bg-zinc-800/40 border border-zinc-800">
                    <p className="text-xs text-zinc-400">جمع پرداختی‌ها (نقد و چک پاس شده):</p>
                    <p className="text-xl font-black text-emerald-400 mt-1 font-mono">
                      {(statement.totalPayments || 0).toLocaleString("fa-IR")} ریال
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl bg-zinc-800/40 border border-zinc-800">
                    <p className="text-xs text-zinc-400">چک‌های صیادی در جریان وصول:</p>
                    <p className="text-xl font-black text-amber-400 mt-1 font-mono">
                      {statement.pendingChequesCount || 0} فقره چک
                    </p>
                  </div>
                </div>

                {/* چک‌های صیادی */}
                <div className="space-y-3">
                  <h4 className="font-bold text-xs text-zinc-300">چک‌های صیادی ثبت‌شده در خزانه‌داری:</h4>
                  <div className="space-y-2">
                    {statement.pendingCheques && statement.pendingCheques.length > 0 ? (
                      statement.pendingCheques.map((ch: any) => (
                        <div
                          key={ch.id}
                          className="flex items-center justify-between p-3.5 rounded-xl bg-zinc-800/30 border border-zinc-800 text-xs"
                        >
                          <div>
                            <span className="font-bold text-zinc-200">چک {ch.bankName || "بانک ثبت‌نشده"}</span>
                            <span className="text-zinc-500 font-mono text-[11px] mr-2">شماره: {ch.number}</span>
                            {ch.sayadId && (
                              <span className="text-zinc-400 font-mono text-[10px] block mt-0.5">
                                صیاد: {ch.sayadId}
                              </span>
                            )}
                          </div>
                          <div className="text-left font-mono">
                            <span className="font-black text-white block">{(ch.amount || 0).toLocaleString("fa-IR")} ریال</span>
                            <span className="text-[10px] text-amber-400 font-sans">
                              سررسید: {new Date(ch.dueDate).toLocaleDateString("fa-IR")}
                            </span>
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-zinc-500 py-2">چک سررسید‌نشده‌ای ثبت نیست.</p>
                    )}
                  </div>
                </div>

                {/* فاکتورهای فروش اخیر */}
                {statement.invoices && statement.invoices.length > 0 && (
                  <div className="space-y-3 pt-3 border-t border-zinc-800">
                    <h4 className="font-bold text-xs text-zinc-300">فاکتورهای فروش اخیر:</h4>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-right">
                        <thead>
                          <tr className="border-b border-zinc-800 text-zinc-400">
                            <th className="py-2">شماره فاکتور</th>
                            <th className="py-2">تاریخ ثبت</th>
                            <th className="py-2">مبلغ کل (ریال)</th>
                            <th className="py-2">پرداختی</th>
                            <th className="py-2">مانده بدهی</th>
                            <th className="py-2">وضعیت</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/60 font-mono">
                          {statement.invoices.map((inv: any) => (
                            <tr key={inv.id} className="hover:bg-zinc-800/30">
                              <td className="py-2.5 font-bold text-zinc-200">#{inv.number}</td>
                              <td className="py-2.5 text-zinc-400 font-sans">{new Date(inv.createdAt).toLocaleDateString("fa-IR")}</td>
                              <td className="py-2.5 font-bold text-white">{inv.total?.toLocaleString("fa-IR")}</td>
                              <td className="py-2.5 text-emerald-400">{inv.paidAmount?.toLocaleString("fa-IR")}</td>
                              <td className="py-2.5 text-rose-400">{inv.dueAmount?.toLocaleString("fa-IR")}</td>
                              <td className="py-2.5 font-sans">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  inv.status === 'PAID' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                                }`}>
                                  {inv.status === 'PAID' ? 'تسویه‌شده' : 'نسیه / مدت‌دار'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            ) : isStatementError ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-xs text-rose-400">خطا در دریافت گردش حساب از سرور.</p>
                <button
                  type="button"
                  onClick={() => void refetchStatement()}
                  className="text-xs underline text-emerald-400"
                >
                  تلاش مجدد
                </button>
              </div>
            ) : isStatementLoading ? (
              <p className="text-xs text-zinc-400 py-8 text-center">در حال دریافت گردش حساب...</p>
            ) : (
              <p className="text-xs text-zinc-400 py-8 text-center">گردش حسابی ثبت نشده است.</p>
            )}
          </div>
        )}

        {/* ──────── TAB 4: گارانتی دیجیتال ۲۴ ماهه و تیکت‌ها ──────── */}
        {activeTab === "warranty" && (
          <div className="space-y-6">
            <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-xl space-y-6">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-emerald-400" />
                    خدمات پس از فروش، ریگلاژ یراق‌آلات و گارانتی دیجیتال ۲۴ ماهه
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    کلیه پروژه‌های ساخته شده در کاردو مشمول ۲۴ ماه ضمانت سلامت یراق، ریل و لولا و لبه‌های PVC می‌باشند.
                  </p>
                </div>

                <button
                  onClick={() => setNewTicketModalOpen(true)}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-stone-950 font-black text-xs shadow-lg shadow-emerald-500/20"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  ثبت تیکت خدمات یا ریگلاژ
                </button>
              </div>

              {/* لیست تیکت‌ها */}
              <div className="space-y-3">
                {isTicketsLoading && (
                  <p className="text-xs text-zinc-400 py-4 text-center">در حال بارگذاری تیکت‌ها...</p>
                )}
                {isTicketsError && (
                  <div className="py-4 text-center space-y-2">
                    <p className="text-xs text-rose-400">خطا در دریافت تیکت‌ها.</p>
                    <button
                      type="button"
                      onClick={() => void refetchTickets()}
                      className="text-xs underline text-emerald-400"
                    >
                      تلاش مجدد
                    </button>
                  </div>
                )}
                {!isTicketsLoading && !isTicketsError && tickets.length === 0 && (
                  <p className="text-xs text-zinc-400 py-4 text-center">هنوز تیکتی ثبت نشده است.</p>
                )}
                {tickets.map((t) => (
                  <div
                    key={t.id}
                    className="p-5 rounded-2xl bg-zinc-800/40 border border-zinc-800 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-zinc-400">#{t.ticketNumber}</span>
                        <h4 className="font-bold text-sm text-white">{t.subject}</h4>
                      </div>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                          t.status === "OPEN"
                            ? "bg-amber-500/20 text-amber-300"
                            : t.status === "IN_PROGRESS"
                            ? "bg-blue-500/20 text-blue-300"
                            : t.status === "WAITING_CUSTOMER"
                            ? "bg-fuchsia-500/20 text-fuchsia-300"
                            : "bg-emerald-500/20 text-emerald-300"
                        }`}
                      >
                        {t.status === "OPEN"
                          ? "در انتظار پاسخ"
                          : t.status === "IN_PROGRESS"
                          ? "کارشناس در حال پیگیری"
                          : t.status === "WAITING_CUSTOMER"
                          ? "در انتظار پاسخ شما"
                          : "پایان‌یافته"}
                      </span>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-zinc-800">
                      {t.messages.map((m) => (
                        <div
                          key={m.id}
                          className={`p-3 rounded-xl text-xs space-y-1 ${
                            m.senderType === "STAFF"
                              ? "bg-blue-600/10 border border-blue-500/30 text-blue-100 mr-4"
                              : "bg-zinc-800/80 border border-zinc-700 text-zinc-200 ml-4"
                          }`}
                        >
                          <div className="flex justify-between text-[10px] text-zinc-400">
                            <span className="font-bold">{m.senderName}</span>
                            <span>{new Date(m.createdAt).toLocaleDateString("fa-IR")}</span>
                          </div>
                          <p>{m.message}</p>
                        </div>
                      ))}
                    </div>

                    {t.status !== "CLOSED" && (
                      <div className="pt-2 border-t border-zinc-800 space-y-2">
                        <textarea
                          value={replyDrafts[t.id] ?? ""}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                          }
                          rows={2}
                          placeholder="پاسخ یا توضیح تکمیلی خود را بنویسید..."
                          className="w-full bg-zinc-800 border border-zinc-700 rounded-2xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500 resize-none"
                        />
                        <div className="flex justify-end">
                          <button
                            onClick={() =>
                              replyMutation.mutate({
                                ticketId: t.id,
                                message: (replyDrafts[t.id] ?? "").trim(),
                              })
                            }
                            disabled={
                              replyMutation.isPending ||
                              !(replyDrafts[t.id] ?? "").trim()
                            }
                            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-40 disabled:cursor-not-allowed text-stone-950 text-xs font-bold"
                          >
                            <Send className="w-3.5 h-3.5 stroke-[2.5]" />
                            ارسال پاسخ
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                {tickets.length === 0 && (
                  <p className="text-xs text-zinc-500 py-8 text-center">
                    شما در حال حاضر تیکت باز یا درخواست سرویسی ندارید.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ───────────────────────── مدال ثبت تیکت جدید مشتری ───────────────────────── */}
      {newTicketModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-lg shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                ثبت درخواست سرویس یا خدمات پس از فروش
              </h3>
              <button
                onClick={() => setNewTicketModalOpen(false)}
                className="text-zinc-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="text-zinc-300 block mb-1 font-bold">موضوع درخواست:</label>
                <input
                  type="text"
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  placeholder="ریگلاژ درب‌ها، ریل آرام‌بند یا تعویض لولا"
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-2xl px-4 py-2.5 text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="warrantyCheck"
                  checked={ticketWarranty}
                  onChange={(e) => setTicketWarranty(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-500 bg-zinc-800 border-zinc-700"
                />
                <label htmlFor="warrantyCheck" className="text-zinc-200 font-bold cursor-pointer">
                  استفاده از گارانتی دیجیتال ۲۴ ماهه پروژه
                </label>
              </div>

              <div>
                <label className="text-zinc-300 block mb-1 font-bold">توضیحات و شرح مشکل:</label>
                <textarea
                  rows={4}
                  value={ticketMessage}
                  onChange={(e) => setTicketMessage(e.target.value)}
                  placeholder="لطفاً شرح کامل را بنویسید تا تیم اعزام یا تکنسین هماهنگ شود..."
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-2xl px-4 py-2.5 text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
              <button
                onClick={() => setNewTicketModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold"
              >
                انصراف
              </button>
              <button
                onClick={() => createTicketMutation.mutate()}
                disabled={createTicketMutation.isPending || !ticketSubject.trim() || !ticketMessage.trim()}
                className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-stone-950 text-xs font-bold disabled:opacity-50"
              >
                {createTicketMutation.isPending ? "در حال ثبت..." : "ارسال درخواست به کارگاه"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
