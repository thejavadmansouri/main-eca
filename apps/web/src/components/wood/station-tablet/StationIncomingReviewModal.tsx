"use client";

import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Search,
  RotateCcw,
  Loader2,
  CheckSquare,
  Square,
  Pencil,
  Lock,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { submitStationBatchReview } from "@/lib/api";
import { toFa } from "@/lib/format";
import type { StationBatchReviewResult, StationIncomingReviewState } from "@/lib/types";

export const INCOMING_DEFECT_REASONS = [
  { id: "SAW_CHIP", label: "لب‌پریدگی یا پریدگی دندانه در برش پانل" },
  { id: "DIMENSION_ERROR", label: "مغایرت ابعادی با نقشه (طول/عرض/ضخامت)" },
  { id: "PVC_DEFECT", label: "سوختگی، چسب اضافه یا کنده شدن نوار لبه PVC" },
  { id: "CNC_OFFSET", label: "سوراخ‌کاری جابجا یا عمق اشتباه در CNC" },
  { id: "PAINT_DEFECT", label: "تاول، شرگی، رنگ‌نپریدگی یا گرد روی سطح رنگ" },
  { id: "SCRATCH_WARP", label: "خراشیدگی عمیق روکش یا تابیدگی شدید ورق" },
  { id: "GRAIN_WRONG", label: "اشتباه در جهت رگه یا طرح چوب" },
  { id: "OTHER", label: "سایر عیوب کیفی (شرح در توضیحات)" },
] as const;

export interface IncomingReviewPieceItem {
  id: string;
  baseId: string;
  pieceIndex: number;
  name: string;
  barcode: string;
  width: number;
  height: number;
  thickness?: number;
  material?: string;
  wasPreviouslyRejected?: boolean;
}

export interface StationIncomingReviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: string;
  orderCode: string;
  orderTitle?: string;
  currentStationCode: string;
  currentStationName: string;
  previousStationCode: string;
  previousStationName: string;
  earlierStations?: Array<{ code: string; name: string }>;
  pieces: IncomingReviewPieceItem[];
  operatorName: string;
  existingReview?: StationIncomingReviewState | null;
  initialEditMode?: boolean;
  promptReason?: string;
  onReviewed?: (result: StationBatchReviewResult) => void;
}

