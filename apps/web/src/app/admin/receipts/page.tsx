"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { HandCoins, User, ArrowDownLeft, ArrowUpRight, Search, Receipt } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { LoadingState, ErrorState, EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { Money } from "@/components/money";
import { ReceiptForm } from "@/components/receipt-form";
import { PayoutForm } from "@/components/payout-form";
import { getCustomer, searchCustomers, getReceipt, getReceipts, getPayouts } from "@/lib/api";
import { amount, faDate, money, toFa, PAYMENT_LABELS } from "@/lib/format";
import type { Customer } from "@/lib/types";
import { cn } from "@/lib/utils";

import { CustomerPicker } from "../pos/_components/customer-picker";

export function ReceiptsPanel({
  embedded,
  initialTab = "receipts",
}: {
  embedded?: boolean;
  initialTab?: "receipts" | "payouts";
} = {}) {
  const searchParams = useSearchParams();
  const receiptId = searchParams?.get("receiptId");
  const receiptDetail = useQuery({ queryKey: ["receipt-detail", receiptId], queryFn: () => getReceipt(receiptId!), enabled: !!receiptId });
  const tabParam = searchParams?.get("tab");
  const [activeTab, setActiveTab] = React.useState<"receipts" | "payouts">(
    tabParam === "payouts" ? "payouts" : initialTab,
  );

  const qc = useQueryClient();

  const [customer, setCustomer] = React.useState<Customer | null>(null);
  const [showPicker, setShowPicker] = React.useState(false);

  // پروفایل مشتری
  const profile = useQuery({
    queryKey: ["customer", customer?.id],
    queryFn: () => getCustomer(customer!.id),
    enabled: !!customer?.id,
  });

  // لیست آخرین رسیدها
  const receiptsList = useQuery({
    queryKey: ["receipts", customer?.id],
    queryFn: () => getReceipts({ customerId: customer?.id, limit: 20 }),
    enabled: activeTab === "receipts",
  });

  // لیست آخرین پرداخت‌ها
  const payoutsList = useQuery({
    queryKey: ["payouts", customer?.id],
    queryFn: () => getPayouts({ customerId: customer?.id, limit: 20 }),
    enabled: activeTab === "payouts",
  });

  // لیست مشتریان بستانکار برای تب تسویه
  const creditorsQuery = useQuery({
    queryKey: ["customers-creditors"],
    queryFn: () => searchCustomers("", 100),
    enabled: activeTab === "payouts" && !customer,
  });

  const totalDue = profile.data?.summary?.totalDue ?? 0;
  const credit = totalDue < 0 ? -totalDue : 0;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["customer"] });
    qc.invalidateQueries({ queryKey: ["receipts"] });
    qc.invalidateQueries({ queryKey: ["payouts"] });
    qc.invalidateQueries({ queryKey: ["customers-creditors"] });
  };

  const chequesOf = (r: { payments?: { method: string; cheque?: { number: string } | null }[] }) =>
    (r.payments ?? []).filter((p) => p.method === "CHEQUE" && p.cheque);

  return (
    <div className={cn("space-y-5 p-4 sm:p-6", embedded ? "p-0" : "")}>
      {receiptId && <Card className="space-y-2 p-4">
        {receiptDetail.isLoading && <p>در حال دریافت رسید…</p>}
        {receiptDetail.isError && <p role="alert">دریافت رسید ناموفق بود.</p>}
        {receiptDetail.data && <><h2 className="font-bold">تخصیص رسید {toFa(receiptDetail.data.number)} · {amount(receiptDetail.data.amount)}</h2>
          {receiptDetail.data.allocations?.map(a => <div key={a.id}>
            <Link className="underline" href={`/admin/invoices/${a.invoice.id}`}>فاکتور {toFa(a.invoice.number)}</Link> · سهم این رسید {amount(a.amount)}
            {a.dueAfter != null && <> · مانده قبل {amount(a.dueAfter + a.amount)} · مانده بعد {amount(a.dueAfter)}</>}
          </div>)}
          <p>مبلغ تخصیص‌نیافته به فاکتورها {amount(receiptDetail.data.amount - (receiptDetail.data.allocations ?? []).reduce((sum, a) => sum + a.amount, 0))}</p>
        </>}
      </Card>}
      {!embedded && (
        <PageHeader
          title="دریافت و پرداخت"
          description="ثبت دریافت وجه نقد و چک از مشتریان و تسویه حساب بستانکاری‌ها"
          icon={Receipt}
        />
      )}

      {/* تب‌بار دریافت و پرداخت */}
      <div className="flex items-center gap-1.5 rounded-lg bg-muted/60 p-1 border w-fit">
        <button
          type="button"
          onClick={() => setActiveTab("receipts")}
          className={cn(
            "flex items-center gap-2 rounded-md px-4 py-2 text-xs font-bold transition-all cursor-pointer",
            activeTab === "receipts"
              ? "bg-background text-foreground shadow-xs ring-1 ring-border/50"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <ArrowDownLeft className="size-4 text-emerald-600" />
          دریافت وجه (رسید)
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("payouts")}
          className={cn(
            "flex items-center gap-2 rounded-md px-4 py-2 text-xs font-bold transition-all cursor-pointer",
            activeTab === "payouts"
              ? "bg-background text-foreground shadow-xs ring-1 ring-border/50"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <ArrowUpRight className="size-4 text-rose-600" />
          پرداخت و تسویه (بستانکاری)
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[22rem_1fr]">
        {/* ستون انتخاب مشتری و فرم عملیاتی */}
        <div className="h-fit space-y-4">
          <Card className="border shadow-xs">
            <CardHeader className="border-b bg-muted/20 pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <User className="size-4 text-primary" />
                  طرف حساب
                </CardTitle>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowPicker(true)}
                  className="h-8 text-xs font-semibold gap-1.5"
                >
                  <Search className="size-3.5" />
                  {customer ? "تغییر مشتری" : "انتخاب مشتری"}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              {customer ? (
                <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-sm text-foreground">{customer.fullName}</p>
                    <span className="text-xs font-mono text-muted-foreground" dir="ltr">
                      {customer.phones?.[0]?.phone ? toFa(customer.phones[0].phone) : "بدون شماره"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t pt-2 text-xs">
                    <span className="text-muted-foreground">وضعیت حساب:</span>
                    <b
                      className={cn(
                        "font-mono font-bold",
                        totalDue > 0
                          ? "text-amber-600"
                          : totalDue < 0
                            ? "text-emerald-600"
                            : "text-foreground",
                      )}
                    >
                      {totalDue === 0 ? "تسویه حساب کامل" : `${money(Math.abs(totalDue))} ${totalDue > 0 ? "بدهکار" : "بستانکار"}`}
                    </b>
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => setShowPicker(true)}
                  className="rounded-lg border border-dashed p-5 text-center text-xs text-muted-foreground hover:bg-muted/40 cursor-pointer transition-colors"
                >
                  برای شروع تراکنش، مشتری را انتخاب کنید
                </div>
              )}
            </CardContent>
          </Card>

          {/* فرم ثبت دریافت */}
          {activeTab === "receipts" && customer && totalDue > 0 && (
            <ReceiptForm
              customerId={customer.id}
              totalDue={totalDue}
              chequeRateBp={customer.chequeRateBp}
              chequeRateMode={customer.chequeRateMode}
              onDone={refresh}
            />
          )}

          {activeTab === "receipts" && customer && totalDue <= 0 && (
            <Card className="border border-emerald-500/20 bg-emerald-500/5 p-4 text-center text-xs text-emerald-800 dark:text-emerald-300">
              این مشتری بدهی معوق ندارد و حساب وی تسویه است.
            </Card>
          )}

          {/* فرم ثبت پرداخت / تسویه */}
          {activeTab === "payouts" && customer && (
            <PayoutForm customerId={customer.id} creditBalance={credit} onDone={refresh} />
          )}
        </div>

        {/* ستون تاریخچه تراکنش‌ها */}
        <div className="space-y-4">
          {activeTab === "receipts" ? (
            <Card className="overflow-hidden border shadow-xs">
              <CardHeader className="border-b bg-muted/20 pb-3">
                <CardTitle className="text-sm font-bold">
                  {customer ? `رسیدهای دریافت ${customer.fullName}` : "آخرین رسیدهای دریافت وجه"}
                </CardTitle>
                <CardDescription className="text-xs">
                  سوابق فیش‌های واریزی، چک‌های صیادی و پرداخت‌های نقدی
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {receiptsList.isLoading ? (
                  <LoadingState />
                ) : receiptsList.isError ? (
                  <ErrorState onRetry={() => receiptsList.refetch()} />
                ) : !receiptsList.data?.data.length ? (
                  <EmptyState
                    icon={HandCoins}
                    title="هنوز رسیدی ثبت نشده است"
                    description="با انتخاب مشتری و ثبت دریافت، اولین رسید در این جدول درج می‌شود."
                  />
                ) : (
                  <Table className="text-xs">
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="w-20 font-mono">شماره</TableHead>
                        <TableHead>مشتری</TableHead>
                        <TableHead className="w-40">روش تسویه</TableHead>
                        <TableHead className="w-32">تاریخ</TableHead>
                        <TableHead className="w-40 text-end font-mono">مبلغ (تومان)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {receiptsList.data.data.map((r) => (
                        <TableRow key={r.id} className="hover:bg-muted/20">
                          <TableCell className="font-mono"><Link className="underline" href={`/admin/receipts?receiptId=${r.id}`}>{toFa(r.number)}</Link></TableCell>
                          <TableCell className="font-semibold text-foreground">{r.customerName}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-[10px]">
                              {PAYMENT_LABELS[r.method] ?? r.method}
                            </Badge>
                            {chequesOf(r).map((c) => (
                              <span
                                key={c.cheque!.number}
                                className="ms-2 text-xs text-muted-foreground font-mono"
                              >
                                چک {toFa(c.cheque!.number)}
                              </span>
                            ))}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground font-mono">
                            {faDate(r.createdAt)}
                          </TableCell>
                          <TableCell className="text-end font-bold font-mono">
                            <Money value={r.amount} tone="positive" />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card className="overflow-hidden border shadow-xs">
              <CardHeader className="border-b bg-muted/20 pb-3">
                <CardTitle className="text-sm font-bold">
                  {customer ? `پرداخت‌های ${customer.fullName}` : "آخرین پرداخت‌ها و تسویه‌حساب‌ها"}
                </CardTitle>
                <CardDescription className="text-xs">
                  سوابق استرداد وجه و تسویه مانده‌های بستانکاری مشتریان
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {payoutsList.isLoading ? (
                  <LoadingState />
                ) : payoutsList.isError ? (
                  <ErrorState onRetry={() => payoutsList.refetch()} />
                ) : !payoutsList.data?.data.length ? (
                  <EmptyState
                    icon={HandCoins}
                    title="هنوز پرداختی ثبت نشده است"
                    description="پرداخت فقط برای تسویه بستانکاری مشتریان انجام می‌شود."
                  />
                ) : (
                  <Table className="text-xs">
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="w-20 font-mono">شماره</TableHead>
                        <TableHead>مشتری</TableHead>
                        <TableHead className="w-36">روش</TableHead>
                        <TableHead>علت پرداخت</TableHead>
                        <TableHead className="w-32">تاریخ</TableHead>
                        <TableHead className="w-40 text-end font-mono">مبلغ (تومان)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {payoutsList.data.data.map((p) => (
                        <TableRow key={p.id} className="hover:bg-muted/20">
                          <TableCell className="font-mono">{toFa(p.number)}</TableCell>
                          <TableCell className="font-semibold text-foreground">{p.customerName}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-[10px]">
                              {PAYMENT_LABELS[p.method] ?? p.method}
                            </Badge>
                            {p.chequeNumber && (
                              <span className="ms-2 text-xs text-muted-foreground font-mono">
                                چک {toFa(p.chequeNumber)}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {p.reason}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground font-mono">
                            {faDate(p.createdAt)}
                          </TableCell>
                          <TableCell className="text-end font-bold font-mono">
                            <Money value={-p.amount} tone="danger" />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <CustomerPicker
        open={showPicker}
        onPick={(c) => {
          setCustomer(c);
          setShowPicker(false);
        }}
        onClose={() => setShowPicker(false)}
      />
    </div>
  );
}

export default function ReceiptsPage() {
  return <ReceiptsPanel />;
}
