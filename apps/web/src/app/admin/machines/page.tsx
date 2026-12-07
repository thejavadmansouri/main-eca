"use client";

// لیست دستگاه‌های کارگاه — وضعیت، سرویس سررسید، هزینهٔ چرخهٔ عمر
import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Plus,
  Wrench,
  TriangleAlert,
  Coins,
  MapPin,
  Archive,
  Loader2,
} from "lucide-react";

import { getMachines } from "@/lib/api";
import { toFa, formatPrice } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { MachineRow } from "@/lib/types";

const MACHINE_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "فعال",
  DOWN: "خراب",
  MAINTENANCE: "در تعمیر/سرویس",
  RETIRED: "بازنشسته",
};

const STATION_LABELS: Record<string, string> = {
  SAW: "برش پانل",
  EDGE: "لبه‌چسبان",
  CNC: "CNC و سوراخ‌کاری",
  ASSM: "مونتاژ",
  PACK: "بسته‌بندی",
  PAINT: "رنگ و پرداخت",
  INST: "نصب",
};

export default function MachinesPage() {
  const { data: machines = [], isLoading } = useQuery({
    queryKey: ["machines"],
    queryFn: () => getMachines(),
  });

  const activeMachines = machines.filter((m) => m.status === "ACTIVE");
  const dueMachines = machines.filter((m) => (m.dueServiceCount ?? 0) > 0);

  return (
    <div className="space-y-4">
      {/* شاخص‌ها */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="p-3.5 border-border bg-blue-500/5 border-blue-500/20">
          <div className="text-[11px] font-semibold text-blue-700 dark:text-blue-400">کل دستگاه‌ها</div>
          <div className="text-2xl font-black text-blue-700 dark:text-blue-400 mt-1">
            {toFa(machines.length)}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">ماشین‌آلات مستقر در ایستگاه‌ها</div>
        </Card>
        <Card className={`p-3.5 border transition-all ${dueMachines.length > 0 ? "bg-amber-500/10 border-amber-500/30" : "bg-emerald-500/5 border-emerald-500/20"}`}>
          <div className={`text-[11px] font-semibold ${dueMachines.length > 0 ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"}`}>
            سرویس دوره‌ای سررسید
          </div>
          <div className={`text-2xl font-black mt-1 ${dueMachines.length > 0 ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"}`}>
            {toFa(dueMachines.length)}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {dueMachines.length > 0 ? "روغن‌کاری/سرویس انجام نشده" : "همهٔ سرویس‌ها به‌روزند"}
          </div>
        </Card>
        <Card className="p-3.5 border-border flex items-center justify-between">
          <div>
            <div className="text-xs font-bold">تعریف دستگاه جدید</div>
            <div className="text-[11px] text-muted-foreground mt-0.5">پانل‌بر، CNC، لبه‌چسبان و…</div>
          </div>
          <div className="flex items-center gap-1.5">
            <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs h-8">
              <Link href="/admin/machines/report">گزارش نگهداری</Link>
            </Button>
            <Button asChild className="gap-1.5 text-xs h-8">
              <Link href="/admin/machines/new">
                <Plus className="size-3.5" /> افزودن
              </Link>
            </Button>
          </div>
        </Card>
      </div>

      {/* لیست دستگاه‌ها */}
      {isLoading ? (
        <div className="py-12 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
          <Loader2 className="size-4 animate-spin" /> در حال خواندن دستگاه‌ها…
        </div>
      ) : machines.length === 0 ? (
        <Card className="p-10 text-center border-dashed">
          <Wrench className="size-8 mx-auto text-muted-foreground/40" />
          <p className="mt-3 text-xs text-muted-foreground">
            هنوز دستگاهی تعریف نشده — با «افزودن» اولین دستگاه را تعریف کنید.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {machines.map((m: MachineRow) => {
            const isDue = (m.dueServiceCount ?? 0) > 0;
            const status = m.status;
            return (
              <Link
                key={m.id}
                href={`/admin/machines/${m.id}`}
                className="block group"
              >
                <Card
                  className={`p-4 border transition-all group-hover:border-primary/50 ${
                    isDue ? "border-amber-500/40 bg-amber-500/5" : "border-border bg-card"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-black text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20">
                          {m.code}
                        </span>
                        <span className="text-xs font-bold truncate">{m.name}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        {m.stationCode ? (
                          <span className="flex items-center gap-1">
                            <MapPin className="size-3" />
                            {STATION_LABELS[m.stationCode] ?? m.stationCode}
                          </span>
                        ) : null}
                        {m.location ? <span>• {m.location}</span> : null}
                        <span>• تیغ‌ها: {toFa(m.tools?.length ?? 0)}</span>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${
                          status === "ACTIVE"
                            ? "text-emerald-700 bg-emerald-500/10 border-emerald-500/30"
                            : status === "DOWN"
                            ? "text-red-700 bg-red-500/10 border-red-500/30"
                            : status === "MAINTENANCE"
                            ? "text-blue-700 bg-blue-500/10 border-blue-500/30"
                            : "text-gray-600 bg-gray-500/10 border-gray-500/30"
                        }`}
                      >
                        {MACHINE_STATUS_LABELS[status] ?? status}
                      </Badge>
                      {isDue ? (
                        <Badge variant="outline" className="text-[10px] text-amber-700 bg-amber-500/10 border-amber-500/30">
                          <TriangleAlert className="size-3" />
                          {toFa(m.dueServiceCount ?? 0)} سرویس سررسید
                        </Badge>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground">
                      کارکرد: <strong className="font-mono">{toFa(Math.round(m.currentUsage).toLocaleString())} {m.usageUnit === "METERS" ? "متر" : "ساعت"}</strong>
                    </span>
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <Coins className="size-3" />
                      هزینهٔ چرخهٔ عمر: <strong className="font-mono">{formatPrice(m.lifetimeCost ?? 0)}</strong>
                    </span>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
