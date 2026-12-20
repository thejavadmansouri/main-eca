"use client";

/**
 * اسناد — فاکتور، پیش‌فاکتور، مرجوعی، دریافت وجه و پیگیری سفارش‌های کارگاه / CRM، در یک صفحه.
 */

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Factory, Target, ShoppingCart, Receipt, ArrowLeft } from "lucide-react";

import { useAuthStore } from "@/lib/auth-store";
import { getCrmLeads, getProductionOrders } from "@/lib/api";
import { faDate, money, toFa } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { InvoicesPanel } from "../invoices/page";
import { QuotationsPanel } from "../quotations/page";
import { ReturnsPanel } from "../returns/page";
import { ReceiptsPanel } from "../receipts/page";
import { PayoutsPanel } from "../payouts/page";

const CRM_STAGE_LABELS: Record<string, string> = {
  LEAD: "تماس اولیه",
  MEASUREMENT: "برداشت پلان",
  DESIGN_3D: "طراحی ۳D",
  QUOTATION: "پیش‌فاکتور",
  NEGOTIATION: "مذاکره و تسویه",
  WON: "قرارداد نهایی",
  LOST: "لغوشده",
};

const ORDER_STATUS_LABELS: Record<string, string> = {
  DRAFT: "پیش‌نویس",
  PLANNED: "برنامه‌ریزی‌شده",
  IN_PROGRESS: "در حال ساخت",
  QUALITY_CHECK: "کنترل کیفیت",
  COMPLETED: "تکمیل‌شده",
  CANCELLED: "لغوشده",
};

