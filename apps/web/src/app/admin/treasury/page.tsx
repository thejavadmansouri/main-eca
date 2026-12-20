"use client";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  CreditCard,
  Eye,
  ExternalLink,
  FileText,
  Filter,
  History,
  Landmark,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  User,
  Wallet,
  ArrowRight,
  Pencil,
} from "lucide-react";
import { toast } from "sonner";
import { useKardoDesignMode } from "@/components/design-preview/use-kardo-design-mode";
import { ErrorState } from "@/components/states";
import {
  TreasuryAccountDetailDrawer,
  TreasuryAccountEditDialog,
} from "./_components/treasury-account-drawer";

import {
  bounceSayadCheque,
  clearSayadCheque,
  createTreasuryAccount,
  depositSayadCheque,
  endorseSayadCheque,
  getChequeAnalytics,
  getSayadCheques,
  getSuppliers,
  getTreasuryAccounts,
  getTreasuryPaymentRules,
  getTreasuryTransactions,
  registerSayadCheque,
  returnSayadCheque,
  searchCustomers,
  transferTreasuryFunds,
  updateChequeSayadStatus,
  updateTreasuryPaymentRules,
} from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { toDisplay, unitLabel } from "@/lib/currency";
import { faDate, faToEn, money, toFa } from "@/lib/format";
import { MoneyInput } from "@/components/money-input";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/lib/auth-store";
import type {
  ChequeAnalytics,
  Customer,
  SayadChequeRow,
  Supplier,
  TreasuryAccountRow,
  TreasuryTransactionRow,
} from "@/lib/types";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TableExportMenu } from "@/components/table-export-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { JalaliDateInput } from "@/components/jalali-date-input";

const CHEQUE_STATUS_MAP: Record<string, { label: string; variant: "default" | "secondary" | "outline" | "destructive"; color: string }> = {
  IN_HAND: { label: "نزد صندوق (در دست)", variant: "outline", color: "text-amber-600 bg-amber-500/10 border-amber-500/20" },
  DEPOSITED: { label: "در جریان وصول (بانک)", variant: "secondary", color: "text-blue-600 bg-blue-500/10 border-blue-500/20" },
  CASHED: { label: "وصول‌شده (نقدی)", variant: "default", color: "text-emerald-700 bg-emerald-500/10 border-emerald-500/20 font-bold" },
  BOUNCED: { label: "برگشت‌خورده (واخواست)", variant: "destructive", color: "text-red-700 bg-red-500/10 border-red-500/30 font-bold" },
  PASSED: { label: "خرج‌شده به غیر", variant: "secondary", color: "text-purple-700 bg-purple-500/10 border-purple-500/20" },
  RETURNED: { label: "مسترد به مشتری", variant: "outline", color: "text-muted-foreground bg-muted border-border" },
  CANCELLED: { label: "باطل‌شده", variant: "outline", color: "text-muted-foreground bg-muted border-border" },
};

const SAYAD_STATUS_MAP: Record<string, { label: string; color: string }> = {
  UNREGISTERED: { label: "ثبت‌نشده در صیاد", color: "text-slate-600 bg-slate-500/10 border-slate-500/20" },
  REGISTERED: { label: "ثبت‌شده (منتظر تایید)", color: "text-blue-600 bg-blue-500/10 border-blue-500/20" },
  CONFIRMED: { label: "تاییدشده در صیاد", color: "text-emerald-700 bg-emerald-500/10 border-emerald-500/20" },
  REJECTED: { label: "ردشده در صیاد", color: "text-rose-700 bg-rose-500/10 border-rose-500/20" },
};

const SAYAD_ID_RE = /^\d{16}$/;

export default function TreasuryPage() {
  const user = useAuthStore((s) => s.user);

  // همان سیاست گارد سمت API: ADMIN همیشه؛ بقیه با treasury:view/manage یا *.
  const canView = React.useMemo(() => {
    if (!user) return false;
    if (user.role === "ADMIN") return true;
    const perms = user.permissions ?? [];
    return (
      perms.includes("*") ||
      perms.includes("treasury:view") ||
      perms.includes("treasury:manage")
    );
  }, [user]);

  if (!canView) {
    return (
      <div className="flex flex-col gap-5 p-5 sm:p-6">
        <PageHeader
          title="خزانه‌داری و چک صیاد"
          description="مدیریت نقدینگی، حساب‌های بانکی، پوز و چرخه عمر چک‌های صیادی"
          icon={Wallet}
        />
        <Card className="p-6 text-sm leading-7 text-muted-foreground">
          برای مشاهدهٔ این بخش به مجوز «مشاهدهٔ خزانه» (treasury:view) نیاز دارید. برای
          دریافت دسترسی با مدیر ارشد سامانه تماس بگیرید.
        </Card>
      </div>
    );
  }

  const canManage = React.useMemo(() => {
    if (!user) return false;
    if (user.role === "ADMIN") return true;
    const perms = user.permissions ?? [];
    return perms.includes("*") || perms.includes("treasury:manage");
  }, [user]);

  return <TreasuryScreen canManage={canManage} />;
}

