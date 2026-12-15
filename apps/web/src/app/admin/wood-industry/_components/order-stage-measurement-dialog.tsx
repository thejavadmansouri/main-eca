"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Ruler, RefreshCw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { getCuttingList, recordOrderMeasurement } from "@/lib/api";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { QuickEntryGrid } from "@/components/wood/test-blum/QuickEntryGrid";
import type { RawPartItem } from "@/components/wood/test-blum/edge-deduction";
import type {
  CuttingListItemRow,
  OrderCuttingRowDto,
  WoodProductionOrderSummary,
} from "@/lib/types";

export type MeasurementReadinessOption = "READY_DESIGN" | "COLLABORATOR_DIMENSIONS";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: WoodProductionOrderSummary | null;
  onSuccess?: () => void;
}

export function mapRawPartsToCuttingRows(parts: RawPartItem[]): OrderCuttingRowDto[] {
  return parts.map((p, index) => {
    const lengthMm = Number(p.length ?? p.height ?? p.width) || 0;
    const widthMm = Number(p.width ?? p.height) || 0;
    const thicknessMm = Number(p.thickness) || 16;
    const quantity = Math.max(1, Math.round(Number(p.count ?? p.quantity) || 1));
    const grainDirection =
      p.grain === "VERTICAL"
        ? "LENGTHWISE"
        : p.grain === "HORIZONTAL"
          ? "WIDTHWISE"
          : p.allowRotation === false
            ? "LENGTHWISE"
            : "NONE";
    const miterNote = p.miter && p.miter !== "none" ? `فارسی‌بر ${p.miter}` : "";
    const combinedNotes = [p.notes?.trim(), miterNote].filter(Boolean).join(" · ");

    return {
      partName: (p.name || "").trim() || `قطعه ${index + 1}`,
      materialType: (p.material || "").trim() || "ام‌دی‌اف ۱۶ میل",
      lengthMm,
      widthMm,
      thicknessMm,
      quantity,
      grainDirection,
      edgeL1: p.edges?.top ? "PVC" : undefined,
      edgeL2: p.edges?.bottom ? "PVC" : undefined,
      edgeW1: p.edges?.left ? "PVC" : undefined,
      edgeW2: p.edges?.right ? "PVC" : undefined,
      notes: combinedNotes || undefined,
      designSnapshot: p.designSnapshot
        ? (p.designSnapshot as unknown as Record<string, unknown>)
        : undefined,
    };
  });
}

function cuttingItemsToInitialParts(items: CuttingListItemRow[]): RawPartItem[] {
  return items.map((item) => ({
    id: item.id,
    name: item.partName,
    width: item.widthMm,
    height: item.lengthMm,
    length: item.lengthMm,
    thickness: item.thicknessMm,
    count: item.quantity,
    material: item.materialType,
    allowRotation: item.grainDirection === "NONE" || !item.grainDirection,
    edges: {
      top: Boolean(item.edgeL1),
      bottom: Boolean(item.edgeL2),
      left: Boolean(item.edgeW1),
      right: Boolean(item.edgeW2),
    },
    notes: item.notes ?? "",
  }));
}

