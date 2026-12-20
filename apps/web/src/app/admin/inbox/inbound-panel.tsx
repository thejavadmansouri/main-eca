"use client";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Boxes,
  CheckCircle2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  ArrowRight,
} from "lucide-react";

import {
  getInboundReceipts,
  verifyInboundReceipt,
  createInboundReceipt,
  updateInboundReceipt,
  deleteInboundReceipt,
  adjustInboundReceiptQuantity,
  getWarehouses,
} from "@/lib/api";
import type { InboundReceiptRow } from "@/lib/types";
import { toFa, faDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/lib/auth-store";
import { ProductSearchSelect } from "@/components/product-search-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type DraftItem = {
  productId?: string;
  name: string;
  quantity: number;
  unit?: string;
  dimensions?: string;
};

export function InboundPanel({ embedded = false }: { embedded?: boolean }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const currentUser = useAuthStore((s) => s.user);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [isCreateOpen, setIsCreateOpen] = React.useState(false);

  const [newInbound, setNewInbound] = React.useState({
    supplierName: "",
    driverName: "",
    truckPlate: "",
    waybillNumber: "",
    warehouseId: "",
    notes: "",
    itemCount: 0,
  });
  const [newItems, setNewItems] = React.useState<DraftItem[]>([]);

  const [editTarget, setEditTarget] = React.useState<InboundReceiptRow | null>(null);
  const [editForm, setEditForm] = React.useState({
    supplierName: "",
    driverName: "",
    truckPlate: "",
    waybillNumber: "",
    warehouseId: "",
    notes: "",
    status: "PENDING_VERIFICATION" as "PENDING_VERIFICATION" | "VERIFIED" | "REJECTED" | "CANCELLED",
    itemCount: 0,
  });
  const [editItems, setEditItems] = React.useState<DraftItem[]>([]);

  const [adjustTarget, setAdjustTarget] = React.useState<InboundReceiptRow | null>(null);
  const [adjustItemIdx, setAdjustItemIdx] = React.useState<number>(0);
  const [adjustDelta, setAdjustDelta] = React.useState<number>(0);
  const [adjustExactQty, setAdjustExactQty] = React.useState<string>("");
  const [adjustNote, setAdjustNote] = React.useState("");

  const { data: inboundReceipts = [], isLoading, refetch } = useQuery({
    queryKey: ["inbound-receipts"],
    queryFn: () => getInboundReceipts(),
    refetchInterval: 5000,
  });

  const { data: warehouses = [] } = useQuery({
    queryKey: ["warehouses", "active"],
    queryFn: () => getWarehouses(),
  });

  React.useEffect(() => {
    if (warehouses.length > 0 && !newInbound.warehouseId) {
      setNewInbound((prev) => ({ ...prev, warehouseId: warehouses[0].id }));
    }
  }, [warehouses, newInbound.warehouseId]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["inbound-receipts"] });
    queryClient.invalidateQueries({ queryKey: ["inbound-receipts-count"] });
  };

  const verifyMutation = useMutation({
    mutationFn: (body: { id: string; status: "VERIFIED" | "REJECTED"; verifiedBy: string }) =>
      verifyInboundReceipt(body.id, { status: body.status, verifiedBy: body.verifiedBy }),
    onSuccess: () => {
      invalidate();
      toast({ title: "وضعیت بارنامه ثبت شد" });
    },
    onError: (err: any) =>
      toast({ title: "خطا", description: err?.message, variant: "destructive" }),
  });

  const createMutation = useMutation({
    mutationFn: createInboundReceipt,
    onSuccess: () => {
      invalidate();
      setIsCreateOpen(false);
      setNewInbound({
        supplierName: "",
        driverName: "",
        truckPlate: "",
        waybillNumber: "",
        warehouseId: warehouses[0]?.id || "",
        notes: "",
        itemCount: 0,
      });
      setNewItems([]);
      toast({ title: "رسید ورود بار ثبت شد" });
    },
    onError: (err: any) =>
      toast({ title: "خطا در ثبت بارنامه", description: err?.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: (body: { id: string; dto: Parameters<typeof updateInboundReceipt>[1] }) =>
      updateInboundReceipt(body.id, body.dto),
    onSuccess: () => {
      invalidate();
      setEditTarget(null);
      toast({ title: "رسید ورود بار ویرایش شد" });
    },
    onError: (err: any) =>
      toast({ title: "خطا در ویرایش", description: err?.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteInboundReceipt(id),
    onSuccess: (res: any) => {
      invalidate();
      toast({
        title: res?.cancelled
          ? "رسید ابطال و موجودی برگشت داده شد"
          : "رسید ورود بار حذف شد",
      });
    },
    onError: (err: any) =>
      toast({ title: "خطا در حذف/ابطال", description: err?.message, variant: "destructive" }),
  });

  const adjustMutation = useMutation({
    mutationFn: (body: {
      id: string;
      dto: Parameters<typeof adjustInboundReceiptQuantity>[1] & { active?: boolean };
    }) => adjustInboundReceiptQuantity(body.id, body.dto),
    onSuccess: () => {
      invalidate();
      setAdjustTarget(null);
      setAdjustDelta(0);
      setAdjustExactQty("");
      setAdjustNote("");
      toast({ title: "مقدار / وضعیت بارنامه بروزرسانی شد" });
    },
    onError: (err: any) =>
      toast({ title: "خطا در تنظیم مقدار", description: err?.message, variant: "destructive" }),
  });

  const openEditModal = (r: InboundReceiptRow) => {
    setEditTarget(r);
    setEditForm({
      supplierName: r.supplierName,
      driverName: r.driverName || "",
      truckPlate: r.truckPlate || "",
      waybillNumber: r.waybillNumber || "",
      warehouseId: r.warehouseId,
      notes: r.notes || "",
      status: r.status,
      itemCount: r.itemCount,
    });
    setEditItems(
      Array.isArray(r.itemsJson)
        ? r.itemsJson.map((it) => ({
            productId: it.productId,
            name: it.name,
            quantity: it.quantity,
            unit: it.unit,
            dimensions: it.dimensions,
          }))
        : [],
    );
  };

  const openAdjustModal = (r: InboundReceiptRow) => {
    setAdjustTarget(r);
    setAdjustItemIdx(0);
    setAdjustDelta(0);
    const firstQty = Array.isArray(r.itemsJson) && r.itemsJson[0] ? r.itemsJson[0].quantity : r.itemCount;
    setAdjustExactQty(String(firstQty ?? 0));
    setAdjustNote("");
  };

  const filtered = inboundReceipts.filter((r) => {
    if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match =
        r.receiptNumber.toLowerCase().includes(q) ||
        r.supplierName.toLowerCase().includes(q) ||
        (r.waybillNumber && r.waybillNumber.toLowerCase().includes(q)) ||
        (r.driverName && r.driverName.toLowerCase().includes(q));
      if (!match) return false;
    }
    return true;
  });

  return (
    <div className="flex flex-col gap-4">
      {/* نوار فیلتر و ابزار */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-card p-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="size-3.5 absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/60 pointer-events-none" />
            <Input
              placeholder="جستجو در شماره رسید، تأمین‌کننده، بارنامه..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-8 ps-8 text-xs bg-background"
            />
          </div>

          <div className="flex items-center gap-1 text-xs">
            <button
              type="button"
              onClick={() => setStatusFilter("ALL")}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-bold transition-all",
                statusFilter === "ALL"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted/60",
              )}
            >
              همه ({toFa(inboundReceipts.length)})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("PENDING_VERIFICATION")}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-bold transition-all",
                statusFilter === "PENDING_VERIFICATION"
                  ? "bg-amber-500/20 text-amber-800 dark:text-amber-200 ring-1 ring-amber-500/40"
                  : "text-muted-foreground hover:bg-muted/60",
              )}
            >
              در انتظار ({toFa(inboundReceipts.filter((r) => r.status === "PENDING_VERIFICATION").length)})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("VERIFIED")}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-bold transition-all",
                statusFilter === "VERIFIED"
                  ? "bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 ring-1 ring-emerald-500/40"
                  : "text-muted-foreground hover:bg-muted/60",
              )}
            >
              تأیید/فعال ({toFa(inboundReceipts.filter((r) => r.status === "VERIFIED").length)})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("REJECTED")}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-bold transition-all",
                statusFilter === "REJECTED"
                  ? "bg-rose-500/20 text-rose-800 dark:text-rose-200 ring-1 ring-rose-500/40"
                  : "text-muted-foreground hover:bg-muted/60",
              )}
            >
              ردشده ({toFa(inboundReceipts.filter((r) => r.status === "REJECTED").length)})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("CANCELLED")}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-bold transition-all",
                statusFilter === "CANCELLED"
                  ? "bg-slate-500/20 text-slate-800 dark:text-slate-200 ring-1 ring-slate-500/40"
                  : "text-muted-foreground hover:bg-muted/60",
              )}
            >
              ابطال‌شده ({toFa(inboundReceipts.filter((r) => r.status === "CANCELLED").length)})
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()} className="h-8 text-xs gap-1.5">
            <RefreshCw className={cn("size-3.5", isLoading && "animate-spin")} />
            بروزرسانی
          </Button>
          <Button
            size="sm"
            onClick={() => setIsCreateOpen(true)}
            className="h-8 text-xs gap-1.5 bg-teal-600 hover:bg-teal-700 text-white"
          >
            <Plus className="size-3.5" />
            ثبت ورود بار جدید
          </Button>
        </div>
      </div>

      {/* جدول محموله‌ها */}
      <Card className="p-0 overflow-hidden border shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-muted/60 text-muted-foreground font-semibold border-b border-border select-none">
              <tr>
                <th className="py-2.5 px-3">شماره رسید GRN</th>
                <th className="py-2.5 px-3">تأمین‌کننده</th>
                <th className="py-2.5 px-3">بارنامه و خودرو</th>
                <th className="py-2.5 px-3">انبار مقصد</th>
                <th className="py-2.5 px-3 text-center">تعداد اقلام</th>
                <th className="py-2.5 px-3 text-center">تاریخ</th>
                <th className="py-2.5 px-3 text-center">فعال / تایید</th>
                <th className="py-2.5 px-3 text-center">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-medium">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-muted-foreground">
                    هیچ محموله باری در این فیلتر ثبت نشده است.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => {
                  const wh = warehouses.find((w) => w.id === r.warehouseId);
                  const isPending = r.status === "PENDING_VERIFICATION";
                  const isVerified = r.status === "VERIFIED";
                  const isCancelled = r.status === "CANCELLED";
                  return (
                    <tr key={r.id} className="hover:bg-primary/[0.03] transition-colors group">
                      <td className="py-3 px-3">
                        <span className="font-mono font-bold text-teal-700 bg-teal-500/10 px-2 py-1 rounded-md border border-teal-500/20 text-xs">
                          {r.receiptNumber}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-bold text-foreground text-xs">
                        <div>{r.supplierName}</div>
                        {Array.isArray(r.itemsJson) && r.itemsJson.length > 0 && (
                          <div className="text-[10px] font-normal text-muted-foreground mt-0.5">
                            {r.itemsJson.map((i) => `${i.name} (${toFa(i.quantity)})`).join("، ")}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-mono text-xs text-foreground font-semibold">
                            بارنامه: {r.waybillNumber || "—"}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {r.driverName || "—"} {r.truckPlate ? `(${r.truckPlate})` : ""}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-muted-foreground font-medium text-xs">
                        {wh?.name || r.warehouse?.name || "انبار مرکزی"}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isCancelled}
                          onClick={() => openAdjustModal(r)}
                          className="h-7 px-2 font-mono text-xs gap-1"
                          title={isCancelled ? "رسید ابطال‌شده قابل تغییر نیست" : "تنظیم و اصلاح تعداد اقلام"}
                        >
                          <SlidersHorizontal className="size-3 text-primary" />
                          {toFa(r.itemCount)}
                        </Button>
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-xs">
                        {faDate(r.createdAt)}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <Switch
                            aria-label={`تغییر وضعیت فعال بودن رسید ${r.receiptNumber}`}
                            checked={isVerified}
                            disabled={isCancelled || adjustMutation.isPending || verifyMutation.isPending || (currentUser?.role === "STAFF" && isVerified)}
                            onCheckedChange={(checked) => {
                              if (!checked || currentUser?.role !== "STAFF") {
                                adjustMutation.mutate({
                                  id: r.id,
                                  dto: { active: checked },
                                });
                              } else {
                                verifyMutation.mutate({
                                  id: r.id,
                                  status: "VERIFIED",
                                  verifiedBy: currentUser?.fullName || currentUser?.username || "اپراتور انبار",
                                });
                              }
                            }}
                          />
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[9.5px] px-1.5 py-0 font-bold",
                              isVerified
                                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700"
                                : isCancelled
                                  ? "border-slate-500/40 bg-slate-500/10 text-slate-700"
                                  : r.status === "REJECTED"
                                    ? "border-rose-500/40 bg-rose-500/10 text-rose-700"
                                    : "border-amber-500/40 bg-amber-500/10 text-amber-700",
                            )}
                          >
                            {isVerified
                              ? "فعال / تأیید"
                              : isCancelled
                                ? "ابطال‌شده"
                                : r.status === "REJECTED"
                                  ? "رد شده"
                                  : "در انتظار"}
                          </Badge>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          {isPending && (
                            <>
                              <Button
                                size="sm"
                                onClick={() =>
                                  verifyMutation.mutate({
                                    id: r.id,
                                    status: "VERIFIED",
                                    verifiedBy: currentUser?.fullName || currentUser?.username || "مدیر انبار",
                                  })
                                }
                                disabled={verifyMutation.isPending}
                                className="h-7 text-[11px] px-2 bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                              >
                                <CheckCircle2 className="size-3" />
                                تأیید
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  verifyMutation.mutate({
                                    id: r.id,
                                    status: "REJECTED",
                                    verifiedBy: currentUser?.fullName || currentUser?.username || "مدیر انبار",
                                  })
                                }
                                disabled={verifyMutation.isPending}
                                className="h-7 text-[11px] px-2 border-rose-500/30 text-rose-700 hover:bg-rose-500/10"
                              >
                                رد
                              </Button>
                            </>
                          )}
                          <Button
                            variant="outline"
                            size="icon"
                            className="size-7"
                            disabled={isCancelled}
                            title={isCancelled ? "رسید ابطال‌شده قابل ویرایش نیست" : "ویرایش رسید"}
                            onClick={() => openEditModal(r)}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            variant="outline"
                            size="icon"
                            className="size-7 text-rose-600 border-rose-500/30 hover:bg-rose-500/10"
                            title={isVerified ? "ابطال رسید و برگشت موجودی" : "حذف رسید"}
                            disabled={isCancelled || deleteMutation.isPending}
                            onClick={() => {
                              const msg = isVerified
                                ? `رسید تأییدشده «${r.receiptNumber}» ابطال و موجودی آن از انبار برگشت داده شود؟`
                                : `رسید «${r.receiptNumber}» حذف شود؟`;
                              if (window.confirm(msg)) {
                                deleteMutation.mutate(r.id);
                              }
                            }}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* مودال ثبت محموله ورودی جدید */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="w-[92vw] max-w-3xl p-6 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="flex flex-row items-center justify-between border-b pb-3">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base font-bold">
                <Boxes className="size-5 text-teal-600" />
                ثبت بارنامه ورودی جدید
              </DialogTitle>
              <DialogDescription className="text-xs pt-1">
                ثبت مشخصات محموله وارده جهت بازرسی و انبارش
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsCreateOpen(false)}
              className="gap-1.5 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">نام تأمین‌کننده *</label>
              <Input
                placeholder="شرکت پارس نئوپان، بازرگانی چوب آسیا..."
                value={newInbound.supplierName}
                onChange={(e) => setNewInbound({ ...newInbound, supplierName: e.target.value })}
                className="mt-1 h-9 text-xs"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">شماره بارنامه</label>
              <Input
                placeholder="BL-984210"
                value={newInbound.waybillNumber}
                onChange={(e) => setNewInbound({ ...newInbound, waybillNumber: e.target.value })}
                className="mt-1 h-9 text-xs font-mono"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">نام راننده</label>
              <Input
                placeholder="نام راننده"
                value={newInbound.driverName}
                onChange={(e) => setNewInbound({ ...newInbound, driverName: e.target.value })}
                className="mt-1 h-9 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">پلاک خودرو</label>
              <Input
                placeholder="ایران ۳۳ - ۱۲۳ ج ۴۵"
                value={newInbound.truckPlate}
                onChange={(e) => setNewInbound({ ...newInbound, truckPlate: e.target.value })}
                className="mt-1 h-9 text-xs font-mono"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">انبار مقصد تخلیه</label>
              <select
                value={newInbound.warehouseId}
                onChange={(e) => setNewInbound({ ...newInbound, warehouseId: e.target.value })}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                {warehouses.map((wh) => (
                  <option key={wh.id} value={wh.id}>
                    {wh.name} ({wh.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">تعداد کل اقلام</label>
              <Input
                readOnly
                value={toFa(newItems.reduce((sum, it) => sum + Math.max(0, Number(it.quantity || 0)), 0))}
                className="mt-1 h-9 text-xs font-mono bg-muted/40"
              />
            </div>
          </div>

          <div className="space-y-2 border-t pt-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold">اقلام بارنامه</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-[11px] gap-1"
                onClick={() =>
                  setNewItems((prev) => [...prev, { name: "", quantity: 1, unit: "ورق" }])
                }
              >
                <Plus className="size-3" />
                افزودن ردیف کالا
              </Button>
            </div>
            {newItems.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-6">
                  <ProductSearchSelect
                    value={it.productId}
                    initialProduct={
                      it.productId ? { id: it.productId, name: it.name } : null
                    }
                    placeholder="انتخاب کالای انبار..."
                    className="h-8 text-xs"
                    onChange={(prod) =>
                      setNewItems((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? {
                                ...x,
                                productId: prod?.id,
                                name: prod?.name ?? "",
                                unit: prod?.unit || x.unit,
                              }
                            : x,
                        ),
                      )
                    }
                  />
                </div>
                <Input
                  type="number"
                  min={1}
                  value={it.quantity}
                  onChange={(e) =>
                    setNewItems((prev) =>
                      prev.map((x, i) =>
                        i === idx ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x,
                      ),
                    )
                  }
                  className="col-span-3 h-8 text-xs font-mono text-center"
                />
                <Input
                  placeholder="واحد"
                  value={it.unit || ""}
                  onChange={(e) =>
                    setNewItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)),
                    )
                  }
                  className="col-span-2 h-8 text-xs"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="col-span-1 size-7 text-rose-600"
                  onClick={() => setNewItems((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
          </div>

          <div className="text-xs">
            <label className="text-[11px] font-semibold text-muted-foreground">توضیحات</label>
            <Textarea
              rows={2}
              placeholder="اقلام بارنامه و نکات تخلیه..."
              value={newInbound.notes}
              onChange={(e) => setNewInbound({ ...newInbound, notes: e.target.value })}
              className="mt-1 text-xs resize-none rounded-lg"
            />
          </div>

          <DialogFooter className="gap-2 border-t pt-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsCreateOpen(false)}
              className="gap-1.5 text-xs font-bold"
            >
              بازگشت
            </Button>
            <Button
              size="sm"
              disabled={
                !newInbound.supplierName.trim() ||
                newItems.length === 0 ||
                newItems.some((i) => !i.productId || !i.quantity || i.quantity <= 0) ||
                createMutation.isPending
              }
              onClick={() => {
                const validItems = newItems.filter((i) => i.productId && i.name.trim());
                const { itemCount: _ignoredCount, ...rest } = newInbound;
                createMutation.mutate({
                  ...rest,
                  items: validItems,
                });
              }}
              className="bg-teal-600 hover:bg-teal-700 text-white gap-1.5 text-xs font-bold"
            >
              <CheckCircle2 className="size-3.5" />
              {createMutation.isPending ? "در حال ثبت..." : "ثبت ورود بار"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال ویرایش رسید ورودی */}
      <Dialog open={!!editTarget} onOpenChange={(o) => !o && setEditTarget(null)}>
        <DialogContent className="w-[92vw] max-w-3xl p-6 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="border-b pb-3">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Pencil className="size-4 text-primary" />
              ویرایش رسید ورود بار {editTarget?.receiptNumber}
            </DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">نام تأمین‌کننده *</label>
              <Input
                value={editForm.supplierName}
                onChange={(e) => setEditForm({ ...editForm, supplierName: e.target.value })}
                className="mt-1 h-9 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">شماره بارنامه</label>
              <Input
                value={editForm.waybillNumber}
                onChange={(e) => setEditForm({ ...editForm, waybillNumber: e.target.value })}
                className="mt-1 h-9 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">نام راننده</label>
              <Input
                value={editForm.driverName}
                onChange={(e) => setEditForm({ ...editForm, driverName: e.target.value })}
                className="mt-1 h-9 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">پلاک خودرو</label>
              <Input
                value={editForm.truckPlate}
                onChange={(e) => setEditForm({ ...editForm, truckPlate: e.target.value })}
                className="mt-1 h-9 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">انبار مقصد</label>
              <select
                value={editForm.warehouseId}
                disabled={editTarget?.status === "VERIFIED"}
                onChange={(e) => setEditForm({ ...editForm, warehouseId: e.target.value })}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold disabled:opacity-60"
              >
                {warehouses.map((wh) => (
                  <option key={wh.id} value={wh.id}>
                    {wh.name} ({wh.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">وضعیت رسید</label>
              <select
                value={editForm.status}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    status: e.target.value as "PENDING_VERIFICATION" | "VERIFIED" | "REJECTED",
                  })
                }
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                <option value="PENDING_VERIFICATION">در انتظار بازرسی</option>
                <option value="VERIFIED">تأیید و فعال</option>
                <option value="REJECTED">رد شده</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 border-t pt-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold">اقلام رسید</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-[11px] gap-1"
                onClick={() =>
                  setEditItems((prev) => [...prev, { name: "", quantity: 1, unit: "ورق" }])
                }
              >
                <Plus className="size-3" />
                افزودن ردیف
              </Button>
            </div>
            {editItems.length === 0 ? (
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">تعداد کل اقلام</label>
                <Input
                  type="number"
                  min={0}
                  value={editForm.itemCount}
                  onChange={(e) => setEditForm({ ...editForm, itemCount: Number(e.target.value) || 0 })}
                  className="mt-1 h-8 w-36 text-xs font-mono"
                />
              </div>
            ) : (
              editItems.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-6">
                    <ProductSearchSelect
                      value={it.productId}
                      initialProduct={
                        it.productId ? { id: it.productId, name: it.name } : null
                      }
                      placeholder="انتخاب کالای انبار..."
                      className="h-8 text-xs"
                      onChange={(prod) =>
                        setEditItems((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? {
                                  ...x,
                                  productId: prod?.id,
                                  name: prod?.name ?? x.name,
                                  unit: prod?.unit || x.unit,
                                }
                              : x,
                          ),
                        )
                      }
                    />
                  </div>
                  <Input
                    type="number"
                    min={1}
                    value={it.quantity}
                    onChange={(e) =>
                      setEditItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x,
                        ),
                      )
                    }
                    className="col-span-3 h-8 text-xs font-mono text-center"
                  />
                  <Input
                    value={it.unit || ""}
                    onChange={(e) =>
                      setEditItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)),
                      )
                    }
                    className="col-span-2 h-8 text-xs"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="col-span-1 size-7 text-rose-600"
                    onClick={() => setEditItems((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))
            )}
          </div>

          <div className="text-xs">
            <label className="text-[11px] font-semibold text-muted-foreground">توضیحات</label>
            <Textarea
              rows={2}
              value={editForm.notes}
              onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
              className="mt-1 text-xs resize-none"
            />
          </div>

          <DialogFooter className="gap-2 border-t pt-3">
            <Button variant="outline" size="sm" onClick={() => setEditTarget(null)}>
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={
                !editForm.supplierName.trim() ||
                updateMutation.isPending ||
                (editForm.status === "VERIFIED" &&
                  (editItems.filter((i) => i.name.trim()).length === 0 ||
                    editItems
                      .filter((i) => i.name.trim())
                      .some((i) => !i.productId || !i.quantity || i.quantity <= 0)))
              }
              onClick={() => {
                if (!editTarget) return;
                const cleanItems = editItems.filter((i) => i.name.trim());
                const { itemCount: currentCount, ...restEdit } = editForm;
                updateMutation.mutate({
                  id: editTarget.id,
                  dto: {
                    ...restEdit,
                    ...(cleanItems.length
                      ? { items: cleanItems }
                      : { items: [], itemCount: currentCount }),
                  },
                });
              }}
              className="gap-1.5 text-xs font-bold"
            >
              <CheckCircle2 className="size-3.5" />
              {updateMutation.isPending ? "در حال ذخیره..." : "ذخیره تغییرات"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال تنظیم مقدار اقلام */}
      <Dialog open={!!adjustTarget} onOpenChange={(o) => !o && setAdjustTarget(null)}>
        <DialogContent className="w-[92vw] max-w-lg p-6 space-y-4 border border-border shadow-2xl">
          <DialogHeader className="border-b pb-3">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <SlidersHorizontal className="size-4 text-primary" />
              تنظیم و اصلاح تعداد اقلام ({adjustTarget?.receiptNumber})
            </DialogTitle>
            <DialogDescription className="text-xs">
              تغییر تعداد با اختلاف (+/-) یا ثبت مقدار دقیق شمارش‌شده
            </DialogDescription>
          </DialogHeader>

          {adjustTarget && (
            <div className="space-y-3 text-xs">
              {Array.isArray(adjustTarget.itemsJson) && adjustTarget.itemsJson.length > 0 && (
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">انتخاب ردیف کالا</label>
                  <select
                    value={adjustItemIdx}
                    onChange={(e) => {
                      const idx = Number(e.target.value);
                      setAdjustItemIdx(idx);
                      const row = adjustTarget.itemsJson?.[idx];
                      setAdjustExactQty(String(row?.quantity ?? 0));
                      setAdjustDelta(0);
                    }}
                    className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
                  >
                    {adjustTarget.itemsJson.map((it, idx) => (
                      <option key={idx} value={idx}>
                        {it.name} (فعلی: {toFa(it.quantity)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">تغییر افزایشی/کاهشی (Delta)</label>
                  <Input
                    type="number"
                    value={adjustDelta}
                    onChange={(e) => {
                      setAdjustDelta(Number(e.target.value) || 0);
                      setAdjustExactQty("");
                    }}
                    className="mt-1 h-9 font-mono text-xs"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">یا مقدار نهایی دقیق</label>
                  <Input
                    type="number"
                    min={0}
                    value={adjustExactQty}
                    onChange={(e) => {
                      setAdjustExactQty(e.target.value);
                      setAdjustDelta(0);
                    }}
                    className="mt-1 h-9 font-mono text-xs"
                    dir="ltr"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">علت اصلاح</label>
                <Input
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  placeholder="مثلاً کسری در شمارش یا ورق اضافی"
                  className="mt-1 h-9 text-xs"
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 border-t pt-3">
            <Button variant="outline" size="sm" onClick={() => setAdjustTarget(null)}>
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={adjustMutation.isPending}
              onClick={() => {
                if (!adjustTarget) return;
                const hasItems =
                  Array.isArray(adjustTarget.itemsJson) && adjustTarget.itemsJson.length > 0;
                const useExact = adjustExactQty.trim() !== "";
                adjustMutation.mutate({
                  id: adjustTarget.id,
                  dto: {
                    ...(hasItems ? { itemIndex: adjustItemIdx } : {}),
                    ...(useExact
                      ? { quantity: Math.max(0, Number(adjustExactQty) || 0) }
                      : { delta: adjustDelta }),
                    ...(adjustNote.trim() ? { note: adjustNote.trim() } : {}),
                  },
                });
              }}
              className="gap-1.5 text-xs font-bold"
            >
              <CheckCircle2 className="size-3.5" />
              اعمال تغییر
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
