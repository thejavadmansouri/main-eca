"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Copy,
  Grid,
  Layers,
  Magnet,
  Maximize2,
  Minus,
  PenTool,
  Plus,
  RotateCcw,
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

type StudioMode = "studio" | "nesting";
type LayoutRatio = "quick" | "balanced" | "canvas";

const LAYOUT_LABELS: { id: LayoutRatio; labelFa: string }[] = [
  { id: "quick", labelFa: "ورود سریع" },
  { id: "balanced", labelFa: "متعادل CAD" },
  { id: "canvas", labelFa: "بوم بزرگ" },
];

const KIND_TEMPLATES: Record<
  StudioRowKind,
  {
    kindLabelFa: string;
    defaultTitleFa: string;
    heightMm: number;
    widthMm: number;
    thicknessMm: number;
    cncRequired: boolean;
    stavesCount?: number;
    frameWidthMm?: number;
    radiusMm?: number;
    miterAngleDeg?: number;
  }
> = {
  col_stave: {
    kindLabelFa: "ستون شیاردار",
    defaultTitleFa: "ستون شیاردار جدید",
    heightMm: 2200,
    widthMm: 400,
    thicknessMm: 16,
    cncRequired: true,
    stavesCount: 5,
  },
  door_frame: {
    kindLabelFa: "درب قاب‌دار",
    defaultTitleFa: "درب قاب‌دار جدید",
    heightMm: 720,
    widthMm: 450,
    thicknessMm: 18,
    cncRequired: true,
    frameWidthMm: 55,
  },
  hood_arch: {
    kindLabelFa: "هلال هود",
    defaultTitleFa: "هلال هود قوسی",
    heightMm: 900,
    widthMm: 600,
    thicknessMm: 18,
    cncRequired: true,
    radiusMm: 90,
  },
  coffeebar_glass: {
    kindLabelFa: "نما شیشه‌خور",
    defaultTitleFa: "نمای شیشه‌خور جدید",
    heightMm: 850,
    widthMm: 550,
    thicknessMm: 18,
    cncRequired: true,
    frameWidthMm: 65,
  },
  corner_miter: {
    kindLabelFa: "ستون فارسی‌بر",
    defaultTitleFa: "ستون فارسی‌بر جدید",
    heightMm: 2400,
    widthMm: 180,
    thicknessMm: 18,
    cncRequired: false,
    miterAngleDeg: 45,
  },
};

const EDGE_LABELS: { key: keyof EdgeBandSides; labelFa: string; code: string }[] = [
  { key: "L1", labelFa: "لبه طولی ۱", code: "L1" },
  { key: "L2", labelFa: "لبه طولی ۲", code: "L2" },
  { key: "W1", labelFa: "لبه عرضی بالا", code: "W1" },
  { key: "W2", labelFa: "لبه عرضی پایین", code: "W2" },
];

const NESTING_TONE_STYLES: Record<
  NestingPlacedPart["tone"],
  { fill: string; stroke: string; text: string }
> = {
  sky: {
    fill: "#e7eff5",
    stroke: "#3b6e8c",
    text: "#1d3b4d",
  },
  amber: {
    fill: "#f5ead9",
    stroke: "#9a4710",
    text: "#5c2b0a",
  },
  emerald: {
    fill: "#e4f0e8",
    stroke: "#2d6a4f",
    text: "#1b4332",
  },
  violet: {
    fill: "#ece9f3",
    stroke: "#5b4b8a",
    text: "#352b54",
  },
};

