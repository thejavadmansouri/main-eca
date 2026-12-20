"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Grid,
  Magnet,
  Plus,
  RotateCcw,
  Trash2,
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

type StudioMode = "studio" | "nesting";
type LayoutRatio = "fast_entry" | "balanced" | "wide_canvas";

const KIND_PRESETS: Record<
  StudioRowKind,
  {
    labelFa: string;
    defaultTitleFa: string;
    prefix: string;
    heightMm: number;
    widthMm: number;
    thicknessMm: number;
    cncRequired: boolean;
    extra: Partial<StudioParametricRow>;
  }
> = {
  col_stave: {
    labelFa: "ستون شیاردار",
    defaultTitleFa: "ستون شیاردار جدید",
    prefix: "STV",
    heightMm: 2400,
    widthMm: 450,
    thicknessMm: 16,
    cncRequired: true,
    extra: { stavesCount: 6 },
  },
  door_frame: {
    labelFa: "درب قاب‌دار",
    defaultTitleFa: "درب قاب‌دار نئوکلاسیک",
    prefix: "DRF",
    heightMm: 720,
    widthMm: 447,
    thicknessMm: 18,
    cncRequired: true,
    extra: { frameWidthMm: 55 },
  },
  hood_arch: {
    labelFa: "هلال هود",
    defaultTitleFa: "هلال هود قوسی",
    prefix: "HOD",
    heightMm: 900,
    widthMm: 620,
    thicknessMm: 18,
    cncRequired: true,
    extra: { radiusMm: 100 },
  },
  coffeebar_glass: {
    labelFa: "نما شیشه‌خور",
    defaultTitleFa: "نمای شیشه‌خور",
    prefix: "CFB",
    heightMm: 850,
    widthMm: 580,
    thicknessMm: 18,
    cncRequired: true,
    extra: { frameWidthMm: 65 },
  },
  corner_miter: {
    labelFa: "ستون فارسی‌بر",
    defaultTitleFa: "ستون گوشه فارسی‌بر",
    prefix: "MTR",
    heightMm: 2400,
    widthMm: 180,
    thicknessMm: 18,
    cncRequired: false,
    extra: { miterAngleDeg: 45 },
  },
};

const NESTING_TONE_STYLES: Record<
  NestingPlacedPart["tone"],
  { fill: string; stroke: string; activeFill: string; text: string }
> = {
  sky: {
    fill: "#E0F2FE",
    stroke: "#0369A1",
    activeFill: "#BAE6FD",
    text: "#0C4A6E",
  },
  amber: {
    fill: "#FEF3C7",
    stroke: "#B45309",
    activeFill: "#FDE68A",
    text: "#78350F",
  },
  emerald: {
    fill: "#D1FAE5",
    stroke: "#047857",
    activeFill: "#A7F3D0",
    text: "#064E3B",
  },
  violet: {
    fill: "#EDE9FE",
    stroke: "#6D28D9",
    activeFill: "#DDD6FE",
    text: "#4C1D95",
  },
};

