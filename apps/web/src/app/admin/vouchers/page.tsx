"use client";

import { usePageTab } from "@/hooks/use-page-tab";
import * as React from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ExternalLink,
  Layers,
  Plus,
  RotateCcw,
  Scale,
  ScrollText,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { LoadingState, ErrorState, EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/money-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DataTablePagination } from "@/components/data-table-pagination";
import { ActiveFilters, ListToolbar, type ActiveFilter } from "@/components/list-toolbar";
import { JalaliDateRangePicker } from "@/components/jalali-date-range-picker";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { sourceHrefFor } from "@/components/voucher-card";
import { useAuthStore } from "@/lib/auth-store";
import {
  apiFetch,
  createManualVoucher,
  getChartOfAccounts,
  getTreasuryAccounts,
  getVouchers,
} from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { faDate, faTime, money, toFa } from "@/lib/format";
import { uuid } from "@/lib/uuid";
import { cn } from "@/lib/utils";
import type {
  ManualVoucherLineInput,
  VoucherRow,
  VoucherSourceType,
} from "@/lib/types";

import { ReconciliationView } from "./reconciliation-view";
import { TrialBalanceView } from "./trial-balance-view";
import { GeneralLedgerView } from "./general-ledger-view";
import { ChartOfAccountsView } from "./chart-of-accounts-view";

/** برچسب فارسیِ نوع سند — با enum سمت سرور هماهنگ (تمام ۲۰ نوع). */
const SOURCE_LABELS: Record<string, string> = {
  SALE_INVOICE: "فاکتور فروش",
  SALE_CANCEL: "ابطال فاکتور",
  RECEIPT: "دریافت وجه",
  SALE_RETURN: "مرجوعی",
  SALE_CORRECTION: "اصلاحیه",
  PURCHASE_INVOICE: "فاکتور خرید",
  PURCHASE_CANCEL: "ابطال فاکتور خرید",
  CHEQUE_DEPOSIT: "سپردن چک به بانک",
  CHEQUE_BOUNCED: "برگشت چک",
  CHEQUE_CASHED: "وصول چک",
  CUSTOMER_PAYOUT: "پرداخت به مشتری",
  PAYMENT_REVERSAL: "برگشت پرداخت",
  PAYMENT_RECOMPOSE: "اصلاح نحوهٔ پرداخت",
  TREASURY_TRANSFER: "انتقال وجه خزانه",
  TREASURY_CHEQUE: "چک دستی خزانه",
  TREASURY_OPENING: "ماندهٔ افتتاحیهٔ خزانه",
  PROJECT_PAYMENT: "دریافت وجه قرارداد پروژه",
  PROJECT_CONTRACT: "قرارداد پروژه",
  MANUAL: "سند حسابداری دستی",
  PAYROLL_SALARY: "تسویه حقوق",
  PAYROLL_ADVANCE: "پرداخت مساعده",
  EMPLOYEE_RECEIPT: "دریافت / پرداخت وجه پرسنلی",
};

const PAGE_SIZE = 20;

const MANUAL_BLOCKED_CONTROL_ACCOUNTS = new Set([
  "CUSTOMERS",
  "SUPPLIERS",
  "CHEQUES",
  "CHEQUES_PAYABLE",
  "SALES",
  "SALES_RETURN",
  "DISCOUNT",
  "FINANCE_CHARGE",
]);

type VoucherRowWithReversal = VoucherRow & {
  reversedById?: string | null;
  reversedByNumber?: number | null;
};

/** جمعِ بدهکار/بستانکارِ یک سند — فقط جمعِ نمایشیِ خطوطی که سرور فرستاده. */
function totals(v: VoucherRow) {
  let debit = 0;
  let credit = 0;
  for (const l of v.lines) {
    debit += l.debit;
    credit += l.credit;
  }
  return { debit, credit };
}

const NUM = "text-end tabular-nums";

