"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Boxes,
  ClipboardCheck,
  ClipboardList,
  Flame,
  Mail,
  PackageCheck,
  Printer,
  ShieldAlert,
  Truck,
} from "lucide-react";

import {
  getPendingOperations,
  getProductRequests,
  getPendingLabels,
  getWorkTasks,
  getInboundReceipts,
  getOfficeKartabl,
  getMyActiveShiftChecklists,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { ReviewPanel } from "../review/page";
import { ProductRequestsPanel } from "../product-requests/page";
import { LabelsPanel } from "../labels/page";
import { WorkTasksPanel } from "./work-tasks-panel";
import { InboundPanel } from "./inbound-panel";
import { OfficeKartablPanel, SecretariatPanel } from "./office-kartabl-panel";
import { ShiftChecklistsPanel } from "./shift-checklists-panel";

function useInboxCounts(canSeeWarehouseOps: boolean) {
  const userId = useAuthStore((s) => s.user?.id);

  const office = useQuery({
    queryKey: ["office-kartabl", userId],
    queryFn: getOfficeKartabl,
    refetchInterval: 15_000,
    retry: false,
  });

  const tasks = useQuery({
    queryKey: ["work-tasks-count"],
    queryFn: () => getWorkTasks(),
    enabled: canSeeWarehouseOps,
    refetchInterval: 5000,
  });

  const ops = useQuery({
    queryKey: ["pending-operations"],
    queryFn: () => getPendingOperations(),
    enabled: canSeeWarehouseOps,
    refetchInterval: 5000,
  });

  const requests = useQuery({
    queryKey: ["product-requests", "PENDING"],
    queryFn: () => getProductRequests("PENDING"),
    enabled: canSeeWarehouseOps,
    refetchInterval: 5000,
  });

  const labels = useQuery({
    queryKey: ["pending-labels-count"],
    queryFn: () => getPendingLabels({ limit: 300 }),
    enabled: canSeeWarehouseOps,
    refetchInterval: 5000,
  });

  const inbound = useQuery({
    queryKey: ["inbound-receipts-count"],
    queryFn: () => getInboundReceipts(),
    enabled: canSeeWarehouseOps,
    refetchInterval: 5000,
  });

  const checklists = useQuery({
    queryKey: ["shift-checklists-count", userId],
    queryFn: () => getMyActiveShiftChecklists({ deviceType: "WEB" }),
    refetchInterval: 30_000,
    retry: false,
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
    officeApprovals:
      (office.data?.counts.pendingApprovals ?? 0) + (office.data?.counts.myReturned ?? 0),
    officeReferrals: office.data?.counts.openReferrals ?? 0,
    tasksActive: activeTasks.length,
    tasksUrgent: urgentTasks.length,
    ops: ops.data?.length ?? 0,
    requests: requests.data?.length ?? 0,
    labels: labels.data?.meta?.total ?? labels.data?.data?.length ?? 0,
    inboundPending,
    checklistsPending:
      (checklists.data?.summary?.pendingStart ?? 0) +
      (checklists.data?.summary?.pendingEnd ?? 0) +
      (checklists.data?.summary?.pendingOther ?? 0),
  };
}

function TabCount({
  n,
  urgent = false,
}: {
  n: number;
  urgent?: boolean;
}) {
  if (!n) return null;
  return (
    <Badge
      variant={urgent ? "destructive" : "secondary"}
      className={cn(
        "ms-1 tabular-nums text-[10px] h-4.5 px-1.5",
        urgent && "bg-rose-600 text-white",
      )}
    >
      {toFa(n)}
    </Badge>
  );
}

function InboxPageContent() {
  const user = useAuthStore((s) => s.user);
  const canSeeWarehouseOps = user?.role === "ADMIN" || user?.role === "MANAGER";
  const searchParams = useSearchParams();
  const paramTab = searchParams.get("tab");
  const paramRequestId = searchParams.get("requestId");
  const paramCorrId = searchParams.get("correspondenceId");

  const counts = useInboxCounts(canSeeWarehouseOps);
  const defaultTab =
    paramTab &&
    ["office", "secretariat", "tasks", "checklists", "inbound", "operations", "requests", "labels"].includes(
      paramTab,
    )
      ? paramTab
      : canSeeWarehouseOps
        ? "tasks"
        : "office";
  const [activeTab, setActiveTab] = React.useState<string>(defaultTab);

  React.useEffect(() => {
    if (
      paramTab &&
      ["office", "secretariat", "tasks", "checklists", "inbound", "operations", "requests", "labels"].includes(
        paramTab,
      )
    ) {
      setActiveTab(paramTab);
    }
  }, [paramTab]);

  return (
    <div className="flex flex-col gap-4 select-none" dir="rtl">
      <PageHeader
        title="کارتابل وظایف، درخواست‌های اداری و دبیرخانه"
        description="مدیریت گردش تأیید و مکاتبات رسمی مستقل از انبار، در کنار وظایف عملیاتی"
        icon={ClipboardCheck}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {counts.tasksUrgent > 0 && canSeeWarehouseOps && (
              <Badge variant="destructive" className="gap-1 text-xs py-1 px-2.5">
                <Flame className="size-3.5" />
                {toFa(counts.tasksUrgent)} فوری
              </Badge>
            )}
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border/70 bg-muted/30 px-3 py-1.5 text-xs">
              <span>
                کارتابل اداری:{" "}
                <strong className="font-mono">
                  {toFa(counts.officeApprovals + counts.officeReferrals)}
                </strong>
              </span>
              {canSeeWarehouseOps && (
                <>
                  <span className="text-border">|</span>
                  <span>
                    وظایف انبار: <strong className="font-mono">{toFa(counts.tasksActive)}</strong>
                  </span>
                </>
              )}
            </div>
          </div>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="h-auto w-full justify-start overflow-x-auto flex-nowrap bg-card border border-border rounded-xl p-1 gap-1">
          <TabsTrigger
            value="office"
            className="gap-1.5 text-xs font-bold rounded-lg px-3 py-2 whitespace-nowrap data-[state=active]:bg-primary/10 data-[state=active]:text-primary"
          >
            <ClipboardList className="size-3.5" />
            کارتابل اداری و درخواست‌ها
            <TabCount n={counts.officeApprovals} urgent={counts.officeApprovals > 0} />
          </TabsTrigger>

          <TabsTrigger
            value="secretariat"
            className="gap-1.5 text-xs font-bold rounded-lg px-3 py-2 whitespace-nowrap data-[state=active]:bg-primary/10 data-[state=active]:text-primary"
          >
            <Mail className="size-3.5" />
            دبیرخانه و مکاتبات
            <TabCount n={counts.officeReferrals} />
          </TabsTrigger>

          <TabsTrigger
            value="checklists"
            className="gap-1.5 text-xs font-bold rounded-lg px-3 py-2 whitespace-nowrap data-[state=active]:bg-primary/10 data-[state=active]:text-primary"
          >
            <ClipboardCheck className="size-3.5" />
            چک‌لیست‌های شیفت
            <TabCount n={counts.checklistsPending} />
          </TabsTrigger>

          {canSeeWarehouseOps && (
            <>
              <TabsTrigger
                value="tasks"
                className="gap-1.5 text-xs font-bold rounded-lg px-3 py-2 whitespace-nowrap data-[state=active]:bg-primary/10 data-[state=active]:text-primary"
              >
                <PackageCheck className="size-3.5" />
                وظایف عملیاتی انبار
                <TabCount n={counts.tasksActive} urgent={counts.tasksUrgent > 0} />
              </TabsTrigger>

              <TabsTrigger
                value="inbound"
                className="gap-1.5 text-xs font-bold rounded-lg px-3 py-2 whitespace-nowrap data-[state=active]:bg-primary/10 data-[state=active]:text-primary"
              >
                <Truck className="size-3.5" />
                گیت ورود بار (GRN)
                <TabCount n={counts.inboundPending} />
              </TabsTrigger>

              <TabsTrigger
                value="operations"
                className="gap-1.5 text-xs font-bold rounded-lg px-3 py-2 whitespace-nowrap data-[state=active]:bg-primary/10 data-[state=active]:text-primary"
              >
                <ShieldAlert className="size-3.5" />
                بازبینی عملیات
                <TabCount n={counts.ops} />
              </TabsTrigger>

              <TabsTrigger
                value="requests"
                className="gap-1.5 text-xs font-bold rounded-lg px-3 py-2 whitespace-nowrap data-[state=active]:bg-primary/10 data-[state=active]:text-primary"
              >
                <Boxes className="size-3.5" />
                درخواست کالا
                <TabCount n={counts.requests} />
              </TabsTrigger>

              <TabsTrigger
                value="labels"
                className="gap-1.5 text-xs font-bold rounded-lg px-3 py-2 whitespace-nowrap data-[state=active]:bg-primary/10 data-[state=active]:text-primary"
              >
                <Printer className="size-3.5" />
                چاپ لیبل‌ها
                <TabCount n={counts.labels} />
              </TabsTrigger>
            </>
          )}
        </TabsList>

        <TabsContent value="office" className="mt-3">
          <OfficeKartablPanel initialRequestId={paramRequestId} />
        </TabsContent>

        <TabsContent value="secretariat" className="mt-3">
          <SecretariatPanel initialCorrespondenceId={paramCorrId} />
        </TabsContent>

        <TabsContent value="checklists" className="mt-3">
          <ShiftChecklistsPanel canManage={canSeeWarehouseOps} />
        </TabsContent>

        {canSeeWarehouseOps && (
          <>
            <TabsContent value="tasks" className="mt-3">
              <WorkTasksPanel embedded />
            </TabsContent>

            <TabsContent value="inbound" className="mt-3">
              <InboundPanel embedded />
            </TabsContent>

            <TabsContent value="operations" className="mt-3">
              <ReviewPanel embedded />
            </TabsContent>

            <TabsContent value="requests" className="mt-3">
              <ProductRequestsPanel embedded />
            </TabsContent>

            <TabsContent value="labels" className="mt-3">
              <LabelsPanel embedded />
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}

export default function InboxPage() {
  return (
    <React.Suspense
      fallback={
        <Card className="p-8 text-center text-xs text-muted-foreground">
          در حال بارگذاری کارتابل…
        </Card>
      }
    >
      <InboxPageContent />
    </React.Suspense>
  );
}
