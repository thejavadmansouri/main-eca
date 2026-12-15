"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  PackagePlus,
  Send,
  ScrollText,
  Receipt,
  Building2,
  Warehouse,
  History,
  Printer,
  Wallet,
  FileSpreadsheet,
} from "lucide-react";
import { toast } from "sonner";
import { exportStructuredExcel, printElementAsPdf } from "@/lib/document-export";

import { dispatchPurchasePutaway, getPurchase } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { money, qty as faQty, toFa } from "@/lib/format";
import { formatJalali } from "@/lib/jalali";
import { uuid } from "@/lib/uuid";
import { useAuthStore } from "@/lib/auth-store";
import { LoadingState, ErrorState } from "@/components/states";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  PURCHASE_STATUS_LABELS,
  SUPPLIER_PAY_METHOD_LABELS,
  type Purchase,
} from "@/lib/types";
import { WorkerPicker } from "@/app/admin/pos/_components/worker-picker";

const ALLOWED = ["ADMIN", "MANAGER"] as const;

const PUTAWAY_STATUS: Record<string, string> = {
  PENDING: "در انتظار",
  IN_PROGRESS: "در حال چیدن",
  COMPLETED: "تمام شده",
  CANCELLED: "لغو شده",
};

const PAYMENT_STATUS_META: Record<
  "SETTLED" | "OVERDUE" | "OPEN" | "CANCELLED",
  { label: string; className: string }
