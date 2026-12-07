"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CheckCircle,
  CheckCircle2,
  ScanBarcode,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

import { consumeOffcut, getOffcutSuggestions } from "@/lib/api";
import { money, toFa } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import type { OffcutSuggestion, WoodOffcutRow } from "@/lib/types";

export interface OffcutCuttingContext {
  id?: string;
  partName?: string;
  materialType?: string;
  colorCode?: string;
  coreMaterial?: string;
  grainDirection?: "NONE" | "LENGTHWISE" | "WIDTHWISE";
  thicknessMm?: number;
  lengthMm?: number;
  widthMm?: number;
  clearanceMm?: number;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId?: string;
  orderLabel?: string;
  orderOptions?: Array<{ id: string; label: string }>;
  cuttingItem?: OffcutCuttingContext;
  fixedOffcut?: WoodOffcutRow | null;
  onSuccess?: () => void;
}

export function OffcutConsumeDialog({
  open,
  onOpenChange,
  orderId,
  orderLabel,
  orderOptions,
  cuttingItem,
  fixedOffcut,
  onSuccess,
}: Props) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [chosenOrderId, setChosenOrderId] = React.useState(orderId ?? "");
  const [selectedOffcutId, setSelectedOffcutId] = React.useState("");
  const [selectedSuggestion, setSelectedSuggestion] = React.useState<OffcutSuggestion | null>(null);
  const [barcode, setBarcode] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [requestId, setRequestId] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    setChosenOrderId(orderId ?? "");
    setSelectedOffcutId(fixedOffcut?.id ?? "");
    setSelectedSuggestion(null);
    setBarcode("");
    setNotes("");
    setRequestId(
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `offcut-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    );
  }, [open, fixedOffcut?.id, orderId]);

  const suggestionsQuery = useQuery({
    queryKey: ["offcut-suggestions", chosenOrderId, cuttingItem?.id, cuttingItem?.clearanceMm],
    queryFn: () =>
      getOffcutSuggestions(chosenOrderId, {
        clearanceMm: cuttingItem?.clearanceMm,
      }),
    enabled: open && Boolean(chosenOrderId),
  });

  const suggestions = React.useMemo(() => {
    const all = suggestionsQuery.data?.suggestions ?? [];
    if (!cuttingItem?.id) return all;
    const scoped = all.filter((row) => row.cuttingListItemId === cuttingItem.id);
    return scoped.length > 0 ? scoped : all;
  }, [suggestionsQuery.data?.suggestions, cuttingItem?.id]);

  const selectedOffcut = fixedOffcut
    ? fixedOffcut
    : suggestions.find((row) => row.offcut.id === selectedOffcutId)?.offcut ?? null;
  const expectedBarcode = selectedOffcut?.barcode ?? "";
  const barcodeMatches = Boolean(expectedBarcode) && barcode.trim() === expectedBarcode.trim();

  const consumeMutation = useMutation({
    mutationFn: () => {
      if (!chosenOrderId) throw new Error("سفارش مقصد انتخاب نشده است.");
      if (!selectedOffcutId) throw new Error("قطعه پرتی انتخاب نشده است.");
      if (!barcode.trim()) throw new Error("بارکد فیزیکی قطعه را اسکن یا وارد کنید.");
      return consumeOffcut(selectedOffcutId, {
        barcode: barcode.trim(),
        consumedInOrderId: chosenOrderId,
        cuttingListItemId: selectedSuggestion?.cuttingListItemId ?? cuttingItem?.id,
        part: selectedSuggestion?.required ?? (cuttingItem
          ? {
              cuttingListItemId: cuttingItem.id,
              partName: cuttingItem.partName,
              materialType: cuttingItem.materialType,
              colorCode: cuttingItem.colorCode,
              coreMaterial: cuttingItem.coreMaterial,
              grainDirection: cuttingItem.grainDirection,
              thicknessMm: cuttingItem.thicknessMm,
              lengthMm: cuttingItem.lengthMm,
              widthMm: cuttingItem.widthMm,
              clearanceMm: cuttingItem.clearanceMm,
            }
          : undefined),
        clearanceMm: cuttingItem?.clearanceMm,
        requestId,
        notes: notes || undefined,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wood-offcuts"] });
      queryClient.invalidateQueries({ queryKey: ["offcut-suggestions"] });
      queryClient.invalidateQueries({ queryKey: ["wood-matrix-orders"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["order-costing"] });
      queryClient.invalidateQueries({ queryKey: ["cutting-list"] });
      toast({
        title: "مصرف پرتی تایید شد",
        description: "بارکد فیزیکی مطابقت داشت و قطعه به سفارش تخصیص یافت.",
      });
      onOpenChange(false);
      onSuccess?.();
    },
    onError: (err: any) => {
      toast({ title: "تایید مصرف انجام نشد", description: err?.message || "خطای نامشخص", variant: "destructive" });
    },
  });

  const failedChecks = React.useMemo(() => {
    const checkMap = new Map<string, { label: string; ok: boolean; expected: unknown; actual: unknown }>();
    for (const row of suggestions) {
      for (const check of row.checks) checkMap.set(check.key, check);
    }
    return Array.from(checkMap.values());
  }, [suggestions]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[94vw] max-w-2xl max-h-[92vh] overflow-y-auto p-6 border border-border shadow-2xl">
        <DialogHeader>
          <div className="flex items-center justify-between border-b pb-3">
            <div>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <ScanBarcode className="size-4 text-emerald-600" />
                تایید فیزیکی لیبل پرتی مفید
              </DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                بارکد چاپ‌شده روی لیبل چسبیده به قطعه را دقیقاً اسکن یا تایپ کنید. پیشنهادهای زیر فقط‌خواندنی‌اند و
                تا تایید بارکد هیچ رزرو یا مصرفی ثبت نمی‌شود.
              </DialogDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} className="gap-1.5 text-xs font-bold">
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-3 text-xs">
          <div className="rounded-xl border bg-muted/30 p-3 space-y-1">
            {orderOptions && !orderId ? (
              <div>
                <label className="text-[11px] font-bold text-foreground">انتخاب سفارش تولید مقصد *</label>
                <Select value={chosenOrderId} onValueChange={setChosenOrderId}>
                  <SelectTrigger className="w-full mt-1.5 h-9 text-xs">
                    <SelectValue placeholder="یک سفارش را انتخاب فرمایید..." />
                  </SelectTrigger>
                  <SelectContent>
                    {orderOptions.map((order) => (
                      <SelectItem key={order.id} value={order.id}>
                        {order.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-2">
                <span className="text-muted-foreground">سفارش مقصد:</span>
                <strong className="text-foreground">{orderLabel || chosenOrderId}</strong>
              </div>
            )}
            {cuttingItem?.partName && (
              <div className="flex items-start justify-between gap-2">
                <span className="text-muted-foreground">قطعه سفارش:</span>
                <strong className="text-foreground">
                  {cuttingItem.partName}
                  {cuttingItem.lengthMm && cuttingItem.widthMm
                    ? ` · ${toFa(cuttingItem.lengthMm)}×${toFa(cuttingItem.widthMm)} mm`
                    : ""}
                </strong>
              </div>
            )}
          </div>

          {!fixedOffcut && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-foreground flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-emerald-600" />
                  پیشنهادهای خواندنی انبار پرتی
                </span>
                {suggestionsQuery.isFetching && <span className="text-[10px] text-muted-foreground">در حال استعلام...</span>}
              </div>

              {suggestionsQuery.isError ? (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-rose-700">
                  استعلام پیشنهادها ناموفق بود. می‌توانید با اسکن بارکد فیزیکی مستقیماً تایید کنید.
                </div>
              ) : suggestions.length === 0 ? (
                <div className="rounded-xl border border-dashed p-3 text-muted-foreground">
                  پیشنهاد منطبقی برای این قطعه پیدا نشد؛ قطعه دیگری از انبار پرتی را با بارکد آن تایید کنید.
                </div>
              ) : (
                <div className="space-y-2">
                  {suggestions.slice(0, 8).map((row) => {
                    const active = row.offcut.id === selectedOffcutId;
                    return (
                      <button
                        key={`${row.cuttingListItemId}-${row.pieceIndex}-${row.offcut.id}`}
                        type="button"
                        onClick={() => {
                          setSelectedOffcutId(row.offcut.id);
                          setSelectedSuggestion(row);
                          setBarcode("");
                        }}
                        className={`w-full text-right rounded-xl border p-3 transition-colors ${
                          active ? "border-emerald-500/60 bg-emerald-500/10" : "border-border bg-card hover:bg-muted/40"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-black text-amber-700 dark:text-amber-300">{row.offcut.barcode}</span>
                          <Badge variant="outline" className="text-[10px]">
                            امتیاز تطبیق {toFa(row.matchScore)}
                          </Badge>
                        </div>
                        <div className="mt-1 text-[11px] text-muted-foreground">
                          {row.offcut.materialType}
                          {row.offcut.coreMaterial ? ` · مغز ${row.offcut.coreMaterial}` : ""}
                          {row.offcut.colorCode ? ` · ${row.offcut.colorCode}` : ""}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px]">
                          <span className="font-mono">
                            {toFa(row.offcut.lengthMm)}×{toFa(row.offcut.widthMm)}×{toFa(row.offcut.thicknessMm)} mm
                          </span>
                          <span className="text-emerald-700 dark:text-emerald-400">
                            باقی‌مانده {row.remainingRemnantMm} · {money(row.offcut.estimatedValue)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {fixedOffcut && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-amber-800 dark:text-amber-300">قطعه انتخاب‌شده</span>
                <span className="font-mono font-black">{fixedOffcut.barcode}</span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                {fixedOffcut.materialType} · {toFa(fixedOffcut.lengthMm)}×{toFa(fixedOffcut.widthMm)}×
                {toFa(fixedOffcut.thicknessMm)} mm
              </div>
            </div>
          )}

          {!fixedOffcut && failedChecks.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {failedChecks.map((check) => (
                <Badge
                  key={String(check.label)}
                  variant={check.ok ? "secondary" : "destructive"}
                  className="text-[10px] gap-1"
                >
                  {check.ok ? <CheckCircle2 className="size-3" /> : <ShieldAlert className="size-3" />}
                  {String(check.label)}
                </Badge>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-foreground">
              بارکد فیزیکی قطعه (اجباری) <span className="text-rose-600">*</span>
            </label>
            <Input
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="بارکد روی لیبل زرد را اسکن یا تایپ کنید..."
              autoComplete="off"
              dir="ltr"
              className={`h-10 text-sm font-mono font-bold ${
                barcode.trim() && expectedBarcode && !barcodeMatches ? "border-rose-500/60" : ""
              }`}
            />
            {barcode.trim() && expectedBarcode && (
              <div className={`text-[10px] ${barcodeMatches ? "text-emerald-600" : "text-rose-600"}`}>
                {barcodeMatches
                  ? "بارکد با قطعه انتخاب‌شده مطابقت دارد."
                  : "بارکد با قطعه انتخاب‌شده مطابقت ندارد؛ همان بارکد چاپ‌شده روی لیبل فیزیکی را وارد کنید."}
              </div>
            )}
            {!expectedBarcode && (
              <div className="text-[10px] text-muted-foreground">
                ابتدا یک قطعه پیشنهادی را انتخاب کنید یا از کارت همان قطعه وارد شوید.
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-foreground">یادداشت تایید</label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثلاً: اسکن توسط اپراتور برش، لبه سالم"
              className="h-9 text-xs"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} className="gap-2 text-xs font-bold">
            <ArrowRight className="size-4" />
            انصراف
          </Button>
          <Button
            size="sm"
            disabled={!selectedOffcutId || !barcode.trim() || consumeMutation.isPending}
            onClick={() => consumeMutation.mutate()}
            className="gap-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <CheckCircle className="size-3.5" />
            {consumeMutation.isPending ? "در حال تایید..." : "تایید بارکد و مصرف قطعه"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