export function OrderStageMeasurementDialog({
  open,
  onOpenChange,
  order,
  onSuccess,
}: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [readiness, setReadiness] =
    React.useState<MeasurementReadinessOption>("READY_DESIGN");
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const readPartsRef = React.useRef<(() => RawPartItem[] | undefined) | null>(null);
  const latestPartsRef = React.useRef<RawPartItem[]>([]);

  React.useEffect(() => {
    if (open) {
      setReadiness("READY_DESIGN");
      setValidationError(null);
      latestPartsRef.current = [];
    }
  }, [open, order?.id]);

  const cuttingQuery = useQuery({
    queryKey: ["order-cutting-list", order?.id],
    queryFn: () => (order?.id ? getCuttingList(order.id) : []),
    enabled: open && !!order?.id,
  });

  const initialParts = React.useMemo(
    () => cuttingItemsToInitialParts(cuttingQuery.data ?? []),
    [cuttingQuery.data],
  );

  const mutation = useMutation({
    mutationFn: (payload: {
      technicalReadinessStatus: MeasurementReadinessOption;
      cuttingRows: OrderCuttingRowDto[];
    }) => {
      if (!order?.id) throw new Error("شناسه سفارش نامعتبر است.");
      return recordOrderMeasurement(order.id, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workshop-pending-orders"] });
      queryClient.invalidateQueries({ queryKey: ["wood-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      if (order?.id) {
        queryClient.invalidateQueries({ queryKey: ["wood-order-detail", order.id] });
        queryClient.invalidateQueries({ queryKey: ["order-cutting-list", order.id] });
      }
      toast({
        title: "اندازه‌گیری با موفقیت ثبت شد",
        description: "سفارش به مرحله «آماده قیمت‌گذاری» منتقل شد.",
      });
      onSuccess?.();
      onOpenChange(false);
    },
    onError: (err: Error) => {
      toast({
        title: "خطا در ثبت اندازه‌گیری",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const handleSubmit = () => {
    setValidationError(null);
    const readParts = readPartsRef.current ? readPartsRef.current() : latestPartsRef.current;
    if (!readParts || readParts.length === 0) {
      setValidationError("حداقل یک قطعه با طول، عرض و تعداد معتبر وارد کنید.");
      return;
    }
    const cuttingRows = mapRawPartsToCuttingRows(readParts);
    if (
      cuttingRows.some(
        (r) => !(r.lengthMm > 0 && r.widthMm > 0 && r.thicknessMm > 0 && r.quantity >= 1),
      )
    ) {
      setValidationError("ابعاد، ضخامت و تعداد همه قطعات باید مثبت باشد.");
      return;
    }
    mutation.mutate({
      technicalReadinessStatus: readiness,
      cuttingRows,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] max-w-none sm:max-w-6xl max-h-[92dvh] flex flex-col p-0 overflow-hidden dir-rtl">
        <DialogHeader className="p-4 sm:p-5 border-b border-border shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="size-9 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center">
              <Ruler className="size-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold">
                ثبت نتیجه اندازه‌گیری و لیست قطعات
              </DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                سفارش <span className="font-mono font-semibold">{order?.code}</span> ·{" "}
                {order?.customerName || "مشتری"}
                {order?.projectTitle ? ` — ${order.projectTitle}` : ""}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          <div className="space-y-2">
            <span className="text-xs font-bold text-foreground block">
              وضعیت آمادگی فنی ابعاد
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setReadiness("READY_DESIGN")}
                aria-pressed={readiness === "READY_DESIGN"}
                className={cn(
                  "rounded-lg border p-3 text-right transition-colors",
                  readiness === "READY_DESIGN"
                    ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200",
                )}
              >
                <div className="text-xs font-bold">برداشت و طراحی قطعی (READY_DESIGN)</div>
                <div className="text-[11px] opacity-80 mt-0.5">
                  اندازه‌گیری توسط کارشناس انجام و پلان قطعات نهایی شده است.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setReadiness("COLLABORATOR_DIMENSIONS")}
                aria-pressed={readiness === "COLLABORATOR_DIMENSIONS"}
                className={cn(
                  "rounded-lg border p-3 text-right transition-colors",
                  readiness === "COLLABORATOR_DIMENSIONS"
                    ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200",
                )}
              >
                <div className="text-xs font-bold">
                  ابعاد ارسالی همکار (COLLABORATOR_DIMENSIONS)
                </div>
                <div className="text-[11px] opacity-80 mt-0.5">
                  ابعاد قطعی برش از طرف همکار / کابینت‌کار دریافت و ثبت شده است.
                </div>
              </button>
            </div>
          </div>

          {validationError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
            >
              {validationError}
            </div>
          )}

          {cuttingQuery.isLoading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed py-10 text-xs text-muted-foreground">
              <RefreshCw className="size-4 animate-spin" />
              در حال دریافت جدول قطعات سفارش...
            </div>
          ) : (
            <QuickEntryGrid
              key={`${order?.id ?? "none"}-${initialParts.length}`}
              readPartsRef={readPartsRef}
              initialParts={initialParts.length > 0 ? initialParts : undefined}
              onRowsChange={(parts) => {
                latestPartsRef.current = parts;
                setValidationError(null);
              }}
              onDirectNesting={(parts) => {
                latestPartsRef.current = parts;
                setValidationError(null);
                toast({
                  title: "لیست برش آماده ثبت شد",
                  description: `${toFa(parts.length)} ردیف قطعه برای ثبت در سفارش آماده است.`,
                });
              }}
            />
          )}
        </div>

        <DialogFooter className="p-3 sm:p-4 border-t border-border bg-muted/20 flex items-center justify-end gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            انصراف
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={mutation.isPending}
            onClick={handleSubmit}
            className="gap-1.5 bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900"
          >
            {mutation.isPending ? (
              <RefreshCw className="size-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="size-3.5" />
            )}
            ثبت اندازه‌گیری و ارسال به قیمت‌گذاری
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
