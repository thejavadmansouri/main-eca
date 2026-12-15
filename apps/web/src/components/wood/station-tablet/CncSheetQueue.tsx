"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Cpu,
  Eye,
  HelpCircle,
  LayoutGrid,
  Ruler,
  ShieldAlert,
  ShieldCheck,
  Table2,
  Wrench,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from "lucide-react";
import { planSheets, stock } from "@/lib/wood-sheet-plan";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { DesignPartSnapshot } from "@/lib/design-library/types";
import {
  buildDetailedCncPieceInfo,
  buildOrderCncSummary,
  formatDefectReasonFa,
  getPieceWorkBadgeClasses,
  getPieceWorkLabelFa,
  resolvePieceWorkVisualState,
  type CncPieceInput,
  type PieceDefectInfo,
  type PieceWorkVisualState,
} from "./piece-work-state";
import { buildCncVisualBoards } from "./piece-board-layout";
import { InteractivePiecesBoardSvg, PieceTechnicalVisual } from "./PieceTechnicalVisual";

type Piece = CncPieceInput & {
  snapshot?: DesignPartSnapshot | null;
};

export function cncSheetQueue<T extends Piece>(pieces: T[]) {
  const groups = new Map<string, T[]>();
  const review: T[] = [];
  for (const piece of pieces) {
    const design = piece.snapshot;
    if (
      !design?.geometry?.primitives?.length ||
      !design.cncOps?.length ||
      !design.material?.code ||
      !design.material.grain ||
      !design.workFace ||
      design.installMeta?.continuousGrain ||
      !(Number(piece.thickness) > 0) ||
      !design.templateVersion ||
      design.readiness?.production !== "PRODUCTION_READY"
    ) {
      review.push(piece);
      continue;
    }
    const key = JSON.stringify([
      piece.width,
      piece.height,
      piece.thickness,
      piece.material,
      piece.notes,
      design.material,
      design.geometry,
      design.cncOps,
      design.workFace,
      design.templateCode,
      design.templateVersion,
      design.route,
      design.hardwareSpec,
    ]);
    const group = groups.get(key);
    if (group) group.push(piece);
    else groups.set(key, [piece]);
  }
  const sheets: (T & { x: number; y: number; l: number; w: number })[][] = [];
  for (const group of groups.values()) {
    const first = group[0]!;
    const plan = planSheets([
      {
        name: first.name,
        material: first.snapshot!.material.code,
        lengthMm: Number(first.height),
        widthMm: Number(first.width),
        thicknessMm: Number(first.thickness),
        count: group.length,
        grain: first.snapshot!.material.grain,
        continuousGrain: true,
      },
    ]);
    if (plan.errors.length) review.push(...group);
    else {
      for (const sheet of plan.sheets) {
        sheets.push(
          sheet.cuts.map((cut) => ({
            ...group[cut.pieceIndex - 1]!,
            x: cut.x,
            y: cut.y,
            l: cut.l,
            w: cut.w,
          })),
        );
      }
    }
  }
  return { sheets, review };
}

