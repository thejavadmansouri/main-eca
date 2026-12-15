"use client";

import * as React from "react";
import {
  AlertTriangle,
  Check,
  Eye,
  LayoutGrid,
  RotateCcw,
  Ruler,
  Table2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { stationShortFa } from "@/lib/workshop-stations";
import {
  formatDefectReasonFa,
  getPieceWorkBadgeClasses,
  getPieceWorkLabelFa,
  type CncPieceInput,
  type PieceDefectInfo,
  type PieceWorkVisualState,
} from "./piece-work-state";
import { buildWorkbenchBoards } from "./piece-board-layout";
import { InteractivePiecesBoardSvg, PieceTechnicalVisual } from "./PieceTechnicalVisual";

function getStationTableRowClasses(state: PieceWorkVisualState, isSelected: boolean): string {
  const ring = isSelected ? "ring-2 ring-inset ring-sky-500/70" : "";
  switch (state) {
    case "DONE":
      return cn(
        "bg-[#ecfdf3] border-b-2 border-[#16a34a] text-[#14532d] hover:bg-[#dcfce7] dark:bg-emerald-950/50 dark:border-emerald-500 dark:text-emerald-50 dark:hover:bg-emerald-950/70",
        ring,
      );
    case "DEFECT":
      return cn(
        "bg-[#fff1f2] border-b-2 border-[#d70015] text-[#881337] hover:bg-[#ffe4e6] dark:bg-rose-950/55 dark:border-rose-500 dark:text-rose-50 dark:hover:bg-rose-950/75",
        ring,
      );
    case "UNTOUCHED":
    default:
      return cn(
        "bg-white border-b border-black/[0.08] text-[#1d1d1f] hover:bg-sky-50/60 dark:bg-[#1c1c1e] dark:border-white/[0.1] dark:text-white dark:hover:bg-white/[0.04]",
        ring,
      );
  }
}

function formatEdgeBadges(edges: CncPieceInput["edges"]) {
  if (!edges) return [];
  const items: Array<{ side: string; val: string }> = [];
  if (edges.top) items.push({ side: "بالا", val: edges.top === true ? "PVC" : String(edges.top) });
  if (edges.bottom)
    items.push({ side: "پایین", val: edges.bottom === true ? "PVC" : String(edges.bottom) });
  if (edges.left)
    items.push({ side: "چپ", val: edges.left === true ? "PVC" : String(edges.left) });
  if (edges.right)
    items.push({ side: "راست", val: edges.right === true ? "PVC" : String(edges.right) });
  return items;
}

function resolveNextStationLabel(piece: CncPieceInput, currentStationCode: string): string | null {
  if (!Array.isArray(piece.fullRoute) || piece.fullRoute.length === 0) return null;
  const idx = piece.fullRoute.indexOf(currentStationCode);
  if (idx >= 0 && idx + 1 < piece.fullRoute.length) {
    return stationShortFa(piece.fullRoute[idx + 1]!);
  }
  return null;
}

interface StudioPieceMetadataBadges {
  assemblyGroupId: string | null;
  miterTiming: "BEFORE_COATING" | "AFTER_COATING" | null;
  miterTimingFa: string | null;
  blankProvenance: string | null;
  surfaceSummaryText: string | null;
  routeChain: string[];
}

function extractStudioPieceMetadataBadges(piece: CncPieceInput): StudioPieceMetadataBadges {
  const snap = (piece.snapshot ?? (piece as unknown as Record<string, unknown>).designSnapshot ?? null) as
    | Record<string, unknown>
    | null;

  const assemblyGroupId =
    typeof snap?.assemblyGroupId === "string" && snap.assemblyGroupId.trim()
      ? snap.assemblyGroupId.trim()
      : null;

  const miterTimingRaw =
    typeof snap?.miterTiming === "string" ? snap.miterTiming.trim() : null;
  const miterTiming =
    miterTimingRaw === "AFTER_COATING" || miterTimingRaw === "BEFORE_COATING"
      ? miterTimingRaw
      : null;
  const miterTimingFa =
    miterTiming === "AFTER_COATING"
      ? "فارسی بعد از روکش"
      : miterTiming === "BEFORE_COATING"
        ? "فارسی قبل از روکش"
        : null;

  const blankId =
    typeof snap?.blankId === "string" && snap.blankId.trim() ? snap.blankId.trim() : null;
  const parentBlankId =
    typeof snap?.parentBlankId === "string" && snap.parentBlankId.trim()
      ? snap.parentBlankId.trim()
      : null;
  const splitStage =
    typeof snap?.splitStage === "string" && snap.splitStage.trim() && snap.splitStage !== "NONE"
      ? snap.splitStage.trim()
      : null;
  const blankProvenance =
    parentBlankId && splitStage !== null
      ? `فرزند بلانک: ${parentBlankId} (${splitStage})`
      : blankId
        ? `بلانک: ${blankId}`
        : parentBlankId
          ? `بلانک: ${parentBlankId}`
          : null;

  const rawSummary = snap?.surfaceSummary;
  const summaryList = Array.isArray(rawSummary)
    ? rawSummary
    : rawSummary && typeof rawSummary === "object"
      ? [rawSummary]
      : [];
  const summaryParts: string[] = [];
  for (const entry of summaryList) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    if (typeof rec.templateModelCode === "string" && rec.templateModelCode.trim()) {
      summaryParts.push(rec.templateModelCode.trim());
    }
    if (Array.isArray(rec.machiningOpKinds) && rec.machiningOpKinds.length > 0) {
      summaryParts.push(rec.machiningOpKinds.map(String).join("+"));
    }
    if (typeof rec.consumableLinearMeters === "number" && rec.consumableLinearMeters > 0) {
      summaryParts.push(`مصرفی ${rec.consumableLinearMeters}m`);
    }
    if (typeof rec.remainingWebMm === "number") {
      summaryParts.push(`گوشت ${rec.remainingWebMm}mm`);
    }
  }
  const surfaceSummaryText = summaryParts.length > 0 ? summaryParts.join(" · ") : null;

  const snapRoute = snap?.route as
    | { stations?: unknown[]; steps?: Array<{ stationCode?: string }> }
    | undefined;
  const routeChain = Array.isArray(snapRoute?.stations) && snapRoute.stations.length > 0
    ? snapRoute.stations.map(String).filter(Boolean)
    : Array.isArray(snapRoute?.steps) && snapRoute.steps.length > 0
      ? snapRoute.steps.map((s) => String(s?.stationCode ?? "")).filter(Boolean)
      : Array.isArray(piece.fullRoute)
        ? piece.fullRoute.map(String).filter(Boolean)
        : [];

  return {
    assemblyGroupId,
    miterTiming,
    miterTimingFa,
    blankProvenance,
    surfaceSummaryText,
    routeChain,
  };
}

