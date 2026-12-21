"use client";

import { bomItemsErrorAction } from "@/components/wood/bom-items-error-action";
import {
  extractDfmReleaseError,
  OrderDfmReleaseAlert,
  type ExtractedDfmReleaseError,
} from "./_components/order-dfm-release-alert";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Flame,
  HardHat,
  Layers,
  Percent,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Truck,
  User,
  Wallet,
  Wrench,
  X,
  ArrowRight,
} from "lucide-react";

import {
  getProjectContract,
  createOrUpdateProjectContract,
  recordProjectPayment,
  getTreasuryAccounts,
  authorizeProductionRelease,
  getWoodOrder,
} from "@/lib/api";
import type {
  ProjectContractRow,
  ProjectMilestoneRow,
  ProjectPaymentRow,
  WoodProductionOrderSummary,
} from "@/lib/types";
import { faDate, money, toFa } from "@/lib/format";
import { unitLabel } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/money-input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { JalaliDateInput } from "@/components/jalali-date-input";

interface ProjectContractModalProps {
  orderId: string | null;
  order?: Partial<WoodProductionOrderSummary> | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ProjectContractModal({
  orderId,
  order: orderProp,
  open,
  onOpenChange,
}: ProjectContractModalProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = React.useState<"milestones" | "payments" | "print">("milestones");
  const [isAddPaymentOpen, setIsAddPaymentOpen] = React.useState(false);
  const [releaseBlockedReason, setReleaseBlockedReason] = React.useState<string | null>(null);

  // فرم ایجاد/ویرایش قرارداد
  const [totalAmount, setTotalAmount] = React.useState<number>(0);
  const [discount, setDiscount] = React.useState<number>(0);
  const [warrantyMonths, setWarrantyMonths] = React.useState<number>(18);
  const [terms, setTerms] = React.useState<string>(
    "قرارداد ساخت، مونتاژ و نصب کابینت و دکوراسیون چوبی. کلیه یراق‌آلات و نوارهای PVC دارای گارانتی تعویض و خدمات پس از فروش می‌باشند.",
  );

  // فرم ثبت پرداخت جدید
  const [paymentAmount, setPaymentAmount] = React.useState<number>(0);
  const [paymentMethod, setPaymentMethod] = React.useState<string>("TRANSFER");
  const [paymentMilestoneId, setPaymentMilestoneId] = React.useState<string>("");
  const [trackingCode, setTrackingCode] = React.useState<string>("");
  const [chequeNumber, setChequeNumber] = React.useState<string>("");
  const [chequeDueDate, setChequeDueDate] = React.useState<string>(
    new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0],
  );
  const [chequeBank, setChequeBank] = React.useState<string>("بانک ملی");
  const [paymentNotes, setPaymentNotes] = React.useState<string>("");
  const [targetAccountId, setTargetAccountId] = React.useState<string>("");

  // آزادسازی اعتباری خط تولید با مجوز مدیر
  const [isAuthorizeReleaseOpen, setIsAuthorizeReleaseOpen] = React.useState<boolean>(false);
  const [releaseAuthorizedBy, setReleaseAuthorizedBy] = React.useState<string>("مهندس کامران شایسته (مدیر کارگاه)");
  const [releaseReason, setReleaseReason] = React.useState<string>("مجوز اعتباری خط تولید با تعهد پرداخت کارفرما");
  const [releaseDfmError, setReleaseDfmError] = React.useState<ExtractedDfmReleaseError | null>(null);
  const [acknowledgeDfmWarnings, setAcknowledgeDfmWarnings] = React.useState<boolean>(false);

  const { data: treasuryAccounts = [] } = useQuery({
    queryKey: ["treasury-accounts"],
    queryFn: getTreasuryAccounts,
    enabled: open,
  });

