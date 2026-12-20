"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Cpu,
  Grid3X3,
  Layers,
  Magnet,
  Maximize2,
  Minus,
  PenTool,
  Plus,
  RotateCcw,
  RotateCw,
  Ruler,
  Scissors,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  INITIAL_STUDIO_ROWS,
  NESTING_SHEETS,
  STUDIO_PROJECT_META,
  computeRowAreaSqm,
  toFaDigits,
  type EdgeBandSides,
  type NestingPlacedPart,
  type StudioParametricRow,
  type StudioRowKind,
} from "../../_data/bakeoff-data";

type StudioTab = "design" | "nesting";
type LayoutRatio = "fast_entry" | "balanced" | "large_canvas";

interface ToastState {
  id: number;
  title: string;
  detail?: string;
}

const LAYOUT_OPTIONS: Array<{ id: LayoutRatio; label: string }> = [
  { id: "fast_entry", label: "ورود سریع" },
  { id: "balanced", label: "متعادل CAD" },
  { id: "large_canvas", label: "بوم بزرگ" },
];

const EDGE_LABELS: Array<{ key: keyof EdgeBandSides; labelFa: string; shortFa: string }> = [
  { key: "L1", labelFa: "طول ۱ (راست)", shortFa: "L1" },
  { key: "L2", labelFa: "طول ۲ (چپ)", shortFa: "L2" },
  { key: "W1", labelFa: "عرض ۱ (بالا)", shortFa: "W1" },
  { key: "W2", labelFa: "عرض ۲ (پایین)", shortFa: "W2" },
];

const NEST_TONE_STYLES: Record<
  NestingPlacedPart["tone"],
  { fill: string; stroke: string; badge: string; text: string }
> = {
  sky: {
    fill: "rgba(56, 178, 172, 0.16)",
    stroke: "#0D9488",
    badge: "bg-teal-500/12 text-teal-800 dark:text-teal-200 ring-teal-500/25",
    text: "#0F766E",
  },
  amber: {
    fill: "rgba(245, 158, 11, 0.16)",
    stroke: "#D97706",
    badge: "bg-amber-500/12 text-amber-800 dark:text-amber-200 ring-amber-500/25",
    text: "#B45309",
  },
  emerald: {
    fill: "rgba(16, 185, 129, 0.16)",
    stroke: "#059669",
    badge: "bg-emerald-500/12 text-emerald-800 dark:text-emerald-200 ring-emerald-500/25",
    text: "#047857",
  },
  violet: {
    fill: "rgba(139, 92, 246, 0.15)",
    stroke: "#7C3AED",
    badge: "bg-violet-500/12 text-violet-800 dark:text-violet-200 ring-violet-500/25",
    text: "#6D28D9",
  },
};