/**
 * محیط بصری و جدولی استاندارد (به سبک قسمت برش) برای سایر ایستگاه‌های خط تولید
 * شامل: راهنمای ۳ رنگ (سفید/سبز/قرمز)، نقشه بصری SVG همه قطعات، عکس/نقشه فنی قطعه انتخابی و جدول کامل.
 */
export function StationVisualTableWorkspace<T extends CncPieceInput>({
  stationCode,
  stationName,
  pieces,
  workStateById,
  counts,
  defective,
  disabled = false,
  onInspect,
  onToggleDone,
  onReportDefect,
}: {
  stationCode: string;
  stationName: string;
  pieces: T[];
  workStateById: Map<string, PieceWorkVisualState>;
  counts: { untouched: number; done: number; defect: number };
  defective: Record<string, PieceDefectInfo>;
  disabled?: boolean;
  onInspect: (piece: T) => void;
  onToggleDone: (id: string) => void;
  onReportDefect: (piece: T) => void;
}) {
  const stationMode: "EDGE" | "GENERAL" = stationCode === "EDGE" ? "EDGE" : "GENERAL";

  const visualBoards = React.useMemo(
    () =>
      buildWorkbenchBoards(pieces, {
        boardLabelPrefix: `نمای ${stationName}`,
      }),
    [pieces, stationName],
  );

  const [activeBoardIndex, setActiveBoardIndex] = React.useState(0);
  const [visualMode, setVisualMode] = React.useState<"board" | "drawing">("board");
  const [boardClickMode, setBoardClickMode] = React.useState<"select" | "toggleDone">("select");
  const [zoom, setZoom] = React.useState(1);
  const [drawingZoom, setDrawingZoom] = React.useState(1);
  const [hoveredPieceId, setHoveredPieceId] = React.useState<string | null>(null);
  const [selectedPieceId, setSelectedPieceId] = React.useState<string | null>(
    pieces[0]?.id ?? null,
  );
  const [statusFilter, setStatusFilter] = React.useState<"ALL" | PieceWorkVisualState>("ALL");

  React.useEffect(() => {
    if (pieces.length === 0) {
      setSelectedPieceId(null);
      return;
    }
    if (!selectedPieceId || !pieces.some((p) => p.id === selectedPieceId)) {
      setSelectedPieceId(pieces[0]!.id);
    }
  }, [pieces, selectedPieceId]);

  React.useEffect(() => {
    if (activeBoardIndex >= visualBoards.length) {
      setActiveBoardIndex(0);
    }
  }, [visualBoards.length, activeBoardIndex]);

  const pieceById = React.useMemo(() => {
    const map = new Map<string, { piece: T; slotNumber: number }>();
    pieces.forEach((p, idx) => map.set(p.id, { piece: p, slotNumber: idx + 1 }));
    return map;
  }, [pieces]);

  const activeBoard = visualBoards[Math.min(activeBoardIndex, Math.max(0, visualBoards.length - 1))];
  const selectedBundle =
    (selectedPieceId ? pieceById.get(selectedPieceId) : undefined) ??
    (pieces[0] ? { piece: pieces[0], slotNumber: 1 } : null);

  const filteredPieces = React.useMemo(() => {
    const indexed = pieces.map((piece, idx) => ({ piece, slotNumber: idx + 1 }));
    if (statusFilter === "ALL") return indexed;
    return indexed.filter((item) => (workStateById.get(item.piece.id) ?? "UNTOUCHED") === statusFilter);
  }, [pieces, statusFilter, workStateById]);

  const handleBoardPieceClick = (piece: T) => {
    setSelectedPieceId(piece.id);
    if (boardClickMode === "toggleDone" && !disabled) {
      onToggleDone(piece.id);
    }
  };

  return (
    <div className="space-y-4" dir="rtl">
      {/* ۱. راهنمای ۳ رنگ وضعیت قطعات در ایستگاه */}
      <div
        data-testid="station-work-status-legend"
        className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-black/[0.08] bg-card px-3.5 py-2 text-[12px] font-semibold dark:border-white/[0.12]"
      >
        <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
          وضعیت رنگ قطعات در {stationName}:
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-black/[0.15] bg-white px-2.5 py-0.5 text-[#1d1d1f] dark:border-white/20 dark:bg-[#1c1c1e] dark:text-white">
            <span className="size-2.5 rounded-full border border-slate-400 bg-white" />
            بدون کار: {toFa(counts.untouched)}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#16a34a]/50 bg-[#ecfdf3] px-2.5 py-0.5 text-[#14532d] dark:border-emerald-500/50 dark:bg-emerald-950/60 dark:text-emerald-200">
            <span className="size-2.5 rounded-full bg-[#16a34a]" />
            انجام شد: {toFa(counts.done)}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#d70015]/50 bg-[#fff1f2] px-2.5 py-0.5 text-[#881337] dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-200">
            <span className="size-2.5 rounded-full bg-[#d70015]" />
            دارای ایراد: {toFa(counts.defect)}
          </span>
        </div>
      </div>

      {/* ۲. نقشه بصری مثل قسمت برش (۸ ستون نقشه/عکس + ۴ ستون پیش‌نمایش و لیست سریع) */}
      <section
        data-testid="station-visual-stage"
        className="space-y-3 rounded-[16px] border border-black/[0.08] bg-card p-3.5 sm:p-4 dark:border-white/[0.12]"
      >
        {visualBoards.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
            {visualBoards.map((board, idx) => {
              const isActive = idx === activeBoardIndex;
              const doneInBoard = board.items.filter(
                (it) => workStateById.get(it.piece.id) === "DONE",
              ).length;
              return (
                <button
                  key={board.id}
                  type="button"
                  onClick={() => {
                    setActiveBoardIndex(idx);
                    setZoom(1);
                    if (board.items[0]) setSelectedPieceId(board.items[0].piece.id);
                  }}
                  className={cn(
                    "min-w-[145px] p-2 rounded-xl border text-right text-xs transition-all shrink-0",
                    isActive
                      ? "bg-[#007aff]/10 border-[#007aff] text-[#005ecb] dark:text-[#66b0ff] font-bold"
                      : "bg-background border-border/70 text-muted-foreground hover:bg-muted/50",
                  )}
                >
                  <div className="flex items-center justify-between font-bold">
                    <span>{board.title}</span>
                    <span className="font-mono text-[10.5px]">
                      {toFa(doneInBoard)}/{toFa(board.items.length)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* نوار ابزار نقشه */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/70 bg-muted/40 px-3 py-2 text-xs">
          <div className="inline-flex items-center rounded-xl border border-border/70 bg-card p-1">
            <button
              type="button"
              onClick={() => setVisualMode("board")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-bold transition-all",
                visualMode === "board"
                  ? "bg-[#007aff] text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <LayoutGrid className="size-3.5" />
              <span>نقشه کل قطعات</span>
            </button>
            <button
              type="button"
              onClick={() => setVisualMode("drawing")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-bold transition-all",
                visualMode === "drawing"
                  ? "bg-[#007aff] text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Ruler className="size-3.5" />
              <span>عکس و نقشه قطعه</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {visualMode === "board" && (
              <>
                <div className="inline-flex items-center rounded-xl border border-border/70 bg-card p-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setBoardClickMode("select")}
                    className={cn(
                      "rounded-lg px-2 py-1 font-bold transition-all",
                      boardClickMode === "select"
                        ? "bg-primary/10 text-primary border border-primary/30"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    لمس = انتخاب
                  </button>
                  <button
                    type="button"
                    onClick={() => setBoardClickMode("toggleDone")}
                    className={cn(
                      "rounded-lg px-2 py-1 font-bold transition-all",
                      boardClickMode === "toggleDone"
                        ? "bg-[#16a34a] text-white shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    لمس = تکمیل سریع (سبز)
                  </button>
                </div>

                <div className="flex items-center border border-border/70 rounded-xl overflow-hidden bg-card">
                  <button
                    type="button"
                    aria-label="کوچک‌نمایی نقشه ایستگاه"
                    onClick={() =>
                      setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))
                    }
                    className="px-2 py-1 hover:bg-muted"
                  >
                    <ZoomOut className="size-3.5" />
                  </button>
                  <span className="px-2 py-1 text-[11px] font-mono">{Math.round(zoom * 100)}%</span>
                  <button
                    type="button"
                    aria-label="بزرگ‌نمایی نقشه ایستگاه"
                    onClick={() =>
                      setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))
                    }
                    className="px-2 py-1 hover:bg-muted"
                  >
                    <ZoomIn className="size-3.5" />
                  </button>
                  {zoom !== 1 && (
                    <button
                      type="button"
                      aria-label="بازنشانی زوم نقشه ایستگاه"
                      onClick={() => setZoom(1)}
                      className="px-2 py-1 hover:bg-muted border-r border-border/60"
                    >
                      <RotateCcw className="size-3" />
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* ستون ۸: نقشه SVG یا عکس فنی قطعه */}
          <div className="lg:col-span-8 space-y-1.5">
            {visualMode === "board" && activeBoard ? (
              <>
                <InteractivePiecesBoardSvg
                  board={activeBoard}
                  workStateById={workStateById}
                  selectedPieceId={selectedBundle?.piece.id ?? null}
                  hoveredPieceId={hoveredPieceId}
                  onHoverPiece={setHoveredPieceId}
                  onClickPiece={handleBoardPieceClick}
                  zoom={zoom}
                  stationMode={stationMode}
                  dataTestId="station-board-svg"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-1.5 w-4 rounded bg-[#f97316]" />
                    خط نارنجی = لبه دارای نوار PVC
                  </span>
                  <span>شماره دایره (#۱، #۲، ...) مطابق ردیف جدول پایین است.</span>
                </div>
              </>
            ) : selectedBundle ? (
              <PieceTechnicalVisual
                piece={selectedBundle.piece}
                workState={workStateById.get(selectedBundle.piece.id) ?? "UNTOUCHED"}
                stationMode={stationMode}
                defectReason={
                  defective[selectedBundle.piece.id]?.defectReason ??
                  selectedBundle.piece.defectReason
                }
                defectNotes={
                  defective[selectedBundle.piece.id]?.defectNotes ??
                  selectedBundle.piece.defectNotes
                }
                zoom={drawingZoom}
                onZoomChange={setDrawingZoom}
              />
            ) : null}
          </div>

          {/* ستون ۴: پیش‌نمایش سریع قطعه انتخابی + لیست سریع */}
          <div className="lg:col-span-4 space-y-3">
            {selectedBundle &&
              (() => {
                const st = workStateById.get(selectedBundle.piece.id) ?? "UNTOUCHED";
                return (
                  <div className="space-y-2">
                    {visualMode === "board" && (
                      <PieceTechnicalVisual
                        piece={selectedBundle.piece}
                        workState={st}
                        stationMode={stationMode}
                        defectReason={
                          defective[selectedBundle.piece.id]?.defectReason ??
                          selectedBundle.piece.defectReason
                        }
                        defectNotes={
                          defective[selectedBundle.piece.id]?.defectNotes ??
                          selectedBundle.piece.defectNotes
                        }
                        compact
                      />
                    )}
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onToggleDone(selectedBundle.piece.id)}
                        className={cn(
                          "min-h-[36px] rounded-xl px-2 py-1.5 text-[11px] font-bold transition-colors inline-flex items-center justify-center gap-1 disabled:opacity-50",
                          st === "DONE"
                            ? "bg-emerald-700 text-white hover:bg-emerald-800"
                            : "bg-[#16a34a] text-white hover:bg-[#15803d]",
                        )}
                      >
                        <Check className="size-3.5" />
                        <span>{st === "DONE" ? "لغو سبز" : "تکمیل"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onReportDefect(selectedBundle.piece)}
                        className="min-h-[36px] rounded-xl border border-[#d70015]/40 bg-[#fff1f2] px-2 py-1.5 text-[11px] font-bold text-[#b91c1c] hover:bg-[#ffe4e6] inline-flex items-center justify-center gap-1 disabled:opacity-50 dark:bg-rose-950/50 dark:text-rose-200"
                      >
                        <AlertTriangle className="size-3.5" />
                        <span>ایراد</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onInspect(selectedBundle.piece)}
                        className="min-h-[36px] rounded-xl border border-black/[0.12] bg-white px-2 py-1.5 text-[11px] font-bold text-foreground hover:bg-muted inline-flex items-center justify-center gap-1 dark:border-white/15 dark:bg-[#2c2c2e]"
                      >
                        <Eye className="size-3.5" />
                        <span>جزئیات</span>
                      </button>
                    </div>
                  </div>
                );
              })()}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11.5px] font-bold text-muted-foreground border-b border-border/60 pb-1">
                <span>فهرست سریع ({toFa(activeBoard ? activeBoard.items.length : pieces.length)})</span>
                <span className="text-[10.5px] font-normal">کلیک = انتخاب روی نقشه</span>
              </div>
              <div
                role="listbox"
                aria-label={`فهرست سریع قطعات ${stationName}`}
                className="space-y-1.5 max-h-[250px] overflow-y-auto pl-1"
              >
                {(activeBoard ? activeBoard.items : pieces.map((p, i) => ({ piece: p, slotNumber: i + 1 }))).map(
                  (it) => {
                    const p = it.piece;
                    const st = workStateById.get(p.id) ?? "UNTOUCHED";
                    const isSel = selectedBundle?.piece.id === p.id;
                    return (
                      <div
                        key={p.id}
                        role="option"
                        aria-selected={isSel}
                        onClick={() => setSelectedPieceId(p.id)}
                        onMouseEnter={() => setHoveredPieceId(p.id)}
                        onMouseLeave={() => setHoveredPieceId(null)}
                        className={cn(
                          "p-2 rounded-xl border text-xs cursor-pointer transition-all flex items-center justify-between gap-2",
                          st === "DEFECT"
                            ? "bg-[#fff1f2] border-2 border-[#d70015] text-[#881337] dark:bg-rose-950/55 dark:border-rose-500 dark:text-rose-100"
                            : st === "DONE"
                              ? "bg-[#ecfdf3] border-2 border-[#16a34a] text-[#14532d] dark:bg-emerald-950/50 dark:border-emerald-500 dark:text-emerald-100"
                              : "bg-white border-black/[0.14] text-[#1d1d1f] hover:border-sky-500/60 dark:bg-[#1c1c1e] dark:border-white/15 dark:text-white",
                          isSel && "ring-2 ring-sky-500/60",
                        )}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-bold flex items-center gap-1.5">
                            <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white font-mono text-[10px]">
                              {toFa(it.slotNumber)}
                            </span>
                            <span className="truncate">{p.name}</span>
                          </div>
                          <div dir="ltr" className="font-mono text-[10.5px] opacity-75 text-right">
                            {p.width ?? "؟"}×{p.height ?? "؟"} mm · {p.barcode}
                          </div>
                        </div>
                        <span
                          className={cn(
                            "rounded-lg px-2 py-0.5 text-[10px] font-bold shrink-0",
                            getPieceWorkBadgeClasses(st),
                          )}
                        >
                          {st === "DEFECT" ? "ایراد" : st === "DONE" ? "سبز" : "سفید"}
                        </span>
                      </div>
                    );
                  },
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ۳. جدول کامل و واضح قطعات ایستگاه */}
      <section
        data-testid="station-pieces-table-section"
        className="space-y-2.5 rounded-[16px] border border-black/[0.08] bg-card p-3.5 sm:p-4 dark:border-white/[0.12]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Table2 className="size-4.5 text-[#007aff]" />
            <h3 className="text-[14px] font-bold text-[#1d1d1f] dark:text-white">
              جدول کامل قطعات {stationName} ({toFa(filteredPieces.length)} از {toFa(pieces.length)}{" "}
              قطعه)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
            <button
              type="button"
              onClick={() => setStatusFilter("ALL")}
              className={cn(
                "rounded-lg border px-2.5 py-1 font-bold transition-colors",
                statusFilter === "ALL"
                  ? "border-[#007aff] bg-[#007aff] text-white"
                  : "border-border bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              همه ({toFa(pieces.length)})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("UNTOUCHED")}
              className={cn(
                "rounded-lg border px-2.5 py-1 font-bold transition-colors",
                statusFilter === "UNTOUCHED"
                  ? "border-slate-700 bg-slate-800 text-white"
                  : "border-black/[0.15] bg-white text-[#1d1d1f] dark:bg-[#1c1c1e] dark:text-white",
              )}
            >
              سفید ({toFa(counts.untouched)})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("DONE")}
              className={cn(
                "rounded-lg border px-2.5 py-1 font-bold transition-colors",
                statusFilter === "DONE"
                  ? "border-[#15803d] bg-[#16a34a] text-white"
                  : "border-[#16a34a]/40 bg-[#ecfdf3] text-[#14532d]",
              )}
            >
              سبز ({toFa(counts.done)})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("DEFECT")}
              className={cn(
                "rounded-lg border px-2.5 py-1 font-bold transition-colors",
                statusFilter === "DEFECT"
                  ? "border-[#b91c1c] bg-[#dc2626] text-white"
                  : "border-[#d70015]/40 bg-[#fff1f2] text-[#881337]",
              )}
            >
              قرمز ({toFa(counts.defect)})
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-black/[0.1] dark:border-white/[0.14]">
          <table
            data-testid="station-pieces-table"
            className="w-full min-w-[840px] border-collapse text-right text-[12px]"
          >
            <thead>
              <tr className="bg-muted/70 text-[11.5px] font-bold text-muted-foreground border-b border-black/[0.1] dark:border-white/[0.12]">
                <th className="py-2.5 px-3 w-[115px]">ردیف و وضعیت</th>
                <th className="py-2.5 px-3 min-w-[175px]">قطعه و بارکد</th>
                <th className="py-2.5 px-3 min-w-[125px]">ابعاد (mm)</th>
                <th className="py-2.5 px-3 min-w-[160px]">متریال و رنگ</th>
                <th className="py-2.5 px-3 min-w-[165px]">نوار لبه PVC (۴ ضلع)</th>
                <th className="py-2.5 px-3 min-w-[175px]">جزئیات فنی و مقصد بعدی</th>
                <th className="py-2.5 px-3 w-[145px] text-center">اقدامات سریع</th>
              </tr>
            </thead>
            <tbody>
              {filteredPieces.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-muted-foreground">
                    قطعه‌ای با این فیلتر وضعیت وجود ندارد.
                  </td>
                </tr>
              ) : (
                filteredPieces.map(({ piece, slotNumber }) => {
                  const workState = workStateById.get(piece.id) ?? "UNTOUCHED";
                  const defectMeta = defective[piece.id];
                  const activeDefectReason = defectMeta?.defectReason ?? piece.defectReason;
                  const activeDefectNotes = defectMeta?.defectNotes ?? piece.defectNotes;
                  const edgeBadges = formatEdgeBadges(piece.edges);
                  const nextStation = resolveNextStationLabel(piece, stationCode);
                  const studioMeta = extractStudioPieceMetadataBadges(piece);
                  const isSelected = selectedBundle?.piece.id === piece.id;

                  return (
                    <tr
                      key={piece.id}
                      data-testid={`station-piece-card-${piece.id}`}
                      data-piece-work-state={workState}
                      onClick={() => {
                        setSelectedPieceId(piece.id);
                        onInspect(piece);
                      }}
                      onMouseEnter={() => setHoveredPieceId(piece.id)}
                      onMouseLeave={() => setHoveredPieceId(null)}
                      className={cn(
                        "cursor-pointer transition-colors align-top",
                        getStationTableRowClasses(workState, isSelected),
                      )}
                    >
                      {/* ۱. ردیف و وضعیت */}
                      <td className="py-3 px-3">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white font-mono text-[11px] font-bold">
                              {toFa(slotNumber)}
                            </span>
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-[8px] px-2 py-0.5 text-[10.5px] font-bold whitespace-nowrap",
                                getPieceWorkBadgeClasses(workState),
                              )}
                            >
                              {workState === "DONE" && <Check className="size-3" />}
                              {workState === "DEFECT" && <AlertTriangle className="size-3" />}
                              <span>{getPieceWorkLabelFa(workState)}</span>
                            </span>
                          </div>
                          {workState === "DEFECT" && activeDefectReason && (
                            <div className="rounded-md bg-[#d70015]/12 px-1.5 py-1 text-[10.5px] font-semibold text-[#9f1239] dark:text-rose-200 leading-snug">
                              ایراد: {formatDefectReasonFa(activeDefectReason)}
                              {activeDefectNotes ? ` — ${activeDefectNotes}` : ""}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* ۲. قطعه و بارکد (دکمه یکتا برای نام قطعه جهت باز کردن مودال و دسترسی‌پذیری) */}
                      <td className="py-3 px-3">
                        <div className="space-y-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPieceId(piece.id);
                              onInspect(piece);
                            }}
                            className="text-right font-bold text-[13px] hover:underline focus:outline-none"
                          >
                            {piece.name}
                            {piece.pieceIndex ? ` · ${toFa(piece.pieceIndex)}` : ""}
                          </button>
                          <div
                            dir="ltr"
                            className="font-mono text-[11px] font-semibold opacity-80 text-right"
                          >
                            {piece.barcode}
                          </div>
                          {piece.doorSpec?.modelBadge && (
                            <span className="inline-block rounded bg-black/[0.06] dark:bg-white/10 px-1.5 py-0.5 font-mono text-[10.5px] font-bold">
                              {piece.doorSpec.modelBadge}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* ۳. ابعاد */}
                      <td className="py-3 px-3">
                        <div
                          dir="ltr"
                          className="font-mono font-bold text-[12.5px] text-right tabular-nums"
                        >
                          {piece.width ?? "؟"} × {piece.height ?? "؟"}
                          {piece.thickness ? ` × ${piece.thickness}` : ""}
                        </div>
                        <div className="text-[10.5px] opacity-70 mt-0.5">میلی‌متر</div>
                      </td>

                      {/* ۴. متریال و رنگ */}
                      <td className="py-3 px-3">
                        <div className="space-y-1">
                          <div className="font-semibold text-[11.5px]">
                            {piece.material || "ثبت‌نشده"}
                          </div>
                          {piece.doorSpec?.ralBadge && (
                            <div className="inline-flex items-center gap-1 rounded bg-black/[0.06] dark:bg-white/10 px-1.5 py-0.5 text-[10.5px] font-medium">
                              {piece.doorSpec.ralHex && (
                                <span
                                  aria-hidden
                                  className="inline-block size-2.5 rounded-full border border-black/25"
                                  style={{ backgroundColor: piece.doorSpec.ralHex }}
                                />
                              )}
                              <span>{piece.doorSpec.ralBadge}</span>
                            </div>
                          )}
                          {piece.doorSpec?.finishBadge && (
                            <div className="text-[10.5px] opacity-80">
                              {piece.doorSpec.finishBadge}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* ۵. نوار لبه PVC */}
                      <td className="py-3 px-3">
                        {edgeBadges.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {edgeBadges.map((edge) => (
                              <span
                                key={edge.side}
                                className="rounded bg-orange-500/15 border border-orange-500/30 px-1.5 py-0.5 text-[10.5px] font-semibold text-orange-900 dark:text-orange-200"
                              >
                                {edge.side}: {edge.val}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] opacity-60">بدون نوار لبه</span>
                        )}
                      </td>

                      {/* ۶. جزئیات فنی و ایستگاه بعدی */}
                      <td className="py-3 px-3">
                        <div className="space-y-1 text-[11px]">
                          {piece.doorSpec?.hingeBadge && (
                            <span className="inline-block rounded bg-black/[0.05] dark:bg-white/10 px-1.5 py-0.5 ml-1">
                              {piece.doorSpec.hingeBadge}
                            </span>
                          )}
                          {piece.doorSpec?.optionBadges?.slice(0, 2).map((opt) => (
                            <span
                              key={opt}
                              className="inline-block rounded bg-black/[0.05] dark:bg-white/10 px-1.5 py-0.5 ml-1"
                            >
                              {opt}
                            </span>
                          ))}
                          {piece.notes && (
                            <div className="opacity-85 line-clamp-2">{piece.notes}</div>
                          )}
                          {(studioMeta.assemblyGroupId ||
                            studioMeta.miterTimingFa ||
                            studioMeta.blankProvenance ||
                            studioMeta.surfaceSummaryText) && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {studioMeta.assemblyGroupId && (
                                <span
                                  data-testid={`station-piece-group-badge-${piece.id}`}
                                  className="rounded bg-indigo-500/12 border border-indigo-500/30 px-1.5 py-0.5 text-[10px] font-bold text-indigo-900 dark:text-indigo-200"
                                >
                                  گروه: {studioMeta.assemblyGroupId}
                                </span>
                              )}
                              {studioMeta.miterTimingFa && (
                                <span
                                  data-testid={`station-piece-timing-badge-${piece.id}`}
                                  className="rounded bg-amber-500/15 border border-amber-500/35 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200"
                                >
                                  {studioMeta.miterTimingFa}
                                </span>
                              )}
                              {studioMeta.blankProvenance && (
                                <span
                                  data-testid={`station-piece-blank-badge-${piece.id}`}
                                  className="rounded bg-slate-500/12 border border-slate-500/30 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-800 dark:text-slate-200"
                                >
                                  {studioMeta.blankProvenance}
                                </span>
                              )}
                              {studioMeta.surfaceSummaryText && (
                                <span
                                  data-testid={`station-piece-surface-badge-${piece.id}`}
                                  className="rounded bg-teal-500/12 border border-teal-500/30 px-1.5 py-0.5 text-[10px] font-semibold text-teal-900 dark:text-teal-200"
                                >
                                  {studioMeta.surfaceSummaryText}
                                </span>
                              )}
                            </div>
                          )}
                          {studioMeta.routeChain.length > 0 && (
                            <div
                              dir="ltr"
                              data-testid={`station-piece-route-strip-${piece.id}`}
                              className="font-mono text-[10px] text-muted-foreground pt-0.5 text-right"
                            >
                              {studioMeta.routeChain.join(" -> ")}
                            </div>
                          )}
                          {nextStation && (
                            <div className="pt-0.5">
                              <span className="rounded bg-[#007aff]/10 text-[#005ecb] dark:text-[#64b5ff] px-1.5 py-0.5 font-semibold">
                                بعدی: {nextStation}
                              </span>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* ۷. اقدامات سریع */}
                      <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
                        <div className="flex flex-col gap-1.5">
                          <button
                            type="button"
                            disabled={disabled}
                            data-testid={`station-quick-done-${piece.id}`}
                            onClick={() => {
                              setSelectedPieceId(piece.id);
                              onToggleDone(piece.id);
                            }}
                            className={cn(
                              "w-full rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors inline-flex items-center justify-center gap-1 disabled:opacity-50",
                              workState === "DONE"
                                ? "bg-emerald-700 text-white hover:bg-emerald-800"
                                : "bg-[#16a34a] text-white hover:bg-[#15803d]",
                            )}
                          >
                            <Check className="size-3.5" />
                            <span>{workState === "DONE" ? "لغو تکمیل" : "تکمیل"}</span>
                          </button>
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              disabled={disabled}
                              data-testid={`station-quick-defect-${piece.id}`}
                              onClick={() => {
                                setSelectedPieceId(piece.id);
                                onReportDefect(piece);
                              }}
                              className="rounded-lg border border-[#d70015]/40 bg-[#fff1f2] px-1.5 py-1 text-[10.5px] font-bold text-[#b91c1c] hover:bg-[#ffe4e6] inline-flex items-center justify-center gap-0.5 disabled:opacity-50 dark:bg-rose-950/50 dark:text-rose-200"
                            >
                              <AlertTriangle className="size-3" />
                              <span>ایراد</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPieceId(piece.id);
                                setVisualMode("drawing");
                              }}
                              className="rounded-lg border border-black/[0.12] bg-white px-1.5 py-1 text-[10.5px] font-bold text-foreground hover:bg-muted inline-flex items-center justify-center gap-0.5 dark:border-white/15 dark:bg-[#2c2c2e]"
                            >
                              <Eye className="size-3" />
                              <span>نقشه</span>
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