  const authorizeReleaseMutation = useMutation({
    mutationFn: (overrideAck?: boolean) => {
      if (!orderId) throw new Error("شناسه سفارش نامعتبر است.");
      const shouldAck = overrideAck === true || acknowledgeDfmWarnings;
      return authorizeProductionRelease(orderId, {
        authorizedBy: releaseAuthorizedBy,
        reason: releaseReason,
        ...(shouldAck ? { acknowledgeDfmWarnings: true } : {}),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project-contract", orderId] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["project-contracts"] });
      setReleaseDfmError(null);
      setAcknowledgeDfmWarnings(false);
      setIsAuthorizeReleaseOpen(false);
      toast({ title: "آزادسازی اعتباری انجام شد", description: "سفارش با مجوز مدیر وارد صف ایستگاه‌ها گردید." });
    },
    onError: (err: any) => {
      const dfmErr = extractDfmReleaseError(err);
      if (dfmErr) {
        setReleaseDfmError(dfmErr);
      }
      toast({
        title: dfmErr ? "آزادسازی نیازمند بررسی DFM است" : "خطا در آزادسازی اعتباری",
        action: dfmErr ? undefined : bomItemsErrorAction(err),
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const { data: contract, isLoading, refetch } = useQuery({
    queryKey: ["project-contract", orderId],
    queryFn: () => (orderId ? getProjectContract(orderId) : null),
    enabled: !!orderId && open,
  });

  const { data: fetchedOrder } = useQuery({
    queryKey: ["wood-order-detail", orderId],
    queryFn: () => (orderId ? getWoodOrder(orderId) : null),
    enabled: !!orderId && open && !orderProp,
  });

  const resolvedOrder = orderProp ?? fetchedOrder ?? contract?.productionOrder ?? null;
  const depositRequired =
    resolvedOrder?.depositRequired != null && Number(resolvedOrder.depositRequired) > 0
      ? Number(resolvedOrder.depositRequired)
      : contract?.productionOrder?.depositRequired != null &&
          Number(contract.productionOrder.depositRequired) > 0
        ? Number(contract.productionOrder.depositRequired)
        : null;

  React.useEffect(() => {
    if (!open) {
      setReleaseBlockedReason(null);
      return;
    }
    if (contract) {
      setTotalAmount(contract.totalAmount);
      setDiscount(contract.discount);
      setWarrantyMonths(contract.warrantyMonths || 12);
      if (contract.terms) setTerms(contract.terms);
    } else {
      const fallbackAmount =
        resolvedOrder?.salePrice != null && Number(resolvedOrder.salePrice) > 0
          ? Number(resolvedOrder.salePrice)
          : resolvedOrder?.totalCost != null && Number(resolvedOrder.totalCost) > 0
            ? Number(resolvedOrder.totalCost)
            : 0;
      setTotalAmount(fallbackAmount);
    }
  }, [open, contract, resolvedOrder?.salePrice, resolvedOrder?.totalCost]);

  React.useEffect(() => {
    if (!open) return;
    if (depositRequired != null && depositRequired > 0) {
      const paidAlready = contract?.paidAmount ?? 0;
      setPaymentAmount(Math.max(0, depositRequired - paidAlready));
    } else if (contract?.milestones?.length) {
      const nextUnpaid = contract.milestones.find((m) => m.status !== "PAID");
      setPaymentAmount(nextUnpaid ? Math.max(0, nextUnpaid.amount - nextUnpaid.paidAmount) : 0);
    } else {
      setPaymentAmount(0);
    }
  }, [open, depositRequired, contract?.paidAmount, contract?.milestones]);

  const saveContractMutation = useMutation({
    mutationFn: createOrUpdateProjectContract,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project-contract", orderId] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      toast({ title: "قرارداد با موفقیت ذخیره شد", description: "برنامه اقساط ۳ مرحله‌ای متصل به کارگاه ایجاد گردید." });
    },
    onError: (err: any) => {
      toast({ title: "خطا در ثبت قرارداد", description: err.message, variant: "destructive" });
    },
  });

  const recordPaymentMutation = useMutation({
    mutationFn: recordProjectPayment,
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["project-contract", orderId] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["workshop-pending-orders"] });
      queryClient.invalidateQueries({ queryKey: ["wood-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      setIsAddPaymentOpen(false);
      setTrackingCode("");
      setChequeNumber("");
      setPaymentNotes("");
      if (result?.releaseBlockedReason) {
        setReleaseBlockedReason(result.releaseBlockedReason);
        toast({
          title: "پرداخت ثبت شد؛ خط تولید آزاد نشد",
          description: result.releaseBlockedReason,
          variant: "destructive",
        });
      } else {
        setReleaseBlockedReason(null);
        toast({ title: "پرداخت ثبت شد", description: "وضعیت تسویه قسط به‌روزرسانی شد." });
      }
    },
    onError: (err: any) => {
      toast({ title: "خطا در ثبت پرداخت", description: err.message, variant: "destructive" });
    },
  });

  const paidPct = contract && contract.totalAmount > 0
    ? Math.min(100, Math.round((contract.paidAmount / (contract.totalAmount - contract.discount)) * 100))
    : 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] max-w-none sm:max-w-7xl max-h-[94dvh] overflow-y-auto p-4 sm:p-8 space-y-6 dir-rtl border border-border shadow-2xl">
        <DialogHeader className="border-b border-border pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="gap-2 font-bold text-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت به کارگاه
              </Button>
              <div className="h-6 w-px bg-border hidden sm:block" />
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-emerald-600/10 text-emerald-600 flex items-center justify-center">
                  <FileCheck2 className="size-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    قرارداد مالی و تسویه مرحله‌ای پروژه (Milestone Billing)
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    ارتباط مستقیم پیشرفت فیزیکی کارگاه چوب با دریافت اقساط مشتری (B2B/B2C)
                  </DialogDescription>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsAuthorizeReleaseOpen(true)}
                className="gap-1.5 text-xs font-bold border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 shadow-2xs"
                title="آزادسازی تولید بدون الزام به تسویه کامل بیعانه با ثبت مسئولیت مدیر"
              >
                <ShieldCheck className="size-3.5 text-amber-600" />
                مجوز اعتباری آزادسازی تولید (مدیر)
              </Button>
              {contract && (
                <div className="text-left font-mono">
                  <span className="text-[10px] text-muted-foreground block">شماره قرارداد</span>
                  <span className="font-bold text-xs text-primary">{contract.contractNumber}</span>
                </div>
              )}
            </div>
          </div>
        </DialogHeader>

        {isLoading ? (
          <div className="py-12 text-center text-xs text-muted-foreground">
            در حال دریافت اطلاعات قرارداد و مالی...
          </div>
        ) : !contract ? (
          /* حالت تعریف قرارداد اولیه */
          <div className="flex flex-col gap-4 py-3 text-xs">
            <div className="p-3 rounded-xl border border-dashed bg-muted/30 flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-primary/10 text-primary">
                <Scale className="size-6" />
              </div>
              <div>
                <div className="font-bold text-sm text-foreground">قرارداد مالی هنوز برای این سفارش ثبت نشده است</div>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  با ثبت مبلغ کل، سیستم به صورت هوشمند برنامه اقساط ۳ مرحله‌ای استاندارد کاردو را ایجاد خواهد کرد.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-foreground">مبلغ کل قرارداد ({unitLabel()}) *</label>
                <MoneyInput
                  aria-label="مبلغ کل قرارداد"
                  value={totalAmount}
                  onChange={setTotalAmount}
                  className="mt-1 h-8 text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">تخفیف ویژه قرارداد ({unitLabel()})</label>
                <MoneyInput
                  value={discount}
                  onChange={setDiscount}
                  className="mt-1 h-8 text-xs font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">مدت گارانتی و خدمات پس از فروش (ماه)</label>
                <Input
                  type="number"
                  value={warrantyMonths}
                  onChange={(e) => setWarrantyMonths(Number(e.target.value) || 12)}
                  className="mt-1 h-8 text-xs font-mono"
                />
              </div>

              <div className="flex flex-col justify-end">
                <span className="text-[11px] text-muted-foreground">مبلغ نهایی قابل پرداخت:</span>
                <strong className="text-base text-emerald-600 font-mono mt-1">
                  {money(Math.max(0, totalAmount - discount))}
                </strong>
              </div>
            </div>

            {/* بیعانه مقرر سفارش */}
            {depositRequired != null && (
              <div className="p-2.5 rounded-xl border border-amber-300/70 bg-amber-50/70 text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold">
                  بیعانه مقرر برای آزادسازی تولید:
                </span>
                <strong className="font-mono text-xs font-bold">{money(depositRequired)}</strong>
              </div>
            )}

            {/* پیش‌نمایش اقساط ۳ مرحله‌ای استاندارد */}
            <div className="rounded-xl border bg-muted/40 p-3">
              <span className="font-bold text-xs text-foreground flex items-center gap-1.5 mb-2">
                <Sparkles className="size-3.5 text-amber-600" />
                برنامه اقساط ۳ مرحله‌ای هوشمند کاردو:
              </span>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="p-2 rounded-lg bg-background border">
                  <div className="text-[10px] text-muted-foreground">قسط ۱ (۳۰٪) — پیش‌پرداخت</div>
                  <strong className="text-primary font-mono block mt-1">
                    {money(Math.round((totalAmount - discount) * 0.3))}
                  </strong>
                  <span className="text-[9px] text-muted-foreground mt-0.5 block">شرط: شروع برش‌کاری اره</span>
                </div>

                <div className="p-2 rounded-lg bg-background border">
                  <div className="text-[10px] text-muted-foreground">قسط ۲ (۴۰٪) — مونتاژ کارگاه</div>
                  <strong className="text-primary font-mono block mt-1">
                    {money(Math.round((totalAmount - discount) * 0.4))}
                  </strong>
                  <span className="text-[9px] text-muted-foreground mt-0.5 block">شرط: اتمام CNC و مونتاژ</span>
                </div>

                <div className="p-2 rounded-lg bg-background border">
                  <div className="text-[10px] text-muted-foreground">قسط ۳ (۳۰٪) — تسویه نهایی</div>
                  <strong className="text-primary font-mono block mt-1">
                    {money(Math.round((totalAmount - discount) * 0.3))}
                  </strong>
                  <span className="text-[9px] text-muted-foreground mt-0.5 block">شرط: تحویل کلید و نصب</span>
                </div>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">شرایط و تعهدات قرارداد</label>
              <Textarea
                rows={2}
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
                className="mt-1 text-xs resize-none"
              />
            </div>

            <Button
              onClick={() => {
                if (orderId) {
                  saveContractMutation.mutate({
                    productionOrderId: orderId,
                    totalAmount,
                    discount,
                    warrantyMonths,
                    terms,
                  });
                }
              }}
              disabled={saveContractMutation.isPending || totalAmount <= 0}
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              <CheckCircle2 className="size-3.5" />
              {saveContractMutation.isPending ? "در حال ثبت..." : "تأیید و ایجاد قرارداد رسمی پروژه"}
            </Button>
          </div>
        ) : (
          /* حالت نمایش قرارداد موجود و مدیریت اقساط */
          <div className="flex flex-col gap-4 py-2 text-xs">
            {/* هشدار مسدودیت آزادسازی خودکار پس از ثبت پرداخت */}
            {releaseBlockedReason && (
              <div
                role="alert"
                className="p-3 rounded-xl border border-amber-500/50 bg-amber-500/10 text-amber-900 dark:text-amber-200 flex items-center gap-2"
              >
                <AlertTriangle className="size-5 text-amber-600 shrink-0" />
                <div>
                  <strong className="text-xs font-bold">آزادسازی خودکار خط تولید انجام نشد</strong>
                  <div className="text-[11px] mt-0.5">{releaseBlockedReason}</div>
                </div>
              </div>
            )}

            {/* بیعانه مقرر سفارش */}
            {depositRequired != null && (
              <div className="p-2.5 rounded-xl border border-blue-500/30 bg-blue-500/5 text-blue-900 dark:text-blue-200 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold">
                  بیعانه مقرر جهت آزادسازی خط تولید: <strong className="font-mono">{money(depositRequired)}</strong>
                </span>
                <span className="text-[11px] font-mono">
                  {contract.paidAmount >= depositRequired
                    ? "بیعانه تکمیل شده است"
                    : `مانده تا تکمیل بیعانه: ${money(Math.max(0, depositRequired - contract.paidAmount))}`}
                </span>
              </div>
            )}

            {/* هشدار توقف خط در صورت عدم تسویه مرحله جاری */}
            {contract.hasStageBlock && (
              <div className="p-3 rounded-xl border border-rose-500/50 bg-rose-500/10 text-rose-900 dark:text-rose-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="size-5 text-rose-600 shrink-0 animate-pulse" />
                  <div>
                    <strong className="text-xs font-bold">هشدار مالی کارگاه: مرحله متوقف است</strong>
                    <div className="text-[11px] mt-0.5 opacity-90">{contract.blockReason}</div>
                  </div>
                </div>
                <Button
                  size="sm"
                  onClick={() => setIsAddPaymentOpen(true)}
                  className="bg-rose-600 hover:bg-rose-700 text-white h-7 text-[10px] shrink-0"
                >
                  ثبت وصول قسط
                </Button>
              </div>
            )}

            {/* خلاصه مالی و پیشرفت تسویه */}
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="p-2.5 rounded-lg border bg-muted/30">
                <span className="text-[10px] text-muted-foreground">مبلغ کل قرارداد:</span>
                <div className="text-sm font-bold font-mono text-foreground mt-0.5">{money(contract.totalAmount)}</div>
              </div>
              <div className="p-2.5 rounded-lg border bg-emerald-500/5 border-emerald-500/20">
                <span className="text-[10px] text-emerald-700">مجموع پرداختی:</span>
                <div className="text-sm font-bold font-mono text-emerald-700 mt-0.5">{money(contract.paidAmount)}</div>
              </div>
              <div className="p-2.5 rounded-lg border bg-amber-500/5 border-amber-500/20">
                <span className="text-[10px] text-amber-700">مانده تسویه‌نشده:</span>
                <div className="text-sm font-bold font-mono text-amber-700 mt-0.5">{money(contract.remainingAmount || 0)}</div>
              </div>
              <div className="p-2.5 rounded-lg border bg-primary/5 border-primary/20 flex flex-col justify-between">
                <span className="text-[10px] text-muted-foreground">درصد تسویه:</span>
                <div className="text-sm font-bold font-mono text-primary">{toFa(paidPct)}٪</div>
              </div>
            </div>

            {/* تب‌های داخلی دیالوگ */}
            <div className="flex items-center justify-between border-b pb-2">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setActiveTab("milestones")}
                  className={cn(
                    "px-3 py-1 rounded-md transition-all",
                    activeTab === "milestones"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:bg-muted/50",
                  )}
                >
                  اقساط و مراحل کارگاه
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("payments")}
                  className={cn(
                    "px-3 py-1 rounded-md transition-all",
                    activeTab === "payments"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:bg-muted/50",
                  )}
                >
                  تاریخچه واریزی‌ها و چک‌ها ({toFa(contract.payments?.length || 0)})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("print")}
                  className={cn(
                    "px-3 py-1 rounded-md transition-all",
                    activeTab === "print"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:bg-muted/50",
                  )}
                >
                  نسخه چاپی رسمی قرارداد
                </button>
              </div>

              <Button
                size="sm"
                onClick={() => setIsAddPaymentOpen(true)}
                className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
              >
                <Plus className="size-3" />
                ثبت پرداخت / چک
              </Button>
            </div>

            {/* تب ۱: اقساط متصل به خط تولید */}
            {activeTab === "milestones" && (
              <div className="flex flex-col gap-2.5">
                {contract.milestones?.map((ms) => {
                  const isPaid = ms.status === "PAID";
                  const msPct = Math.round(ms.percentage);
                  return (
                    <Card
                      key={ms.id}
                      className={cn(
                        "p-3 border flex flex-col gap-2 transition-all",
                        isPaid ? "border-emerald-500/30 bg-emerald-500/5" : "border-border bg-card",
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className={cn(
                            "size-6 rounded-full flex items-center justify-center font-bold text-xs font-mono",
                            isPaid ? "bg-emerald-600 text-white" : "bg-muted text-muted-foreground",
                          )}>
                            {toFa(ms.stepNumber)}
                          </span>
                          <div>
                            <span className="font-bold text-xs text-foreground">{ms.title}</span>
                            <span className="text-[10px] text-muted-foreground block font-mono mt-0.5">
                              سهم: {toFa(msPct)}٪ | مبلغ: {money(ms.amount)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {isPaid ? (
                            <Badge className="bg-emerald-600 text-white text-[10px] gap-1">
                              <Check className="size-3" />
                              تسویه شد
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="border-amber-500/40 text-amber-700 bg-amber-500/10 text-[10px]">
                              مانده: {money(Math.max(0, ms.amount - ms.paidAmount))}
                            </Badge>
                          )}
                        </div>
                      </div>

                      {ms.notes && (
                        <div className="text-[10px] text-muted-foreground bg-muted/30 p-1.5 rounded">
                          {ms.notes}
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}

            {/* تب ۲: تاریخچه واریزی‌ها و چک‌های صیادی */}
            {activeTab === "payments" && (
              <div className="rounded-lg border overflow-hidden">
                <table className="w-full text-right text-xs">
                  <thead className="bg-muted/60 text-muted-foreground font-semibold border-b">
                    <tr>
                      <th className="p-2">تاریخ</th>
                      <th className="p-2">روش پرداخت</th>
                      <th className="p-2">مبلغ پرداختی</th>
                      <th className="p-2">شماره پیگیری / صیاد</th>
                      <th className="p-2">سررسید چک</th>
                      <th className="p-2">تأییدکننده</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y font-medium">
                    {contract.payments?.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-muted-foreground">
                          هنوز هیچ پرداختی برای این قرارداد ثبت نشده است.
                        </td>
                      </tr>
                    ) : (
                      contract.payments?.map((p) => (
                        <tr key={p.id} className="hover:bg-muted/30">
                          <td className="p-2 font-mono">{faDate(p.paidAt)}</td>
                          <td className="p-2">
                            <Badge variant="outline" className="text-[10px]">
                              {p.method === "CHEQUE" ? "چک صیادی" : p.method === "CARD_READER" ? "کارتخوان" : p.method === "TRANSFER" ? "کارت‌به‌کارت/پایا" : "نقدی"}
                            </Badge>
                          </td>
                          <td className="p-2 font-mono font-bold text-emerald-700">{money(p.amount)}</td>
                          <td className="p-2 font-mono text-[11px]">{p.trackingCode || p.chequeNumber || "—"}</td>
                          <td className="p-2 font-mono">{p.chequeDueDate ? faDate(p.chequeDueDate) : "—"}</td>
                          <td className="p-2 text-muted-foreground">{p.verifiedBy || "—"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* تب ۳: برگه رسمی چاپی قرارداد */}
            {activeTab === "print" && (
              <div className="p-4 border rounded-xl bg-card flex flex-col gap-3 font-sans text-xs">
                <div className="flex items-center justify-between border-b pb-2">
                  <div>
                    <h3 className="font-bold text-base text-primary">کاردو ERP — برگه رسمی قرارداد سفارش ساخت</h3>
                    <div className="text-[10px] text-muted-foreground">سیستم یکپارچه مدیریت تولید و مالی صنایع چوب</div>
                  </div>
                  <div className="text-left font-mono">
                    <div>شماره: {contract.contractNumber}</div>
                    <div className="text-muted-foreground">{toFa(new Date().toLocaleDateString("fa-IR"))}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] bg-muted/20 p-2.5 rounded-lg border">
                  <div>
                    <span className="text-muted-foreground">سفارش‌دهنده: </span>
                    <strong>{contract.productionOrder?.customerName || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">کارفرمای نهایی / ذینفع: </span>
                    <strong>{contract.productionOrder?.endClientName || "مشتری مستقیم"}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">عنوان پروژه: </span>
                    <strong>{contract.productionOrder?.projectTitle || "پروژه دکوراسیون"}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">گارانتی تعویض: </span>
                    <strong className="font-mono">{toFa(contract.warrantyMonths)} ماه</strong>
                  </div>
                </div>

                <div className="border-t pt-2">
                  <span className="font-bold text-xs block mb-1">جدول اقساط و شرایط تسویه مرحله‌ای:</span>
                  <div className="space-y-1 text-[11px]">
                    {contract.milestones?.map((m) => (
                      <div key={m.id} className="flex justify-between border-b border-dashed py-1">
                        <span>{m.title} ({toFa(Math.round(m.percentage))}٪):</span>
                        <strong className="font-mono">{money(m.amount)}</strong>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-8 pt-8 text-center text-xs">
                  <div>
                    <span className="font-bold">امضای کارفرما / خریدار:</span>
                    <div className="h-16 mt-2 border-b border-dashed"></div>
                  </div>
                  <div>
                    <span className="font-bold">امضا و مهر کارخانه کاردو:</span>
                    <div className="h-16 mt-2 border-b border-dashed"></div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 pt-3 border-t">
                  <Button
                    size="sm"
                    onClick={() => {
                      window.open(`/admin/print/contract/${orderId || contract.id}?size=a4`, "_blank");
                    }}
                    className="gap-2 font-bold bg-primary text-primary-foreground shadow-xs cursor-pointer"
                  >
                    <Printer className="size-4" />
                    <span>چاپ قرارداد رسمی A4 (سربرگ، شناسه ملی، کد ثبتی و مهر)</span>
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      window.open(`/admin/print/contract/${orderId || contract.id}?size=a5`, "_blank");
                    }}
                    className="gap-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <span>چاپ فرمت A5</span>
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="flex items-center justify-between gap-2 border-t pt-3">
          {contract ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                window.open(`/admin/print/contract/${orderId || contract.id}?size=a4`, "_blank");
              }}
              className="gap-1.5 text-xs font-bold text-primary hover:bg-primary/10"
            >
              <Printer className="size-3.5" />
              <span>نسخه چاپی رسمی (A4)</span>
            </Button>
          ) : <div />}
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} className="gap-2 text-xs font-bold">
            <ArrowRight className="size-4" />
            بازگشت به کارگاه
          </Button>
        </DialogFooter>
      </DialogContent>

      {/* مودال فرعی ثبت پرداخت / وصول چک */}
      <Dialog open={isAddPaymentOpen} onOpenChange={setIsAddPaymentOpen}>
        <DialogContent className="w-[96vw] max-w-none sm:max-w-3xl max-h-[94dvh] overflow-y-auto p-4 sm:p-6 border border-border shadow-2xl">
          <DialogHeader>
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <Banknote className="size-5 text-emerald-600" />
                <div>
                  <DialogTitle className="text-base font-bold">
                    ثبت واریز / وصول چک صیادی قسط
                  </DialogTitle>
                  <DialogDescription className="text-xs mt-0.5">
                    ثبت دریافت وجه نقد، فیش بانکی، کارتخوان یا چک صیادی مشتری
                  </DialogDescription>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsAddPaymentOpen(false)}
                className="gap-1.5 text-xs font-bold hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
            </div>
          </DialogHeader>

          <div className="flex flex-col gap-3 py-2 text-xs">
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">تخصیص به قسط مشخص</label>
              <select
                value={paymentMilestoneId}
                onChange={(e) => setPaymentMilestoneId(e.target.value)}
                className="mt-1 h-8 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                <option value="">تخصیص خودکار به اولین قسط باز</option>
                {contract?.milestones?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} (مانده: {money(Math.max(0, m.amount - m.paidAmount))})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">مبلغ واریزی ({unitLabel()}) *</label>
              <MoneyInput
                aria-label="مبلغ واریزی"
                value={paymentAmount}
                onChange={setPaymentAmount}
                className="mt-1 h-8 text-xs font-mono font-bold"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">روش پرداخت</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="mt-1 h-8 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                <option value="TRANSFER">کارت‌به‌کارت / حواله پایا و ساتنا</option>
                <option value="CARD_READER">دستگاه کارتخوان (POS)</option>
                <option value="CHEQUE">چک صیادی بنفش</option>
                <option value="CASH">وجه نقد</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground flex items-center justify-between">
                <span>حساب بانکی / صندوق مقصد کارگاه (الزامی) *</span>
                <span className="text-[10px] text-primary">ثبت مستقیم در خزانه‌داری</span>
              </label>
              <select
                aria-label="حساب بانکی مقصد"
                value={targetAccountId}
                onChange={(e) => setTargetAccountId(e.target.value)}
                className={cn(
                  "mt-1 h-8 w-full rounded-md border bg-background px-2 text-xs font-semibold",
                  !targetAccountId ? "border-amber-500/60" : "border-input"
                )}
              >
                <option value="">— لطفاً حساب یا صندوق مقصد را انتخاب کنید —</option>
                {treasuryAccounts
                  .filter((acc: any) => acc.isActive !== false)
                  .map((acc: any) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.accountType === "BANK" ? "بانک" : acc.accountType === "CASH" ? "صندوق" : "کارتخوان"} - موجودی: {money(acc.balance)})
                    </option>
                  ))}
              </select>
            </div>

            {paymentMethod === "CHEQUE" ? (
              <div className="space-y-2 p-2.5 rounded-lg border bg-amber-500/5 border-amber-500/20">
                <div>
                  <label className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">شناسه ۱۶ رقمی چک صیاد *</label>
                  <Input
                    placeholder="7894561230123456"
                    value={chequeNumber}
                    onChange={(e) => setChequeNumber(e.target.value)}
                    className="mt-1 h-8 text-xs font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-muted-foreground block mb-1">تاریخ سررسید چک (شمسی)</label>
                    <JalaliDateInput
                      value={chequeDueDate}
                      onChange={(val) => setChequeDueDate(val || "")}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-muted-foreground">نام بانک صادرکننده</label>
                    <Input
                      value={chequeBank}
                      onChange={(e) => setChequeBank(e.target.value)}
                      className="mt-1 h-8 text-xs"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">شماره پیگیری فیش یا تراکنش</label>
                <Input
                  placeholder="985612"
                  value={trackingCode}
                  onChange={(e) => setTrackingCode(e.target.value)}
                  className="mt-1 h-8 text-xs font-mono"
                />
              </div>
            )}

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">توضیحات مالی</label>
              <Input
                placeholder="واریز توسط کارفرما جهت قسط دوم..."
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                className="mt-1 h-8 text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsAddPaymentOpen(false)}>
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={paymentAmount <= 0 || recordPaymentMutation.isPending || !contract}
              onClick={() => {
                if (!targetAccountId) {
                  toast({
                    title: "انتخاب حساب مقصد الزامی است",
                    description: "لطفاً حساب یا صندوق مشخص‌شده در خزانه‌داری را قبل از ثبت انتخاب نمایید.",
                    variant: "destructive",
                  });
                  return;
                }
                if (contract) {
                  const generatedIdempotencyKey = `pay_${contract.id}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
                  recordPaymentMutation.mutate({
                    contractId: contract.id,
                    milestoneId: paymentMilestoneId || undefined,
                    amount: paymentAmount,
                    method: paymentMethod,
                    trackingCode,
                    chequeNumber: paymentMethod === "CHEQUE" ? chequeNumber : undefined,
                    chequeDueDate: paymentMethod === "CHEQUE" ? chequeDueDate : undefined,
                    chequeBank: paymentMethod === "CHEQUE" ? chequeBank : undefined,
                    notes: paymentNotes,
                    targetAccountId,
                    idempotencyKey: generatedIdempotencyKey,
                  });
                }
              }}
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              <CheckCircle2 className="size-3.5" />
              {recordPaymentMutation.isPending ? "در حال ثبت..." : "تأیید و ثبت در سوابق"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال آزادسازی اعتباری خط تولید با مجوز مدیر */}
      <Dialog
        open={isAuthorizeReleaseOpen}
        onOpenChange={(nextOpen) => {
          setIsAuthorizeReleaseOpen(nextOpen);
          if (nextOpen) {
            setReleaseDfmError(null);
            setAcknowledgeDfmWarnings(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg dir-rtl border border-amber-500/40 shadow-2xl">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="size-9 rounded-xl bg-amber-500/15 text-amber-700 flex items-center justify-center">
                <ShieldCheck className="size-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-foreground">
                  مجوز اعتباری آزادسازی خط تولید (مدیر)
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  آغاز فرآیند برش و ساخت بدون الزام به دریافت کامل بیعانه اولیه نقدی
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="flex flex-col gap-3 py-2 text-xs">
            {releaseDfmError && (
              <OrderDfmReleaseAlert
                dfmError={releaseDfmError}
                orderId={orderId}
                acknowledgeDfmWarnings={acknowledgeDfmWarnings}
                onAcknowledgeChange={setAcknowledgeDfmWarnings}
                onRetryRelease={() => authorizeReleaseMutation.mutate(true)}
                retrying={authorizeReleaseMutation.isPending}
              />
            )}

            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs">
              <strong>قاعده مالی کارگاه:</strong> صدور مجوز اعتباری، سفارش را از حالت پیش‌نویس (DRAFT) خارج و وارد صف ایستگاه‌ها می‌کند، اما بدهی مالی کارفرما/همکار در دفتر کل حفظ می‌شود و تسویه نشده تلقی می‌گردد.
            </div>

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">نام و سمت مدیر مجوزدهنده *</label>
              <Input
                value={releaseAuthorizedBy}
                onChange={(e) => setReleaseAuthorizedBy(e.target.value)}
                className="mt-1 h-8 text-xs font-semibold"
                placeholder="مهندس کامران شایسته (مدیر کارگاه)"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">دلیل و تعهد آزادسازی اعتباری *</label>
              <Textarea
                rows={2}
                value={releaseReason}
                onChange={(e) => setReleaseReason(e.target.value)}
                className="mt-1 text-xs resize-none"
                placeholder="شروع برشکاری با تعهد واریز بیعانه تا پایان هفته جاری..."
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsAuthorizeReleaseOpen(false)}>
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={authorizeReleaseMutation.isPending || !releaseAuthorizedBy.trim()}
              onClick={() => authorizeReleaseMutation.mutate(undefined)}
              className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 font-bold"
            >
              <ShieldCheck className="size-3.5" />
              {authorizeReleaseMutation.isPending ? "در حال صدور مجوز..." : "تأیید و آزادسازی خط تولید"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}