export default function DocumentsPage() {
  const hasRole = useAuthStore((s) => s.hasRole);
  const isManager = hasRole("ADMIN", "MANAGER");

  const crmLeadsQ = useQuery({
    queryKey: ["documents-crm-leads"],
    queryFn: () => getCrmLeads({ includeArchived: false }),
    staleTime: 30_000,
  });

  const ordersQ = useQuery({
    queryKey: ["documents-production-orders"],
    queryFn: () => getProductionOrders(),
    staleTime: 30_000,
  });

  const activeLeads = React.useMemo(
    () => (crmLeadsQ.data ?? []).filter((l) => l.stage !== "LOST"),
    [crmLeadsQ.data],
  );

  const activeOrders = React.useMemo(
    () => (ordersQ.data ?? []).filter((o) => o.status !== "CANCELLED"),
    [ordersQ.data],
  );

  const pipelineCount = activeLeads.length + activeOrders.length;

  return (
    <Tabs
      defaultValue="invoices"
      dir="rtl"
      className="flex min-h-[calc(100vh-6rem)] flex-col gap-3"
    >
      <PageHeader
        title="سفارش‌ها، فاکتورها و گردش اسناد فروش"
        description="مدیریت متمرکز فاکتورها، پیش‌فاکتورها، مرجوعی‌ها، دریافت و پرداخت و پیگیری سفارش‌های کارگاه"
        icon={Receipt}
        actions={
          <Button asChild size="sm" className="h-8 gap-1.5 text-xs font-bold">
            <Link href="/admin/pos">
              <ShoppingCart className="size-3.5" />
              صدور فاکتور جدید (صندوق)
            </Link>
          </Button>
        }
        subnav={
          <TabsList className="h-9 w-full justify-start overflow-x-auto whitespace-nowrap rounded-[10px] bg-muted/50 p-1 sm:w-auto">
            <TabsTrigger value="invoices" className="text-xs">فاکتورها</TabsTrigger>
            <TabsTrigger value="quotations" className="text-xs">پیش‌فاکتورها</TabsTrigger>
            <TabsTrigger value="pipeline" className="gap-1.5 text-xs">
              <span>سفارش‌های کارگاه و CRM</span>
              {pipelineCount > 0 && (
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px] tabular-nums">
                  {toFa(pipelineCount)}
                </Badge>
              )}
            </TabsTrigger>
            {isManager && <TabsTrigger value="returns" className="text-xs">مرجوعی‌ها</TabsTrigger>}
            {isManager && <TabsTrigger value="receipts" className="text-xs">دریافت‌ها</TabsTrigger>}
            {isManager && <TabsTrigger value="payouts" className="text-xs">پرداخت‌ها</TabsTrigger>}
          </TabsList>
        }
      />

      <TabsContent
        value="invoices"
        className="mt-0 flex min-h-0 flex-1 flex-col"
      >
        <InvoicesPanel embedded />
      </TabsContent>

      <TabsContent
        value="quotations"
        className="mt-0 flex min-h-0 flex-1 flex-col overflow-auto"
      >
        <QuotationsPanel embedded />
      </TabsContent>

      <TabsContent
        value="pipeline"
        className="mt-0 flex min-h-0 flex-1 flex-col overflow-auto p-4 space-y-5"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* سفارش‌های کارگاهی در حال پیشرفت */}
          <section className="rounded-xl border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between border-b pb-2.5">
              <div className="flex items-center gap-2">
                <Factory className="size-4 text-primary" />
                <h2 className="text-sm font-bold">سفارش‌های کارگاهی در حال پیشرفت</h2>
              </div>
              <Badge variant="outline" className="text-[11px] tabular-nums">
                {toFa(activeOrders.length)} سفارش
              </Badge>
            </div>
            <div className="space-y-2 max-h-[60vh] overflow-y-auto pe-1">
              {activeOrders.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  سفارش کارگاهی فعالی یافت نشد.
                </p>
              ) : (
                activeOrders.map((ord) => {
                  const orderAmount = Number(ord.salePrice ?? ord.totalCost ?? 0);
                  const paid = Number((ord as any).paidAmount || 0);
                  const payLabel =
                    orderAmount <= 0
                      ? "در انتظار برآورد"
                      : paid >= orderAmount
                        ? "تسویه کامل"
                        : paid > 0
                          ? "بیعانه / مانده‌دار"
                          : "در انتظار پرداخت";
                  const payTone =
                    paid >= orderAmount && orderAmount > 0
                      ? "border-emerald-500/40 text-emerald-700 bg-emerald-500/10"
                      : paid > 0
                        ? "border-amber-500/40 text-amber-700 bg-amber-500/10"
                        : "border-border text-muted-foreground";

                  return (
                    <div
                      key={ord.id}
                      className="rounded-lg border p-3 text-xs space-y-2 hover:bg-muted/20 transition-colors"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Badge variant="secondary" className="font-mono text-[10px]">
                            سفارش {ord.code}
                          </Badge>
                          <span className="font-bold text-foreground">
                            {ord.projectTitle || ord.customerName || "پروژه کارگاهی"}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline" className="text-[10px]">
                            {ORDER_STATUS_LABELS[ord.status] || ord.status}
                            {ord.progressPercent != null ? ` · ${toFa(ord.progressPercent)}٪` : ""}
                          </Badge>
                          <Badge variant="outline" className={`text-[10px] ${payTone}`}>
                            {payLabel}
                          </Badge>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>
                          مشتری:{" "}
                          <strong className="text-foreground">
                            {ord.customer?.fullName || ord.customerName || "—"}
                          </strong>
                          {ord.currentStage ? ` · ایستگاه: ${ord.currentStage}` : ""}
                        </span>
                        <span className="font-mono font-bold text-foreground">
                          {money(orderAmount)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <Button asChild size="sm" variant="outline" className="h-7 text-[11px] gap-1">
                          <Link href="/admin/pos">
                            <ShoppingCart className="size-3" />
                            ثبت / صدور فاکتور
                          </Link>
                        </Button>
                        <Button asChild size="sm" variant="outline" className="h-7 text-[11px] gap-1">
                          <Link href="/admin/receipts">
                            <Receipt className="size-3" />
                            ثبت دریافت وجه
                          </Link>
                        </Button>
                        <Button asChild size="sm" variant="ghost" className="h-7 text-[11px] ms-auto gap-1">
                          <Link href="/admin/wood-industry">
                            مشاهده در کارگاه
                            <ArrowLeft className="size-3" />
                          </Link>
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* فرصت‌های فروش CRM */}
          <section className="rounded-xl border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between border-b pb-2.5">
              <div className="flex items-center gap-2">
                <Target className="size-4 text-emerald-600" />
                <h2 className="text-sm font-bold">فرصت‌های فعال CRM آماده پیش‌فاکتور و تسویه</h2>
              </div>
              <Badge variant="outline" className="text-[11px] tabular-nums">
                {toFa(activeLeads.length)} فرصت
              </Badge>
            </div>
            <div className="space-y-2 max-h-[60vh] overflow-y-auto pe-1">
              {activeLeads.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  فرصت فعالی در CRM ثبت نشده است.
                </p>
              ) : (
                activeLeads.map((lead) => (
                  <div
                    key={lead.id}
                    className="rounded-lg border p-3 text-xs space-y-2 hover:bg-muted/20 transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge variant="outline" className="border-primary/40 bg-primary/5 text-primary text-[10px]">
                          CRM · {CRM_STAGE_LABELS[lead.stage] || lead.stage}
                        </Badge>
                        <span className="font-bold text-foreground">{lead.title}</span>
                      </div>
                      <span className="font-mono font-bold text-emerald-600">
                        {money(lead.estimatedValue || 0)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span>
                        کارفرما: <strong className="text-foreground">{lead.contactName}</strong> ({lead.contactPhone})
                      </span>
                      <span>
                        احتمال: <strong className="tabular-nums">{toFa(lead.probability)}٪</strong>
                        {lead.nextFollowUp ? ` · پیگیری: ${faDate(lead.nextFollowUp)}` : ""}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <Button asChild size="sm" variant="outline" className="h-7 text-[11px] gap-1">
                        <Link href="/admin/pos?quote=1">
                          <ShoppingCart className="size-3" />
                          صدور پیش‌فاکتور / فاکتور
                        </Link>
                      </Button>
                      <Button asChild size="sm" variant="ghost" className="h-7 text-[11px] ms-auto gap-1">
                        <Link href="/admin/crm">
                          مدیریت در CRM
                          <ArrowLeft className="size-3" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </TabsContent>

      {isManager && (
        <TabsContent
          value="returns"
          className="mt-0 flex min-h-0 flex-1 flex-col overflow-auto"
        >
          <ReturnsPanel embedded />
        </TabsContent>
      )}

      {isManager && (
        <TabsContent
          value="receipts"
          className="mt-0 flex min-h-0 flex-1 flex-col overflow-auto"
        >
          <ReceiptsPanel embedded />
        </TabsContent>
      )}

      {isManager && (
        <TabsContent
          value="payouts"
          className="mt-0 flex min-h-0 flex-1 flex-col overflow-auto"
        >
          <PayoutsPanel embedded initialTab="payouts" />
        </TabsContent>
      )}
    </Tabs>
  );
}