function clampNumber(val: number, min: number, max: number): number {
  if (Number.isNaN(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function getRowValidationError(row: StudioParametricRow): string | null {
  if (row.heightMm < 80 || row.heightMm > 2800) {
    return "طول (ارتفاع) قطعه باید بین ۸۰ تا ۲۸۰۰ میلی‌متر باشد.";
  }
  if (row.widthMm < 60 || row.widthMm > 1220) {
    return "عرض قطعه باید بین ۶۰ تا ۱۲۲۰ میلی‌متر (حداکثر عرض ورق) باشد.";
  }
  if (row.thicknessMm < 6 || row.thicknessMm > 38) {
    return "ضخامت ورق باید بین ۶ تا ۳۸ میلی‌متر باشد.";
  }
  if (row.qty < 1 || row.qty > 200) {
    return "تعداد قطعه باید بین ۱ تا ۲۰۰ عدد باشد.";
  }
  return null;
}

function computeRowEdgeBandMeters(row: StudioParametricRow): number {
  const lSide =
    (row.edges.L1 > 0 ? row.heightMm : 0) +
    (row.edges.L2 > 0 ? row.heightMm : 0);
  const wSide =
    (row.edges.W1 > 0 ? row.widthMm : 0) +
    (row.edges.W2 > 0 ? row.widthMm : 0);
  return Number((((lSide + wSide) / 1000) * row.qty).toFixed(2));
}

export function AntislopDesignStudio() {
  const [mode, setMode] = useState<StudioMode>("studio");
  const [layoutRatio, setLayoutRatio] = useState<LayoutRatio>("balanced");
  const [rows, setRows] = useState<StudioParametricRow[]>(INITIAL_STUDIO_ROWS);
  const [selectedRowId, setSelectedRowId] = useState<string>(
    INITIAL_STUDIO_ROWS[0]?.rowId ?? ""
  );
  const [newRowKind, setNewRowKind] = useState<StudioRowKind>("door_frame");
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [snapTo5Mm, setSnapTo5Mm] = useState<boolean>(true);
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [nextSeq, setNextSeq] = useState<number>(6);

  // Nesting view state
  const [selectedSheetId, setSelectedSheetId] = useState<string>(
    NESTING_SHEETS[0]?.sheetId ?? ""
  );
  const [selectedPartId, setSelectedPartId] = useState<string | null>(
    NESTING_SHEETS[0]?.parts[0]?.partId ?? null
  );
  const [kerfMm, setKerfMm] = useState<3 | 4>(3);
  const [nestingBusy, setNestingBusy] = useState<boolean>(false);
  const [studioStatus, setStudioStatus] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const selectedRow = useMemo(
    () => rows.find((r) => r.rowId === selectedRowId) ?? rows[0] ?? null,
    [rows, selectedRowId]
  );

  const totalAreaSqm = useMemo(() => {
    return Number(
      rows.reduce((sum, r) => sum + computeRowAreaSqm(r), 0).toFixed(2)
    );
  }, [rows]);

  const totalPiecesQty = useMemo(
    () => rows.reduce((sum, r) => sum + r.qty, 0),
    [rows]
  );

  const totalEdgeBandM = useMemo(
    () =>
      Number(
        rows.reduce((sum, r) => sum + computeRowEdgeBandMeters(r), 0).toFixed(2)
      ),
    [rows]
  );

  const activeSheet = useMemo(
    () =>
      NESTING_SHEETS.find((s) => s.sheetId === selectedSheetId) ??
      NESTING_SHEETS[0],
    [selectedSheetId]
  );

  const selectedNestingPart = useMemo(() => {
    if (!activeSheet) return null;
    return (
      activeSheet.parts.find((p) => p.partId === selectedPartId) ??
      activeSheet.parts[0] ??
      null
    );
  }, [activeSheet, selectedPartId]);

  const updateSelectedRow = (
    updater: (row: StudioParametricRow) => StudioParametricRow
  ) => {
    if (!selectedRow) return;
    setRows((prev) =>
      prev.map((r) => (r.rowId === selectedRow.rowId ? updater(r) : r))
    );
  };

  const handleAddRow = () => {
    const preset = KIND_PRESETS[newRowKind];
    const orderNum = rows.length + 1;
    const seqStr = String(nextSeq).padStart(2, "0");
    const created: StudioParametricRow = {
      rowId: `row-custom-${nextSeq}`,
      rowOrder: orderNum,
      code: `${preset.prefix}-${seqStr}`,
      titleFa: preset.defaultTitleFa,
      kind: newRowKind,
      kindLabelFa: preset.labelFa,
      heightMm: preset.heightMm,
      widthMm: preset.widthMm,
      thicknessMm: preset.thicknessMm,
      qty: 1,
      edges: { L1: 2, L2: 2, W1: 2, W2: 2 },
      coatingFa: "پلی‌اورتان مات",
      cncRequired: preset.cncRequired,
      ...preset.extra,
    };
    setRows((prev) => [...prev, created]);
    setSelectedRowId(created.rowId);
    setNextSeq((n) => n + 1);
    setStudioStatus(`ردیف جدید ${created.code} به فهرست قطعات اضافه شد.`);
  };

  const handleDuplicateSelected = () => {
    if (!selectedRow) return;
    const seqStr = String(nextSeq).padStart(2, "0");
    const basePrefix = selectedRow.code.split("-")[0] ?? "PRT";
    const clone: StudioParametricRow = {
      ...selectedRow,
      rowId: `row-copy-${nextSeq}`,
      rowOrder: rows.length + 1,
      code: `${basePrefix}-${seqStr}`,
      titleFa: `${selectedRow.titleFa} (کپی)`,
      edges: { ...selectedRow.edges },
    };
    setRows((prev) => [...prev, clone]);
    setSelectedRowId(clone.rowId);
    setNextSeq((n) => n + 1);
    setStudioStatus(`کپی ردیف ${selectedRow.code} با کد ${clone.code} ساخته شد.`);
  };

  const handleDeleteRow = (rowId: string) => {
    const target = rows.find((r) => r.rowId === rowId);
    setRows((prev) => {
      const next = prev
        .filter((r) => r.rowId !== rowId)
        .map((r, idx) => ({ ...r, rowOrder: idx + 1 }));
      if (selectedRowId === rowId) {
        setSelectedRowId(next[0]?.rowId ?? "");
      }
      return next;
    });
    if (target) {
      setStudioStatus(`ردیف ${target.code} از جدول حذف شد.`);
    }
  };

  const handleResetRows = () => {
    setRows(INITIAL_STUDIO_ROWS);
    setSelectedRowId(INITIAL_STUDIO_ROWS[0]?.rowId ?? "");
    setZoomPercent(100);
    setStudioStatus("جدول قطعات به حالت اولیه پروژه بازنشانی شد.");
  };

  const handleRecalculateNesting = (nextKerf: 3 | 4) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setNestingBusy(true);
    setKerfMm(nextKerf);
    timerRef.current = setTimeout(() => {
      setNestingBusy(false);
      setStudioStatus(
        `نقشه برش با ضخامت تیغه ${toFaDigits(nextKerf)} میلی‌متر بازبینی شد.`
      );
    }, 220);
  };

  const stepAmount = snapTo5Mm ? 5 : 1;

  // Grid column span rules per layout ratio on lg screens
  const paneCols = useMemo(() => {
    if (layoutRatio === "fast_entry") {
      return {
        list: "lg:col-span-5",
        canvas: "lg:col-span-4",
        inspector: "lg:col-span-3",
      };
    }
    if (layoutRatio === "wide_canvas") {
      return {
        list: "lg:col-span-3",
        canvas: "lg:col-span-6",
        inspector: "lg:col-span-3",
      };
    }
    return {
      list: "lg:col-span-4",
      canvas: "lg:col-span-5",
      inspector: "lg:col-span-3",
    };
  }, [layoutRatio]);

  return (
    <section
      dir="rtl"
      aria-label="استودیو طراحی پارامتریک و چیدمان برش"
      className="min-h-[720px] rounded-lg border border-[#E5E2DC] bg-[#F6F5F1] text-[#1C1917] overflow-x-hidden"
    >
      {/* Top Studio Header */}
      <header className="border-b border-[#E5E2DC] bg-white px-4 py-4 sm:px-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded border border-[#D6D3CD] bg-[#F6F5F1] px-2 py-0.5 font-mono text-xs font-semibold text-[#44403C]">
                {STUDIO_PROJECT_META.draftCode}
              </span>
              <h2 className="text-lg font-bold text-[#1C1917] sm:text-xl">
                {STUDIO_PROJECT_META.projectTitle}
              </h2>
              <span className="text-xs text-[#57534E]">
                ({STUDIO_PROJECT_META.autosaveLabel})
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#57534E] nums-fa">
              <span>مشتری: {STUDIO_PROJECT_META.customerName}</span>
              <span>ورق پایه: {STUDIO_PROJECT_META.materialType}</span>
              <span>پوشش: {STUDIO_PROJECT_META.coating}</span>
              <span>
                اُورسایز پرس: {toFaDigits(STUDIO_PROJECT_META.pressOversizeMm)}{" "}
                میل
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Layout Ratio Switcher (only shown in studio mode) */}
            {mode === "studio" && (
              <div
                role="group"
                aria-label="تناسب عرض پنل‌های استودیو"
                className="inline-flex rounded-md border border-[#D6D3CD] bg-[#FAFAF8] p-1"
              >
                {(
                  [
                    { id: "fast_entry", label: "ورود سریع" },
                    { id: "balanced", label: "متعادل CAD" },
                    { id: "wide_canvas", label: "بوم بزرگ" },
                  ] as const
                ).map((ratio) => (
                  <button
                    key={ratio.id}
                    type="button"
                    aria-pressed={layoutRatio === ratio.id}
                    onClick={() => setLayoutRatio(ratio.id)}
                    className={cn(
                      "min-h-[36px] cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]",
                      layoutRatio === ratio.id
                        ? "bg-white text-[#C2410C] shadow-xs border border-[#E5E2DC]"
                        : "text-[#57534E] hover:text-[#1C1917]"
                    )}
                  >
                    {ratio.label}
                  </button>
                ))}
              </div>
            )}

            {/* Studio / Nesting Switcher */}
            <div
              role="tablist"
              aria-label="بخش استودیو"
              className="inline-flex rounded-md border border-[#D6D3CD] bg-[#F6F5F1] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "studio"}
                onClick={() => setMode("studio")}
                className={cn(
                  "min-h-[38px] cursor-pointer rounded px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]",
                  mode === "studio"
                    ? "bg-[#292524] text-white"
                    : "text-[#57534E] hover:bg-white hover:text-[#1C1917]"
                )}
              >
                استودیو طراحی
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "nesting"}
                onClick={() => setMode("nesting")}
                className={cn(
                  "min-h-[38px] cursor-pointer rounded px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]",
                  mode === "nesting"
                    ? "bg-[#292524] text-white"
                    : "text-[#57534E] hover:bg-white hover:text-[#1C1917]"
                )}
              >
                چیدمان و برش (Nesting)
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Live Project Totals Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E2DC] bg-[#FAFAF8] px-4 py-2.5 text-xs sm:px-6">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 nums-fa">
          <span>
            تعداد ردیف:{" "}
            <strong className="font-bold text-[#1C1917]">
              {toFaDigits(rows.length)}
            </strong>
          </span>
          <span>
            جمع قطعات:{" "}
            <strong className="font-bold text-[#1C1917]">
              {toFaDigits(totalPiecesQty)} عدد
            </strong>
          </span>
          <span>
            مساحت خالص کل:{" "}
            <strong className="font-bold text-[#C2410C]">
              {toFaDigits(totalAreaSqm)} مترمربع
            </strong>
          </span>
          <span>
            نوار لبه تخمینی:{" "}
            <strong className="font-bold text-[#1C1917]">
              {toFaDigits(totalEdgeBandM)} متر طول
            </strong>
          </span>
        </div>

        {studioStatus && (
          <div role="status" className="flex items-center gap-1.5 text-[#15803D]">
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{studioStatus}</span>
          </div>
        )}
      </div>

      {/* Main Workspace */}
      {mode === "studio" ? (
        <div className="p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Pane 1: Parametric Row List */}
            <div
              className={cn(
                "flex flex-col rounded-lg border border-[#D6D3CD] bg-white",
                paneCols.list
              )}
            >
              <div className="border-b border-[#E5E2DC] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#1C1917]">
                    فهرست قطعات پارامتریک
                  </h3>
                  <button
                    type="button"
                    onClick={handleResetRows}
                    className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded border border-[#D6D3CD] bg-[#FAFAF8] px-2.5 py-1 text-xs font-medium text-[#44403C] hover:bg-[#F1EFEA] focus-visible:outline-2 focus-visible:outline-[#C2410C]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>بازنشانی</span>
                  </button>
                </div>

                {/* Add / Duplicate Bar */}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <label htmlFor="antislop-kind-select" className="sr-only">
                    نوع قطعه جدید
                  </label>
                  <select
                    id="antislop-kind-select"
                    value={newRowKind}
                    onChange={(e) =>
                      setNewRowKind(e.target.value as StudioRowKind)
                    }
                    className="min-h-[38px] flex-1 rounded-md border border-[#D6D3CD] bg-white px-2.5 text-xs text-[#1C1917] focus:border-[#C2410C] focus-visible:outline-2 focus-visible:outline-[#C2410C]"
                  >
                    {(Object.keys(KIND_PRESETS) as StudioRowKind[]).map((k) => (
                      <option key={k} value={k}>
                        {KIND_PRESETS[k].labelFa}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddRow}
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-md bg-[#292524] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1C1917] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>افزودن</span>
                  </button>
                  <button
                    type="button"
                    disabled={!selectedRow}
                    onClick={handleDuplicateSelected}
                    aria-label="کپی ردیف انتخاب‌شده"
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-md border border-[#D6D3CD] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-[#F5F4F0] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>کپی</span>
                  </button>
                </div>
              </div>

              {rows.length === 0 ? (
                <div className="p-6 text-center">
                  <p className="text-sm font-semibold text-[#1C1917]">
                    هیچ ردیف قطعه‌ای در این پروژه نیست
                  </p>
                  <p className="mt-1 text-xs text-[#57534E]">
                    از منوی بالا یک نوع قطعه اضافه کنید یا جدول پروژه را بازنشانی کنید.
                  </p>
                  <button
                    type="button"
                    onClick={handleResetRows}
                    className="mt-4 min-h-[40px] cursor-pointer rounded-md bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#9A3412] focus-visible:outline-2 focus-visible:outline-[#C2410C]"
                  >
                    بازگردانی قطعات اولیه
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#EEECE7]">
                  {rows.map((row) => {
                    const isSelected = selectedRow?.rowId === row.rowId;
                    const rowError = getRowValidationError(row);
                    const areaSqm = computeRowAreaSqm(row);
                    const hasWarn = Boolean(row.warningFa || rowError);

                    return (
                      <div
                        key={row.rowId}
                        className={cn(
                          "p-3 transition-colors",
                          isSelected ? "bg-[#FFF7ED]" : "bg-white hover:bg-[#FAFAF8]"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => setSelectedRowId(row.rowId)}
                            className="min-w-0 flex-1 cursor-pointer text-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-bold text-[#44403C]">
                                {row.code}
                              </span>
                              <span className="text-sm font-bold text-[#1C1917]">
                                {row.titleFa}
                              </span>
                              {hasWarn && (
                                <AlertTriangle
                                  className="h-3.5 w-3.5 shrink-0 text-[#B45309]"
                                  aria-label="دارای هشدار فنی"
                                />
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[#57534E] nums-fa">
                              <span>
                                {toFaDigits(row.heightMm)} ×{" "}
                                {toFaDigits(row.widthMm)} ×{" "}
                                {toFaDigits(row.thicknessMm)} میل
                              </span>
                              <span>تعداد: {toFaDigits(row.qty)}</span>
                              <span>{toFaDigits(areaSqm)} م‌مربع</span>
                            </div>
                          </button>

                          <button
                            type="button"
                            aria-label={`حذف ردیف ${row.code}`}
                            onClick={() => handleDeleteRow(row.rowId)}
                            className="min-h-[34px] min-w-[34px] cursor-pointer rounded p-1.5 text-[#78716C] hover:bg-[#FEF2F2] hover:text-[#B91C1C] focus-visible:outline-2 focus-visible:outline-[#C2410C]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        {row.warningFa && (
                          <p className="mt-2 rounded border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-[11px] leading-relaxed text-[#92400E]">
                            {row.warningFa}
                          </p>
                        )}
                        {rowError && (
                          <p className="mt-2 rounded border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 text-[11px] leading-relaxed text-[#991B1B]">
                            {rowError}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Pane 2: Interactive 2D SVG CAD Canvas */}
            <div
              className={cn(
                "flex flex-col rounded-lg border border-[#D6D3CD] bg-white",
                paneCols.canvas
              )}
            >
              {/* CAD Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E2DC] px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#1C1917]">
                    نقشه مهندسی ۲ بعدی
                  </span>
                  {selectedRow && (
                    <span className="rounded bg-[#F6F5F1] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#57534E]">
                      {selectedRow.code}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={showGrid}
                    onClick={() => setShowGrid((g) => !g)}
                    className={cn(
                      "inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded border px-2 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-[#C2410C]",
                      showGrid
                        ? "border-[#292524] bg-[#292524] text-white"
                        : "border-[#D6D3CD] bg-white text-[#44403C]"
                    )}
                  >
                    <Grid className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>شبکه</span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={snapTo5Mm}
                    onClick={() => setSnapTo5Mm((s) => !s)}
                    className={cn(
                      "inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded border px-2 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-[#C2410C]",
                      snapTo5Mm
                        ? "border-[#C2410C] bg-[#FFF7ED] text-[#9A3412]"
                        : "border-[#D6D3CD] bg-white text-[#44403C]"
                    )}
                  >
                    <Magnet className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>گام ۵ میل</span>
                  </button>

                  <div className="flex items-center rounded border border-[#D6D3CD] bg-[#FAFAF8]">
                    <button
                      type="button"
                      aria-label="کوچک‌نمایی نقشه"
                      onClick={() =>
                        setZoomPercent((z) => clampNumber(z - 15, 60, 160))
                      }
                      className="min-h-[32px] cursor-pointer px-2 text-[#1C1917] hover:bg-[#E5E2DC] focus-visible:outline-2 focus-visible:outline-[#C2410C]"
                    >
                      <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <span className="min-w-[44px] text-center text-[11px] font-semibold text-[#1C1917] nums-fa">
                      {toFaDigits(zoomPercent)}٪
                    </span>
                    <button
                      type="button"
                      aria-label="بزرگ‌نمایی نقشه"
                      onClick={() =>
                        setZoomPercent((z) => clampNumber(z + 15, 60, 160))
                      }
                      className="min-h-[32px] cursor-pointer px-2 text-[#1C1917] hover:bg-[#E5E2DC] focus-visible:outline-2 focus-visible:outline-[#C2410C]"
                    >
                      <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="تطبیق اندازه بوم"
                      onClick={() => setZoomPercent(100)}
                      className="min-h-[32px] cursor-pointer border-r border-[#D6D3CD] px-2 text-[11px] font-medium text-[#1C1917] hover:bg-[#E5E2DC] focus-visible:outline-2 focus-visible:outline-[#C2410C]"
                    >
                      Fit
                    </button>
                  </div>
                </div>
              </div>

              {/* SVG Viewport */}
              {selectedRow ? (
                <div className="flex flex-1 flex-col justify-between bg-[#FAF9F6] p-3">
                  <div className="relative flex min-h-[360px] flex-1 items-center justify-center overflow-hidden rounded border border-[#E5E2DC] bg-white">
                    <CadPartSvg
                      row={selectedRow}
                      showGrid={showGrid}
                      zoomPercent={zoomPercent}
                    />
                  </div>

                  {/* Technical Footer Strip */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded border border-[#E5E2DC] bg-white px-3 py-2 text-xs text-[#57534E] nums-fa">
                    <span>
                      نوع هندسه:{" "}
                      <strong className="text-[#1C1917]">
                        {selectedRow.kindLabelFa}
                      </strong>
                    </span>
                    <span>
                      ماشین‌کاری:{" "}
                      <strong className="text-[#1C1917]">
                        {selectedRow.cncRequired ? "نیازمند CNC" : "برش و نوار"}
                      </strong>
                    </span>
                    <span>
                      جذب گام:{" "}
                      <strong className="text-[#1C1917]">
                        {snapTo5Mm ? "۵ میلی‌متر" : "۱ میلی‌متر"}
                      </strong>
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-1 items-center justify-center p-8 text-sm text-[#57534E]">
                  برای نمایش نقشه دو بعدی، یک قطعه از فهرست انتخاب کنید.
                </div>
              )}
            </div>

            {/* Pane 3: Live Parametric Inspector */}
            <div
              className={cn(
                "rounded-lg border border-[#D6D3CD] bg-white p-4",
                paneCols.inspector
              )}
            >
              <h3 className="border-b border-[#EEECE7] pb-2.5 text-sm font-bold text-[#1C1917]">
                بازرس ابعاد و نوارکاری
              </h3>

              {selectedRow ? (
                <div className="mt-3.5 space-y-4">
                  {/* Validation Error Alert */}
                  {getRowValidationError(selectedRow) && (
                    <div
                      role="alert"
                      className="rounded border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-xs text-[#991B1B]"
                    >
                      {getRowValidationError(selectedRow)}
                    </div>
                  )}

                  {/* Height / Width / Thickness / Qty */}
                  <div className="grid grid-cols-2 gap-3">
                    <DimensionInput
                      id="inp-height"
                      label="طول / ارتفاع (میل)"
                      value={selectedRow.heightMm}
                      step={stepAmount}
                      min={50}
                      max={2800}
                      onChange={(val) =>
                        updateSelectedRow((r) => ({ ...r, heightMm: val }))
                      }
                    />
                    <DimensionInput
                      id="inp-width"
                      label="عرض (میل)"
                      value={selectedRow.widthMm}
                      step={stepAmount}
                      min={50}
                      max={1220}
                      onChange={(val) =>
                        updateSelectedRow((r) => ({ ...r, widthMm: val }))
                      }
                    />
                    <DimensionInput
                      id="inp-thickness"
                      label="ضخامت (میل)"
                      value={selectedRow.thicknessMm}
                      step={1}
                      min={6}
                      max={38}
                      onChange={(val) =>
                        updateSelectedRow((r) => ({ ...r, thicknessMm: val }))
                      }
                    />
                    <DimensionInput
                      id="inp-qty"
                      label="تعداد (عدد)"
                      value={selectedRow.qty}
                      step={1}
                      min={1}
                      max={200}
                      onChange={(val) =>
                        updateSelectedRow((r) => ({ ...r, qty: val }))
                      }
                    />
                  </div>

                  {/* Kind-specific geometry parameter */}
                  {selectedRow.kind === "col_stave" && (
                    <DimensionInput
                      id="inp-staves"
                      label="تعداد لت شیار (عدد)"
                      value={selectedRow.stavesCount ?? 6}
                      step={1}
                      min={2}
                      max={16}
                      onChange={(val) =>
                        updateSelectedRow((r) => ({
                          ...r,
                          stavesCount: clampNumber(val, 2, 16),
                        }))
                      }
                    />
                  )}
                  {(selectedRow.kind === "door_frame" ||
                    selectedRow.kind === "coffeebar_glass") && (
                    <DimensionInput
                      id="inp-frame-w"
                      label="پهنای قاب دور (میل)"
                      value={selectedRow.frameWidthMm ?? 55}
                      step={stepAmount}
                      min={30}
                      max={150}
                      onChange={(val) =>
                        updateSelectedRow((r) => ({
                          ...r,
                          frameWidthMm: clampNumber(val, 30, 150),
                        }))
                      }
                    />
                  )}
                  {selectedRow.kind === "hood_arch" && (
                    <DimensionInput
                      id="inp-radius"
                      label="شعاع قوس R (میل)"
                      value={selectedRow.radiusMm ?? 100}
                      step={stepAmount}
                      min={20}
                      max={300}
                      onChange={(val) =>
                        updateSelectedRow((r) => ({
                          ...r,
                          radiusMm: clampNumber(val, 20, 300),
                        }))
                      }
                    />
                  )}
                  {selectedRow.kind === "corner_miter" && (
                    <DimensionInput
                      id="inp-miter"
                      label="زاویه فارسی‌بر (درجه)"
                      value={selectedRow.miterAngleDeg ?? 45}
                      step={5}
                      min={15}
                      max={75}
                      onChange={(val) =>
                        updateSelectedRow((r) => ({
                          ...r,
                          miterAngleDeg: clampNumber(val, 15, 75),
                        }))
                      }
                    />
                  )}

                  {/* Edge Banding Selectors */}
                  <div className="border-t border-[#EEECE7] pt-3.5">
                    <div className="mb-2 flex items-center justify-between text-xs">
                      <span className="font-bold text-[#1C1917]">
                        نوار لبه چهار طرف (میلی‌متر)
                      </span>
                      <span className="text-[#57534E] nums-fa">
                        {toFaDigits(computeRowEdgeBandMeters(selectedRow))} متر
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { key: "L1", label: "طول ۱ (L1)" },
                          { key: "L2", label: "طول ۲ (L2)" },
                          { key: "W1", label: "عرض ۱ (W1)" },
                          { key: "W2", label: "عرض ۲ (W2)" },
                        ] as const
                      ).map((side) => {
                        const currentMm = selectedRow.edges[side.key];
                        return (
                          <div
                            key={side.key}
                            className="rounded border border-[#E5E2DC] bg-[#FAFAF8] p-2"
                          >
                            <div className="mb-1.5 text-[11px] font-medium text-[#44403C]">
                              {side.label}
                            </div>
                            <div className="flex gap-1">
                              {[0, 1, 2].map((mm) => (
                                <button
                                  key={mm}
                                  type="button"
                                  aria-pressed={currentMm === mm}
                                  onClick={() =>
                                    updateSelectedRow((r) => ({
                                      ...r,
                                      edges: {
                                        ...r.edges,
                                        [side.key]: mm,
                                      } as EdgeBandSides,
                                    }))
                                  }
                                  className={cn(
                                    "min-h-[30px] flex-1 cursor-pointer rounded text-[11px] font-semibold nums-fa transition-colors focus-visible:outline-2 focus-visible:outline-[#C2410C]",
                                    currentMm === mm
                                      ? mm === 0
                                        ? "bg-[#292524] text-white"
                                        : "bg-[#C2410C] text-white"
                                      : "border border-[#D6D3CD] bg-white text-[#44403C] hover:bg-[#F1EFEA]"
                                  )}
                                >
                                  {mm === 0 ? "ندارد" : `${toFaDigits(mm)} میل`}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Live Calculated Summary Card */}
                  <div className="rounded-md border border-[#E5E2DC] bg-[#F6F5F1] p-3 text-xs nums-fa">
                    <div className="flex items-center justify-between">
                      <span className="text-[#57534E]">مساحت کل این ردیف:</span>
                      <span className="text-sm font-bold text-[#1C1917]">
                        {toFaDigits(computeRowAreaSqm(selectedRow))} مترمربع
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between">
                      <span className="text-[#57534E]">پوشش سطح:</span>
                      <span className="font-medium text-[#1C1917]">
                        {selectedRow.coatingFa}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-4 text-xs text-[#57534E]">
                  ردیفی برای ویرایش انتخاب نشده است.
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Nesting View */
        <div className="p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Sheet Map Area */}
            <div className="space-y-4 lg:col-span-8">
              {/* Sheet selector + kerf recalculation */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#D6D3CD] bg-white p-3.5">
                <div
                  role="tablist"
                  aria-label="ورق‌های چیدمان برش"
                  className="flex flex-wrap gap-2"
                >
                  {NESTING_SHEETS.map((sheet) => {
                    const active = activeSheet?.sheetId === sheet.sheetId;
                    return (
                      <button
                        key={sheet.sheetId}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setSelectedSheetId(sheet.sheetId);
                          setSelectedPartId(sheet.parts[0]?.partId ?? null);
                        }}
                        className={cn(
                          "min-h-[40px] cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]",
                          active
                            ? "border-[#292524] bg-[#292524] text-white"
                            : "border-[#D6D3CD] bg-[#FAFAF8] text-[#1C1917] hover:bg-[#F1EFEA]"
                        )}
                      >
                        {sheet.sheetCode}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#57534E]">ضخامت تیغه برش:</span>
                  {([3, 4] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      disabled={nestingBusy}
                      aria-pressed={kerfMm === k}
                      onClick={() => handleRecalculateNesting(k)}
                      className={cn(
                        "min-h-[36px] cursor-pointer rounded border px-2.5 py-1 text-xs font-medium nums-fa focus-visible:outline-2 focus-visible:outline-[#C2410C]",
                        kerfMm === k
                          ? "border-[#C2410C] bg-[#FFF7ED] text-[#9A3412]"
                          : "border-[#D6D3CD] bg-white text-[#44403C]"
                      )}
                    >
                      {toFaDigits(k)} میل
                    </button>
                  ))}
                </div>
              </div>

              {activeSheet && (
                <div className="rounded-lg border border-[#D6D3CD] bg-white p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <h3 className="text-sm font-bold text-[#1C1917]">
                        {activeSheet.sheetCode}
                      </h3>
                      <p className="mt-0.5 text-[#57534E] nums-fa">
                        برند و ابعاد خام: {activeSheet.materialName} (
                        {toFaDigits(activeSheet.sheetLengthMm)} ×{" "}
                        {toFaDigits(activeSheet.sheetWidthMm)} میلی‌متر)
                      </p>
                    </div>

                    <div className="flex items-center gap-3 nums-fa">
                      <span className="rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 font-semibold text-[#15803D]">
                        بهره مفید: {toFaDigits(activeSheet.usablePercent)}٪
                      </span>
                      <span className="rounded border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 font-semibold text-[#B91C1C]">
                        پرت برش: {toFaDigits(activeSheet.wastePercent)}٪
                      </span>
                    </div>
                  </div>

                  {/* Scaled 2D SVG Sheet Map */}
                  <div className="relative overflow-hidden rounded-md border border-[#D6D3CD] bg-[#F5F4F0] p-3">
                    {nestingBusy && (
                      <div
                        role="status"
                        className="absolute inset-0 z-10 flex items-center justify-center bg-white/85 text-sm font-semibold text-[#1C1917]"
                      >
                        در حال بازچینی قطعات با تیغه {toFaDigits(kerfMm)} میلی‌متر...
                      </div>
                    )}
                    <svg
                      viewBox={`0 0 ${activeSheet.sheetLengthMm} ${activeSheet.sheetWidthMm}`}
                      className="h-auto w-full rounded border border-[#A8A29E] bg-[#FDFCF9]"
                      role="img"
                      aria-label={`نقشه برش ${activeSheet.sheetCode}`}
                    >
                      {/* Raw sheet trim margin */}
                      <rect
                        x={15}
                        y={15}
                        width={activeSheet.sheetLengthMm - 30}
                        height={activeSheet.sheetWidthMm - 30}
                        fill="none"
                        stroke="#D6D3CD"
                        strokeWidth={4}
                        strokeDasharray="18 12"
                      />

                      {activeSheet.parts.map((part) => {
                        const tone = NESTING_TONE_STYLES[part.tone];
                        const isSelected =
                          selectedNestingPart?.partId === part.partId;
                        return (
                          <g
                            key={part.partId}
                            role="button"
                            tabIndex={0}
                            aria-label={`${part.code} ${part.labelFa} ابعاد ${part.widthMm} در ${part.heightMm}`}
                            onClick={() => setSelectedPartId(part.partId)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelectedPartId(part.partId);
                              }
                            }}
                            className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[#C2410C]"
                          >
                            <rect
                              x={part.xMm}
                              y={part.yMm}
                              width={part.widthMm}
                              height={part.heightMm}
                              fill={isSelected ? tone.activeFill : tone.fill}
                              stroke={isSelected ? "#C2410C" : tone.stroke}
                              strokeWidth={isSelected ? 12 : 5}
                              rx={6}
                            />
                            <text
                              x={part.xMm + part.widthMm / 2}
                              y={part.yMm + part.heightMm / 2 - 18}
                              textAnchor="middle"
                              dominantBaseline="middle"
                              fill={tone.text}
                              fontSize={Math.min(54, part.heightMm * 0.22)}
                              fontWeight="700"
                              style={{ fontFamily: "sans-serif" }}
                            >
                              {part.code}
                            </text>
                            <text
                              x={part.xMm + part.widthMm / 2}
                              y={part.yMm + part.heightMm / 2 + 34}
                              textAnchor="middle"
                              dominantBaseline="middle"
                              fill={tone.text}
                              fontSize={Math.min(40, part.heightMm * 0.16)}
                              style={{ fontFamily: "var(--font-vazirmatn)" }}
                            >
                              {`${toFaDigits(part.widthMm)}×${toFaDigits(
                                part.heightMm
                              )}`}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>
              )}
            </div>

            {/* Cut List & Selected Part Specs */}
            <div className="space-y-4 lg:col-span-4">
              {selectedNestingPart && (
                <div className="rounded-lg border border-[#D6D3CD] bg-white p-4">
                  <div className="flex items-center justify-between border-b border-[#EEECE7] pb-2.5">
                    <h3 className="text-sm font-bold text-[#1C1917]">
                      مشخصات قطعه انتخاب‌شده
                    </h3>
                    <span className="font-mono text-xs font-bold text-[#C2410C]">
                      {selectedNestingPart.code}
                    </span>
                  </div>
                  <dl className="mt-3 space-y-2 text-xs nums-fa">
                    <div className="flex justify-between">
                      <dt className="text-[#57534E]">عنوان قطعه:</dt>
                      <dd className="font-semibold text-[#1C1917]">
                        {selectedNestingPart.labelFa}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#57534E]">ابعاد برش روی ورق:</dt>
                      <dd className="font-semibold text-[#1C1917]">
                        {toFaDigits(selectedNestingPart.widthMm)} ×{" "}
                        {toFaDigits(selectedNestingPart.heightMm)} میلی‌متر
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#57534E]">مختصات مبدا (X, Y):</dt>
                      <dd className="font-semibold text-[#1C1917]">
                        ({toFaDigits(selectedNestingPart.xMm)},{" "}
                        {toFaDigits(selectedNestingPart.yMm)})
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#57534E]">چرخش ۹۰ درجه:</dt>
                      <dd className="font-semibold text-[#1C1917]">
                        {selectedNestingPart.rotated ? "بله (چرخیده)" : "خیر"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#57534E]">عملیات CNC:</dt>
                      <dd className="font-semibold text-[#1C1917]">
                        {selectedNestingPart.hasCnc ? "دارد" : "ندارد"}
                      </dd>
                    </div>
                  </dl>
                </div>
              )}

              {activeSheet && (
                <div className="rounded-lg border border-[#D6D3CD] bg-white p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#1C1917]">
                      قطعات چیده‌شده روی ورق
                    </h3>
                    <span className="text-xs text-[#57534E] nums-fa">
                      {toFaDigits(activeSheet.parts.length)} قطعه
                    </span>
                  </div>
                  <div className="space-y-2">
                    {activeSheet.parts.map((part) => {
                      const active =
                        selectedNestingPart?.partId === part.partId;
                      return (
                        <button
                          key={part.partId}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSelectedPartId(part.partId)}
                          className={cn(
                            "flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-md border px-3 py-2 text-right transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]",
                            active
                              ? "border-[#C2410C] bg-[#FFF7ED]"
                              : "border-[#E5E2DC] bg-[#FAFAF8] hover:bg-white"
                          )}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[#1C1917]">
                                {part.code}
                              </span>
                              <span className="text-xs font-medium text-[#1C1917]">
                                {part.labelFa}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#57534E] nums-fa">
                              {toFaDigits(part.widthMm)} ×{" "}
                              {toFaDigits(part.heightMm)} میل
                              {part.rotated ? " | چرخش ۹۰°" : ""}
                            </div>
                          </div>
                          {part.hasCnc && (
                            <span className="rounded border border-[#D6D3CD] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#44403C]">
                              CNC
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function DimensionInput({
  id,
  label,
  value,
  step,
  min,
  max,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  step: number;
  min: number;
  max: number;
  onChange: (val: number) => void;
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1 block text-[11px] font-medium text-[#44403C]"
      >
        {label}
      </label>
      <div className="flex items-center overflow-hidden rounded-md border border-[#D6D3CD] bg-white focus-within:border-[#C2410C] focus-within:ring-1 focus-within:ring-[#C2410C]">
        <button
          type="button"
          aria-label={`کاهش ${label}`}
          onClick={() => onChange(Math.max(min, value - step))}
          className="min-h-[36px] cursor-pointer border-l border-[#E5E2DC] bg-[#FAFAF8] px-2 text-xs font-bold text-[#1C1917] hover:bg-[#E5E2DC] focus-visible:outline-2 focus-visible:outline-[#C2410C]"
        >
          -
        </button>
        <input
          id={id}
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (!Number.isNaN(parsed)) {
              onChange(parsed);
            }
          }}
          className="min-h-[36px] w-full bg-white px-1.5 text-center font-mono text-xs font-semibold text-[#1C1917] outline-none nums-fa"
        />
        <button
          type="button"
          aria-label={`افزایش ${label}`}
          onClick={() => onChange(Math.min(max, value + step))}
          className="min-h-[36px] cursor-pointer border-r border-[#E5E2DC] bg-[#FAFAF8] px-2 text-xs font-bold text-[#1C1917] hover:bg-[#E5E2DC] focus-visible:outline-2 focus-visible:outline-[#C2410C]"
        >
          +
        </button>
      </div>
    </div>
  );
}

function CadPartSvg({
  row,
  showGrid,
  zoomPercent,
}: {
  row: StudioParametricRow;
  showGrid: boolean;
  zoomPercent: number;
}) {
  const safeW = Math.max(80, row.widthMm);
  const safeH = Math.max(80, row.heightMm);
  const baseScale = Math.min(300 / safeW, 230 / safeH) * (zoomPercent / 100);
  const drawW = Math.max(36, safeW * baseScale);
  const drawH = Math.max(36, safeH * baseScale);

  const vbW = 600;
  const vbH = 400;
  const cx = vbW / 2;
  const cy = vbH / 2;
  const x = cx - drawW / 2;
  const y = cy - drawH / 2;

  const archR = clampNumber(
    (row.radiusMm ?? 100) * baseScale,
    12,
    Math.min(drawW * 0.42, drawH * 0.65)
  );
  const framePx = clampNumber(
    (row.frameWidthMm ?? 55) * baseScale,
    8,
    Math.min(drawW, drawH) * 0.34
  );
  const staveCount = clampNumber(row.stavesCount ?? 6, 2, 16);

  const renderPartGeometry = () => {
    switch (row.kind) {
      case "col_stave": {
        const railH = Math.max(8, drawH * 0.05);
        const fluteAreaW = drawW - 16;
        const stepW = fluteAreaW / staveCount;
        return (
          <g>
            <rect
              x={x}
              y={y}
              width={drawW}
              height={drawH}
              fill="#F3EDE2"
              stroke="#292524"
              strokeWidth={1.75}
            />
            {Array.from({ length: staveCount }).map((_, idx) => {
              const fx = x + 8 + idx * stepW;
              return (
                <rect
                  key={idx}
                  x={fx + 2}
                  y={y + railH}
                  width={Math.max(4, stepW - 4)}
                  height={Math.max(10, drawH - railH * 2)}
                  fill="#E4DAC9"
                  stroke="#8B5E34"
                  strokeWidth={1}
                />
              );
            })}
          </g>
        );
      }

      case "door_frame": {
        const innerW = Math.max(10, drawW - framePx * 2);
        const innerH = Math.max(10, drawH - framePx * 2);
        return (
          <g>
            <rect
              x={x}
              y={y}
              width={drawW}
              height={drawH}
              fill="#F3EDE2"
              stroke="#292524"
              strokeWidth={1.75}
            />
            <rect
              x={x + framePx}
              y={y + framePx}
              width={innerW}
              height={innerH}
              fill="#EAE2D3"
              stroke="#8B5E34"
              strokeWidth={1.25}
            />
            <rect
              x={x + framePx + 5}
              y={y + framePx + 5}
              width={Math.max(4, innerW - 10)}
              height={Math.max(4, innerH - 10)}
              fill="none"
              stroke="#A8A29E"
              strokeWidth={0.9}
              strokeDasharray="4 3"
            />
            {/* Concealed hinge cup bore indicators */}
            <circle
              cx={x + Math.min(12, framePx * 0.45)}
              cy={y + drawH * 0.18}
              r={4}
              fill="none"
              stroke="#C2410C"
              strokeWidth={1.2}
            />
            <circle
              cx={x + Math.min(12, framePx * 0.45)}
              cy={y + drawH * 0.82}
              r={4}
              fill="none"
              stroke="#C2410C"
              strokeWidth={1.2}
            />
          </g>
        );
      }

      case "hood_arch": {
        const legW = Math.max(14, drawW * 0.18);
        const archSpan = drawW - legW * 2;
        const archRise = Math.min(archR, drawH * 0.52);
        const bottomY = y + drawH;
        const pathD = [
          `M ${x} ${y}`,
          `L ${x + drawW} ${y}`,
          `L ${x + drawW} ${bottomY}`,
          `L ${x + drawW - legW} ${bottomY}`,
          `Q ${x + drawW - legW} ${bottomY - archRise} ${
            x + drawW - legW - archSpan * 0.25
          } ${bottomY - archRise}`,
          `L ${x + legW + archSpan * 0.25} ${bottomY - archRise}`,
          `Q ${x + legW} ${bottomY - archRise} ${x + legW} ${bottomY}`,
          `L ${x} ${bottomY}`,
          "Z",
        ].join(" ");
        return (
          <g>
            <path
              d={pathD}
              fill="#F3EDE2"
              stroke="#292524"
              strokeWidth={1.75}
            />
            <path
              d={`M ${x + legW + 6} ${bottomY - archRise - 8} L ${
                x + drawW - legW - 6
              } ${bottomY - archRise - 8}`}
              stroke="#8B5E34"
              strokeWidth={1}
              strokeDasharray="5 3"
            />
            <text
              x={cx}
              y={bottomY - archRise / 2 + 6}
              textAnchor="middle"
              fill="#C2410C"
              fontSize="12"
              fontWeight="700"
            >
              {`R${toFaDigits(row.radiusMm ?? 100)}`}
            </text>
          </g>
        );
      }

      case "coffeebar_glass": {
        const innerW = Math.max(12, drawW - framePx * 2);
        const innerH = Math.max(12, drawH - framePx * 2);
        const gx = x + framePx;
        const gy = y + framePx;
        return (
          <g>
            <rect
              x={x}
              y={y}
              width={drawW}
              height={drawH}
              fill="#F3EDE2"
              stroke="#292524"
              strokeWidth={1.75}
            />
            <rect
              x={gx}
              y={gy}
              width={innerW}
              height={innerH}
              fill="#E6F1F5"
              stroke="#0369A1"
              strokeWidth={1.25}
            />
            <line
              x1={gx + 8}
              y1={gy + innerH - 8}
              x2={gx + innerW - 8}
              y2={gy + 8}
              stroke="#7DD3FC"
              strokeWidth={1.2}
            />
            <line
              x1={gx + 16}
              y1={gy + innerH - 8}
              x2={gx + innerW - 8}
              y2={gy + 16}
              stroke="#BAE6FD"
              strokeWidth={1}
            />
            <text
              x={cx}
              y={cy + 4}
              textAnchor="middle"
              fill="#0C4A6E"
              fontSize="11"
              fontWeight="600"
            >
              فضای شیشه
            </text>
          </g>
        );
      }

      case "corner_miter": {
        const bevelW = Math.max(10, drawW * 0.24);
        return (
          <g>
            <rect
              x={x}
              y={y}
              width={drawW}
              height={drawH}
              fill="#F3EDE2"
              stroke="#292524"
              strokeWidth={1.75}
            />
            <polygon
              points={`${x},${y} ${x + bevelW},${y + 8} ${x + bevelW},${
                y + drawH - 8
              } ${x},${y + drawH}`}
              fill="#DFD4C3"
              stroke="#8B5E34"
              strokeWidth={1.2}
            />
            <line
              x1={x + bevelW}
              y1={y}
              x2={x + bevelW}
              y2={y + drawH}
              stroke="#C2410C"
              strokeWidth={1.2}
              strokeDasharray="5 3"
            />
            <text
              x={x + drawW / 2 + bevelW / 2}
              y={cy}
              textAnchor="middle"
              fill="#292524"
              fontSize="11"
              fontWeight="700"
            >
              {`${toFaDigits(row.miterAngleDeg ?? 45)}°`}
            </text>
          </g>
        );
      }
    }
  };

  return (
    <svg
      viewBox={`0 0 ${vbW} ${vbH}`}
      className="h-full w-full max-h-[420px]"
      role="img"
      aria-label={`ترسیم فنی ${row.titleFa} با ابعاد ${row.heightMm} در ${row.widthMm} میلی‌متر`}
    >
      {showGrid && (
        <defs>
          <pattern
            id="cad-grid-pattern"
            width="20"
            height="20"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 20 0 L 0 0 0 20"
              fill="none"
              stroke="#E7E5E4"
              strokeWidth="0.7"
            />
          </pattern>
        </defs>
      )}
      {showGrid && (
        <rect x="0" y="0" width={vbW} height={vbH} fill="url(#cad-grid-pattern)" />
      )}

      {/* Part geometry */}
      {renderPartGeometry()}

      {/* Edge-Band Visual Markers (L1 left, L2 right, W1 top, W2 bottom) */}
      {row.edges.L1 > 0 && (
        <line
          x1={x - 6}
          y1={y}
          x2={x - 6}
          y2={y + drawH}
          stroke={row.edges.L1 === 2 ? "#C2410C" : "#8B5E34"}
          strokeWidth={3.5}
        />
      )}
      {row.edges.L2 > 0 && (
        <line
          x1={x + drawW + 6}
          y1={y}
          x2={x + drawW + 6}
          y2={y + drawH}
          stroke={row.edges.L2 === 2 ? "#C2410C" : "#8B5E34"}
          strokeWidth={3.5}
        />
      )}
      {row.edges.W1 > 0 && (
        <line
          x1={x}
          y1={y - 6}
          x2={x + drawW}
          y2={y - 6}
          stroke={row.edges.W1 === 2 ? "#C2410C" : "#8B5E34"}
          strokeWidth={3.5}
        />
      )}
      {row.edges.W2 > 0 && (
        <line
          x1={x}
          y1={y + drawH + 6}
          x2={x + drawW}
          y2={y + drawH + 6}
          stroke={row.edges.W2 === 2 ? "#C2410C" : "#8B5E34"}
          strokeWidth={3.5}
        />
      )}

      {/* Width Dimension Line (Top) */}
      <g stroke="#44403C" strokeWidth={1}>
        <line x1={x} y1={y - 12} x2={x} y2={y - 32} />
        <line x1={x + drawW} y1={y - 12} x2={x + drawW} y2={y - 32} />
        <line x1={x} y1={y - 24} x2={x + drawW} y2={y - 24} />
      </g>
      <rect
        x={cx - 46}
        y={y - 34}
        width={92}
        height={18}
        rx={3}
        fill="#FFFFFF"
      />
      <text
        x={cx}
        y={y - 21}
        textAnchor="middle"
        fill="#1C1917"
        fontSize="11"
        fontWeight="700"
      >
        {`عرض ${toFaDigits(row.widthMm)} میل`}
      </text>

      {/* Height Dimension Line (Right) */}
      <g stroke="#44403C" strokeWidth={1}>
        <line x1={x + drawW + 12} y1={y} x2={x + drawW + 34} y2={y} />
        <line
          x1={x + drawW + 12}
          y1={y + drawH}
          x2={x + drawW + 34}
          y2={y + drawH}
        />
        <line
          x1={x + drawW + 26}
          y1={y}
          x2={x + drawW + 26}
          y2={y + drawH}
        />
      </g>
      <text
        x={x + drawW + 40}
        y={cy + 4}
        textAnchor="start"
        fill="#1C1917"
        fontSize="11"
        fontWeight="700"
      >
        {`${toFaDigits(row.heightMm)} میل`}
      </text>

      {/* Edge Band & Thickness Callouts */}
      <text x={14} y={24} fill="#57534E" fontSize="11" fontWeight="600">
        {`ضخامت: ${toFaDigits(row.thicknessMm)} میل | تعداد: ${toFaDigits(
          row.qty
        )}`}
      </text>
      <text x={14} y={vbH - 14} fill="#57534E" fontSize="10.5">
        {`نوار لبه: L1(${toFaDigits(row.edges.L1)}) L2(${toFaDigits(
          row.edges.L2
        )}) W1(${toFaDigits(row.edges.W1)}) W2(${toFaDigits(row.edges.W2)})`}
      </text>
    </svg>
  );
}