function clampNumber(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function edgeStrokeProps(mm: number) {
  if (mm >= 2) {
    return { stroke: "#38B2AC", strokeWidth: 4.5, strokeDasharray: undefined, opacity: 1 };
  }
  if (mm === 1) {
    return { stroke: "#0EA5E9", strokeWidth: 2.5, strokeDasharray: undefined, opacity: 0.9 };
  }
  return { stroke: "#A1A1AA", strokeWidth: 1.2, strokeDasharray: "5 4", opacity: 0.6 };
}

export function EmilDesignStudio() {
  const [activeTab, setActiveTab] = useState<StudioTab>("design");
  const [layoutRatio, setLayoutRatio] = useState<LayoutRatio>("balanced");
  const [rows, setRows] = useState<StudioParametricRow[]>(() => INITIAL_STUDIO_ROWS);
  const [selectedRowId, setSelectedRowId] = useState<string>(
    INITIAL_STUDIO_ROWS[2]?.rowId ?? INITIAL_STUDIO_ROWS[0]?.rowId ?? ""
  );
  const [showGrid, setShowGrid] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [editCount, setEditCount] = useState(0);

  // Nesting view state
  const [selectedSheetId, setSelectedSheetId] = useState<string>(
    NESTING_SHEETS[0]?.sheetId ?? ""
  );
  const [selectedNestPartId, setSelectedNestPartId] = useState<string | null>(
    NESTING_SHEETS[0]?.parts[0]?.partId ?? null
  );

  // Toast feedback & row sequence
  const [toast, setToast] = useState<ToastState | null>(null);
  const [toastHovered, setToastHovered] = useState(false);
  const [nextSeq, setNextSeq] = useState(1);

  const notify = (title: string, detail?: string) => {
    setToast((prev) => ({ id: (prev?.id ?? 0) + 1, title, detail }));
  };

  useEffect(() => {
    if (!toast || toastHovered) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast, toastHovered]);

  const selectedRow = useMemo(() => {
    return rows.find((r) => r.rowId === selectedRowId) ?? rows[0] ?? null;
  }, [rows, selectedRowId]);

  const totals = useMemo(() => {
    let totalPieces = 0;
    let totalSqm = 0;
    let cncRows = 0;
    let warningCount = 0;
    for (const row of rows) {
      totalPieces += row.qty;
      totalSqm += computeRowAreaSqm(row);
      if (row.cncRequired) cncRows += 1;
      if (row.warningFa) warningCount += 1;
    }
    return {
      totalPieces,
      totalSqm: Number(totalSqm.toFixed(2)),
      cncRows,
      warningCount,
    };
  }, [rows]);

  const updateSelectedRow = (updater: (prev: StudioParametricRow) => StudioParametricRow) => {
    if (!selectedRow) return;
    setRows((prev) =>
      prev.map((row) => (row.rowId === selectedRow.rowId ? updater(row) : row))
    );
    setEditCount((c) => c + 1);
  };

  const stepSize = snapEnabled ? 5 : 1;

  const handleDimensionChange = (
    field: "heightMm" | "widthMm" | "thicknessMm" | "qty",
    rawValue: number
  ) => {
    if (!selectedRow) return;
    const limits: Record<typeof field, [number, number]> = {
      heightMm: [120, 2800],
      widthMm: [80, 1220],
      thicknessMm: [3, 50],
      qty: [1, 200],
    };
    const [min, max] = limits[field];
    let nextVal = clampNumber(Math.round(rawValue), min, max);
    if (snapEnabled && (field === "heightMm" || field === "widthMm")) {
      nextVal = clampNumber(Math.round(nextVal / 5) * 5, min, max);
    }
    updateSelectedRow((row) => ({ ...row, [field]: nextVal }));
  };

  const handleEdgeChange = (side: keyof EdgeBandSides, value: number) => {
    updateSelectedRow((row) => ({
      ...row,
      edges: {
        ...row.edges,
        [side]: value,
      },
    }));
  };

  const handleApplyAllEdges = (value: number) => {
    updateSelectedRow((row) => ({
      ...row,
      edges: { L1: value, L2: value, W1: value, W2: value },
    }));
    notify(value === 0 ? "نوار لبه ۴ طرف حذف شد" : `نوار لبه ${toFaDigits(value)} میل روی ۴ طرف اعمال شد`);
  };

  const handleAddRow = () => {
    const seq = nextSeq;
    setNextSeq((s) => s + 1);
    const nextOrder = rows.length + 1;
    const presets: Array<{
      kind: StudioRowKind;
      kindLabelFa: string;
      titleFa: string;
      codePrefix: string;
      h: number;
      w: number;
      cnc: boolean;
    }> = [
      {
        kind: "door_frame",
        kindLabelFa: "درب قاب‌دار",
        titleFa: "درب قاب‌دار جدید",
        codePrefix: "DRF",
        h: 720,
        w: 450,
        cnc: true,
      },
      {
        kind: "col_stave",
        kindLabelFa: "ستون شیاردار",
        titleFa: "ستون شیاردار جدید",
        codePrefix: "STV",
        h: 2200,
        w: 380,
        cnc: true,
      },
      {
        kind: "coffeebar_glass",
        kindLabelFa: "نما شیشه‌خور",
        titleFa: "قاب شیشه‌خور جدید",
        codePrefix: "CFB",
        h: 820,
        w: 560,
        cnc: true,
      },
    ];
    const preset = presets[(seq - 1) % presets.length];
    const newRow: StudioParametricRow = {
      rowId: `row-custom-${seq}`,
      rowOrder: nextOrder,
      code: `${preset.codePrefix}-${String(10 + seq)}`,
      titleFa: preset.titleFa,
      kind: preset.kind,
      kindLabelFa: preset.kindLabelFa,
      heightMm: preset.h,
      widthMm: preset.w,
      thicknessMm: 18,
      qty: 2,
      edges: { L1: 2, L2: 2, W1: 2, W2: 2 },
      coatingFa: "پلی‌اورتان مات",
      cncRequired: preset.cnc,
      stavesCount: preset.kind === "col_stave" ? 5 : undefined,
      frameWidthMm:
        preset.kind === "door_frame" || preset.kind === "coffeebar_glass" ? 55 : undefined,
    };
    setRows((prev) => [...prev, newRow]);
    setSelectedRowId(newRow.rowId);
    setEditCount((c) => c + 1);
    notify(`ردیف ${newRow.code} اضافه شد`, newRow.titleFa);
  };

  const handleDuplicateSelected = () => {
    if (!selectedRow) return;
    const seq = nextSeq;
    setNextSeq((s) => s + 1);
    const copy: StudioParametricRow = {
      ...selectedRow,
      rowId: `${selectedRow.rowId}-dup-${seq}`,
      rowOrder: rows.length + 1,
      code: `${selectedRow.code}-C${seq}`,
      titleFa: `${selectedRow.titleFa} (کپی)`,
      edges: { ...selectedRow.edges },
    };
    setRows((prev) => [...prev, copy]);
    setSelectedRowId(copy.rowId);
    setEditCount((c) => c + 1);
    notify(`ردیف ${selectedRow.code} تکثیر شد`, `کد جدید: ${copy.code}`);
  };

  const handleDeleteRow = (rowId: string) => {
    if (rows.length <= 1) return;
    const remaining = rows
      .filter((r) => r.rowId !== rowId)
      .map((r, idx) => ({ ...r, rowOrder: idx + 1 }));
    setRows(remaining);
    if (selectedRowId === rowId) {
      setSelectedRowId(remaining[0]?.rowId ?? "");
    }
    setEditCount((c) => c + 1);
    notify("ردیف حذف شد");
  };

  const handleResetRows = () => {
    setRows(INITIAL_STUDIO_ROWS);
    setSelectedRowId(INITIAL_STUDIO_ROWS[2]?.rowId ?? INITIAL_STUDIO_ROWS[0]?.rowId ?? "");
    setZoomPercent(100);
    setEditCount(0);
    notify("پارامترهای استودیو بازنشانی شد");
  };

  // Nesting data
  const activeSheet = useMemo(() => {
    return NESTING_SHEETS.find((s) => s.sheetId === selectedSheetId) ?? NESTING_SHEETS[0];
  }, [selectedSheetId]);

  const selectedNestPart = useMemo(() => {
    if (!activeSheet) return null;
    return (
      activeSheet.parts.find((p) => p.partId === selectedNestPartId) ??
      activeSheet.parts[0] ??
      null
    );
  }, [activeSheet, selectedNestPartId]);

  // Dynamic grid span classes for Layout Ratio switcher
  const paneSpans = useMemo(() => {
    if (layoutRatio === "fast_entry") {
      return {
        rows: "xl:col-span-5",
        canvas: "xl:col-span-4",
        inspector: "xl:col-span-3",
      };
    }
    if (layoutRatio === "large_canvas") {
      return {
        rows: "xl:col-span-2",
        canvas: "xl:col-span-7",
        inspector: "xl:col-span-3",
      };
    }
    return {
      rows: "xl:col-span-3",
      canvas: "xl:col-span-5",
      inspector: "xl:col-span-4",
    };
  }, [layoutRatio]);

  return (
    <div
      dir="rtl"
      className="emil-studio relative w-full space-y-4 text-zinc-900 dark:text-zinc-100 antialiased"
    >
      <style>{`
        .emil-studio {
          --emil-ease-out: cubic-bezier(0.22, 1, 0.36, 1);
          --emil-ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
        }
        .emil-num {
          font-variant-numeric: tabular-nums;
        }
        .emil-press {
          transition: transform 150ms var(--emil-ease-out), background-color 150ms ease, color 150ms ease, box-shadow 150ms ease;
        }
        .emil-press:active {
          transform: scale(0.98);
        }
        .emil-clip-tabs {
          transition: clip-path 240ms var(--emil-ease-in-out);
        }
        .emil-svg-zoom {
          transition: transform 200ms var(--emil-ease-out);
          transform-origin: center;
        }
        .emil-toast {
          opacity: 1;
          transform: translateY(0) scale(1);
          transition: opacity 400ms ease, transform 400ms ease;
        }
        @starting-style {
          .emil-toast {
            opacity: 0;
            transform: translateY(14px) scale(0.97);
          }
        }
        @media (hover: hover) and (pointer: fine) {
          .emil-row-item {
            transition: background-color 140ms ease, box-shadow 160ms var(--emil-ease-out);
          }
          .emil-row-item:hover {
            background-color: rgb(244 244 245 / 0.8);
          }
          .dark .emil-row-item:hover {
            background-color: rgb(39 39 42 / 0.6);
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .emil-press:active {
            transform: none;
          }
          .emil-clip-tabs,
          .emil-svg-zoom {
            transition: opacity 150ms ease;
          }
          .emil-toast {
            transition: opacity 200ms ease;
            transform: none;
          }
        }
      `}</style>

      {/* Top Studio Header */}
      <header className="rounded-2xl bg-white/95 dark:bg-zinc-950/90 p-4 sm:p-5 ring-1 ring-black/[0.07] dark:ring-white/[0.08] shadow-[0_1px_3px_rgba(0,0,0,0.04)] space-y-3.5">
        <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="emil-num rounded-lg bg-zinc-950 dark:bg-zinc-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-white dark:text-zinc-950">
                {STUDIO_PROJECT_META.draftCode}
              </span>
              <h2 className="text-base sm:text-lg font-semibold tracking-[-0.02em] text-zinc-950 dark:text-zinc-50">
                {STUDIO_PROJECT_META.projectTitle}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/20">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {editCount === 0
                  ? STUDIO_PROJECT_META.autosaveLabel
                  : `ذخیره خودکار · ${toFaDigits(editCount)} تغییر ثبت شد`}
              </span>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {STUDIO_PROJECT_META.customerName} · {STUDIO_PROJECT_META.materialType} ·{" "}
              {STUDIO_PROJECT_META.coating}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Primary Mode Switcher (Clip-path Segmented Control) */}
            <div
              role="tablist"
              aria-label="بخش استودیو"
              className="relative grid grid-cols-2 rounded-xl bg-zinc-100/90 dark:bg-zinc-900 p-1 ring-1 ring-black/[0.06] dark:ring-white/[0.08] select-none"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "design"}
                onClick={() => setActiveTab("design")}
                className="emil-press relative z-10 flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 cursor-pointer"
              >
                <PenTool className="h-3.5 w-3.5 shrink-0" />
                <span>استودیو طراحی</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "nesting"}
                onClick={() => setActiveTab("nesting")}
                className="emil-press relative z-10 flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 cursor-pointer"
              >
                <Scissors className="h-3.5 w-3.5 shrink-0" />
                <span>چیدمان و برش (Nesting)</span>
              </button>

              <div
                aria-hidden="true"
                className="emil-clip-tabs pointer-events-none absolute inset-1 z-20 grid grid-cols-2 rounded-lg bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 shadow-xs"
                style={{
                  clipPath:
                    activeTab === "design"
                      ? "inset(0 0 0 50% round 8px)"
                      : "inset(0 50% 0 0 round 8px)",
                }}
              >
                <div className="flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium">
                  <PenTool className="h-3.5 w-3.5 shrink-0" />
                  <span>استودیو طراحی</span>
                </div>
                <div className="flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium">
                  <Scissors className="h-3.5 w-3.5 shrink-0" />
                  <span>چیدمان و برش (Nesting)</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sub-toolbar: Live Totals + Layout Ratio Switcher */}
        <div className="flex flex-col gap-2.5 pt-3 border-t border-black/[0.05] dark:border-white/[0.06] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 px-2.5 py-1 ring-1 ring-black/[0.05] dark:ring-white/[0.07]">
              <Layers className="h-3.5 w-3.5 text-zinc-400" />
              <span className="text-zinc-500">تعداد کل:</span>
              <span className="emil-num font-semibold">{toFaDigits(totals.totalPieces)} قطعه</span>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 px-2.5 py-1 ring-1 ring-black/[0.05] dark:ring-white/[0.07]">
              <Ruler className="h-3.5 w-3.5 text-zinc-400" />
              <span className="text-zinc-500">مساحت کل:</span>
              <span className="emil-num font-semibold">{toFaDigits(totals.totalSqm)} م²</span>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-violet-500/8 px-2.5 py-1 text-violet-700 dark:text-violet-300 ring-1 ring-violet-500/20">
              <Cpu className="h-3.5 w-3.5" />
              <span className="emil-num font-medium">{toFaDigits(totals.cncRows)} ردیف CNC</span>
            </div>
            {totals.warningCount > 0 && (
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/10 px-2.5 py-1 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/25">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span className="emil-num font-medium">{toFaDigits(totals.warningCount)} هشدار ابزار</span>
              </div>
            )}
          </div>

          {activeTab === "design" && (
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-zinc-400 ml-1">نسبت چیدمان:</span>
              <div className="inline-flex rounded-xl bg-zinc-100/80 dark:bg-zinc-900 p-0.5 ring-1 ring-black/[0.06] dark:ring-white/[0.08]">
                {LAYOUT_OPTIONS.map((opt) => {
                  const active = layoutRatio === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLayoutRatio(opt.id)}
                      className={cn(
                        "emil-press rounded-lg px-2.5 py-1 text-[11px] font-medium cursor-pointer",
                        active
                          ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-black/[0.05] dark:ring-white/[0.08]"
                          : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      {activeTab === "design" ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 items-start">
          {/* PANE 1: Parametric Row List */}
          <section
            className={cn(
              paneSpans.rows,
              "rounded-2xl bg-white/95 dark:bg-zinc-950/90 p-3.5 ring-1 ring-black/[0.07] dark:ring-white/[0.08] space-y-3"
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  لیست پارامتریک
                </span>
                <span className="emil-num rounded-full bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-600 dark:text-zinc-300">
                  {toFaDigits(rows.length)}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleAddRow}
                  title="افزودن ردیف جدید"
                  className="emil-press inline-flex items-center gap-1 rounded-lg bg-zinc-950 dark:bg-zinc-100 px-2.5 py-1.5 text-[11px] font-medium text-white dark:text-zinc-950 cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  <span>ردیف</span>
                </button>
                <button
                  type="button"
                  onClick={handleDuplicateSelected}
                  title="تکثیر ردیف انتخاب‌شده"
                  className="emil-press rounded-lg bg-zinc-100 dark:bg-zinc-900 p-1.5 text-zinc-600 dark:text-zinc-300 ring-1 ring-black/[0.06] dark:ring-white/[0.08] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleResetRows}
                  title="بازنشانی جدول"
                  className="emil-press rounded-lg bg-zinc-100 dark:bg-zinc-900 p-1.5 text-zinc-600 dark:text-zinc-300 ring-1 ring-black/[0.06] dark:ring-white/[0.08] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              {rows.map((row) => {
                const isSelected = selectedRow?.rowId === row.rowId;
                const rowSqm = computeRowAreaSqm(row);
                const compactRail = layoutRatio === "large_canvas";

                return (
                  <div
                    key={row.rowId}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedRowId(row.rowId)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedRowId(row.rowId);
                      }
                    }}
                    className={cn(
                      "emil-press emil-row-item group relative rounded-xl p-2.5 text-right cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38B2AC]",
                      isSelected
                        ? "bg-zinc-50 dark:bg-zinc-900 ring-2 ring-zinc-900 dark:ring-zinc-200 shadow-xs"
                        : "bg-zinc-50/40 dark:bg-zinc-900/35 ring-1 ring-black/[0.05] dark:ring-white/[0.06]"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="emil-num font-mono text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">
                            {row.code}
                          </span>
                          {row.warningFa && (
                            <span
                              title={row.warningFa}
                              className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/25"
                            >
                              <AlertTriangle className="h-2.5 w-2.5" />
                              {!compactRail && <span>هشدار</span>}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {row.titleFa}
                        </div>
                      </div>

                      {rows.length > 1 && !compactRail && (
                        <button
                          type="button"
                          aria-label={`حذف ${row.code}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteRow(row.rowId);
                          }}
                          className="emil-press opacity-0 group-hover:opacity-100 focus:opacity-100 rounded-md p-1 text-zinc-400 hover:text-rose-600 transition-opacity duration-150 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                      <span className="emil-num">
                        {toFaDigits(row.heightMm)}×{toFaDigits(row.widthMm)}×{toFaDigits(row.thicknessMm)}
                      </span>
                      <span className="emil-num font-medium text-zinc-700 dark:text-zinc-300">
                        {toFaDigits(row.qty)} عدد · {toFaDigits(rowSqm)} م²
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* PANE 2: Interactive 2D SVG CAD Canvas */}
          <section
            className={cn(
              paneSpans.canvas,
              "rounded-2xl bg-white dark:bg-zinc-950 ring-1 ring-black/[0.08] dark:ring-white/[0.09] overflow-hidden flex flex-col"
            )}
          >
            {/* CAD Canvas Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.07] px-3.5 py-2.5 bg-zinc-50/70 dark:bg-zinc-900/50">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowGrid((g) => !g)}
                  className={cn(
                    "emil-press inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium cursor-pointer",
                    showGrid
                      ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                      : "bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 ring-1 ring-black/[0.07] dark:ring-white/[0.08]"
                  )}
                >
                  <Grid3X3 className="h-3.5 w-3.5" />
                  <span>شبکه</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSnapEnabled((s) => !s)}
                  className={cn(
                    "emil-press inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium cursor-pointer",
                    snapEnabled
                      ? "bg-[#38B2AC]/15 text-teal-800 dark:text-teal-200 ring-1 ring-[#38B2AC]/35"
                      : "bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 ring-1 ring-black/[0.07] dark:ring-white/[0.08]"
                  )}
                >
                  <Magnet className="h-3.5 w-3.5" />
                  <span>اسنپ ۵mm</span>
                </button>
              </div>

              {/* Zoom Controls */}
              <div className="flex items-center gap-1 rounded-lg bg-white dark:bg-zinc-900 p-0.5 ring-1 ring-black/[0.07] dark:ring-white/[0.08]">
                <button
                  type="button"
                  aria-label="کوچک‌نمایی"
                  onClick={() => setZoomPercent((z) => Math.max(60, z - 15))}
                  className="emil-press rounded-md p-1 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="emil-num w-11 text-center text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
                  {toFaDigits(zoomPercent)}٪
                </span>
                <button
                  type="button"
                  aria-label="بزرگ‌نمایی"
                  onClick={() => setZoomPercent((z) => Math.min(160, z + 15))}
                  className="emil-press rounded-md p-1 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomPercent(100)}
                  className="emil-press rounded-md px-2 py-1 text-[10px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                >
                  Fit
                </button>
              </div>
            </div>

            {/* CAD Viewport */}
            {selectedRow && (
              <div className="relative flex-1 min-h-[360px] bg-zinc-50/60 dark:bg-zinc-950 flex items-center justify-center p-4 overflow-hidden">
                <CadSvgViewport row={selectedRow} showGrid={showGrid} zoomPercent={zoomPercent} />

                {/* Floating CAD Corner Readout */}
                <div className="pointer-events-none absolute top-3 right-3 rounded-xl bg-white/90 dark:bg-zinc-900/90 px-2.5 py-1.5 backdrop-blur-sm ring-1 ring-black/[0.07] dark:ring-white/[0.08] text-[11px] space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="emil-num font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      {selectedRow.code}
                    </span>
                    <span className="text-zinc-400">·</span>
                    <span className="text-zinc-600 dark:text-zinc-300">{selectedRow.kindLabelFa}</span>
                  </div>
                  <div className="emil-num text-[10px] text-zinc-500">
                    {toFaDigits(selectedRow.heightMm)} × {toFaDigits(selectedRow.widthMm)} ×{" "}
                    {toFaDigits(selectedRow.thicknessMm)} mm
                  </div>
                </div>

                {/* Edge-Band Legend */}
                <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2 rounded-xl bg-white/90 dark:bg-zinc-900/90 px-2.5 py-1 backdrop-blur-sm ring-1 ring-black/[0.07] dark:ring-white/[0.08] text-[10px] text-zinc-500">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-1 w-3 rounded-full bg-[#38B2AC]" /> ۲ میل
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-0.5 w-3 rounded-full bg-sky-500" /> ۱ میل
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-px w-3 border-b border-dashed border-zinc-400" /> بدون نوار
                  </span>
                </div>
              </div>
            )}

            {/* Warning Notice if present */}
            {selectedRow?.warningFa && (
              <div className="flex items-start gap-2 border-t border-amber-500/20 bg-amber-500/[0.08] px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="leading-relaxed">{selectedRow.warningFa}</span>
              </div>
            )}
          </section>

          {/* PANE 3: Live Parametric Inspector */}
          <aside
            className={cn(
              paneSpans.inspector,
              "rounded-2xl bg-white dark:bg-zinc-950 p-4 ring-1 ring-black/[0.08] dark:ring-white/[0.09] space-y-4"
            )}
          >
            {selectedRow && (
              <>
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-black/[0.05] dark:border-white/[0.06]">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="emil-num font-mono text-xs font-semibold text-zinc-500">
                        {selectedRow.code}
                      </span>
                      <span className="rounded-md bg-zinc-100 dark:bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:text-zinc-300">
                        {selectedRow.kindLabelFa}
                      </span>
                    </div>
                    <h3 className="mt-1 text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                      {selectedRow.titleFa}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedRow((r) => ({ ...r, cncRequired: !r.cncRequired }))
                    }
                    className={cn(
                      "emil-press inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium cursor-pointer",
                      selectedRow.cncRequired
                        ? "bg-violet-500/12 text-violet-700 dark:text-violet-300 ring-1 ring-violet-500/25"
                        : "bg-zinc-100 dark:bg-zinc-900 text-zinc-500 ring-1 ring-black/[0.06] dark:ring-white/[0.08]"
                    )}
                  >
                    <Cpu className="h-3 w-3" />
                    <span>{selectedRow.cncRequired ? "CNC فعال" : "بدون CNC"}</span>
                  </button>
                </div>

                {/* Primary Dimensions */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      ابعاد و تیراژ (میلی‌متر)
                    </span>
                    <span className="emil-num text-[10px] text-zinc-400">
                      گام: {toFaDigits(stepSize)} mm
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <DimensionField
                      label="ارتفاع (H)"
                      value={selectedRow.heightMm}
                      step={stepSize}
                      onChange={(v) => handleDimensionChange("heightMm", v)}
                    />
                    <DimensionField
                      label="عرض (W)"
                      value={selectedRow.widthMm}
                      step={stepSize}
                      onChange={(v) => handleDimensionChange("widthMm", v)}
                    />
                    <DimensionField
                      label="ضخامت (T)"
                      value={selectedRow.thicknessMm}
                      step={1}
                      onChange={(v) => handleDimensionChange("thicknessMm", v)}
                    />
                    <DimensionField
                      label="تعداد (Qty)"
                      value={selectedRow.qty}
                      step={1}
                      onChange={(v) => handleDimensionChange("qty", v)}
                    />
                  </div>

                  {/* Quick Thickness Chips */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-zinc-500">ضخامت سریع:</span>
                    <div className="flex items-center gap-1">
                      {[8, 16, 18, 25].map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => handleDimensionChange("thicknessMm", t)}
                          className={cn(
                            "emil-press emil-num rounded-lg px-2 py-1 text-[11px] font-medium cursor-pointer",
                            selectedRow.thicknessMm === t
                              ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                              : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 ring-1 ring-black/[0.05] dark:ring-white/[0.07]"
                          )}
                        >
                          {toFaDigits(t)}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Kind-Specific Parametric Field */}
                {selectedRow.kind === "col_stave" && (
                  <div className="rounded-xl bg-zinc-50/80 dark:bg-zinc-900/60 p-3 ring-1 ring-black/[0.05] dark:ring-white/[0.06] flex items-center justify-between">
                    <span className="text-xs font-medium">تعداد لت شیار</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedRow((r) => ({
                            ...r,
                            stavesCount: Math.max(2, (r.stavesCount ?? 6) - 1),
                          }))
                        }
                        className="emil-press rounded-lg bg-white dark:bg-zinc-800 p-1 ring-1 ring-black/[0.07] cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="emil-num w-8 text-center text-xs font-semibold">
                        {toFaDigits(selectedRow.stavesCount ?? 6)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedRow((r) => ({
                            ...r,
                            stavesCount: Math.min(16, (r.stavesCount ?? 6) + 1),
                          }))
                        }
                        className="emil-press rounded-lg bg-white dark:bg-zinc-800 p-1 ring-1 ring-black/[0.07] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}

                {(selectedRow.kind === "door_frame" ||
                  selectedRow.kind === "coffeebar_glass") && (
                  <div className="rounded-xl bg-zinc-50/80 dark:bg-zinc-900/60 p-3 ring-1 ring-black/[0.05] dark:ring-white/[0.06] flex items-center justify-between">
                    <span className="text-xs font-medium">پهنای قاب (mm)</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedRow((r) => ({
                            ...r,
                            frameWidthMm: Math.max(30, (r.frameWidthMm ?? 55) - 5),
                          }))
                        }
                        className="emil-press rounded-lg bg-white dark:bg-zinc-800 p-1 ring-1 ring-black/[0.07] cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="emil-num w-10 text-center text-xs font-semibold">
                        {toFaDigits(selectedRow.frameWidthMm ?? 55)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedRow((r) => ({
                            ...r,
                            frameWidthMm: Math.min(120, (r.frameWidthMm ?? 55) + 5),
                          }))
                        }
                        className="emil-press rounded-lg bg-white dark:bg-zinc-800 p-1 ring-1 ring-black/[0.07] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}

                {selectedRow.kind === "hood_arch" && (
                  <div className="rounded-xl bg-zinc-50/80 dark:bg-zinc-900/60 p-3 ring-1 ring-black/[0.05] dark:ring-white/[0.06] flex items-center justify-between">
                    <span className="text-xs font-medium">شعاع قوس R (mm)</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedRow((r) => ({
                            ...r,
                            radiusMm: Math.max(30, (r.radiusMm ?? 100) - 10),
                          }))
                        }
                        className="emil-press rounded-lg bg-white dark:bg-zinc-800 p-1 ring-1 ring-black/[0.07] cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="emil-num w-10 text-center text-xs font-semibold">
                        {toFaDigits(selectedRow.radiusMm ?? 100)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedRow((r) => ({
                            ...r,
                            radiusMm: Math.min(240, (r.radiusMm ?? 100) + 10),
                          }))
                        }
                        className="emil-press rounded-lg bg-white dark:bg-zinc-800 p-1 ring-1 ring-black/[0.07] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}

                {selectedRow.kind === "corner_miter" && (
                  <div className="rounded-xl bg-zinc-50/80 dark:bg-zinc-900/60 p-3 ring-1 ring-black/[0.05] dark:ring-white/[0.06] flex items-center justify-between">
                    <span className="text-xs font-medium">زاویه فارسی‌بر</span>
                    <div className="flex items-center gap-1">
                      {[30, 45, 60].map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() =>
                            updateSelectedRow((r) => ({ ...r, miterAngleDeg: deg }))
                          }
                          className={cn(
                            "emil-press emil-num rounded-lg px-2 py-1 text-[11px] font-medium cursor-pointer",
                            (selectedRow.miterAngleDeg ?? 45) === deg
                              ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                              : "bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 ring-1 ring-black/[0.06]"
                          )}
                        >
                          {toFaDigits(deg)}°
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Edge-Band Editor */}
                <div className="space-y-2.5 pt-2 border-t border-black/[0.05] dark:border-white/[0.06]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      نوار لبه (L1 / L2 / W1 / W2)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleApplyAllEdges(2)}
                        className="emil-press rounded-md bg-[#38B2AC]/12 px-2 py-0.5 text-[10px] font-medium text-teal-800 dark:text-teal-200 cursor-pointer"
                      >
                        ۴ طرف ۲ میل
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyAllEdges(0)}
                        className="emil-press rounded-md bg-zinc-100 dark:bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-500 cursor-pointer"
                      >
                        هیچ
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {EDGE_LABELS.map((edge) => {
                      const val = selectedRow.edges[edge.key];
                      return (
                        <div
                          key={edge.key}
                          className="rounded-xl bg-zinc-50/80 dark:bg-zinc-900/60 p-2 ring-1 ring-black/[0.05] dark:ring-white/[0.06] space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-medium text-zinc-700 dark:text-zinc-300">
                              {edge.labelFa}
                            </span>
                            <span className="emil-num font-mono text-[10px] text-zinc-400">
                              {edge.shortFa}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-1">
                            {[0, 1, 2].map((mm) => (
                              <button
                                key={mm}
                                type="button"
                                onClick={() => handleEdgeChange(edge.key, mm)}
                                className={cn(
                                  "emil-press emil-num rounded-lg py-1 text-[11px] font-medium cursor-pointer",
                                  val === mm
                                    ? mm === 2
                                      ? "bg-[#38B2AC] text-white"
                                      : mm === 1
                                      ? "bg-sky-600 text-white"
                                      : "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                                    : "bg-white dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 ring-1 ring-black/[0.05] dark:ring-white/[0.07]"
                                )}
                              >
                                {mm === 0 ? "۰" : `${toFaDigits(mm)}م`}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Live Calculated Summary */}
                <div className="rounded-xl bg-zinc-950 dark:bg-zinc-900 p-3.5 text-white ring-1 ring-white/[0.08] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">مساحت کل ردیف:</span>
                    <span className="emil-num text-sm font-semibold text-[#38B2AC]">
                      {toFaDigits(computeRowAreaSqm(selectedRow))} متر مربع
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400">متراژ نوار لبه:</span>
                    <span className="emil-num font-medium text-zinc-200">
                      {toFaDigits(
                        Number(
                          (
                            (((selectedRow.edges.L1 > 0 ? selectedRow.heightMm : 0) +
                              (selectedRow.edges.L2 > 0 ? selectedRow.heightMm : 0) +
                              (selectedRow.edges.W1 > 0 ? selectedRow.widthMm : 0) +
                              (selectedRow.edges.W2 > 0 ? selectedRow.widthMm : 0)) *
                              selectedRow.qty) /
                            1000
                          ).toFixed(2)
                        )
                      )}{" "}
                      متر طول
                    </span>
                  </div>
                </div>
              </>
            )}
          </aside>
        </div>
      ) : (
        /* NESTING VIEW */
        <div className="space-y-4">
          {/* Sheet Selector & Metrics */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between rounded-2xl bg-white/95 dark:bg-zinc-950/90 p-4 ring-1 ring-black/[0.07] dark:ring-white/[0.08]">
            <div className="flex flex-wrap items-center gap-2">
              {NESTING_SHEETS.map((sheet) => {
                const active = activeSheet?.sheetId === sheet.sheetId;
                return (
                  <button
                    key={sheet.sheetId}
                    type="button"
                    onClick={() => {
                      setSelectedSheetId(sheet.sheetId);
                      setSelectedNestPartId(sheet.parts[0]?.partId ?? null);
                    }}
                    className={cn(
                      "emil-press rounded-xl px-3.5 py-2 text-right cursor-pointer",
                      active
                        ? "bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 shadow-xs"
                        : "bg-zinc-100/80 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 ring-1 ring-black/[0.06] dark:ring-white/[0.08]"
                    )}
                  >
                    <div className="text-xs font-semibold">{sheet.sheetCode}</div>
                    <div
                      className={cn(
                        "emil-num text-[10px]",
                        active ? "text-white/75 dark:text-zinc-600" : "text-zinc-500"
                      )}
                    >
                      {sheet.materialName} · بهره‌وری {toFaDigits(sheet.usablePercent)}٪
                    </div>
                  </button>
                );
              })}
            </div>

            {activeSheet && (
              <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:gap-3 text-xs">
                <div className="rounded-xl bg-emerald-500/10 px-3 py-1.5 ring-1 ring-emerald-500/20">
                  <div className="text-[10px] text-emerald-700 dark:text-emerald-300">بهره‌وری مفید</div>
                  <div className="emil-num font-semibold text-emerald-800 dark:text-emerald-200">
                    {toFaDigits(activeSheet.usablePercent)}٪
                  </div>
                </div>
                <div className="rounded-xl bg-amber-500/10 px-3 py-1.5 ring-1 ring-amber-500/20">
                  <div className="text-[10px] text-amber-700 dark:text-amber-300">پرتی ورق</div>
                  <div className="emil-num font-semibold text-amber-800 dark:text-amber-200">
                    {toFaDigits(activeSheet.wastePercent)}٪
                  </div>
                </div>
                <div className="rounded-xl bg-zinc-100 dark:bg-zinc-900 px-3 py-1.5 ring-1 ring-black/[0.06] dark:ring-white/[0.07]">
                  <div className="text-[10px] text-zinc-500">قطعات ورق</div>
                  <div className="emil-num font-semibold">
                    {toFaDigits(activeSheet.parts.length)} قطعه
                  </div>
                </div>
              </div>
            )}
          </div>

          {activeSheet && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
              {/* Scaled 2D SVG Sheet Map */}
              <div className="lg:col-span-8 rounded-2xl bg-white dark:bg-zinc-950 p-4 ring-1 ring-black/[0.08] dark:ring-white/[0.09] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <Maximize2 className="h-3.5 w-3.5 text-zinc-400" />
                    <span className="font-semibold">{activeSheet.sheetCode}</span>
                    <span className="emil-num text-zinc-400">
                      ({toFaDigits(activeSheet.sheetLengthMm)} × {toFaDigits(activeSheet.sheetWidthMm)} mm)
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-500">
                    برای بازرسی مختصات روی هر قطعه کلیک کنید
                  </span>
                </div>

                <div className="rounded-xl bg-zinc-50/80 dark:bg-zinc-900/60 p-3 ring-1 ring-black/[0.06] dark:ring-white/[0.07]">
                  <svg
                    viewBox={`-40 -40 ${activeSheet.sheetLengthMm + 80} ${activeSheet.sheetWidthMm + 80}`}
                    className="w-full h-auto select-none"
                    role="img"
                    aria-label={`نقشه برش ${activeSheet.sheetCode}`}
                  >
                    {/* Sheet Background */}
                    <rect
                      x={0}
                      y={0}
                      width={activeSheet.sheetLengthMm}
                      height={activeSheet.sheetWidthMm}
                      rx={8}
                      fill="currentColor"
                      className="text-white dark:text-zinc-950"
                      stroke="#A1A1AA"
                      strokeWidth={3}
                    />
                    {/* 20mm Trim Boundary */}
                    <rect
                      x={20}
                      y={20}
                      width={activeSheet.sheetLengthMm - 40}
                      height={activeSheet.sheetWidthMm - 40}
                      fill="none"
                      stroke="#D4D4D8"
                      strokeWidth={2}
                      strokeDasharray="16 12"
                    />

                    {/* Placed Parts */}
                    {activeSheet.parts.map((part) => {
                      const toneStyle = NEST_TONE_STYLES[part.tone];
                      const isSelected = selectedNestPart?.partId === part.partId;
                      return (
                        <g
                          key={part.partId}
                          onClick={() => setSelectedNestPartId(part.partId)}
                          className="cursor-pointer"
                          style={{
                            opacity: selectedNestPart && !isSelected ? 0.58 : 1,
                            transition: "opacity 160ms ease",
                          }}
                        >
                          <rect
                            x={part.xMm}
                            y={part.yMm}
                            width={part.widthMm}
                            height={part.heightMm}
                            rx={6}
                            fill={toneStyle.fill}
                            stroke={isSelected ? "#18181B" : toneStyle.stroke}
                            strokeWidth={isSelected ? 7 : 3}
                          />
                          <text
                            x={part.xMm + part.widthMm / 2}
                            y={part.yMm + part.heightMm / 2 - 14}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill={toneStyle.text}
                            fontSize={36}
                            fontWeight={700}
                            fontFamily="monospace"
                          >
                            {part.code}
                          </text>
                          <text
                            x={part.xMm + part.widthMm / 2}
                            y={part.yMm + part.heightMm / 2 + 26}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill="#52525B"
                            fontSize={28}
                          >
                            {toFaDigits(part.widthMm)}×{toFaDigits(part.heightMm)}
                          </text>
                          {part.hasCnc && (
                            <circle
                              cx={part.xMm + 28}
                              cy={part.yMm + 28}
                              r={11}
                              fill="#7C3AED"
                            />
                          )}
                        </g>
                      );
                    })}

                    {/* Sheet Axis Dimension Labels */}
                    <text
                      x={activeSheet.sheetLengthMm / 2}
                      y={-12}
                      textAnchor="middle"
                      fill="#71717A"
                      fontSize={30}
                    >
                      {toFaDigits(activeSheet.sheetLengthMm)} mm
                    </text>
                    <text
                      x={activeSheet.sheetLengthMm + 22}
                      y={activeSheet.sheetWidthMm / 2}
                      textAnchor="middle"
                      fill="#71717A"
                      fontSize={30}
                      transform={`rotate(90 ${activeSheet.sheetLengthMm + 22} ${
                        activeSheet.sheetWidthMm / 2
                      })`}
                    >
                      {toFaDigits(activeSheet.sheetWidthMm)} mm
                    </text>
                  </svg>
                </div>
              </div>

              {/* Placed Parts List & Selected Telemetry */}
              <aside className="lg:col-span-4 space-y-3">
                {selectedNestPart && (
                  <div className="rounded-2xl bg-white dark:bg-zinc-950 p-4 ring-1 ring-black/[0.08] dark:ring-white/[0.09] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="emil-num font-mono text-xs font-semibold">
                          {selectedNestPart.code}
                        </span>
                        <h4 className="text-sm font-semibold">{selectedNestPart.labelFa}</h4>
                      </div>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1",
                          NEST_TONE_STYLES[selectedNestPart.tone].badge
                        )}
                      >
                        {selectedNestPart.hasCnc ? "دارای CNC" : "برش مستقیم"}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-zinc-50/90 dark:bg-zinc-900/60 p-3 ring-1 ring-black/[0.05] dark:ring-white/[0.06] text-xs">
                      <div>
                        <div className="text-[10px] text-zinc-400">مختصات مبدا (X, Y)</div>
                        <div className="emil-num mt-0.5 font-mono font-medium">
                          {toFaDigits(selectedNestPart.xMm)}, {toFaDigits(selectedNestPart.yMm)} mm
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-zinc-400">ابعاد قطعه</div>
                        <div className="emil-num mt-0.5 font-medium">
                          {toFaDigits(selectedNestPart.widthMm)} ×{" "}
                          {toFaDigits(selectedNestPart.heightMm)} mm
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-zinc-400">چرخش رگه ۹۰°</div>
                        <div className="mt-0.5 inline-flex items-center gap-1 font-medium">
                          <RotateCw className="h-3 w-3 text-zinc-400" />
                          <span>{selectedNestPart.rotated ? "چرخیده" : "هم‌جهت ورق"}</span>
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-zinc-400">مساحت قطعه</div>
                        <div className="emil-num mt-0.5 font-medium">
                          {toFaDigits(
                            Number(
                              (
                                (selectedNestPart.widthMm * selectedNestPart.heightMm) /
                                1_000_000
                              ).toFixed(2)
                            )
                          )}{" "}
                          م²
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="rounded-2xl bg-white/95 dark:bg-zinc-950/90 p-3.5 ring-1 ring-black/[0.07] dark:ring-white/[0.08] space-y-2">
                  <div className="flex items-center justify-between px-1 text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    <span>قطعات چیده‌شده ({toFaDigits(activeSheet.parts.length)})</span>
                    <Sparkles className="h-3.5 w-3.5 text-[#38B2AC]" />
                  </div>
                  <div className="space-y-1.5">
                    {activeSheet.parts.map((part) => {
                      const active = selectedNestPart?.partId === part.partId;
                      return (
                        <button
                          key={part.partId}
                          type="button"
                          onClick={() => setSelectedNestPartId(part.partId)}
                          className={cn(
                            "emil-press emil-row-item w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-right cursor-pointer",
                            active
                              ? "bg-zinc-50 dark:bg-zinc-900 ring-2 ring-zinc-900 dark:ring-zinc-200"
                              : "bg-zinc-50/50 dark:bg-zinc-900/40 ring-1 ring-black/[0.05] dark:ring-white/[0.06]"
                          )}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="emil-num font-mono text-[11px] font-semibold">
                                {part.code}
                              </span>
                              {part.rotated && (
                                <RotateCw className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                              )}
                            </div>
                            <div className="text-xs text-zinc-600 dark:text-zinc-300 truncate">
                              {part.labelFa}
                            </div>
                          </div>
                          <span className="emil-num shrink-0 text-[11px] font-medium text-zinc-500">
                            {toFaDigits(part.widthMm)}×{toFaDigits(part.heightMm)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </aside>
            </div>
          )}
        </div>
      )}

      {/* Sonner-style Toast */}
      {toast && (
        <div
          key={toast.id}
          onMouseEnter={() => setToastHovered(true)}
          onMouseLeave={() => setToastHovered(false)}
          role="status"
          aria-live="polite"
          className="emil-toast fixed bottom-5 left-5 z-50 flex max-w-sm items-start gap-3 rounded-2xl bg-zinc-950 dark:bg-zinc-100 px-4 py-3 text-white dark:text-zinc-950 shadow-[0_12px_32px_rgba(0,0,0,0.2)] ring-1 ring-white/10 dark:ring-black/10"
        >
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#38B2AC]/20 text-[#38B2AC]">
            <Check className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="text-xs font-semibold">{toast.title}</div>
            {toast.detail && (
              <div className="text-[11px] text-zinc-300 dark:text-zinc-600">{toast.detail}</div>
            )}
          </div>
          <button
            type="button"
            aria-label="بستن"
            onClick={() => setToast(null)}
            className="emil-press rounded-md p-1 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

function DimensionField({
  label,
  value,
  step,
  onChange,
}: {
  label: string;
  value: number;
  step: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="rounded-xl bg-zinc-50/80 dark:bg-zinc-900/60 p-2 ring-1 ring-black/[0.06] dark:ring-white/[0.07] space-y-1.5">
      <div className="flex items-center justify-between text-[11px] text-zinc-500">
        <span>{label}</span>
        <span className="emil-num font-semibold text-zinc-800 dark:text-zinc-200">
          {toFaDigits(value)}
        </span>
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`کاهش ${label}`}
          onClick={() => onChange(value - step)}
          className="emil-press rounded-lg bg-white dark:bg-zinc-800 p-1.5 text-zinc-600 dark:text-zinc-300 ring-1 ring-black/[0.07] dark:ring-white/[0.08] cursor-pointer"
        >
          <Minus className="h-3 w-3" />
        </button>
        <input
          type="number"
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="emil-num w-full min-w-0 rounded-lg bg-white dark:bg-zinc-950 px-1.5 py-1 text-center text-xs font-semibold text-zinc-900 dark:text-zinc-100 ring-1 ring-black/[0.06] dark:ring-white/[0.08] focus:outline-none focus:ring-2 focus:ring-[#38B2AC]"
        />
        <button
          type="button"
          aria-label={`افزایش ${label}`}
          onClick={() => onChange(value + step)}
          className="emil-press rounded-lg bg-white dark:bg-zinc-800 p-1.5 text-zinc-600 dark:text-zinc-300 ring-1 ring-black/[0.07] dark:ring-white/[0.08] cursor-pointer"
        >
          <Plus className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

function CadSvgViewport({
  row,
  showGrid,
  zoomPercent,
}: {
  row: StudioParametricRow;
  showGrid: boolean;
  zoomPercent: number;
}) {
  // Fit part cleanly inside 360x320 inner CAD box while keeping exact aspect ratio
  const boxW = 240;
  const boxH = 220;
  const scale = Math.min(boxW / Math.max(80, row.widthMm), boxH / Math.max(120, row.heightMm));
  const drawW = row.widthMm * scale;
  const drawH = row.heightMm * scale;
  const x0 = (420 - drawW) / 2;
  const y0 = (360 - drawH) / 2;

  const l1 = edgeStrokeProps(row.edges.L1);
  const l2 = edgeStrokeProps(row.edges.L2);
  const w1 = edgeStrokeProps(row.edges.W1);
  const w2 = edgeStrokeProps(row.edges.W2);

  const framePx = Math.min(drawW * 0.28, drawH * 0.28, (row.frameWidthMm ?? 55) * scale);
  const archR = Math.min(drawW * 0.42, drawH * 0.45, (row.radiusMm ?? 100) * scale);
  const staves = Math.max(2, row.stavesCount ?? 6);
  const miterPx = Math.max(10, Math.min(drawW * 0.28, 28));

  return (
    <svg
      viewBox="0 0 420 360"
      className="emil-svg-zoom w-full max-w-[460px] h-auto select-none"
      style={{ transform: `scale(${zoomPercent / 100})` }}
      role="img"
      aria-label={`نقشه دو‌بعدی ${row.titleFa}`}
    >
      <defs>
        <pattern id="emil-cad-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path
            d="M 20 0 L 0 0 0 20"
            fill="none"
            stroke="currentColor"
            className="text-zinc-200 dark:text-zinc-800/80"
            strokeWidth="0.7"
          />
        </pattern>
        <pattern id="emil-glass-hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <line x1="0" y1="0" x2="0" y2="12" stroke="#38B2AC" strokeWidth="1" strokeOpacity="0.28" />
        </pattern>
      </defs>

      {showGrid && <rect x="0" y="0" width="420" height="360" fill="url(#emil-cad-grid)" />}

      {/* Part Base Fill */}
      {row.kind === "hood_arch" ? (
        <path
          d={`M ${x0} ${y0} H ${x0 + drawW} V ${y0 + drawH} H ${x0 + drawW - Math.max(16, drawW * 0.14)} A ${archR} ${archR} 0 0 0 ${
            x0 + Math.max(16, drawW * 0.14)
          } ${y0 + drawH} H ${x0} Z`}
          fill="rgba(24, 24, 27, 0.03)"
          stroke="#52525B"
          strokeWidth="1.2"
        />
      ) : (
        <rect
          x={x0}
          y={y0}
          width={drawW}
          height={drawH}
          fill="rgba(24, 24, 27, 0.03)"
          stroke="#71717A"
          strokeWidth="1"
        />
      )}

      {/* Kind-Specific Internal Geometry */}
      {row.kind === "col_stave" && (
        <g>
          {Array.from({ length: staves - 1 }, (_, i) => {
            const gx = x0 + ((i + 1) * drawW) / staves;
            return (
              <line
                key={i}
                x1={gx}
                y1={y0 + 3}
                x2={gx}
                y2={y0 + drawH - 3}
                stroke="#38B2AC"
                strokeWidth="1.2"
                strokeOpacity="0.7"
              />
            );
          })}
          <text
            x={x0 + drawW / 2}
            y={y0 + drawH / 2}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#0F766E"
            fontSize="10"
            fontWeight="600"
          >
            {toFaDigits(staves)} لت · گام {toFaDigits(Math.round(row.widthMm / staves))} mm
          </text>
        </g>
      )}

      {row.kind === "door_frame" && drawW > framePx * 2.2 && drawH > framePx * 2.2 && (
        <g>
          <rect
            x={x0 + framePx}
            y={y0 + framePx}
            width={drawW - framePx * 2}
            height={drawH - framePx * 2}
            fill="rgba(56, 178, 172, 0.05)"
            stroke="#52525B"
            strokeWidth="1.1"
          />
          <rect
            x={x0 + framePx + 5}
            y={y0 + framePx + 5}
            width={Math.max(4, drawW - framePx * 2 - 10)}
            height={Math.max(4, drawH - framePx * 2 - 10)}
            fill="none"
            stroke="#38B2AC"
            strokeWidth="0.9"
            strokeDasharray="3 2"
          />
          {/* Miter Corner Lines */}
          <line x1={x0} y1={y0} x2={x0 + framePx} y2={y0 + framePx} stroke="#A1A1AA" strokeWidth="0.8" />
          <line x1={x0 + drawW} y1={y0} x2={x0 + drawW - framePx} y2={y0 + framePx} stroke="#A1A1AA" strokeWidth="0.8" />
          <line x1={x0} y1={y0 + drawH} x2={x0 + framePx} y2={y0 + drawH - framePx} stroke="#A1A1AA" strokeWidth="0.8" />
          <line x1={x0 + drawW} y1={y0 + drawH} x2={x0 + drawW - framePx} y2={y0 + drawH - framePx} stroke="#A1A1AA" strokeWidth="0.8" />
        </g>
      )}

      {row.kind === "coffeebar_glass" && drawW > framePx * 2.2 && drawH > framePx * 2.2 && (
        <g>
          <rect
            x={x0 + framePx}
            y={y0 + framePx}
            width={drawW - framePx * 2}
            height={drawH - framePx * 2}
            fill="url(#emil-glass-hatch)"
            stroke="#0EA5E9"
            strokeWidth="1.2"
          />
          <text
            x={x0 + drawW / 2}
            y={y0 + drawH / 2}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#0369A1"
            fontSize="10"
            fontWeight="600"
          >
            شیشه ۴ میل
          </text>
        </g>
      )}

      {row.kind === "hood_arch" && (
        <g>
          {/* Centerline */}
          <line
            x1={x0 + drawW / 2}
            y1={y0 - 6}
            x2={x0 + drawW / 2}
            y2={y0 + drawH + 6}
            stroke="#A1A1AA"
            strokeWidth="0.8"
            strokeDasharray="4 3"
          />
          {/* Radius Callout */}
          <line
            x1={x0 + drawW / 2}
            y1={y0 + drawH - archR * 0.45}
            x2={x0 + drawW / 2 + archR * 0.65}
            y2={y0 + drawH - archR * 0.95}
            stroke="#D97706"
            strokeWidth="1.2"
          />
          <text
            x={x0 + drawW / 2 + archR * 0.72}
            y={y0 + drawH - archR * 1.02}
            fill="#B45309"
            fontSize="10"
            fontWeight="700"
          >
            R{toFaDigits(row.radiusMm ?? 100)}
          </text>
        </g>
      )}

      {row.kind === "corner_miter" && (
        <g>
          <polygon
            points={`${x0 + drawW},${y0} ${x0 + drawW + miterPx},${y0 + 10} ${x0 + drawW + miterPx},${y0 + drawH - 10} ${x0 + drawW},${y0 + drawH}`}
            fill="rgba(56, 178, 172, 0.14)"
            stroke="#38B2AC"
            strokeWidth="1.2"
          />
          <line
            x1={x0 + drawW - 10}
            y1={y0}
            x2={x0 + drawW - 10}
            y2={y0 + drawH}
            stroke="#71717A"
            strokeWidth="0.9"
            strokeDasharray="3 3"
          />
          <text
            x={x0 + drawW + miterPx / 2}
            y={y0 + drawH / 2}
            textAnchor="middle"
            fill="#0F766E"
            fontSize="9.5"
            fontWeight="700"
          >
            {toFaDigits(row.miterAngleDeg ?? 45)}°
          </text>
        </g>
      )}

      {/* Edge-Band Strokes (L1=right, L2=left, W1=top, W2=bottom) */}
      <line x1={x0 + drawW} y1={y0} x2={x0 + drawW} y2={y0 + drawH} {...l1} />
      <line x1={x0} y1={y0} x2={x0} y2={y0 + drawH} {...l2} />
      <line x1={x0} y1={y0} x2={x0 + drawW} y2={y0} {...w1} />
      {row.kind !== "hood_arch" && (
        <line x1={x0} y1={y0 + drawH} x2={x0 + drawW} y2={y0 + drawH} {...w2} />
      )}

      {/* Edge Labels */}
      <text x={x0 + drawW + 8} y={y0 + drawH / 2 - 10} fill="#71717A" fontSize="8.5" fontFamily="monospace">
        L1:{toFaDigits(row.edges.L1)}
      </text>
      <text x={x0 - 26} y={y0 + drawH / 2 - 10} fill="#71717A" fontSize="8.5" fontFamily="monospace">
        L2:{toFaDigits(row.edges.L2)}
      </text>
      <text x={x0 + drawW / 2} y={y0 - 7} textAnchor="middle" fill="#71717A" fontSize="8.5" fontFamily="monospace">
        W1:{toFaDigits(row.edges.W1)}
      </text>
      <text x={x0 + drawW / 2} y={y0 + drawH + 14} textAnchor="middle" fill="#71717A" fontSize="8.5" fontFamily="monospace">
        W2:{toFaDigits(row.edges.W2)}
      </text>

      {/* Outer Dimension Callouts */}
      {/* Width Dimension (Top) */}
      <g>
        <line x1={x0} y1={y0 - 26} x2={x0 + drawW} y2={y0 - 26} stroke="#3F3F46" strokeWidth="1" />
        <line x1={x0} y1={y0 - 31} x2={x0} y2={y0 - 21} stroke="#3F3F46" strokeWidth="1" />
        <line x1={x0 + drawW} y1={y0 - 31} x2={x0 + drawW} y2={y0 - 21} stroke="#3F3F46" strokeWidth="1" />
        <rect x={x0 + drawW / 2 - 28} y={y0 - 35} width="56" height="16" rx="4" fill="#18181B" />
        <text
          x={x0 + drawW / 2}
          y={y0 - 27}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#FFFFFF"
          fontSize="9.5"
          fontWeight="600"
        >
          {toFaDigits(row.widthMm)} mm
        </text>
      </g>

      {/* Height Dimension (Left) */}
      <g>
        <line x1={x0 - 38} y1={y0} x2={x0 - 38} y2={y0 + drawH} stroke="#3F3F46" strokeWidth="1" />
        <line x1={x0 - 43} y1={y0} x2={x0 - 33} y2={y0} stroke="#3F3F46" strokeWidth="1" />
        <line x1={x0 - 43} y1={y0 + drawH} x2={x0 - 33} y2={y0 + drawH} stroke="#3F3F46" strokeWidth="1" />
        <rect x={x0 - 66} y={y0 + drawH / 2 - 8} width="56" height="16" rx="4" fill="#18181B" />
        <text
          x={x0 - 38}
          y={y0 + drawH / 2}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#FFFFFF"
          fontSize="9.5"
          fontWeight="600"
        >
          {toFaDigits(row.heightMm)} mm
        </text>
      </g>
    </svg>
  );
}
