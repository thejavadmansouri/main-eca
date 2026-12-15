"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Factory,
  History,
  Scissors,
  Layers,
  Wrench,
  Sparkles,
  PackageCheck,
  Truck,
  HardHat,
  ShieldCheck,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RefreshCw,
  Search,
  Filter,
  Compass,
  ArrowRight,
  UserCheck,
  FileText,
  DollarSign,
  Plus,
  Play,
  Check,
  ChevronRight,
  Flame,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { getShopfloorMatrix, advanceOrderStage } from "@/lib/api";
import { faDate, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ShopfloorMatrixResponse, ShopfloorMatrixItem, WorkstationRow, ProductionOrderRow } from "@/lib/types";
import { WorkstationsManagementDialog } from "./workstations-management-dialog";
import { OrderRouteCustomizerDialog } from "./order-route-customizer-dialog";
import { StationHandoverDialog } from "@/components/wood/station-handover-dialog";
import { JobCostingDialog } from "./job-costing-dialog";
import { useToast } from "@/hooks/use-toast";

export function ShopfloorMatrixTab({ onAddOrder }: { onAddOrder?: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = React.useState("");
  const [onlyDelayed, setOnlyDelayed] = React.useState(false);
  const [selectedStationFilter, setSelectedStationFilter] = React.useState<string>("ALL");

  // Modals
  const [isWorkstationsOpen, setIsWorkstationsOpen] = React.useState(false);
  const [routeOrder, setRouteOrder] = React.useState<ProductionOrderRow | null>(null);
  const [handoverOrder, setHandoverOrder] = React.useState<ProductionOrderRow | null>(null);
  const [costingOrderId, setCostingOrderId] = React.useState<string | null>(null);

  const {
    data,
    isLoading,
    refetch,
    isRefetching,
  } = useQuery<ShopfloorMatrixResponse>({
    queryKey: ["shopfloor-matrix"],
    queryFn: getShopfloorMatrix,
    refetchInterval: 10000, // بروزرسانی زنده هر ۱۰ ثانیه
  });

  const workstations = data?.workstations || [];
  const matrix = data?.matrix || [];

  const filteredMatrix = React.useMemo(() => {
    return matrix.filter((item) => {
      if (onlyDelayed && !item.isDelayed) return false;
      if (selectedStationFilter !== "ALL" && item.currentStage !== selectedStationFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchCode = item.orderCode?.toLowerCase().includes(q);
        const matchCustomer = item.customerName?.toLowerCase().includes(q);
        const matchTitle = item.projectTitle?.toLowerCase().includes(q);
        if (!matchCode && !matchCustomer && !matchTitle) return false;
      }
      return true;
    });
  }, [matrix, onlyDelayed, selectedStationFilter, searchQuery]);

  const delayedCount = matrix.filter((m) => m.isDelayed).length;

  return (
    <div className="space-y-4">
      {/* هدر آمار ماتریس و دکمه‌های کنترلی */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <Card className="p-3.5 border border-border bg-card shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-muted-foreground">کل سفارشات در جریان:</span>
            <div className="text-xl font-bold font-mono text-foreground mt-0.5">
              {toFa(matrix.length)} <span className="text-xs font-normal text-muted-foreground">پروژه</span>
            </div>
          </div>
          <div className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
            <Factory className="size-5" />
          </div>
        </Card>

        <Card className="p-3.5 border border-border bg-card shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-muted-foreground">ایستگاه‌های کاری فعال:</span>
            <div className="text-xl font-bold font-mono text-foreground mt-0.5">
              {toFa(workstations.length)} <span className="text-xs font-normal text-muted-foreground">ایستگاه</span>
            </div>
          </div>
          <div className="size-9 rounded-lg bg-indigo-500/10 text-indigo-600 flex items-center justify-center">
            <Compass className="size-5" />
          </div>
        </Card>

        <Card
          onClick={() => setOnlyDelayed(!onlyDelayed)}
          className={cn(
            "p-3.5 border shadow-xs flex items-center justify-between cursor-pointer transition-all",
            delayedCount > 0
              ? "border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20"
              : "border-border bg-card"
          )}
        >
          <div>
            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">سفارشات دارای تاخیر:</span>
            <div className="text-xl font-bold font-mono text-amber-800 dark:text-amber-300 mt-0.5">
              {toFa(delayedCount)} <span className="text-xs font-normal">مورد نیازمند تسریع</span>
            </div>
          </div>
          <div className="size-9 rounded-lg bg-amber-500/20 text-amber-700 flex items-center justify-center">
            <AlertTriangle className="size-5" />
          </div>
        </Card>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => setIsWorkstationsOpen(true)}
            variant="outline"
            className="flex-1 h-full gap-2 border-border shadow-xs text-xs font-bold"
          >
            <Compass className="size-4 text-primary" />
            <span>تنظیم ایستگاه‌ها و اپراتورها</span>
          </Button>
          {onAddOrder && (
            <Button
              size="sm"
              onClick={onAddOrder}
              className="h-full px-3 text-xs bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs gap-1.5"
            >
              <Plus className="size-4" />
              سفارش جدید
            </Button>
          )}
        </div>
      </div>

      {/* نوار فیلتر و جستجو */}
      <Card className="p-3 border border-border bg-card shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative min-w-[220px] max-w-sm">
            <Search className="size-3.5 absolute right-2.5 top-2.5 text-muted-foreground" />
            <Input
              placeholder="جستجو بر اساس شماره سفارش، نام کارفرما یا پروژه..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="text-xs pr-8 h-8"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
            <Button
              size="sm"
              variant={selectedStationFilter === "ALL" ? "default" : "outline"}
              onClick={() => setSelectedStationFilter("ALL")}
              className="h-7 text-[11px] px-2.5"
            >
              همه ایستگاه‌ها
            </Button>
            {workstations.map((st) => (
              <Button
                key={st.id}
                size="sm"
                variant={selectedStationFilter === st.code ? "default" : "outline"}
                onClick={() => setSelectedStationFilter(st.code)}
                className="h-7 text-[11px] px-2.5 gap-1 font-mono"
              >
                <span
                  className="size-2 rounded-full inline-block"
                  style={{ backgroundColor: st.color || "#3b82f6" }}
                />
                {st.name}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => refetch()}
            disabled={isRefetching}
            className="h-8 text-xs text-muted-foreground hover:text-foreground gap-1.5"
          >
            <RefreshCw className={cn("size-3.5", isRefetching && "animate-spin")} />
            بروزرسانی
          </Button>
        </div>
      </Card>

      {/* ماتریس دو بعدی سفارشات × ایستگاه‌ها */}
      <Card className="p-0 overflow-hidden border border-border shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/60 text-muted-foreground">
                <th className="p-3 font-bold text-foreground min-w-[200px]">سفارش چوب و کارفرما</th>
                <th className="p-3 font-semibold text-center w-24">پیشرفت</th>
                {workstations.map((st) => (
                  <th key={st.id} className="p-3 text-center min-w-[120px] border-r border-border/50">
                    <div className="flex flex-col items-center gap-0.5">
                      <div className="flex items-center gap-1">
                        <span
                          className="size-2 rounded-full inline-block shrink-0"
                          style={{ backgroundColor: st.color || "#3b82f6" }}
                        />
                        <span className="font-bold text-foreground text-[11px]">{st.name}</span>
                      </div>
                      <span className="text-[10px] text-muted-foreground font-mono">
                        {st.assignedUserName || "عمومی"}
                      </span>
                      <Link
                        href={`/admin/wood-industry/station?station=${encodeURIComponent(st.code)}&tab=history`}
                        className="mt-1 inline-flex items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary/10"
                        title={`مشاهده تاریخچه عبور از ${st.name}`}
                      >
                        <History className="size-2.5" />
                        <span>تاریخچه</span>
                      </Link>
                    </div>
                  </th>
                ))}
                <th className="p-3 font-semibold text-center min-w-[140px]">عملیات کارگاهی</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredMatrix.map((row) => (
                <tr
                  key={row.orderId}
                  className={cn(
                    "hover:bg-muted/30 transition-colors",
                    row.isDelayed && "bg-amber-500/5"
                  )}
                >
                  {/* اطلاعات سفارش */}
                  <td className="p-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-foreground text-xs">{row.orderCode}</span>
                        {row.isDelayed && (
                          <Badge variant="destructive" className="text-[9px] h-4 px-1 gap-0.5">
                            <AlertTriangle className="size-2.5" /> تاخیر
                          </Badge>
                        )}
                        <Badge variant="outline" className="text-[9px] px-1 h-3.5">
                          {toFa(row.totalParts)} قطعه
                        </Badge>
                      </div>
                      <div className="text-[11px] font-bold text-foreground">{row.customerName}</div>
                      <div className="text-[10px] text-muted-foreground line-clamp-1">{row.projectTitle}</div>
                    </div>
                  </td>

                  {/* درصد پیشرفت کل */}
                  <td className="p-3 text-center">
                    <div className="space-y-1">
                      <span className="font-mono font-bold text-xs text-foreground">
                        {toFa(row.progressPercent || 0)}٪
                      </span>
                      <Progress value={row.progressPercent || 0} className="h-1.5 w-16 mx-auto" />
                    </div>
                  </td>

                  {/* ستون‌های وضعیت هر ایستگاه */}
                  {row.stationStatuses.map((stStatus) => {
                    if (!stStatus.inRoute) {
                      return (
                        <td
                          key={stStatus.stationCode}
                          className="p-3 text-center border-r border-border/50 bg-muted/20"
                          title="این ایستگاه در روتینگ این سفارش تعریف نشده است"
                        >
                          <span className="text-muted-foreground/40 font-mono text-sm">—</span>
                        </td>
                      );
                    }

                    if (stStatus.isCompleted) {
                      return (
                        <td
                          key={stStatus.stationCode}
                          className="p-3 text-center border-r border-border/50 bg-emerald-500/5"
                          title="تکمیل شده در این ایستگاه"
                        >
                          <div className="inline-flex items-center justify-center size-6 rounded-full bg-emerald-500/15 text-emerald-600">
                            <Check className="size-3.5 stroke-[2.5]" />
                          </div>
                        </td>
                      );
                    }

                    if (stStatus.isCurrent) {
                      return (
                        <td
                          key={stStatus.stationCode}
                          className="p-3 text-center border-r border-border/50 bg-primary/10 relative"
                        >
                          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold shadow-xs animate-pulse">
                            <Play className="size-2.5 fill-current" />
                            <span>در حال کار</span>
                          </div>
                        </td>
                      );
                    }

                    // در صف انتظار (Pending)
                    return (
                      <td
                        key={stStatus.stationCode}
                        className="p-3 text-center border-r border-border/50 text-muted-foreground"
                      >
                        <span className="text-[10px] font-medium opacity-60">در نوبت</span>
                      </td>
                    );
                  })}

                  {/* عملیات سریع مدیر */}
                  <td className="p-3 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setRouteOrder({
                            id: row.orderId,
                            code: row.orderCode,
                            customerName: row.customerName,
                            projectTitle: row.projectTitle,
                            currentStage: row.currentStage,
                          } as any)
                        }
                        className="h-7 text-[11px] px-2 gap-1"
                        title="تغییر توالی و مسیر ایستگاه‌ها"
                      >
                        <Compass className="size-3 text-indigo-600" />
                        مسیر
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setHandoverOrder({
                            id: row.orderId,
                            code: row.orderCode,
                            customerName: row.customerName,
                            projectTitle: row.projectTitle,
                            currentStage: row.currentStage,
                          } as any)
                        }
                        className="h-7 text-[11px] px-2 gap-1 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 border-emerald-500/30"
                        title="کنترل کیفی و تحویل مرحله"
                      >
                        <ShieldCheck className="size-3 text-emerald-600" />
                        تحویل
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setCostingOrderId(row.orderId)}
                        className="h-7 text-[11px] px-1.5 text-muted-foreground hover:text-foreground"
                        title="محاسبه بهای تمام شده (Job Costing)"
                      >
                        <DollarSign className="size-3" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}

              {filteredMatrix.length === 0 && !isLoading && (
                <tr>
                  <td colSpan={workstations.length + 3} className="p-8 text-center text-muted-foreground">
                    <Factory className="size-8 mx-auto mb-2 opacity-40" />
                    <p className="text-xs font-semibold text-foreground">هیچ سفارشی مطابق فیلتر یافت نشد</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* مودال‌های جانبی */}
      <WorkstationsManagementDialog
        open={isWorkstationsOpen}
        onOpenChange={setIsWorkstationsOpen}
      />

      <OrderRouteCustomizerDialog
        open={!!routeOrder}
        onOpenChange={(op) => !op && setRouteOrder(null)}
        order={routeOrder}
      />

      <StationHandoverDialog
        open={!!handoverOrder}
        onOpenChange={(op) => !op && setHandoverOrder(null)}
        order={handoverOrder}
        currentStationCode={handoverOrder?.currentStage || "SAW"}
        workstations={workstations}
      />

      {costingOrderId && (
        <JobCostingDialog
          orderId={costingOrderId}
          onClose={() => setCostingOrderId(null)}
        />
      )}
    </div>
  );
}
