"use client";

// دسترسی انبارها — مدیریت یکپارچه دسترسی کاربران به انبارهای تعریف‌شده
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Warehouse,
  Search,
  Check,
  Loader2,
  ShieldCheck,
  Layers,
  Boxes,
  PackagePlus,
} from "lucide-react";

import { getWarehouseAccess, setWarehouseAccess, getWarehouses } from "@/lib/api";
import { toFa } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/page-header";
import { useToast } from "@/hooks/use-toast";
import type { WarehouseAccessRow } from "@/lib/types";

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "مدیر کل",
  MANAGER: "مدیر",
  STAFF: "انباردار/کارگر",
  SALES: "فروشنده",
};

function WarehouseAccessContent() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const params = useSearchParams();
  const focusedWarehouseId = params?.get("warehouseId") ?? "";

  const [search, setSearch] = React.useState("");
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
      toast({ title: "خطا", description: err?.message ?? "ذخیره نشد.", variant: "destructive" });
    },
  });

  const idsFor = (row: WarehouseAccessRow) =>
    edits[row.id] ?? row.warehouseIds;

  const focusedWarehouse = warehouses.find((w) => w.id === focusedWarehouseId);

  const filtered = accessRows.filter((row) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      row.username.toLowerCase().includes(q) ||
      (row.fullName ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="دسترسی انبارها و کاربران"
        description="تعیین دسترسی عملیاتی هر کاربر به انبارهای تعریف‌شده سازمان"
        icon={ShieldCheck}
        backHref="/admin/inventory"
        backLabel="بازگشت به موجودی انبار"
        badge={
          <Badge variant="outline" className="gap-1 text-[10.5px]">
            <ShieldCheck className="size-3" />
            {toFa(warehouses.length)} انبار فعال
          </Badge>
        }
      />

      {/* نوار ناوبری یکپارچه بین قفسه‌بندی، دسترسی انبارها و ثبت موجودی */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/40 p-1.5">
        <Link
          href="/admin/warehouses/builder"
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-background/60 hover:text-foreground transition-colors"
        >
          <Layers className="size-3.5" />
          قفسه‌بندی و جانمایی انبار
        </Link>
        <Link
          href="/admin/warehouses/access"
          className="inline-flex items-center gap-1.5 rounded-lg bg-background px-3 py-1.5 text-xs font-bold text-foreground shadow-xs"
        >
          <ShieldCheck className="size-3.5 text-primary" />
          دسترسی انبارها و کاربران
        </Link>
        <Link
          href="/admin/inventory?tab=operations"
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-background/60 hover:text-foreground transition-colors"
        >
          <PackagePlus className="size-3.5" />
          ورودی انبار / ثبت موجودی انبار
        </Link>
        <Link
          href="/admin/inventory"
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-background/60 hover:text-foreground transition-colors"
        >
          <Boxes className="size-3.5" />
          موجودی و کاردکس
        </Link>
      </div>

      {focusedWarehouse ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
          <span>
            انبار انتخاب‌شده: <strong>{focusedWarehouse.name}</strong> ({focusedWarehouse.code})
          </span>
          <Link href="/admin/warehouses/access" className="text-primary underline-offset-4 hover:underline">
            نمایش همه انبارها
          </Link>
        </div>
      ) : null}

      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-9 ps-9 text-xs"
          placeholder="جستجوی کاربر (نام یا نام کاربری)…"
        />
      </div>

      {isLoading ? (
        <div className="py-12 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
          <Loader2 className="size-4 animate-spin" /> در حال خواندن کاربران…
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((row) => {
            const selected = idsFor(row);
            const dirty =
              JSON.stringify([...selected].sort()) !==
              JSON.stringify([...row.warehouseIds].sort());
            const isRestrictable = row.role !== "ADMIN";
            return (
              <Card key={row.id} className="p-3.5 border-border">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold">{row.fullName || row.username}</span>
                    <span className="font-mono text-[10px] text-muted-foreground" dir="ltr">@{row.username}</span>
                    <Badge variant="outline" className="text-[9px]">
                      {ROLE_LABELS[row.role] ?? row.role}
                    </Badge>
                    {row.role === "ADMIN" ? (
                      <Badge variant="outline" className="text-[9px] text-emerald-700 bg-emerald-500/10 border-emerald-500/30">
                        دسترسی به همه
                      </Badge>
                    ) : row.warehouseIds.length === 0 ? (
                      <Badge variant="outline" className="text-[9px] text-blue-700 bg-blue-500/10 border-blue-500/30">
                        بدون محدودیت (همهٔ انبارها)
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[9px] text-amber-700 bg-amber-500/10 border-amber-500/30">
                        محدود به {toFa(row.warehouseIds.length)} انبار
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
                      const isFocused = focusedWarehouseId === wh.id;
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
                          className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold transition-colors ${
                            active
                              ? "border-primary bg-primary/10 text-primary"
                              : isFocused
                                ? "border-amber-500/60 bg-amber-500/5 text-foreground"
                                : "border-border bg-card text-muted-foreground hover:border-primary/40"
                          }`}
                        >
                          <Warehouse className="inline size-3 ml-1" />
                          {wh.name} ({wh.code})
                        </button>
                      );
                    })}
                    {warehouses.length === 0 ? (
                      <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                        <span>هنوز انباری تعریف نشده است.</span>
                        <Link href="/admin/warehouses/builder" className="text-primary underline">
                          تعریف انبار و قفسه‌بندی
                        </Link>
                      </div>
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

export default function WarehouseAccessPage() {
  return (
    <React.Suspense fallback={null}>
      <WarehouseAccessContent />
    </React.Suspense>
  );
}
