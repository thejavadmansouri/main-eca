"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  PackageCheck,
  PackagePlus,
  RefreshCw,
  Rocket,
  Warehouse,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  getOrderShortageProcurement,
  getWarehouses,
  procureOrderShortages,
  type OrderShortageProcurementMaterial,
  type OrderShortageProcurementWarehouse,
  type ProcureOrderShortagesResult,
} from "@/lib/api";
import { toFa } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { BigActionButton, StatPill } from "@/components/production";

export interface OrderShortageProcurementDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: string | null;
  orderCode?: string | null;
  customerName?: string | null;
  orderStatus?: string | null;
  onSuccess?: (result?: ProcureOrderShortagesResult) => void;
}

interface RowDraft {
  included: boolean;
  quantity: string;
}

function getRowKey(mat: OrderShortageProcurementMaterial, index: number): string {
  return `${mat.key || mat.id || mat.productId || mat.materialName}-${index}`;
}

function resolveCurrentStock(mat: OrderShortageProcurementMaterial): number {
  const val = mat.currentStockQty ?? mat.stockQty ?? 0;
  return Number.isFinite(Number(val)) ? Number(val) : 0;
}

function isRowUnmapped(mat: OrderShortageProcurementMaterial): boolean {
  return mat.status === "UNMAPPED" || mat.status === "UNMATCHED" || !mat.productId;
}

function resolveShortageQty(mat: OrderShortageProcurementMaterial): number {
  const explicit = Number(mat.shortageQty ?? 0);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  if (isRowUnmapped(mat)) {
    const req = Number(mat.requiredQty ?? 0);
    const stock = resolveCurrentStock(mat);
    return Math.max(0, Number((req - stock).toPrecision(12)));
  }
  return 0;
}

