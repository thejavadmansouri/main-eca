"use client";

// دسترسی انبارها — انباردارِ چندانباره
// هر کاربر به یک یا چند انبار وصل می‌شود؛ بدون تخصیص = دست به همه (سازگاری)
import * as React from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Warehouse,
  Search,
  Check,
  Loader2,
  ShieldCheck,
} from "lucide-react";

import { getWarehouseAccess, setWarehouseAccess, getWarehouses } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import type { WarehouseAccessRow } from "@/lib/types";

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "مدیر کل",
  MANAGER: "مدیر",
  STAFF: "انباردار/کارگر",
  SALES: "فروشنده",
};

export default function WarehouseAccessPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [search, setSearch] = React.useState("");

  // ویرایش درجریان هر کاربر — تغییرات محلی تا ذخیره
  const [edits, setEdits] = React.useState<Record<string, string[]>>({});

  const { data: accessRows = [], isLoading } = useQuery({
    queryKey: ["warehouse-access"],
    queryFn: () => getWarehouseAccess(true),
  });

  const { data: warehouses = [] } = useQuery({
    queryKey: ["warehouses"],
    queryFn: () => getWarehouses(),
  });

  const saveMutation = useMutation({
    mutationFn: ({ userId, warehouseIds }: { userId: string; warehouseIds: string[] }) =>
      setWarehouseAccess(userId, warehouseIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["warehouse-access"] });
      toast({ title: "ذخیره شد", description: "دسترسی انبار کاربر به‌روزرسانی شد." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "ذخیره نشد", variant: "destructive" });
    },
  });

  const idsFor = (row: WarehouseAccessRow) =>
    edits[row.id] ?? row.warehouseIds;

  const filtered = accessRows.filter((row) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      row.username.toLowerCase().includes(q) ||
      (row.fullName ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
        <div className="flex items-center gap-3">
          <Link href="/admin/inventory">
            <Button variant="outline" size="sm" className="gap-1.5 text-xs">
              <ArrowRight className="size-4" /> بازگشت
            </Button>
          </Link>
          <div>
            <h1 className="text-sm font-black">دسترسی انبارها</h1>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              هر کاربر فقط در انبارهایی که وصل می‌شود کار می‌کند. ADMIN همیشه همه را می‌بیند.
            </p>
          </div>
        </div>
        <Badge variant="outline" className="text-[10px] gap-1">
          <ShieldCheck className="size-3" />
          {toFaFa(warehouses.length)} انبار
        </Badge>
      </div>

      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="h-9 text-xs"
        placeholder="جستجوی کاربر (نام یا نام کاربری)…"
      />

      {isLoading ? (
        <div className="py-12 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
          <Loader2 className="size-4 animate-spin" /> در حال خواندن کاربران…
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((row) => {
            const selected = idsFor(row);
            const dirty = JSON.stringify(selected.sort()) !== JSON.stringify([...row.warehouseIds].sort());
            const isRestrictable = row.role !== "ADMIN";
            return (
              <Card key={row.id} className="p-3.5 border-border">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold">{row.fullName || row.username}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">@{row.username}</span>
                    <Badge variant="outline" className="text-[9px]">
                      {ROLE_LABELS[row.role] ?? row.role}
                    </Badge>
                    {row.role === "ADMIN" ? (
                      <Badge variant="outline" className="text-[9px] text-emerald-700 bg-emerald-500/10 border-emerald-500/30">
                        دسته به همه
                      </Badge>
                    ) : row.warehouseIds.length === 0 ? (
                      <Badge variant="outline" className="text-[9px] text-blue-700 bg-blue-500/10 border-blue-500/30">
                        بدون محدودیت (همهٔ انبارها)
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[9px] text-amber-700 bg-amber-500/10 border-amber-500/30">
                        محدود به {toFaFa(row.warehouseIds.length)} انبار
                      </Badge>
                    )}
                  </div>
                  {isRestrictable && dirty ? (
                    <Button
                      size="sm"
                      className="h-7 gap-1 text-[11px]"
                      disabled={saveMutation.isPending}
                      onClick={() =>
                        saveMutation.mutate({ userId: row.id, warehouseIds: edits[row.id] })
                      }
                    >
                      {saveMutation.isPending ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}
                      ذخیره
                    </Button>
                  ) : null}
                </div>

                {isRestrictable ? (
                  <div className="flex flex-wrap gap-1.5">
                    {warehouses.map((wh) => {
                      const active = selected.includes(wh.id);
                      return (
                        <button
                          key={wh.id}
                          type="button"
                          onClick={() =>
                            setEdits((prev) => ({
                              ...prev,
                              [row.id]: active
                                ? selected.filter((id) => id !== wh.id)
                                : [...selected, wh.id],
                            }))
                          }
                          className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition-colors ${
                            active
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border bg-card text-muted-foreground hover:border-primary/40"
                          }`}
                        >
                          <Warehouse className="inline size-3 ml-1" />
                          {wh.name} ({wh.code})
                        </button>
                      );
                    })}
                    {warehouses.length === 0 ? (
                      <p className="text-[10px] text-muted-foreground">هنوز انباری تعریف نشده است.</p>
                    ) : null}
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function toFaFa(n: number): string {
  return n.toLocaleString("fa-IR");
}