function getTableRowWorkClasses(state: PieceWorkVisualState, isSelected: boolean): string {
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

export function CncSheetQueue({
  pieces,
  completed,
  defective = {},
  inspect,
  onToggleDone,
  onReportDefect,
  disabled = false,
  cncPendingApprovalCount = 0,
  onOpenCncApproval,
  orderCode,
  orderTitle,
  customerName,
  totalOrderPieces,
  orderRoute,
}: {
  pieces: Piece[];
  completed: Record<string, { isCut?: boolean }>;
  defective?: Record<string, PieceDefectInfo>;
  inspect: (id: string) => void;
  onToggleDone?: (id: string) => void;
  onReportDefect?: (id: string) => void;
  disabled?: boolean;
  cncPendingApprovalCount?: number;
  onOpenCncApproval?: () => void;
  orderCode?: string;
  orderTitle?: string | null;
  customerName?: string | null;
  totalOrderPieces?: number;
  orderRoute?: string[];
}) {
  const { sheets, review } = React.useMemo(() => cncSheetQueue(pieces), [pieces]);

  const visualBoards = React.useMemo(
    () => buildCncVisualBoards(pieces, sheets, review),
    [pieces, sheets, review],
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

  // همگام‌سازی انتخاب فعال با تغییر لیست قطعات یا سفارش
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

  const orderSummary = React.useMemo(
    () =>
      buildOrderCncSummary(pieces, {
        completed,
        defective,
        totalOrderPieces,
        orderRoute,
      }),
    [pieces, completed, defective, totalOrderPieces, orderRoute],
  );

  const pieceDetails = React.useMemo(
    () =>
      pieces.map((piece, idx) => {
        const localDefect = defective[piece.id];
        const workState = resolvePieceWorkVisualState({
          stationCode: "CNC",
          isMarkedDone: Boolean(completed[piece.id]?.isCut),
          localDefect,
          status: piece.status,
          disposition: piece.disposition,
          defectReason: piece.defectReason,
          completedStations: piece.completedStations,
          isCut: piece.isCut,
          isEdged: piece.isEdged,
          isCncDone: piece.isCncDone,
          isAssembled: piece.isAssembled,
        });
        const info = buildDetailedCncPieceInfo(piece);
        const activeDefectReason = localDefect?.defectReason ?? piece.defectReason ?? null;
        const activeDefectNotes = localDefect?.defectNotes ?? piece.defectNotes ?? null;
        return {
          slotNumber: idx + 1,
          piece,
          workState,
          info,
          activeDefectReason,
          activeDefectNotes,
        };
      }),
    [pieces, completed, defective],
  );

  const workStateById = React.useMemo(() => {
    const map = new Map<string, PieceWorkVisualState>();
    for (const entry of pieceDetails) {
      map.set(entry.piece.id, entry.workState);
    }
    return map;
  }, [pieceDetails]);

  const detailById = React.useMemo(() => {
    const map = new Map<string, (typeof pieceDetails)[number]>();
    for (const entry of pieceDetails) {
      map.set(entry.piece.id, entry);
    }
    return map;
  }, [pieceDetails]);

  const activeBoard = visualBoards[Math.min(activeBoardIndex, Math.max(0, visualBoards.length - 1))];
  const selectedEntry =
    (selectedPieceId ? detailById.get(selectedPieceId) : undefined) ?? pieceDetails[0] ?? null;

  const filteredTableDetails = React.useMemo(() => {
    if (statusFilter === "ALL") return pieceDetails;
    return pieceDetails.filter((d) => d.workState === statusFilter);
  }, [pieceDetails, statusFilter]);

  const handleBoardPieceClick = (piece: Piece) => {
    setSelectedPieceId(piece.id);
    if (boardClickMode === "toggleDone" && onToggleDone && !disabled) {
      onToggleDone(piece.id);
    }
  };

  return (
    <div className="space-y-4" dir="rtl">
      {/* ───────── ۱. بنر خلاصه: چرا این سفارش وارد بخش سی‌ان‌سی شده است؟ ───────── */}
      <section
        data-testid="cnc-order-why-card"
        className="rounded-[16px] border border-violet-500/30 bg-violet-500/[0.05] p-4 space-y-3 dark:border-violet-400/30 dark:bg-violet-950/25"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-violet-600/15 text-violet-700 dark:text-violet-300">
              <Cpu className="size-5" />
            </span>
            <div className="space-y-0.5 min-w-0">
              <h3 className="text-[14px] font-bold text-[#1d1d1f] dark:text-white flex flex-wrap items-center gap-2">
                <span>چرا این سفارش در ایستگاه سی‌ان‌سی (CNC) است؟</span>
                {orderCode && (
                  <span className="rounded-[8px] bg-violet-600/15 px-2 py-0.5 font-mono text-[11.5px] font-bold text-violet-800 dark:text-violet-200">
                    {orderCode}
                  </span>
                )}
              </h3>
              <p className="text-[12.5px] text-[#4b5563] dark:text-[#d1d5db] leading-relaxed">
                از مجموع{" "}
                <strong className="text-[#1d1d1f] dark:text-white">
                  {toFa(orderSummary.totalOrderPieces)} قطعه
                </strong>{" "}
                این سفارش
                {orderTitle ? ` (${orderTitle})` : ""}
                {customerName ? ` · مشتری: ${customerName}` : ""}، تعداد{" "}
                <strong className="text-violet-700 dark:text-violet-300">
                  {toFa(orderSummary.cncPiecesCount)} قطعه
                </strong>{" "}
                نیازمند عملیات ماشین‌کاری CNC است
                {orderSummary.totalOpsCount > 0
                  ? ` (در مجموع ${toFa(orderSummary.totalOpsCount)} عملیات CNC ثبت‌شده)`
                  : ""}
                .
              </p>
            </div>
          </div>

          {cncPendingApprovalCount > 0 && onOpenCncApproval ? (
            <button
              type="button"
              onClick={onOpenCncApproval}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-violet-400 bg-violet-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-violet-700 shadow-xs shrink-0"
            >
              <Wrench className="size-3.5" />
              باز کردن تأیید فنی CNC ({toFa(cncPendingApprovalCount)})
            </button>
          ) : null}
        </div>

        {/* دلایل تجمیعی ورود سفارش به سی‌ان‌سی */}
        {orderSummary.aggregatedReasons.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11.5px] font-semibold text-violet-900/80 dark:text-violet-200/90 flex items-center gap-1.5">
              <HelpCircle className="size-3.5" />
              <span>دلایل اصلی ارجاع این سفارش به سی‌ان‌سی:</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {orderSummary.aggregatedReasons.map((reason) => (
                <span
                  key={reason}
                  className="inline-flex items-center rounded-[8px] border border-violet-500/25 bg-white/90 px-2.5 py-1 text-[12px] font-medium text-violet-950 dark:border-violet-400/25 dark:bg-[#1c1c1e] dark:text-violet-100"
                >
                  {reason}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* جایگاه در مسیر تولید + راهنمای ۳ رنگ وضعیت قطعات */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-violet-500/15 pt-2.5 text-[12px]">
          <div className="flex flex-wrap items-center gap-1.5 text-[#4b5563] dark:text-[#cbd5e1]">
            <span className="font-semibold">مسیر این مرحله:</span>
            {orderSummary.previousStationFa ? (
              <>
                <span className="rounded bg-white/80 px-2 py-0.5 border border-black/[0.08] dark:bg-white/10 dark:border-white/15">
                  ورودی از: {orderSummary.previousStationFa}
                </span>
                <ArrowLeft className="size-3.5 text-violet-600" />
              </>
            ) : null}
            <span className="rounded bg-violet-600 px-2 py-0.5 font-bold text-white">
              سی‌ان‌سی (CNC)
            </span>
            {orderSummary.nextStationFa ? (
              <>
                <ArrowLeft className="size-3.5 text-violet-600" />
                <span className="rounded bg-white/80 px-2 py-0.5 border border-black/[0.08] dark:bg-white/10 dark:border-white/15">
                  مقصد بعدی: {orderSummary.nextStationFa}
                </span>
              </>
            ) : null}
          </div>

          <div
            data-testid="cnc-status-legend"
            className="flex flex-wrap items-center gap-2 text-[11.5px] font-semibold"
          >
            <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-black/[0.15] bg-white px-2.5 py-1 text-[#1d1d1f] dark:border-white/20 dark:bg-[#1c1c1e] dark:text-white">
              <span className="size-2.5 rounded-full border border-black/30 bg-white" />
              بدون کار: {toFa(orderSummary.untouchedCount)}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#16a34a]/50 bg-[#ecfdf3] px-2.5 py-1 text-[#14532d] dark:border-emerald-500/50 dark:bg-emerald-950/60 dark:text-emerald-200">
              <span className="size-2.5 rounded-full bg-[#16a34a]" />
              انجام شد: {toFa(orderSummary.doneCount)}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#d70015]/50 bg-[#fff1f2] px-2.5 py-1 text-[#881337] dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-200">
              <span className="size-2.5 rounded-full bg-[#d70015]" />
              دارای ایراد: {toFa(orderSummary.defectCount)}
            </span>
          </div>
        </div>
      </section>

      {pieceDetails.length === 0 ? (
        <div className="rounded-[14px] border border-dashed border-black/[0.14] bg-white p-6 text-center text-sm text-muted-foreground dark:border-white/15 dark:bg-[#1c1c1e]">
          قطعه‌ای از این سفارش برای عملیات سی‌ان‌سی ثبت نشده است.
        </div>
      ) : (
        <>
          {/* ───────── ۲. نمایش بصری مثل قسمت برش (نقشه SVG چیدمان + عکس و نقشه فنی قطعه + ستون کناری) ───────── */}
          <section
            data-testid="cnc-visual-stage"
            className="space-y-3 rounded-[16px] border border-black/[0.08] bg-card p-3.5 sm:p-4 dark:border-white/[0.12]"
          >
            {/* تب‌های ورق‌ها / میزهای CNC (شبیه تب‌های ورق در قسمت برش) */}
            {visualBoards.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
                {visualBoards.map((board, idx) => {
                  const isActive = idx === activeBoardIndex;
                  const doneInBoard = board.items.filter(
                    (it) => workStateById.get(it.piece.id) === "DONE",
                  ).length;
                  const defectInBoard = board.items.filter(
                    (it) => workStateById.get(it.piece.id) === "DEFECT",
                  ).length;
                  const isBoardDone =
                    board.items.length > 0 &&
                    doneInBoard === board.items.length &&
                    defectInBoard === 0;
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
                        "min-w-[165px] p-2.5 rounded-2xl border text-right transition-all shrink-0",
                        isActive
                          ? "bg-violet-600/10 border-violet-600 text-violet-800 dark:text-violet-200 ring-2 ring-violet-500/20"
                          : isBoardDone
                            ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                            : "bg-background border-border/70 hover:bg-muted/50 text-muted-foreground",
                      )}
                    >
                      <div className="flex items-center justify-between text-xs font-black">
                        <span className="truncate max-w-[110px]">{board.title}</span>
                        <span className="font-mono text-[11px]">
                          {toFa(doneInBoard)}/{toFa(board.items.length)}
                        </span>
                      </div>
                      <div className="text-[10.5px] opacity-80 truncate mt-0.5">
                        {board.subtitle}
                      </div>
                      <div className="w-full h-1 bg-muted rounded-full mt-2 overflow-hidden">
                        <div
                          className={cn(
                            "h-full transition-all duration-300",
                            defectInBoard > 0
                              ? "bg-rose-500"
                              : isBoardDone
                                ? "bg-emerald-500"
                                : "bg-violet-600",
                          )}
                          style={{
                            width: `${(doneInBoard / Math.max(1, board.items.length)) * 100}%`,
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* نوار ابزار نقشه و عکس */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-border/70 bg-muted/40 px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {/* سوییچ نمای کل قطعات (مثل برش) vs نقشه فنی قطعه انتخابی */}
                <div className="inline-flex items-center rounded-xl border border-border/70 bg-card p-1">
                  <button
                    type="button"
                    onClick={() => setVisualMode("board")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-bold transition-all",
                      visualMode === "board"
                        ? "bg-violet-600 text-white shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <LayoutGrid className="size-3.5" />
                    <span>نقشه کل قطعات (مثل برش)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisualMode("drawing")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-bold transition-all",
                      visualMode === "drawing"
                        ? "bg-violet-600 text-white shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Ruler className="size-3.5" />
                    <span>عکس و نقشه فنی قطعه</span>
                  </button>
                </div>

                {activeBoard && visualMode === "board" && (
                  <span className="rounded-lg border border-black/[0.08] bg-card px-2 py-1 text-[11px] font-semibold text-muted-foreground">
                    {activeBoard.kind === "NESTED_SHEET"
                      ? `چیدمان ورق هم‌شکل (${stock.length}×${stock.width} mm)`
                      : `${activeBoard.title} · ${toFa(activeBoard.items.length)} قطعه`}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* حالت لمس روی نقشه */}
                {visualMode === "board" && onToggleDone && (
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
                      لمس = انتخاب قطعه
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
                )}

                {/* کنترل زوم مثل قسمت برش */}
                {visualMode === "board" && (
                  <div className="flex items-center border border-border/70 rounded-xl overflow-hidden bg-card">
                    <button
                      type="button"
                      aria-label="کوچک‌نمایی نقشه CNC"
                      onClick={() =>
                        setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))
                      }
                      className="px-2 py-1 hover:bg-muted font-bold"
                    >
                      <ZoomOut className="size-3.5" />
                    </button>
                    <span className="px-2 py-1 text-[11px] font-mono">
                      {Math.round(zoom * 100)}%
                    </span>
                    <button
                      type="button"
                      aria-label="بزرگ‌نمایی نقشه CNC"
                      onClick={() =>
                        setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))
                      }
                      className="px-2 py-1 hover:bg-muted font-bold"
                    >
                      <ZoomIn className="size-3.5" />
                    </button>
                    {zoom !== 1 && (
                      <button
                        type="button"
                        aria-label="بازنشانی زوم نقشه CNC"
                        onClick={() => setZoom(1)}
                        className="px-2 py-1 hover:bg-muted border-r border-border/60"
                      >
                        <RotateCcw className="size-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* گرید ۲ ستونه مثل قسمت برش: ۸ ستون نقشه/عکس + ۴ ستون پیش‌نمایش و لیست سریع */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* ستون اصلی نقشه / عکس (۸ ستون) */}
              <div className="lg:col-span-8 space-y-2">
                {visualMode === "board" && activeBoard ? (
                  <>
                    <InteractivePiecesBoardSvg
                      board={activeBoard}
                      workStateById={workStateById}
                      selectedPieceId={selectedEntry?.piece.id ?? null}
                      hoveredPieceId={hoveredPieceId}
                      onHoverPiece={setHoveredPieceId}
                      onClickPiece={handleBoardPieceClick}
                      zoom={zoom}
                      stationMode="CNC"
                      dataTestId="cnc-board-svg"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <span className="inline-block h-1.5 w-4 rounded bg-[#f97316]" />
                          نوار PVC
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="inline-block h-1.5 w-4 rounded border border-dashed border-[#d97706]" />
                          شیار / ابزار CNC
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="inline-block size-2.5 rounded-full border-2 border-[#dc2626]" />
                          سوراخ / کاسه لولا
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="inline-block h-1.5 w-4 rounded bg-[#7c3aed]" />
                          فارسی ۴۵°
                        </span>
                      </div>
                      <span>
                        شماره دایره روی هر قطعه (#۱، #۲، ...) دقیقاً مطابق ردیف جدول پایین است.
                      </span>
                    </div>
                  </>
                ) : selectedEntry ? (
                  <PieceTechnicalVisual
                    piece={selectedEntry.piece}
                    workState={selectedEntry.workState}
                    stationMode="CNC"
                    defectReason={selectedEntry.activeDefectReason}
                    defectNotes={selectedEntry.activeDefectNotes}
                    zoom={drawingZoom}
                    onZoomChange={setDrawingZoom}
                  />
                ) : null}
              </div>

              {/* ستون کناری (۴ ستون مثل قسمت برش): کارت پیش‌نمایش قطعه انتخابی + فهرست سریع قطعات */}
              <div className="lg:col-span-4 space-y-3">
                {/* پیش‌نمایش فوری قطعه انتخاب‌شده + دکمه‌های سریع */}
                {selectedEntry && (
                  <div className="space-y-2">
                    {visualMode === "board" && (
                      <PieceTechnicalVisual
                        piece={selectedEntry.piece}
                        workState={selectedEntry.workState}
                        stationMode="CNC"
                        defectReason={selectedEntry.activeDefectReason}
                        defectNotes={selectedEntry.activeDefectNotes}
                        compact
                      />
                    )}

                    <div className="rounded-2xl border border-black/[0.08] bg-muted/35 p-2.5 space-y-2 dark:border-white/[0.1]">
                      <div className="text-[11px] font-bold text-violet-800 dark:text-violet-200 flex items-center gap-1">
                        <Cpu className="size-3.5 shrink-0" />
                        <span>خلاصه علت CNC قطعه #{toFa(selectedEntry.slotNumber)}:</span>
                      </div>
                      <p className="text-[11.5px] leading-snug text-foreground">
                        {selectedEntry.info.whyInCnc.slice(0, 2).join(" · ")}
                      </p>

                      <div className="grid grid-cols-3 gap-1.5 pt-1">
                        {onToggleDone && (
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onToggleDone(selectedEntry.piece.id)}
                            className={cn(
                              "min-h-[36px] rounded-xl px-2 py-1.5 text-[11px] font-bold transition-colors inline-flex items-center justify-center gap-1 disabled:opacity-50",
                              selectedEntry.workState === "DONE"
                                ? "bg-emerald-700 text-white hover:bg-emerald-800"
                                : "bg-[#16a34a] text-white hover:bg-[#15803d]",
                            )}
                          >
                            <Check className="size-3.5" />
                            <span>
                              {selectedEntry.workState === "DONE" ? "لغو سبز" : "تکمیل (سبز)"}
                            </span>
                          </button>
                        )}
                        {onReportDefect && (
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onReportDefect(selectedEntry.piece.id)}
                            className="min-h-[36px] rounded-xl border border-[#d70015]/40 bg-[#fff1f2] px-2 py-1.5 text-[11px] font-bold text-[#b91c1c] hover:bg-[#ffe4e6] inline-flex items-center justify-center gap-1 disabled:opacity-50 dark:bg-rose-950/50 dark:text-rose-200"
                          >
                            <AlertTriangle className="size-3.5" />
                            <span>ایراد (قرمز)</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => inspect(selectedEntry.piece.id)}
                          className="min-h-[36px] rounded-xl border border-black/[0.12] bg-white px-2 py-1.5 text-[11px] font-bold text-foreground hover:bg-muted inline-flex items-center justify-center gap-1 dark:border-white/15 dark:bg-[#2c2c2e]"
                        >
                          <Eye className="size-3.5" />
                          <span>جزئیات</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* لیست سریع قطعات این میز (مثل لیست قطعات کنار نقشه برش) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11.5px] font-bold text-muted-foreground border-b border-border/60 pb-1">
                    <span>
                      قطعات CNC ({toFa(activeBoard ? activeBoard.items.length : pieceDetails.length)})
                    </span>
                    <span className="text-[10.5px] font-normal">کلیک = نمایش روی نقشه</span>
                  </div>
                  <div
                    role="listbox"
                    aria-label="فهرست سریع قطعات سی‌ان‌سی"
                    className="space-y-1.5 max-h-[260px] overflow-y-auto pl-1"
                  >
                    {(activeBoard
                      ? activeBoard.items.map((it) => detailById.get(it.piece.id)!).filter(Boolean)
                      : pieceDetails
                    ).map((entry) => {
                      const isSel = selectedEntry?.piece.id === entry.piece.id;
                      const st = entry.workState;
                      return (
                        <div
                          key={entry.piece.id}
                          role="option"
                          aria-selected={isSel}
                          onClick={() => setSelectedPieceId(entry.piece.id)}
                          onMouseEnter={() => setHoveredPieceId(entry.piece.id)}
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
                                {toFa(entry.slotNumber)}
                              </span>
                              <span className="truncate">{entry.piece.name}</span>
                            </div>
                            <div
                              dir="ltr"
                              className="font-mono text-[10.5px] opacity-75 text-right truncate"
                            >
                              {entry.piece.width ?? "؟"}×{entry.piece.height ?? "؟"}×
                              {entry.piece.thickness ?? "؟"} mm · {entry.piece.barcode}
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
                    })}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ───────── ۳. جدول کامل و واضح تمام قطعات سی‌ان‌سی (همه اطلاعات یک‌جا) ───────── */}
          <section
            data-testid="cnc-pieces-table-section"
            className="space-y-2.5 rounded-[16px] border border-black/[0.08] bg-card p-3.5 sm:p-4 dark:border-white/[0.12]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <Table2 className="size-4.5 text-violet-600" />
                <h3 className="text-[14px] font-bold text-[#1d1d1f] dark:text-white">
                  جدول کامل قطعات و عملیات سی‌ان‌سی ({toFa(filteredTableDetails.length)} از{" "}
                  {toFa(pieceDetails.length)} قطعه)
                </h3>
              </div>

              {/* فیلتر وضعیت ۳ رنگ روی جدول */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                <button
                  type="button"
                  onClick={() => setStatusFilter("ALL")}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 font-bold transition-colors",
                    statusFilter === "ALL"
                      ? "border-violet-600 bg-violet-600 text-white"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  همه ({toFa(pieceDetails.length)})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter("UNTOUCHED")}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 font-bold transition-colors",
                    statusFilter === "UNTOUCHED"
                      ? "border-slate-700 bg-slate-800 text-white"
                      : "border-black/[0.15] bg-white text-[#1d1d1f] hover:bg-muted dark:bg-[#1c1c1e] dark:text-white",
                  )}
                >
                  سفید ({toFa(orderSummary.untouchedCount)})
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
                  سبز ({toFa(orderSummary.doneCount)})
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
                  قرمز ({toFa(orderSummary.defectCount)})
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-black/[0.1] dark:border-white/[0.14]">
              <table
                data-testid="cnc-pieces-table"
                className="w-full min-w-[980px] border-collapse text-right text-[12px]"
              >
                <thead>
                  <tr className="bg-muted/70 text-[11.5px] font-bold text-muted-foreground border-b border-black/[0.1] dark:border-white/[0.12]">
                    <th className="py-2.5 px-3 w-[110px]">ردیف و وضعیت</th>
                    <th className="py-2.5 px-3 min-w-[170px]">قطعه، بارکد و طرح</th>
                    <th className="py-2.5 px-3 min-w-[130px]">ابعاد (mm) و رگه</th>
                    <th className="py-2.5 px-3 min-w-[155px]">متریال، رنگ و نوار PVC</th>
                    <th className="py-2.5 px-3 min-w-[210px]">علت ورود به CNC (چرا اینجاست؟)</th>
                    <th className="py-2.5 px-3 min-w-[235px]">
                      عملیات CNC (سطح، عمق، ابزار، دستگاه)
                    </th>
                    <th className="py-2.5 px-3 min-w-[125px]">مسیر تولید</th>
                    <th className="py-2.5 px-3 w-[155px] text-center">اقدامات سریع</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTableDetails.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-muted-foreground">
                        قطعه‌ای با این فیلتر وضعیت وجود ندارد.
                      </td>
                    </tr>
                  ) : (
                    filteredTableDetails.map(
                      ({
                        slotNumber,
                        piece,
                        workState,
                        info,
                        activeDefectReason,
                        activeDefectNotes,
                      }) => {
                        const isSelected = selectedEntry?.piece.id === piece.id;
                        return (
                          <tr
                            key={piece.id}
                            data-testid={`cnc-piece-card-${piece.id}`}
                            data-piece-work-state={workState}
                            onClick={() => {
                              setSelectedPieceId(piece.id);
                              inspect(piece.id);
                            }}
                            onMouseEnter={() => setHoveredPieceId(piece.id)}
                            onMouseLeave={() => setHoveredPieceId(null)}
                            className={cn(
                              "cursor-pointer transition-colors align-top",
                              getTableRowWorkClasses(workState, isSelected),
                            )}
                          >
                            {/* ۱. ردیف و وضعیت رنگی */}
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
                                    {workState === "DEFECT" && (
                                      <AlertTriangle className="size-3" />
                                    )}
                                    <span>{getPieceWorkLabelFa(workState)}</span>
                                  </span>
                                </div>
                                {workState === "DEFECT" && (
                                  <div className="rounded-md bg-[#d70015]/12 px-1.5 py-1 text-[10.5px] font-semibold text-[#9f1239] dark:text-rose-200 leading-snug">
                                    {formatDefectReasonFa(activeDefectReason)}
                                    {activeDefectNotes ? ` — ${activeDefectNotes}` : ""}
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* ۲. نام قطعه، بارکد، نقش، طرح و تأیید فنی */}
                            <td className="py-3 px-3">
                              <div className="space-y-1">
                                <div className="font-bold text-[13px] leading-snug">
                                  {piece.name}
                                  {piece.pieceIndex ? (
                                    <span className="text-[11px] opacity-75 font-normal">
                                      {" "}
                                      · نسخه {toFa(piece.pieceIndex)}
                                    </span>
                                  ) : null}
                                </div>
                                <div
                                  dir="ltr"
                                  className="font-mono text-[11px] font-semibold opacity-80 text-right"
                                >
                                  {piece.barcode}
                                </div>
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  {info.templateLabel && (
                                    <span className="rounded bg-black/[0.06] dark:bg-white/10 px-1.5 py-0.5 font-mono text-[10.5px] font-bold">
                                      {info.templateLabel}
                                    </span>
                                  )}
                                  {info.partRoleFa && (
                                    <span className="rounded bg-black/[0.05] dark:bg-white/10 px-1.5 py-0.5 text-[10.5px]">
                                      {info.partRoleFa}
                                    </span>
                                  )}
                                  <span
                                    className={cn(
                                      "inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold border",
                                      info.readinessStatus === "READY"
                                        ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                                        : info.readinessStatus === "BLOCKED"
                                          ? "border-rose-500/40 bg-rose-500/15 text-rose-800 dark:text-rose-200"
                                          : "border-violet-500/35 bg-violet-500/10 text-violet-800 dark:text-violet-200",
                                    )}
                                  >
                                    {info.readinessStatus === "READY" ? (
                                      <ShieldCheck className="size-3" />
                                    ) : (
                                      <ShieldAlert className="size-3" />
                                    )}
                                    <span>{info.readinessLabelFa}</span>
                                  </span>
                                </div>
                              </div>
                            </td>

                            {/* ۳. ابعاد دقیق و جهت رگه */}
                            <td className="py-3 px-3">
                              <div className="space-y-1">
                                <div
                                  dir="ltr"
                                  className="font-mono font-bold text-[12.5px] text-right tabular-nums"
                                >
                                  {piece.width ?? "؟"} × {piece.height ?? "؟"} ×{" "}
                                  {piece.thickness ?? "؟"}
                                </div>
                                <div className="text-[11px] opacity-80">{info.grainFa}</div>
                                <div className="text-[10.5px] opacity-70">{info.rotationFa}</div>
                              </div>
                            </td>

                            {/* ۴. متریال، رنگ RAL و نوار PVC */}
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
                                    پوشش: {piece.doorSpec.finishBadge}
                                  </div>
                                )}
                                {info.edgeLabels.length > 0 ? (
                                  <div className="rounded bg-orange-500/12 text-orange-900 dark:text-orange-200 px-1.5 py-0.5 text-[10.5px] font-medium">
                                    نوار: {info.edgeLabels.join(" · ")}
                                  </div>
                                ) : (
                                  <div className="text-[10.5px] opacity-60">بدون نوار PVC</div>
                                )}
                              </div>
                            </td>

                            {/* ۵. علت ورود این قطعه به سی‌ان‌سی */}
                            <td className="py-3 px-3">
                              <ul
                                data-testid={`cnc-piece-why-${piece.id}`}
                                className="space-y-1 text-[11.5px] leading-snug"
                              >
                                {info.whyInCnc.map((reason, rIdx) => (
                                  <li key={rIdx} className="flex items-start gap-1.5">
                                    <span className="mt-1.5 size-1.5 rounded-full bg-violet-600 shrink-0" />
                                    <span>{reason}</span>
                                  </li>
                                ))}
                              </ul>
                            </td>

                            {/* ۶. عملیات دقیق CNC (سطح، عمق، ابزار، پاس، دستگاه) */}
                            <td className="py-3 px-3">
                              <div className="space-y-1.5">
                                <div className="inline-flex items-center gap-1 rounded bg-violet-600/10 px-2 py-0.5 text-[10.5px] font-bold text-violet-900 dark:text-violet-200">
                                  <span>سطح کار: {info.workFaceFa}</span>
                                </div>
                                {info.ops.length > 0 ? (
                                  <div className="space-y-1">
                                    {info.ops.map((op) => (
                                      <div
                                        key={op.id}
                                        className="rounded-lg border border-black/[0.08] bg-white/85 px-2 py-1 text-[11px] leading-snug dark:border-white/10 dark:bg-black/25"
                                      >
                                        <div className="font-bold">
                                          {op.label}{" "}
                                          <span className="opacity-70 font-normal">
                                            ({op.typeFa})
                                          </span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] opacity-85 mt-0.5">
                                          <span>سطح: {op.faceFa}</span>
                                          <span>·</span>
                                          <span className="font-mono font-bold">
                                            عمق: {op.depthText}
                                          </span>
                                          <span>·</span>
                                          <span className="font-semibold">
                                            ابزار: {op.toolText}
                                          </span>
                                          {op.passesText && (
                                            <>
                                              <span>·</span>
                                              <span>{op.passesText}</span>
                                            </>
                                          )}
                                          {op.machineProfile && (
                                            <>
                                              <span>·</span>
                                              <span className="font-mono font-semibold">
                                                {op.machineProfile}
                                              </span>
                                            </>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="text-[11px] opacity-75">
                                    عملیات CNC مطابق نقشه و دلایل ستون قبل
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* ۷. مسیر تولید قطعه */}
                            <td className="py-3 px-3">
                              <div className="space-y-1 text-[11px]">
                                {info.previousStationFa && (
                                  <div className="opacity-75">از: {info.previousStationFa}</div>
                                )}
                                <div className="font-bold text-violet-700 dark:text-violet-300">
                                  فعلی: سی‌ان‌سی
                                </div>
                                {info.nextStationFa && (
                                  <div className="rounded bg-[#007aff]/10 text-[#005ecb] dark:text-[#64b5ff] px-1.5 py-0.5 font-semibold inline-block">
                                    بعدی: {info.nextStationFa}
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* ۸. اقدامات سریع */}
                            <td
                              className="py-3 px-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex flex-col gap-1.5">
                                {onToggleDone && (
                                  <button
                                    type="button"
                                    disabled={disabled}
                                    data-testid={`cnc-quick-done-${piece.id}`}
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
                                )}
                                <div className="grid grid-cols-2 gap-1">
                                  {onReportDefect && (
                                    <button
                                      type="button"
                                      disabled={disabled}
                                      data-testid={`cnc-quick-defect-${piece.id}`}
                                      onClick={() => {
                                        setSelectedPieceId(piece.id);
                                        onReportDefect(piece.id);
                                      }}
                                      className="rounded-lg border border-[#d70015]/40 bg-[#fff1f2] px-1.5 py-1 text-[10.5px] font-bold text-[#b91c1c] hover:bg-[#ffe4e6] inline-flex items-center justify-center gap-0.5 disabled:opacity-50 dark:bg-rose-950/50 dark:text-rose-200"
                                    >
                                      <AlertTriangle className="size-3" />
                                      <span>ایراد</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedPieceId(piece.id);
                                      setVisualMode("drawing");
                                    }}
                                    className={cn(
                                      "rounded-lg border border-black/[0.12] bg-white px-1.5 py-1 text-[10.5px] font-bold text-foreground hover:bg-muted inline-flex items-center justify-center gap-0.5 dark:border-white/15 dark:bg-[#2c2c2e]",
                                      !onReportDefect && "col-span-2",
                                    )}
                                  >
                                    <Eye className="size-3" />
                                    <span>نقشه</span>
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        );
                      },
                    )
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