export function StationIncomingReviewModal({
  open,
  onOpenChange,
  orderId,
  orderCode,
  orderTitle,
  currentStationCode,
  currentStationName,
  previousStationCode,
  previousStationName,
  earlierStations,
  pieces,
  operatorName,
  existingReview,
  initialEditMode = false,
  promptReason,
  onReviewed,
}: StationIncomingReviewModalProps) {
  const [reviewMode, setReviewMode] = React.useState<"NONE" | "APPROVE_SELECTED" | "REJECT_SELECTED">("NONE");
  const [isEditing, setIsEditing] = React.useState(false);
  const [searchTerm, setSearchTerm] = React.useState("");
  const [selectedPieceIds, setSelectedPieceIds] = React.useState<string[]>([]);
  const [targetPreviousStationCode, setTargetPreviousStationCode] =
    React.useState(previousStationCode);
  const [defectReason, setDefectReason] = React.useState<string>("SAW_CHIP");
  const [defectNotes, setDefectNotes] = React.useState("");

  const prefillFromExisting = React.useCallback(
    (review: StationIncomingReviewState) => {
      if (review.action === "APPROVE_SELECTED") {
        setReviewMode("APPROVE_SELECTED");
        const approvedSet = new Set(review.approvedPieceKeys || []);
        setSelectedPieceIds(
          pieces
            .filter((p) => approvedSet.has(`${p.baseId}:${p.pieceIndex}`))
            .map((p) => p.id),
        );
      } else if (review.action === "REJECT_SELECTED") {
        setReviewMode("REJECT_SELECTED");
        const rejectedSet = new Set(review.rejectedPieceKeys || []);
        setSelectedPieceIds(
          pieces
            .filter((p) => rejectedSet.has(`${p.baseId}:${p.pieceIndex}`))
            .map((p) => p.id),
        );
      } else {
        setReviewMode("NONE");
        setSelectedPieceIds([]);
      }
      setTargetPreviousStationCode(review.previousStationCode || previousStationCode);
      setDefectReason(review.defectReason || "SAW_CHIP");
      setDefectNotes(review.defectNotes || "");
    },
    [pieces, previousStationCode],
  );

  React.useEffect(() => {
    if (open) {
      setSearchTerm("");
      if (existingReview && initialEditMode) {
        setIsEditing(true);
        prefillFromExisting(existingReview);
      } else {
        setIsEditing(false);
        setReviewMode("NONE");
        setSelectedPieceIds([]);
        setTargetPreviousStationCode(previousStationCode);
        setDefectReason("SAW_CHIP");
        setDefectNotes("");
      }
    }
  }, [open, orderId, currentStationCode, previousStationCode, existingReview, initialEditMode, prefillFromExisting]);

  const isLockedView = Boolean(existingReview) && !isEditing;

  const stationOptions = React.useMemo(() => {
    if (earlierStations && earlierStations.length > 0) return earlierStations;
    return [{ code: previousStationCode, name: previousStationName }];
  }, [earlierStations, previousStationCode, previousStationName]);

  const targetStationName =
    stationOptions.find((s) => s.code === targetPreviousStationCode)?.name ||
    previousStationName;

  const filteredPieces = React.useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return pieces;
    return pieces.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.material || "").toLowerCase().includes(q),
    );
  }, [pieces, searchTerm]);

  const allFilteredSelected =
    filteredPieces.length > 0 &&
    filteredPieces.every((p) => selectedPieceIds.includes(p.id));

  const togglePiece = (id: string) => {
    setSelectedPieceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleSelectAllFiltered = () => {
    const filteredIds = filteredPieces.map((p) => p.id);
    if (allFilteredSelected) {
      setSelectedPieceIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedPieceIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const reviewMutation = useMutation({
    mutationFn: async (action: "APPROVE_ALL" | "APPROVE_SELECTED" | "REJECT_SELECTED") => {
      const editPayload = existingReview ? { isEdit: true } : {};
      if (action === "APPROVE_ALL") {
        return submitStationBatchReview(orderId, {
          currentStationCode,
          action: "APPROVE_ALL",
          operatorName,
          ...editPayload,
        });
      }

      if (action === "APPROVE_SELECTED") {
        const approvedList = pieces
          .filter((p) => selectedPieceIds.includes(p.id))
          .map((p) => ({ partId: p.baseId, pieceIndex: p.pieceIndex }));

        if (approvedList.length === 0) {
          throw new Error("لطفاً حداقل یک قطعه مورد تأیید را انتخاب کنید.");
        }

        return submitStationBatchReview(orderId, {
          currentStationCode,
          action: "APPROVE_SELECTED",
          targetPreviousStationCode,
          defectNotes: defectNotes.trim() || undefined,
          operatorName,
          approvedPieces: approvedList,
          ...editPayload,
        });
      }

      const selectedList = pieces
        .filter((p) => selectedPieceIds.includes(p.id))
        .map((p) => ({ partId: p.baseId, pieceIndex: p.pieceIndex }));

      if (selectedList.length === 0) {
        throw new Error("لطفاً حداقل یک قطعه معیوب را برای ارجاع انتخاب کنید.");
      }

      return submitStationBatchReview(orderId, {
        currentStationCode,
        action: "REJECT_SELECTED",
        targetPreviousStationCode,
        defectReason,
        defectNotes: defectNotes.trim() || undefined,
        operatorName,
        pieces: selectedList,
        ...editPayload,
      });
    },
    onSuccess: (res) => {
      if (res.action === "APPROVE_ALL") {
        toast.success(
          res.message ||
            `کل قطعات سفارش ${orderCode} در ایستگاه ${currentStationName} مورد تأیید قرار گرفت.`,
        );
      } else if (res.action === "APPROVE_SELECTED") {
        toast.success(
          res.message ||
            `${toFa(res.affectedCount)} قطعه انتخابی در ایستگاه ${currentStationName} تأیید شد.`,
        );
      } else {
        toast.success(
          res.message ||
            `${toFa(res.affectedCount)} قطعه معیوب جهت اصلاح به ایستگاه ${targetStationName} ارجاع داده شد.`,
        );
      }
      setIsEditing(false);
      onReviewed?.(res);
      onOpenChange(false);
    },
    onError: (err: any) => {
      toast.error(err?.message || "ثبت نتیجه بررسی ورودی ناموفق بود.");
    },
  });

  const rejectMode = reviewMode === "REJECT_SELECTED";
  const approveSelectedMode = reviewMode === "APPROVE_SELECTED";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!reviewMutation.isPending) onOpenChange(next);
      }}
    >
      <DialogContent
        dir="rtl"
        className="w-[95vw] max-w-2xl max-h-[90dvh] flex flex-col gap-0 p-0 overflow-hidden font-sans text-foreground"
      >
        <DialogHeader className="p-4 sm:p-5 border-b border-border bg-card shrink-0">
          <div className="flex items-center gap-3">
            <div
              className={`size-10 rounded-2xl flex items-center justify-center shrink-0 ${
                rejectMode
                  ? "bg-red-500/15 text-red-600"
                  : "bg-emerald-500/15 text-emerald-600"
              }`}
            >
              {rejectMode ? (
                <ShieldAlert className="size-5" />
              ) : (
                <ShieldCheck className="size-5" />
              )}
            </div>
            <div className="text-right">
              <DialogTitle className="text-sm sm:text-base font-black text-foreground">
                تأییدیه کلی سفارش ورودی از ایستگاه قبلی ({previousStationName})
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                سفارش <strong className="font-mono text-foreground">{orderCode}</strong>
                {orderTitle ? ` · ${orderTitle}` : ""} | تعداد قطعات ورودی:{" "}
                <strong className="text-foreground">{toFa(pieces.length)} قطعه</strong>
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          {isLockedView && existingReview ? (
            <div className="space-y-4" data-testid="incoming-review-locked-view">
              <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-black text-emerald-800 dark:text-emerald-200">
                    <Lock className="size-4 shrink-0" />
                    <span>بررسی ورودی این ایستگاه قبلاً ثبت شده است</span>
                    {existingReview.isEdited && (
                      <Badge variant="outline" className="text-[11px] border-sky-500/40 text-sky-700 dark:text-sky-300">
                        ویرایش‌شده
                      </Badge>
                    )}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setIsEditing(true);
                      prefillFromExisting(existingReview);
                    }}
                    className="h-9 px-3 rounded-xl text-xs font-bold gap-1.5"
                  >
                    <Pencil className="size-3.5" />
                    <span>ویرایش بررسی ورودی</span>
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-foreground">
                  <div>
                    ثبت‌کننده: <strong>{existingReview.operatorName}</strong>
                  </div>
                  <div>
                    زمان ثبت:{" "}
                    <strong>
                      {new Date(existingReview.reviewedAt).toLocaleString("fa-IR", {
                        month: "2-digit",
                        day: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </strong>
                  </div>
                  <div>
                    قطعات تأییدشده:{" "}
                    <strong className="text-emerald-700 dark:text-emerald-300">
                      {existingReview.action === "APPROVE_ALL"
                        ? `${toFa(existingReview.totalPiecesAtReview || pieces.length)} (همه)`
                        : toFa(existingReview.approvedPieceKeys.length)}
                    </strong>
                  </div>
                  <div>
                    قطعات ارجاع‌شده:{" "}
                    <strong className="text-red-700 dark:text-red-300">
                      {toFa(existingReview.rejectedPieceKeys.length)}
                    </strong>
                  </div>
                </div>

                {existingReview.defectNotes && (
                  <p className="text-xs text-muted-foreground">
                    توضیحات ثبت‌شده: {existingReview.defectNotes}
                  </p>
                )}
              </div>

              <div className="max-h-60 overflow-y-auto space-y-1.5 rounded-xl border border-border/80 bg-background p-2.5">
                {pieces.map((piece) => {
                  const key = `${piece.baseId}:${piece.pieceIndex}`;
                  const isRejected = existingReview.rejectedPieceKeys.includes(key);
                  const isApproved =
                    existingReview.action === "APPROVE_ALL" ||
                    existingReview.approvedPieceKeys.includes(key);
                  return (
                    <div
                      key={piece.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border/60 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold truncate">
                          {piece.name} · نسخهٔ {toFa(piece.pieceIndex)}
                        </div>
                        <div dir="ltr" className="font-mono text-[11px] text-muted-foreground">
                          {piece.barcode}
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className={
                          isRejected
                            ? "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300 shrink-0"
                            : isApproved
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 shrink-0"
                              : "shrink-0"
                        }
                      >
                        {isRejected
                          ? `ارجاع به ${previousStationName}`
                          : isApproved
                            ? "مورد تأیید"
                            : "بررسی‌نشده"}
                      </Badge>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  className="h-10 px-4 rounded-xl text-xs font-bold"
                >
                  بستن
                </Button>
              </div>
            </div>
          ) : (
            <>
              {promptReason && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                  {promptReason}
                </div>
              )}

              {isEditing && existingReview && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/35 bg-sky-500/10 px-3.5 py-2.5 text-xs font-bold text-sky-900 dark:text-sky-200">
                  <span>در حال ویرایش نتیجه بررسی ورودی ثبت‌شده</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setIsEditing(false)}
                    className="h-8 px-3 rounded-lg text-xs"
                  >
                    لغو ویرایش
                  </Button>
                </div>
              )}

              {/* سوال اصلی */}
              <div className="rounded-2xl border border-border bg-muted/30 p-4 space-y-3">
                <p className="text-sm font-black text-foreground">
                  آیا قطعات این سفارش ارسالی از ایستگاه {previousStationName} مورد تأیید است؟
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {/* گزینه الف: تأیید کل سفارش */}
                  <Button
                    type="button"
                    disabled={reviewMutation.isPending}
                    onClick={() => reviewMutation.mutate("APPROVE_ALL")}
                    className="h-auto min-h-14 py-3 px-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs gap-2 whitespace-normal text-right justify-start shadow-sm"
                  >
                    {reviewMutation.isPending && reviewMode === "NONE" ? (
                      <Loader2 className="size-5 animate-spin shrink-0" />
                    ) : (
                      <CheckCircle2 className="size-5 shrink-0" />
                    )}
                    <span>بله، کل سفارش مورد تأیید است</span>
                  </Button>

                  {/* گزینه ب: تأیید انتخابی قطعات */}
                  <Button
                    type="button"
                    variant={approveSelectedMode ? "default" : "outline"}
                    disabled={reviewMutation.isPending}
                    onClick={() =>
                      setReviewMode((prev) =>
                        prev === "APPROVE_SELECTED" ? "NONE" : "APPROVE_SELECTED",
                      )
                    }
                    className={`h-auto min-h-14 py-3 px-3.5 rounded-2xl font-black text-xs gap-2 whitespace-normal text-right justify-start ${
                      approveSelectedMode
                        ? "bg-sky-600 hover:bg-sky-700 text-white"
                        : "border-2 border-sky-500/50 bg-sky-500/10 text-sky-900 dark:text-sky-200 hover:bg-sky-500/20"
                    }`}
                  >
                    <CheckSquare className="size-5 shrink-0" />
                    <span>انتخاب قطعات مورد تأیید (سلکتیو)</span>
                  </Button>

                  {/* گزینه ج: ارجاع قطعات معیوب */}
                  <Button
                    type="button"
                    variant={rejectMode ? "destructive" : "outline"}
                    disabled={reviewMutation.isPending}
                    onClick={() =>
                      setReviewMode((prev) =>
                        prev === "REJECT_SELECTED" ? "NONE" : "REJECT_SELECTED",
                      )
                    }
                    className={`h-auto min-h-14 py-3 px-3.5 rounded-2xl font-black text-xs gap-2 whitespace-normal text-right justify-start ${
                      rejectMode
                        ? "bg-red-600 hover:bg-red-700 text-white"
                        : "border-2 border-amber-500/60 bg-amber-500/10 text-amber-900 dark:text-amber-200 hover:bg-amber-500/20"
                    }`}
                  >
                    <AlertTriangle className="size-5 shrink-0" />
                    <span>خیر، برخی قطعات معیوب است (انتخاب برای ارجاع به ایستگاه قبل)</span>
                  </Button>
                </div>
              </div>

              {/* بخش انتخاب چندقطعه برای تأیید انتخابی یا ارجاع به ایستگاه قبل */}
              {reviewMode !== "NONE" && (
                <div
                  className={`space-y-4 rounded-2xl border p-4 ${
                    approveSelectedMode
                      ? "border-sky-500/35 bg-sky-500/5"
                      : "border-red-500/30 bg-red-500/5"
                  }`}
                >
                  {/* جستجو و انتخاب همه */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="size-4 absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="جستجوی نام قطعه یا بارکد..."
                        className="pr-9 h-9 text-xs bg-background rounded-xl"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={toggleSelectAllFiltered}
                        className="h-9 px-3 text-xs font-bold rounded-xl gap-1.5"
                      >
                        {allFilteredSelected ? (
                          <CheckSquare className={`size-3.5 ${approveSelectedMode ? "text-sky-600" : "text-red-600"}`} />
                        ) : (
                          <Square className="size-3.5" />
                        )}
                        <span>{allFilteredSelected ? "لغو انتخاب همه" : "انتخاب همه"}</span>
                      </Button>
                      <Badge
                        variant="outline"
                        className={`h-9 px-2.5 text-xs font-bold bg-background ${
                          approveSelectedMode
                            ? "border-sky-500/40 text-sky-700 dark:text-sky-300"
                            : "border-red-500/40 text-red-700 dark:text-red-300"
                        }`}
                      >
                        {toFa(selectedPieceIds.length)} از {toFa(pieces.length)} انتخاب‌شده
                      </Badge>
                    </div>
                  </div>

                  {/* چک‌لیست قطعات سفارش */}
                  <div className="max-h-56 overflow-y-auto space-y-1.5 rounded-xl border border-border/80 bg-background p-2">
                    {filteredPieces.length === 0 ? (
                      <p className="py-6 text-center text-xs text-muted-foreground">
                        هیچ قطعه‌ای با این عبارت پیدا نشد.
                      </p>
                    ) : (
                      filteredPieces.map((piece) => {
                        const checked = selectedPieceIds.includes(piece.id);
                        return (
                          <label
                            key={piece.id}
                            className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                              checked
                                ? approveSelectedMode
                                  ? "border-sky-500 bg-sky-500/10"
                                  : "border-red-500 bg-red-500/10"
                                : "border-border/60 hover:bg-muted/40"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => togglePiece(piece.id)}
                                className={`size-4 rounded shrink-0 ${
                                  approveSelectedMode ? "accent-sky-600" : "accent-red-600"
                                }`}
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-foreground truncate">
                                  {piece.name} · نسخهٔ {toFa(piece.pieceIndex)}
                                </div>
                                <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-2">
                                  <span dir="ltr" className="font-mono">
                                    {piece.barcode}
                                  </span>
                                  {piece.material && <span>• {piece.material}</span>}
                                </div>
                              </div>
                            </div>
                            <span
                              dir="ltr"
                              className="font-mono text-xs font-bold text-muted-foreground shrink-0"
                            >
                              {piece.height} × {piece.width} mm
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>

                  {/* ایستگاه مقصد ارجاع + علت عیب (در حالت ارجاع) */}
                  {rejectMode && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="space-y-1">
                        <label htmlFor="incoming-defect-reason" className="font-bold text-foreground block">
                          علت عیب / خرابی:
                        </label>
                        <select
                          id="incoming-defect-reason"
                          value={defectReason}
                          onChange={(e) => setDefectReason(e.target.value)}
                          className="w-full h-9 px-3 rounded-xl bg-background border border-border text-xs outline-none"
                        >
                          {INCOMING_DEFECT_REASONS.map((reason) => (
                            <option key={reason.id} value={reason.id}>
                              {reason.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label htmlFor="incoming-target-station" className="font-bold text-foreground block">
                          ایستگاه مقصد برای اصلاح:
                        </label>
                        <select
                          id="incoming-target-station"
                          value={targetPreviousStationCode}
                          onChange={(e) => setTargetPreviousStationCode(e.target.value)}
                          className="w-full h-9 px-3 rounded-xl bg-background border border-border text-xs outline-none"
                        >
                          {stationOptions.map((st) => (
                            <option key={st.code} value={st.code}>
                              {st.name} ({st.code})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {/* توضیحات تکمیلی */}
                  <div className="space-y-1 text-xs">
                    <label htmlFor="incoming-defect-notes" className="font-bold text-foreground block">
                      توضیحات تکمیلی (اختیاری):
                    </label>
                    <Textarea
                      id="incoming-defect-notes"
                      value={defectNotes}
                      onChange={(e) => setDefectNotes(e.target.value)}
                      placeholder={
                        approveSelectedMode
                          ? "توضیح اختیاری درباره وضعیت قطعات تأییدشده..."
                          : "توضیح دقیق برای اپراتور ایستگاه قبل جهت اصلاح یا برش مجدد..."
                      }
                      className="min-h-[64px] text-xs bg-background rounded-xl"
                    />
                  </div>

                  {/* دکمه نهایی ارسال */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={reviewMutation.isPending}
                      onClick={() => onOpenChange(false)}
                      className="h-10 px-4 rounded-xl text-xs font-bold"
                    >
                      انصراف
                    </Button>
                    {approveSelectedMode ? (
                      <Button
                        type="button"
                        disabled={selectedPieceIds.length === 0 || reviewMutation.isPending}
                        onClick={() => reviewMutation.mutate("APPROVE_SELECTED")}
                        className="h-10 px-5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-black text-xs gap-2"
                      >
                        {reviewMutation.isPending ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="size-4" />
                        )}
                        <span>
                          ثبت تأیید {toFa(selectedPieceIds.length)} قطعه انتخاب‌شده
                        </span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        disabled={selectedPieceIds.length === 0 || reviewMutation.isPending}
                        onClick={() => reviewMutation.mutate("REJECT_SELECTED")}
                        className="h-10 px-5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-black text-xs gap-2"
                      >
                        {reviewMutation.isPending ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <RotateCcw className="size-4" />
                        )}
                        <span>
                          ارسال {toFa(selectedPieceIds.length)} قطعه انتخاب‌شده به ایستگاه {targetStationName} برای اصلاح
                        </span>
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
