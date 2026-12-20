"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Columns3,
  Copy,
  Cpu,
  Grid3X3,
  LayoutPanelLeft,
  Magnet,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  Ruler,
  Scissors,
  Trash2,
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

type StudioTab = "studio" | "nesting";
type LayoutRatio = "fast" | "balanced" | "canvas";

const LAYOUT_RATIO_META: Record<
  LayoutRatio,
  { labelFa: string; gridClass: string }
> = {
  fast: {
    labelFa: "ورود سریع",
    gridClass: "lg:grid-cols-[1.45fr_1fr]",
  },
  balanced: {
    labelFa: "متعادل CAD",
    gridClass: "lg:grid-cols-[1fr_1.45fr]",
  },
  canvas: {
    labelFa: "بوم بزرگ",
    gridClass: "lg:grid-cols-[296px_1fr]",
  },
};

const ROW_KIND_PRESETS: Record<
  StudioRowKind,
  {
    kindLabelFa: string;
    defaultTitleFa: string;
    codePrefix: string;
    heightMm: number;
    widthMm: number;
    thicknessMm: number;
    cncRequired: boolean;
    extra: Partial<StudioParametricRow>;
  }
> = {
  col_stave: {
    kindLabelFa: "ستون شیاردار",
    defaultTitleFa: "ستون شیاردار جدید",
    codePrefix: "STV",
    heightMm: 2200,
    widthMm: 400,
    thicknessMm: 16,
    cncRequired: true,
    extra: { stavesCount: 6 },
  },
  door_frame: {
    kindLabelFa: "درب قاب‌دار",
    defaultTitleFa: "درب قاب‌دار جدید",
    codePrefix: "DRF",
    heightMm: 720,
    widthMm: 447,
    thicknessMm: 18,
    cncRequired: true,
    extra: { frameWidthMm: 55 },
  },
  hood_arch: {
    kindLabelFa: "هلال هود",
    defaultTitleFa: "هلال هود قوسی جدید",
    codePrefix: "HOD",
    heightMm: 900,
    widthMm: 600,
    thicknessMm: 18,
    cncRequired: true,
    extra: { radiusMm: 100 },
  },
  coffeebar_glass: {
    kindLabelFa: "نما شیشه‌خور",
    defaultTitleFa: "نمای شیشه‌خور جدید",
    codePrefix: "CFB",
    heightMm: 850,
    widthMm: 550,
    thicknessMm: 18,
    cncRequired: true,
    extra: { frameWidthMm: 65 },
  },
  corner_miter: {
    kindLabelFa: "ستون فارسی‌بر",
    defaultTitleFa: "ستون فارسی‌بر ۴۵°",
    codePrefix: "MTR",
    heightMm: 2400,
    widthMm: 180,
    thicknessMm: 18,
    cncRequired: false,
    extra: { miterAngleDeg: 45 },
  },
};

const NESTING_TONE_COLORS: Record<
  NestingPlacedPart["tone"],
  { fill: string; stroke: string; text: string; badge: string }
> = {
  sky: {
    fill: "rgba(56, 189, 248, 0.24)",
    stroke: "#38BDF8",
    text: "#E0F2FE",
    badge: "bg-[#E0F2FE] text-[#075985] border-[#7DD3FC]",
  },
  amber: {
    fill: "rgba(245, 158, 11, 0.25)",
    stroke: "#F59E0B",
    text: "#FEF3C7",
    badge: "bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]",
  },
  emerald: {
    fill: "rgba(16, 185, 129, 0.24)",
    stroke: "#10B981",
    text: "#D1FAE5",
    badge: "bg-[#D1FAE5] text-[#065F46] border-[#6EE7B7]",
  },
  violet: {
    fill: "rgba(167, 139, 250, 0.26)",
    stroke: "#A78BFA",
    text: "#EDE9FE",
    badge: "bg-[#EDE9FE] text-[#5B21B6] border-[#C4B5FD]",
  },
};

function edgeStrokeColor(mm: number): string {
  if (mm >= 2) return "#F59E0B";
  if (mm >= 1) return "#38BDF8";
  return "#475569";
}

function edgeLabelShort(mm: number): string {
  if (mm === 0) return "بدون نوار";
  return `${toFaDigits(mm)} میل`;
}

