"use client";

// نوار ابزار ایستگاه خط تولید — ابزارهای مرتبط با هر ایستگاه (برش، CNC و…)
// کنتور استهلاک، سررسید نگهداری و ثبت سریع کارکرد بدون ترک کردن کنسول اسکن.
import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Wrench, Clock, Send, TriangleAlert, Loader2 } from "lucide-react";

import {
  getWorkshopTools,
  getMachines,
  recordToolUsage,
  sendToolToSharpening,
} from "@/lib/api";
import { toFa } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import type { WorkshopToolRow } from "@/lib/types";

type WorkshopToolWithMachine = WorkshopToolRow & {
  machineId?: string | null;
  machine?: { id: string; code: string; name: string } | null;
};

/** استخراج کد نوع ایستگاه پایه برای ایستگاه‌های مستقل دستگاه‌ها (مثلاً MCH-CNC-1 → CNC) */
function deriveBaseStationCode(
  code: string,
  stationMachines: Array<{ stationCode?: string | null }>,
): string {
  const upper = code.toUpperCase();
  if (["SAW", "EDGE", "CNC", "ASSM", "PACK"].includes(upper)) return upper;
  const fromMachine = stationMachines.find((m) => m.stationCode)?.stationCode?.toUpperCase();
  if (fromMachine) return fromMachine;
  if (upper.includes("SAW")) return "SAW";
  if (upper.includes("EDGE")) return "EDGE";
  if (upper.includes("CNC")) return "CNC";
  if (upper.includes("ASSM")) return "ASSM";
  if (upper.includes("PACK")) return "PACK";
  return upper;
}

/** ابزارهای مرتبط با هر ایستگاه — بر اساس نوع ابزار */
function toolsForStation(code: string, tools: WorkshopToolRow[]): WorkshopToolRow[] {
  switch (code) {
    case "SAW":
    case "EDGE":
      return tools.filter((t) => t.toolType === "MAIN_SAW" || t.toolType === "SCORER_SAW");
    case "CNC":
      return tools.filter((t) => t.toolType === "CNC_BIT" || t.toolType === "ROUTER_BIT");
    case "ASSM":
      return tools; // مونتاژ: همهٔ ابزارها دست‌به‌دست می‌شوند
    default:
      return [];
  }
}

