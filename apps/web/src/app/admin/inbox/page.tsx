"use client";

/**
 * کارتابل جامع وظایف و کنترل جریان کار (Warehouse OS Inbox & Task Management Hub)
 *
 * نقطه مرکزی مدیریت و پایش تمام جریانات عملیاتی منتظر تصمیم و اجرا:
 * ۱. وظایف کاری کارگران (Work Tasks: برداشت کالا PICK و چیدن در قفسه PUTAWAY با اولویت فوری/عادی)
 * ۲. بازبینی عملیات‌های معلق انبارداری (تایید کسری یا مازاد ثبتی پرسنل)
 * ۳. گیت بازرسی و بارنامه‌های ورودی انبار (Inbound Goods Receipt Notes - GRN)
 * ۴. درخواست‌های ایجاد کالای جدید از طرف فروشندگان یا انبارداران
 * ۵. صف چاپ لیبل‌های بارکد قفسه و کالا
 */

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Flame,
  HardHat,
  Inbox,
  Layers,
  Package,
  PackageCheck,
  Plus,
  Printer,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Truck,
  Users,
} from "lucide-react";

import {
  getPendingOperations,
  getProductRequests,
  getPendingLabels,
  getWorkTasks,
  getInboundReceipts,
} from "@/lib/api";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { ReviewPanel } from "../review/page";
import { ProductRequestsPanel } from "../product-requests/page";
import { LabelsPanel } from "../labels/page";
import { WorkTasksPanel } from "./work-tasks-panel";
import { InboundPanel } from "./inbound-panel";

/** شمارنده‌های زنده کارتابل */
function useInboxCounts() {
  const tasks = useQuery({
    queryKey: ["work-tasks-count"],
    queryFn: () => getWorkTasks(),
    refetchInterval: 5000,
  });

  const ops = useQuery({
    queryKey: ["pending-operations"],
    queryFn: () => getPendingOperations(),
    refetchInterval: 5000,
  });

  const requests = useQuery({
    queryKey: ["product-requests", "PENDING"],
    queryFn: () => getProductRequests("PENDING"),
    refetchInterval: 5000,
  });

  const labels = useQuery({
    queryKey: ["pending-labels-count"],
    queryFn: () => getPendingLabels({ limit: 300 }),
    refetchInterval: 5000,
  });

  const inbound = useQuery({
    queryKey: ["inbound-receipts-count"],
    queryFn: () => getInboundReceipts(),
    refetchInterval: 5000,
  });

  const allTasks = tasks.data ?? [];
  const activeTasks = allTasks.filter(
    (t) => t.status === "PENDING" || t.status === "IN_PROGRESS",
  );
  const urgentTasks = activeTasks.filter((t) => t.priority === "URGENT");

  const inboundPending = (inbound.data ?? []).filter(
    (r) => r.status === "PENDING_VERIFICATION",
  ).length;

  return {
    tasksActive: activeTasks.length,
    tasksUrgent: urgentTasks.length,
    tasksTotal: allTasks.length,
    ops: ops.data?.length ?? 0,
    requests: requests.data?.length ?? 0,
    labels: labels.data?.meta?.total ?? labels.data?.data?.length ?? 0,
    inboundPending,
    isLoading: tasks.isLoading || ops.isLoading || requests.isLoading,
  };
}

/** عددِ کنارِ عنوانِ تب */
function TabCount({
  n,
  variant = "destructive",
  urgent = false,
}: {
  n: number;
  variant?: "destructive" | "secondary" | "outline";
  urgent?: boolean;
}) {
  if (!n) return null;
  return (
    <Badge
      variant={variant}
      className={cn(
        "mr-1.5 tabular-nums text-[10px] h-4.5 px-1.5",
        urgent && "bg-rose-600 text-white animate-pulse",
      )}
    >
      {toFa(n)}
    </Badge>
  );
}

export default function InboxPage() {
  const counts = useInboxCounts();
  const [activeTab, setActiveTab] = React.useState<string>("tasks");

  return (
    <div className="flex flex-col gap-5 p-4 sm:p-6 transition-all select-none">
      <PageHeader
        title="کارتابل جامع وظایف و کنترل جریان کار"
        description="نقطه عطف مدیریت وظایف پرسنل، بازبینی عملیات انبارداری، گیت محموله‌های ورودی، درخواست‌های کالا و چاپ بارکدها"
        icon={ClipboardCheck}
        actions={
          <div className="flex items-center gap-2">
            {counts.tasksUrgent > 0 && (
              <Badge variant="destructive" className="gap-1 text-xs py-1 px-2.5 animate-pulse">
                <Flame className="size-3.5" />
                {toFa(counts.tasksUrgent)} وظیفه اضطراری در صف
              </Badge>
            )}
          </div>
        }
      />

      {/* تب‌های ناوبری کارتابل وظایف */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="h-11 p-1.5 bg-muted/70 backdrop-blur-xs border border-border/70 rounded-2xl flex flex-wrap gap-1.5 shadow-2xs">
          <TabsTrigger value="tasks" className="gap-2 text-xs font-bold rounded-xl data-[state=active]:shadow-xs transition-all">
            <PackageCheck className="size-3.5 text-primary" />
            وظایف عملیاتی انبار
            <TabCount n={counts.tasksActive} urgent={counts.tasksUrgent > 0} />
          </TabsTrigger>

          <TabsTrigger value="operations" className="gap-2 text-xs font-bold rounded-xl data-[state=active]:shadow-xs transition-all">
            <ShieldAlert className="size-3.5 text-amber-600" />
            بازبینی عملیات کارگر
            <TabCount n={counts.ops} />
          </TabsTrigger>

          <TabsTrigger value="inbound" className="gap-2 text-xs font-bold rounded-xl data-[state=active]:shadow-xs transition-all">
            <Truck className="size-3.5 text-teal-600" />
            گیت ورود و بازرسی بار (GRN)
            <TabCount n={counts.inboundPending} />
          </TabsTrigger>

          <TabsTrigger value="requests" className="gap-2 text-xs font-bold rounded-xl data-[state=active]:shadow-xs transition-all">
            <Boxes className="size-3.5 text-blue-600" />
            درخواست کالا
            <TabCount n={counts.requests} />
          </TabsTrigger>

          <TabsTrigger value="labels" className="gap-2 text-xs font-bold rounded-xl data-[state=active]:shadow-xs transition-all">
            <Printer className="size-3.5 text-indigo-600" />
            چاپ لیبل‌ها
            <TabCount n={counts.labels} />
          </TabsTrigger>
        </TabsList>

        {/* محتوای تب ۱: وظایف عملیاتی انبار */}
        <TabsContent value="tasks" className="mt-4">
          <WorkTasksPanel embedded />
        </TabsContent>

        {/* محتوای تب ۲: بازبینی عملیات */}
        <TabsContent value="operations" className="mt-4">
          <ReviewPanel embedded />
        </TabsContent>

        {/* محتوای تب ۳: گیت ورود بار */}
        <TabsContent value="inbound" className="mt-4">
          <InboundPanel embedded />
        </TabsContent>

        {/* محتوای تب ۴: درخواست کالا */}
        <TabsContent value="requests" className="mt-4">
          <ProductRequestsPanel embedded />
        </TabsContent>

        {/* محتوای تب ۵: لیبل‌ها */}
        <TabsContent value="labels" className="mt-4">
          <LabelsPanel embedded />
        </TabsContent>
      </Tabs>
    </div>
  );
}