export function OrderShortageProcurementDialog({
  open,
  onOpenChange,
  orderId,
  orderCode,
  customerName,
  orderStatus,
  onSuccess,
}: OrderShortageProcurementDialogProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [selectedWarehouseId, setSelectedWarehouseId] = React.useState<string>("");
  const [userSelectedWarehouse, setUserSelectedWarehouse] = React.useState<boolean>(false);
  const [notes, setNotes] = React.useState<string>("");
  const [rowDrafts, setRowDrafts] = React.useState<Record<string, RowDraft>>({});
  const [activeAction, setActiveAction] = React.useState<"receive" | "release" | null>(null);

  const procurementQuery = useQuery({
    queryKey: ["wood-order-shortage-procurement", orderId],
    queryFn: () => getOrderShortageProcurement(orderId!),
    enabled: open && Boolean(orderId),
    retry: false,
  });

  const embeddedWarehouses = procurementQuery.data?.warehouses;
  const warehousesFallbackQuery = useQuery({
    queryKey: ["warehouses"],
    queryFn: () => getWarehouses(),
    enabled:
      open &&
      Boolean(orderId) &&
      (!Array.isArray(embeddedWarehouses) || embeddedWarehouses.length === 0),
    retry: false,
    staleTime: 60_000,
  });

  const warehouseOptions: OrderShortageProcurementWarehouse[] = React.useMemo(() => {
    if (Array.isArray(embeddedWarehouses) && embeddedWarehouses.length > 0) {
      return embeddedWarehouses.filter((w) => w && w.isActive !== false);
    }
    const fallback = warehousesFallbackQuery.data ?? [];
    return fallback
      .filter((w) => w && (w as { isActive?: boolean }).isActive !== false)
      .map((w) => ({
        id: w.id,
        name: w.name,
        code: (w as { code?: string | null }).code ?? null,
        isActive: true,
      }));
  }, [embeddedWarehouses, warehousesFallbackQuery.data]);

  const materials = React.useMemo(
    () => procurementQuery.data?.items ?? procurementQuery.data?.materials ?? [],
    [procurementQuery.data?.items, procurementQuery.data?.materials],
  );

  const apiDefaultWarehouseId = procurementQuery.data?.defaultWarehouseId ?? "";
  const resolvedDefaultWarehouseId = React.useMemo(() => {
    if (
      apiDefaultWarehouseId &&
      (warehouseOptions.length === 0 ||
        warehouseOptions.some((w) => w.id === apiDefaultWarehouseId))
    ) {
      return apiDefaultWarehouseId;
    }
    return warehouseOptions[0]?.id || "";
  }, [apiDefaultWarehouseId, warehouseOptions]);

  React.useEffect(() => {
    setSelectedWarehouseId("");
    setUserSelectedWarehouse(false);
  }, [orderId]);

  React.useEffect(() => {
    if (!open) {
      setNotes("");
      setActiveAction(null);
      setSelectedWarehouseId("");
      setUserSelectedWarehouse(false);
      return;
    }
    if (!userSelectedWarehouse && resolvedDefaultWarehouseId) {
      setSelectedWarehouseId(resolvedDefaultWarehouseId);
    }
  }, [open, userSelectedWarehouse, resolvedDefaultWarehouseId]);

  React.useEffect(() => {
    if (!open || !procurementQuery.data) return;
    const rows = procurementQuery.data.items ?? procurementQuery.data.materials ?? [];
    const nextDrafts: Record<string, RowDraft> = {};
    rows.forEach((mat, index) => {
      const key = getRowKey(mat, index);
      const shortage = resolveShortageQty(mat);
      const unmapped = isRowUnmapped(mat);
      const shouldInclude = shortage > 0 || unmapped;
      nextDrafts[key] = {
        included: shouldInclude,
        quantity: shortage > 0 ? String(shortage) : "0",
      };
    });
    setRowDrafts(nextDrafts);
  }, [open, procurementQuery.data]);

  const resolvedOrderCode =
    procurementQuery.data?.orderCode ||
    procurementQuery.data?.order?.code ||
    orderCode ||
    "";
  const resolvedCustomerName =
    procurementQuery.data?.customerName ||
    procurementQuery.data?.order?.customerName ||
    customerName ||
    "مشتری";
  const resolvedOrderStatus = (
    procurementQuery.data?.status ||
    procurementQuery.data?.orderStatus ||
    procurementQuery.data?.order?.status ||
    orderStatus ||
    ""
  ).toUpperCase();
  const isDraftOrder = resolvedOrderStatus === "DRAFT";

  const totalMaterialsCount =
    procurementQuery.data?.totalMaterialsCount ?? materials.length;
  const shortageItemsCount = React.useMemo(() => {
    if (materials.length > 0) {
      return materials.filter(
        (m) => resolveShortageQty(m) > 0 || m.status === "SHORTAGE" || isRowUnmapped(m),
      ).length;
    }
    return (
      (procurementQuery.data?.shortageCount ?? 0) +
      (procurementQuery.data?.unmappedCount ?? 0)
    );
  }, [materials, procurementQuery.data?.shortageCount, procurementQuery.data?.unmappedCount]);

  const isReadyForProduction =
    Boolean(procurementQuery.data) &&
    !procurementQuery.data!.hasShortage &&
    shortageItemsCount === 0;

  const effectiveWarehouseId =
    userSelectedWarehouse &&
    selectedWarehouseId &&
    (warehouseOptions.length === 0 || warehouseOptions.some((w) => w.id === selectedWarehouseId))
      ? selectedWarehouseId
      : resolvedDefaultWarehouseId || selectedWarehouseId || "";

  const getEffectiveDraft = React.useCallback(
    (mat: OrderShortageProcurementMaterial, index: number): RowDraft => {
      const key = getRowKey(mat, index);
      if (rowDrafts[key]) return rowDrafts[key];
      const shortage = resolveShortageQty(mat);
      const unmapped = isRowUnmapped(mat);
      return {
        included: shortage > 0 || unmapped,
        quantity: shortage > 0 ? String(shortage) : "0",
      };
    },
    [rowDrafts],
  );

  const selectedItems = React.useMemo(() => {
    const items: Array<{
      productId?: string;
      materialName: string;
      quantity: number;
      unit?: string;
    }> = [];
    materials.forEach((mat, index) => {
      const draft = getEffectiveDraft(mat, index);
      if (!draft?.included) return;
      const qty = Number(draft.quantity);
      if (!Number.isFinite(qty) || qty <= 0) return;
      items.push({
        ...(mat.productId ? { productId: mat.productId } : {}),
        materialName: mat.materialName,
        quantity: qty,
        ...(mat.unit ? { unit: mat.unit } : {}),
      });
    });
    return items;
  }, [materials, getEffectiveDraft]);

  const allIncluded =
    materials.length > 0 &&
    materials.every((mat, idx) => Boolean(getEffectiveDraft(mat, idx).included));

  const toggleAllRows = (checked: boolean) => {
    setRowDrafts((prev) => {
      const next: Record<string, RowDraft> = { ...prev };
      materials.forEach((mat, index) => {
        const key = getRowKey(mat, index);
        const cur = prev[key];
        const fallbackQty = resolveShortageQty(mat) || Number(mat.requiredQty) || 1;
        next[key] = {
          included: checked,
          quantity:
            checked && (!cur?.quantity || Number(cur.quantity) <= 0)
              ? String(fallbackQty)
              : cur?.quantity ?? String(fallbackQty),
        };
      });
      return next;
    });
  };

  const invalidateAllRelatedQueries = React.useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["wood-order-shortage-procurement", orderId] });
    queryClient.invalidateQueries({ queryKey: ["workshop-pending-orders"] });
    queryClient.invalidateQueries({ queryKey: ["wood-orders"] });
    queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
    queryClient.invalidateQueries({ queryKey: ["production-orders"] });
    queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
    queryClient.invalidateQueries({ queryKey: ["wood-order-all-warehouses-stock"] });
    queryClient.invalidateQueries({ queryKey: ["inventory"] });
    if (orderId) {
      queryClient.invalidateQueries({ queryKey: ["wood-order-detail", orderId] });
    }
  }, [queryClient, orderId]);

  const procureMutation = useMutation({
    mutationFn: async (autoRelease: boolean) => {
      if (!orderId) throw new Error("شناسه سفارش نامعتبر است.");
      if (!effectiveWarehouseId) {
        throw new Error("لطفاً انبار مقصد ورود کالا را انتخاب کنید.");
      }
      if (selectedItems.length === 0) {
        throw new Error("حداقل یک قلم ماده اولیه با مقدار بیشتر از صفر انتخاب کنید.");
      }
      setActiveAction(autoRelease ? "release" : "receive");
      const trimmedNote = notes.trim();
      return procureOrderShortages(orderId, {
        warehouseId: effectiveWarehouseId,
        items: selectedItems.map((item) => ({
          ...item,
          ...(trimmedNote ? { note: trimmedNote } : {}),
        })),
        autoRelease,
      });
    },
    onSuccess: async (result, autoRelease) => {
      invalidateAllRelatedQueries();
      await procurementQuery.refetch();
      toast({
        title: autoRelease
          ? "ورود به انبار ثبت شد و سفارش به خط تولید ارسال گردید"
          : "ورود کالا به انبار و رفع کسری با موفقیت ثبت شد",
        description:
          result?.message ||
          `${toFa(result?.receivedCount ?? selectedItems.length)} قلم ماده اولیه به انبار وارد و کسری سفارش به‌روزرسانی شد.`,
      });
      onSuccess?.(result);
      if (autoRelease) {
        onOpenChange(false);
      }
    },
    onError: (err: Error) => {
      toast({
        title: "ثبت تأمین کسری انجام نشد",
        description: err?.message || "خطا در ارتباط با سرور هنگام ثبت ورود کالا.",
        variant: "destructive",
      });
    },
    onSettled: () => {
      setActiveAction(null);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto rounded-[16px] border-black/[0.08] bg-white dark:border-white/[0.12] dark:bg-[#1c1c1e] dir-rtl">
        <DialogHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={cn(
                  "size-10 rounded-[12px] flex items-center justify-center shrink-0",
                  isReadyForProduction
                    ? "bg-[#248a3d]/10 text-[#248a3d] dark:bg-[#248a3d]/20 dark:text-[#4cd964]"
                    : "bg-[#d70015]/10 text-[#d70015] dark:bg-[#d70015]/20 dark:text-[#ff6961]",
                )}
              >
                {isReadyForProduction ? (
                  <PackageCheck className="size-5" />
                ) : (
                  <PackagePlus className="size-5" />
                )}
              </div>
              <div>
                <DialogTitle className="text-[16px] font-semibold text-[#1d1d1f] dark:text-white">
                  تأمین کسری مواد اولیه و ورود به انبار
                </DialogTitle>
                <DialogDescription className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6] mt-0.5">
                  سفارش{" "}
                  <span className="font-mono font-semibold text-[#1d1d1f] dark:text-white">
                    {resolvedOrderCode || "—"}
                  </span>{" "}
                  · {resolvedCustomerName}
                </DialogDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <StatPill label="تعداد اقلام کل" value={toFa(totalMaterialsCount)} tone="neutral" />
              <StatPill
                label="اقلام کسری"
                value={toFa(shortageItemsCount)}
                tone={shortageItemsCount > 0 ? "danger" : "success"}
              />
              <StatPill
                label="وضعیت آمادگی تولید"
                value={isReadyForProduction ? "۰ کسری ✓ آماده تولید" : "دارای کسری مواد"}
                tone={isReadyForProduction ? "success" : "danger"}
              />
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-2 text-[13px]">
          {/* انتخاب انبار مقصد ورود کالا */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] p-3.5 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
            <div className="flex-1 min-w-[220px]">
              <label
                htmlFor="shortage-target-warehouse"
                className="text-[13px] font-semibold text-[#1d1d1f] dark:text-white flex items-center gap-1.5 mb-1.5"
              >
                <Warehouse className="size-4 text-[#6e6e73] dark:text-[#a1a1a6]" />
                انبار مقصد ورود کالا
              </label>
              <select
                id="shortage-target-warehouse"
                aria-label="انبار مقصد ورود کالا"
                value={effectiveWarehouseId}
                onChange={(e) => {
                  setUserSelectedWarehouse(true);
                  setSelectedWarehouseId(e.target.value);
                }}
                className="w-full h-10 rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] font-medium text-[#1d1d1f] dark:border-white/[0.16] dark:bg-[#1c1c1e] dark:text-white"
              >
                {warehouseOptions.length === 0 ? (
                  <option value="">انباری یافت نشد</option>
                ) : (
                  warehouseOptions.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.name}
                      {wh.code ? ` (${wh.code})` : ""}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="flex-1 min-w-[220px]">
              <label
                htmlFor="shortage-procurement-notes"
                className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6] block mb-1.5"
              >
                توضیحات رسید ورود به انبار (اختیاری)
              </label>
              <Input
                id="shortage-procurement-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثلاً شماره فاکتور خرید یا نام تأمین‌کننده"
                className="h-10 text-[13px] rounded-[12px]"
              />
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void procurementQuery.refetch()}
              disabled={procurementQuery.isFetching}
              className="h-10 gap-1.5 text-[13px] rounded-[12px] shrink-0"
            >
              <RefreshCw
                className={cn("size-4", procurementQuery.isFetching && "animate-spin")}
              />
              بروزرسانی موجودی
            </Button>
          </div>

          {/* جدول کامل متریال سفارش */}
          {procurementQuery.isLoading ? (
            <div className="rounded-[12px] border border-black/[0.08] dark:border-white/[0.12] p-8 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
              در حال بررسی دقیق موجودی انبارها و محاسبه کسری مواد سفارش...
            </div>
          ) : procurementQuery.isError ? (
            <div className="rounded-[12px] border border-[#d70015]/25 bg-[#d70015]/5 p-4 text-[#b80012] dark:border-[#d70015]/40 dark:bg-[#d70015]/15 dark:text-[#ff6961] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px]">
                <AlertTriangle className="size-4 shrink-0" />
                <span>
                  {(procurementQuery.error as Error)?.message ||
                    "دریافت اطلاعات کسری مواد سفارش ناموفق بود."}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 rounded-[12px] text-[13px]"
                onClick={() => void procurementQuery.refetch()}
              >
                تلاش دوباره
              </Button>
            </div>
          ) : materials.length === 0 ? (
            <div className="rounded-[12px] border border-[#248a3d]/25 bg-[#248a3d]/10 p-6 text-center text-[#1d7232] dark:border-[#248a3d]/30 dark:bg-[#248a3d]/15 dark:text-[#4cd964] space-y-1.5">
              <CheckCircle2 className="size-6 mx-auto" />
              <p className="font-semibold text-[13px]">هیچ کسری یا نیاز متریال ثبت‌نشده‌ای برای این سفارش یافت نشد.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-[12px] border border-black/[0.08] dark:border-white/[0.12]">
              <table className="w-full text-start text-[13px]">
                <thead className="bg-[#f5f5f7] dark:bg-[#2c2c2e] border-b border-black/[0.08] dark:border-white/[0.12]">
                  <tr>
                    <th className="p-3 text-center w-10">
                      <input
                        type="checkbox"
                        aria-label="انتخاب همه اقلام"
                        checked={allIncluded}
                        onChange={(e) => toggleAllRows(e.target.checked)}
                        className="size-4 accent-[#007aff] cursor-pointer"
                      />
                    </th>
                    <th className="p-3 text-start font-semibold">نام جنس / متریال</th>
                    <th className="p-3 text-start font-semibold">نیاز سفارش</th>
                    <th className="p-3 text-start font-semibold">موجودی کل انبارها</th>
                    <th className="p-3 text-start font-semibold">کسری دقیق</th>
                    <th className="p-3 text-start font-semibold w-44">مقدار ورود به انبار</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                  {materials.map((mat, index) => {
                    const key = getRowKey(mat, index);
                    const draft = getEffectiveDraft(mat, index);
                    const currentStock = resolveCurrentStock(mat);
                    const shortage = resolveShortageQty(mat);
                    const unmapped = isRowUnmapped(mat);
                    const hasShort = shortage > 0 || mat.status === "SHORTAGE";

                    return (
                      <tr
                        key={key}
                        className={cn(
                          hasShort || unmapped
                            ? "bg-[#d70015]/[0.04]"
                            : "bg-[#248a3d]/[0.03]",
                        )}
                      >
                        <td className="p-3 text-center">
                          <input
                            type="checkbox"
                            aria-label={`انتخاب ${mat.materialName}`}
                            checked={draft.included}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setRowDrafts((prev) => ({
                                ...prev,
                                [key]: {
                                  included: checked,
                                  quantity:
                                    checked && Number(prev[key]?.quantity || 0) <= 0
                                      ? String(shortage > 0 ? shortage : mat.requiredQty || 1)
                                      : prev[key]?.quantity ?? String(shortage),
                                },
                              }));
                            }}
                            className="size-4 accent-[#007aff] cursor-pointer"
                          />
                        </td>

                        <td className="p-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[#1d1d1f] dark:text-white">{mat.materialName}</span>
                            {unmapped && (
                              <Badge
                                variant="outline"
                                className="rounded-[12px] px-2 py-0.5 text-[12px] border-[#b25000]/30 bg-[#b25000]/10 text-[#9c4500] dark:border-[#b25000]/40 dark:bg-[#b25000]/20 dark:text-[#ffb340]"
                              >
                                کالا ثبت‌نشده — ساخت خودکار
                              </Badge>
                            )}
                          </div>
                          {mat.sku && (
                            <div className="text-[12px] font-mono text-[#6e6e73] dark:text-[#a1a1a6] mt-0.5">
                              کد کالا: {mat.sku}
                            </div>
                          )}
                        </td>

                        <td className="p-3 font-mono font-semibold whitespace-nowrap">
                          {toFa(mat.requiredQty)}{" "}
                          <span className="font-sans text-[#6e6e73] dark:text-[#a1a1a6]">{mat.unit}</span>
                        </td>

                        <td className="p-3">
                          <div className="font-mono font-semibold">
                            {toFa(currentStock)}{" "}
                            <span className="font-sans text-[#6e6e73] dark:text-[#a1a1a6]">{mat.unit}</span>
                          </div>
                          {(() => {
                            const rowWarehouses = mat.warehouseBreakdown ?? mat.warehouses ?? [];
                            if (rowWarehouses.length === 0) return null;
                            return (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {rowWarehouses.map((wh, whIdx) => (
                                  <span
                                    key={wh.warehouseId || `${wh.warehouseName}-${whIdx}`}
                                    title={`${wh.warehouseName}: ${wh.qty ?? wh.stockQty ?? 0}`}
                                    className="inline-flex items-center rounded-[8px] bg-[#f5f5f7] px-2 py-0.5 text-[12px] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
                                  >
                                    {wh.warehouseName}: {toFa(wh.qty ?? wh.stockQty ?? 0)}
                                  </span>
                                ))}
                              </div>
                            );
                          })()}
                        </td>

                        <td className="p-3 whitespace-nowrap">
                          {shortage > 0 ? (
                            <Badge className="rounded-[12px] bg-[#d70015] text-white font-mono text-[12px] font-semibold">
                              {toFa(shortage)} {mat.unit}
                            </Badge>
                          ) : (
                            <Badge className="rounded-[12px] bg-[#248a3d] text-white text-[12px] font-semibold">
                              ✓ کافی
                            </Badge>
                          )}
                        </td>

                        <td className="p-3">
                          <div className="flex items-center gap-1.5">
                            <Input
                              type="number"
                              min={0}
                              step="any"
                              aria-label={`مقدار ورود ${mat.materialName}`}
                              value={draft.quantity}
                              onChange={(e) => {
                                const val = e.target.value;
                                const numeric = Number(val);
                                setRowDrafts((prev) => ({
                                  ...prev,
                                  [key]: {
                                    included: Number.isFinite(numeric) && numeric > 0,
                                    quantity: val,
                                  },
                                }));
                              }}
                              className="h-9 w-24 text-center font-mono font-bold text-[13px] rounded-[10px]"
                            />
                            <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">{mat.unit}</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {isReadyForProduction && (
            <div className="rounded-[12px] border border-[#248a3d]/30 bg-[#248a3d]/10 px-4 py-3 text-[13px] font-semibold text-[#1d7232] dark:border-[#248a3d]/40 dark:bg-[#248a3d]/15 dark:text-[#4cd964] flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>تمامی مواد اولیه این سفارش در انبار موجود است (۰ کسری ✓) و سفارش آماده تولید می‌باشد.</span>
            </div>
          )}
        </div>

        <DialogFooter className="flex-wrap gap-2 sm:justify-between border-t border-black/[0.08] dark:border-white/[0.12] pt-3">
          <BigActionButton
            type="button"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            بستن
          </BigActionButton>

          <div className="flex flex-wrap items-center gap-2">
            <BigActionButton
              type="button"
              variant={isDraftOrder ? "secondary" : "primary"}
              disabled={
                procureMutation.isPending ||
                procurementQuery.isLoading ||
                !effectiveWarehouseId ||
                selectedItems.length === 0
              }
              onClick={() => procureMutation.mutate(false)}
            >
              {procureMutation.isPending && activeAction === "receive" ? (
                <RefreshCw className="size-4 animate-spin" />
              ) : (
                <PackagePlus className="size-4" />
              )}
              ثبت ورود به انبار و رفع کسری
            </BigActionButton>

            {isDraftOrder && (
              <BigActionButton
                type="button"
                variant="success"
                disabled={
                  procureMutation.isPending ||
                  procurementQuery.isLoading ||
                  !effectiveWarehouseId ||
                  selectedItems.length === 0
                }
                onClick={() => procureMutation.mutate(true)}
              >
                {procureMutation.isPending && activeAction === "release" ? (
                  <RefreshCw className="size-4 animate-spin" />
                ) : (
                  <Rocket className="size-4" />
                )}
                ثبت ورود به انبار و ارسال به خط تولید
              </BigActionButton>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