function TreasuryScreen({ canManage }: { canManage: boolean }) {
  const isProposed = useKardoDesignMode() === "proposed";
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = React.useState<"cheques" | "accounts" | "transfers">("cheques");
  const [chequeStatusFilter, setChequeStatusFilter] = React.useState<string>("ALL");
  const [chequeTypeFilter, setChequeTypeFilter] = React.useState<string>("ALL");
  const [sayadStatusFilter, setSayadStatusFilter] = React.useState<string>("ALL");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [chequeFromDate, setChequeFromDate] = React.useState("");
  const [chequeToDate, setChequeToDate] = React.useState("");
  const [detailAccountId, setDetailAccountId] = React.useState<string | null>(null);
  const [editAccountTarget, setEditAccountTarget] = React.useState<TreasuryAccountRow | null>(null);
  const [detailSayadIdInput, setDetailSayadIdInput] = React.useState("");

  // مدال‌ها
  const [isRegisterChequeOpen, setIsRegisterChequeOpen] = React.useState(false);
  const [isNewAccountOpen, setIsNewAccountOpen] = React.useState(false);
  const [isTransferOpen, setIsTransferOpen] = React.useState(false);

  // اکشن‌های روی چک منتخب
  const [selectedDetailCheque, setSelectedDetailCheque] = React.useState<SayadChequeRow | null>(null);
  const [selectedChequeForDeposit, setSelectedChequeForDeposit] = React.useState<SayadChequeRow | null>(null);
  const [selectedChequeForClear, setSelectedChequeForClear] = React.useState<SayadChequeRow | null>(null);
  const [selectedChequeForBounce, setSelectedChequeForBounce] = React.useState<SayadChequeRow | null>(null);
  const [selectedChequeForEndorse, setSelectedChequeForEndorse] = React.useState<SayadChequeRow | null>(null);

  // استیت‌های فرم‌های عملیاتی
  const [depositBankId, setDepositBankId] = React.useState("");
  const [clearAccountId, setClearAccountId] = React.useState("");
  const [bounceReason, setBounceReason] = React.useState("");
  const [endorseTargetName, setEndorseTargetName] = React.useState("");

  // فرم ثبت چک صیادی جدید
  const [newCheque, setNewCheque] = React.useState({
    number: "",
    sayadId: "",
    chequeType: "RECEIVABLE",
    amount: 0,
    bankName: "",
    branch: "",
    holderName: "",
    drawerNationalId: "",
    dueDate: new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString().split("T")[0],
    note: "",
    customerId: "",
    supplierId: "",
  });
  const [customerSearch, setCustomerSearch] = React.useState("");
  const [selectedCustomerName, setSelectedCustomerName] = React.useState("");
  const [endorseSupplierId, setEndorseSupplierId] = React.useState("");
  const [isRulesOpen, setIsRulesOpen] = React.useState(false);
  const [rulesForm, setRulesForm] = React.useState<{
    CASH: string;
    CARD: string;
  }>({ CASH: "", CARD: "" });

  // فرم ایجاد حساب بانکی/صندوق جدید
  const [newAccount, setNewAccount] = React.useState({
    name: "",
    type: "BANK",
    accountNumber: "",
    iban: "",
    bankName: "",
    branchName: "",
    balance: 0,
    posTerminalId: "",
    notes: "",
  });

  // فرم انتقال وجه بین‌حسابی
  const [transferData, setTransferData] = React.useState({
    sourceAccountId: "",
    targetAccountId: "",
    amount: 0,
    trackingCode: "",
    description: "",
  });

  // کوئری‌ها
  const {
    data: accounts = [],
    isLoading: isLoadingAccounts,
    isError: isErrorAccounts,
    error: accountsError,
    refetch: refetchAccounts,
  } = useQuery({
    queryKey: ["treasury-accounts"],
    queryFn: getTreasuryAccounts,
  });

  const {
    data: analytics,
    isLoading: isLoadingAnalytics,
    isError: isErrorAnalytics,
    error: analyticsError,
    refetch: refetchAnalytics,
  } = useQuery({
    queryKey: ["cheque-analytics"],
    queryFn: getChequeAnalytics,
  });

  const {
    data: cheques = [],
    isLoading: isLoadingCheques,
    isError: isErrorCheques,
    error: chequesError,
    refetch: refetchCheques,
  } = useQuery({
    queryKey: [
      "sayad-cheques",
      chequeStatusFilter,
      chequeTypeFilter,
      sayadStatusFilter,
      searchQuery,
      isProposed ? chequeFromDate : "",
      isProposed ? chequeToDate : "",
    ],
    queryFn: () =>
      getSayadCheques({
        status: chequeStatusFilter !== "ALL" && chequeStatusFilter !== "OVERDUE" ? chequeStatusFilter : undefined,
        chequeType: chequeTypeFilter !== "ALL" ? chequeTypeFilter : undefined,
        isOverdue: chequeStatusFilter === "OVERDUE" ? true : undefined,
        q: searchQuery || undefined,
        fromDate: isProposed && chequeFromDate ? chequeFromDate : undefined,
        toDate: isProposed && chequeToDate ? chequeToDate : undefined,
      }).then((rows) =>
        sayadStatusFilter === "ALL"
          ? rows
          : rows.filter((ch) => (ch.sayadStatus || "UNREGISTERED") === sayadStatusFilter),
      ),
  });

  const { data: transactions = [], refetch: refetchTransactions } = useQuery({
    queryKey: ["treasury-transactions"],
    queryFn: () => getTreasuryTransactions(30),
    enabled: activeTab === "transfers",
  });

  const { data: suppliers = [] } = useQuery<Supplier[]>({
    queryKey: ["suppliers-for-treasury"],
    queryFn: getSuppliers,
  });

  const { data: customerResults = [] } = useQuery<Customer[]>({
    queryKey: ["treasury-customer-search", customerSearch],
    queryFn: () => searchCustomers(customerSearch.trim(), 8),
    enabled: isRegisterChequeOpen && customerSearch.trim().length >= 2,
  });

  const { data: paymentRules = [] } = useQuery({
    queryKey: ["treasury-payment-rules"],
    queryFn: getTreasuryPaymentRules,
    enabled: isRulesOpen,
  });

  React.useEffect(() => {
    if (!isRulesOpen) return;
    const get = (method: string) =>
      paymentRules.find((r) => r.method === method)?.treasuryAccountId ?? "";
    setRulesForm({ CASH: get("CASH"), CARD: get("CARD") });
  }, [isRulesOpen, paymentRules]);

  // میوتیشن‌ها
  const registerChequeMutation = useMutation({
    mutationFn: registerSayadCheque,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sayad-cheques"] });
      queryClient.invalidateQueries({ queryKey: ["cheque-analytics"] });
      setIsRegisterChequeOpen(false);
      setNewCheque({
        number: "",
        sayadId: "",
        chequeType: "RECEIVABLE",
        amount: 10000000,
        bankName: "بانک ملت",
        branch: "",
        holderName: "",
        drawerNationalId: "",
        dueDate: new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString().split("T")[0],
        note: "",
        customerId: "",
        supplierId: "",
      });
      setCustomerSearch("");
      setSelectedCustomerName("");
      toast.success("چک صیادی با موفقیت در خزانه ثبت شد.");
    },
    onError: (e: unknown) =>
      toast.error(
        e instanceof ApiException
          ? e.message
          : e instanceof Error
            ? e.message
            : "ثبت چک صیادی ناموفق بود.",
      ),
  });

  const createAccountMutation = useMutation({
    mutationFn: createTreasuryAccount,
    onError: (error: Error) => toast.error(error.message || "ثبت حساب خزانه ناموفق بود."),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["treasury-accounts"] });
      setIsNewAccountOpen(false);
      toast.success("حساب خزانه‌داری با موفقیت تعریف شد.");
    },
  });

  const depositMutation = useMutation({
    mutationFn: ({ id, targetAccountId }: { id: string; targetAccountId: string }) =>
      depositSayadCheque(id, { targetAccountId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sayad-cheques"] });
      queryClient.invalidateQueries({ queryKey: ["cheque-analytics"] });
      setSelectedChequeForDeposit(null);
      toast.success("چک با موفقیت به بانک واگذار گردید.");
    },
    onError: (e: unknown) =>
      toast.error(
        e instanceof ApiException
          ? e.message
          : e instanceof Error
            ? e.message
            : "واگذاری چک به بانک ناموفق بود.",
      ),
  });

  const clearMutation = useMutation({
    mutationFn: ({ id, targetAccountId }: { id: string; targetAccountId?: string }) =>
      clearSayadCheque(id, { targetAccountId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sayad-cheques"] });
      queryClient.invalidateQueries({ queryKey: ["cheque-analytics"] });
      queryClient.invalidateQueries({ queryKey: ["treasury-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["treasury-transactions"] });
      setSelectedChequeForClear(null);
      setClearAccountId("");
      toast.success("چک با موفقیت وصول شد و مانده بانک به‌روزرسانی گردید.");
    },
    onError: (e: unknown) =>
      toast.error(
        e instanceof ApiException
          ? e.message
          : e instanceof Error
            ? e.message
            : "اعلام وصول چک ناموفق بود.",
      ),
  });

  const bounceMutation = useMutation({
    mutationFn: ({ id, bounceReason }: { id: string; bounceReason: string }) =>
      bounceSayadCheque(id, { bounceReason }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sayad-cheques"] });
      queryClient.invalidateQueries({ queryKey: ["cheque-analytics"] });
      setSelectedChequeForBounce(null);
      toast.error("وضعیت چک به برگشتی (واخواست) تغییر یافت.");
    },
    onError: (e: unknown) =>
      toast.error(
        e instanceof ApiException
          ? e.message
          : e instanceof Error
            ? e.message
            : "ثبت برگشت چک ناموفق بود.",
      ),
  });

  const endorseMutation = useMutation({
    mutationFn: ({
      id,
      endorsedTo,
      supplierId,
    }: {
      id: string;
      endorsedTo: string;
      supplierId?: string;
    }) => endorseSayadCheque(id, { endorsedTo, supplierId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sayad-cheques"] });
      queryClient.invalidateQueries({ queryKey: ["cheque-analytics"] });
      setSelectedChequeForEndorse(null);
      setEndorseSupplierId("");
      toast.success("چک با موفقیت به شخص ثالث / تأمین‌کننده خرج گردید.");
    },
    onError: (e: unknown) =>
      toast.error(
        e instanceof ApiException
          ? e.message
          : e instanceof Error
            ? e.message
            : "خرج کردن چک ناموفق بود.",
      ),
  });

  const returnMutation = useMutation({
    mutationFn: (id: string) => returnSayadCheque(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sayad-cheques"] });
      queryClient.invalidateQueries({ queryKey: ["cheque-analytics"] });
      toast.info("چک به صاحب حساب مسترد شد.");
    },
    onError: (e: unknown) =>
      toast.error(
        e instanceof ApiException
          ? e.message
          : e instanceof Error
            ? e.message
            : "استرداد چک ناموفق بود.",
      ),
  });

  React.useEffect(() => {
    setDetailSayadIdInput(selectedDetailCheque?.sayadId ?? "");
  }, [selectedDetailCheque]);

  const sayadStatusMutation = useMutation({
    mutationFn: ({ id, sayadStatus, sayadId }: { id: string; sayadStatus: string; sayadId?: string }) =>
      updateChequeSayadStatus(id, sayadStatus, sayadId),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["sayad-cheques"] });
      setSelectedDetailCheque((prev) =>
        prev && prev.id === updated.id
          ? { ...prev, sayadStatus: updated.sayadStatus, sayadId: updated.sayadId ?? prev.sayadId }
          : prev,
      );
      toast.success("وضعیت صیادی چک به‌روزرسانی شد.");
    },
    onError: (e: unknown) =>
      toast.error(
        e instanceof ApiException
          ? e.message
          : e instanceof Error
            ? e.message
            : "تغییر وضعیت صیادی ناموفق بود.",
      ),
  });

  const transferMutation = useMutation({
    mutationFn: transferTreasuryFunds,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["treasury-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["treasury-transactions"] });
      setIsTransferOpen(false);
      toast.success("انتقال وجه بین‌حسابی با موفقیت ثبت شد.");
    },
    onError: (err: any) => {
      toast.error(err.message || "خطا در انتقال وجه");
    },
  });

  const rulesMutation = useMutation({
    mutationFn: () =>
      updateTreasuryPaymentRules([
        { method: "CASH", treasuryAccountId: rulesForm.CASH || undefined },
        { method: "CARD", treasuryAccountId: rulesForm.CARD || undefined },
      ]),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["treasury-payment-rules"] });
      setIsRulesOpen(false);
      toast.success("نگاشت روش‌های پرداخت ذخیره شد.");
    },
    onError: (err: any) => {
      toast.error(err.message || "ذخیرهٔ نگاشت ناموفق بود");
    },
  });

  // محاسبات نقدینگی کل در خزانه
  const totalTreasuryBalance = accounts.reduce((acc, a) => acc + (a.isActive ? a.balance : 0), 0);

  const bankAccounts = accounts.filter((a) => a.type === "BANK");

  return (
    <div className="flex flex-col gap-5 p-5 sm:p-6 transition-all">
      <PageHeader
        title="خزانه‌داری و چک صیاد"
        description="مدیریت نقدینگی، حساب‌های بانکی، پوز و چرخه عمر چک‌های صیادی"
        actions={
          canManage ? (
            <div className="flex items-center gap-2">
              {activeTab === "cheques" && (
                <Button size="sm" onClick={() => setIsRegisterChequeOpen(true)} className="gap-2 text-xs h-8 shadow-xs">
                  <Plus className="size-3.5" />
                  ثبت چک صیادی جدید
                </Button>
              )}
              {activeTab === "accounts" && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setIsRulesOpen(true)}
                    className="gap-2 text-xs h-8"
                  >
                    <SlidersHorizontal className="size-3.5" />
                    نگاشت روش پرداخت
                  </Button>
                  <Button size="sm" onClick={() => setIsNewAccountOpen(true)} className="gap-2 text-xs h-8 shadow-xs">
                    <Plus className="size-3.5" />
                    افتتاح حساب / صندوق
                  </Button>
                </>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (accounts.length >= 2) {
                    setTransferData({
                      sourceAccountId: accounts[0].id,
                      targetAccountId: accounts[1].id,
                      amount: 0,
                      trackingCode: "",
                      description: "",
                    });
                    setIsTransferOpen(true);
                  } else {
                    toast.error("برای انتقال حداقل ۲ حساب یا صندوق نیاز است.");
                  }
                }}
                className="gap-2 text-xs h-8"
              >
                <ArrowLeftRight className="size-3.5" />
                انتقال وجه بین‌حسابی
              </Button>
            </div>
          ) : undefined
        }
      />

      {/* ۱. کارت‌های شاخص‌های کلیدی نقدینگی و چک‌های صیادی */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="flex flex-col justify-between p-4 bg-gradient-to-br from-card to-emerald-500/5 hover:border-emerald-500/40 hover:shadow-md transition-all duration-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground">کل نقدینگی خزانه (بانک + صندوق)</span>
            <div className="rounded-xl bg-emerald-500/10 p-2 text-emerald-600 ring-1 ring-emerald-500/20">
              <Landmark className="size-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-emerald-600 tracking-tight font-mono">
              {isLoadingAccounts || isErrorAccounts ? "—" : money(totalTreasuryBalance)}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {isLoadingAccounts || isErrorAccounts
                ? "وضعیت نقدینگی نامشخص"
                : `در ${toFa(accounts.length)} حساب بانکی و صندوق فعال`}
            </p>
          </div>
        </Card>

        <Card className="flex flex-col justify-between p-4 bg-gradient-to-br from-card to-amber-500/5 hover:border-amber-500/40 hover:shadow-md transition-all duration-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground">چک‌های نزد صندوق (در دست)</span>
            <div className="rounded-xl bg-amber-500/10 p-2 text-amber-600 ring-1 ring-amber-500/20">
              <CreditCard className="size-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-amber-600 tracking-tight font-mono">
              {isLoadingAnalytics || isErrorAnalytics || !analytics ? "—" : money(analytics.inHandAmount)}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {isLoadingAnalytics || isErrorAnalytics || !analytics
                ? "آمار چک‌ها در دسترس نیست"
                : `${toFa(analytics.inHandCount)} فقره چک آماده واگذاری`}
            </p>
          </div>
        </Card>

        <Card className="flex flex-col justify-between p-4 bg-gradient-to-br from-card to-blue-500/5 hover:border-blue-500/40 hover:shadow-md transition-all duration-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground">چک‌های در جریان وصول (بانک)</span>
            <div className="rounded-xl bg-blue-500/10 p-2 text-blue-600 ring-1 ring-blue-500/20">
              <Clock className="size-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-blue-600 tracking-tight font-mono">
              {isLoadingAnalytics || isErrorAnalytics || !analytics ? "—" : money(analytics.depositedAmount)}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {isLoadingAnalytics || isErrorAnalytics || !analytics
                ? "آمار چک‌ها در دسترس نیست"
                : `${toFa(analytics.depositedCount)} فقره چک سپرده‌شده`}
            </p>
          </div>
        </Card>

        <Card className="flex flex-col justify-between p-4 bg-gradient-to-br from-card to-red-500/5 hover:border-red-500/40 hover:shadow-md transition-all duration-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground">چک‌های برگشتی (واخواست)</span>
            <div className="rounded-xl bg-red-500/10 p-2 text-red-600 ring-1 ring-red-500/20">
              <AlertCircle className="size-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-red-600 tracking-tight font-mono">
              {isLoadingAnalytics || isErrorAnalytics || !analytics ? "—" : money(analytics.bouncedAmount)}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground flex items-center gap-1">
              <span className="text-red-600 font-bold">
                {isLoadingAnalytics || isErrorAnalytics || !analytics ? "—" : `${toFa(analytics.bouncedCount)} فقره`}
              </span>
              <span>نیازمند پیگیری و واخواست</span>
            </p>
          </div>
        </Card>
      </div>

      {/* ۲. تب‌بار سه‌گانه خزانه */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex items-center gap-1.5 rounded-lg bg-muted/70 p-1 border border-border/60">
          <button
            onClick={() => setActiveTab("cheques")}
            className={cn(
              "flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-bold transition-all duration-150 select-none whitespace-nowrap",
              activeTab === "cheques"
                ? "bg-background text-foreground shadow-xs ring-1 ring-border/50"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <CreditCard className="size-3.5 text-primary" />
            چک‌های صیادی
            <Badge variant="secondary" className="text-[10px] h-4.5 px-1.5 font-mono">{toFa(cheques.length)}</Badge>
          </button>

          <button
            onClick={() => setActiveTab("accounts")}
            className={cn(
              "flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-bold transition-all duration-150 select-none whitespace-nowrap",
              activeTab === "accounts"
                ? "bg-background text-foreground shadow-xs ring-1 ring-border/50"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Landmark className="size-3.5 text-emerald-600" />
            بانک و صندوق
            <Badge variant="secondary" className="text-[10px] h-4.5 px-1.5 font-mono">{toFa(accounts.length)}</Badge>
          </button>

          <button
            onClick={() => setActiveTab("transfers")}
            className={cn(
              "flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-bold transition-all duration-150 select-none whitespace-nowrap",
              activeTab === "transfers"
                ? "bg-background text-foreground shadow-xs ring-1 ring-border/50"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <History className="size-3.5 text-indigo-600" />
            تراکنش‌ها
          </button>
        </div>

        {/* فیلترهای سریع کارتابل چک */}
        {activeTab === "cheques" && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="size-3.5 absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
              <Input
                placeholder="جستجوی صیاد، شماره، نام..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-8 w-48 ps-8 text-xs bg-background"
              />
            </div>

            <select
              aria-label="نوع چک"
              value={chequeTypeFilter}
              onChange={(e) => setChequeTypeFilter(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2 text-[11px] font-semibold"
            >
              <option value="ALL">همه انواع (دریافتی/پرداختی)</option>
              <option value="RECEIVABLE">فقط دریافتی</option>
              <option value="PAYABLE">فقط پرداختی</option>
            </select>

            <select
              aria-label="وضعیت صیادی"
              value={sayadStatusFilter}
              onChange={(e) => setSayadStatusFilter(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2 text-[11px] font-semibold"
            >
              <option value="ALL">همه وضعیت‌های صیاد</option>
              {Object.entries(SAYAD_STATUS_MAP).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 bg-muted/60 p-0.5 rounded-md border text-xs">
              {[
                { id: "ALL", label: "همه" },
                { id: "IN_HAND", label: "نزد صندوق" },
                { id: "DEPOSITED", label: "واگذار" },
                { id: "OVERDUE", label: "سررسید گذشته" },
                { id: "CASHED", label: "وصول" },
                { id: "BOUNCED", label: "برگشتی" },
                { id: "PASSED", label: "خرج‌شده" },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setChequeStatusFilter(f.id)}
                  className={cn(
                    "px-2 py-1 rounded text-[11px] font-semibold transition-colors",
                    chequeStatusFilter === f.id
                      ? "bg-background text-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {isProposed && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-muted-foreground">سررسید از:</span>
                <div className="w-36">
                  <JalaliDateInput
                    value={chequeFromDate}
                    onChange={(v) => setChequeFromDate(v || "")}
                  />
                </div>
                <span className="text-muted-foreground">تا:</span>
                <div className="w-36">
                  <JalaliDateInput
                    value={chequeToDate}
                    onChange={(v) => setChequeToDate(v || "")}
                  />
                </div>
                {(chequeFromDate || chequeToDate) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setChequeFromDate("");
                      setChequeToDate("");
                    }}
                    className="h-7 px-2 text-[11px]"
                  >
                    حذف بازه
                  </Button>
                )}
              </div>
            )}

            <TableExportMenu
              filename="گزارش_چکهای_صیادی_کاردو"
              title="کارتابل چک‌های صیادی کاردو ERP"
              columns={[
                { header: "شماره چک", key: "number" },
                { header: "شناسه صیاد", key: "sayadId" },
                { header: "بانک و شعبه", key: "bankName" },
                { header: "طرف حساب", key: "customerName" },
                { header: `مبلغ (${unitLabel()})`, key: "amount" },
                { header: "سررسید", key: "dueDate" },
                { header: "وضعیت", key: "status" },
              ]}
              data={cheques.map((ch) => ({
                number: ch.number,
                sayadId: ch.sayadId || "بدون صیاد",
                bankName: `${ch.bankName} ${ch.branch || ""}`.trim(),
                customerName: ch.customerName,
                amount: toDisplay(ch.effectiveAmount),
                dueDate: faDate(ch.dueDate),
                status: CHEQUE_STATUS_MAP[ch.status]?.label || ch.status,
              }))}
            />
          </div>
        )}
      </div>

      {/* محتوای تب ۱: کارتابل چک‌های صیادی */}
      {activeTab === "cheques" && (
        <Card className="p-0 overflow-hidden border border-border shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-muted/60 text-muted-foreground font-semibold border-b border-border select-none">
                <tr>
                  <th className="py-2.5 px-3">چک و بانک</th>
                  <th className="py-2.5 px-3">طرف حساب و نوع</th>
                  <th className="py-2.5 px-3 font-mono">مبلغ ({unitLabel()})</th>
                  <th className="py-2.5 px-3 text-center">سررسید</th>
                  <th className="py-2.5 px-3 text-center">وضعیت صیادی</th>
                  <th className="py-2.5 px-3 text-center">وضعیت</th>
                  <th className="py-2.5 px-3 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-medium">
                {isLoadingCheques ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-muted-foreground">
                      در حال دریافت کارتابل چک‌های صیادی…
                    </td>
                  </tr>
                ) : isErrorCheques ? (
                  <tr>
                    <td colSpan={7} className="p-4">
                      <ErrorState
                        message="خطا در دریافت لیست چک‌ها از سرور"
                        error={chequesError}
                        onRetry={() => refetchCheques()}
                        className="py-6"
                      />
                    </td>
                  </tr>
                ) : cheques.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-muted-foreground">
                      هیچ چکی با این فیلترها در خزانه یافت نشد.
                    </td>
                  </tr>
                ) : (
                  cheques.map((ch) => {
                    const st = CHEQUE_STATUS_MAP[ch.status] || { label: ch.status, variant: "outline", color: "" };
                    // چک‌های آمده از فروش، دفتر و سندشان را فروش می‌نویسد؛ خرج/استرداد
                    // مستقیم از خزانه برای آن‌ها پشتیبانی نمی‌شود.
                    const isSalesCheque = !!(ch.paymentId || ch.receiptPaymentId);
                    const isOverdue =
                      ["IN_HAND", "DEPOSITED"].includes(ch.status) && new Date(ch.dueDate) < new Date();

                    return (
                      <tr key={ch.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[13px] font-bold text-foreground">
                              {ch.number}
                            </span>
                            <span className="text-xs text-muted-foreground truncate max-w-[130px]">
                              • {ch.bankName}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 mt-0.5" dir="ltr">
                            {ch.sayadId ? (
                              <>
                                <span className="font-mono text-[11px] text-muted-foreground bg-muted/60 px-1 rounded">
                                  {ch.sayadId}
                                </span>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-4.5 text-muted-foreground hover:text-foreground"
                                  onClick={() => {
                                    navigator.clipboard.writeText(ch.sayadId!);
                                    toast.success("شناسه صیاد کپی شد.");
                                  }}
                                  title="کپی شناسه صیادی"
                                >
                                  <Copy className="size-2.5" />
                                </Button>
                              </>
                            ) : (
                              <span className="text-muted-foreground text-[10px]">بدون شناسه صیاد</span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-foreground text-xs">{ch.customerName}</div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <Badge variant="outline" className="text-[9px] h-4 px-1">
                              {ch.chequeType === "RECEIVABLE" ? "دریافتی" : "پرداختی"}
                            </Badge>
                            {ch.drawerNationalId && (
                              <span className="text-muted-foreground text-[10px] font-mono" dir="ltr">
                                {ch.drawerNationalId}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-foreground text-xs">
                          {money(ch.effectiveAmount)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className={cn("font-mono text-xs", isOverdue ? "text-red-600 font-bold" : "text-foreground")}>
                            {faDate(ch.dueDate)}
                          </span>
                          {isOverdue && (
                            <Badge variant="destructive" className="text-[9px] block mx-auto mt-0.5 w-fit h-3.5 px-1">
                              سررسید گذشته
                            </Badge>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <select
                            aria-label={`وضعیت صیاد چک ${ch.number}`}
                            value={ch.sayadStatus || "UNREGISTERED"}
                            disabled={!canManage || sayadStatusMutation.isPending}
                            onChange={(e) =>
                              sayadStatusMutation.mutate({
                                id: ch.id,
                                sayadStatus: e.target.value,
                              })
                            }
                            className={cn(
                              "h-6 rounded border px-1.5 text-[10px] font-semibold focus:outline-none focus:ring-1 focus:ring-primary",
                              SAYAD_STATUS_MAP[ch.sayadStatus || "UNREGISTERED"]?.color ?? "bg-background",
                            )}
                          >
                            {Object.entries(SAYAD_STATUS_MAP).map(([code, meta]) => (
                              <option key={code} value={code} className="bg-background text-foreground">
                                {meta.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className={cn("px-2 py-0.5 rounded text-[10px] border inline-block whitespace-nowrap", st.color)}>
                            {st.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            {/* اکشن‌های مخصوص چک نزد صندوق */}
                            {canManage && ch.status === "IN_HAND" && (
                              <>
                                {ch.chequeType !== "PAYABLE" && (
                                  <>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-6 text-[10px] px-2 text-blue-600 border-blue-200 hover:bg-blue-50"
                                      onClick={() => setSelectedChequeForDeposit(ch)}
                                      title="واگذاری به بانک"
                                    >
                                      واگذاری
                                    </Button>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-6 text-[10px] px-2 text-purple-600 border-purple-200 hover:bg-purple-50"
                                      onClick={() => setSelectedChequeForEndorse(ch)}
                                      title={
                                        isSalesCheque
                                          ? "چک‌های فروش از ماژول فروش مدیریت می‌شوند"
                                          : "خرج کردن چک"
                                      }
                                      disabled={isSalesCheque}
                                    >
                                      خرج چک
                                    </Button>
                                  </>
                                )}
                                {(!isSalesCheque || ch.chequeType === "PAYABLE") && (
                                  <>
                                    <Button
                                      size="sm"
                                      className="h-6 text-[10px] px-2 bg-emerald-600 hover:bg-emerald-700"
                                      onClick={() => {
                                        setSelectedChequeForClear(ch);
                                        setClearAccountId(ch.targetAccountId || "");
                                      }}
                                      title="اعلام وصول چک"
                                    >
                                      اعلام وصول
                                    </Button>
                                    <Button
                                      variant="destructive"
                                      size="sm"
                                      className="h-6 text-[10px] px-2"
                                      onClick={() => setSelectedChequeForBounce(ch)}
                                      title="برگشت چک"
                                    >
                                      برگشت
                                    </Button>
                                  </>
                                )}
                              </>
                            )}

                            {/* اکشن‌های مخصوص چک واگذار شده به بانک */}
                            {canManage && ch.status === "DEPOSITED" && (
                              <>
                                <Button
                                  size="sm"
                                  className="h-6 text-[10px] px-2 bg-emerald-600 hover:bg-emerald-700"
                                  onClick={() => {
                                    setSelectedChequeForClear(ch);
                                    setClearAccountId(ch.targetAccountId || "");
                                  }}
                                  title="اعلام وصول چک"
                                >
                                  اعلام وصول
                                </Button>
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  className="h-6 text-[10px] px-2"
                                  onClick={() => setSelectedChequeForBounce(ch)}
                                  title="برگشت چک"
                                >
                                  برگشت
                                </Button>
                              </>
                            )}

                            {ch.status === "CASHED" && (
                              <span className="text-[10px] text-emerald-600 font-bold flex items-center gap-0.5">
                                <CheckCircle2 className="size-3" /> تسویه
                              </span>
                            )}
                            {canManage && ch.status === "BOUNCED" && ch.chequeType !== "PAYABLE" && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-6 text-[10px] px-2 text-emerald-600"
                                onClick={() => {
                                  setSelectedChequeForClear(ch);
                                  setClearAccountId(ch.targetAccountId || "");
                                }}
                                title="وصول مجدد"
                              >
                                وصول مجدد
                              </Button>
                            )}

                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-6 text-muted-foreground hover:text-foreground"
                              onClick={() => setSelectedDetailCheque(ch)}
                              title="مشاهده جزئیات کامل چک"
                            >
                              <Eye className="size-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* محتوای تب ۲: حساب‌های بانکی، پوز و صندوق‌ها */}
      {activeTab === "accounts" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {accounts.map((acc) => (
            <Card key={acc.id} className="p-4 flex flex-col justify-between border hover:border-primary/40 hover:shadow-md transition-all">
              <div>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-lg bg-primary/10 text-primary">
                      {acc.type === "BANK" ? <Landmark className="size-5" /> : acc.type === "PETTY_CASH" ? <Coins className="size-5" /> : <Wallet className="size-5" />}
                    </div>
                    <div>
                      <div className="font-bold text-sm text-foreground">{acc.name}</div>
                      <Badge variant="outline" className="text-[10px] mt-0.5">
                        {acc.type === "BANK" ? "حساب بانکی" : acc.type === "PETTY_CASH" ? "تنخواه‌گردان" : "صندوق نقدی"}
                      </Badge>
                    </div>
                  </div>
                  <span className={cn("size-2.5 rounded-full", acc.isActive ? "bg-emerald-500" : "bg-muted")} />
                </div>

                <div className="mt-4 flex flex-col gap-1.5 text-xs">
                  {acc.accountNumber && (
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>شماره حساب:</span>
                      <strong className="font-mono text-foreground">{acc.accountNumber}</strong>
                    </div>
                  )}
                  {acc.iban && (
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>شماره شبا:</span>
                      <span className="font-mono text-[11px] text-foreground">{acc.iban}</span>
                    </div>
                  )}
                  {acc.posTerminalId && (
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>پایانه کارتخوان (POS):</span>
                      <strong className="font-mono text-primary">{acc.posTerminalId}</strong>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-border flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <span className="text-[10px] text-muted-foreground block">موجودی فعلی:</span>
                  <div className="font-mono font-black text-lg text-emerald-600">{money(acc.balance)}</div>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <div className="text-[10px] text-muted-foreground">
                    {toFa(acc._count?.depositedCheques || 0)} چک در جریان
                  </div>
                  {isProposed && (
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setDetailAccountId(acc.id)}
                        className="h-7 gap-1 px-2 text-[11px]"
                      >
                        <Eye className="size-3" />
                        گردش و جزئیات
                      </Button>
                      {canManage && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditAccountTarget(acc)}
                          className="h-7 gap-1 px-2 text-[11px]"
                        >
                          <Pencil className="size-3" />
                          ویرایش
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* محتوای تب ۳: تاریخچه تراکنش‌ها و انتقالات */}
      {activeTab === "transfers" && (
        <Card className="p-0 overflow-hidden border border-border shadow-xs">
          <div className="flex items-center justify-between border-b border-border bg-muted/40 p-3">
            <div className="flex items-center gap-2">
              <History className="size-4 text-indigo-600" />
              <span className="text-xs font-bold text-foreground">لاگ تراکنش‌های واریز، برداشت و انتقال وجوه بین حساب‌ها</span>
            </div>
            <Badge variant="outline" className="text-[10px] font-mono">{toFa(transactions.length)} رکورد اخیر</Badge>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-muted/60 text-muted-foreground font-semibold border-b border-border select-none">
                <tr>
                  <th className="py-2.5 px-3">شماره سند تراکنش</th>
                  <th className="py-2.5 px-3">نوع عملیات</th>
                  <th className="py-2.5 px-3">حساب مبدا</th>
                  <th className="py-2.5 px-3">حساب مقصد</th>
                  <th className="py-2.5 px-3">مبلغ جابجا شده ({unitLabel()})</th>
                  <th className="py-2.5 px-3">کد پیگیری بانکی</th>
                  <th className="py-2.5 px-3 text-center">تاریخ</th>
                  <th className="py-2.5 px-3">شرح عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-medium">
                {transactions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-muted-foreground">
                      هنوز هیچ تراکنش انتقالی در سیستم ثبت نشده است.
                    </td>
                  </tr>
                ) : (
                  transactions.map((tr) => (
                    <tr key={tr.id} className="hover:bg-muted/30 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-bold text-primary">{tr.transactionNumber}</td>
                      <td className="py-2.5 px-3">
                        <Badge variant="outline" className="text-[10px]">
                          {tr.type === "TRANSFER" ? "انتقال بین‌حسابی" : tr.type === "DEPOSIT" ? "واریز" : "برداشت"}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 text-foreground">{tr.sourceAccount?.name || "—"}</td>
                      <td className="py-2.5 px-3 font-bold text-emerald-600">{tr.targetAccount?.name || "—"}</td>
                      <td className="py-2.5 px-3 font-mono font-black text-foreground">{money(tr.amount)}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-muted-foreground">{tr.trackingCode || "—"}</td>
                      <td className="py-2.5 px-3 text-center font-mono">{faDate(tr.transactionDate)}</td>
                      <td className="py-2.5 px-3 text-muted-foreground text-[11px]">{tr.description}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* مودال ثبت چک صیادی جدید */}
      <Dialog open={isRegisterChequeOpen} onOpenChange={setIsRegisterChequeOpen}>
        <DialogContent className="w-[96vw] max-w-4xl max-h-[92vh] overflow-y-auto p-6 sm:p-8 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="flex flex-row items-center justify-between border-b pb-3">
            <div>
              <DialogTitle className="text-base font-bold">ثبت چک صیادی جدید در خزانه</DialogTitle>
              <DialogDescription className="text-xs pt-1">
                مشخصات چک صیادی دریافتی از مشتری یا پرداختی شرکت را وارد کنید.
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsRegisterChequeOpen(false)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 py-2 text-xs">
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold">شناسه ۱۶ رقمی صیاد (اختیاری)</label>
                <span
                  className={cn(
                    "text-[11px] font-mono",
                    newCheque.sayadId && !SAYAD_ID_RE.test(newCheque.sayadId)
                      ? "text-destructive font-bold"
                      : "text-muted-foreground",
                  )}
                >
                  {toFa(newCheque.sayadId.length)} / ۱۶ رقم
                </span>
              </div>
              <Input
                dir="ltr"
                inputMode="numeric"
                maxLength={16}
                placeholder="1209384756102938"
                value={newCheque.sayadId}
                onChange={(e) =>
                  setNewCheque({
                    ...newCheque,
                    sayadId: faToEn(e.target.value).replace(/\D/g, "").slice(0, 16),
                  })
                }
                className={cn(
                  "mt-1 h-9 font-mono tracking-widest text-xs",
                  newCheque.sayadId && !SAYAD_ID_RE.test(newCheque.sayadId) && "border-destructive",
                )}
              />
              {newCheque.sayadId && !SAYAD_ID_RE.test(newCheque.sayadId) && (
                <p className="mt-1 text-[11px] text-destructive">
                  شناسه صیادی در صورت وارد شدن باید دقیقاً ۱۶ رقم باشد.
                </p>
              )}
            </div>

            <div>
              <label className="text-xs font-bold">شماره برگه چک</label>
              <Input
                placeholder="482910"
                value={newCheque.number}
                onChange={(e) => setNewCheque({ ...newCheque, number: e.target.value })}
                className="mt-1 h-9 font-mono text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold">مبلغ چک ({unitLabel()})</label>
              <MoneyInput
                value={newCheque.amount}
                onChange={(amount) => setNewCheque({ ...newCheque, amount })}
                className="mt-1 h-9 font-mono text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold">بانک صادرکننده</label>
              <Input
                placeholder="بانک ملت، ملی، سامان..."
                value={newCheque.bankName}
                onChange={(e) => setNewCheque({ ...newCheque, bankName: e.target.value })}
                className="mt-1 h-9 text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold">شعبه</label>
              <Input
                placeholder="شعبه مرکزی، نیاوران..."
                value={newCheque.branch}
                onChange={(e) => setNewCheque({ ...newCheque, branch: e.target.value })}
                className="mt-1 h-9 text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold">نام صادرکننده / صاحب حساب</label>
              <Input
                placeholder="نام شخص یا شرکت..."
                value={newCheque.holderName}
                onChange={(e) => setNewCheque({ ...newCheque, holderName: e.target.value })}
                className="mt-1 h-9 text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold">کد ملی صادرکننده</label>
              <Input
                placeholder="۱۰ رقمی..."
                value={newCheque.drawerNationalId}
                onChange={(e) => setNewCheque({ ...newCheque, drawerNationalId: e.target.value })}
                className="mt-1 h-9 font-mono text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold block mb-1">تاریخ سررسید چک (شمسی)</label>
              <JalaliDateInput
                value={newCheque.dueDate}
                onChange={(val) => setNewCheque({ ...newCheque, dueDate: val || "" })}
              />
            </div>

            <div>
              <label className="text-xs font-bold">نوع چک</label>
              <select
                value={newCheque.chequeType}
                onChange={(e) =>
                  setNewCheque({
                    ...newCheque,
                    chequeType: e.target.value,
                    customerId: "",
                    supplierId: "",
                  })
                }
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                <option value="RECEIVABLE">چک دریافتی (از مشتری)</option>
                <option value="PAYABLE">چک پرداختی (صادره شرکت)</option>
              </select>
            </div>

            {newCheque.chequeType === "RECEIVABLE" ? (
              <div className="sm:col-span-2">
                <label className="text-xs font-bold">مشتری طرف حساب *</label>
                {newCheque.customerId ? (
                  <div className="mt-1 flex h-9 items-center justify-between rounded-md border border-emerald-500/40 bg-emerald-500/5 px-2 text-xs">
                    <span className="font-bold text-emerald-700 dark:text-emerald-300">
                      {selectedCustomerName || "مشتری انتخاب‌شده"}
                    </span>
                    <button
                      type="button"
                      className="text-[10px] text-muted-foreground underline"
                      onClick={() => {
                        setNewCheque({ ...newCheque, customerId: "" });
                        setSelectedCustomerName("");
                      }}
                    >
                      تغییر
                    </button>
                  </div>
                ) : (
                  <>
                    <Input
                      placeholder="جستجوی نام یا شمارهٔ مشتری..."
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      className="mt-1 h-9 text-xs"
                    />
                    {customerSearch.trim().length >= 2 && (
                      <div className="mt-1 max-h-40 overflow-y-auto rounded-md border border-border bg-card">
                        {customerResults.length === 0 ? (
                          <p className="p-2 text-[11px] text-muted-foreground">
                            مشتری پیدا نشد.
                          </p>
                        ) : (
                          customerResults.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              className="block w-full px-2 py-1.5 text-right text-[11px] hover:bg-muted"
                              onClick={() => {
                                setNewCheque({ ...newCheque, customerId: c.id });
                                setSelectedCustomerName(
                                  `${c.firstName} ${c.lastName || ""}`.trim(),
                                );
                              }}
                            >
                              {c.firstName} {c.lastName || ""}
                              {c.phones?.[0]?.phone ? ` — ${c.phones[0].phone}` : ""}
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="sm:col-span-2">
                <label className="text-xs font-bold">تأمین‌کننده طرف حساب *</label>
                <select
                  value={newCheque.supplierId}
                  onChange={(e) =>
                    setNewCheque({ ...newCheque, supplierId: e.target.value })
                  }
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
                >
                  <option value="">انتخاب تأمین‌کننده...</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="text-xs font-bold">توضیحات و بابت</label>
              <Input
                placeholder="بابت تسویه فاکتور یا پروژه..."
                value={newCheque.note}
                onChange={(e) => setNewCheque({ ...newCheque, note: e.target.value })}
                className="mt-1 h-9 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 border-t pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsRegisterChequeOpen(false)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button
              size="sm"
              disabled={
                !newCheque.number ||
                !newCheque.amount ||
                (!!newCheque.sayadId && !SAYAD_ID_RE.test(newCheque.sayadId)) ||
                (newCheque.chequeType === "RECEIVABLE"
                  ? !newCheque.customerId
                  : !newCheque.supplierId) ||
                registerChequeMutation.isPending
              }
              onClick={() =>
                registerChequeMutation.mutate({
                  ...newCheque,
                  sayadId: newCheque.sayadId.trim() || undefined,
                })
              }
              className="gap-1.5 text-xs font-bold"
            >
              ثبت در کارتابل خزانه
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال نگاشت روش پرداخت به حساب خزانه */}
      <Dialog open={isRulesOpen} onOpenChange={setIsRulesOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              نگاشت روش پرداخت به حساب خزانه
            </DialogTitle>
            <DialogDescription className="text-xs leading-6">
              وقتی رسید یا فاکتور نقدی/کارتی ثبت می‌شود، موجودی این حساب‌ها خودکار
              به‌روز می‌شود. در فرم دریافت هم می‌توانید برای هر سطر حساب دیگری
              انتخاب کنید.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3 py-2 text-xs">
            <div>
              <label className="text-xs font-bold">پرداخت نقدی → حساب پیش‌فرض</label>
              <select
                value={rulesForm.CASH}
                onChange={(e) =>
                  setRulesForm({ ...rulesForm, CASH: e.target.value })
                }
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                <option value="">بدون نگاشت (رفتار قبلی: صندوق دفتری)</option>
                {accounts
                  .filter((a) => a.isActive)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.type === "BANK" ? "بانک" : "صندوق"})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold">کارت‌خوان → حساب پیش‌فرض</label>
              <select
                value={rulesForm.CARD}
                onChange={(e) =>
                  setRulesForm({ ...rulesForm, CARD: e.target.value })
                }
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                <option value="">بدون نگاشت</option>
                {accounts
                  .filter((a) => a.isActive)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.type === "BANK" ? "بانک" : "صندوق"})
                    </option>
                  ))}
              </select>
            </div>

            <p className="text-[11px] leading-5 text-muted-foreground">
              چک و نسیه نگاشت نمی‌شوند؛ چک ابتدا در «چک‌های دریافتی» می‌نشیند و
              هنگام وصول به حساب بانکی می‌رود.
            </p>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsRulesOpen(false)}>
              انصراف
            </Button>
            <Button
              size="sm"
              onClick={() => rulesMutation.mutate()}
              disabled={rulesMutation.isPending}
              className="bg-primary font-bold text-primary-foreground"
            >
              ذخیرهٔ نگاشت
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال افتتاح حساب یا صندوق */}
      <Dialog open={isNewAccountOpen} onOpenChange={setIsNewAccountOpen}>
        <DialogContent className="w-[96vw] max-w-4xl max-h-[92vh] overflow-y-auto p-6 sm:p-8 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="flex flex-row items-center justify-between border-b pb-3">
            <div>
              <DialogTitle className="text-base font-bold">افتتاح حساب بانکی یا صندوق جدید</DialogTitle>
              <DialogDescription className="text-xs pt-1">
                مشخصات حساب، شبا و پایانه کارتخوان متصل را تعریف کنید.
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsNewAccountOpen(false)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 py-2 text-xs">
            <div className="sm:col-span-2">
              <label className="text-xs font-bold">عنوان حساب</label>
              <Input
                placeholder="بانک تجارت - جاری حقوق، صندوق کارگاه..."
                value={newAccount.name}
                onChange={(e) => setNewAccount({ ...newAccount, name: e.target.value })}
                className="mt-1 h-9 text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold">نوع حساب</label>
              <select
                value={newAccount.type}
                onChange={(e) => setNewAccount({ ...newAccount, type: e.target.value })}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                <option value="BANK">حساب بانکی</option>
                <option value="CASH_DESK">صندوق نقدی</option>
                <option value="PETTY_CASH">تنخواه‌گردان</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold">نام بانک</label>
              <Input
                placeholder="ملت، سامان، ملی..."
                value={newAccount.bankName}
                onChange={(e) => setNewAccount({ ...newAccount, bankName: e.target.value })}
                className="mt-1 h-9 text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold">شماره حساب</label>
              <Input
                placeholder="شماره حساب..."
                value={newAccount.accountNumber}
                onChange={(e) => setNewAccount({ ...newAccount, accountNumber: e.target.value })}
                className="mt-1 h-9 font-mono text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold">شماره پایانه کارتخوان (POS)</label>
              <Input
                placeholder="POS-XXXX..."
                value={newAccount.posTerminalId}
                onChange={(e) => setNewAccount({ ...newAccount, posTerminalId: e.target.value })}
                className="mt-1 h-9 font-mono text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold">شماره شبا (IBAN)</label>
              <Input
                placeholder="IR..."
                value={newAccount.iban}
                onChange={(e) => setNewAccount({ ...newAccount, iban: e.target.value })}
                className="mt-1 h-9 font-mono text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold">موجودی اولیه ({unitLabel()})</label>
              <MoneyInput
                value={newAccount.balance}
                onChange={(balance) => setNewAccount({ ...newAccount, balance })}
                className="mt-1 h-9 font-mono text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 border-t pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsNewAccountOpen(false)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button
              size="sm"
              disabled={!newAccount.name.trim() || createAccountMutation.isPending}
              onClick={() => createAccountMutation.mutate(newAccount)}
              className="gap-1.5 text-xs font-bold"
            >
              ایجاد حساب
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال واگذاری چک به بانک (خواباندن به حساب) */}
      <Dialog open={!!selectedChequeForDeposit} onOpenChange={() => setSelectedChequeForDeposit(null)}>
        <DialogContent className="w-[92vw] max-w-xl p-6 sm:p-8 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="flex flex-row items-center justify-between border-b pb-3">
            <div>
              <DialogTitle className="text-base font-bold">واگذاری چک به بانک (در جریان وصول)</DialogTitle>
              <DialogDescription className="text-xs pt-1">
                چک شماره {selectedChequeForDeposit?.number} به کدام حساب بانکی سپرده شود؟
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelectedChequeForDeposit(null)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
          </DialogHeader>

          <div className="flex flex-col gap-3.5 py-2 text-xs">
            <div className="p-3.5 rounded-xl bg-muted/60 text-xs flex justify-between items-center border">
              <span className="font-medium text-muted-foreground">مبلغ چک:</span>
              <strong className="font-mono text-foreground font-black text-sm">
                {money(selectedChequeForDeposit?.effectiveAmount || 0)}
              </strong>
            </div>

            <div>
              <label className="text-xs font-bold">انتخاب حساب بانکی مقصد</label>
              <select
                value={depositBankId}
                onChange={(e) => setDepositBankId(e.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                <option value="">-- انتخاب بانک مقصد --</option>
                {bankAccounts.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({money(b.balance)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DialogFooter className="gap-2 border-t pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelectedChequeForDeposit(null)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button
              size="sm"
              disabled={!depositBankId || depositMutation.isPending}
              onClick={() =>
                selectedChequeForDeposit &&
                depositMutation.mutate({
                  id: selectedChequeForDeposit.id,
                  targetAccountId: depositBankId,
                })
              }
              className="gap-1.5 text-xs font-bold"
            >
              تأیید واگذاری به بانک
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال اعلام وصول چک */}
      <Dialog
        open={!!selectedChequeForClear}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedChequeForClear(null);
            setClearAccountId("");
          }
        }}
      >
        <DialogContent className="w-[92vw] max-w-xl p-6 sm:p-8 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="flex flex-row items-center justify-between border-b pb-3">
            <div>
              <DialogTitle className="text-base font-bold">اعلام وصول نهایی چک</DialogTitle>
              <DialogDescription className="text-xs pt-1">
                {selectedChequeForClear?.chequeType === "PAYABLE"
                  ? `تأیید پرداخت چک شماره ${selectedChequeForClear?.number} از حساب`
                  : `تأیید واریز وجه چک شماره ${selectedChequeForClear?.number} به حساب بانکی`}
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSelectedChequeForClear(null);
                setClearAccountId("");
              }}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
          </DialogHeader>

          <div className="flex flex-col gap-3.5 py-2 text-xs">
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs flex justify-between items-center">
              <span className="text-emerald-800 dark:text-emerald-200 font-medium">
                {selectedChequeForClear?.chequeType === "PAYABLE"
                  ? "مبلغ کسر از حساب:"
                  : "مبلغ واریزی به حساب:"}
              </span>
              <strong className="font-mono text-emerald-700 dark:text-emerald-300 font-black text-sm">
                {money(selectedChequeForClear?.effectiveAmount || 0)}
              </strong>
            </div>

            <div>
              <label className="text-xs font-bold">
                {selectedChequeForClear?.chequeType === "PAYABLE"
                  ? "برداشت از حساب:"
                  : "واریز به حساب:"}
              </label>
              {selectedChequeForClear?.targetAccountId && selectedChequeForClear?.targetAccount?.name ? (
                <div className="mt-1 p-2.5 rounded-lg border text-xs font-bold text-foreground bg-muted/40">
                  {selectedChequeForClear.targetAccount.name}
                </div>
              ) : (
                <select
                  value={clearAccountId}
                  onChange={(e) => setClearAccountId(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
                >
                  <option value="">-- انتخاب حساب خزانه --</option>
                  {accounts
                    .filter((a) => {
                      if (!a.isActive) return false;
                      const isSalesDeposited =
                        !!(selectedChequeForClear?.paymentId || selectedChequeForClear?.receiptPaymentId) &&
                        selectedChequeForClear?.status === "DEPOSITED";
                      return !isSalesDeposited || a.type === "BANK";
                    })
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({money(a.balance)})
                      </option>
                    ))}
                </select>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2 border-t pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSelectedChequeForClear(null);
                setClearAccountId("");
              }}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 text-xs font-bold"
              disabled={clearMutation.isPending || !clearAccountId}
              onClick={() =>
                selectedChequeForClear &&
                clearMutation.mutate({
                  id: selectedChequeForClear.id,
                  targetAccountId: clearAccountId || undefined,
                })
              }
            >
              تأیید وصول و ثبت در حساب
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال اعلام برگشت چک */}
      <Dialog open={!!selectedChequeForBounce} onOpenChange={() => setSelectedChequeForBounce(null)}>
        <DialogContent className="w-[92vw] max-w-xl p-6 sm:p-8 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="flex flex-row items-center justify-between border-b pb-3">
            <div>
              <DialogTitle className="text-destructive flex items-center gap-2 text-base font-bold">
                <AlertCircle className="size-5" />
                اعلام برگشت چک (واخواست)
              </DialogTitle>
              <DialogDescription className="text-xs pt-1">
                ثبت علت برگشت چک شماره {selectedChequeForBounce?.number} و صدور سند واخواست
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelectedChequeForBounce(null)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
          </DialogHeader>

          <div className="flex flex-col gap-3 py-2 text-xs">
            <div>
              <label className="text-xs font-bold">علت واخواست / برگشت بانک</label>
              <select
                value={bounceReason}
                onChange={(e) => setBounceReason(e.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                <option value="کسر موجودی در تاریخ سررسید">کسر موجودی در تاریخ سررسید</option>
                <option value="عدم تطابق امضا با نمونه امضای بانک">عدم تطابق امضا با نمونه امضای بانک</option>
                <option value="اختلاف در رقم و حروف">اختلاف در رقم و حروف</option>
                <option value="مسدودی حساب صادرکننده">مسدودی حساب صادرکننده</option>
                <option value="قلم‌خوردگی در متن یا تاریخ">قلم‌خوردگی در متن یا تاریخ</option>
              </select>
            </div>
          </div>

          <DialogFooter className="gap-2 border-t pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelectedChequeForBounce(null)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={bounceMutation.isPending}
              onClick={() =>
                selectedChequeForBounce &&
                bounceMutation.mutate({
                  id: selectedChequeForBounce.id,
                  bounceReason,
                })
              }
              className="gap-1.5 text-xs font-bold"
            >
              ثبت قطعی برگشت چک
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال خرج چک به تأمین‌کننده یا شخص ثالث */}
      <Dialog open={!!selectedChequeForEndorse} onOpenChange={() => setSelectedChequeForEndorse(null)}>
        <DialogContent className="w-[92vw] max-w-xl p-6 sm:p-8 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="flex flex-row items-center justify-between border-b pb-3">
            <div>
              <DialogTitle className="text-base font-bold">خرج کردن چک به غیر (تأمین‌کننده)</DialogTitle>
              <DialogDescription className="text-xs pt-1">
                انتقال چک شماره {selectedChequeForEndorse?.number} بابت تسویه حساب به شخص ثالث
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelectedChequeForEndorse(null)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
          </DialogHeader>

          <div className="flex flex-col gap-3 py-2 text-xs">
            <div className="p-3.5 rounded-xl bg-muted/60 text-xs flex justify-between items-center border">
              <span className="font-medium text-muted-foreground">مبلغ چک:</span>
              <strong className="font-mono text-foreground font-black text-sm">
                {money(selectedChequeForEndorse?.effectiveAmount || 0)}
              </strong>
            </div>

            <div>
              <label className="text-xs font-bold">نام تحویل‌گیرنده / شرکت تأمین‌کننده</label>
              <Input
                placeholder="شرکت ورق‌های صنعتی، آقای حسینی..."
                value={endorseTargetName}
                onChange={(e) => setEndorseTargetName(e.target.value)}
                className="mt-1 h-9 text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold">تأمین‌کنندهٔ طرف حساب *</label>
              <select
                value={endorseSupplierId}
                onChange={(e) => setEndorseSupplierId(e.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                <option value="">انتخاب تأمین‌کننده...</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-muted-foreground">
                برای ثبت سند تسویه با تأمین‌کننده الزامی است.
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2 border-t pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelectedChequeForEndorse(null)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button
              size="sm"
              disabled={!endorseTargetName || !endorseSupplierId || endorseMutation.isPending}
              onClick={() =>
                selectedChequeForEndorse &&
                endorseMutation.mutate({
                  id: selectedChequeForEndorse.id,
                  endorsedTo: endorseTargetName,
                  supplierId: endorseSupplierId,
                })
              }
              className="gap-1.5 text-xs font-bold"
            >
              تأیید واگذاری به شخص ثالث
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال انتقال وجه بین‌حسابی */}
      <Dialog open={isTransferOpen} onOpenChange={setIsTransferOpen}>
        <DialogContent className="w-[92vw] max-w-xl p-6 sm:p-8 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="flex flex-row items-center justify-between border-b pb-3">
            <div>
              <DialogTitle className="text-base font-bold">انتقال وجه بین حساب‌ها و صندوق‌ها</DialogTitle>
              <DialogDescription className="text-xs pt-1">
                جابجایی نقدینگی بین حساب‌های بانکی، صندوق‌ها و تنخواه‌گردان
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsTransferOpen(false)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
          </DialogHeader>

          <div className="flex flex-col gap-3.5 py-2 text-xs">
            <div>
              <label className="text-xs font-bold">حساب مبدا (کسر وجه)</label>
              <select
                value={transferData.sourceAccountId}
                onChange={(e) => setTransferData({ ...transferData, sourceAccountId: e.target.value })}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({money(a.balance)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold">حساب مقصد (واریز وجه)</label>
              <select
                value={transferData.targetAccountId}
                onChange={(e) => setTransferData({ ...transferData, targetAccountId: e.target.value })}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({money(a.balance)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold">مبلغ انتقال ({unitLabel()})</label>
              <MoneyInput
                value={transferData.amount}
                onChange={(amount) => setTransferData({ ...transferData, amount })}
                className="mt-1 h-9 font-mono text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold">شماره یا کد پیگیری بانکی</label>
              <Input
                placeholder="شماره فیش یا ارجاع بانکی..."
                value={transferData.trackingCode}
                onChange={(e) => setTransferData({ ...transferData, trackingCode: e.target.value })}
                className="mt-1 h-9 font-mono text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold">شرح سند</label>
              <Input
                placeholder="تأمین وجه صندوق، شارژ تنخواه و..."
                value={transferData.description}
                onChange={(e) => setTransferData({ ...transferData, description: e.target.value })}
                className="mt-1 h-9 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 border-t pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsTransferOpen(false)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button
              size="sm"
              disabled={!transferData.amount || transferMutation.isPending}
              onClick={() => transferMutation.mutate(transferData)}
              className="gap-1.5 text-xs font-bold"
            >
              تأیید و اجرای انتقال
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* کشوی جزئیات کامل چک صیادی */}
      <Sheet open={selectedDetailCheque !== null} onOpenChange={(open) => !open && setSelectedDetailCheque(null)}>
        <SheetContent side="left" className="w-[380px] sm:w-[460px] overflow-y-auto" dir="rtl">
          {selectedDetailCheque && (
            <div className="space-y-5 pt-4">
              <SheetHeader>
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="text-xs">
                    {selectedDetailCheque.chequeType === "RECEIVABLE" ? "چک دریافتی از مشتری" : "چک پرداختی به تأمین‌کننده"}
                  </Badge>
                  <span className={cn("px-2 py-0.5 rounded text-[10px] border font-bold", CHEQUE_STATUS_MAP[selectedDetailCheque.status]?.color)}>
                    {CHEQUE_STATUS_MAP[selectedDetailCheque.status]?.label || selectedDetailCheque.status}
                  </span>
                </div>
                <SheetTitle className="text-base font-bold pt-2">
                  چک شماره <span className="font-mono">{selectedDetailCheque.number}</span>
                </SheetTitle>
                <SheetDescription className="text-xs">
                  {selectedDetailCheque.bankName} {selectedDetailCheque.branch ? `• شعبه ${selectedDetailCheque.branch}` : ""}
                </SheetDescription>
              </SheetHeader>

              <div className="rounded-lg border bg-muted/20 p-4 space-y-3">
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-xs text-muted-foreground">مبلغ چک</span>
                  <span className="text-lg font-black font-mono text-foreground">
                    {money(selectedDetailCheque.effectiveAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-xs text-muted-foreground">تاریخ سررسید</span>
                  <span className="text-xs font-mono font-bold text-foreground">
                    {faDate(selectedDetailCheque.dueDate)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-xs text-muted-foreground">طرف حساب</span>
                  <span className="text-xs font-bold text-foreground">
                    {selectedDetailCheque.customerName}
                  </span>
                </div>
                {selectedDetailCheque.drawerNationalId && (
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-xs text-muted-foreground">کد ملی صادرکننده</span>
                    <span className="text-xs font-mono text-foreground" dir="ltr">
                      {selectedDetailCheque.drawerNationalId}
                    </span>
                  </div>
                )}
                <div className="space-y-1 pt-1">
                  <span className="text-xs text-muted-foreground">شناسه صیادی (۱۶ رقمی)</span>
                  <div className="flex items-center justify-between rounded bg-background p-2 border font-mono text-xs" dir="ltr">
                    <span>{selectedDetailCheque.sayadId || "فاقد شناسه صیادی"}</span>
                    {selectedDetailCheque.sayadId && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-6 text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          navigator.clipboard.writeText(selectedDetailCheque.sayadId!);
                          toast.success("شناسه صیاد کپی شد");
                        }}
                      >
                        <Copy className="size-3" />
                      </Button>
                    )}
                  </div>
                </div>
                <div className="space-y-2 pt-1">
                  <span className="text-xs text-muted-foreground block">وضعیت سامانه صیاد</span>
                  <select
                    aria-label="تغییر وضعیت صیاد در جزئیات"
                    value={selectedDetailCheque.sayadStatus || "UNREGISTERED"}
                    disabled={sayadStatusMutation.isPending}
                    onChange={(e) => {
                      const trimmedSayad = faToEn(detailSayadIdInput).replace(/\D/g, "");
                      if (trimmedSayad && !SAYAD_ID_RE.test(trimmedSayad)) {
                        toast.error("شناسه صیادی باید دقیقاً ۱۶ رقم باشد.");
                        return;
                      }
                      sayadStatusMutation.mutate({
                        id: selectedDetailCheque.id,
                        sayadStatus: e.target.value,
                        sayadId: trimmedSayad || undefined,
                      });
                    }}
                    className="h-8 w-full rounded border border-input bg-background px-2 text-xs font-semibold"
                  >
                    {Object.entries(SAYAD_STATUS_MAP).map(([code, meta]) => (
                      <option key={code} value={code}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                  {isProposed && (
                    <div className="flex items-center gap-1.5 pt-1">
                      <Input
                        value={detailSayadIdInput}
                        onChange={(e) => setDetailSayadIdInput(e.target.value)}
                        placeholder="شناسه صیادی ۱۶ رقمی (اختیاری)"
                        dir="ltr"
                        maxLength={16}
                        className="h-8 text-xs font-mono"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={sayadStatusMutation.isPending}
                        onClick={() => {
                          const trimmedSayad = faToEn(detailSayadIdInput).replace(/\D/g, "");
                          if (!SAYAD_ID_RE.test(trimmedSayad)) {
                            toast.error("شناسه صیادی باید دقیقاً ۱۶ رقم باشد.");
                            return;
                          }
                          sayadStatusMutation.mutate({
                            id: selectedDetailCheque.id,
                            sayadStatus: selectedDetailCheque.sayadStatus || "REGISTERED",
                            sayadId: trimmedSayad,
                          });
                        }}
                        className="h-8 shrink-0 text-xs"
                      >
                        ثبت صیاد
                      </Button>
                    </div>
                  )}
                </div>
              </div>

              {selectedDetailCheque.targetAccount && (
                <div className="rounded-lg border border-blue-500/20 bg-blue-500/5 p-3 text-xs space-y-1">
                  <span className="text-blue-700 font-bold dark:text-blue-300">حساب بانکی مقصد (واگذاری)</span>
                  <p className="text-muted-foreground">{selectedDetailCheque.targetAccount.name}</p>
                </div>
              )}

              {selectedDetailCheque.endorsedTo && (
                <div className="rounded-lg border border-purple-500/20 bg-purple-500/5 p-3 text-xs space-y-1">
                  <span className="text-purple-700 font-bold dark:text-purple-300">خرج‌شده به شخص ثالث</span>
                  <p className="text-muted-foreground">{selectedDetailCheque.endorsedTo}</p>
                </div>
              )}

              {selectedDetailCheque.bounceReason && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-xs space-y-1">
                  <span className="text-red-700 font-bold dark:text-red-300">علت واخواست / برگشت چک</span>
                  <p className="text-muted-foreground">{selectedDetailCheque.bounceReason}</p>
                </div>
              )}

              {selectedDetailCheque.note && (
                <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1">
                  <span className="text-muted-foreground font-semibold">یادداشت و توضیحات</span>
                  <p className="text-foreground leading-relaxed">{selectedDetailCheque.note}</p>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
      <TreasuryAccountDetailDrawer
        accountId={detailAccountId}
        open={detailAccountId !== null}
        onOpenChange={(open) => {
          if (!open) setDetailAccountId(null);
        }}
        canManage={canManage}
        onRequestEdit={(acc) => setEditAccountTarget(acc)}
      />

      <TreasuryAccountEditDialog
        account={editAccountTarget}
        open={editAccountTarget !== null}
        onOpenChange={(open) => {
          if (!open) setEditAccountTarget(null);
        }}
      />
    </div>
  );
}
