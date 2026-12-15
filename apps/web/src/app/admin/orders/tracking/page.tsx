"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Route,
  Search,
  Share2,
  Calendar,
  UserCheck,
  ExternalLink,
  Eye,
  Camera,
  MessageSquare,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { getDailyTracking, getWoodOrders } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { faDate, toFa } from "@/lib/format";
import { normalizeWorkshopStationCode } from "@/lib/workshop-stations";
import {
  ProdPage,
  ProdCard,
  StationChip,
  BigActionButton,
  StatPill,
  ProdEmptyState,
} from "@/components/production";
import { cn } from "@/lib/utils";
import { ProjectJourneyDetailDialog } from "./_components/project-journey-detail-dialog";
import { SendToCustomerDialog } from "./_components/send-to-customer-dialog";
import { OrderWorkshopPdfButtons } from "@/components/wood/order-workshop-pdf-buttons";

export default function OrderTrackingJourneyPage() {
  const [search, setSearch] = React.useState("");
  const [activeFilter, setActiveFilter] = React.useState<
    "ALL" | "IN_PROGRESS" | "READY" | "COMPLETED"
  >("ALL");
  const [selectedOrderId, setSelectedOrderId] = React.useState<string | null>(null);
  const [sendOrder, setSendOrder] = React.useState<any | null>(null);

  const manager = useAuthStore((s) => s.hasRole("ADMIN", "MANAGER"));
  const today = () => new Date().toLocaleDateString("sv-SE");
  const [day, setDay] = React.useState("");
  const daily = useQuery({
    queryKey: ["daily-tracking", day],
    queryFn: () => getDailyTracking(day),
    enabled: manager && !!day,
    refetchInterval: 60000,
  });
  const { data: recent = [], isLoading: loadingRecent } = useQuery({
    queryKey: ["all-wood-orders"],
    queryFn: () => getWoodOrders(),
    staleTime: 15_000,
  });

  const woodOrders = manager && day ? daily.data?.orders ?? [] : recent;
  const isLoadingWood = manager && day ? daily.isLoading : loadingRecent;

  const isCompletedOrder = (o: { currentStage?: string | null; status?: string | null }) =>
    o.status === "COMPLETED" ||
    normalizeWorkshopStationCode(o.currentStage) === "INST";

  const isReadyToDispatch = (o: { currentStage?: string | null; status?: string | null }) => {
    if (isCompletedOrder(o)) return false;
    const norm = normalizeWorkshopStationCode(o.currentStage);
    return norm === "LOAD" || norm === "QC_PACK";
  };

  const filteredOrders = React.useMemo(() => {
    let result = woodOrders;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter(
        (o) =>
          o.code.toLowerCase().includes(q) ||
          (o.customerName && o.customerName.toLowerCase().includes(q)) ||
          (o.projectTitle && o.projectTitle.toLowerCase().includes(q)),
      );
    }

    if (activeFilter === "IN_PROGRESS") {
      result = result.filter((o) => !isCompletedOrder(o) && !isReadyToDispatch(o));
    } else if (activeFilter === "READY") {
      result = result.filter((o) => isReadyToDispatch(o));
    } else if (activeFilter === "COMPLETED") {
      result = result.filter((o) => isCompletedOrder(o));
    }

    return result;
  }, [woodOrders, search, activeFilter]);

  const totalCount = woodOrders.length;
  const completedCount = woodOrders.filter((o) => isCompletedOrder(o)).length;
  const readyCount = woodOrders.filter((o) => isReadyToDispatch(o)).length;
  const inProgressCount = woodOrders.filter(
    (o) => !isCompletedOrder(o) && !isReadyToDispatch(o),
  ).length;

  return (
    <ProdPage
      title="پیگیری سیر سفارش‌ها و تحویل پروژه"
      helper="مشاهده پیشرفت واقعی هر سفارش در ایستگاه‌های کارگاه تا زمان بارگیری و نصب نهایی"
    >
      {manager && (
        <ProdCard padding="md" className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 text-[13px]">
            <div className="flex items-center gap-2 font-medium text-[#1d1d1f] dark:text-white">
              <span>روز ثبت سفارش</span>
              <JalaliDateInput
                value={day || undefined}
                onChange={(iso) => setDay(iso)}
              />
            </div>
            <BigActionButton variant="secondary" onClick={() => setDay(today())}>
              امروز
            </BigActionButton>
            <BigActionButton variant="secondary" onClick={() => setDay("")}>
              سفارش‌های اخیر
            </BigActionButton>
          </div>

          {daily.isError && day && (
            <p role="alert" className="text-[13px] text-[#d70015]">
              دریافت گزارش روز ناموفق بود.{" "}
              <button
                type="button"
                onClick={() => daily.refetch()}
                className="font-semibold underline"
              >
                تلاش دوباره
              </button>
            </p>
          )}

          {day && daily.data && (
            <div className="grid gap-4 md:grid-cols-2 text-[13px]">
              <section className="space-y-1.5">
                <h2 className="font-semibold text-[#1d1d1f] dark:text-white">
                  همکاران بر اساس تحویل‌های پذیرفته‌شده در این روز
                </h2>
                {daily.data.staff.length ? (
                  <ol className="list-inside list-decimal space-y-1 text-[#6e6e73] dark:text-[#a1a1a6]">
                    {daily.data.staff.map((row) => (
                      <li key={JSON.stringify([row.id, row.name])}>
                        {row.name} · {toFa(row.count)}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-[#6e6e73] dark:text-[#a1a1a6]">
                    تحویل پذیرفته‌شده‌ای ثبت نشده است.
                  </p>
                )}
              </section>

              <section className="space-y-1.5">
                <h2 className="font-semibold text-[#1d1d1f] dark:text-white">
                  پیشرفت سفارش‌های ثبت‌شده در این روز
                </h2>
                <ol className="list-inside list-decimal space-y-1">
                  {[...woodOrders]
                    .sort((a, b) => (b.progressPercent || 0) - (a.progressPercent || 0))
                    .map((order) => (
                      <li key={order.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedOrderId(order.id)}
                          className="font-medium text-[#007aff] hover:underline"
                        >
                          {order.code} · {toFa(order.progressPercent || 0)}٪
                        </button>
                      </li>
                    ))}
                </ol>
              </section>
            </div>
          )}
        </ProdCard>
      )}

      {/* خلاصه آمار */}
      <div className="flex flex-wrap items-center gap-2.5">
        <StatPill label="در حال ساخت" value={toFa(inProgressCount)} tone="primary" />
        <StatPill label="آماده بارگیری و ارسال" value={toFa(readyCount)} tone="cyan" />
        <StatPill label="نصب و تحویل‌شده" value={toFa(completedCount)} tone="success" />
        <StatPill label="کل سفارش‌ها" value={toFa(totalCount)} tone="neutral" />
      </div>

      {/* فیلترها و جستجو */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-[14px] border border-black/[0.08] bg-white p-1 dark:border-white/[0.12] dark:bg-[#1c1c1e]">
          {(
            [
              ["ALL", "همه سفارش‌ها"],
              ["IN_PROGRESS", "در حال ساخت"],
              ["READY", "آماده اعزام"],
              ["COMPLETED", "تحویل‌شده"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveFilter(key)}
              className={cn(
                "min-h-[38px] rounded-[10px] px-3.5 text-[13px] font-semibold transition-colors",
                activeFilter === key
                  ? "bg-[#007aff] text-white"
                  : "text-[#6e6e73] hover:bg-[#f5f5f7] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:bg-[#2c2c2e] dark:hover:text-white",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full max-w-xs">
          <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#6e6e73]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی کد سفارش یا نام مشتری..."
            className="h-10 rounded-[12px] pe-9 text-[13px]"
          />
        </div>
      </div>

      {/* لیست سفارش‌ها */}
      {isLoadingWood ? (
        <ProdCard padding="lg" className="text-center text-[13px] text-[#6e6e73]">
          در حال دریافت وضعیت سفارش‌ها...
        </ProdCard>
      ) : filteredOrders.length === 0 ? (
        <ProdEmptyState
          title="سفارشی با این مشخصات پیدا نشد"
          description="فیلتر یا عبارت جستجو را تغییر دهید."
        />
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((order) => {
            const percent = Math.min(100, Math.max(0, order.progressPercent || 0));
            const photoCount =
              order.stageUpdates?.reduce(
                (sum: number, u: any) => sum + (u.photos?.length || 0),
                0,
              ) || 0;
            const notesCount = order.stageUpdates?.length || 0;

            return (
              <ProdCard
                key={order.id}
                interactive
                padding="md"
                onClick={() => setSelectedOrderId(order.id)}
              >
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-[8px] bg-[#007aff]/10 px-2.5 py-0.5 font-mono text-[13px] font-bold text-[#005ecb]">
                        {order.code}
                      </span>
                      <h3 className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                        {order.projectTitle || "سفارش تولید"}
                      </h3>
                      <StationChip code={order.currentStage || "SAW"} size="sm" />

                      {photoCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-[10px] border border-[#248a3d]/25 bg-[#248a3d]/10 px-2.5 py-0.5 text-[12px] font-medium text-[#1d7232]">
                          <Camera className="size-3.5" />
                          {toFa(photoCount)} عکس
                        </span>
                      )}

                      {notesCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-[10px] border border-[#007aff]/25 bg-[#007aff]/10 px-2.5 py-0.5 text-[12px] font-medium text-[#005ecb]">
                          <MessageSquare className="size-3.5" />
                          {toFa(notesCount)} یادداشت
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      <span>
                        مشتری:{" "}
                        <strong className="text-[#1d1d1f] dark:text-white">
                          {order.customerName || "ثبت نشده"}
                        </strong>
                      </span>
                      {order.customerPhone && (
                        <span className="font-mono">({order.customerPhone})</span>
                      )}
                      {order.assignedInstaller && (
                        <span className="flex items-center gap-1 font-semibold text-[#1d7232]">
                          <UserCheck className="size-3.5" />
                          نصاب: {order.assignedInstaller}
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <Calendar className="size-3.5" />
                        ثبت: {faDate(order.createdAt)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 self-end md:self-center shrink-0">
                    <div onClick={(e) => e.stopPropagation()}>
                      <OrderWorkshopPdfButtons
                        orderId={order.id}
                        orderCode={order.code}
                        variant="light"
                        size="sm"
                      />
                    </div>
                    <BigActionButton
                      variant="primary"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedOrderId(order.id);
                      }}
                    >
                      <Eye className="size-4" />
                      <span>پرونده و عکس‌ها</span>
                    </BigActionButton>

                    <BigActionButton
                      variant="secondary"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSendOrder(order);
                      }}
                    >
                      <Share2 className="size-4 text-[#007aff]" />
                      <span>ارسال به مشتری</span>
                    </BigActionButton>

                    {order.chatGroup?.channelId && (
                      <Link
                        href={`/admin/chat?channel=${encodeURIComponent(order.chatGroup.channelId)}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex h-11 items-center justify-center gap-1.5 rounded-[12px] border border-[#007aff]/30 bg-[#007aff]/10 px-3 text-[13px] font-semibold text-[#005ecb] hover:bg-[#007aff]/15 dark:text-[#66b0ff]"
                        title="باز کردن گروه چت پروژه"
                      >
                        <MessageSquare className="size-4" />
                        <span>گروه پروژه</span>
                      </Link>
                    )}

                    {order.trackingToken && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          window.open(`/track/${order.trackingToken}`, "_blank");
                        }}
                        className="inline-flex h-11 items-center justify-center rounded-[12px] border border-black/[0.12] bg-white px-3 text-[#6e6e73] hover:text-[#1d1d1f] dark:border-white/[0.14] dark:bg-[#2c2c2e]"
                        title="مشاهده صفحه پیگیری مشتری"
                      >
                        <ExternalLink className="size-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-3 rounded-[12px] border border-black/[0.06] bg-[#f5f5f7] p-3 dark:border-white/[0.08] dark:bg-[#2c2c2e]">
                  <div className="mb-2 flex items-center justify-between text-[13px]">
                    <span className="font-medium text-[#1d1d1f] dark:text-white">
                      پیشرفت فیزیکی کارگاه:
                    </span>
                    <span className="font-mono font-bold text-[#007aff]">
                      {toFa(percent)}٪
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/[0.12]">
                    <div
                      className="h-full rounded-full bg-[#007aff] transition-all duration-300"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              </ProdCard>
            );
          })}
        </div>
      )}

      <ProjectJourneyDetailDialog
        open={Boolean(selectedOrderId)}
        onOpenChange={(op) => !op && setSelectedOrderId(null)}
        orderId={selectedOrderId}
        onOpenSendToCustomer={(ord) => setSendOrder(ord)}
      />

      <SendToCustomerDialog
        open={Boolean(sendOrder)}
        onOpenChange={(op) => !op && setSendOrder(null)}
        order={sendOrder}
      />
    </ProdPage>
  );
}
