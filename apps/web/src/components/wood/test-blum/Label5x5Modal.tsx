"use client";

import * as React from "react";
import { CheckCircle2, Printer, RefreshCw, Scissors, Send } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { printWorkshopLabelDirect } from "@/lib/api";
import type { PieceLabelData } from "@/lib/piece-label";
import { PieceLabel50 } from "@/components/wood/labels/PieceLabel50";
import { PieceLabelSheet } from "@/components/wood/labels/PieceLabelSheet";
import { print50x50LabelsElement } from "@/components/wood/labels/print-50x50";
import type { LabelData } from "./print-label-5x5";
import { toFa } from "@/lib/format";

export interface LabelPrintTarget {
  partId?: string;
  cuttingItemId?: string;
  pieceIndex?: number;
  orderId?: string;
}

export interface Label5x5ModalProps {
  open: boolean;
  onClose?: () => void;
  onOpenChange?: (open: boolean) => void;
  labelData: LabelData | PieceLabelData | null;
  labels?: Array<LabelData | PieceLabelData>;
  printTargets?: LabelPrintTarget[];
  orderId?: string;
  /** ثبت صدور برچسب در سرور؛ خطا یعنی مودال باز می‌ماند تا تلاش دوباره ممکن باشد. */
  onConfirm?: () => unknown | Promise<unknown>;
  confirmBusy?: boolean;
}

function isPieceLabelData(entry: LabelData | PieceLabelData): entry is PieceLabelData {
  return "pieceCode" in entry;
}

function toPieceLabelData(entry: LabelData | PieceLabelData): PieceLabelData {
  if (isPieceLabelData(entry)) return entry;
  if (entry.pieceLabel) return entry.pieceLabel;
  return {
    pieceCode: entry.barcode,
    pieceIndex: entry.pieceIndex,
    pieceSeq: entry.pieceIndex,
    orderTotal: entry.totalPieces,
    partName: entry.partName,
    material: entry.material,
    lengthMm: entry.lengthMm,
    widthMm: entry.widthMm,
    thicknessMm: entry.thicknessMm,
    grain: "NONE",
    edges: { L1: null, L2: null, W1: null, W2: null },
    routeSteps: [],
    nextStationCode: "",
    nextStationBadge: entry.nextStationBadge,
    nextStationTitle: entry.nextStationTitle,
    isCnc: false,
    customerName: "",
    projectTitle: entry.orderName,
    orderCode: entry.orderName,
    designSnapshot: null,
  };
}

function nextPrintRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function Label5x5Modal({
  open,
  onClose,
  onOpenChange,
  labelData,
  labels,
  printTargets,
  orderId,
  onConfirm,
  confirmBusy,
}: Label5x5ModalProps) {
  const sheetRef = React.useRef<HTMLDivElement>(null);
  const [directPrintBusy, setDirectPrintBusy] = React.useState(false);

  const resolvedLabels = React.useMemo(() => {
    if (Array.isArray(labels) && labels.length > 0) {
      return labels.map(toPieceLabelData);
    }
    return labelData ? [toPieceLabelData(labelData)] : [];
  }, [labels, labelData]);

  const resolvedPrintTargets = React.useMemo(() => {
    const rawEntries =
      Array.isArray(labels) && labels.length > 0
        ? labels
        : labelData
          ? [labelData]
          : [];
    return resolvedLabels.map((resolved, idx) => {
      const rawEntry = rawEntries[idx];
      const explicit = printTargets?.[idx];
      const rawObj = rawEntry as unknown as Record<string, unknown> | undefined;
      const cuttingItemId =
        explicit?.cuttingItemId ||
        explicit?.partId ||
        (rawEntry && !isPieceLabelData(rawEntry) ? rawEntry.partId : undefined) ||
        (typeof rawObj?.cuttingItemId === "string" ? rawObj.cuttingItemId : undefined) ||
        (typeof rawObj?.partId === "string" ? rawObj.partId : undefined) ||
        "";
      const pieceIndex =
        explicit?.pieceIndex ??
        (rawEntry && !isPieceLabelData(rawEntry) ? rawEntry.pieceIndex : undefined) ??
        resolved.pieceIndex ??
        1;
      const resolvedOrderId =
        explicit?.orderId ||
        orderId ||
        (typeof rawObj?.orderId === "string" ? rawObj.orderId : undefined);
      return {
        cuttingItemId,
        pieceIndex: Number(pieceIndex) || 1,
        orderId: resolvedOrderId,
      };
    });
  }, [labels, labelData, printTargets, orderId, resolvedLabels]);

  if (resolvedLabels.length === 0) return null;

  const isBatch = resolvedLabels.length > 1;
  const primary = resolvedLabels[0];
  const singleMeta = labelData && !isPieceLabelData(labelData) ? labelData : null;

  const handleOpenChange = (v: boolean) => {
    onOpenChange?.(v);
    if (!v) {
      onClose?.();
    }
  };

  const handleBrowserPrint = () => {
    void print50x50LabelsElement(
      sheetRef.current,
      isBatch ? `برچسب-ورق-${resolvedLabels.length}` : `لیبل-${primary.pieceCode}`,
    );
  };

  const handleDirectPrinterSend = async () => {
    if (directPrintBusy) return;
    const validTargets = resolvedPrintTargets.filter((t) => Boolean(t.cuttingItemId));
    if (validTargets.length === 0) {
      toast.error("شناسه قطعه برای ارسال به لیبل‌پرینتر مشخص نیست.");
      return;
    }
    setDirectPrintBusy(true);
    try {
      for (const target of validTargets) {
        await printWorkshopLabelDirect({
          kind: "PART_PIECE",
          partId: target.cuttingItemId,
          cuttingItemId: target.cuttingItemId,
          pieceIndex: target.pieceIndex,
          ...(target.orderId ? { orderId: target.orderId } : {}),
          qrOnly: true,
          requestId: nextPrintRequestId(),
        });
      }
      toast.success(
        validTargets.length > 1
          ? `${toFa(validTargets.length)} لیبل به لیبل‌پرینتر ارسال شد.`
          : "لیبل به لیبل‌پرینتر ارسال شد.",
      );
    } catch (err: any) {
      toast.error(
        err?.message || "ارسال به لیبل‌پرینتر ناموفق بود. تنظیمات چاپگر را بررسی کنید.",
      );
    } finally {
      setDirectPrintBusy(false);
    }
  };

  const confirm = async () => {
    if (confirmBusy) return;
    try {
      await onConfirm?.();
      handleOpenChange(false);
    } catch {
      // parent shows the error; keep the label open for a safe retry
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className={isBatch ? "max-w-3xl max-h-[90vh] flex flex-col bg-card border-border/80 p-6 text-foreground" : "max-w-md bg-card border-border/80 p-6 text-foreground"}
        dir="rtl"
      >
        <DialogHeader className="space-y-1 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Scissors className="size-4 text-emerald-500" />
              <span>{isBatch ? `پیش‌نمایش برچسب‌های ورق (${toFa(resolvedLabels.length)} قطعه)` : "ثبت موفقیت‌آمیز برش قطعه"}</span>
            </DialogTitle>
            <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-600 font-bold text-[11px]">
              برچسب حرارتی ۵۰×۵۰
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {isBatch
              ? "هر برچسب در صفحهٔ ۵۰×۵۰ میلی‌متری مجزا برای چاپ آماده است."
              : "لیبل حرارتی ۵۰×۵۰ میلی‌متری آماده الصاق روی قطعه فیزیکی"}
          </p>
        </DialogHeader>

        {/* پیش‌نمایش برچسب‌های ۵۰×۵۰ میلی‌متری */}
        <div className={isBatch ? "my-3 overflow-y-auto flex-1 min-h-0 rounded-xl border border-border/60 bg-muted/20 p-3" : "flex justify-center my-4"}>
          {isBatch ? (
            <PieceLabelSheet ref={sheetRef} labels={resolvedLabels} />
          ) : (
            <div ref={sheetRef} className="piece-label-50-sheet">
              <div className="piece-label-50-page shadow-2xl">
                <PieceLabel50 data={primary} />
              </div>
            </div>
          )}
        </div>

        <div className="bg-muted/50 rounded-xl p-3 text-xs space-y-1.5 text-muted-foreground border border-border/50 shrink-0">
          <div className="flex justify-between items-center text-foreground font-medium">
            <span>ایستگاه بعدی در مسیر تولید:</span>
            <span className="font-bold text-primary">
              {singleMeta?.nextStationTitle || primary.nextStationTitle || primary.nextStationCode || "—"}
            </span>
          </div>
          <div className="flex justify-between items-center text-[11px]">
            <span>{isBatch ? "تعداد لیبل‌های این دسته:" : "شناسه رهگیری پایدار:"}</span>
            <span className="font-mono text-foreground font-semibold" dir="ltr">
              {isBatch ? `${resolvedLabels.length} pcs` : primary.pieceCode}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 mt-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={handleBrowserPrint}
            className="font-bold gap-1.5"
          >
            <Printer className="size-4" />
            چاپ
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={directPrintBusy || confirmBusy}
            onClick={() => void handleDirectPrinterSend()}
            className="font-bold gap-1.5"
          >
            {directPrintBusy ? (
              <RefreshCw className="size-4 animate-spin" />
            ) : (
              <Send className="size-4" />
            )}
            ارسال به لیبل‌پرینتر
          </Button>
          <Button
            type="button"
            disabled={confirmBusy || directPrintBusy}
            onClick={confirm}
            className="w-full sm:w-auto font-bold bg-primary text-primary-foreground"
          >
            {confirmBusy ? (
              <RefreshCw className="size-4 ml-1.5 animate-spin" />
            ) : (
              <CheckCircle2 className="size-4 ml-1.5" />
            )}
            تأیید صدور برچسب و بازگشت به میز کار
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
