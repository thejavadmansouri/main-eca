"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from "@tanstack/react-query";

import { InvoiceStoryStrip } from "./_components/invoice-story-strip";
import { toast } from "sonner";
import { Search, Undo2, Factory, Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";

import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { ActiveFilters, ListToolbar } from "@/components/list-toolbar";
import { DataTablePagination } from "@/components/data-table-pagination";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { StatusBadge } from "@/components/status-badge";
import { InvoicePayBadge, balanceTextClass } from "@/components/finance-badges";
import { CustomerBalanceStrip } from "@/app/admin/pos/_components/customer-balance-strip";
import { ReceiptForm } from "@/components/receipt-form";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getCustomer } from "@/lib/api";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ReturnDialog } from "@/app/admin/pos/_components/return-dialog";
import { CorrectionDialog } from "@/app/admin/pos/_components/correction-dialog";
import { getInvoices, cancelInvoice, getInvoiceStory, getCrmLeads, getProductionOrders } from "@/lib/api";
import {
  faDate,
  faTime,
  money,
  toFa,
  rial,
  INVOICE_STATUS_LABELS,
} from "@/lib/format";
import { useAuthStore } from "@/lib/auth-store";
import type { Invoice } from "@/lib/types";

/**
 * فهرستِ همه‌ی فاکتورها — لنگرِ هابِ «اسناد فروش».
 *
 * تا حالا فاکتورها فقط داخلِ مودالِ «فاکتورهای امروز» در صندوق دیده می‌شدند و
 * راهی برای دیدنِ فاکتورهای روزهای قبل، جز از گزارش‌ها، نبود. این صفحه همان
 * فهرست است با جست‌وجو (نام/شماره/تلفن) و صفحه‌بندی.
 */
// برچسب‌ها از دیکشنری مرکزی می‌آیند — این صفحه حقِ نسخه‌برداریِ خودش را ندارد.
const STATUS_TABS = ["", "OPEN", "CONFIRMED", "RETURNED", "CANCELLED"].map(
  (key) => ({
    key,
    label: key === "" ? "همه" : (INVOICE_STATUS_LABELS[key] ?? key),
  }),
);

/** امروز به‌صورت «YYYY-MM-DD» محلی — ورودیِ فیلترهای تاریخ. */
function todayIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** پایانِ همان روز به‌صورت ISO — تا فیلترِ «تا تاریخ» کلِ آن روز را هم بگیرد. */
function endOfDay(iso: string): string {
  const d = new Date(iso);
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
}