export default function VouchersPage() {
  const role = useAuthStore((s) => s.user?.role);
  const isManager = role === "ADMIN" || role === "MANAGER";
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = usePageTab("trial-balance", ["trial-balance", "journal", "general-ledger", "chart-of-accounts", "reconcile"], { ledger: "general-ledger", chart: "chart-of-accounts" });
  const [selectedLedgerAccount, setSelectedLedgerAccount] = React.useState("CUSTOMERS");
  const [selectedLedgerCustomerId, setSelectedLedgerCustomerId] = React.useState<string | undefined>(undefined);
  const [ledgerSelectionSeq, setLedgerSelectionSeq] = React.useState(0);

  const [sourceType, setSourceType] = React.useState<string>("");
  const [from, setFrom] = React.useState<string | undefined>(undefined);
  const [to, setTo] = React.useState<string | undefined>(undefined);
  const [page, setPage] = React.useState(1);
  const [expanded, setExpanded] = React.useState<Set<string>>(() => new Set());
  const [isManualOpen, setIsManualOpen] = React.useState(false);
  const [manualNote, setManualNote] = React.useState("");
  const [manualLines, setManualLines] = React.useState<ManualVoucherLineInput[]>([
    { account: "OPERATING_EXPENSE", debit: 0, credit: 0, note: "" },
    { account: "CASH", debit: 0, credit: 0, note: "" },
  ]);
  const [manualIdempotencyKey, setManualIdempotencyKey] = React.useState<string>(() => uuid());
  const [reverseTarget, setReverseTarget] = React.useState<VoucherRowWithReversal | null>(null);
  const [reverseNote, setReverseNote] = React.useState("");
  const [reverseIdempotencyKey, setReverseIdempotencyKey] = React.useState<string>(() => uuid());

  const manualFormSignature = React.useMemo(
    () =>
      JSON.stringify({
        note: manualNote.trim(),
        lines: manualLines.map((l) => ({
          account: l.account,
          debit: Number(l.debit || 0),
          credit: Number(l.credit || 0),
          treasuryAccountId: l.treasuryAccountId || null,
          customerId: l.customerId || null,
          note: (l.note || "").trim(),
        })),
      }),
    [manualNote, manualLines],
  );
  const prevManualSigRef = React.useRef(manualFormSignature);
  React.useEffect(() => {
    if (prevManualSigRef.current !== manualFormSignature) {
      prevManualSigRef.current = manualFormSignature;
      setManualIdempotencyKey(uuid());
    }
  }, [manualFormSignature]);

  const invalidateVoucherAndTreasuryCaches = React.useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["vouchers"] });
    queryClient.invalidateQueries({ queryKey: ["trial-balance"] });
    queryClient.invalidateQueries({ queryKey: ["general-ledger"] });
    queryClient.invalidateQueries({ queryKey: ["voucher-reconciliation"] });
    queryClient.invalidateQueries({ queryKey: ["treasury-accounts"] });
    queryClient.invalidateQueries({ queryKey: ["treasury-accounts-for-vouchers"] });
    queryClient.invalidateQueries({ queryKey: ["treasury-accounts-for-receipt"] });
    queryClient.invalidateQueries({ queryKey: ["treasury-account"] });
    queryClient.invalidateQueries({ queryKey: ["treasury-transactions"] });
  }, [queryClient]);

  const coaQuery = useQuery({
    queryKey: ["chart-of-accounts"],
    queryFn: getChartOfAccounts,
    enabled: isManager && isManualOpen,
  });

  const treasuryQuery = useQuery({
    queryKey: ["treasury-accounts-for-vouchers"],
    queryFn: getTreasuryAccounts,
    enabled: isManager && isManualOpen,
  });

  const accountOptions = React.useMemo(() => {
    const groups = coaQuery.data?.groups ?? [];
    const out: Array<{ code: string; moeinCode: string; label: string }> = [];
    for (const g of groups) {
      for (const k of g.kols) {
        for (const m of k.moeins) {
          if (MANUAL_BLOCKED_CONTROL_ACCOUNTS.has(m.fixedAccount)) continue;
          out.push({
            code: m.fixedAccount,
            moeinCode: m.moeinCode,
            label: `${m.moeinCode} — ${m.moeinName}`,
          });
        }
      }
    }
    return out;
  }, [coaQuery.data]);

  const manualTotals = React.useMemo(() => {
    let debit = 0;
    let credit = 0;
    for (const l of manualLines) {
      debit += Number(l.debit || 0);
      credit += Number(l.credit || 0);
    }
    return { debit, credit, diff: Math.abs(debit - credit) };
  }, [manualLines]);

  const manualValidLines = React.useMemo(
    () =>
      manualLines.filter(
        (l) =>
          !!l.account &&
          ((Number(l.debit || 0) > 0 && Number(l.credit || 0) === 0) ||
            (Number(l.credit || 0) > 0 && Number(l.debit || 0) === 0)),
      ),
    [manualLines],
  );

  const canSubmitManual =
    manualLines.length >= 2 &&
    manualValidLines.length === manualLines.length &&
    manualTotals.debit > 0 &&
    manualTotals.debit === manualTotals.credit;

  const createManualMutation = useMutation({
    mutationFn: () =>
      createManualVoucher({
        note: manualNote.trim() || undefined,
        idempotencyKey: manualIdempotencyKey,
        lines: manualLines.map((l) => ({
          account: l.account,
          debit: Number(l.debit || 0),
          credit: Number(l.credit || 0),
          ...(l.treasuryAccountId ? { treasuryAccountId: l.treasuryAccountId } : {}),
          ...(l.note?.trim() ? { note: l.note.trim() } : {}),
        })),
      }),
    onSuccess: (created) => {
      toast.success(`سند دستی شماره ${toFa(created.number)} ثبت شد.`);
      invalidateVoucherAndTreasuryCaches();
      setIsManualOpen(false);
      setManualNote("");
      setManualLines([
        { account: "OPERATING_EXPENSE", debit: 0, credit: 0, note: "" },
        { account: "CASH", debit: 0, credit: 0, note: "" },
      ]);
      setManualIdempotencyKey(uuid());
      setActiveTab("journal");
    },
    onError: (err: unknown) => {
      toast.error(
        err instanceof ApiException
          ? err.message
          : err instanceof Error
            ? err.message
            : "ثبت سند دستی ناموفق بود.",
      );
    },
  });

  const reverseManualMutation = useMutation({
    mutationFn: () => {
      if (!reverseTarget) throw new Error("سندی برای ابطال انتخاب نشده است.");
      return apiFetch<VoucherRowWithReversal>(
        `/vouchers/${encodeURIComponent(reverseTarget.id)}/reverse`,
        {
          method: "POST",
          body: {
            note: reverseNote.trim() || undefined,
            idempotencyKey: reverseIdempotencyKey,
          },
        },
      );
    },
    onSuccess: (reversed) => {
      toast.success(`سند معکوس شماره ${toFa(reversed.number)} صادر شد.`);
      invalidateVoucherAndTreasuryCaches();
      setReverseTarget(null);
      setReverseNote("");
      setReverseIdempotencyKey(uuid());
    },
    onError: (err: unknown) => {
      toast.error(
        err instanceof ApiException
          ? err.message
          : err instanceof Error
            ? err.message
            : "صدور سند معکوس ناموفق بود.",
      );
    },
  });

  const list = useQuery({
    queryKey: ["vouchers", sourceType, from, to, page],
    queryFn: () =>
      getVouchers({
        sourceType: (sourceType || undefined) as VoucherSourceType | undefined,
        from,
        to,
        page,
        limit: PAGE_SIZE,
      }),
    enabled: isManager && activeTab === "journal",
  });

  const hasFilter = sourceType !== "" || !!from || !!to;

  const reset = () => {
    setSourceType("");
    setFrom(undefined);
    setTo(undefined);
    setPage(1);
  };

  const activeFilters: ActiveFilter[] = [
    ...(sourceType
      ? [
          {
            key: "type",
            label: `نوع: ${SOURCE_LABELS[sourceType] ?? sourceType}`,
            onRemove: () => {
              setSourceType("");
              setPage(1);
            },
          },
        ]
      : []),
    ...(from
      ? [
          {
            key: "from",
            label: `از ${faDate(from)}`,
            onRemove: () => {
              setFrom(undefined);
              setPage(1);
            },
          },
        ]
      : []),
    ...(to
      ? [
          {
            key: "to",
            label: `تا ${faDate(to)}`,
            onRemove: () => {
              setTo(undefined);
              setPage(1);
            },
          },
        ]
      : []),
  ];

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handleSelectAccountForLedger = (acc: string, customerId?: string) => {
    setSelectedLedgerAccount(acc);
    setSelectedLedgerCustomerId(customerId);
    setLedgerSelectionSeq((s) => s + 1);
    setActiveTab("general-ledger");
  };

  const rows = list.data?.data ?? [];
  const meta = list.data?.meta;
  const pageTotals = rows.reduce(
    (acc, v) => {
      const t = totals(v);
      return { debit: acc.debit + t.debit, credit: acc.credit + t.credit };
    },
    { debit: 0, credit: 0 },
  );
  const pageBalanced = pageTotals.debit === pageTotals.credit;

  return (
    <div className="space-y-4">
      <PageHeader
        title="حسابداری و دفاتر مالی"
        description="دفتر روزنامه، تراز آزمایشی ۴ و ۸ ستونی، دفتر معین و ساختار کدینگ حسابداری استاندارد ایران"
        icon={ScrollText}
        actions={
          isManager ? (
            <Button
              size="sm"
              onClick={() => setIsManualOpen(true)}
              className="gap-1.5 text-xs h-8 font-bold"
            >
              <Plus className="size-3.5" />
              ثبت سند دستی
            </Button>
          ) : null
        }
      />

      {!isManager ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          این صفحه فقط برای مدیر (ADMIN / MANAGER) مجاز است.
        </Card>
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          dir="rtl"
          className="space-y-4"
        >
          <TabsList className="h-auto flex-wrap justify-start rounded-md border bg-muted/50 p-1">
            <TabsTrigger value="trial-balance" className="text-xs gap-1.5">
              <Scale className="h-3.5 w-3.5" />
              <span>تراز آزمایشی (۴ و ۸ ستونی)</span>
            </TabsTrigger>
            <TabsTrigger value="journal" className="text-xs gap-1.5">
              <ScrollText className="h-3.5 w-3.5" />
              <span>دفتر روزنامه (اسناد مالی)</span>
            </TabsTrigger>
            <TabsTrigger value="general-ledger" className="text-xs gap-1.5">
              <BookOpen className="h-3.5 w-3.5" />
              <span>دفتر کل و معین</span>
            </TabsTrigger>
            <TabsTrigger value="chart-of-accounts" className="text-xs gap-1.5">
              <Layers className="h-3.5 w-3.5" />
              <span>ساختار کدینگ حساب‌ها</span>
            </TabsTrigger>
            <TabsTrigger value="reconcile">کنترل مغایرت‌ها</TabsTrigger>
          </TabsList>
          <TabsContent value="reconcile"><ReconciliationView openLedger={handleSelectAccountForLedger} /></TabsContent>

          {/* تب ۱: تراز آزمایشی ۴ و ۸ ستونی */}
          <TabsContent value="trial-balance" className="mt-0">
            <TrialBalanceView
              onSelectAccountForLedger={handleSelectAccountForLedger}
            />
          </TabsContent>

          {/* تب ۲: دفتر روزنامه */}
          <TabsContent value="journal" className="mt-0 space-y-4">
            <div className="space-y-2">
              <ListToolbar
                actions={
                  meta ? (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {toFa(meta.total)} سند
                    </span>
                  ) : null
                }
              >
                <Select
                  value={sourceType || "all"}
                  onValueChange={(v) => {
                    setSourceType(v === "all" ? "" : v);
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="h-9 w-44" aria-label="نوع سند">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">همه‌ی انواع سند</SelectItem>
                    {Object.entries(SOURCE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <JalaliDateRangePicker
                  from={from}
                  to={to}
                  onChange={(range) => {
                    setFrom(range.from);
                    setTo(range.to);
                    setPage(1);
                  }}
                />
              </ListToolbar>

              <ActiveFilters filters={activeFilters} onClearAll={reset} />
            </div>

            {list.isLoading ? (
              <LoadingState label="در حال بارگذاری سندها..." />
            ) : list.isError ? (
              <ErrorState error={list.error} onRetry={() => list.refetch()} />
            ) : !rows.length ? (
              <EmptyState
                title="سندی یافت نشد"
                description={
                  hasFilter
                    ? "با این فیلترها سندی ثبت نشده است"
                    : "هنوز هیچ اکشن مالی ثبت نشده — با اولین فاکتور، اولین سند اینجا می‌نشیند"
                }
              />
            ) : (
              <>
                <Card className="overflow-hidden p-0 border shadow-2xs">
                  <Table containerClassName="max-h-[calc(100vh-17rem)] overflow-y-auto">
                    <TableHeader sticky className="bg-muted/60 text-2xs">
                      <TableRow>
                        <TableHead className="w-12">ردیف</TableHead>
                        <TableHead className="w-28">تاریخ</TableHead>
                        <TableHead className="w-24">شماره سند</TableHead>
                        <TableHead className="w-36">نوع سند</TableHead>
                        <TableHead>شرح</TableHead>
                        <TableHead className="w-44">طرف حساب / مرجع</TableHead>
                        <TableHead className={cn(NUM, "w-36")}>بدهکار</TableHead>
                        <TableHead className={cn(NUM, "w-36")}>بستانکار</TableHead>
                      </TableRow>
                    </TableHeader>

                    <TableBody>
                      {rows.map((v, i) => (
                        <VoucherLedgerRows
                          key={v.id}
                          voucher={v as VoucherRowWithReversal}
                          index={(page - 1) * PAGE_SIZE + i + 1}
                          open={expanded.has(v.id)}
                          onToggle={() => toggle(v.id)}
                          onReverse={(target) => {
                            setReverseTarget(target);
                            setReverseNote("");
                            setReverseIdempotencyKey(uuid());
                          }}
                        />
                      ))}
                    </TableBody>

                    <TableFooter className="sticky bottom-0 z-10 bg-muted/95 backdrop-blur font-bold text-xs">
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={6} className="font-bold">
                          <span className="flex flex-wrap items-center gap-2">
                            جمع این صفحه
                            {pageBalanced ? (
                              <span className="text-xs font-normal text-muted-foreground">
                                · تراز است
                              </span>
                            ) : (
                              <span className="text-xs font-semibold text-destructive">
                                · اختلاف {money(Math.abs(pageTotals.debit - pageTotals.credit))}
                              </span>
                            )}
                          </span>
                        </TableCell>
                        <TableCell className={cn(NUM, "font-bold text-emerald-700 dark:text-emerald-400 font-mono")}>
                          {money(pageTotals.debit)}
                        </TableCell>
                        <TableCell className={cn(NUM, "font-bold text-amber-700 dark:text-amber-400 font-mono")}>
                          {money(pageTotals.credit)}
                        </TableCell>
                      </TableRow>
                    </TableFooter>
                  </Table>
                </Card>

                {meta ? (
                  <DataTablePagination
                    page={meta.page}
                    totalPages={Math.max(1, Math.ceil(meta.total / meta.limit))}
                    onChange={setPage}
                  />
                ) : null}
              </>
            )}
          </TabsContent>

          {/* تب ۳: دفتر معین و کل */}
          <TabsContent value="general-ledger" className="mt-0">
            <GeneralLedgerView
              initialAccount={selectedLedgerAccount}
              initialCustomerId={selectedLedgerCustomerId}
              selectionKey={ledgerSelectionSeq}
            />
          </TabsContent>

          {/* تب ۴: ساختار کدینگ حساب‌ها */}
          <TabsContent value="chart-of-accounts" className="mt-0">
            <ChartOfAccountsView
              onSelectAccountForLedger={handleSelectAccountForLedger}
            />
          </TabsContent>
        </Tabs>
      )}

      {/* مودال ثبت سند حسابداری دستی */}
      <Dialog open={isManualOpen} onOpenChange={setIsManualOpen}>
        <DialogContent className="sm:max-w-3xl" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">ثبت سند حسابداری دستی</DialogTitle>
            <DialogDescription className="text-xs">
              حداقل ۲ سطر متوازن وارد کنید (جمع بدهکار باید دقیقاً برابر جمع بستانکار و بزرگ‌تر از صفر باشد). اسناد خودکار سیستم غیرقابل تغییر (append-only) باقی می‌مانند.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs">
            <div>
              <label className="font-bold block mb-1">شرح کلی سند</label>
              <Input
                value={manualNote}
                onChange={(e) => setManualNote(e.target.value)}
                placeholder="بابت اصلاح حساب، ثبت هزینه یا سند افتتاحیه..."
                className="h-9 text-xs"
              />
            </div>

            <div className="rounded-lg border overflow-hidden">
              <div className="bg-muted/50 px-3 py-2 flex items-center justify-between border-b">
                <span className="font-bold">ردیف‌های سند</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1"
                  onClick={() =>
                    setManualLines((prev) => [
                      ...prev,
                      { account: "CASH", debit: 0, credit: 0, note: "" },
                    ])
                  }
                >
                  <Plus className="size-3.5" />
                  افزودن ردیف
                </Button>
              </div>

              <div className="max-h-72 overflow-y-auto divide-y">
                {manualLines.map((line, idx) => {
                  const isTreasuryAccount = line.account === "CASH" || line.account === "BANK";
                  return (
                    <div key={idx} className="p-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-4 space-y-1">
                        <select
                          aria-label={`حساب ردیف ${idx + 1}`}
                          value={line.account}
                          onChange={(e) =>
                            setManualLines((prev) =>
                              prev.map((row, j) =>
                                j === idx
                                  ? { ...row, account: e.target.value, treasuryAccountId: undefined }
                                  : row,
                              ),
                            )
                          }
                          className="h-8.5 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
                        >
                          {accountOptions.length > 0 ? (
                            accountOptions.map((opt) => (
                              <option key={opt.code} value={opt.code}>
                                {opt.label}
                              </option>
                            ))
                          ) : (
                            <>
                              <option value="CASH">صندوق</option>
                              <option value="BANK">بانک</option>
                              <option value="STAFF_ADVANCE">مساعده و تنخواه پرسنل</option>
                              <option value="OPERATING_EXPENSE">هزینه‌های عملیاتی و پرسنلی</option>
                              <option value="OPENING_BALANCE">ماندهٔ افتتاحیه</option>
                            </>
                          )}
                        </select>
                        {isTreasuryAccount && (treasuryQuery.data?.length ?? 0) > 0 && (
                          <select
                            aria-label={`حساب خزانه ردیف ${idx + 1}`}
                            value={line.treasuryAccountId ?? ""}
                            onChange={(e) =>
                              setManualLines((prev) =>
                                prev.map((row, j) =>
                                  j === idx
                                    ? { ...row, treasuryAccountId: e.target.value || undefined }
                                    : row,
                                ),
                              )
                            }
                            className="h-7 w-full rounded-md border border-input bg-muted/40 px-2 text-[11px]"
                          >
                            <option value="">بدون حساب خزانه تفصیلی</option>
                            {(treasuryQuery.data ?? [])
                              .filter(
                                (a) =>
                                  a.isActive &&
                                  (line.account === "BANK"
                                    ? a.type === "BANK"
                                    : a.type !== "BANK"),
                              )
                              .map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.name}
                                </option>
                              ))}
                          </select>
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <MoneyInput
                          value={Number(line.debit || 0)}
                          placeholder="بدهکار"
                          onChange={(val) =>
                            setManualLines((prev) =>
                              prev.map((row, j) =>
                                j === idx ? { ...row, debit: val, credit: val > 0 ? 0 : row.credit } : row,
                              ),
                            )
                          }
                          className="h-8.5 text-xs font-mono"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <MoneyInput
                          value={Number(line.credit || 0)}
                          placeholder="بستانکار"
                          onChange={(val) =>
                            setManualLines((prev) =>
                              prev.map((row, j) =>
                                j === idx ? { ...row, credit: val, debit: val > 0 ? 0 : row.debit } : row,
                              ),
                            )
                          }
                          className="h-8.5 text-xs font-mono"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <Input
                          value={line.note ?? ""}
                          onChange={(e) =>
                            setManualLines((prev) =>
                              prev.map((row, j) => (j === idx ? { ...row, note: e.target.value } : row)),
                            )
                          }
                          placeholder="شرح ردیف..."
                          className="h-8.5 text-xs"
                        />
                      </div>

                      <div className="sm:col-span-1 flex justify-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={manualLines.length <= 2}
                          onClick={() =>
                            setManualLines((prev) => prev.filter((_, j) => j !== idx))
                          }
                          className="size-8 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="bg-muted/40 border-t px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                <div className="flex items-center gap-4">
                  <span>
                    جمع بدهکار:{" "}
                    <span className="font-mono text-emerald-700 dark:text-emerald-400">
                      {money(manualTotals.debit)}
                    </span>
                  </span>
                  <span>
                    جمع بستانکار:{" "}
                    <span className="font-mono text-amber-700 dark:text-amber-400">
                      {money(manualTotals.credit)}
                    </span>
                  </span>
                </div>
                {canSubmitManual ? (
                  <span className="text-emerald-600">سند متوازن و آماده ثبت است</span>
                ) : (
                  <span className="text-destructive">
                    {manualTotals.diff > 0
                      ? `اختلاف تراز: ${money(manualTotals.diff)}`
                      : "مقادیر بدهکار/بستانکار را تکمیل کنید"}
                  </span>
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsManualOpen(false)}>
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={!canSubmitManual || createManualMutation.isPending}
              onClick={() => createManualMutation.mutate()}
              className="font-bold"
            >
              {createManualMutation.isPending ? "در حال ثبت..." : "ثبت قطعی سند دستی"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال تایید ابطال (سند معکوس) سند دستی */}
      <Dialog
        open={!!reverseTarget}
        onOpenChange={(open) => {
          if (!open) setReverseTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              ابطال و صدور سند معکوس #{reverseTarget ? toFa(reverseTarget.number) : ""}
            </DialogTitle>
            <DialogDescription className="text-xs">
              یک سند معکوس با خطوط قرینه ثبت می‌شود و اثر خزانه (در صورت وجود) به‌صورت خودکار برگردانده می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div>
              <label className="font-bold block mb-1">علت ابطال (اختیاری)</label>
              <Input
                value={reverseNote}
                onChange={(e) => setReverseNote(e.target.value)}
                placeholder="بابت اصلاح اشتباه ثبت..."
                className="h-9 text-xs"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setReverseTarget(null)}
              disabled={reverseManualMutation.isPending}
            >
              انصراف
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={reverseManualMutation.isPending}
              onClick={() => reverseManualMutation.mutate()}
              className="font-bold gap-1.5"
            >
              <RotateCcw className="size-3.5" />
              {reverseManualMutation.isPending ? "در حال ثبت..." : "ثبت سند معکوس"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * یک سند در دفتر: ردیفِ سرصفحه (جمع بدهکار/بستانکار) + خطوطِ حساب‌ها وقتی باز است.
 * خطوط با تورفتگی زیر «شرح» می‌نشینند — همان شکلِ دفتر روزنامه‌ی کاغذی.
 */
function VoucherLedgerRows({
  voucher: v,
  index,
  open,
  onToggle,
  onReverse,
}: {
  voucher: VoucherRowWithReversal;
  index: number;
  open: boolean;
  onToggle: () => void;
  onReverse?: (v: VoucherRowWithReversal) => void;
}) {
  const { debit, credit } = totals(v);
  const balanced = debit === credit;
  const { href, label } = sourceHrefFor(v);
  const isReversal = !!v.reversesVoucherId;
  const isAlreadyReversed = !!v.reversedById;
  const canReverseManual =
    v.sourceType === "MANUAL" && !isReversal && !isAlreadyReversed && !!onReverse;
  const cp = v.counterparty;
  const linesId = `voucher-lines-${v.id}`;

  return (
    <>
      <TableRow
        className={cn("cursor-pointer", open && "bg-muted/40")}
        onClick={onToggle}
      >
        <TableCell className="tabular-nums text-muted-foreground text-2xs">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
            aria-expanded={open}
            aria-controls={linesId}
            aria-label={open ? "بستن خطوط سند" : "نمایش خطوط سند"}
            className="inline-flex items-center gap-1 rounded focus-visible:outline-2 focus-visible:outline-ring"
          >
            {open ? <ChevronDown className="size-3.5" /> : <ChevronLeft className="size-3.5" />}
            {toFa(index)}
          </button>
        </TableCell>
        <TableCell className="tabular-nums text-2xs">
          <div>{faDate(v.createdAt)}</div>
          <div className="text-3xs text-muted-foreground">{faTime(v.createdAt)}</div>
        </TableCell>
        <TableCell className="tabular-nums font-semibold text-2xs">
          {href ? (
            <Link
              href={href}
              onClick={(e) => e.stopPropagation()}
              title={label}
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              {toFa(v.number)}
              <ExternalLink className="size-3 opacity-60" />
            </Link>
          ) : (
            toFa(v.number)
          )}
        </TableCell>
        <TableCell>
          <div className="flex flex-wrap items-center gap-1">
            <Badge
              variant="outline"
              className={cn(
                "font-normal text-3xs px-1.5 py-0",
                isReversal && "border-destructive/40 text-destructive"
              )}
            >
              {v.sourceLabel}
            </Badge>
            {isAlreadyReversed && (
              <Badge variant="secondary" className="text-3xs px-1.5 py-0">
                ابطال‌شده
              </Badge>
            )}
            {canReverseManual && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-1.5 text-3xs text-destructive hover:bg-destructive/10"
                onClick={(e) => {
                  e.stopPropagation();
                  onReverse(v);
                }}
              >
                <RotateCcw className="size-3 me-1" />
                ابطال
              </Button>
            )}
          </div>
        </TableCell>
        <TableCell className="max-w-0 whitespace-normal">
          <span className="line-clamp-2 text-2xs">{v.note ?? "—"}</span>
          {!balanced ? (
            <span className="text-3xs font-semibold text-destructive">سند نامتوازن</span>
          ) : null}
        </TableCell>
        <TableCell className="whitespace-normal text-2xs">
          {cp ? (
            <Link
              href={cp.kind === "CUSTOMER" ? `/admin/customers/${cp.id}` : `/admin/suppliers/${cp.id}`}
              onClick={(e) => e.stopPropagation()}
              className="hover:underline font-medium"
            >
              {cp.name}
              <span className="ms-1 text-3xs text-muted-foreground">
                {cp.kind === "CUSTOMER" ? "(مشتری)" : "(تأمین‌کننده)"}
              </span>
            </Link>
          ) : (
            <span className="text-muted-foreground text-3xs">عمومی</span>
          )}
        </TableCell>
        <TableCell className={cn(NUM, "font-semibold font-mono text-emerald-700 dark:text-emerald-400")}>
          {money(debit)}
        </TableCell>
        <TableCell className={cn(NUM, "font-semibold font-mono text-amber-700 dark:text-amber-400")}>
          {money(credit)}
        </TableCell>
      </TableRow>

      {open
        ? v.lines.map((l, li) => (
            <TableRow
              key={`${v.id}-${li}`}
              id={li === 0 ? linesId : undefined}
              className="border-border/30 bg-muted/20 text-xs hover:bg-muted/30"
            >
              <TableCell colSpan={4} />
              {/* بستانکار در دفترِ سنتی با تورفتگیِ بیشتر نوشته می‌شود. */}
              <TableCell className={cn("whitespace-normal", l.credit > 0 ? "ps-10" : "ps-5")}>
                <span className="font-medium text-2xs">{l.accountLabel}</span>
                {l.note ? (
                  <span className="ms-2 text-3xs text-muted-foreground">{l.note}</span>
                ) : null}
              </TableCell>
              <TableCell />
              <TableCell className={cn(NUM, "text-muted-foreground font-mono text-2xs")}>
                {l.debit > 0 ? money(l.debit) : ""}
              </TableCell>
              <TableCell className={cn(NUM, "text-muted-foreground font-mono text-2xs")}>
                {l.credit > 0 ? money(l.credit) : ""}
              </TableCell>
            </TableRow>
          ))
        : null}
    </>
  );
}