export function ImpeccableDesignStudio() {
  const [activeTab, setActiveTab] = useState<StudioTab>("studio");
  const [layoutRatio, setLayoutRatio] = useState<LayoutRatio>("balanced");
  const [rows, setRows] = useState<StudioParametricRow[]>(
    () => INITIAL_STUDIO_ROWS,
  );
  const [selectedRowId, setSelectedRowId] = useState<string>(
    INITIAL_STUDIO_ROWS[0]?.rowId ?? "",
  );
  const [newRowKind, setNewRowKind] = useState<StudioRowKind>("door_frame");

  // CAD Canvas controls
  const [showGrid, setShowGrid] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [zoom, setZoom] = useState(1);

  // Nesting controls
  const [selectedSheetId, setSelectedSheetId] = useState<string>(
    NESTING_SHEETS[0]?.sheetId ?? "",
  );
  const [activePartId, setActivePartId] = useState<string | null>(
    NESTING_SHEETS[0]?.parts[0]?.partId ?? null,
  );

  const selectedRow = useMemo(
    () => rows.find((r) => r.rowId === selectedRowId) ?? rows[0] ?? null,
    [rows, selectedRowId],
  );

  const projectTotals = useMemo(() => {
    const totalPieces = rows.reduce((sum, r) => sum + r.qty, 0);
    const totalAreaSqm = rows.reduce((sum, r) => sum + computeRowAreaSqm(r), 0);
    const cncRows = rows.filter((r) => r.cncRequired).length;
    const warningCount = rows.filter((r) => Boolean(r.warningFa)).length;
    return {
      totalRows: rows.length,
      totalPieces,
      totalAreaSqm: Number(totalAreaSqm.toFixed(2)),
      cncRows,
      warningCount,
    };
  }, [rows]);

  const updateSelectedRow = (patch: Partial<StudioParametricRow>) => {
    if (!selectedRow) return;
    setRows((prev) =>
      prev.map((row) =>
        row.rowId === selectedRow.rowId ? { ...row, ...patch } : row,
      ),
    );
  };

  const updateEdgeBand = (side: keyof EdgeBandSides, value: number) => {
    if (!selectedRow) return;
    updateSelectedRow({
      edges: {
        ...selectedRow.edges,
        [side]: value,
      },
    });
  };

  const stepDimension = (
    field: "heightMm" | "widthMm",
    deltaDirection: 1 | -1,
  ) => {
    if (!selectedRow) return;
    const step = snapEnabled ? 5 : 1;
    const raw = selectedRow[field] + deltaDirection * step;
    const snapped = snapEnabled ? Math.round(raw / 5) * 5 : raw;
    const clamped = Math.max(80, Math.min(2800, snapped));
    updateSelectedRow({ [field]: clamped });
  };

  const handleNumberInput = (
    field: "heightMm" | "widthMm" | "thicknessMm" | "qty",
    value: string,
  ) => {
    if (!selectedRow) return;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    if (field === "qty") {
      updateSelectedRow({ qty: Math.max(1, Math.min(200, Math.round(parsed))) });
      return;
    }
    if (field === "thicknessMm") {
      updateSelectedRow({
        thicknessMm: Math.max(3, Math.min(50, Math.round(parsed))),
      });
      return;
    }
    const clamped = Math.max(80, Math.min(2800, Math.round(parsed)));
    updateSelectedRow({ [field]: clamped });
  };

  const handleAddRow = () => {
    const preset = ROW_KIND_PRESETS[newRowKind];
    const nextOrder = rows.length + 1;
    const padded = String(nextOrder).padStart(2, "0");
    const newRow: StudioParametricRow = {
      rowId: `row-custom-${nextOrder}-${rows.length}`,
      rowOrder: nextOrder,
      code: `${preset.codePrefix}-${padded}`,
      titleFa: preset.defaultTitleFa,
      kind: newRowKind,
      kindLabelFa: preset.kindLabelFa,
      heightMm: preset.heightMm,
      widthMm: preset.widthMm,
      thicknessMm: preset.thicknessMm,
      qty: 1,
      edges: { L1: 2, L2: 2, W1: 2, W2: 2 },
      coatingFa: STUDIO_PROJECT_META.coating,
      cncRequired: preset.cncRequired,
      ...preset.extra,
    };
    setRows((prev) => [...prev, newRow]);
    setSelectedRowId(newRow.rowId);
  };

  const handleDuplicateRow = (source: StudioParametricRow) => {
    const nextOrder = rows.length + 1;
    const copy: StudioParametricRow = {
      ...source,
      rowId: `${source.rowId}-copy-${nextOrder}`,
      rowOrder: nextOrder,
      code: `${source.code}-C`,
      titleFa: `${source.titleFa} (کپی)`,
      edges: { ...source.edges },
    };
    setRows((prev) => [...prev, copy]);
    setSelectedRowId(copy.rowId);
  };

  const handleDeleteRow = (rowId: string) => {
    if (rows.length <= 1) return;
    setRows((prev) => {
      const next = prev
        .filter((r) => r.rowId !== rowId)
        .map((r, idx) => ({ ...r, rowOrder: idx + 1 }));
      if (selectedRowId === rowId && next[0]) {
        setSelectedRowId(next[0].rowId);
      }
      return next;
    });
  };

  const handleResetRows = () => {
    setRows(INITIAL_STUDIO_ROWS);
    setSelectedRowId(INITIAL_STUDIO_ROWS[0]?.rowId ?? "");
    setZoom(1);
  };

  // CAD SVG geometry computation
  const cadGeometry = useMemo(() => {
    if (!selectedRow) return null;
    const svgW = 580;
    const svgH = 420;
    const padX = 110;
    const padY = 74;
    const availW = svgW - padX * 2;
    const availH = svgH - padY * 2;
    const baseScale = Math.min(
      availW / Math.max(1, selectedRow.widthMm),
      availH / Math.max(1, selectedRow.heightMm),
    );
    const scale = baseScale * zoom;
    const partW = selectedRow.widthMm * scale;
    const partH = selectedRow.heightMm * scale;
    const x = (svgW - partW) / 2;
    const y = (svgH - partH) / 2;

    return { svgW, svgH, scale, partW, partH, x, y };
  }, [selectedRow, zoom]);

  const activeNestingSheet = useMemo(
    () =>
      NESTING_SHEETS.find((s) => s.sheetId === selectedSheetId) ??
      NESTING_SHEETS[0],
    [selectedSheetId],
  );

  const selectedNestingPart = useMemo(() => {
    if (!activeNestingSheet) return null;
    return (
      activeNestingSheet.parts.find((p) => p.partId === activePartId) ??
      activeNestingSheet.parts[0] ??
      null
    );
  }, [activeNestingSheet, activePartId]);

  return (
    <section
      dir="rtl"
      className="rounded-xl border border-[#D8D2C5] bg-[#F5F3ED] text-[#181C22] shadow-xs overflow-hidden"
    >
      {/* Committed Dark Drafting Workbench Header */}
      <header className="bg-[#1A212B] text-[#F5F3ED] px-4 py-3.5 sm:px-5 border-b border-[#2B3544]">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base sm:text-lg font-semibold tracking-tight text-white">
                استودیو طراحی پارامتریک و برش
              </h2>
              <span className="font-mono text-xs rounded bg-[#25303F] border border-[#38495E] px-2 py-0.5 text-[#99E2DC]">
                {STUDIO_PROJECT_META.draftCode}
              </span>
              <span className="text-xs text-[#A8B8CA] tabular-nums">
                {STUDIO_PROJECT_META.autosaveLabel}
              </span>
            </div>
            <p className="text-xs text-[#A9B7C9]">
              {STUDIO_PROJECT_META.projectTitle} · مشتری:{" "}
              {STUDIO_PROJECT_META.customerName} ·{" "}
              {STUDIO_PROJECT_META.materialType} ({STUDIO_PROJECT_META.coating})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Live Totals Pill */}
            <div className="rounded-lg bg-[#11161D] border border-[#2C3747] px-3 py-1.5 text-xs text-[#D5E0EC] flex items-center gap-2.5 tabular-nums">
              <span>{toFaDigits(projectTotals.totalRows)} ردیف</span>
              <span className="text-[#51637A]">·</span>
              <span>{toFaDigits(projectTotals.totalPieces)} قطعه</span>
              <span className="text-[#51637A]">·</span>
              <strong className="text-[#5EEAD4]">
                {toFaDigits(projectTotals.totalAreaSqm)} م²
              </strong>
            </div>

            {/* Primary View Switcher */}
            <div
              role="tablist"
              aria-label="حالت استودیو"
              className="inline-flex rounded-lg bg-[#11161D] p-1 border border-[#2C3747]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "studio"}
                onClick={() => setActiveTab("studio")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  activeTab === "studio"
                    ? "bg-[#0F766E] text-white"
                    : "text-[#B6C3D4] hover:text-white hover:bg-[#1E2733]",
                )}
              >
                <Ruler className="size-3.5" />
                استودیو طراحی
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "nesting"}
                onClick={() => setActiveTab("nesting")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  activeTab === "nesting"
                    ? "bg-[#0F766E] text-white"
                    : "text-[#B6C3D4] hover:text-white hover:bg-[#1E2733]",
                )}
              >
                <Scissors className="size-3.5" />
                چیدمان و برش (Nesting)
              </button>
            </div>
          </div>
        </div>
      </header>

      {activeTab === "studio" ? (
        <>
          {/* Studio Secondary Toolbar: Layout Ratio Switcher + Row Creation */}
          <div className="bg-white border-b border-[#D8D2C5] px-4 py-2.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569]">
                <LayoutPanelLeft className="size-3.5 text-[#0F766E]" />
                نسبت چیدمان:
              </span>
              <div className="inline-flex rounded-lg border border-[#D4CEC2] bg-[#FAF8F4] p-0.5">
                {(["fast", "balanced", "canvas"] as const).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setLayoutRatio(ratio)}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                      layoutRatio === ratio
                        ? "bg-[#1A212B] text-white"
                        : "text-[#3D4652] hover:bg-[#ECE8DF]",
                    )}
                  >
                    {LAYOUT_RATIO_META[ratio].labelFa}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={newRowKind}
                onChange={(e) => setNewRowKind(e.target.value as StudioRowKind)}
                aria-label="نوع ردیف جدید"
                className="rounded-lg border border-[#D4CEC2] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#181C22] focus:outline-none focus:border-[#0F766E]"
              >
                {(Object.keys(ROW_KIND_PRESETS) as StudioRowKind[]).map(
                  (kindKey) => (
                    <option key={kindKey} value={kindKey}>
                      {ROW_KIND_PRESETS[kindKey].kindLabelFa}
                    </option>
                  ),
                )}
              </select>

              <button
                type="button"
                onClick={handleAddRow}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0C625B] cursor-pointer"
              >
                <Plus className="size-3.5" />
                افزودن ردیف
              </button>

              <button
                type="button"
                onClick={handleResetRows}
                className="inline-flex items-center gap-1 rounded-lg border border-[#CFC8B9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#333B48] hover:bg-[#FAF8F4] cursor-pointer"
              >
                <RotateCcw className="size-3.5" />
                بازنشانی
              </button>
            </div>
          </div>

          {/* Resizable Split Workspace */}
          <div
            className={cn(
              "p-4 sm:p-5 grid grid-cols-1 gap-4 items-start",
              LAYOUT_RATIO_META[layoutRatio].gridClass,
            )}
          >
            {/* LEFT/START PANE: Parametric Rows List */}
            <div className="rounded-lg border border-[#D8D2C5] bg-white overflow-hidden">
              <div className="px-3.5 py-2.5 bg-[#FAF8F4] border-b border-[#E5E0D5] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Columns3 className="size-3.5 text-[#0F766E]" />
                  <h3 className="text-xs font-semibold text-[#181C22]">
                    فهرست قطعات پارامتریک ({toFaDigits(rows.length)})
                  </h3>
                </div>
                {projectTotals.warningCount > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded border border-[#F2D5A7] bg-[#FDF3E3] px-2 py-0.5 text-[11px] font-medium text-[#8A4D09]">
                    <AlertTriangle className="size-3" />
                    {toFaDigits(projectTotals.warningCount)} هشدار ساخت
                  </span>
                ) : null}
              </div>

              <div className="divide-y divide-[#ECE7DC]">
                {rows.map((row) => {
                  const isSelected = selectedRow?.rowId === row.rowId;
                  const areaSqm = computeRowAreaSqm(row);
                  const compactMode = layoutRatio === "canvas";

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
                        "w-full text-start px-3.5 py-2.5 transition-colors cursor-pointer",
                        isSelected
                          ? "bg-[#EDF6F5] ring-1 ring-inset ring-[#0F766E]"
                          : "bg-white hover:bg-[#FAF8F4]",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[11px] font-semibold bg-[#EFECE4] text-[#181C22] px-1.5 py-0.5 rounded tabular-nums">
                              {toFaDigits(row.rowOrder)}. {row.code}
                            </span>
                            <span className="text-[11px] text-[#525B68] bg-[#FAF8F4] border border-[#E2DDD2] rounded px-1.5 py-0.5">
                              {row.kindLabelFa}
                            </span>
                            {row.cncRequired ? (
                              <span className="inline-flex items-center gap-0.5 rounded bg-[#F2ECFA] text-[#562B91] border border-[#D8C7F0] px-1.5 py-0.5 text-[10px] font-semibold">
                                <Cpu className="size-2.5" />
                                CNC
                              </span>
                            ) : null}
                            {row.warningFa ? (
                              <span
                                title={row.warningFa}
                                className="inline-flex items-center gap-0.5 rounded bg-[#FDF3E3] text-[#9A4D09] border border-[#F2D5A7] px-1.5 py-0.5 text-[10px] font-semibold"
                              >
                                <AlertTriangle className="size-2.5" />
                                هشدار
                              </span>
                            ) : null}
                          </div>

                          <div className="text-sm font-semibold text-[#181C22] truncate">
                            {row.titleFa}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#475569] tabular-nums">
                            <span className="font-mono">
                              {toFaDigits(row.heightMm)} ×{" "}
                              {toFaDigits(row.widthMm)} ×{" "}
                              {toFaDigits(row.thicknessMm)} میل
                            </span>
                            <span>{toFaDigits(row.qty)} عدد</span>
                            <span className="font-semibold text-[#0F766E]">
                              {toFaDigits(areaSqm)} م²
                            </span>
                          </div>
                        </div>

                        {!compactMode ? (
                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleDuplicateRow(row)}
                              title="تکثیر ردیف"
                              aria-label={`تکثیر ${row.titleFa}`}
                              className="p-1.5 rounded border border-[#E2DDD2] bg-white text-[#475569] hover:text-[#181C22] hover:bg-[#FAF8F4] cursor-pointer"
                            >
                              <Copy className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={rows.length <= 1}
                              onClick={() => handleDeleteRow(row.rowId)}
                              title="حذف ردیف"
                              aria-label={`حذف ${row.titleFa}`}
                              className="p-1.5 rounded border border-[#E2DDD2] bg-white text-[#991B1B] hover:bg-[#FEF2F2] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        ) : null}
                      </div>

                      {!compactMode ? (
                        <div className="mt-2 pt-1.5 border-t border-[#EFECE4] flex flex-wrap items-center gap-2 text-[11px] text-[#5C6674] tabular-nums">
                          <span>نوار لبه:</span>
                          <span>L1:{toFaDigits(row.edges.L1)}</span>
                          <span>L2:{toFaDigits(row.edges.L2)}</span>
                          <span>W1:{toFaDigits(row.edges.W1)}</span>
                          <span>W2:{toFaDigits(row.edges.W2)}</span>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* RIGHT/END PANE: 2D CAD Canvas + Live Parametric Inspector */}
            {selectedRow && cadGeometry ? (
              <div className="space-y-4">
                {/* 2D SVG CAD Viewport */}
                <div className="rounded-lg border border-[#2C3645] bg-[#121820] text-[#E6EDF5] overflow-hidden">
                  {/* CAD Canvas Toolbar */}
                  <div className="px-3.5 py-2.5 bg-[#18202B] border-b border-[#2A3545] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#5EEAD4]">
                        {selectedRow.code}
                      </span>
                      <span className="text-xs font-medium text-white">
                        {selectedRow.titleFa}
                      </span>
                      <span className="text-[11px] text-[#94A3B8] tabular-nums">
                        ({selectedRow.kindLabelFa})
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowGrid((prev) => !prev)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium border transition-colors cursor-pointer",
                          showGrid
                            ? "bg-[#1E2E3E] border-[#38BDF8]/50 text-[#7DD3FC]"
                            : "bg-[#121820] border-[#2E3A4C] text-[#94A3B8] hover:text-white",
                        )}
                      >
                        <Grid3X3 className="size-3" />
                        شبکه
                      </button>

                      <button
                        type="button"
                        onClick={() => setSnapEnabled((prev) => !prev)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium border transition-colors cursor-pointer",
                          snapEnabled
                            ? "bg-[#1E2F2D] border-[#5EEAD4]/50 text-[#5EEAD4]"
                            : "bg-[#121820] border-[#2E3A4C] text-[#94A3B8] hover:text-white",
                        )}
                      >
                        <Magnet className="size-3" />
                        اسنپ ۵ میل
                      </button>

                      <div className="inline-flex items-center rounded border border-[#2E3A4C] bg-[#121820]">
                        <button
                          type="button"
                          onClick={() =>
                            setZoom((z) =>
                              Math.max(0.6, Number((z - 0.15).toFixed(2))),
                            )
                          }
                          aria-label="کوچک‌نمایی"
                          className="p-1.5 text-[#CBD5E1] hover:text-white cursor-pointer"
                        >
                          <Minus className="size-3" />
                        </button>
                        <span className="px-1.5 font-mono text-[11px] text-[#E2E8F0] tabular-nums">
                          {toFaDigits(Math.round(zoom * 100))}٪
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setZoom((z) =>
                              Math.min(1.6, Number((z + 0.15).toFixed(2))),
                            )
                          }
                          aria-label="بزرگ‌نمایی"
                          className="p-1.5 text-[#CBD5E1] hover:text-white cursor-pointer"
                        >
                          <Plus className="size-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setZoom(1)}
                          title="انطباق با بوم (Fit)"
                          className="px-2 py-1 border-s border-[#2E3A4C] text-[10px] font-medium text-[#99E2DC] hover:text-white cursor-pointer"
                        >
                          Fit
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Interactive CAD SVG Surface */}
                  <div className="relative p-2 sm:p-3">
                    <svg
                      viewBox={`0 0 ${cadGeometry.svgW} ${cadGeometry.svgH}`}
                      className="w-full h-[300px] sm:h-[340px] select-none"
                      role="img"
                      aria-label={`نقشه دوبعدی ${selectedRow.titleFa}`}
                    >
                      <defs>
                        <pattern
                          id="impeccable-cad-grid-minor"
                          width="20"
                          height="20"
                          patternUnits="userSpaceOnUse"
                        >
                          <path
                            d="M 20 0 L 0 0 0 20"
                            fill="none"
                            stroke="rgba(148, 163, 184, 0.12)"
                            strokeWidth="0.7"
                          />
                        </pattern>
                        <pattern
                          id="impeccable-cad-grid-major"
                          width="100"
                          height="100"
                          patternUnits="userSpaceOnUse"
                        >
                          <rect
                            width="100"
                            height="100"
                            fill="url(#impeccable-cad-grid-minor)"
                          />
                          <path
                            d="M 100 0 L 0 0 0 100"
                            fill="none"
                            stroke="rgba(148, 163, 184, 0.24)"
                            strokeWidth="1"
                          />
                        </pattern>
                        <pattern
                          id="impeccable-glass-hatch"
                          width="12"
                          height="12"
                          patternUnits="userSpaceOnUse"
                          patternTransform="rotate(45)"
                        >
                          <line
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="12"
                            stroke="rgba(125, 211, 252, 0.28)"
                            strokeWidth="1.2"
                          />
                        </pattern>
                        <pattern
                          id="impeccable-miter-hatch"
                          width="8"
                          height="8"
                          patternUnits="userSpaceOnUse"
                          patternTransform="rotate(-45)"
                        >
                          <line
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="8"
                            stroke="rgba(245, 158, 11, 0.45)"
                            strokeWidth="1.2"
                          />
                        </pattern>
                      </defs>

                      {/* Background CAD Grid */}
                      {showGrid ? (
                        <rect
                          x="0"
                          y="0"
                          width={cadGeometry.svgW}
                          height={cadGeometry.svgH}
                          fill="url(#impeccable-cad-grid-major)"
                        />
                      ) : null}

                      {/* Main Part Body */}
                      {(() => {
                        const { x, y, partW, partH, scale } = cadGeometry;
                        const rx = x;
                        const ry = y;
                        const rRight = rx + partW;
                        const rBottom = ry + partH;

                        // Kind-specific internal geometry
                        const staves = Math.max(
                          2,
                          Math.min(12, selectedRow.stavesCount ?? 6),
                        );
                        const framePx = Math.min(
                          partW * 0.32,
                          partH * 0.32,
                          Math.max(8, (selectedRow.frameWidthMm ?? 55) * scale),
                        );
                        const archR = Math.min(
                          partW * 0.45,
                          partH * 0.65,
                          Math.max(14, (selectedRow.radiusMm ?? 100) * scale),
                        );
                        const miterW = Math.min(partW * 0.28, 18);

                        return (
                          <g>
                            {/* MDF Base Fill */}
                            {selectedRow.kind === "hood_arch" ? (
                              <path
                                d={`M ${rx} ${ry} L ${rRight} ${ry} L ${rRight} ${rBottom} L ${rRight - partW * 0.14} ${rBottom} Q ${rx + partW / 2} ${rBottom - archR * 1.15} ${rx + partW * 0.14} ${rBottom} L ${rx} ${rBottom} Z`}
                                fill="#C9A36B"
                                fillOpacity="0.24"
                                stroke="#E5C38A"
                                strokeWidth="1.6"
                              />
                            ) : (
                              <rect
                                x={rx}
                                y={ry}
                                width={partW}
                                height={partH}
                                fill="#C9A36B"
                                fillOpacity="0.22"
                                stroke="#E5C38A"
                                strokeWidth="1.5"
                              />
                            )}

                            {/* 1. col_stave: 6 vertical grooves */}
                            {selectedRow.kind === "col_stave" &&
                              Array.from({ length: staves }).map((_, idx) => {
                                const segW = partW / staves;
                                const grooveX = rx + segW * (idx + 0.5);
                                const slotW = Math.max(2, segW * 0.28);
                                return (
                                  <g key={`stave-${idx}`}>
                                    {idx > 0 ? (
                                      <line
                                        x1={rx + segW * idx}
                                        y1={ry + 4}
                                        x2={rx + segW * idx}
                                        y2={rBottom - 4}
                                        stroke="#94A3B8"
                                        strokeOpacity="0.35"
                                        strokeDasharray="3 3"
                                        strokeWidth="0.8"
                                      />
                                    ) : null}
                                    <rect
                                      x={grooveX - slotW / 2}
                                      y={ry + 6}
                                      width={slotW}
                                      height={Math.max(8, partH - 12)}
                                      fill="#0F172A"
                                      fillOpacity="0.55"
                                      stroke="#E5C38A"
                                      strokeOpacity="0.7"
                                      strokeWidth="0.8"
                                    />
                                  </g>
                                );
                              })}

                            {/* 2. door_frame: inner frame rail */}
                            {selectedRow.kind === "door_frame" ? (
                              <g>
                                <rect
                                  x={rx + framePx}
                                  y={ry + framePx}
                                  width={Math.max(10, partW - framePx * 2)}
                                  height={Math.max(10, partH - framePx * 2)}
                                  fill="#121820"
                                  fillOpacity="0.45"
                                  stroke="#E5C38A"
                                  strokeWidth="1.2"
                                />
                                <rect
                                  x={rx + framePx + 4}
                                  y={ry + framePx + 4}
                                  width={Math.max(6, partW - (framePx + 4) * 2)}
                                  height={Math.max(
                                    6,
                                    partH - (framePx + 4) * 2,
                                  )}
                                  fill="none"
                                  stroke="#94A3B8"
                                  strokeOpacity="0.6"
                                  strokeWidth="0.8"
                                />
                                {/* Miter corner lines */}
                                <line
                                  x1={rx}
                                  y1={ry}
                                  x2={rx + framePx}
                                  y2={ry + framePx}
                                  stroke="#E5C38A"
                                  strokeOpacity="0.4"
                                  strokeWidth="0.8"
                                />
                                <line
                                  x1={rRight}
                                  y1={ry}
                                  x2={rRight - framePx}
                                  y2={ry + framePx}
                                  stroke="#E5C38A"
                                  strokeOpacity="0.4"
                                  strokeWidth="0.8"
                                />
                                <line
                                  x1={rx}
                                  y1={rBottom}
                                  x2={rx + framePx}
                                  y2={rBottom - framePx}
                                  stroke="#E5C38A"
                                  strokeOpacity="0.4"
                                  strokeWidth="0.8"
                                />
                                <line
                                  x1={rRight}
                                  y1={rBottom}
                                  x2={rRight - framePx}
                                  y2={rBottom - framePx}
                                  stroke="#E5C38A"
                                  strokeOpacity="0.4"
                                  strokeWidth="0.8"
                                />
                              </g>
                            ) : null}

                            {/* 3. hood_arch: radius construction & callout */}
                            {selectedRow.kind === "hood_arch" ? (
                              <g>
                                <line
                                  x1={rx + partW / 2}
                                  y1={rBottom - archR * 0.58}
                                  x2={rx + partW * 0.72}
                                  y2={rBottom - archR * 0.25}
                                  stroke="#38BDF8"
                                  strokeWidth="1.2"
                                  strokeDasharray="3 2"
                                />
                                <circle
                                  cx={rx + partW / 2}
                                  cy={rBottom - archR * 0.58}
                                  r="2.5"
                                  fill="#38BDF8"
                                />
                                <text
                                  x={rx + partW / 2}
                                  y={rBottom - archR * 0.68}
                                  textAnchor="middle"
                                  fill="#7DD3FC"
                                  fontSize="11"
                                  fontFamily="monospace"
                                >
                                  R{toFaDigits(selectedRow.radiusMm ?? 100)}
                                </text>
                              </g>
                            ) : null}

                            {/* 4. coffeebar_glass: glass aperture cutout */}
                            {selectedRow.kind === "coffeebar_glass" ? (
                              <g>
                                <rect
                                  x={rx + framePx}
                                  y={ry + framePx}
                                  width={Math.max(12, partW - framePx * 2)}
                                  height={Math.max(12, partH - framePx * 2)}
                                  fill="url(#impeccable-glass-hatch)"
                                  stroke="#38BDF8"
                                  strokeWidth="1.4"
                                />
                                <rect
                                  x={rx + framePx}
                                  y={ry + framePx}
                                  width={Math.max(12, partW - framePx * 2)}
                                  height={Math.max(12, partH - framePx * 2)}
                                  fill="rgba(56, 189, 248, 0.14)"
                                />
                                <text
                                  x={rx + partW / 2}
                                  y={ry + partH / 2 + 4}
                                  textAnchor="middle"
                                  fill="#BAE6FD"
                                  fontSize="11"
                                >
                                  برش شیشه‌خور
                                </text>
                              </g>
                            ) : null}

                            {/* 5. corner_miter: 45-deg chamfered profile */}
                            {selectedRow.kind === "corner_miter" ? (
                              <g>
                                <rect
                                  x={rRight - miterW}
                                  y={ry}
                                  width={miterW}
                                  height={partH}
                                  fill="url(#impeccable-miter-hatch)"
                                  stroke="#F59E0B"
                                  strokeWidth="1.1"
                                />
                                <line
                                  x1={rRight - miterW}
                                  y1={ry}
                                  x2={rRight - miterW}
                                  y2={rBottom}
                                  stroke="#F59E0B"
                                  strokeWidth="1.2"
                                />
                                <text
                                  x={rRight - miterW - 6}
                                  y={ry + 18}
                                  textAnchor="end"
                                  fill="#FCD34D"
                                  fontSize="11"
                                  fontFamily="monospace"
                                >
                                  {toFaDigits(selectedRow.miterAngleDeg ?? 45)}°
                                  فارسی
                                </text>
                              </g>
                            ) : null}

                            {/* Edge-band thickness indicators around the 4 sides */}
                            {/* W1 Top */}
                            <line
                              x1={rx}
                              y1={ry - 6}
                              x2={rRight}
                              y2={ry - 6}
                              stroke={edgeStrokeColor(selectedRow.edges.W1)}
                              strokeWidth={selectedRow.edges.W1 > 0 ? 3 : 1.2}
                              strokeDasharray={
                                selectedRow.edges.W1 === 0 ? "4 3" : undefined
                              }
                            />
                            {/* W2 Bottom */}
                            <line
                              x1={rx}
                              y1={rBottom + 6}
                              x2={rRight}
                              y2={rBottom + 6}
                              stroke={edgeStrokeColor(selectedRow.edges.W2)}
                              strokeWidth={selectedRow.edges.W2 > 0 ? 3 : 1.2}
                              strokeDasharray={
                                selectedRow.edges.W2 === 0 ? "4 3" : undefined
                              }
                            />
                            {/* L1 Right */}
                            <line
                              x1={rRight + 6}
                              y1={ry}
                              x2={rRight + 6}
                              y2={rBottom}
                              stroke={edgeStrokeColor(selectedRow.edges.L1)}
                              strokeWidth={selectedRow.edges.L1 > 0 ? 3 : 1.2}
                              strokeDasharray={
                                selectedRow.edges.L1 === 0 ? "4 3" : undefined
                              }
                            />
                            {/* L2 Left */}
                            <line
                              x1={rx - 6}
                              y1={ry}
                              x2={rx - 6}
                              y2={rBottom}
                              stroke={edgeStrokeColor(selectedRow.edges.L2)}
                              strokeWidth={selectedRow.edges.L2 > 0 ? 3 : 1.2}
                              strokeDasharray={
                                selectedRow.edges.L2 === 0 ? "4 3" : undefined
                              }
                            />

                            {/* Width Dimension Line (Top) */}
                            <g>
                              <line
                                x1={rx}
                                y1={ry - 34}
                                x2={rx}
                                y2={ry - 14}
                                stroke="#64748B"
                                strokeWidth="1"
                              />
                              <line
                                x1={rRight}
                                y1={ry - 34}
                                x2={rRight}
                                y2={ry - 14}
                                stroke="#64748B"
                                strokeWidth="1"
                              />
                              <line
                                x1={rx}
                                y1={ry - 26}
                                x2={rRight}
                                y2={ry - 26}
                                stroke="#5EEAD4"
                                strokeWidth="1.2"
                              />
                              <rect
                                x={rx + partW / 2 - 44}
                                y={ry - 38}
                                width="88"
                                height="18"
                                rx="4"
                                fill="#121820"
                                stroke="#2E3A4C"
                              />
                              <text
                                x={rx + partW / 2}
                                y={ry - 25}
                                textAnchor="middle"
                                fill="#5EEAD4"
                                fontSize="11"
                                fontWeight="600"
                              >
                                {toFaDigits(selectedRow.widthMm)} mm
                              </text>
                            </g>

                            {/* Height Dimension Line (Left side of canvas) */}
                            <g>
                              <line
                                x1={rx - 36}
                                y1={ry}
                                x2={rx - 14}
                                y2={ry}
                                stroke="#64748B"
                                strokeWidth="1"
                              />
                              <line
                                x1={rx - 36}
                                y1={rBottom}
                                x2={rx - 14}
                                y2={rBottom}
                                stroke="#64748B"
                                strokeWidth="1"
                              />
                              <line
                                x1={rx - 28}
                                y1={ry}
                                x2={rx - 28}
                                y2={rBottom}
                                stroke="#5EEAD4"
                                strokeWidth="1.2"
                              />
                              <rect
                                x={rx - 74}
                                y={ry + partH / 2 - 10}
                                width="64"
                                height="20"
                                rx="4"
                                fill="#121820"
                                stroke="#2E3A4C"
                              />
                              <text
                                x={rx - 42}
                                y={ry + partH / 2 + 4}
                                textAnchor="middle"
                                fill="#5EEAD4"
                                fontSize="11"
                                fontWeight="600"
                              >
                                {toFaDigits(selectedRow.heightMm)} mm
                              </text>
                            </g>

                            {/* Edge-Band Legend Callouts */}
                            <text
                              x={rRight + 14}
                              y={ry + partH / 2 + 4}
                              textAnchor="start"
                              fill="#CBD5E1"
                              fontSize="10"
                            >
                              L1: {edgeLabelShort(selectedRow.edges.L1)}
                            </text>
                            <text
                              x={rx + partW / 2}
                              y={rBottom + 22}
                              textAnchor="middle"
                              fill="#CBD5E1"
                              fontSize="10"
                            >
                              W2: {edgeLabelShort(selectedRow.edges.W2)} · W1:{" "}
                              {edgeLabelShort(selectedRow.edges.W1)} · L2:{" "}
                              {edgeLabelShort(selectedRow.edges.L2)}
                            </text>
                          </g>
                        );
                      })()}
                    </svg>

                    {/* CAD Canvas Footer Telemetry */}
                    <div className="mt-1 pt-2 border-t border-[#232D3B] px-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#A9B7C9] tabular-nums">
                      <div className="flex flex-wrap items-center gap-3">
                        <span>
                          ضخامت: {toFaDigits(selectedRow.thicknessMm)} میل
                        </span>
                        <span>
                          تعداد: {toFaDigits(selectedRow.qty)} عدد
                        </span>
                        <span className="text-[#5EEAD4] font-semibold">
                          مساحت کل ردیف:{" "}
                          {toFaDigits(computeRowAreaSqm(selectedRow))} مترمربع
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <span className="size-2 rounded-full bg-[#F59E0B]" />
                          نوار ۲ میل
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="size-2 rounded-full bg-[#38BDF8]" />
                          نوار ۱ میل
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="size-2 rounded-full bg-[#64748B]" />
                          بدون نوار
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live Parametric Inspector */}
                <div className="rounded-lg border border-[#D8D2C5] bg-white p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECE7DC] pb-2.5">
                    <div>
                      <h3 className="text-xs font-semibold text-[#181C22]">
                        بازرس پارامتریک قطعه — {selectedRow.code}
                      </h3>
                      <p className="text-[11px] text-[#5C6674] mt-0.5">
                        هر تغییر بلافاصله در نقشه دوبعدی و متراژ کل محاسبه
                        می‌شود
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-[#0F766E] bg-[#E6F4F1] border border-[#B2DFD8] rounded-md px-2.5 py-1 tabular-nums">
                      مساحت:{" "}
                      {toFaDigits(computeRowAreaSqm(selectedRow))} م²
                    </span>
                  </div>

                  {selectedRow.warningFa ? (
                    <div className="rounded-lg border border-[#F2D5A7] bg-[#FDF3E3] px-3 py-2 text-xs text-[#8A4D09] flex items-center gap-2">
                      <AlertTriangle className="size-4 shrink-0" />
                      <span>{selectedRow.warningFa}</span>
                    </div>
                  ) : null}

                  {/* Primary Dimensions + Qty */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
                    {/* Height */}
                    <div>
                      <label
                        htmlFor="cad-height-input"
                        className="block font-medium text-[#333B48] mb-1"
                      >
                        ارتفاع (میلی‌متر)
                      </label>
                      <div className="flex items-center">
                        <button
                          type="button"
                          onClick={() => stepDimension("heightMm", -1)}
                          aria-label="کاهش ارتفاع"
                          className="rounded-s-md border border-[#CFC8B9] bg-[#FAF8F4] px-2 py-1.5 hover:bg-[#EFECE4] cursor-pointer"
                        >
                          <Minus className="size-3.5" />
                        </button>
                        <input
                          id="cad-height-input"
                          type="number"
                          min={80}
                          max={2800}
                          value={selectedRow.heightMm}
                          onChange={(e) =>
                            handleNumberInput("heightMm", e.target.value)
                          }
                          className="w-full border-y border-[#CFC8B9] bg-white px-2 py-1 text-center font-mono font-semibold text-[#181C22] tabular-nums focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => stepDimension("heightMm", 1)}
                          aria-label="افزایش ارتفاع"
                          className="rounded-e-md border border-[#CFC8B9] bg-[#FAF8F4] px-2 py-1.5 hover:bg-[#EFECE4] cursor-pointer"
                        >
                          <Plus className="size-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Width */}
                    <div>
                      <label
                        htmlFor="cad-width-input"
                        className="block font-medium text-[#333B48] mb-1"
                      >
                        عرض (میلی‌متر)
                      </label>
                      <div className="flex items-center">
                        <button
                          type="button"
                          onClick={() => stepDimension("widthMm", -1)}
                          aria-label="کاهش عرض"
                          className="rounded-s-md border border-[#CFC8B9] bg-[#FAF8F4] px-2 py-1.5 hover:bg-[#EFECE4] cursor-pointer"
                        >
                          <Minus className="size-3.5" />
                        </button>
                        <input
                          id="cad-width-input"
                          type="number"
                          min={80}
                          max={2800}
                          value={selectedRow.widthMm}
                          onChange={(e) =>
                            handleNumberInput("widthMm", e.target.value)
                          }
                          className="w-full border-y border-[#CFC8B9] bg-white px-2 py-1 text-center font-mono font-semibold text-[#181C22] tabular-nums focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => stepDimension("widthMm", 1)}
                          aria-label="افزایش عرض"
                          className="rounded-e-md border border-[#CFC8B9] bg-[#FAF8F4] px-2 py-1.5 hover:bg-[#EFECE4] cursor-pointer"
                        >
                          <Plus className="size-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Thickness */}
                    <div>
                      <label
                        htmlFor="cad-thickness-input"
                        className="block font-medium text-[#333B48] mb-1"
                      >
                        ضخامت (میل)
                      </label>
                      <input
                        id="cad-thickness-input"
                        type="number"
                        min={3}
                        max={50}
                        value={selectedRow.thicknessMm}
                        onChange={(e) =>
                          handleNumberInput("thicknessMm", e.target.value)
                        }
                        className="w-full rounded-md border border-[#CFC8B9] bg-white px-2.5 py-1.5 text-center font-mono font-semibold text-[#181C22] tabular-nums focus:outline-none focus:border-[#0F766E]"
                      />
                    </div>

                    {/* Qty */}
                    <div>
                      <label
                        htmlFor="cad-qty-input"
                        className="block font-medium text-[#333B48] mb-1"
                      >
                        تعداد
                      </label>
                      <input
                        id="cad-qty-input"
                        type="number"
                        min={1}
                        max={200}
                        value={selectedRow.qty}
                        onChange={(e) => handleNumberInput("qty", e.target.value)}
                        className="w-full rounded-md border border-[#CFC8B9] bg-white px-2.5 py-1.5 text-center font-mono font-semibold text-[#181C22] tabular-nums focus:outline-none focus:border-[#0F766E]"
                      />
                    </div>
                  </div>

                  {/* Edge Banding Matrix (L1, L2, W1, W2) + Kind-Specific Parameter */}
                  <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-4 pt-1">
                    <div>
                      <div className="text-xs font-medium text-[#333B48] mb-2">
                        نوار لبه چهار ضلع (۰ / ۱ / ۲ میلی‌متر)
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {(
                          [
                            { key: "L1", label: "طول ۱ (L1)" },
                            { key: "L2", label: "طول ۲ (L2)" },
                            { key: "W1", label: "عرض ۱ (W1)" },
                            { key: "W2", label: "عرض ۲ (W2)" },
                          ] as const
                        ).map((side) => {
                          const currentVal = selectedRow.edges[side.key];
                          return (
                            <div
                              key={side.key}
                              className="rounded-md border border-[#E2DDD2] bg-[#FAF8F4] p-2"
                            >
                              <div className="text-[11px] font-medium text-[#475569] mb-1.5">
                                {side.label}
                              </div>
                              <div className="grid grid-cols-3 gap-1">
                                {[0, 1, 2].map((mm) => (
                                  <button
                                    key={mm}
                                    type="button"
                                    onClick={() => updateEdgeBand(side.key, mm)}
                                    className={cn(
                                      "rounded py-1 text-[11px] font-mono font-semibold transition-colors cursor-pointer",
                                      currentVal === mm
                                        ? mm === 2
                                          ? "bg-[#D97706] text-white"
                                          : mm === 1
                                            ? "bg-[#0284C7] text-white"
                                            : "bg-[#334155] text-white"
                                        : "bg-white text-[#475569] border border-[#D8D2C5] hover:bg-[#EFECE4]",
                                    )}
                                  >
                                    {toFaDigits(mm)}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Parametric Detail & CNC Switch */}
                    <div className="rounded-md border border-[#E2DDD2] bg-[#FAF8F4] p-3 flex flex-col justify-between gap-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#333B48]">
                          عنوان قطعه
                        </span>
                        <input
                          type="text"
                          value={selectedRow.titleFa}
                          onChange={(e) =>
                            updateSelectedRow({ titleFa: e.target.value })
                          }
                          aria-label="عنوان قطعه"
                          className="w-44 rounded border border-[#CFC8B9] bg-white px-2 py-1 text-xs text-[#181C22] focus:outline-none focus:border-[#0F766E]"
                        />
                      </div>

                      {selectedRow.kind === "col_stave" ? (
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#333B48]">
                            تعداد لت/شیار
                          </span>
                          <input
                            type="number"
                            min={2}
                            max={12}
                            value={selectedRow.stavesCount ?? 6}
                            onChange={(e) =>
                              updateSelectedRow({
                                stavesCount: Math.max(
                                  2,
                                  Math.min(12, Number(e.target.value) || 6),
                                ),
                              })
                            }
                            className="w-20 rounded border border-[#CFC8B9] bg-white px-2 py-1 text-center font-mono tabular-nums"
                          />
                        </div>
                      ) : null}

                      {(selectedRow.kind === "door_frame" ||
                        selectedRow.kind === "coffeebar_glass") && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#333B48]">
                            پهنای قاب (میل)
                          </span>
                          <input
                            type="number"
                            min={30}
                            max={140}
                            value={selectedRow.frameWidthMm ?? 55}
                            onChange={(e) =>
                              updateSelectedRow({
                                frameWidthMm: Math.max(
                                  30,
                                  Math.min(140, Number(e.target.value) || 55),
                                ),
                              })
                            }
                            className="w-20 rounded border border-[#CFC8B9] bg-white px-2 py-1 text-center font-mono tabular-nums"
                          />
                        </div>
                      )}

                      {selectedRow.kind === "hood_arch" ? (
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#333B48]">
                            شعاع قوس R (میل)
                          </span>
                          <input
                            type="number"
                            min={30}
                            max={260}
                            value={selectedRow.radiusMm ?? 100}
                            onChange={(e) =>
                              updateSelectedRow({
                                radiusMm: Math.max(
                                  30,
                                  Math.min(260, Number(e.target.value) || 100),
                                ),
                              })
                            }
                            className="w-20 rounded border border-[#CFC8B9] bg-white px-2 py-1 text-center font-mono tabular-nums"
                          />
                        </div>
                      ) : null}

                      <div className="flex items-center justify-between pt-1 border-t border-[#E2DDD2]">
                        <span className="font-medium text-[#333B48]">
                          نیازمند ماشین‌کاری CNC
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedRow({
                              cncRequired: !selectedRow.cncRequired,
                            })
                          }
                          className={cn(
                            "rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer",
                            selectedRow.cncRequired
                              ? "bg-[#562B91] text-white border-[#562B91]"
                              : "bg-white text-[#475569] border-[#CFC8B9]",
                          )}
                        >
                          {selectedRow.cncRequired ? "فعال (CNC)" : "برش ساده"}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </>
      ) : (
        /* TAB 2: NESTING & CUTTING SHEET PLAN */
        <div className="p-4 sm:p-5 space-y-4">
          {/* Sheet Switcher & Efficiency Telemetry */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {NESTING_SHEETS.map((sheet) => {
                const active = activeNestingSheet?.sheetId === sheet.sheetId;
                return (
                  <button
                    key={sheet.sheetId}
                    type="button"
                    onClick={() => {
                      setSelectedSheetId(sheet.sheetId);
                      setActivePartId(sheet.parts[0]?.partId ?? null);
                    }}
                    className={cn(
                      "rounded-lg border px-3.5 py-2 text-start transition-colors cursor-pointer",
                      active
                        ? "bg-[#1A212B] text-white border-[#1A212B]"
                        : "bg-white text-[#181C22] border-[#D8D2C5] hover:bg-[#FAF8F4]",
                    )}
                  >
                    <div className="text-xs font-semibold">
                      {sheet.sheetCode}
                    </div>
                    <div
                      className={cn(
                        "text-[11px] tabular-nums mt-0.5",
                        active ? "text-[#CBD5E1]" : "text-[#5C6674]",
                      )}
                    >
                      {sheet.materialName} · بهره‌وری{" "}
                      {toFaDigits(sheet.usablePercent)}٪
                    </div>
                  </button>
                );
              })}
            </div>

            {activeNestingSheet ? (
              <div className="flex flex-wrap items-center gap-2.5 text-xs tabular-nums">
                <div className="rounded-lg border border-[#B7E2C4] bg-[#E8F6EC] px-3 py-1.5 text-[#166534] font-semibold">
                  مفید: {toFaDigits(activeNestingSheet.usablePercent)}٪
                </div>
                <div className="rounded-lg border border-[#F2D5A7] bg-[#FDF3E3] px-3 py-1.5 text-[#8A4D09] font-semibold">
                  پرت برش: {toFaDigits(activeNestingSheet.wastePercent)}٪
                </div>
                <div className="rounded-lg border border-[#D8D2C5] bg-white px-3 py-1.5 text-[#333B48]">
                  ابعاد ورق: {toFaDigits(activeNestingSheet.sheetLengthMm)} ×{" "}
                  {toFaDigits(activeNestingSheet.sheetWidthMm)} میل
                </div>
              </div>
            ) : null}
          </div>

          {activeNestingSheet ? (
            <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_0.95fr] gap-4 items-start">
              {/* Scaled 2D SVG Sheet Map */}
              <div className="rounded-lg border border-[#2C3645] bg-[#121820] p-3 text-white overflow-hidden">
                <div className="flex items-center justify-between text-xs text-[#A9B7C9] mb-2 px-1">
                  <span>
                    نقشه چیدمان بهینه روی ورق —{" "}
                    <strong className="text-white">
                      {activeNestingSheet.sheetCode}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] tabular-nums">
                    <Maximize2 className="size-3 text-[#5EEAD4]" />
                    {toFaDigits(activeNestingSheet.parts.length)} قطعه چیده‌شده
                  </span>
                </div>

                <svg
                  viewBox={`-40 -40 ${activeNestingSheet.sheetLengthMm + 80} ${activeNestingSheet.sheetWidthMm + 95}`}
                  className="w-full h-[270px] sm:h-[320px] select-none"
                  role="img"
                  aria-label={`نقشه چیدمان ${activeNestingSheet.sheetCode}`}
                >
                  {/* Sheet Base */}
                  <rect
                    x={0}
                    y={0}
                    width={activeNestingSheet.sheetLengthMm}
                    height={activeNestingSheet.sheetWidthMm}
                    fill="#1B232E"
                    stroke="#64748B"
                    strokeWidth="6"
                  />
                  {/* Safe Trim Border (15mm) */}
                  <rect
                    x={15}
                    y={15}
                    width={activeNestingSheet.sheetLengthMm - 30}
                    height={activeNestingSheet.sheetWidthMm - 30}
                    fill="none"
                    stroke="#334155"
                    strokeWidth="3"
                    strokeDasharray="16 12"
                  />

                  {/* Placed Parts */}
                  {activeNestingSheet.parts.map((part) => {
                    const colors = NESTING_TONE_COLORS[part.tone];
                    const isActive = selectedNestingPart?.partId === part.partId;
                    return (
                      <g
                        key={part.partId}
                        onClick={() => setActivePartId(part.partId)}
                        onMouseEnter={() => setActivePartId(part.partId)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={part.xMm}
                          y={part.yMm}
                          width={part.widthMm}
                          height={part.heightMm}
                          fill={colors.fill}
                          stroke={isActive ? "#FFFFFF" : colors.stroke}
                          strokeWidth={isActive ? 10 : 5}
                        />
                        <text
                          x={part.xMm + part.widthMm / 2}
                          y={part.yMm + part.heightMm / 2 - 12}
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize="44"
                          fontWeight="700"
                          fontFamily="monospace"
                        >
                          {part.code}
                        </text>
                        <text
                          x={part.xMm + part.widthMm / 2}
                          y={part.yMm + part.heightMm / 2 + 42}
                          textAnchor="middle"
                          fill={colors.text}
                          fontSize="36"
                        >
                          {toFaDigits(part.widthMm)}×{toFaDigits(part.heightMm)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Sheet Dimension Labels */}
                  <text
                    x={activeNestingSheet.sheetLengthMm / 2}
                    y={activeNestingSheet.sheetWidthMm + 44}
                    textAnchor="middle"
                    fill="#94A3B8"
                    fontSize="40"
                    fontFamily="monospace"
                  >
                    {toFaDigits(activeNestingSheet.sheetLengthMm)} mm ×{" "}
                    {toFaDigits(activeNestingSheet.sheetWidthMm)} mm
                  </text>
                </svg>
              </div>

              {/* Placed Parts Cut List & Selected Part Telemetry */}
              <div className="rounded-lg border border-[#D8D2C5] bg-white overflow-hidden">
                <div className="px-3.5 py-2.5 bg-[#FAF8F4] border-b border-[#E5E0D5] flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#181C22]">
                    قطعات چیده‌شده روی ورق
                  </h3>
                  <span className="text-[11px] text-[#5C6674]">
                    انتخاب برای هایلایت روی نقشه
                  </span>
                </div>

                {selectedNestingPart ? (
                  <div className="px-3.5 py-2.5 bg-[#EDF6F5] border-b border-[#CBE4DF] text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#0F766E]">
                        {selectedNestingPart.code} —{" "}
                        {selectedNestingPart.labelFa}
                      </span>
                      {selectedNestingPart.rotated ? (
                        <span className="inline-flex items-center gap-1 rounded bg-white border border-[#B2DFD8] px-1.5 py-0.5 text-[10px] font-medium text-[#0F5E57]">
                          <RotateCw className="size-3" />
                          چرخش ۹۰°
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[11px] text-[#334155] tabular-nums flex flex-wrap gap-3">
                      <span>
                        مختصات: X={toFaDigits(selectedNestingPart.xMm)} · Y=
                        {toFaDigits(selectedNestingPart.yMm)}
                      </span>
                      <span>
                        برش: {toFaDigits(selectedNestingPart.widthMm)} ×{" "}
                        {toFaDigits(selectedNestingPart.heightMm)} میل
                      </span>
                    </div>
                  </div>
                ) : null}

                <div className="divide-y divide-[#ECE7DC] max-h-[260px] overflow-y-auto">
                  {activeNestingSheet.parts.map((part) => {
                    const isActive = selectedNestingPart?.partId === part.partId;
                    const badgeStyle = NESTING_TONE_COLORS[part.tone].badge;
                    return (
                      <button
                        key={part.partId}
                        type="button"
                        onClick={() => setActivePartId(part.partId)}
                        onMouseEnter={() => setActivePartId(part.partId)}
                        className={cn(
                          "w-full text-start px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer",
                          isActive
                            ? "bg-[#F2F9F8]"
                            : "bg-white hover:bg-[#FAF8F4]",
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={cn(
                              "font-mono text-[11px] font-semibold border rounded px-1.5 py-0.5 shrink-0",
                              badgeStyle,
                            )}
                          >
                            {part.code}
                          </span>
                          <span className="text-xs font-medium text-[#181C22] truncate">
                            {part.labelFa}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-[#525B68] tabular-nums shrink-0">
                          <span className="font-mono">
                            {toFaDigits(part.widthMm)}×{toFaDigits(part.heightMm)}
                          </span>
                          {part.hasCnc ? (
                            <Cpu
                              className="size-3.5 text-[#562B91]"
                              aria-label="دارای CNC"
                            />
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