export function UnslopDesignStudio() {
  const [mode, setMode] = useState<StudioMode>("studio");
  const [layoutRatio, setLayoutRatio] = useState<LayoutRatio>("balanced");

  const [rows, setRows] = useState<StudioParametricRow[]>(INITIAL_STUDIO_ROWS);
  const [selectedRowId, setSelectedRowId] = useState<string>(
    INITIAL_STUDIO_ROWS[0]?.rowId ?? "",
  );
  const [newRowKind, setNewRowKind] = useState<StudioRowKind>("door_frame");
  const [nextSeq, setNextSeq] = useState<number>(INITIAL_STUDIO_ROWS.length + 1);

  // CAD Canvas controls
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [zoom, setZoom] = useState<number>(1);

  // Nesting controls
  const [selectedSheetId, setSelectedSheetId] = useState<string>(
    NESTING_SHEETS[0]?.sheetId ?? "",
  );
  const [selectedPartId, setSelectedPartId] = useState<string>(
    NESTING_SHEETS[0]?.parts[0]?.partId ?? "",
  );

  const selectedRow = useMemo(() => {
    return rows.find((r) => r.rowId === selectedRowId) ?? rows[0] ?? null;
  }, [rows, selectedRowId]);

  const totals = useMemo(() => {
    let totalQty = 0;
    let totalSqm = 0;
    let warningsCount = 0;
    for (const r of rows) {
      totalQty += r.qty;
      totalSqm += computeRowAreaSqm(r);
      if (r.warningFa) warningsCount += 1;
    }
    return {
      totalRows: rows.length,
      totalQty,
      totalSqm: Number(totalSqm.toFixed(2)),
      warningsCount,
    };
  }, [rows]);

  const selectedSheet = useMemo(() => {
    return (
      NESTING_SHEETS.find((s) => s.sheetId === selectedSheetId) ??
      NESTING_SHEETS[0] ??
      null
    );
  }, [selectedSheetId]);

  const selectedPart = useMemo(() => {
    if (!selectedSheet) return null;
    return (
      selectedSheet.parts.find((p) => p.partId === selectedPartId) ??
      selectedSheet.parts[0] ??
      null
    );
  }, [selectedPartId, selectedSheet]);

  function updateSelectedRow(
    updater: (row: StudioParametricRow) => StudioParametricRow,
  ) {
    if (!selectedRow) return;
    setRows((prev) =>
      prev.map((item) => (item.rowId === selectedRow.rowId ? updater(item) : item)),
    );
  }

  function applySnap(val: number): number {
    if (!snapEnabled) return Math.round(val);
    return Math.round(val / 5) * 5;
  }

  function handleDimensionChange(
    field: "heightMm" | "widthMm" | "thicknessMm" | "qty",
    rawValue: number,
  ) {
    if (!Number.isFinite(rawValue)) return;
    updateSelectedRow((row) => {
      if (field === "qty") {
        return { ...row, qty: Math.max(1, Math.min(200, Math.round(rawValue))) };
      }
      if (field === "thicknessMm") {
        return {
          ...row,
          thicknessMm: Math.max(3, Math.min(60, Math.round(rawValue))),
        };
      }
      const clamped = Math.max(60, Math.min(2800, rawValue));
      return { ...row, [field]: clamped };
    });
  }

  function handleStepDimension(
    field: "heightMm" | "widthMm",
    deltaDirection: 1 | -1,
  ) {
    if (!selectedRow) return;
    const step = snapEnabled ? 5 : 1;
    const next = applySnap(selectedRow[field] + deltaDirection * step);
    handleDimensionChange(field, next);
  }

  function handleCycleEdge(edgeKey: keyof EdgeBandSides) {
    updateSelectedRow((row) => {
      const current = row.edges[edgeKey];
      const next = current === 0 ? 1 : current === 1 ? 2 : 0;
      return {
        ...row,
        edges: {
          ...row.edges,
          [edgeKey]: next,
        },
      };
    });
  }

  function handleAddRow() {
    const tpl = KIND_TEMPLATES[newRowKind];
    const orderNum = rows.length + 1;
    const newId = `row-custom-${nextSeq}`;
    const codePrefix =
      newRowKind === "col_stave"
        ? "STV"
        : newRowKind === "door_frame"
          ? "DRF"
          : newRowKind === "hood_arch"
            ? "HOD"
            : newRowKind === "coffeebar_glass"
              ? "CFB"
              : "MTR";
    const padded = String(nextSeq).padStart(2, "0");
    const created: StudioParametricRow = {
      rowId: newId,
      rowOrder: orderNum,
      code: `${codePrefix}-${padded}`,
      titleFa: tpl.defaultTitleFa,
      kind: newRowKind,
      kindLabelFa: tpl.kindLabelFa,
      heightMm: tpl.heightMm,
      widthMm: tpl.widthMm,
      thicknessMm: tpl.thicknessMm,
      qty: 1,
      edges: { L1: 2, L2: 2, W1: 2, W2: 2 },
      coatingFa: "پلی‌اورتان مات",
      cncRequired: tpl.cncRequired,
      stavesCount: tpl.stavesCount,
      frameWidthMm: tpl.frameWidthMm,
      radiusMm: tpl.radiusMm,
      miterAngleDeg: tpl.miterAngleDeg,
    };
    setRows((prev) => [...prev, created]);
    setSelectedRowId(newId);
    setNextSeq((n) => n + 1);
  }

  function handleDuplicateRow() {
    if (!selectedRow) return;
    const newId = `row-dup-${nextSeq}`;
    const copy: StudioParametricRow = {
      ...selectedRow,
      rowId: newId,
      rowOrder: rows.length + 1,
      code: `${selectedRow.code}-C`,
      titleFa: `${selectedRow.titleFa} (کپی)`,
      edges: { ...selectedRow.edges },
    };
    setRows((prev) => [...prev, copy]);
    setSelectedRowId(newId);
    setNextSeq((n) => n + 1);
  }

  function handleDeleteRow(rowId: string) {
    if (rows.length <= 1) return;
    const remaining = rows
      .filter((r) => r.rowId !== rowId)
      .map((r, idx) => ({ ...r, rowOrder: idx + 1 }));
    setRows(remaining);
    if (selectedRowId === rowId) {
      setSelectedRowId(remaining[0]?.rowId ?? "");
    }
  }

  function handleResetRows() {
    setRows(INITIAL_STUDIO_ROWS);
    setSelectedRowId(INITIAL_STUDIO_ROWS[0]?.rowId ?? "");
    setZoom(1);
  }

  const gridColumnClasses = useMemo(() => {
    if (layoutRatio === "quick") {
      return {
        list: "lg:col-span-5",
        canvas: "lg:col-span-3",
        inspector: "lg:col-span-4",
      };
    }
    if (layoutRatio === "canvas") {
      return {
        list: "lg:col-span-3",
        canvas: "lg:col-span-6",
        inspector: "lg:col-span-3",
      };
    }
    return {
      list: "lg:col-span-3",
      canvas: "lg:col-span-5",
      inspector: "lg:col-span-4",
    };
  }, [layoutRatio]);

  return (
    <section
      dir="rtl"
      lang="fa"
      className="w-full rounded-2xl border border-[#1c1915]/[0.09] bg-[#f7f5f0] p-4 sm:p-6 text-[#1c1915] tracking-normal"
    >
      {/* Top Bar */}
      <header className="flex flex-col gap-4 border-b border-[#1c1915]/[0.09] pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#766f65]">
            <bdi dir="ltr" className="font-medium text-[#1c1915]">
              {STUDIO_PROJECT_META.draftCode}
            </bdi>
            <span aria-hidden="true">·</span>
            <span>{STUDIO_PROJECT_META.customerName}</span>
            <span aria-hidden="true">·</span>
            <span>{STUDIO_PROJECT_META.autosaveLabel}</span>
          </div>
          <h2 className="text-[20px] font-medium leading-[1.35] text-[#1c1915]">
            {STUDIO_PROJECT_META.projectTitle}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Layout Ratio Switcher (only in Studio mode) */}
          {mode === "studio" ? (
            <div
              role="group"
              aria-label="نسبت ستون‌های میز کار"
              className="inline-flex items-center gap-1 rounded-xl border border-[#1c1915]/[0.09] bg-[#efece5] p-1"
            >
              {LAYOUT_LABELS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLayoutRatio(item.id)}
                  className={cn(
                    "h-8 rounded-lg px-3 text-[12px] font-medium transition-colors duration-150",
                    layoutRatio === item.id
                      ? "bg-[#fdfcf9] text-[#1c1915] shadow-[0_1px_2px_rgba(28,25,21,0.06)] border border-[#1c1915]/[0.08]"
                      : "text-[#575148] hover:text-[#1c1915]",
                  )}
                >
                  {item.labelFa}
                </button>
              ))}
            </div>
          ) : null}

          {/* Mode Switcher */}
          <div
            role="tablist"
            aria-label="بخش استودیو"
            className="inline-flex items-center gap-1 rounded-xl border border-[#1c1915]/[0.09] bg-[#efece5] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "studio"}
              onClick={() => setMode("studio")}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-lg px-4 text-[14px] font-medium transition-colors duration-150 active:scale-[0.98]",
                mode === "studio"
                  ? "bg-[#fdfcf9] text-[#1c1915] shadow-[0_1px_2px_rgba(28,25,21,0.06)] border border-[#1c1915]/[0.08]"
                  : "text-[#575148] hover:text-[#1c1915]",
              )}
            >
              <PenTool className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>استودیو طراحی</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "nesting"}
              onClick={() => setMode("nesting")}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-lg px-4 text-[14px] font-medium transition-colors duration-150 active:scale-[0.98]",
                mode === "nesting"
                  ? "bg-[#fdfcf9] text-[#1c1915] shadow-[0_1px_2px_rgba(28,25,21,0.06)] border border-[#1c1915]/[0.08]"
                  : "text-[#575148] hover:text-[#1c1915]",
              )}
            >
              <Layers className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>چیدمان و برش (Nesting)</span>
            </button>
          </div>
        </div>
      </header>

      {/* Material & Live Totals Strip */}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] px-4 py-3 shadow-[0_1px_2px_rgba(28,25,21,0.04)]">
          <div className="text-[12px] text-[#766f65]">متریال و پوشش پروژه</div>
          <div className="mt-1 text-[14px] font-medium text-[#1c1915]">
            {STUDIO_PROJECT_META.materialType}
          </div>
          <div className="mt-0.5 text-[12px] text-[#575148]">
            {STUDIO_PROJECT_META.coating}
          </div>
        </div>
        <div className="rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] px-4 py-3 shadow-[0_1px_2px_rgba(28,25,21,0.04)]">
          <div className="text-[12px] text-[#766f65]">تعداد ردیف و قطعه</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[24px] font-medium leading-none tabular-nums text-[#1c1915]">
              {toFaDigits(totals.totalQty)}
            </span>
            <span className="text-[13px] text-[#575148] tabular-nums">
              در {toFaDigits(totals.totalRows)} ردیف
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] px-4 py-3 shadow-[0_1px_2px_rgba(28,25,21,0.04)]">
          <div className="text-[12px] text-[#766f65]">مساحت کل خالص</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[24px] font-medium leading-none tabular-nums text-[#9a4710]">
              {toFaDigits(totals.totalSqm)}
            </span>
            <span className="text-[13px] text-[#575148]">متر مربع</span>
          </div>
        </div>
        <div className="rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] px-4 py-3 shadow-[0_1px_2px_rgba(28,25,21,0.04)]">
          <div className="text-[12px] text-[#766f65]">استاندارد ورق و اُورسایز</div>
          <div className="mt-1 text-[14px] font-medium tabular-nums text-[#1c1915]">
            اُورسایز {toFaDigits(STUDIO_PROJECT_META.pressOversizeMm)} میلی‌متر
          </div>
          <div className="mt-0.5 text-[12px] tabular-nums text-[#575148]">
            {totals.warningsCount > 0
              ? `${toFaDigits(totals.warningsCount)} هشدار فنی ابزار`
              : "بدون هشدار فنی"}
          </div>
        </div>
      </div>

      {mode === "studio" ? (
        /* Parametric CAD Workbench */
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Pane 1: Parametric Row List */}
          <div
            className={cn(
              gridColumnClasses.list,
              "flex flex-col rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] p-4 shadow-[0_1px_2px_rgba(28,25,21,0.04)]",
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1c1915]/[0.08] pb-3">
              <h3 className="text-[15px] font-medium text-[#1c1915]">
                فهرست قطعات پارامتریک
              </h3>
              <button
                type="button"
                onClick={handleResetRows}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#1c1915]/[0.1] bg-[#f7f5f0] px-2.5 text-[12px] text-[#575148] hover:bg-[#efece5] hover:text-[#1c1915] transition-colors duration-150"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                <span>بازنشانی</span>
              </button>
            </div>

            {/* Add & Duplicate Controls */}
            <div className="mt-3 flex items-center gap-2">
              <select
                aria-label="نوع قطعه جدید"
                value={newRowKind}
                onChange={(e) => setNewRowKind(e.target.value as StudioRowKind)}
                className="h-9 flex-1 rounded-lg border border-[#1c1915]/[0.12] bg-[#f7f5f0] px-2.5 text-[13px] text-[#1c1915] focus:border-[#9a4710] focus:outline-none"
              >
                {(Object.keys(KIND_TEMPLATES) as StudioRowKind[]).map((k) => (
                  <option key={k} value={k}>
                    {KIND_TEMPLATES[k].kindLabelFa}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddRow}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#1c1915] px-3 text-[13px] font-medium text-[#fdfcf9] hover:bg-[#322d26] transition-colors duration-150 active:scale-[0.98]"
              >
                <Plus className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span>افزودن</span>
              </button>
              <button
                type="button"
                onClick={handleDuplicateRow}
                title="تکثیر ردیف انتخاب‌شده"
                aria-label="تکثیر ردیف انتخاب‌شده"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#1c1915]/[0.12] bg-[#f7f5f0] text-[#575148] hover:bg-[#efece5] hover:text-[#1c1915] transition-colors duration-150"
              >
                <Copy className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            {/* Rows List */}
            <div className="mt-3 space-y-2">
              {rows.map((row) => {
                const isSelected = selectedRow?.rowId === row.rowId;
                const area = computeRowAreaSqm(row);
                return (
                  <div
                    key={row.rowId}
                    className={cn(
                      "rounded-lg border p-3 transition-colors duration-150",
                      isSelected
                        ? "border-[#9a4710] bg-[#9a4710]/[0.05]"
                        : "border-[#1c1915]/[0.08] bg-[#f7f5f0] hover:bg-[#efece5]/70",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedRowId(row.rowId)}
                        className="flex-1 text-start"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] tabular-nums text-[#766f65]">
                            {toFaDigits(row.rowOrder)}
                          </span>
                          <span className="rounded-md border border-[#1c1915]/[0.1] bg-[#fdfcf9] px-1.5 py-0.5 text-[11px] font-medium text-[#1c1915]">
                            <bdi dir="ltr">{row.code}</bdi>
                          </span>
                          <span className="text-[12px] text-[#575148]">
                            {row.kindLabelFa}
                          </span>
                          {row.warningFa ? (
                            <AlertTriangle
                              className="h-3.5 w-3.5 shrink-0 text-[#b45309]"
                              strokeWidth={1.5}
                              aria-label="دارای هشدار فنی"
                            />
                          ) : null}
                        </div>
                        <div className="mt-1 text-[14px] font-medium text-[#1c1915]">
                          {row.titleFa}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] tabular-nums text-[#575148]">
                          <span>
                            <bdi dir="ltr">
                              {toFaDigits(row.heightMm)} × {toFaDigits(row.widthMm)} ×{" "}
                              {toFaDigits(row.thicknessMm)}
                            </bdi>
                          </span>
                          <span>{toFaDigits(row.qty)} عدد</span>
                          <span className="font-medium text-[#1c1915]">
                            {toFaDigits(area)} م²
                          </span>
                        </div>
                      </button>

                      {rows.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteRow(row.rowId)}
                          aria-label={`حذف ${row.titleFa}`}
                          className="rounded-md p-1.5 text-[#766f65] hover:bg-[#dc2626]/10 hover:text-[#dc2626] transition-colors duration-150"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pane 2: 2D SVG CAD Canvas */}
          <div
            className={cn(
              gridColumnClasses.canvas,
              "flex flex-col rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] p-4 shadow-[0_1px_2px_rgba(28,25,21,0.04)]",
            )}
          >
            {/* CAD Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1c1915]/[0.08] pb-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowGrid((g) => !g)}
                  aria-pressed={showGrid}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors duration-150",
                    showGrid
                      ? "border-[#1c1915] bg-[#1c1915] text-[#fdfcf9]"
                      : "border-[#1c1915]/[0.1] bg-[#f7f5f0] text-[#575148] hover:text-[#1c1915]",
                  )}
                >
                  <Grid className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  <span>شبکه</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSnapEnabled((s) => !s)}
                  aria-pressed={snapEnabled}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors duration-150",
                    snapEnabled
                      ? "border-[#9a4710] bg-[#9a4710]/[0.1] text-[#9a4710]"
                      : "border-[#1c1915]/[0.1] bg-[#f7f5f0] text-[#575148] hover:text-[#1c1915]",
                  )}
                >
                  <Magnet className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  <span>اسنپ ۵ م‌م</span>
                </button>
              </div>

              {/* Zoom Controls */}
              <div className="inline-flex items-center gap-1 rounded-lg border border-[#1c1915]/[0.1] bg-[#f7f5f0] p-0.5">
                <button
                  type="button"
                  onClick={() =>
                    setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))
                  }
                  aria-label="کوچک‌نمایی"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#575148] hover:bg-[#fdfcf9] hover:text-[#1c1915] transition-colors duration-150"
                >
                  <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
                <span className="min-w-12 text-center text-[12px] tabular-nums text-[#1c1915]">
                  {toFaDigits(Math.round(zoom * 100))}٪
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setZoom((z) => Math.min(1.75, Number((z + 0.15).toFixed(2))))
                  }
                  aria-label="بزرگ‌نمایی"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#575148] hover:bg-[#fdfcf9] hover:text-[#1c1915] transition-colors duration-150"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  title="تناسب با صفحه"
                  className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-[#575148] hover:bg-[#fdfcf9] hover:text-[#1c1915] transition-colors duration-150"
                >
                  <Maximize2 className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                  <span>تناسب</span>
                </button>
              </div>
            </div>

            {/* CAD Drafting Viewport */}
            <div className="mt-3 flex min-h-[380px] flex-1 items-center justify-center overflow-auto rounded-xl border border-[#1c1915]/[0.09] bg-[#f4f1ea] p-4">
              {selectedRow ? (
                <div
                  className="transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{ transform: `scale(${zoom})`, transformOrigin: "center" }}
                >
                  <CadPartSvg row={selectedRow} showGrid={showGrid} />
                </div>
              ) : null}
            </div>

            {/* Legend under CAD Canvas */}
            {selectedRow ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#575148]">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-0.5 w-4 bg-[#9a4710]" />
                    <span>دارای نوار لبه</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-0.5 w-4 border-t border-dashed border-[#766f65]" />
                    <span>بدون نوار</span>
                  </span>
                </div>
                <span className="tabular-nums text-[#766f65]">
                  ضخامت ورق: {toFaDigits(selectedRow.thicknessMm)} میلی‌متر ·{" "}
                  {selectedRow.cncRequired ? "مسیر CNC فعال" : "برش ساده"}
                </span>
              </div>
            ) : null}
          </div>

          {/* Pane 3: Live Parametric Inspector */}
          <div
            className={cn(
              gridColumnClasses.inspector,
              "flex flex-col rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] p-4 shadow-[0_1px_2px_rgba(28,25,21,0.04)]",
            )}
          >
            {selectedRow ? (
              <>
                <div className="border-b border-[#1c1915]/[0.08] pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md border border-[#1c1915]/[0.1] bg-[#efece5] px-2 py-0.5 text-[12px] font-medium text-[#1c1915]">
                      <bdi dir="ltr">{selectedRow.code}</bdi>
                    </span>
                    <span className="text-[12px] text-[#766f65]">
                      {selectedRow.kindLabelFa}
                    </span>
                  </div>
                  <h3 className="mt-2 text-[16px] font-medium text-[#1c1915]">
                    {selectedRow.titleFa}
                  </h3>
                </div>

                {/* Live Warning Banner if present */}
                {selectedRow.warningFa ? (
                  <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-[#b45309]/25 bg-[#b45309]/[0.07] p-3 text-[12.5px] leading-[1.6] text-[#78350f]">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#b45309]"
                      strokeWidth={1.5}
                    />
                    <span>{selectedRow.warningFa}</span>
                  </div>
                ) : null}

                {/* Dimensions Form */}
                <div className="mt-4 space-y-3">
                  {/* Height */}
                  <div>
                    <label
                      htmlFor="cad-height-input"
                      className="flex items-center justify-between text-[13px] text-[#575148]"
                    >
                      <span>ارتفاع / طول (میلی‌متر)</span>
                      <span className="text-[12px] tabular-nums text-[#766f65]">
                        گام {toFaDigits(snapEnabled ? 5 : 1)} م‌م
                      </span>
                    </label>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleStepDimension("heightMm", -1)}
                        aria-label="کاهش ارتفاع"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#1c1915]/[0.12] bg-[#f7f5f0] text-[#1c1915] hover:bg-[#efece5]"
                      >
                        <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                      <input
                        id="cad-height-input"
                        type="number"
                        dir="ltr"
                        min={60}
                        max={2800}
                        value={selectedRow.heightMm}
                        onChange={(e) =>
                          handleDimensionChange("heightMm", Number(e.target.value))
                        }
                        className="h-9 w-full rounded-lg border border-[#1c1915]/[0.12] bg-[#f7f5f0] px-3 text-center text-[14px] font-medium tabular-nums text-[#1c1915] focus:border-[#9a4710] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleStepDimension("heightMm", 1)}
                        aria-label="افزایش ارتفاع"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#1c1915]/[0.12] bg-[#f7f5f0] text-[#1c1915] hover:bg-[#efece5]"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>

                  {/* Width */}
                  <div>
                    <label
                      htmlFor="cad-width-input"
                      className="flex items-center justify-between text-[13px] text-[#575148]"
                    >
                      <span>عرض (میلی‌متر)</span>
                      <span className="text-[12px] tabular-nums text-[#766f65]">
                        گام {toFaDigits(snapEnabled ? 5 : 1)} م‌م
                      </span>
                    </label>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleStepDimension("widthMm", -1)}
                        aria-label="کاهش عرض"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#1c1915]/[0.12] bg-[#f7f5f0] text-[#1c1915] hover:bg-[#efece5]"
                      >
                        <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                      <input
                        id="cad-width-input"
                        type="number"
                        dir="ltr"
                        min={60}
                        max={2800}
                        value={selectedRow.widthMm}
                        onChange={(e) =>
                          handleDimensionChange("widthMm", Number(e.target.value))
                        }
                        className="h-9 w-full rounded-lg border border-[#1c1915]/[0.12] bg-[#f7f5f0] px-3 text-center text-[14px] font-medium tabular-nums text-[#1c1915] focus:border-[#9a4710] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleStepDimension("widthMm", 1)}
                        aria-label="افزایش عرض"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#1c1915]/[0.12] bg-[#f7f5f0] text-[#1c1915] hover:bg-[#efece5]"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>

                  {/* Thickness & Qty */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="cad-thickness-input"
                        className="text-[13px] text-[#575148]"
                      >
                        ضخامت (م‌م)
                      </label>
                      <input
                        id="cad-thickness-input"
                        type="number"
                        dir="ltr"
                        min={3}
                        max={60}
                        value={selectedRow.thicknessMm}
                        onChange={(e) =>
                          handleDimensionChange("thicknessMm", Number(e.target.value))
                        }
                        className="mt-1.5 h-9 w-full rounded-lg border border-[#1c1915]/[0.12] bg-[#f7f5f0] px-3 text-center text-[14px] font-medium tabular-nums text-[#1c1915] focus:border-[#9a4710] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cad-qty-input"
                        className="text-[13px] text-[#575148]"
                      >
                        تعداد
                      </label>
                      <input
                        id="cad-qty-input"
                        type="number"
                        dir="ltr"
                        min={1}
                        max={200}
                        value={selectedRow.qty}
                        onChange={(e) =>
                          handleDimensionChange("qty", Number(e.target.value))
                        }
                        className="mt-1.5 h-9 w-full rounded-lg border border-[#1c1915]/[0.12] bg-[#f7f5f0] px-3 text-center text-[14px] font-medium tabular-nums text-[#1c1915] focus:border-[#9a4710] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Kind-specific Parameter */}
                  <KindSpecificControl
                    row={selectedRow}
                    onChange={(patch) =>
                      updateSelectedRow((curr) => ({ ...curr, ...patch }))
                    }
                  />

                  {/* Edge-banding Matrix */}
                  <div className="pt-1">
                    <div className="flex items-center justify-between text-[13px] text-[#575148]">
                      <span>نوار لبه چهار طرف</span>
                      <span className="text-[12px] text-[#766f65]">
                        کلیک برای تغییر (۰ / ۱ / ۲ م‌م)
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {EDGE_LABELS.map((edge) => {
                        const val = selectedRow.edges[edge.key];
                        const active = val > 0;
                        return (
                          <button
                            key={edge.key}
                            type="button"
                            onClick={() => handleCycleEdge(edge.key)}
                            className={cn(
                              "flex h-10 items-center justify-between rounded-lg border px-3 text-[13px] transition-colors duration-150",
                              active
                                ? "border-[#9a4710]/40 bg-[#9a4710]/[0.07] text-[#1c1915]"
                                : "border-[#1c1915]/[0.1] bg-[#f7f5f0] text-[#766f65] hover:text-[#1c1915]",
                            )}
                          >
                            <span className="flex items-center gap-1.5">
                              <bdi dir="ltr" className="font-medium text-[12px]">
                                {edge.code}
                              </bdi>
                              <span className="text-[12px]">{edge.labelFa}</span>
                            </span>
                            <span
                              className={cn(
                                "tabular-nums text-[12px] font-medium",
                                active ? "text-[#9a4710]" : "text-[#766f65]",
                              )}
                            >
                              {val === 0 ? "ندارد" : `${toFaDigits(val)} م‌م`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Live Computed Area Footer */}
                <div className="mt-auto pt-4">
                  <div className="flex items-center justify-between rounded-lg border border-[#1c1915]/[0.09] bg-[#efece5] px-3.5 py-2.5">
                    <span className="text-[13px] text-[#575148]">
                      مساحت خالص این ردیف
                    </span>
                    <span className="text-[16px] font-medium tabular-nums text-[#1c1915]">
                      {toFaDigits(computeRowAreaSqm(selectedRow))} متر مربع
                    </span>
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </div>
      ) : (
        /* Nesting & Sheet Cut Map View */
        <div className="mt-4 space-y-4">
          {/* Sheet Tabs & Efficiency Metrics */}
          <div className="flex flex-col gap-3 rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] p-4 shadow-[0_1px_2px_rgba(28,25,21,0.04)] lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {NESTING_SHEETS.map((sheet) => {
                const active = selectedSheet?.sheetId === sheet.sheetId;
                return (
                  <button
                    key={sheet.sheetId}
                    type="button"
                    onClick={() => {
                      setSelectedSheetId(sheet.sheetId);
                      setSelectedPartId(sheet.parts[0]?.partId ?? "");
                    }}
                    className={cn(
                      "rounded-lg border px-3.5 py-2 text-start transition-colors duration-150",
                      active
                        ? "border-[#9a4710] bg-[#9a4710]/[0.08] text-[#1c1915]"
                        : "border-[#1c1915]/[0.1] bg-[#f7f5f0] text-[#575148] hover:bg-[#efece5]",
                    )}
                  >
                    <div className="text-[13px] font-medium">{sheet.sheetCode}</div>
                    <div className="text-[12px] text-[#766f65]">
                      {sheet.materialName}
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedSheet ? (
              <div className="flex flex-wrap items-center gap-4 text-[13px] tabular-nums">
                <div>
                  <span className="text-[#766f65]">بهره‌وری ورق: </span>
                  <span className="font-medium text-[#16a34a]">
                    {toFaDigits(selectedSheet.usablePercent)}٪
                  </span>
                </div>
                <div>
                  <span className="text-[#766f65]">پرت برش: </span>
                  <span className="font-medium text-[#b45309]">
                    {toFaDigits(selectedSheet.wastePercent)}٪
                  </span>
                </div>
                <div>
                  <span className="text-[#766f65]">تعداد قطعه روی ورق: </span>
                  <span className="font-medium text-[#1c1915]">
                    {toFaDigits(selectedSheet.parts.length)}
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          {selectedSheet ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Scaled 2D SVG Sheet Map */}
              <div className="lg:col-span-8 rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] p-4 shadow-[0_1px_2px_rgba(28,25,21,0.04)]">
                <div className="flex items-center justify-between pb-3 text-[13px]">
                  <span className="font-medium text-[#1c1915]">
                    نقشه چیدمان روی ورق استاندارد
                  </span>
                  <span className="tabular-nums text-[#766f65]">
                    <bdi dir="ltr">
                      {toFaDigits(selectedSheet.sheetLengthMm)} ×{" "}
                      {toFaDigits(selectedSheet.sheetWidthMm)} mm
                    </bdi>
                  </span>
                </div>

                <div className="overflow-hidden rounded-xl border border-[#1c1915]/[0.09] bg-[#f4f1ea] p-3">
                  <svg
                    viewBox={`-70 -60 ${selectedSheet.sheetLengthMm + 140} ${selectedSheet.sheetWidthMm + 140}`}
                    className="h-auto w-full select-none"
                    role="img"
                    aria-label={selectedSheet.sheetCode}
                  >
                    {/* Sheet Perimeter */}
                    <rect
                      x={0}
                      y={0}
                      width={selectedSheet.sheetLengthMm}
                      height={selectedSheet.sheetWidthMm}
                      fill="#fdfcf9"
                      stroke="#1c1915"
                      strokeOpacity={0.35}
                      strokeWidth={4}
                    />

                    {/* Subtle 200mm Grid */}
                    {Array.from({ length: 12 }).map((_, i) => {
                      const gx = (i + 1) * 200;
                      if (gx >= selectedSheet.sheetLengthMm) return null;
                      return (
                        <line
                          key={`gx-${gx}`}
                          x1={gx}
                          y1={0}
                          x2={gx}
                          y2={selectedSheet.sheetWidthMm}
                          stroke="#1c1915"
                          strokeOpacity={0.05}
                          strokeWidth={2}
                        />
                      );
                    })}
                    {Array.from({ length: 6 }).map((_, i) => {
                      const gy = (i + 1) * 200;
                      if (gy >= selectedSheet.sheetWidthMm) return null;
                      return (
                        <line
                          key={`gy-${gy}`}
                          x1={0}
                          y1={gy}
                          x2={selectedSheet.sheetLengthMm}
                          y2={gy}
                          stroke="#1c1915"
                          strokeOpacity={0.05}
                          strokeWidth={2}
                        />
                      );
                    })}

                    {/* Top Length Ruler */}
                    <line
                      x1={0}
                      y1={-28}
                      x2={selectedSheet.sheetLengthMm}
                      y2={-28}
                      stroke="#575148"
                      strokeWidth={2.5}
                    />
                    <text
                      x={selectedSheet.sheetLengthMm / 2}
                      y={-36}
                      textAnchor="middle"
                      fill="#575148"
                      fontSize={36}
                    >
                      {toFaDigits(selectedSheet.sheetLengthMm)} میلی‌متر
                    </text>

                    {/* Placed Parts */}
                    {selectedSheet.parts.map((part) => {
                      const palette = NESTING_TONE_STYLES[part.tone];
                      const isActive = selectedPart?.partId === part.partId;
                      return (
                        <g
                          key={part.partId}
                          onClick={() => setSelectedPartId(part.partId)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={part.xMm}
                            y={part.yMm}
                            width={part.widthMm}
                            height={part.heightMm}
                            fill={palette.fill}
                            stroke={isActive ? "#9a4710" : palette.stroke}
                            strokeWidth={isActive ? 8 : 3.5}
                          />
                          {part.hasCnc ? (
                            <rect
                              x={part.xMm + 16}
                              y={part.yMm + 16}
                              width={Math.max(10, part.widthMm - 32)}
                              height={Math.max(10, part.heightMm - 32)}
                              fill="none"
                              stroke={palette.stroke}
                              strokeOpacity={0.45}
                              strokeWidth={2.5}
                              strokeDasharray="14 10"
                            />
                          ) : null}
                          <text
                            x={part.xMm + part.widthMm / 2}
                            y={part.yMm + part.heightMm / 2 - 12}
                            textAnchor="middle"
                            fill={palette.text}
                            fontSize={Math.min(44, Math.max(26, part.heightMm * 0.14))}
                            fontWeight={600}
                          >
                            {part.code}
                          </text>
                          <text
                            x={part.xMm + part.widthMm / 2}
                            y={part.yMm + part.heightMm / 2 + 28}
                            textAnchor="middle"
                            fill={palette.text}
                            fontSize={Math.min(34, Math.max(22, part.heightMm * 0.1))}
                          >
                            {`${toFaDigits(part.widthMm)} × ${toFaDigits(part.heightMm)}`}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>

              {/* Placed Parts List & Selected Part Coordinates */}
              <div className="lg:col-span-4 space-y-3 rounded-xl border border-[#1c1915]/[0.09] bg-[#fdfcf9] p-4 shadow-[0_1px_2px_rgba(28,25,21,0.04)]">
                <h3 className="text-[15px] font-medium text-[#1c1915]">
                  قطعات چیده‌شده روی این ورق
                </h3>

                <div className="space-y-2">
                  {selectedSheet.parts.map((part) => {
                    const active = selectedPart?.partId === part.partId;
                    return (
                      <button
                        key={part.partId}
                        type="button"
                        onClick={() => setSelectedPartId(part.partId)}
                        className={cn(
                          "w-full rounded-lg border p-3 text-start transition-colors duration-150",
                          active
                            ? "border-[#9a4710] bg-[#9a4710]/[0.06]"
                            : "border-[#1c1915]/[0.08] bg-[#f7f5f0] hover:bg-[#efece5]",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-medium text-[#1c1915]">
                            <bdi dir="ltr">{part.code}</bdi>
                          </span>
                          <div className="flex items-center gap-2 text-[12px] text-[#575148]">
                            {part.rotated ? <span>چرخیده ۹۰°</span> : null}
                            {part.hasCnc ? (
                              <span className="text-[#9a4710]">CNC</span>
                            ) : null}
                          </div>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[13px] text-[#575148]">
                          <span>{part.labelFa}</span>
                          <span className="tabular-nums">
                            <bdi dir="ltr">
                              {toFaDigits(part.widthMm)} × {toFaDigits(part.heightMm)}
                            </bdi>
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {selectedPart ? (
                  <div className="rounded-lg border border-[#1c1915]/[0.09] bg-[#efece5] p-3.5 text-[13px]">
                    <div className="text-[12px] text-[#766f65]">
                      مختصات برش قطعه انتخاب‌شده
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 tabular-nums">
                      <div>
                        <span className="text-[#575148]">موقعیت: </span>
                        <bdi dir="ltr" className="font-medium text-[#1c1915]">
                          X {toFaDigits(selectedPart.xMm)} · Y{" "}
                          {toFaDigits(selectedPart.yMm)}
                        </bdi>
                      </div>
                      <div>
                        <span className="text-[#575148]">چرخش: </span>
                        <span className="font-medium text-[#1c1915]">
                          {selectedPart.rotated ? "۹۰ درجه" : "هم‌جهت رگه"}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

function KindSpecificControl({
  row,
  onChange,
}: {
  row: StudioParametricRow;
  onChange: (patch: Partial<StudioParametricRow>) => void;
}) {
  if (row.kind === "col_stave") {
    const staves = row.stavesCount ?? 6;
    return (
      <div>
        <label
          htmlFor="cad-staves-input"
          className="text-[13px] text-[#575148]"
        >
          تعداد لت‌های شیار
        </label>
        <input
          id="cad-staves-input"
          type="number"
          dir="ltr"
          min={2}
          max={16}
          value={staves}
          onChange={(e) =>
            onChange({
              stavesCount: Math.max(2, Math.min(16, Number(e.target.value) || 2)),
            })
          }
          className="mt-1.5 h-9 w-full rounded-lg border border-[#1c1915]/[0.12] bg-[#f7f5f0] px-3 text-center text-[14px] font-medium tabular-nums text-[#1c1915] focus:border-[#9a4710] focus:outline-none"
        />
      </div>
    );
  }

  if (row.kind === "door_frame" || row.kind === "coffeebar_glass") {
    const frameW = row.frameWidthMm ?? 55;
    return (
      <div>
        <label
          htmlFor="cad-frame-input"
          className="text-[13px] text-[#575148]"
        >
          عرض قاب محیطی (میلی‌متر)
        </label>
        <input
          id="cad-frame-input"
          type="number"
          dir="ltr"
          min={25}
          max={150}
          value={frameW}
          onChange={(e) =>
            onChange({
              frameWidthMm: Math.max(25, Math.min(150, Number(e.target.value) || 40)),
            })
          }
          className="mt-1.5 h-9 w-full rounded-lg border border-[#1c1915]/[0.12] bg-[#f7f5f0] px-3 text-center text-[14px] font-medium tabular-nums text-[#1c1915] focus:border-[#9a4710] focus:outline-none"
        />
      </div>
    );
  }

  if (row.kind === "hood_arch") {
    const radius = row.radiusMm ?? 100;
    return (
      <div>
        <label
          htmlFor="cad-radius-input"
          className="text-[13px] text-[#575148]"
        >
          شعاع قوس هود (میلی‌متر)
        </label>
        <input
          id="cad-radius-input"
          type="number"
          dir="ltr"
          min={30}
          max={250}
          value={radius}
          onChange={(e) =>
            onChange({
              radiusMm: Math.max(30, Math.min(250, Number(e.target.value) || 60)),
            })
          }
          className="mt-1.5 h-9 w-full rounded-lg border border-[#1c1915]/[0.12] bg-[#f7f5f0] px-3 text-center text-[14px] font-medium tabular-nums text-[#1c1915] focus:border-[#9a4710] focus:outline-none"
        />
      </div>
    );
  }

  const miter = row.miterAngleDeg ?? 45;
  return (
    <div>
      <label
        htmlFor="cad-miter-input"
        className="text-[13px] text-[#575148]"
      >
        زاویه فارسی‌بر (درجه)
      </label>
      <input
        id="cad-miter-input"
        type="number"
        dir="ltr"
        min={15}
        max={60}
        value={miter}
        onChange={(e) =>
          onChange({
            miterAngleDeg: Math.max(15, Math.min(60, Number(e.target.value) || 45)),
          })
        }
        className="mt-1.5 h-9 w-full rounded-lg border border-[#1c1915]/[0.12] bg-[#f7f5f0] px-3 text-center text-[14px] font-medium tabular-nums text-[#1c1915] focus:border-[#9a4710] focus:outline-none"
      />
    </div>
  );
}

function CadPartSvg({
  row,
  showGrid,
}: {
  row: StudioParametricRow;
  showGrid: boolean;
}) {
  // Normalize physical mm dimensions into a crisp drafting viewport
  const maxBoxW = 240;
  const maxBoxH = 260;
  const scale = Math.min(
    maxBoxW / Math.max(100, row.widthMm),
    maxBoxH / Math.max(100, row.heightMm),
  );
  const drawW = Math.max(54, row.widthMm * scale);
  const drawH = Math.max(54, row.heightMm * scale);

  const svgW = 380;
  const svgH = 340;
  const x0 = (svgW - drawW) / 2;
  const y0 = (svgH - drawH) / 2;

  const framePx = Math.min(
    drawW * 0.3,
    drawH * 0.3,
    (row.frameWidthMm ?? 55) * scale,
  );
  const archDropPx = Math.min(drawH * 0.42, (row.radiusMm ?? 100) * scale * 0.85);
  const staves = Math.max(2, row.stavesCount ?? 6);
  const miterBandPx = Math.max(10, Math.min(drawW * 0.28, 22));

  return (
    <svg
      width={svgW}
      height={svgH}
      viewBox={`0 0 ${svgW} ${svgH}`}
      className="select-none overflow-visible"
      role="img"
      aria-label={`نقشه دو بعدی ${row.titleFa}`}
    >
      {/* Optional Drafting Grid */}
      {showGrid ? (
        <g stroke="#1c1915" strokeOpacity={0.07} strokeWidth={1}>
          {Array.from({ length: Math.floor(svgW / 20) + 1 }).map((_, idx) => (
            <line
              key={`vx-${idx}`}
              x1={idx * 20}
              y1={0}
              x2={idx * 20}
              y2={svgH}
            />
          ))}
          {Array.from({ length: Math.floor(svgH / 20) + 1 }).map((_, idx) => (
            <line
              key={`hy-${idx}`}
              x1={0}
              y1={idx * 20}
              x2={svgW}
              y2={idx * 20}
            />
          ))}
        </g>
      ) : null}

      {/* Main Geometry by Kind */}
      {row.kind === "hood_arch" ? (
        <path
          d={`M ${x0} ${y0} H ${x0 + drawW} V ${y0 + drawH} H ${x0 + drawW * 0.8} Q ${x0 + drawW / 2} ${y0 + drawH - archDropPx * 1.45} ${x0 + drawW * 0.2} ${y0 + drawH} H ${x0} Z`}
          fill="#fdfcf9"
          stroke="#1c1915"
          strokeWidth={1.6}
        />
      ) : (
        <rect
          x={x0}
          y={y0}
          width={drawW}
          height={drawH}
          fill="#fdfcf9"
          stroke="#1c1915"
          strokeWidth={1.6}
        />
      )}

      {/* Kind-specific Internal Features */}
      {row.kind === "col_stave" ? (
        <g stroke="#575148" strokeWidth={1}>
          {Array.from({ length: staves - 1 }).map((_, i) => {
            const gx = x0 + ((i + 1) * drawW) / staves;
            return (
              <line
                key={`stave-${i}`}
                x1={gx}
                y1={y0 + 2}
                x2={gx}
                y2={y0 + drawH - 2}
              />
            );
          })}
        </g>
      ) : null}

      {row.kind === "door_frame" ? (
        <g fill="none" stroke="#575148" strokeWidth={1.1}>
          <rect
            x={x0 + framePx}
            y={y0 + framePx}
            width={Math.max(12, drawW - framePx * 2)}
            height={Math.max(12, drawH - framePx * 2)}
            fill="#f4f1ea"
          />
          <rect
            x={x0 + framePx + 5}
            y={y0 + framePx + 5}
            width={Math.max(4, drawW - (framePx + 5) * 2)}
            height={Math.max(4, drawH - (framePx + 5) * 2)}
            strokeOpacity={0.5}
          />
          <line x1={x0} y1={y0} x2={x0 + framePx} y2={y0 + framePx} strokeOpacity={0.45} />
          <line x1={x0 + drawW} y1={y0} x2={x0 + drawW - framePx} y2={y0 + framePx} strokeOpacity={0.45} />
          <line x1={x0} y1={y0 + drawH} x2={x0 + framePx} y2={y0 + drawH - framePx} strokeOpacity={0.45} />
          <line x1={x0 + drawW} y1={y0 + drawH} x2={x0 + drawW - framePx} y2={y0 + drawH - framePx} strokeOpacity={0.45} />
        </g>
      ) : null}

      {row.kind === "coffeebar_glass" ? (
        <g>
          <rect
            x={x0 + framePx}
            y={y0 + framePx}
            width={Math.max(12, drawW - framePx * 2)}
            height={Math.max(12, drawH - framePx * 2)}
            fill="#e8eff2"
            stroke="#3b6e8c"
            strokeWidth={1.2}
          />
          {/* Subtle glass hatch */}
          <line
            x1={x0 + framePx + 10}
            y1={y0 + framePx + 24}
            x2={x0 + framePx + 26}
            y2={y0 + framePx + 8}
            stroke="#3b6e8c"
            strokeOpacity={0.55}
            strokeWidth={1.2}
          />
          <line
            x1={x0 + framePx + 12}
            y1={y0 + framePx + 36}
            x2={x0 + framePx + 38}
            y2={y0 + framePx + 10}
            stroke="#3b6e8c"
            strokeOpacity={0.4}
            strokeWidth={1}
          />
        </g>
      ) : null}

      {row.kind === "hood_arch" ? (
        <g>
          <line
            x1={x0 + drawW / 2}
            y1={y0 + drawH - archDropPx * 0.72}
            x2={x0 + drawW * 0.76}
            y2={y0 + drawH}
            stroke="#9a4710"
            strokeDasharray="4 3"
            strokeWidth={1.2}
          />
          <text
            x={x0 + drawW / 2}
            y={y0 + drawH - archDropPx * 0.85 - 6}
            textAnchor="middle"
            fill="#9a4710"
            fontSize={11}
            fontWeight={600}
          >
            {`R${toFaDigits(row.radiusMm ?? 100)}`}
          </text>
        </g>
      ) : null}

      {row.kind === "corner_miter" ? (
        <g>
          <rect
            x={x0 + drawW - miterBandPx}
            y={y0}
            width={miterBandPx}
            height={drawH}
            fill="#9a4710"
            fillOpacity={0.12}
            stroke="#9a4710"
            strokeDasharray="4 3"
            strokeWidth={1}
          />
          <text
            x={x0 + drawW / 2}
            y={y0 + drawH / 2}
            textAnchor="middle"
            fill="#9a4710"
            fontSize={11}
            fontWeight={600}
          >
            {`${toFaDigits(row.miterAngleDeg ?? 45)}°`}
          </text>
        </g>
      ) : null}

      {/* Edge-band Indicators (L1 Left, L2 Right, W1 Top, W2 Bottom) */}
      {/* L1 */}
      <line
        x1={x0 - 5}
        y1={y0}
        x2={x0 - 5}
        y2={y0 + drawH}
        stroke={row.edges.L1 > 0 ? "#9a4710" : "#766f65"}
        strokeWidth={row.edges.L1 > 0 ? 3 : 1}
        strokeDasharray={row.edges.L1 > 0 ? undefined : "3 3"}
      />
      <text
        x={x0 - 11}
        y={y0 + drawH / 2}
        textAnchor="end"
        dominantBaseline="middle"
        fill={row.edges.L1 > 0 ? "#9a4710" : "#766f65"}
        fontSize={10}
      >
        {`L1:${toFaDigits(row.edges.L1)}`}
      </text>

      {/* L2 */}
      <line
        x1={x0 + drawW + 5}
        y1={y0}
        x2={x0 + drawW + 5}
        y2={y0 + drawH}
        stroke={row.edges.L2 > 0 ? "#9a4710" : "#766f65"}
        strokeWidth={row.edges.L2 > 0 ? 3 : 1}
        strokeDasharray={row.edges.L2 > 0 ? undefined : "3 3"}
      />
      <text
        x={x0 + drawW + 11}
        y={y0 + drawH / 2}
        textAnchor="start"
        dominantBaseline="middle"
        fill={row.edges.L2 > 0 ? "#9a4710" : "#766f65"}
        fontSize={10}
      >
        {`L2:${toFaDigits(row.edges.L2)}`}
      </text>

      {/* W1 (Top) */}
      <line
        x1={x0}
        y1={y0 - 5}
        x2={x0 + drawW}
        y2={y0 - 5}
        stroke={row.edges.W1 > 0 ? "#9a4710" : "#766f65"}
        strokeWidth={row.edges.W1 > 0 ? 3 : 1}
        strokeDasharray={row.edges.W1 > 0 ? undefined : "3 3"}
      />
      <text
        x={x0 + drawW / 2}
        y={y0 - 11}
        textAnchor="middle"
        fill={row.edges.W1 > 0 ? "#9a4710" : "#766f65"}
        fontSize={10}
      >
        {`W1:${toFaDigits(row.edges.W1)}`}
      </text>

      {/* W2 (Bottom) */}
      <line
        x1={x0}
        y1={y0 + drawH + 5}
        x2={x0 + drawW}
        y2={y0 + drawH + 5}
        stroke={row.edges.W2 > 0 ? "#9a4710" : "#766f65"}
        strokeWidth={row.edges.W2 > 0 ? 3 : 1}
        strokeDasharray={row.edges.W2 > 0 ? undefined : "3 3"}
      />
      <text
        x={x0 + drawW / 2}
        y={y0 + drawH + 17}
        textAnchor="middle"
        fill={row.edges.W2 > 0 ? "#9a4710" : "#766f65"}
        fontSize={10}
      >
        {`W2:${toFaDigits(row.edges.W2)}`}
      </text>

      {/* Outer Millimetre Dimension Lines */}
      {/* Bottom Width Dimension */}
      <g stroke="#1c1915" strokeOpacity={0.55} strokeWidth={1}>
        <line x1={x0} y1={y0 + drawH + 26} x2={x0} y2={y0 + drawH + 34} />
        <line
          x1={x0 + drawW}
          y1={y0 + drawH + 26}
          x2={x0 + drawW}
          y2={y0 + drawH + 34}
        />
        <line
          x1={x0}
          y1={y0 + drawH + 30}
          x2={x0 + drawW}
          y2={y0 + drawH + 30}
        />
      </g>
      <text
        x={x0 + drawW / 2}
        y={y0 + drawH + 45}
        textAnchor="middle"
        fill="#1c1915"
        fontSize={11}
        fontWeight={500}
      >
        {`${toFaDigits(row.widthMm)} م‌م`}
      </text>

      {/* Height Dimension Callout (Right Side) */}
      <g stroke="#1c1915" strokeOpacity={0.55} strokeWidth={1}>
        <line x1={x0 + drawW + 42} y1={y0} x2={x0 + drawW + 50} y2={y0} />
        <line
          x1={x0 + drawW + 42}
          y1={y0 + drawH}
          x2={x0 + drawW + 50}
          y2={y0 + drawH}
        />
        <line
          x1={x0 + drawW + 46}
          y1={y0}
          x2={x0 + drawW + 46}
          y2={y0 + drawH}
        />
      </g>
      <text
        x={x0 + drawW + 54}
        y={y0 + drawH / 2}
        textAnchor="start"
        dominantBaseline="middle"
        fill="#1c1915"
        fontSize={11}
        fontWeight={500}
      >
        {`${toFaDigits(row.heightMm)} م‌م`}
      </text>
    </svg>
  );
}
