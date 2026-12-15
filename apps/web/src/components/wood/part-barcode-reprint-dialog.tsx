"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Printer,
  Barcode,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Tag,
  ShieldAlert,
  FileText,
  Copy,
  ArrowRight,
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
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { getPartLabels, reprintPartBarcode, type PieceLabelResult } from "@/lib/api";
import { buildPieceLabelData } from "@/lib/piece-label";
import { PieceLabel50 } from "@/components/wood/labels/PieceLabel50";
import { print50x50LabelsElement } from "@/components/wood/labels/print-50x50";
import { useAuthStore } from "@/lib/auth-store";
import { toFa } from "@/lib/format";
import type { CuttingListItemRow } from "@/lib/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  part: CuttingListItemRow | null;
  onSuccess?: () => void;
}

const REPRINT_REASONS = [
  { id: "DAMAGED_LABEL", label: "برچسب مخدوش، سوخته یا پاره شده در حین کار" },
  { id: "REWORK", label: "بازتولید یا برش مجدد قطعه به دلیل نقص کیفی" },
  { id: "REPLACEMENT", label: "قطعه یدکی و جایگزین در پروژه مشتری" },
  { id: "INITIAL", label: "عدم چاپ در مرحله اولیه / مفقودی برچسب" },
  { id: "CUSTOM", label: "سایر موارد فنی و کارگاهی" },
];

