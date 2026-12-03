"use client";

import * as React from "react";
import { CheckCircle2, QrCode, RefreshCw, Scissors } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { LabelData } from "./print-label-5x5";
import { toFa } from "@/lib/format";

export interface Label5x5ModalProps {
  open: boolean;
  onClose?: () => void;
  onOpenChange?: (open: boolean) => void;
  labelData: LabelData | null;
  /** ثبت صدور برچسب در سرور؛ خطا یعنی مودال باز می‌ماند تا تلاش دوباره ممکن باشد. */
  onConfirm?: () => unknown | Promise<unknown>;
  confirmBusy?: boolean;
}

export function Label5x5Modal({
  open,
  onClose,
  onOpenChange,
  labelData,
  onConfirm,
  confirmBusy,
}: Label5x5ModalProps) {
  if (!labelData) return null;

  const handleOpenChange = (v: boolean) => {
    onOpenChange?.(v);
    if (!v) {
      onClose?.();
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
      <DialogContent className="max-w-md bg-card border-border/80 p-6 text-foreground" dir="rtl">
        <DialogHeader className="space-y-1">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Scissors className="size-4 text-emerald-500" />
              <span>ثبت موفقیت‌آمیز برش قطعه</span>
            </DialogTitle>
            <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-500 font-bold text-[11px]">
              پیش‌نمایش لیبل — دمو
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            لیبل حرارتی ۵۰×۵۰ میلی‌متری آماده الصاق روی قطعه فیزیکی
          </p>
        </DialogHeader>

        {/* پیش‌نمایش برچسب ۵×۵ سانتیمتر (ابعاد واقعی در کادر سفید با خط برش) */}
        <div className="flex justify-center my-4">
          <div
            className="w-[200px] h-[200px] bg-white text-black p-2.5 rounded-lg border-2 border-black/80 shadow-2xl flex flex-col justify-between select-none relative font-sans text-right"
            style={{ direction: "rtl" }}
          >
            {/* هدر لیبل */}
            <div className="flex items-center justify-between border-b-2 border-black pb-1">
              <span className="text-[10px] font-black truncate max-w-[110px]" title={labelData.orderName}>
                {labelData.orderName}
              </span>
              <span className="bg-black text-white px-1.5 py-0.5 rounded text-[9px] font-black tracking-tight">
                {labelData.nextStationBadge}
              </span>
            </div>

            {/* بدنه و QR */}
            <div className="flex items-center justify-between gap-1 my-1">
              <div className="space-y-0.5 text-[9px] leading-tight flex-1">
                <div className="font-extrabold text-[11px] text-black truncate">
                  {labelData.partName}
                </div>
                <div className="font-mono font-bold text-[10px] text-gray-800 dir-ltr text-right">
                  {labelData.lengthMm} × {labelData.widthMm} <span className="text-[8px]">mm</span>
                </div>
                <div className="text-[8px] text-gray-700 truncate">
                  {labelData.material}
                </div>
                <div className="text-[8px] font-bold text-gray-900">
                  {labelData.pvcEdgesText}
                </div>
              </div>

              {labelData.qrDataUrl ? (
                <img
                  src={labelData.qrDataUrl}
                  alt="QR"
                  className="w-[58px] h-[58px] border border-black/20 p-0.5 bg-white shrink-0"
                />
              ) : (
                <div className="w-[58px] h-[58px] bg-gray-100 flex items-center justify-center border border-black/30 shrink-0">
                  <QrCode className="size-6 text-gray-400" />
                </div>
              )}
            </div>

            {/* فوتر لیبل با بارکد و شناسه قطعه */}
            <div className="border-t border-black/60 pt-1 flex items-center justify-between text-[8px] font-mono text-gray-800">
              <span className="font-bold text-[9px] truncate max-w-[120px]">{labelData.barcode}</span>
              <span className="bg-gray-200 px-1 py-0.2 rounded font-sans text-[8px] font-bold">
                {labelData.pieceIndex} از {labelData.totalPieces}
              </span>
            </div>
          </div>
        </div>

        <div className="bg-muted/50 rounded-xl p-3 text-xs space-y-1.5 text-muted-foreground border border-border/50">
          <div className="flex justify-between items-center text-foreground font-medium">
            <span>ایستگاه بعدی در مسیر تولید:</span>
            <span className="font-bold text-primary">{labelData.nextStationTitle}</span>
          </div>
          <div className="flex justify-between items-center text-[11px]">
            <span>شناسه رهگیری پایدار:</span>
            <span className="font-mono text-foreground font-semibold">{labelData.barcode}</span>
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-2">
          <Button
            type="button"
            disabled={confirmBusy}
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