> = {
  SETTLED: {
    label: "تسویه‌شده (نقد/کارت)",
    className: "border-emerald-300 bg-emerald-500/10 text-emerald-700",
  },
  OVERDUE: {
    label: "سررسید گذشته (نیازمند تسویه)",
    className: "border-destructive/40 bg-destructive/10 text-destructive",
  },
  OPEN: {
    label: "باز / در جریان تسویه",
    className: "border-amber-400/50 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  },
  CANCELLED: {
    label: "ابطال‌شده",
    className: "border-border bg-muted text-muted-foreground",
  },
};

type EnrichedPurchase = Purchase & {
  paymentStatus?: "SETTLED" | "OVERDUE" | "OPEN" | "CANCELLED";
  vouchers?: Array<{
    id: string;
    number: number;
    sourceType: string;
    note?: string | null;
    createdAt: string;
  }>;
  supplierLedger?: {
    totalPurchases: number;
    invoiceCount: number;
    totalChequesCleared: number;
    totalChequesPending: number;
  } | null;
  supplier?: (Purchase["supplier"] & {
    phone?: string | null;
    contactName?: string | null;
    bankName?: string | null;
    bankAccount?: string | null;
    iban?: string | null;
  }) | null;
  warehouse?: { id: string; name: string; code: string } | null;
};

export default function PurchaseDetailPage() {
  const params = useParams<{ id: string }>();
  const qc = useQueryClient();
  const canUse = useAuthStore((s) => s.hasRole)(...ALLOWED);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const purchasePrintRef = React.useRef<HTMLDivElement>(null);

  const purchaseQ = useQuery({
    queryKey: ["purchase", params.id],
    queryFn: () => getPurchase(params.id),
    enabled: canUse && !!params.id,
  });

  const dispatch = useMutation({
    mutationFn: (args: { assignedToIds: string[]; note: string }) =>
      dispatchPurchasePutaway(params.id, {
        idempotencyKey: uuid(),
        assignedToIds: args.assignedToIds.length ? args.assignedToIds : undefined,
        note: args.note.trim() || undefined,
      }),
    onSuccess: async (task) => {
      await qc.invalidateQueries({ queryKey: ["purchase", params.id] });
      void qc.invalidateQueries({ queryKey: ["work-tasks"] });
      setPickerOpen(false);
      toast.success(
        `کار چیدن با ${toFa(task.totalItems)} قلم برای کارگر ارسال شد`,
      );
    },
    onError: (e) =>
      toast.error(
        e instanceof ApiException ? e.message : "ارسال برای چیدن ناموفق بود",
      ),
  });

  if (!canUse) {
    return <Card className="p-6 text-center text-muted-foreground">این بخش فقط برای مدیر است.</Card>;
  }

  if (purchaseQ.isLoading) return <LoadingState />;
  if (purchaseQ.isError || !purchaseQ.data) {
    return <ErrorState message="بارگذاری فاکتور خرید ناموفق بود." onRetry={() => purchaseQ.refetch()} />;
  }

  const p = purchaseQ.data as EnrichedPurchase;
  const lines = p.lines ?? [];
  const putawayTasks = p.putawayTasks ?? [];
  const activePutaway = putawayTasks.find((t) => t.status !== "CANCELLED");
  const stagingCount = lines.filter(
    (l) => l.location?.code?.startsWith("SYS-STAGE-") || l.location?.name === "انبار موقت",
  ).length;
  const placedCount = lines.length - stagingCount;
  const canDispatch =
    p.status === "CONFIRMED" && !activePutaway && stagingCount > 0;
  const payMeta =
    PAYMENT_STATUS_META[
      p.paymentStatus ?? (p.status === "CANCELLED" ? "CANCELLED" : "OPEN")
    ];
  const vouchers = p.vouchers ?? [];

  return (
    <div ref={purchasePrintRef} className="printable-doc flex flex-col gap-6">
      <PageHeader
        title={`جزئیات فاکتور خرید ${toFa(p.number)}`}
        description="اقلام، قیمت خرید، رسید انبار، دفتر تأمین‌کننده و اسناد مالی متصل"
        icon={PackagePlus}
        actions={
          <div className="no-print flex flex-wrap items-center gap-2">
            {canDispatch ? (
              <Button onClick={() => setPickerOpen(true)}>
                <Send className="me-2 h-4 w-4" />
                ارسال به کارگر برای چیدن
              </Button>
            ) : null}
            <Button
              variant="outline"
              onClick={() =>
                void exportStructuredExcel({
                  filename: `فاکتور-خرید-${p.number}`,
                  sheetName: "فاکتور خرید",
                  title: `فاکتور خرید ${p.number}`,
                  meta: [
                    ["تأمین‌کننده", p.supplier?.name || "مشخص نشده"],
                    ["انبار مقصد", p.warehouse ? `${p.warehouse.name} (${p.warehouse.code})` : "—"],
                    ["تاریخ", formatJalali(new Date(p.invoiceDate ?? p.createdAt))],
                    ["شماره فاکتور فروشنده", p.supplierRef ?? "—"],
                  ],
                  columns: [
                    { header: "ردیف", key: "row", width: 8 },
                    { header: "نام کالا", key: "name", width: 32 },
                    { header: "تعداد", key: "qty", width: 12 },
                    { header: "بهای واحد", key: "unitCost", width: 18 },
                    { header: "جمع", key: "lineTotal", width: 20 },
                  ],
                  rows: lines.map((l, idx) => ({
                    row: idx + 1,
                    name: l.product?.name || l.productId,
                    qty: l.quantity,
                    unitCost: l.unitPrice ?? 0,
                    lineTotal: Math.max(0, l.quantity * (l.unitPrice ?? 0)),
                  })),
                  summaryRows: [
                    ["جمع اقلام", p.subtotal],
                    ["تخفیف", p.discount],
                    ["مبلغ نهایی", p.total],
                  ],
                })
              }
              className="border-emerald-600/30 text-emerald-700 hover:bg-emerald-500/10"
            >
              <FileSpreadsheet className="me-2 h-4 w-4" />
              خروجی اکسل
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                void printElementAsPdf(purchasePrintRef.current, {
                  title: `فاکتور-خرید-${p.number}`,
                  pageSize: "A4",
                })
              }
            >
              <Printer className="me-2 h-4 w-4" />
              چاپ / PDF سند
            </Button>
            <Button asChild variant="outline">
              <Link href="/admin/vouchers">
                <ScrollText className="me-2 h-4 w-4" />
                دفاتر مالی و اسناد
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/admin/documents">
                <Receipt className="me-2 h-4 w-4" />
                سفارش‌ها و فاکتورها
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/admin/purchases">
                <ArrowRight className="me-2 h-4 w-4" />
                بازگشت
              </Link>
            </Button>
          </div>
        }
      />

      {/* کارت اطلاعات کلی سند */}
      <Card className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Info label="تاریخ" value={formatJalali(new Date(p.invoiceDate ?? p.createdAt))} />
        <Info
          label="تأمین‌کننده"
          value={
            p.supplier?.id ? (
              <Link
                className="text-primary underline-offset-4 hover:underline"
                href={`/admin/suppliers/${p.supplier.id}`}
              >
                {p.supplier.name}
              </Link>
            ) : (
              "مشخص نشده"
            )
          }
        />
        <Info label="انبار مقصد" value={p.warehouse ? `${p.warehouse.name} (${p.warehouse.code})` : "—"} />
        <Info label="شماره فاکتور فروشنده" value={p.supplierRef ?? "—"} />
        <Info
          label="نحوه تسویه"
          value={p.payMethod ? SUPPLIER_PAY_METHOD_LABELS[p.payMethod] : "—"}
        />
        <Info
          label="سررسید پرداخت"
          value={p.dueDate ? formatJalali(new Date(p.dueDate)) : "—"}
        />
        <Info
          label="وضعیت پرداخت"
          value={
            <Badge variant="outline" className={payMeta.className}>
              {payMeta.label}
            </Badge>
          }
        />
        <Info
          label="وضعیت سند"
          value={
            <Badge variant={p.status === "CANCELLED" ? "destructive" : "secondary"}>
              {PURCHASE_STATUS_LABELS[p.status] ?? p.status}
            </Badge>
          }
        />
      </Card>

      {/* خلاصه دفتر تأمین‌کننده، رسید انبار و اسناد مالی متصل */}
      <div className="grid gap-4 md:grid-cols-3">
        {/* ۱. دفتر تأمین‌کننده */}
        <Card className="space-y-2.5 p-4 text-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-bold">
              <Building2 className="h-4 w-4 text-primary" />
              دفتر تأمین‌کننده
            </div>
            {p.supplier?.id ? (
              <Link
                href={`/admin/suppliers/${p.supplier.id}`}
                className="text-xs text-primary hover:underline"
              >
                پرونده تأمین‌کننده
              </Link>
            ) : null}
          </div>
          {p.supplierLedger ? (
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">کل خریدهای تأییدشده:</span>
                <span className="font-mono font-semibold">{money(p.supplierLedger.totalPurchases)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">تعداد فاکتورهای ثبت‌شده:</span>
                <span className="font-semibold">{toFa(p.supplierLedger.invoiceCount)} فاکتور</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">چک‌های وصول‌شده:</span>
                <span className="font-mono text-emerald-700">{money(p.supplierLedger.totalChequesCleared)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">چک‌های در جریان:</span>
                <span className="font-mono text-amber-700">{money(p.supplierLedger.totalChequesPending)}</span>
              </div>
              {p.supplier?.iban || p.supplier?.bankAccount ? (
                <div className="border-t pt-1.5 text-[11px] text-muted-foreground" dir="ltr">
                  {p.supplier.bankName ? `${p.supplier.bankName} · ` : ""}
                  {p.supplier.iban ? `IR${p.supplier.iban}` : p.supplier.bankAccount}
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">اطلاعات دفتر حساب تأمین‌کننده در دسترس نیست.</p>
          )}
        </Card>

        {/* ۲. رسیدهای انبار */}
        <Card className="space-y-2.5 p-4 text-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-bold">
              <Warehouse className="h-4 w-4 text-primary" />
              رسید انبار و وضعیت چیدمان
            </div>
            <Link
              href="/admin/inventory?tab=stock"
              className="text-xs text-primary hover:underline"
            >
              موجودی انبار
            </Link>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">انبار دریافت‌کننده:</span>
              <span className="font-semibold">{p.warehouse?.name ?? "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">اقلام چیده‌شده در قفسه:</span>
              <span className="font-semibold text-emerald-700">{toFa(placedCount)} قلم</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">اقلام در انبار موقت:</span>
              <span className="font-semibold text-amber-700">{toFa(stagingCount)} قلم</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">جمع تعداد کل اقلام:</span>
              <span className="font-semibold">{toFa(lines.reduce((s, l) => s + l.quantity, 0))} واحد</span>
            </div>
          </div>
        </Card>

        {/* ۳. اسناد حسابداری و مالی متصل */}
        <Card className="space-y-2.5 p-4 text-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-bold">
              <Wallet className="h-4 w-4 text-primary" />
              اسناد حسابداری و خزانه
            </div>
            <Link href="/admin/treasury" className="text-xs text-primary hover:underline">
              خزانه‌داری و چک
            </Link>
          </div>
          {vouchers.length > 0 ? (
            <div className="space-y-1.5 text-xs">
              {vouchers.map((v) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between rounded-md border bg-muted/30 px-2.5 py-1.5"
                >
                  <div>
                    <span className="font-bold">سند #{toFa(v.number)}</span>
                    <span className="ms-1.5 text-muted-foreground">
                      ({v.sourceType === "PURCHASE_CANCEL" ? "ابطال خرید" : "ثبت خرید"})
                    </span>
                  </div>
                  <Link href="/admin/vouchers" className="text-primary hover:underline">
                    مشاهده در دفاتر
                  </Link>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-1.5 text-xs text-muted-foreground">
              <p>سند حسابداری خرید از طریق بخش دفاتر مالی قابل پیگیری است.</p>
              <Link href="/admin/vouchers" className="inline-block text-primary hover:underline">
                رفتن به دفاتر مالی و اسناد
              </Link>
            </div>
          )}
        </Card>
      </div>

      {putawayTasks.length > 0 ? (
        <Card className="space-y-3 p-4">
          <div className="text-sm font-semibold">کار چیدن</div>
          {putawayTasks.map((t) => {
            const names =
              t.assignees?.length
                ? t.assignees.map((a) => a.fullName)
                : t.assignedTo
                  ? [t.assignedTo.fullName]
                  : ["هر کارگر آزاد"];
            return (
              <div
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
              >
                <div>
                  <Badge variant="secondary">{PUTAWAY_STATUS[t.status] ?? t.status}</Badge>
                  <span className="ms-2 text-muted-foreground">
                    {names.join("، ")}
                  </span>
                </div>
                <div className="tabular-nums text-muted-foreground">
                  {toFa(t.doneItems)} / {toFa(t.totalItems)} قلم
                </div>
              </div>
            );
          })}
        </Card>
      ) : canDispatch ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <div>
            <div className="font-medium">{toFa(stagingCount)} قلم روی انبار موقت</div>
            <div className="text-muted-foreground">
              در صورت رسیدن بار، اقلام را برای چیدمان در قفسه‌ها به یک یا چند کارگر ارسال کنید تا هر قلم پس از جایگذاری ثبت شود.
            </div>
          </div>
          <Button onClick={() => setPickerOpen(true)}>
            <Send className="me-2 h-4 w-4" />
            ارسال به کارگر
          </Button>
        </Card>
      ) : null}

      <Card className="overflow-hidden p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>ردیف</TableHead>
              <TableHead>کالا</TableHead>
              <TableHead>کد</TableHead>
              <TableHead>مکان رسید</TableHead>
              <TableHead>تعداد</TableHead>
              <TableHead>قیمت واحد</TableHead>
              <TableHead>جمع</TableHead>
              <TableHead className="w-24 text-center">کاردکس</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((line, index) => {
              const net = Math.max(0, line.quantity * (line.unitPrice ?? 0));
              return (
                <TableRow key={line.id}>
                  <TableCell>{toFa(index + 1)}</TableCell>
                  <TableCell className="font-medium">
                    {line.product?.id ? (
                      <Link
                        href={`/admin/products/${encodeURIComponent(line.product.id)}`}
                        className="hover:text-primary hover:underline"
                      >
                        {line.product.name}
                      </Link>
                    ) : (
                      "محصول حذف‌شده"
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{line.product?.sku ?? "—"}</TableCell>
                  <TableCell>{line.location?.path ?? line.location?.name ?? "انبار موقت"}</TableCell>
                  <TableCell>{faQty(line.quantity)} {line.product?.unit ?? ""}</TableCell>
                  <TableCell>{money(line.unitPrice ?? 0)}</TableCell>
                  <TableCell>{money(net)}</TableCell>
                  <TableCell className="text-center">
                    {line.product?.id ? (
                      <Link
                        href={`/admin/inventory?tab=kardex&productId=${encodeURIComponent(line.product.id)}`}
                        className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                        title="مشاهده کاردکس کالا"
                      >
                        <History className="h-3.5 w-3.5" />
                        کاردکس
                      </Link>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      <Card className="ms-auto w-full max-w-sm space-y-2 p-4 text-sm">
        <Summary label="جمع اقلام" value={money(p.subtotal)} />
        <Summary label="تخفیف" value={money(p.discount)} />
        <Summary label="مبلغ نهایی" value={money(p.total)} strong />
        {p.note ? <div className="border-t pt-2 text-muted-foreground">یادداشت: {p.note}</div> : null}
      </Card>

      <WorkerPicker
        open={pickerOpen}
        itemCount={stagingCount || lines.length}
        pending={dispatch.isPending}
        title="ارسال برای چیدن"
        onPick={(ids, note) => dispatch.mutate({ assignedToIds: ids, note })}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return <div><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 font-medium">{value}</div></div>;
}

function Summary({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={`flex justify-between ${strong ? "border-t pt-2 text-base font-semibold" : ""}`}><span>{label}</span><span>{value}</span></div>;
}