export function PartBarcodeReprintDialog({ open, onOpenChange, part, onSuccess }: Props) {
  const { toast } = useToast();
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  const [reason, setReason] = React.useState<string>(REPRINT_REASONS[0].id);
  const [notes, setNotes] = React.useState<string>("");
  const [pieceIndex, setPieceIndex] = React.useState<number>(1);
  const [reprintResult, setReprintResult] = React.useState<PieceLabelResult | null>(null);
  const printData = reprintResult?.printData ?? null;
  const requestIdRef = React.useRef<string>("");
  const nextRequestId = () =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

  React.useEffect(() => {
    if (open) {
      setReason(REPRINT_REASONS[0].id);
      setNotes("");
      setPieceIndex(1);
      setReprintResult(null);
      requestIdRef.current = nextRequestId();
    }
  }, [open, part]);

  const labelsQuery = useQuery({
    queryKey: ["part-labels", part?.id],
    queryFn: () => getPartLabels(part!.id),
    enabled: open && !!part?.id,
  });
  const pieceLabels = labelsQuery.data?.pieces ?? [];
  const selectedPiece = pieceLabels.find((row) => row.pieceIndex === pieceIndex);
  const pieceCount = labelsQuery.data?.part.quantity ?? part?.quantity ?? 1;

  const reprintMutation = useMutation({
    mutationFn: async () => {
      if (!part) throw new Error("قطعه مشخص نشده است.");
      return reprintPartBarcode(part.id, {
        requestId: requestIdRef.current,
        pieceIndex,
        action: "REPRINT",
        reason,
        notes: notes.trim() || undefined,
        printedBy: user?.fullName || user?.username || "اپراتور کارگاه",
      });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["cutting-list"] });
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["part-labels"] });
      setReprintResult(data);
      requestIdRef.current = nextRequestId();
      toast({
        title: "چاپ مجدد برچسب ثبت شد",
        description: `نسخهٔ ${toFa(pieceIndex)} قطعه تاکنون ${toFa(data.piecePrintCount)} بار برچسب گرفته است.`,
      });
      onSuccess?.();
    },
    onError: (err: any) => {
      toast({
        title: "خطا در چاپ مجدد بارکد",
        description: err?.message || "امکان صدور برچسب وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const handlePrint = () => {
    void print50x50LabelsElement(
      labelRef.current,
      `لیبل-${printData?.barcode || part?.barcode || "part"}`,
    );
  };
  const labelRef = React.useRef<HTMLDivElement>(null);

  const studioMeta = React.useMemo(() => {
    const activeItem = reprintResult?.part ?? part;
    const snap = (activeItem?.designSnapshot ?? null) as Record<string, unknown> | null;
    if (!snap) return null;

    const assemblyGroupId =
      typeof snap.assemblyGroupId === "string" && snap.assemblyGroupId.trim()
        ? snap.assemblyGroupId.trim()
        : null;
    const miterTiming =
      snap.miterTiming === "AFTER_COATING" || snap.miterTiming === "BEFORE_COATING"
        ? snap.miterTiming
        : null;
    const blankId =
      typeof snap.blankId === "string" && snap.blankId.trim() ? snap.blankId.trim() : null;
    const parentBlankId =
      typeof snap.parentBlankId === "string" && snap.parentBlankId.trim()
        ? snap.parentBlankId.trim()
        : null;
    const splitStage =
      typeof snap.splitStage === "string" && snap.splitStage.trim() && snap.splitStage !== "NONE"
        ? snap.splitStage.trim()
        : null;
    const routeObj = snap.route as { stations?: unknown[]; steps?: Array<{ stationCode?: string }> } | undefined;
    const routeStations = Array.isArray(routeObj?.stations) && routeObj.stations.length > 0
      ? routeObj.stations.map(String).filter(Boolean)
      : Array.isArray(routeObj?.steps) && routeObj.steps.length > 0
        ? routeObj.steps.map((s) => String(s?.stationCode ?? "")).filter(Boolean)
        : [];

    const rawSummary = snap.surfaceSummary;
    const summaryArr = Array.isArray(rawSummary)
      ? rawSummary
      : rawSummary && typeof rawSummary === "object"
        ? [rawSummary]
        : [];
    const surfaceParts: string[] = [];
    for (const entry of summaryArr) {
      if (!entry || typeof entry !== "object") continue;
      const rec = entry as Record<string, unknown>;
      if (typeof rec.templateModelCode === "string" && rec.templateModelCode.trim()) {
        surfaceParts.push(rec.templateModelCode.trim());
      }
      if (Array.isArray(rec.machiningOpKinds) && rec.machiningOpKinds.length > 0) {
        surfaceParts.push(rec.machiningOpKinds.map(String).join("+"));
      }
      if (typeof rec.consumableLinearMeters === "number" && rec.consumableLinearMeters > 0) {
        surfaceParts.push(`${rec.consumableLinearMeters}m`);
      }
    }

    if (
      !assemblyGroupId &&
      !miterTiming &&
      !blankId &&
      !parentBlankId &&
      routeStations.length === 0 &&
      surfaceParts.length === 0
    ) {
      return null;
    }

    return {
      assemblyGroupId,
      miterTiming,
      miterTimingFa:
        miterTiming === "AFTER_COATING"
          ? "فارسی بعد از روکش"
          : miterTiming === "BEFORE_COATING"
            ? "فارسی قبل از روکش"
            : null,
      blankProvenance:
        parentBlankId && splitStage !== null
          ? `فرزند بلانک: ${parentBlankId} (${splitStage})`
          : blankId
            ? `بلانک: ${blankId}`
            : parentBlankId
              ? `بلانک: ${parentBlankId}`
              : null,
      routeStations,
      surfaceSummaryText: surfaceParts.length > 0 ? surfaceParts.join(" · ") : null,
    };
  }, [reprintResult, part]);

  const labelPreviewData = React.useMemo(() => {
    if (!reprintResult || !printData) return null;
    const item = reprintResult.part ?? part;
    if (!item) return null;
    const snapRouteStations = Array.isArray(item.designSnapshot?.route?.stations)
      ? (item.designSnapshot.route.stations as string[])
      : undefined;
    return buildPieceLabelData(
      {
        code: reprintResult.orderCode || printData.orderCode || item.productionOrder?.code,
        customerName: reprintResult.customerName,
        product: item.productionOrder?.product,
      },
      {
        ...item,
        ...(snapRouteStations?.length && !(item as { customWorkflowSteps?: unknown[] }).customWorkflowSteps?.length
          ? { customWorkflowSteps: snapRouteStations }
          : {}),
        pieceBarcode: printData.barcode,
        unitName: printData.unitName,
        leafSide: printData.leafSide,
        installPosition: printData.installPosition,
      },
      printData.pieceIndex ?? pieceIndex,
    );
  }, [reprintResult, printData, part, pieceIndex]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[92vw] max-w-2xl max-h-[90vh] flex flex-col p-0 overflow-hidden border border-border shadow-2xl">
        <DialogHeader className="p-4 sm:p-5 border-b border-border bg-card/95 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="gap-2 font-bold text-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
              <div className="h-6 w-px bg-border hidden sm:block" />
              <div className="flex items-center gap-2">
                <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <Printer className="size-4" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    چاپ مجدد لیبل بارکد قطعه کارگاه
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    ثبت رسمی دفعات چاپ جهت جلوگیری از سردرگمی و پایش ضایعات
                  </DialogDescription>
                </div>
              </div>
            </div>
            {part && (
              <Badge variant="outline" className="text-xs font-mono">
                نسخه {toFa(pieceIndex)} ·{" "}
                {toFa(
                  printData
                    ? printData.piecePrintCount ?? printData.printCount
                    : selectedPiece?.totalCount || 0,
                )}{" "}
                بار
              </Badge>
            )}
          </div>
        </DialogHeader>

        <div className="p-4 space-y-4">
          {printData && labelPreviewData ? (
            /* پیش‌نمایش لیبل ۵۰×۵۰ واقعی با QR کد خام */
            <div className="space-y-4 animate-in fade-in-50 duration-200">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-muted-foreground">پیش‌نمایش ۵۰×۵۰ میلی‌متر</span>
                <Badge variant="destructive" className="text-[10px] font-bold">
                  چاپ مجدد: نوبت {toFa(printData.printCount)}
                </Badge>
              </div>
              <div className="flex justify-center">
                <div ref={labelRef} id="printable-wood-label" className="printable-doc piece-label-50-sheet">
                  <div className="piece-label-50-page shadow-md">
                    <PieceLabel50 data={labelPreviewData} />
                  </div>
                </div>
              </div>

              {studioMeta && (
                <div
                  data-testid="reprint-studio-metadata-badges"
                  className="rounded-lg border border-border bg-muted/20 p-2.5 flex flex-wrap items-center gap-1.5 text-[11px]"
                >
                  {studioMeta.assemblyGroupId && (
                    <Badge variant="outline" className="text-[10.5px]">
                      گروه: {studioMeta.assemblyGroupId}
                    </Badge>
                  )}
                  {studioMeta.miterTimingFa && (
                    <Badge variant="secondary" className="text-[10.5px]">
                      {studioMeta.miterTimingFa}
                    </Badge>
                  )}
                  {studioMeta.blankProvenance && (
                    <Badge variant="outline" className="font-mono text-[10.5px]">
                      {studioMeta.blankProvenance}
                    </Badge>
                  )}
                  {studioMeta.surfaceSummaryText && (
                    <Badge variant="outline" className="text-[10.5px]">
                      سطح: {studioMeta.surfaceSummaryText}
                    </Badge>
                  )}
                  {studioMeta.routeStations.length > 0 && (
                    <span dir="ltr" className="font-mono text-[10.5px] text-muted-foreground mr-auto">
                      {studioMeta.routeStations.join(" -> ")}
                    </span>
                  )}
                </div>
              )}

              <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-2.5 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="size-4 shrink-0" />
                <span>دفعات چاپ در دیتابیس ثبت شد. لیبل ۵۰×۵۰ آماده چاپ است.</span>
              </div>
            </div>
          ) : (
            /* فرم علت چاپ مجدد */
            <div className="space-y-3.5">
              <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">نام قطعه:</span>
                  <span className="font-bold text-foreground">{part?.partName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">بارکد فعلی:</span>
                  <span className="font-bold font-mono text-primary">{part?.barcode}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">تعداد دفعات چاپ این نسخه:</span>
                  <span className="font-bold font-mono text-foreground">
                    {labelsQuery.isLoading ? "…" : toFa(selectedPiece?.totalCount || 0)} مرتبه
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">تعداد نسخه‌های فیزیکی این ردیف:</span>
                  <span className="font-bold font-mono text-foreground">{toFa(pieceCount)} قطعه</span>
                </div>
                {studioMeta && (
                  <div
                    data-testid="reprint-studio-metadata-badges"
                    className="pt-1.5 mt-1.5 border-t border-border/60 flex flex-wrap items-center gap-1.5"
                  >
                    {studioMeta.assemblyGroupId && (
                      <Badge variant="outline" className="text-[10px]">
                        گروه: {studioMeta.assemblyGroupId}
                      </Badge>
                    )}
                    {studioMeta.miterTimingFa && (
                      <Badge variant="secondary" className="text-[10px]">
                        {studioMeta.miterTimingFa}
                      </Badge>
                    )}
                    {studioMeta.blankProvenance && (
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {studioMeta.blankProvenance}
                      </Badge>
                    )}
                    {studioMeta.surfaceSummaryText && (
                      <Badge variant="outline" className="text-[10px]">
                        سطح: {studioMeta.surfaceSummaryText}
                      </Badge>
                    )}
                    {studioMeta.routeStations.length > 0 && (
                      <span dir="ltr" className="font-mono text-[10px] text-muted-foreground">
                        {studioMeta.routeStations.join(" -> ")}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {pieceCount > 1 && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">کدام نسخهٔ فیزیکی چاپ مجدد شود؟</Label>
                  <Select
                    value={String(pieceIndex)}
                    onValueChange={(value) => {
                      setPieceIndex(Number(value));
                      setReprintResult(null);
                      requestIdRef.current = nextRequestId();
                    }}
                  >
                    <SelectTrigger className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(pieceLabels.length
                        ? pieceLabels
                        : Array.from({ length: pieceCount }, (_, i) => ({
                            pieceIndex: i + 1,
                            barcode:
                              part?.pieceStatuses?.[i]?.pieceBarcode ||
                              (part as { pieceBarcodes?: string[] } | null)?.pieceBarcodes?.[i] ||
                              `${part?.barcode}-${i + 1}`,
                            totalCount: 0,
                          }))
                      ).map((row) => (
                        <SelectItem key={row.pieceIndex} value={String(row.pieceIndex)}>
                          نسخه {toFa(row.pieceIndex)} — {row.barcode} — {toFa(row.totalCount)} چاپ
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">علت درخواست چاپ مجدد لیبل:</Label>
                <Select value={reason} onValueChange={setReason}>
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REPRINT_REASONS.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">توضیحات تکمیلی (اختیاری):</Label>
                <Input
                  placeholder="مثال: قطعه در حین جابجایی خش برداشته بود و از نو برش خورد..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="p-3 border-t border-border bg-muted/20 flex items-center justify-between sm:justify-between shrink-0">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} className="gap-2 text-xs font-bold h-8">
            <ArrowRight className="size-4" />
            بازگشت
          </Button>

          {printData ? (
            <Button
              size="sm"
              onClick={handlePrint}
              className="text-xs h-8 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs gap-1.5"
            >
              <Printer className="size-3.5" />
              ارسال به پرینتر بارکد (Print)
            </Button>
          ) : (
            <Button
              size="sm"
              disabled={reprintMutation.isPending}
              onClick={() => reprintMutation.mutate()}
              className="text-xs h-8 bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs gap-1.5"
            >
              {reprintMutation.isPending && <RefreshCw className="size-3.5 animate-spin" />}
              تایید و صدور لیبل مجدد
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