/** داخلِ صفحه‌ی «اسناد» سرتیترِ خودش را نشان نمی‌دهد. */
export function InvoicesPanel({ embedded }: { embedded?: boolean } = {}) {
  const qc = useQueryClient();
  const canManage = useAuthStore((s) => s.hasRole("ADMIN", "MANAGER"));

  const [q, setQ] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  /** «مانده‌دار» — پایه‌ی پیگیریِ وصول، پرکاربردترین فیلترِ این صفحه. */
  const [hasDue, setHasDue] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [row, setRow] = React.useState(0);
  const router = useRouter();

  // مرجوعی، اصلاحیه و ابطال — از همین‌جا روی هر فاکتوری با سرچ، نه فقط فاکتورهای امروز.
  const [returning, setReturning] = React.useState<string | null>(null);
  const [correcting, setCorrecting] = React.useState<string | null>(null);
  const [cancelling, setCancelling] = React.useState<{
    id: string;
    number: number;
    total: number;
  } | null>(null);

  /*
   * نوارِ ماندهٔ مشتری زیرِ جدول — بخشِ دومِ طرحِ تأییدشده: هر جا حافظهٔ
   * فاکتور و وضعیت فاکتور دیده می‌شود، وضعیت مالی مشتری هم همان‌جاست.
   * ردیفِ فعال زیر نشانگر کیبورد نوار را می‌سازد؛ F6 از همان‌جا دریافت باز می‌کند.
   */
  const [receiving, setReceiving] = React.useState<{
    id: string; dueAmount: number;
    customerId: string;
    customerName: string;
    number: number;
  } | null>(null);
  const [receiptDone, setReceiptDone] = React.useState(false);

  const doCancel = useMutation({
    mutationFn: (v: { id: string; reason: string }) =>
      cancelInvoice(v.id, v.reason),
    onSuccess: (inv) => {
      toast.success(`فاکتور ${toFa(inv.number)} باطل شد — موجودی برگشت`);
      setCancelling(null);
      qc.invalidateQueries({ queryKey: ["invoices-list"] });
    },
    onError: () => toast.error("باطل‌کردن فاکتور ناموفق بود"),
  });

  // ورودی را کمی نگه می‌داریم تا هر ضربه‌ی کلید یک درخواست نزند.
  const [debouncedQ, setDebouncedQ] = React.useState("");
  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  /** هر فیلتر عوض شد به صفحهٔ ۱ برگرد — در همان دست‌کاره، نه در افکت. */
  const withPageReset =
    <A extends unknown[]>(fn: (...a: A) => void) =>
    (...a: A) => {
      fn(...a);
      setPage(1);
    };

  const list = useQuery({
    queryKey: ["invoices-list", debouncedQ, status, from, to, hasDue, page],
    queryFn: () =>
      getInvoices({
        q: debouncedQ || undefined,
        status: status || undefined,
        hasDue: hasDue ? ("true" as const) : undefined,
        from: from || undefined,
        // تا پایانِ همان روز، وگرنه فاکتورهای بعدازظهرِ روزِ «تا» جا می‌مانند.
        to: to ? endOfDay(to) : undefined,
        page,
        pageSize: 30,
      }),
    placeholderData: keepPreviousData,
  });

  const rows = list.data?.data ?? [];
  const meta = list.data?.meta;

  const crmLeadsQ = useQuery({
    queryKey: ["invoices-crm-leads"],
    queryFn: () => getCrmLeads({ includeArchived: false }),
    staleTime: 60_000,
  });

  const ordersQ = useQuery({
    queryKey: ["invoices-production-orders"],
    queryFn: () => getProductionOrders(),
    staleTime: 60_000,
  });

  const crmByCustomer = React.useMemo(() => {
    const map = new Map<string, { title: string; stage: string }>();
    for (const l of crmLeadsQ.data ?? []) {
      if (l.customerId && l.stage !== "LOST" && !map.has(l.customerId)) {
        map.set(l.customerId, { title: l.title, stage: l.stage });
      }
    }
    return map;
  }, [crmLeadsQ.data]);

  const orderByCustomer = React.useMemo(() => {
    const map = new Map<string, { code: string; status: string; progressPercent?: number }>();
    for (const o of ordersQ.data ?? []) {
      if (o.customerId && o.status !== "CANCELLED" && !map.has(o.customerId)) {
        map.set(o.customerId, { code: o.code, status: o.status, progressPercent: o.progressPercent });
      }
    }
    return map;
  }, [ordersQ.data]);

  const pendingWorkshopOrders = React.useMemo(
    () => (ordersQ.data ?? []).filter((o) => o.status === "IN_PROGRESS" || o.status === "PLANNED" || o.status === "QUALITY_CHECK"),
    [ordersQ.data],
  );
  const wonOrNegotiationLeads = React.useMemo(
    () => (crmLeadsQ.data ?? []).filter((l) => l.stage === "WON" || l.stage === "NEGOTIATION"),
    [crmLeadsQ.data],
  );

  /* ردیفِ فعال — نوارِ ماندهٔ مشتری زیر جدول از همین ساخته می‌شود. */
  const activeInv = rows[row];
  const receiptDetail = useQuery({
    queryKey: ["customer", receiving?.customerId],
    queryFn: () => getCustomer(receiving!.customerId),
    enabled: !!receiving,
  });

  /* خلاصهٔ مالی مشتریِ ردیفِ فعال — کلیدِ مشترک با پرونده؛ realtime تازه می‌شود. */
  const activeSummaryQuery = useQuery({
    queryKey: ["customer", activeInv?.customer?.id],
    queryFn: () => getCustomer(activeInv!.customer!.id),
    enabled: !!activeInv?.customer?.id,
  });
  const activeSummary = activeSummaryQuery.data?.summary;

  /*
   * سرگذشتِ فاکتورِ ردیفِ فعال — فاکتور/مرجوعی/اصلاحیه/دریافت با تاریخ، همه
   * از دفتر. `keepPreviousData` تا با بالا/پایین‌رفتنِ ردیف‌ها نوار نلرزد و
   * نوارِ قدیمی بماند تا عدد تازه بیاید.
   */
  const activeStoryQuery = useQuery({
    queryKey: ["invoice-story", activeInv?.id],
    queryFn: () => getInvoiceStory(activeInv!.id),
    enabled: !!activeInv?.id,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  /** ردیفِ فعال همیشه باید دیده شود — کیبورد خودش اسکرول نمی‌کند. */
  React.useEffect(() => {
    document
      .querySelector('[data-active-row="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [row, rows.length]);

  const openInPos = (inv?: Invoice) => {
    if (inv) router.push(`/admin/pos?edit=${inv.id}`);
  };

  return (
    /*
      یک سطر فیلتر، یک جدول، یک نوار کلید.
      سرصفحه، کارت، منوی سه‌نقطه‌ی هر ردیف و سه ردیفِ فیلترِ جدا حذف شدند:
      روی لپ‌تاپِ پیشخوان همه‌ی آن‌ها با هم نصفِ صفحه را می‌گرفتند.
    */
    <div
      tabIndex={-1}
      className={`flex flex-col outline-none ${embedded ? "min-h-0 flex-1" : "h-[calc(100vh-2.5rem)]"}`}
      onKeyDown={(e) => {
        if (returning || correcting || cancelling || receiving) return;
        const inv = rows[row];

        // F6 — دریافت از مشتریِ ردیفِ فعال، بدون ترکِ صفحه.
        if (e.key === "F6") {
          e.preventDefault();
          if (inv?.customer) {
            setReceiptDone(false);
            setReceiving({
              id: inv.id, dueAmount: inv.dueAmount,
              customerId: inv.customer.id,
              customerName: inv.customer.fullName ?? "",
              number: inv.number,
            });
          }
          return;
        }

        switch (e.key) {
          case "ArrowDown":
            e.preventDefault();
            setRow((r) => Math.min(r + 1, Math.max(rows.length - 1, 0)));
            return;
          case "ArrowUp":
            e.preventDefault();
            setRow((r) => Math.max(r - 1, 0));
            return;
          case "PageDown":
            e.preventDefault();
            setRow((r) => Math.min(r + 12, Math.max(rows.length - 1, 0)));
            return;
          case "PageUp":
            e.preventDefault();
            setRow((r) => Math.max(r - 12, 0));
            return;
          case "Enter":
            e.preventDefault();
            // Alt+Enter = مرجوعی، Alt+Shift+Enter = اصلاحیه — همان قاعده‌ی صندوق.
            // بدونِ این دومی، دیالوگِ اصلاحیه فقط از پنلِ صندوق باز می‌شد و
            // در فهرستِ فاکتورها مسیرِ صریحی نداشت.
            if (e.altKey && e.shiftKey) {
              if (canManage && inv && inv.status === "CONFIRMED") {
                setCorrecting(inv.id);
              }
            } else if (e.altKey) {
              if (canManage && inv) setReturning(inv.id);
            } else {
              openInPos(inv);
            }
            return;
        }

        if (!inv) return;

        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
          e.preventDefault();
          window.open(`/admin/print/invoice/${inv.id}`, "_blank");
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key === "Delete") {
          e.preventDefault();
          if (canManage && inv.status === "CONFIRMED") {
            setCancelling({ id: inv.id, number: inv.number, total: inv.total });
          }
        }
      }}
    >
      <div className="shrink-0 space-y-2 border-b px-3 py-2">
      <ListToolbar
        actions={
          <span className="text-xs tabular-nums text-muted-foreground">
            {meta ? `${toFa(meta.total)} فاکتور` : ""}
          </span>
        }
      >
        <div className="relative min-w-56 flex-1 basis-64">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={withPageReset((e: React.ChangeEvent<HTMLInputElement>) =>
              setQ(e.target.value),
            )}
            placeholder="نام مشتری، شماره فاکتور یا تلفن…"
            className="h-8 ps-9 text-sm"
          />
        </div>

        <select
          value={status}
          onChange={withPageReset((e: React.ChangeEvent<HTMLSelectElement>) =>
            setStatus(e.target.value),
          )}
          aria-label="وضعیت"
          className="h-8 rounded-md border bg-background px-2 text-sm"
        >
          {STATUS_TABS.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={withPageReset(() => setHasDue((v) => !v))}
          className={`h-8 rounded-md border px-3 text-sm font-medium ${
            hasDue
              ? "border-warning bg-warning/10 text-warning"
              : "bg-background"
          }`}
        >
          مانده‌دار
        </button>

        <button
          type="button"
          onClick={withPageReset(() => {
            const t = todayIso();
            setFrom(t);
            setTo(t);
          })}
          className="h-8 rounded-md border bg-background px-3 text-sm font-medium"
        >
          امروز
        </button>

        <JalaliDateInput value={from} onChange={withPageReset(setFrom)} />
        <JalaliDateInput value={to} onChange={withPageReset(setTo)} />

      </ListToolbar>

      {/* چیپِ هر فیلتر همان setterِ کنترلِ خودش را صدا می‌زند؛ «پاک کردن همه» همان دکمهٔ قبلی است. */}
      <ActiveFilters
        filters={[
          ...(status
            ? [
                {
                  key: "status",
                  label: `وضعیت: ${INVOICE_STATUS_LABELS[status] ?? status}`,
                  onRemove: withPageReset(() => setStatus("")),
                },
              ]
            : []),
          ...(hasDue
            ? [
                {
                  key: "hasDue",
                  label: "مانده‌دار",
                  onRemove: withPageReset(() => setHasDue(false)),
                },
              ]
            : []),
          ...(from
            ? [
                {
                  key: "from",
                  label: `از: ${faDate(from)}`,
                  onRemove: withPageReset(() => setFrom("")),
                },
              ]
            : []),
          ...(to
            ? [
                {
                  key: "to",
                  label: `تا: ${faDate(to)}`,
                  onRemove: withPageReset(() => setTo("")),
                },
              ]
            : []),
        ]}
        onClearAll={withPageReset(() => {
          setHasDue(false);
          setFrom("");
          setTo("");
          setStatus("");
        })}
      />
      {(pendingWorkshopOrders.length > 0 || wonOrNegotiationLeads.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-2.5 py-1.5 text-xs">
          {pendingWorkshopOrders.length > 0 && (
            <button
              type="button"
              onClick={() => router.push("/admin/documents")}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-500/15"
            >
              <Factory className="size-3.5" />
              <span>{toFa(pendingWorkshopOrders.length)} سفارش کارگاه در حال ساخت</span>
            </button>
          )}
          {wonOrNegotiationLeads.length > 0 && (
            <button
              type="button"
              onClick={() => router.push("/admin/crm")}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/15"
            >
              <Target className="size-3.5" />
              <span>{toFa(wonOrNegotiationLeads.length)} فرصت CRM آماده تسویه/قرارداد</span>
            </button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ms-auto h-6 px-2 text-[11px]"
            onClick={() => router.push("/admin/pos")}
          >
            صدور فاکتور جدید در صندوق
          </Button>
        </div>
      )}
      </div>

      {list.isError ? (
        <div className="min-h-0 flex-1 overflow-auto p-3">
          <ErrorState onRetry={() => list.refetch()} />
        </div>
      ) : !rows.length ? (
        <div className="min-h-0 flex-1 overflow-auto p-3">
          {list.isFetching ? (
            <LoadingState />
          ) : (
            <EmptyState
              title={debouncedQ ? "فاکتوری پیدا نشد" : "هنوز فاکتوری ثبت نشده"}
            />
          )}
        </div>
      ) : (
        <Table containerClassName="min-h-0 flex-1 overflow-y-auto">
          <TableHeader sticky>
            <TableRow className="hover:bg-transparent">
              <TableHead className="h-9 w-20 px-2 text-xs font-bold">شماره</TableHead>
              <TableHead className="h-9 w-24 px-2 text-xs font-bold">تاریخ</TableHead>
              <TableHead className="h-9 w-16 px-2 text-xs font-bold">ساعت</TableHead>
              <TableHead className="h-9 px-2 text-xs font-bold">مشتری</TableHead>
              <TableHead className="h-9 w-28 px-2 text-xs font-bold">وضعیت</TableHead>
              <TableHead
                className="h-9 w-32 px-2 text-end text-xs font-bold tabular-nums"
                title="مبلغِ فعلیِ فاکتور — پس از کسرِ مرجوعی‌ها و افزودنِ اصلاحیه‌ها"
              >
                مبلغ
              </TableHead>
              <TableHead
                className="h-9 w-32 px-2 text-end text-xs font-bold tabular-nums"
                title="ماندهٔ پرداخت‌نشدهٔ همین فاکتور"
              >
                مانده
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((inv, i) => (
              <TableRow
                key={inv.id}
                data-active-row={i === row}
                onMouseEnter={() => setRow(i)}
                onClick={() => openInPos(inv)}
                title="باز کردن این فاکتور در صندوق برای ویرایش"
                className={`cursor-pointer odd:bg-muted/25 ${
                  inv.status === "CANCELLED" ? "opacity-60" : ""
                }`}
              >
                <TableCell className="px-2 py-1.5 font-bold tabular-nums">
                  {toFa(inv.number)}
                </TableCell>
                <TableCell className="px-2 py-1.5 tabular-nums text-muted-foreground">
                  {faDate(inv.createdAt)}
                </TableCell>
                <TableCell className="px-2 py-1.5 tabular-nums text-muted-foreground">
                  {faTime(inv.createdAt)}
                </TableCell>
                <TableCell className="max-w-0 truncate px-2 py-1.5">
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="truncate">{inv.customer?.fullName ?? "نقدی گذری"}</span>
                    {inv.customer?.id && crmByCustomer.get(inv.customer.id) && (
                      <Badge variant="outline" className="shrink-0 border-primary/30 bg-primary/5 text-[10px] text-primary">
                        CRM
                      </Badge>
                    )}
                    {inv.customer?.id && orderByCustomer.get(inv.customer.id) && (
                      <Badge variant="outline" className="shrink-0 border-amber-500/30 bg-amber-500/10 text-[10px] text-amber-700">
                        سفارش {orderByCustomer.get(inv.customer.id)!.code}
                      </Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell className="px-2 py-1.5 whitespace-normal">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge kind="invoice" status={inv.status} />
                    {/* وضعیت پرداخت — پرداخت کامل/نسیه/معوق، از دیکشنری مالی. */}
                    <InvoicePayBadge invoice={inv} />
                    {inv.hasReturns && (
                      <Undo2 className="size-3.5 text-warning" />
                    )}
                  </div>
                </TableCell>
                <TableCell
                  className="px-2 py-1.5 text-end font-semibold tabular-nums"
                  title="مبلغِ فعلیِ فاکتور — پس از کسرِ مرجوعی‌ها و افزودنِ اصلاحیه‌ها"
                >
                  {money(inv.total)}
                </TableCell>
                <TableCell
                  title="ماندهٔ پرداخت‌نشدهٔ همین فاکتور"
                  className={`px-2 py-1.5 text-end font-bold tabular-nums ${
                    inv.dueAmount > 0
                      ? balanceTextClass(inv.dueAmount)
                      : "text-muted-foreground"
                  }`}
                >
                  {inv.dueAmount > 0 ? money(inv.dueAmount) : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {/*
        نوارِ وضعیت مالی مشتری — برای ردیفِ فعال، همان طرحِ تأییدشده: هر جا
        فاکتور دیده می‌شود، بدهکاری مشتری هم همان‌جاست. مشتریِ نقدیِ گذری نوار ندارد.
      */}
      {activeInv?.customer && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t bg-card px-3 py-1.5">
          <span className="whitespace-nowrap text-sm font-bold">
            {activeInv.customer.fullName}
          </span>
          <CustomerBalanceStrip
            totalDue={activeSummary?.totalDue ?? 0}
            overdue={activeSummary?.overdue ?? 0}
            invoiceDue={activeInv.dueAmount}
            chequesInHand={activeSummary?.chequesInHandCount ?? 0}
          />
          <Button
            type="button"
            variant="outline"
            className="ms-auto h-7 gap-1.5 px-3 text-xs font-bold"
            onClick={() => {
              setReceiptDone(false);
              setReceiving({
              id: activeInv.id, dueAmount: activeInv.dueAmount,
              customerId: activeInv.customer!.id,
                customerName: activeInv.customer!.fullName ?? "",
                number: activeInv.number,
              });
            }}
          >
            دریافت از مشتری
            <kbd className="rounded border bg-muted px-1 text-[10px]">F6</kbd>
          </Button>
        </div>
      )}

      {/* سرگذشتِ فاکتورِ فعال — «این فاکتور چه شد و چرا مانده‌اش این عدد است» */}
      {activeInv && (
        <InvoiceStoryStrip
          story={activeStoryQuery.data}
          loading={activeStoryQuery.isFetching}
        />
      )}

      <div className="flex shrink-0 items-center gap-x-5 overflow-x-auto whitespace-nowrap border-t bg-muted/40 px-3 py-1 text-xs text-muted-foreground">
        {(
          [
            ["↑↓", "حرکت"],
            ["Enter", "ویرایش در صندوق"],
            ...(canManage ? [["Alt+Enter", "مرجوعی"]] : []),
            ...(canManage ? [["Alt+Shift+Enter", "اصلاحیه"]] : []),
            ["F6", "دریافت از مشتری"],
            ["Ctrl+P", "چاپ"],
            ...(canManage ? [["Ctrl+Del", "ابطال"]] : []),
          ] as [string, string][]
        ).map(([k, label]) => (
          <span key={k} className="flex items-center gap-1.5">
            <kbd className="rounded border bg-background px-1.5 py-0.5 font-sans text-[11px]">
              {k}
            </kbd>
            {label}
          </span>
        ))}

        {meta ? (
          <span className="ms-auto">
            <DataTablePagination
              className="mt-0 [&_a]:h-7 [&_a]:min-w-7 [&_li>*]:text-xs"
              page={page}
              totalPages={meta.pageCount}
              onChange={setPage}
            />
          </span>
        ) : null}
      </div>

      <ReturnDialog
        invoiceId={returning}
        onClose={() => setReturning(null)}
        onDone={() => qc.invalidateQueries({ queryKey: ["invoices-list"] })}
      />

      <CorrectionDialog
        invoiceId={correcting}
        onClose={() => setCorrecting(null)}
        onDone={() => qc.invalidateQueries({ queryKey: ["invoices-list"] })}
      />

      <ConfirmDialog
        open={!!cancelling}
        onOpenChange={(v) => {
          if (!v) setCancelling(null);
        }}
        title={
          cancelling
            ? `ابطال فاکتور ${toFa(cancelling.number)}؟`
            : "ابطال فاکتور؟"
        }
        description={
          cancelling
            ? `مبلغ ${rial(cancelling.total)} — موجودی کالاها به انبار برمی‌گردد. این کار برگشت‌ناپذیر است.`
            : undefined
        }
        destructive
        requireReason
        reasonPlaceholder="دلیل ابطال (اجباری) — مشتری منصرف شد"
        confirmText="بله، باطل کن"
        loading={doCancel.isPending}
        onConfirm={(reason) =>
          cancelling &&
          doCancel.mutate({ id: cancelling.id, reason: reason ?? "" })
        }
      />

      {/*
        دریافت از مشتری — همان فرمِ مشترکِ چندروشه (نقد/کارت/چک در یک رسید).
        ماندهٔ کل از خلاصهٔ مشتری می‌آید؛ مازادِ تایپی خودِ فرم تأیید می‌خواهد.
      */}
      <Dialog
        open={!!receiving}
        onOpenChange={(v) => {
          if (!v) setReceiving(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {receiving
                ? `دریافت از «${receiving.customerName}» — فاکتور ${toFa(receiving.number)}`
                : ""}
            </DialogTitle>
          </DialogHeader>
          {receiving &&
            (receiptDone ? (
              <p className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm">
                دریافت ثبت شد — ماندهٔ نوار زیر جدول همان لحظه تازه می‌شود.
              </p>
            ) : (
              <ReceiptForm
                customerId={receiving.customerId}
                invoice={receiving}
                totalDue={Math.max(
                  0,
                  receiptDetail.data?.summary?.totalDue ?? 0,
                )}
                chequeRateBp={receiptDetail.data?.chequeRateBp}
                chequeRateMode={receiptDetail.data?.chequeRateMode}
                onDone={() => {
                  qc.invalidateQueries({ queryKey: ["invoices-list"] });
                  qc.invalidateQueries({
                    queryKey: ["customer", receiving.customerId],
                  });
                  setReceiptDone(true);
                }}
              />
            ))}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** مسیرِ مستقل — پیوندهای قدیمی نباید بشکنند. */
export default function InvoicesPage() {
  return <InvoicesPanel />;
}