export function StationToolsStrip({
  stationCode,
  workstationId,
  machineCodes,
}: {
  stationCode: string;
  workstationId?: string;
  machineCodes?: string[];
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [usageTarget, setUsageTarget] = React.useState<WorkshopToolRow | null>(null);
  const [amount, setAmount] = React.useState<number>(0);

  const { data: tools = [] } = useQuery({
    queryKey: ["workshop-tools"],
    queryFn: () => getWorkshopTools(),
  });

  // دستگاه‌های مستقر در همین ایستگاه — هشدار سرویس دوره‌ای و روغن‌کاری
  const { data: allMachines = [] } = useQuery({
    queryKey: ["machines"],
    queryFn: () => getMachines(),
  });
  const normalizedCode = stationCode.toUpperCase();
  const stationMachines = allMachines.filter((m) => {
    if (m.status === "RETIRED") return false;
    if (workstationId && m.workstationId === workstationId) return true;
    if (machineCodes?.some((mc) => mc.toUpperCase() === m.code.toUpperCase())) return true;
    if ((m.stationCode ?? "").toUpperCase() === normalizedCode) return true;
    if (normalizedCode.startsWith("MCH-") && normalizedCode.startsWith(`MCH-${m.code.toUpperCase()}`)) return true;
    return false;
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["workshop-tools"] });
    queryClient.invalidateQueries({ queryKey: ["workshop-tool"] });
  };

  const usageMutation = useMutation({
    mutationFn: ({ id, usage }: { id: string; usage: number }) => recordToolUsage(id, usage),
    onSuccess: () => {
      invalidate();
      setUsageTarget(null);
      toast({ title: "ثبت شد", description: "کارکرد ابزار ثبت و در پروندهٔ آن درج گردید." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const sharpenMutation = useMutation({
    mutationFn: (id: string) => sendToolToSharpening(id, "ارسال از کنسول خط تولید"),
    onSuccess: () => {
      invalidate();
      toast({ title: "ارسال به تیزکاری", description: "وضعیت ابزار به «در کارگاه تیزکنی» تغییر یافت." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const relevant = React.useMemo(() => {
    const typedTools = tools as WorkshopToolWithMachine[];
    const machineIds = new Set(stationMachines.map((m) => m.id));
    const mounted = typedTools.filter((t) => {
      const mid = t.machineId ?? t.machine?.id;
      return Boolean(mid && machineIds.has(mid));
    });
    const baseCode = deriveBaseStationCode(normalizedCode, stationMachines);
    const isDedicatedMachine = normalizedCode.startsWith("MCH-") || (Boolean(workstationId) && stationMachines.some((m) => m.workstationId === workstationId));
    const byStationType = toolsForStation(
      baseCode,
      isDedicatedMachine
        ? typedTools.filter((t) => {
            const mid = t.machineId ?? t.machine?.id;
            return !mid || machineIds.has(mid);
          })
        : typedTools,
    );
    const seen = new Set<string>();
    const combined: WorkshopToolRow[] = [];
    for (const t of [...mounted, ...byStationType]) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      combined.push(t);
    }
    return combined;
  }, [normalizedCode, stationMachines, tools, workstationId]);
  if (relevant.length === 0 && stationMachines.length === 0) return null;

  return (
    <Card className="p-3.5 border-border">
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
            <Wrench className="size-4" />
          </div>
          <div>
            <span className="text-xs font-black">ابزار و دستگاه این ایستگاه</span>
            <div className="text-[10px] text-muted-foreground">
              کنتور استهلاک، سررسید روغن‌کاری/سرویس — پیش از شروع و بعد از شیفت ثبت کنید
            </div>
          </div>
        </div>
        {relevant.some((t) => t.dueMaintenanceCount) || stationMachines.some((m) => (m.dueServiceCount ?? 0) > 0) ? (
          <Badge variant="outline" className="text-[10px] text-amber-700 bg-amber-500/10 border-amber-500/30">
            سررسید سرویس/نگهداری
          </Badge>
        ) : null}
      </div>

      {/* دستگاه‌های مستقر در ایستگاه */}
      {stationMachines.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 mb-2.5">
          {stationMachines.map((m) => {
            const isDue = (m.dueServiceCount ?? 0) > 0;
            return (
              <Link
                key={m.id}
                href={`/admin/machines/${m.id}`}
                className={`rounded-xl border p-2.5 transition-colors hover:border-primary/50 ${
                  isDue ? "border-amber-500/40 bg-amber-500/5" : "border-border bg-card"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-black text-primary bg-primary/10 px-1.5 py-0.5 rounded border border-primary/20">
                        {m.code}
                      </span>
                      {isDue ? <TriangleAlert className="size-3 text-amber-500" /> : null}
                    </div>
                    <div className="text-[11px] font-bold truncate">{m.name}</div>
                  </div>
                  <Badge
                    variant="outline"
                    className={`text-[9px] shrink-0 ${
                      isDue ? "text-amber-700 bg-amber-500/10 border-amber-500/30" : "text-emerald-700 bg-emerald-500/10 border-emerald-500/30"
                    }`}
                  >
                    {isDue ? `${toFa(m.dueServiceCount ?? 0)} سرویس سررسید` : "سرویس به‌روز"}
                  </Badge>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[10px] text-muted-foreground font-mono">
                  <span>
                    کارکرد: {toFa((Math.round(Number(m.currentUsage || 0) * 100) / 100).toLocaleString("en-US"))} {m.usageUnit === "METERS" ? "متر" : "ساعت"}
                  </span>
                  {m.stationWorkload && m.stationWorkload.queuedMeters > 0 ? (
                    <span className="text-blue-700 dark:text-blue-300 font-semibold">
                      صف: {toFa(Math.round(m.stationWorkload.queuedMeters * 10) / 10)} متر ≈ {toFa(m.stationWorkload.estimatedHours)} س
                    </span>
                  ) : null}
                </div>
              </Link>
            );
          })}
        </div>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
        {relevant.map((tool) => {
          const isCritical = tool.healthStatus === "CRITICAL_SHARPEN" || tool.status === "NEEDS_SHARPENING";
          const isSharpening = tool.status === "IN_SHARPENING";
          const isRetired = tool.status === "RETIRED";
          return (
            <div
              key={tool.id}
              className={`rounded-xl border p-2.5 ${
                isCritical
                  ? "border-red-500/40 bg-red-500/5"
                  : isSharpening
                  ? "border-blue-500/30 bg-blue-500/5"
                  : "border-border bg-card"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] font-black text-primary bg-primary/10 px-1.5 py-0.5 rounded border border-primary/20">
                      {tool.code}
                    </span>
                    {tool.dueMaintenanceCount ? <TriangleAlert className="size-3 text-amber-500" /> : null}
                  </div>
                  <Link
                    href={`/admin/wood-industry/tools/${tool.id}`}
                    className="block text-[11px] font-bold truncate hover:text-primary hover:underline"
                    title="پروندهٔ ابزار"
                  >
                    {tool.name}
                  </Link>
                </div>
                <Badge
                  variant="outline"
                  className={`text-[9px] shrink-0 ${
                    isCritical
                      ? "text-red-700 bg-red-500/10 border-red-500/30"
                      : isSharpening
                      ? "text-blue-700 bg-blue-500/10 border-blue-500/30"
                      : isRetired
                      ? "text-gray-600 bg-gray-500/10 border-gray-500/30"
                      : "text-emerald-700 bg-emerald-500/10 border-emerald-500/30"
                  }`}
                >
                  {isSharpening ? "در تیزکنی" : isCritical ? "تیزکاری" : isRetired ? "بازنشسته" : "آماده"}
                </Badge>
              </div>

              <div className="mt-1.5 flex items-center gap-2">
                <div className="flex-1 bg-muted rounded-full h-1.5 overflow-hidden">
                  <div
                    className={`h-1.5 rounded-full ${isCritical ? "bg-red-500" : tool.usagePercent >= 80 ? "bg-amber-500" : "bg-emerald-500"}`}
                    style={{ width: `${tool.usagePercent}%` }}
                  />
                </div>
                <span className="text-[10px] font-mono text-muted-foreground shrink-0">{toFa(tool.usagePercent)}%</span>
              </div>

              <div className="mt-2 flex items-center gap-1.5">
                {!isSharpening && !isRetired ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 flex-1 text-[10px] gap-1"
                      onClick={() => {
                        setUsageTarget(tool);
                        setAmount(tool.unit === "HOURS" ? 2 : 50);
                      }}
                    >
                      <Clock className="size-3" /> ثبت کارکرد
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className={`h-6 text-[10px] gap-1 ${isCritical ? "border-red-500/40 text-red-700 hover:bg-red-500/10" : ""}`}
                      disabled={sharpenMutation.isPending}
                      onClick={() => sharpenMutation.mutate(tool.id)}
                    >
                      <Send className="size-3" /> تیزکاری
                    </Button>
                  </>
                ) : isSharpening ? (
                  <span className="w-full text-center text-[10px] text-blue-700 bg-blue-500/10 rounded py-1">
                    در کارگاه تیزکنی — بعد از بازگشت کنتور صفر می‌شود
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {/* دیالوگ ثبت کارکرد */}
      <Dialog open={!!usageTarget} onOpenChange={(open) => !open && setUsageTarget(null)}>
        <DialogContent className="w-[92vw] max-w-md p-6 border border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">ثبت کارکرد ابزار</DialogTitle>
            <DialogDescription className="text-xs mt-0.5">
              مقدار کارکرد «{usageTarget?.name}» در این ایستگاه را وارد کنید — در پروندهٔ ابزار ثبت می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3 text-xs space-y-2">
            <label className="text-[11px] font-bold">
              مقدار ({usageTarget?.unit === "HOURS" ? "ساعت کارکرد" : "متر برش"}):
            </label>
            <Input
              type="number"
              min={0.01}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="h-9 text-xs font-mono font-bold"
              autoFocus
            />
            <p className="text-[10px] text-muted-foreground">کنتور فقط جلو می‌رود — مقدار منفی/صفر پذیرفته نمی‌شود.</p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setUsageTarget(null)} className="text-xs font-bold">
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={usageMutation.isPending || !(amount > 0)}
              onClick={() => usageTarget && usageMutation.mutate({ id: usageTarget.id, usage: amount })}
              className="gap-1.5 text-xs font-bold"
            >
              {usageMutation.isPending ? <Loader2 className="size-3.5 animate-spin" /> : null}
              افزودن به کنتور
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
