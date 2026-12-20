"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  HandCoins,
  User,
  Users,
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  Receipt,
  ArrowLeftRight,
} from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { LoadingState, ErrorState, EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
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
import {
  getCustomer,
  searchCustomers,
  getEmployees,
  getReceipt,
  getReceipts,
  getPayouts,
} from "@/lib/api";
import { unitLabel } from "@/lib/currency";
import { amount, faDate, money, toFa, PAYMENT_LABELS } from "@/lib/format";
import type { Customer, EmployeeRow } from "@/lib/types";
import { cn } from "@/lib/utils";

import { CustomerPicker } from "../pos/_components/customer-picker";
import { useKardoDesignMode } from "@/components/design-preview/use-kardo-design-mode";
import {
  KardoKpiStrip,
  KardoPageHeader,
  KardoPanel,
  KardoStatusPill,
} from "@/components/kardo-ds";

export function ReceiptsPanel({
  embedded,
  initialTab = "receipts",
}: {
  embedded?: boolean;
  initialTab?: "receipts" | "payouts";
} = {}) {
  const isProposed = useKardoDesignMode() === "proposed";
  const searchParams = useSearchParams();
  const receiptId = searchParams?.get("receiptId");
  const initialCustomerId = searchParams?.get("customerId");
  const receiptDetail = useQuery({
    queryKey: ["receipt-detail", receiptId],
    queryFn: () => getReceipt(receiptId!),
    enabled: !!receiptId,
  });
  const tabParam = searchParams?.get("tab");
  const [activeTab, setActiveTab] = React.useState<"receipts" | "payouts">(
    tabParam === "payouts" ? "payouts" : initialTab,
  );

  const qc = useQueryClient();

  const [partyKind, setPartyKind] = React.useState<"CUSTOMER" | "EMPLOYEE">("CUSTOMER");
  const [customer, setCustomer] = React.useState<Customer | null>(null);
  const [employee, setEmployee] = React.useState<EmployeeRow | null>(null);
  const [empSearch, setEmpSearch] = React.useState("");
  const [custSearch, setCustSearch] = React.useState("");
  const [methodFilter, setMethodFilter] = React.useState<string>("ALL");
  const [empDirection, setEmpDirection] = React.useState<"IN" | "OUT">("OUT");
  const [showPicker, setShowPicker] = React.useState(false);

  const inlineCustomersQuery = useQuery({
    queryKey: ["receipts-inline-customers", custSearch],
    queryFn: () => searchCustomers(custSearch.trim(), 12),
    enabled:
      isProposed &&
      (activeTab === "payouts" || partyKind === "CUSTOMER") &&
      !customer,
  });

  // پشتیبانی از لینک مستقیم ?customerId=... (مثلاً از گزارش بدهکاران)
  const initialCustomerQuery = useQuery({
    queryKey: ["customer-from-query", initialCustomerId],
    queryFn: () => getCustomer(initialCustomerId!),
    enabled: !!initialCustomerId && !customer,
  });

  React.useEffect(() => {
    if (initialCustomerQuery.data && !customer) {
      setPartyKind("CUSTOMER");
      setCustomer(initialCustomerQuery.data as unknown as Customer);
    }
  }, [initialCustomerQuery.data, customer]);

  // پروفایل مشتری
  const profile = useQuery({
    queryKey: ["customer", customer?.id],
    queryFn: () => getCustomer(customer!.id),
    enabled: partyKind === "CUSTOMER" && !!customer?.id,
  });

  // فهرست پرسنل فعال برای حالت پرسنلی
  const employeesQuery = useQuery({
    queryKey: ["employees-for-receipts", empSearch],
    queryFn: () => getEmployees({ isActive: true, search: empSearch.trim() || undefined }),
    enabled: activeTab === "receipts" && partyKind === "EMPLOYEE",
  });

  // لیست آخرین رسیدها
  const receiptsList = useQuery({
    queryKey: [
      "receipts",
      partyKind,
      partyKind === "CUSTOMER" ? customer?.id : undefined,
      partyKind === "EMPLOYEE" ? employee?.id : undefined,
    ],
    queryFn: () =>
      getReceipts({
        receiptKind: partyKind,
        customerId: partyKind === "CUSTOMER" ? customer?.id : undefined,
        employeeId: partyKind === "EMPLOYEE" ? employee?.id : undefined,
        limit: 30,
      }),
    enabled: activeTab === "receipts",
  });

  // لیست آخرین پرداخت‌ها (مشتریان بستانکار)
  const payoutsList = useQuery({
    queryKey: ["payouts", customer?.id],
    queryFn: () => getPayouts({ customerId: customer?.id, limit: 20 }),
    enabled: activeTab === "payouts",
  });

  // لیست مشتریان بستانکار برای تب تسویه
  useQuery({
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
    qc.invalidateQueries({ queryKey: ["treasury-accounts"] });
  };

  const chequesOf = (r: { payments?: { method: string; cheque?: { number: string } | null }[] }) =>
    (r.payments ?? []).filter((p) => p.method === "CHEQUE" && p.cheque);

  if (isProposed) {
    const receiptRows = receiptsList.data?.data ?? [];
    const payoutRows = payoutsList.data?.data ?? [];
    const activeRows = activeTab === "receipts" ? receiptRows : payoutRows;
    const filteredRows =
      methodFilter === "ALL"
        ? activeRows
        : activeRows.filter((row: any) => row.method === methodFilter);

    const totalSum = activeRows.reduce((s: number, r: any) => s + (r.amount ?? 0), 0);
    const activeMode: "customer_receipt" | "customer_payout" | "employee" =
      activeTab === "payouts"
        ? "customer_payout"
        : partyKind === "EMPLOYEE"
          ? "employee"
          : "customer_receipt";

    const selectMode = (mode: "customer_receipt" | "customer_payout" | "employee") => {
      if (mode === "customer_receipt") {
        setActiveTab("receipts");
        setPartyKind("CUSTOMER");
      } else if (mode === "customer_payout") {
        setActiveTab("payouts");
        setPartyKind("CUSTOMER");
      } else {
        setActiveTab("receipts");
        setPartyKind("EMPLOYEE");
        setEmpDirection("OUT");
      }
    };

    return (
      <div className={cn("space-y-4", embedded ? "p-0" : "")}>
        {!embedded && (
          <KardoPageHeader
            section="مالی و خزانه‌داری"
            title="دریافت، پرداخت و مساعده"
            subtitle="انتخاب یکپارچه طرف حساب (مشتری یا پرسنل)، ثبت دریافت/تسویه و مرور دفتر اسناد"
            icon={Receipt}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="tablist"
                  aria-label="نوع سند دریافت و پرداخت"
                  className="inline-flex items-center rounded-[8px] border border-border bg-muted p-0.5"
                >
                  {(
                    [
                      { key: "customer_receipt", label: "دریافت از مشتری" },
                      { key: "customer_payout", label: "تسویه بستانکاری" },
                      { key: "employee", label: "پرسنل و مساعده" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      role="tab"
                      data-state={activeMode === m.key ? "active" : "inactive"}
                      aria-selected={activeMode === m.key}
                      onClick={() => selectMode(m.key)}
                      className={cn(
                        "rounded-[6px] px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap",
                        activeMode === m.key
                          ? "bg-card text-foreground shadow-2xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
                  <Link href="/admin/treasury">
                    <ArrowLeftRight className="size-3.5 text-primary" />
                    انتقال حساب‌های خزانه
                  </Link>
                </Button>
              </div>
            }
          />
        )}

        <KardoKpiStrip
          items={[
            {
              id: "count",
              label: "اسناد نمایش‌داده‌شده",
              value: toFa(filteredRows.length),
              unit: "سند",
              hint: activeMode === "customer_payout" ? "پرداخت بستانکاری" : "رسیدهای ثبت‌شده",
              icon: Receipt,
              tone: "brand",
            },
            {
              id: "sum",
              label: "جمع مبالغ لیست",
              value: money(totalSum),
              hint: `واحد: ${unitLabel()}`,
              icon: HandCoins,
              tone: activeMode === "customer_payout" ? "warning" : "success",
            },
            {
              id: "party",
              label: "طرف حساب انتخاب‌شده",
              value:
                partyKind === "EMPLOYEE"
                  ? employee
                    ? `${employee.firstName} ${employee.lastName}`
                    : "انتخاب نشده"
                  : customer
                    ? customer.fullName
                    : "انتخاب نشده",
              hint:
                partyKind === "EMPLOYEE"
                  ? employee?.jobTitle || "پرسنل فعال را از فهرست انتخاب کنید"
                  : "برای ثبت سند از ستون راست انتخاب کنید",
              icon: Users,
              tone: "info",
            },
            {
              id: "balance",
              label: "وضعیت مانده مشتری",
              value:
                partyKind === "EMPLOYEE"
                  ? empDirection === "OUT"
                    ? "پرداخت / مساعده"
                    : "دریافت از همکار"
                  : customer
                    ? totalDue === 0
                      ? "تسویه"
                      : money(Math.abs(totalDue))
                    : "—",
              hint:
                customer && partyKind === "CUSTOMER"
                  ? totalDue > 0
                    ? "بدهکار"
                    : totalDue < 0
                      ? "بستانکار"
                      : "بی‌حساب"
                  : "پیش‌نمایش فقط‌خواندنی",
              icon: ArrowDownLeft,
              tone:
                customer && partyKind === "CUSTOMER"
                  ? totalDue > 0
                    ? "warning"
                    : totalDue < 0
                      ? "success"
                      : "neutral"
                  : "neutral",
            },
          ]}
        />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* راست: انتخاب سریع طرف حساب و فرم عملیات (۵ ستون) */}
          <div className="lg:col-span-5 space-y-4">
            {activeMode === "employee" ? (
              <>
                <KardoPanel
                  icon={Users}
                  title="انتخاب پرسنل"
                  headerAction={
                    employee ? (
                      <Button variant="ghost" size="sm" onClick={() => setEmployee(null)} className="h-7 text-xs">
                        تغییر
                      </Button>
                    ) : undefined
                  }
                >
                  {employee ? (
                    <div className="rounded-[8px] border border-border bg-muted/40 p-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-foreground">
                          {employee.firstName} {employee.lastName}
                        </span>
                        <KardoStatusPill tone="neutral" dot={false} label={employee.personnelCode} />
                      </div>
                      <p className="text-xs text-muted-foreground">{employee.jobTitle}</p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="relative">
                        <Search className="size-3.5 absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="جستجوی نام یا کد پرسنلی..."
                          value={empSearch}
                          onChange={(e) => setEmpSearch(e.target.value)}
                          className="h-8 ps-8 text-xs"
                        />
                      </div>
                      <div className="max-h-60 overflow-y-auto rounded-[8px] border border-border divide-y divide-border">
                        {(employeesQuery.data ?? []).length === 0 ? (
                          <p className="p-4 text-center text-xs text-muted-foreground">
                            پرسنلی یافت نشد.
                          </p>
                        ) : (
                          (employeesQuery.data ?? []).map((emp) => (
                            <button
                              key={emp.id}
                              type="button"
                              onClick={() => setEmployee(emp)}
                              className="flex w-full items-center justify-between px-3 py-2 text-start text-xs hover:bg-primary/[0.05] transition-colors cursor-pointer"
                            >
                              <span className="font-semibold text-foreground">
                                {emp.firstName} {emp.lastName}
                              </span>
                              <span className="text-[11px] text-muted-foreground font-mono">
                                {emp.personnelCode} · {emp.jobTitle}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </KardoPanel>

                {employee && (
                  <ReceiptForm
                    receiptKind="EMPLOYEE"
                    employeeId={employee.id}
                    employeeName={`${employee.firstName} ${employee.lastName}`}
                    direction={empDirection}
                    onDirectionChange={setEmpDirection}
                    onDone={refresh}
                  />
                )}
              </>
            ) : (
              <>
                <KardoPanel
                  icon={User}
                  title="انتخاب مشتری"
                  headerAction={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowPicker(true)}
                      className="h-7 gap-1 text-xs"
                    >
                      <Search className="size-3" />
                      {customer ? "تغییر مشتری" : "انتخاب پیشرفته"}
                    </Button>
                  }
                >
                  {customer ? (
                    <div className="rounded-[8px] border border-border bg-muted/40 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-foreground">{customer.fullName}</span>
                        <span className="text-xs font-mono text-muted-foreground" dir="ltr">
                          {customer.phones?.[0]?.phone ? toFa(customer.phones[0].phone) : "بدون شماره"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
                        <span className="text-muted-foreground">مانده حساب:</span>
                        <KardoStatusPill
                          tone={totalDue > 0 ? "warning" : totalDue < 0 ? "success" : "neutral"}
                          label={
                            totalDue === 0
                              ? "تسویه حساب کامل"
                              : `${money(Math.abs(totalDue))} ${totalDue > 0 ? "بدهکار" : "بستانکار"}`
                          }
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="relative">
                        <Search className="size-3.5 absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="جستجوی نام یا موبایل مشتری..."
                          value={custSearch}
                          onChange={(e) => setCustSearch(e.target.value)}
                          className="h-8 ps-8 text-xs"
                        />
                      </div>
                      <div className="max-h-60 overflow-y-auto rounded-[8px] border border-border divide-y divide-border">
                        {inlineCustomersQuery.isLoading ? (
                          <p className="p-4 text-center text-xs text-muted-foreground">
                            در حال بارگذاری مشتریان...
                          </p>
                        ) : (inlineCustomersQuery.data ?? []).length === 0 ? (
                          <p className="p-4 text-center text-xs text-muted-foreground">
                            مشتری یافت نشد — از «انتخاب پیشرفته» استفاده کنید.
                          </p>
                        ) : (
                          (inlineCustomersQuery.data ?? []).map((c: any) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => setCustomer(c)}
                              className="flex w-full items-center justify-between px-3 py-2 text-start text-xs hover:bg-primary/[0.05] transition-colors cursor-pointer"
                            >
                              <span className="font-semibold text-foreground truncate">
                                {c.fullName || `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim()}
                              </span>
                              <span className="text-[11px] font-mono text-muted-foreground" dir="ltr">
                                {c.phones?.[0]?.phone ? toFa(c.phones[0].phone) : "—"}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </KardoPanel>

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
                  <div className="rounded-[12px] border border-emerald-600/30 bg-emerald-600/10 p-4 text-center text-xs text-emerald-900 dark:text-emerald-200 space-y-2">
                    <p>این مشتری بدهی معوق ندارد و حساب وی تسویه است.</p>
                    {totalDue < 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => setActiveTab("payouts")}
                      >
                        انتقال به تسویه بستانکاری
                      </Button>
                    )}
                  </div>
                )}

                {activeTab === "payouts" && customer && (
                  <PayoutForm customerId={customer.id} creditBalance={credit} onDone={refresh} />
                )}
              </>
            )}
          </div>

          {/* چپ: دفتر اسناد ثبت‌شده (۷ ستون) */}
          <div className="lg:col-span-7 space-y-4">
            {receiptId && (
              <KardoPanel title="جزئیات تخصیص رسید" icon={Receipt}>
                {receiptDetail.isLoading && <p className="text-xs">در حال دریافت رسید…</p>}
                {receiptDetail.isError && <p role="alert" className="text-xs text-destructive">دریافت رسید ناموفق بود.</p>}
                {receiptDetail.data && (
                  <div className="space-y-1.5 text-xs">
                    <div className="font-bold">
                      {receiptDetail.data.receiptKind === "EMPLOYEE"
                        ? `${receiptDetail.data.direction === "OUT" ? "پرداخت پرسنلی" : "دریافت پرسنلی"} ${toFa(receiptDetail.data.number)}`
                        : `تخصیص رسید ${toFa(receiptDetail.data.number)}`}{" "}
                      · {amount(receiptDetail.data.amount)}
                    </div>
                    <div className="text-muted-foreground">
                      طرف حساب: <strong className="text-foreground">{receiptDetail.data.customerName || "—"}</strong>
                    </div>
                  </div>
                )}
              </KardoPanel>
            )}

            <KardoPanel
              noPadding
              icon={HandCoins}
              title={
                activeTab === "receipts"
                  ? partyKind === "EMPLOYEE"
                    ? "دفتر اسناد پرسنلی"
                    : "دفتر رسیدهای دریافت وجه"
                  : "دفتر تسویه‌حساب بستانکاری"
              }
              subtitle="فیلتر سریع روش تسویه و مرور اسناد ثبت‌شده"
              headerAction={
                <div className="inline-flex items-center rounded-[8px] border border-border bg-card p-0.5">
                  {(
                    [
                      { key: "ALL", label: "همه" },
                      { key: "CASH", label: "نقد" },
                      { key: "CARD", label: "کارت" },
                      { key: "CHEQUE", label: "چک" },
                    ] as const
                  ).map((mf) => (
                    <button
                      key={mf.key}
                      type="button"
                      onClick={() => setMethodFilter(mf.key)}
                      className={cn(
                        "rounded-[6px] px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer",
                        methodFilter === mf.key
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {mf.label}
                    </button>
                  ))}
                </div>
              }
            >
              {(activeTab === "receipts" ? receiptsList.isLoading : payoutsList.isLoading) ? (
                <div className="p-4">
                  <LoadingState />
                </div>
              ) : (activeTab === "receipts" ? receiptsList.isError : payoutsList.isError) ? (
                <div className="p-4">
                  <ErrorState
                    onRetry={() =>
                      activeTab === "receipts" ? receiptsList.refetch() : payoutsList.refetch()
                    }
                  />
                </div>
              ) : filteredRows.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-2">
                  <HandCoins className="size-8 mx-auto text-muted-foreground/50" />
                  <div className="text-sm font-bold text-foreground">
                    {methodFilter !== "ALL"
                      ? "سندی با این روش تسویه در لیست فعلی نیست"
                      : "هنوز سندی در این بخش ثبت نشده است"}
                  </div>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto">
                    {partyKind === "EMPLOYEE"
                      ? "از ستون سمت راست همکار را انتخاب کنید تا اسناد مساعده و تنخواه نمایش داده شود."
                      : "از ستون سمت راست مشتری را انتخاب کنید تا سوابق و فرم ثبت سند در دسترس قرار گیرد."}
                  </p>
                </div>
              ) : (
                <Table className="text-xs">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-20 font-mono">شماره</TableHead>
                      <TableHead>طرف حساب</TableHead>
                      <TableHead>روش تسویه</TableHead>
                      <TableHead>تاریخ</TableHead>
                      <TableHead className="text-end font-mono">مبلغ ({unitLabel()})</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRows.map((row: any) => {
                      const partyName = row.customer
                        ? [row.customer.firstName, row.customer.lastName].filter(Boolean).join(" ")
                        : row.employee
                          ? `${row.employee.firstName} ${row.employee.lastName}`
                          : row.customerName || "—";
                      const isOut = activeTab === "payouts" || row.direction === "OUT";
                      return (
                        <TableRow key={row.id}>
                          <TableCell className="font-mono">
                            {activeTab === "receipts" ? (
                              <Link className="text-primary font-semibold hover:underline" href={`/admin/receipts?receiptId=${row.id}`}>
                                {toFa(row.number)}
                              </Link>
                            ) : (
                              toFa(row.number)
                            )}
                          </TableCell>
                          <TableCell className="font-semibold text-foreground">{partyName}</TableCell>
                          <TableCell>
                            <KardoStatusPill
                              tone="neutral"
                              dot={false}
                              label={PAYMENT_LABELS[row.method] ?? row.method}
                            />
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground font-mono">
                            {faDate(row.createdAt)}
                          </TableCell>
                          <TableCell className="text-end font-bold font-mono">
                            <Money value={isOut ? -row.amount : row.amount} tone={isOut ? "danger" : "positive"} />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </KardoPanel>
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

  return (
    <div className={cn("space-y-5 p-4 sm:p-6", embedded ? "p-0" : "")}>
      {receiptId && (
        <Card className="space-y-2 p-4">
          {receiptDetail.isLoading && <p>در حال دریافت رسید…</p>}
          {receiptDetail.isError && <p role="alert">دریافت رسید ناموفق بود.</p>}
          {receiptDetail.data && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold">
                  {receiptDetail.data.receiptKind === "EMPLOYEE"
                    ? `${receiptDetail.data.direction === "OUT" ? "پرداخت پرسنلی" : "دریافت پرسنلی"} ${toFa(receiptDetail.data.number)}`
                    : `تخصیص رسید ${toFa(receiptDetail.data.number)}`}{" "}
                  · {amount(receiptDetail.data.amount)}
                </h2>
                <span className="text-xs text-muted-foreground">
                  طرف حساب: <b>{receiptDetail.data.customerName || "—"}</b>
                  {receiptDetail.data.reason ? ` · علت: ${receiptDetail.data.reason}` : ""}
                </span>
              </div>
              {receiptDetail.data.receiptKind !== "EMPLOYEE" && (
                <>
                  {receiptDetail.data.allocations?.map((a) => (
                    <div key={a.id}>
                      <Link className="underline" href={`/admin/invoices/${a.invoice.id}`}>
                        فاکتور {toFa(a.invoice.number)}
                      </Link>{" "}
                      · سهم این رسید {amount(a.amount)}
                      {a.dueAfter != null && (
                        <>
                          {" "}
                          · مانده قبل {amount(a.dueAfter + a.amount)} · مانده بعد {amount(a.dueAfter)}
                        </>
                      )}
                    </div>
                  ))}
                  <p>
                    مبلغ تخصیص‌نیافته به فاکتورها{" "}
                    {amount(
                      receiptDetail.data.amount -
                        (receiptDetail.data.allocations ?? []).reduce((sum, a) => sum + a.amount, 0),
                    )}
                  </p>
                </>
              )}
            </>
          )}
        </Card>
      )}
      {!embedded && (
        <PageHeader
          title="دریافت و پرداخت"
          description="ثبت دریافت وجه از مشتریان، دریافت و پرداخت وجه پرسنلی (مساعده/تنخواه) و تسویه بستانکاری‌ها"
          icon={Receipt}
          actions={
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => {
                  setActiveTab("receipts");
                  setPartyKind("EMPLOYEE");
                  setEmpDirection("OUT");
                }}
              >
                <Users className="size-3.5 text-primary" />
                پرداخت / مساعده پرسنل
              </Button>
              <Link href="/admin/treasury">
                <Button variant="secondary" size="sm" className="h-8 gap-1.5 text-xs">
                  <ArrowLeftRight className="size-3.5" />
                  انتقال بین حساب‌های خزانه
                </Button>
              </Link>
            </div>
          }
        />
      )}

      {/* تب‌بار دریافت و پرداخت */}
      <div className="flex flex-wrap items-center justify-between gap-3">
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
            دریافت / پرداخت وجه (رسید)
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("payouts");
              setPartyKind("CUSTOMER");
            }}
            className={cn(
              "flex items-center gap-2 rounded-md px-4 py-2 text-xs font-bold transition-all cursor-pointer",
              activeTab === "payouts"
                ? "bg-background text-foreground shadow-xs ring-1 ring-border/50"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <ArrowUpRight className="size-4 text-rose-600" />
            تسویه بستانکاری مشتری
          </button>
        </div>

        {activeTab === "receipts" && (
          <div className="flex items-center gap-1 rounded-lg bg-muted/60 p-1 border">
            <button
              type="button"
              onClick={() => setPartyKind("CUSTOMER")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-all",
                partyKind === "CUSTOMER"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <User className="size-3.5 text-blue-600" />
              مشتری
            </button>
            <button
              type="button"
              onClick={() => setPartyKind("EMPLOYEE")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-all",
                partyKind === "EMPLOYEE"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Users className="size-3.5 text-emerald-600" />
              پرسنل / همکار
            </button>
          </div>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[24rem_1fr]">
        {/* ستون انتخاب طرف حساب و فرم عملیاتی */}
        <div className="h-fit space-y-4">
          {activeTab === "receipts" && partyKind === "EMPLOYEE" ? (
            <>
              <Card className="border shadow-xs">
                <CardHeader className="border-b bg-muted/20 pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-bold flex items-center gap-2">
                      <Users className="size-4 text-primary" />
                      انتخاب پرسنل
                    </CardTitle>
                    {employee && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEmployee(null)}
                        className="h-7 text-xs"
                      >
                        تغییر
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="pt-3 space-y-2.5">
                  {employee ? (
                    <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
                      <div className="flex items-center justify-between">
                        <p className="font-bold text-sm text-foreground">
                          {employee.firstName} {employee.lastName}
                        </p>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {employee.personnelCode}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">{employee.jobTitle}</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="relative">
                        <Search className="size-3.5 absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="جستجوی نام یا کد پرسنلی..."
                          value={empSearch}
                          onChange={(e) => setEmpSearch(e.target.value)}
                          className="h-8.5 ps-8 text-xs"
                        />
                      </div>
                      <div className="max-h-52 overflow-y-auto rounded-md border divide-y">
                        {(employeesQuery.data ?? []).length === 0 ? (
                          <p className="p-3 text-center text-xs text-muted-foreground">
                            پرسنلی یافت نشد.
                          </p>
                        ) : (
                          (employeesQuery.data ?? []).map((emp) => (
                            <button
                              key={emp.id}
                              type="button"
                              onClick={() => setEmployee(emp)}
                              className="flex w-full items-center justify-between px-3 py-2 text-right text-xs hover:bg-muted/50 transition-colors"
                            >
                              <span className="font-semibold">
                                {emp.firstName} {emp.lastName}
                              </span>
                              <span className="text-[11px] text-muted-foreground font-mono">
                                {emp.personnelCode} · {emp.jobTitle}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {employee && (
                <ReceiptForm
                  receiptKind="EMPLOYEE"
                  employeeId={employee.id}
                  employeeName={`${employee.firstName} ${employee.lastName}`}
                  direction={empDirection}
                  onDirectionChange={setEmpDirection}
                  onDone={refresh}
                />
              )}
            </>
          ) : (
            <>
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
                          {totalDue === 0
                            ? "تسویه حساب کامل"
                            : `${money(Math.abs(totalDue))} ${totalDue > 0 ? "بدهکار" : "بستانکار"}`}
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

              {/* فرم ثبت دریافت مشتری */}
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
                <Card className="border border-emerald-500/20 bg-emerald-500/5 p-4 text-center text-xs text-emerald-800 dark:text-emerald-300 space-y-2">
                  <p>این مشتری بدهی معوق ندارد و حساب وی تسویه است.</p>
                  {totalDue < 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => setActiveTab("payouts")}
                    >
                      انتقال به تب تسویه بستانکاری
                    </Button>
                  )}
                </Card>
              )}

              {/* فرم ثبت پرداخت / تسویه بستانکاری مشتری */}
              {activeTab === "payouts" && customer && (
                <PayoutForm customerId={customer.id} creditBalance={credit} onDone={refresh} />
              )}
            </>
          )}
        </div>

        {/* ستون تاریخچه تراکنش‌ها */}
        <div className="space-y-4">
          {activeTab === "receipts" ? (
            <Card className="overflow-hidden border shadow-xs">
              <CardHeader className="border-b bg-muted/20 pb-3">
                <CardTitle className="text-sm font-bold">
                  {partyKind === "EMPLOYEE"
                    ? employee
                      ? `اسناد دریافت/پرداخت ${employee.firstName} ${employee.lastName}`
                      : "اسناد دریافت و پرداخت پرسنلی"
                    : customer
                      ? `رسیدهای دریافت ${customer.fullName}`
                      : "آخرین رسیدهای دریافت وجه"}
                </CardTitle>
                <CardDescription className="text-xs">
                  {partyKind === "EMPLOYEE"
                    ? "سوابق پرداخت مساعده، شارژ تنخواه، هزینه و عودت وجه پرسنل"
                    : "سوابق فیش‌های واریزی، چک‌های صیادی و پرداخت‌های نقدی"}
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
                    title="هنوز سندی ثبت نشده است"
                    description={
                      partyKind === "EMPLOYEE"
                        ? "با انتخاب پرسنل و ثبت دریافت یا پرداخت، اولین سند اینجا درج می‌شود."
                        : "با انتخاب مشتری و ثبت دریافت، اولین رسید در این جدول درج می‌شود."
                    }
                  />
                ) : (
                  <Table className="text-xs">
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="w-20 font-mono">شماره</TableHead>
                        <TableHead>{partyKind === "EMPLOYEE" ? "پرسنل" : "طرف حساب"}</TableHead>
                        {partyKind === "EMPLOYEE" && <TableHead>علت / نوع</TableHead>}
                        <TableHead className="w-40">روش تسویه</TableHead>
                        <TableHead className="w-32">تاریخ</TableHead>
                        <TableHead className="w-40 text-end font-mono">مبلغ ({unitLabel()})</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {receiptsList.data.data.map((r) => {
                        const partyName = r.customer
                          ? [r.customer.firstName, r.customer.lastName].filter(Boolean).join(" ")
                          : r.employee
                            ? `${r.employee.firstName} ${r.employee.lastName}`
                            : r.customerName || "—";
                        const isOut = r.direction === "OUT";
                        return (
                          <TableRow key={r.id} className="hover:bg-muted/20">
                            <TableCell className="font-mono">
                              <Link className="underline" href={`/admin/receipts?receiptId=${r.id}`}>
                                {toFa(r.number)}
                              </Link>
                            </TableCell>
                            <TableCell className="font-semibold text-foreground">
                              <div className="flex items-center gap-1.5">
                                <span>{partyName}</span>
                                {r.receiptKind === "EMPLOYEE" && (
                                  <Badge
                                    variant={isOut ? "destructive" : "secondary"}
                                    className="text-[9px] h-4 px-1"
                                  >
                                    {isOut ? "پرداخت" : "دریافت"}
                                  </Badge>
                                )}
                              </div>
                            </TableCell>
                            {partyKind === "EMPLOYEE" && (
                              <TableCell className="text-muted-foreground">
                                {r.reason || r.note || "—"}
                              </TableCell>
                            )}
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
                              <Money
                                value={isOut ? -r.amount : r.amount}
                                tone={isOut ? "danger" : "positive"}
                              />
                            </TableCell>
                          </TableRow>
                        );
                      })}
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
                        <TableHead className="w-40 text-end font-mono">مبلغ ({unitLabel()})</TableHead>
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
