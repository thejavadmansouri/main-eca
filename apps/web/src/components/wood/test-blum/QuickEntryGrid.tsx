"use client";

import * as React from "react";
import {
  Keyboard,
  Plus,
  Trash2,
  Copy,
  Scissors,
  CheckCircle2,
  Sparkles,
  Info,
  HelpCircle,
  FileSpreadsheet,
  Layers,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { toFa } from "@/lib/format";
import type { RawPartItem } from "./edge-deduction";

export function parseEdgeCode(code: string) {
  const c = String(code || "").trim().toLowerCase();
  switch (c) {
    case "4":
    case "all":
      return { top: true, bottom: true, left: true, right: true };
    case "2t":
      return { top: true, bottom: true, left: false, right: false };
    case "1t":
      return { top: true, bottom: false, left: false, right: false };
    case "2a":
      return { top: false, bottom: false, left: true, right: true };
    case "1a":
      return { top: false, bottom: false, left: true, right: false };
    case "1t1a":
      return { top: true, bottom: false, left: true, right: false };
    case "2t1a":
      return { top: true, bottom: true, left: true, right: false };
    case "1t2a":
      return { top: true, bottom: false, left: true, right: true };
    default:
      return { top: false, bottom: false, left: false, right: false };
  }
}

export const MATERIAL_OPTIONS = [
  { id: "white_16", name: "ام‌دی‌اف سفید صابونی ۱۶ میل", thickness: 16, color: "#f8fafc" },
  { id: "oak_18", name: "روکش بلوط طبیعی ۱۸ میل", thickness: 18, color: "#d97706" },
  { id: "walnut_18", name: "روکش گردو طبیعی ۱۸ میل", thickness: 18, color: "#78350f" },
  { id: "highgloss_16", name: "هایگلاس سفید براق ۱۶ میل", thickness: 16, color: "#e0f2fe" },
  { id: "fiber_4", name: "فیبر پشت ۳ یا ۴ میل", thickness: 4, color: "#cbd5e1" },
];

export interface QuickEntryRow {
  id: string;
  name: string;
  width: string;
  height: string;
  count: number;
  thickness: number;
  material: string;
  pvcCode: string;
  miter: string;
  liner: string;
  steelStrip: string;
  allowRotation: boolean;
  notes: string;
}

const createEmptyRow = (index: number): QuickEntryRow => ({
  id: `quick-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  name: `قطعه ${index}`,
  width: "",
  height: "",
  count: 1,
  thickness: 16,
  material: "white_16",
  pvcCode: "1t",
  miter: "none",
  liner: "none",
  steelStrip: "none",
  allowRotation: true,
  notes: "",
});

const TOTAL_COLS = 9;

interface QuickEntryGridProps {
  readPartsRef?: React.Ref<() => RawPartItem[] | undefined>;
  onDirectNesting: (parts: RawPartItem[]) => void;
  initialParts?: RawPartItem[];
}

export function QuickEntryGrid({ onDirectNesting, initialParts, readPartsRef }: QuickEntryGridProps) {
  const [rows, setRows] = React.useState<QuickEntryRow[]>(() => {
    if (initialParts && initialParts.length > 0) {
      return initialParts.map((p, idx) => ({
        id: p.id || `init-${idx + 1}`,
        name: p.name,
        width: String(p.finishedWidth || p.width || ""),
        height: String(p.finishedHeight || p.height || p.length || ""),
        count: p.count || 1,
        thickness: p.thickness || 16,
        material: p.materialId || "white_16",
        pvcCode: p.pvcCode || (p.edges?.top && p.edges?.bottom ? "2t" : p.edges?.top ? "1t" : "0"),
        miter: p.miter || "none",
        liner: p.liner || "none",
        steelStrip: p.steelStrip || "none",
        allowRotation: p.allowRotation !== undefined ? p.allowRotation : true,
        notes: p.notes || "",
      }));
    }
    return [
      {
        id: "init-1",
        name: "دیواره طرفین یونیت",
        width: "720",
        height: "560",
        count: 2,
        thickness: 16,
        material: "white_16",
        pvcCode: "1t2a",
        miter: "none",
        liner: "none",
        steelStrip: "none",
        allowRotation: true,
        notes: "شیار فیبر پشت ۱۶ میل",
      },
      {
        id: "init-2",
        name: "کف یونیت اصلی",
        width: "564",
        height: "560",
        count: 1,
        thickness: 16,
        material: "white_16",
        pvcCode: "1t",
        miter: "none",
        liner: "none",
        steelStrip: "none",
        allowRotation: true,
        notes: "",
      },
      {
        id: "init-3",
        name: "درب ممبران CNC",
        width: "716",
        height: "596",
        count: 1,
        thickness: 18,
        material: "walnut_18",
        pvcCode: "0",
        miter: "none",
        liner: "recessed",
        steelStrip: "none",
        allowRotation: false, // منع چرخش به خاطر رگه گردو
        notes: "کاسه لولا ۳۵ میل + شیار لاینر",
      },
    ];
  });

  const inputsRef = React.useRef<Record<string, HTMLElement | null>>({});
  const [focusTarget, setFocusTarget] = React.useState<{ row: number; col: number } | null>(null);

  React.useEffect(() => {
    if (focusTarget) {
      const { row, col } = focusTarget;
      const el = inputsRef.current[`${row}-${col}`];
      if (el) {
        el.focus();
        if ("select" in el && typeof (el as HTMLInputElement).select === "function") {
          (el as HTMLInputElement).select();
        }
      }
      setFocusTarget(null);
    }
  }, [rows, focusTarget]);

  const setRef = (rowIdx: number, colIdx: number) => (el: HTMLElement | null) => {
    inputsRef.current[`${rowIdx}-${colIdx}`] = el;
  };

  const updateRow = (rowIdx: number, field: keyof QuickEntryRow, value: any) => {
    setRows((prev) =>
      prev.map((row, idx) => (idx === rowIdx ? { ...row, [field]: value } : row))
    );
  };

  const addRow = (focusCol = 1) => {
    setRows((prev) => {
      const next = [...prev, createEmptyRow(prev.length + 1)];
      setFocusTarget({ row: next.length - 1, col: focusCol });
      return next;
    });
  };

  const deleteRow = (rowIdx: number) => {
    if (rows.length === 1) {
      setRows([createEmptyRow(1)]);
      return;
    }
    setRows((prev) => prev.filter((_, idx) => idx !== rowIdx));
  };

  const handleKeyDown = (e: React.KeyboardEvent, rowIdx: number, colIdx: number) => {
    // Ctrl + D: کپی کردن ردیف بالایی
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
      e.preventDefault();
      if (rowIdx > 0) {
        const prevRow = rows[rowIdx - 1];
        setRows((prev) =>
          prev.map((r, idx) =>
            idx === rowIdx
              ? {
                  ...prevRow,
                  id: `quick-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  name: `${prevRow.name} (کپی)`,
                }
              : r
          )
        );
      }
      return;
    }

    // Enter: حرکت به ستون بعد یا ردیف بعد
    if (e.key === "Enter") {
      e.preventDefault();
      if (colIdx < TOTAL_COLS - 1) {
        const nextEl = inputsRef.current[`${rowIdx}-${colIdx + 1}`];
        if (nextEl) {
          nextEl.focus();
          if ("select" in nextEl && typeof (nextEl as HTMLInputElement).select === "function") {
            (nextEl as HTMLInputElement).select();
          }
        }
      } else {
        if (rowIdx < rows.length - 1) {
          setFocusTarget({ row: rowIdx + 1, col: 1 });
        } else {
          addRow(1);
        }
      }
    }
  };

  // بارگذاری داده‌های سناریوی پذیرش آزمون جلسه (دقیقاً ۱۵ قطعه شامل ۲ قطعه هم‌اندازه، ۲ جنس و ۱ قطعه دارای منع چرخش)
  const loadAcceptance15PartsPreset = () => {
    setRows([
      // ۲ قطعه هم‌اندازه (طبقات ۶۰۰ × ۳۰۰)
      { id: "part-sc-1", name: "طبقه متحرک بالا", width: "600", height: "300", count: 1, thickness: 16, material: "white_16", pvcCode: "1t", miter: "none", liner: "none", steelStrip: "none", allowRotation: true, notes: "طبقه یکسان ۱" },
      { id: "part-sc-2", name: "طبقه متحرک پایین", width: "600", height: "300", count: 1, thickness: 16, material: "white_16", pvcCode: "1t", miter: "none", liner: "none", steelStrip: "none", allowRotation: true, notes: "طبقه یکسان ۲" },
      // ۲ دیواره اصلی بدنه (MDF سفید صابونی)
      { id: "part-sc-3", name: "دیواره راست یونیت", width: "720", height: "560", count: 1, thickness: 16, material: "white_16", pvcCode: "1t2a", miter: "none", liner: "none", steelStrip: "none", allowRotation: true, notes: "سوراخ پین طبقه" },
      { id: "part-sc-4", name: "دیواره چپ یونیت", width: "720", height: "560", count: 1, thickness: 16, material: "white_16", pvcCode: "1t2a", miter: "none", liner: "none", steelStrip: "none", allowRotation: true, notes: "شیار فیبر پشت" },
      // ۱ کف و ۲ قید سقف (سفید صابونی)
      { id: "part-sc-5", name: "کف یونیت زمینی", width: "568", height: "560", count: 1, thickness: 16, material: "white_16", pvcCode: "1t", miter: "none", liner: "none", steelStrip: "none", allowRotation: true, notes: "" },
      { id: "part-sc-6", name: "قید جلو سقف", width: "568", height: "100", count: 1, thickness: 16, material: "white_16", pvcCode: "1t", miter: "none", liner: "none", steelStrip: "none", allowRotation: true, notes: "" },
      { id: "part-sc-7", name: "قید عقب سقف", width: "568", height: "100", count: 1, thickness: 16, material: "white_16", pvcCode: "0", miter: "none", liner: "none", steelStrip: "none", allowRotation: true, notes: "" },
      // ۱ قطعه با جنس دوم (گردو طبیعی ۱۸ میل) با منع چرخش و عملیات CNC
      { id: "part-sc-8", name: "درب ممبران ابزارخورده گردو", width: "716", height: "596", count: 1, thickness: 18, material: "walnut_18", pvcCode: "0", miter: "none", liner: "recessed", steelStrip: "none", allowRotation: false, notes: "طرح CNC + منع چرخش جهت رگه" },
      // ۱ نمای تاج فارسی‌بر شده
      { id: "part-sc-9", name: "تاج بالای کمد", width: "600", height: "80", count: 1, thickness: 18, material: "walnut_18", pvcCode: "1t", miter: "2", liner: "none", steelStrip: "none", allowRotation: false, notes: "فارسی‌بر دو سر" },
      // ۲ قطعه کشو بدنه (۴ قطعه مجموع)
      { id: "part-sc-10", name: "دیواره کشو عمیق", width: "500", height: "180", count: 2, thickness: 16, material: "white_16", pvcCode: "1t", miter: "none", liner: "none", steelStrip: "none", allowRotation: true, notes: "" },
      { id: "part-sc-11", name: "پیشانی کشو پایین", width: "596", height: "230", count: 1, thickness: 18, material: "walnut_18", pvcCode: "4", miter: "none", liner: "none", steelStrip: "none", allowRotation: false, notes: "روکش گردو رگه‌دار" },
      // فیبر پشت ۳ میل (۲ قطعه)
      { id: "part-sc-12", name: "فیبر پشت‌بند کمد", width: "710", height: "590", count: 1, thickness: 4, material: "fiber_4", pvcCode: "0", miter: "none", liner: "none", steelStrip: "none", allowRotation: true, notes: "فیبر ۳ میل سفید" },
      { id: "part-sc-13", name: "فیبر کف کشو", width: "500", height: "480", count: 1, thickness: 4, material: "fiber_4", pvcCode: "0", miter: "none", liner: "none", steelStrip: "none", allowRotation: true, notes: "" },
      // قید پاخور (۱ قطعه)
      { id: "part-sc-14", name: "پاخور زیر کابینت", width: "600", height: "100", count: 1, thickness: 16, material: "white_16", pvcCode: "1t", miter: "none", liner: "none", steelStrip: "none", allowRotation: true, notes: "" },
    ]);
    toast.success("۱۵ قطعه سناریوی آزمون (۲ جنس، ۲ قطعه هم‌اندازه و قطعه منع چرخش) بارگذاری شد.");
  };

  const totalPieces = React.useMemo(() => {
    return rows.reduce((sum, r) => {
      const c = Number(r.count) || 0;
      const w = Number(r.width) || 0;
      const h = Number(r.height) || 0;
      return w > 0 && h > 0 ? sum + c : sum;
    }, 0);
  }, [rows]);

  const readParts = React.useCallback(() => {
    const validRows = rows.filter(r => r.width.trim() || r.height.trim());
    const invalid = validRows.find(r => ![Number(r.width), Number(r.height)].every(n => Number.isFinite(n) && n > 0)
      || !Number.isSafeInteger(r.count) || r.count < 1);
    if (invalid) {
      toast.error(`طول، عرض و تعداد «${invalid.name}» را بررسی کنید.`);
      return;
    }

    if (validRows.length === 0) {
      toast.error("حداقل یک قطعه با طول و عرض معتبر وارد کنید.");
      return;
    }

    const convertedParts: RawPartItem[] = validRows.map((r, idx) => {
      const mat = MATERIAL_OPTIONS.find((m) => m.id === r.material) || MATERIAL_OPTIONS[0];
      const edges = parseEdgeCode(r.pvcCode);
      const isCnc = Boolean(
        r.name.includes("درب") ||
        r.name.includes("CNC") ||
        r.notes.includes("CNC") ||
        r.liner !== "none" ||
        r.steelStrip !== "none"
      );

      return {
        id: r.id || `row-${idx + 1}`,
        name: r.name.trim() || `قطعه ${idx + 1}`,
        width: Number(r.width),
        height: Number(r.height),
        length: Number(r.height),
        count: Number(r.count),
        thickness: mat.thickness || 16,
        material: mat.name,
        materialId: mat.id,
        pvcCode: r.pvcCode,
        edges,
        edgeThickness: 2,
        miter: r.miter,
        liner: r.liner,
        steelStrip: r.steelStrip,
        allowRotation: r.allowRotation,
        notes: r.notes,
        isCnc,
        isDoor: r.name.includes("درب"),
      };
    });

    return convertedParts;
  }, [rows]);

  React.useImperativeHandle(readPartsRef, () => readParts, [readParts]);

  const handleSendToNesting = () => {
    const parts = readParts();
    if (parts) onDirectNesting(parts);
  };

  return (
    <div className="space-y-4 text-foreground font-sans" dir="rtl">
      {/* نوار ابزار بالای جدول */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-muted/40 p-4 rounded-2xl border border-border/70 shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Keyboard className="size-4 text-primary" />
            <span className="text-sm font-bold">ورود سریع قطعات با کیبورد (Typist Grid)</span>
            <Badge variant="outline" className="text-xs bg-primary/10 border-primary/30 text-primary">
              تست بلوم
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            پیمایش با کلید <kbd className="bg-muted px-1.5 py-0.5 rounded border text-[11px]">Enter</kbd> بین سلول‌ها • تکرار ردیف با <kbd className="bg-muted px-1.5 py-0.5 rounded border text-[11px]">Ctrl+D</kbd>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadAcceptance15PartsPreset}
            className="text-xs font-bold border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
          >
            <Sparkles className="size-3.5 ml-1.5" />
            بارگذاری داده‌های سناریوی آزمون (۱۵ قطعه)
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={handleSendToNesting}
            className="text-xs font-bold bg-primary text-primary-foreground shadow-sm hover:opacity-95"
          >
            <Scissors className="size-3.5 ml-1.5" />
            چیدمان روی ورق ({toFa(totalPieces)} قطعه) ←
          </Button>
        </div>
      </div>

      {/* کانتینر اسکرول جدول */}
      <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-xs">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-muted/70 text-muted-foreground border-b border-border/80">
              <th className="p-2.5 text-center w-12 font-bold">#</th>
              <th className="p-2.5 text-right font-bold min-w-[140px]">نام قطعه</th>
              <th className="p-2.5 text-center font-bold w-20">طول (mm)</th>
              <th className="p-2.5 text-center font-bold w-20">عرض (mm)</th>
              <th className="p-2.5 text-center font-bold w-16">تعداد</th>
              <th className="p-2.5 text-right font-bold min-w-[160px]">جنس و متریال</th>
              <th className="p-2.5 text-center font-bold w-24">نوار PVC</th>
              <th className="p-2.5 text-center font-bold w-20">فارسی‌بر</th>
              <th className="p-2.5 text-center font-bold w-20">چرخش مجاز</th>
              <th className="p-2.5 text-right font-bold min-w-[150px]">عملیات / شیار / توضیحات</th>
              <th className="p-2.5 text-center w-12 font-bold">حذف</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {rows.map((row, idx) => (
              <tr key={row.id} className="hover:bg-muted/30 transition-colors">
                <td className="p-1 text-center font-mono text-muted-foreground">{toFa(idx + 1)}</td>

                {/* نام قطعه (col 0) */}
                <td className="p-1">
                  <Input
                    ref={setRef(idx, 0) as any}
                    value={row.name}
                    onChange={(e) => updateRow(idx, "name", e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, idx, 0)}
                    placeholder="نام قطعه"
                    className="h-8 text-xs font-medium"
                  />
                </td>

                {/* طول (col 1) */}
                <td className="p-1">
                  <Input
                    ref={setRef(idx, 1) as any}
                    value={row.width}
                    onChange={(e) => updateRow(idx, "width", e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, idx, 1)}
                    placeholder="طول"
                    className="h-8 text-xs font-mono text-center font-bold"
                  />
                </td>

                {/* عرض (col 2) */}
                <td className="p-1">
                  <Input
                    ref={setRef(idx, 2) as any}
                    value={row.height}
                    onChange={(e) => updateRow(idx, "height", e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, idx, 2)}
                    placeholder="عرض"
                    className="h-8 text-xs font-mono text-center font-bold"
                  />
                </td>

                {/* تعداد (col 3) */}
                <td className="p-1">
                  <Input
                    ref={setRef(idx, 3) as any}
                    type="number"
                    min={1}
                    value={row.count}
                    onChange={(e) => updateRow(idx, "count", Math.max(1, parseInt(e.target.value) || 1))}
                    onKeyDown={(e) => handleKeyDown(e, idx, 3)}
                    className="h-8 text-xs font-mono text-center font-black text-primary"
                  />
                </td>

                {/* جنس متریال (col 4) */}
                <td className="p-1">
                  <select
                    ref={setRef(idx, 4) as any}
                    value={row.material}
                    onChange={(e) => {
                      const matId = e.target.value;
                      const mat = MATERIAL_OPTIONS.find((m) => m.id === matId);
                      updateRow(idx, "material", matId);
                      // قفل خودکار چرخش برای متریال‌های رگه‌دار
                      if (matId === "walnut_18" || matId === "oak_18") {
                        updateRow(idx, "allowRotation", false);
                      }
                    }}
                    onKeyDown={(e) => handleKeyDown(e, idx, 4)}
                    className="w-full h-8 text-xs rounded-md border border-input bg-background px-2 font-medium"
                  >
                    {MATERIAL_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </td>

                {/* نوار PVC (col 5) */}
                <td className="p-1">
                  <select
                    ref={setRef(idx, 5) as any}
                    value={row.pvcCode}
                    onChange={(e) => updateRow(idx, "pvcCode", e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, idx, 5)}
                    className="w-full h-8 text-xs rounded-md border border-input bg-background px-1.5 font-bold text-center"
                  >
                    <option value="0">بدون نوار</option>
                    <option value="1t">۱ طول (1T)</option>
                    <option value="2t">۲ طول (2T)</option>
                    <option value="1a">۱ عرض (1A)</option>
                    <option value="2a">۲ عرض (2A)</option>
                    <option value="1t1a">۱طول ۱عرض</option>
                    <option value="1t2a">۱طول ۲عرض</option>
                    <option value="2t1a">۲طول ۱عرض</option>
                    <option value="4">۴ طرف (دور تا دور)</option>
                  </select>
                </td>

                {/* فارسی‌بر (col 6) */}
                <td className="p-1">
                  <select
                    ref={setRef(idx, 6) as any}
                    value={row.miter}
                    onChange={(e) => updateRow(idx, "miter", e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, idx, 6)}
                    className="w-full h-8 text-xs rounded-md border border-input bg-background px-1 text-center"
                  >
                    <option value="none">ندارد</option>
                    <option value="1">۱ لبه</option>
                    <option value="2">۲ لبه</option>
                    <option value="4">۴ لبه</option>
                  </select>
                </td>

                {/* چرخش مجاز (col 7) */}
                <td className="p-1 text-center">
                  <button
                    type="button"
                    ref={setRef(idx, 7) as any}
                    onClick={() => updateRow(idx, "allowRotation", !row.allowRotation)}
                    onKeyDown={(e) => handleKeyDown(e, idx, 7)}
                    className={`px-2 py-1 rounded text-[11px] font-bold border transition-colors ${
                      row.allowRotation
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                        : "bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {row.allowRotation ? "مجاز" : "قفل رگه"}
                  </button>
                </td>

                {/* توضیحات / شیار (col 8) */}
                <td className="p-1">
                  <Input
                    ref={setRef(idx, 8) as any}
                    value={row.notes}
                    onChange={(e) => updateRow(idx, "notes", e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, idx, 8)}
                    placeholder="شیار، جای لولا، CNC ..."
                    className="h-8 text-xs"
                  />
                </td>

                {/* دکمه حذف */}
                <td className="p-1 text-center">
                  <button
                    type="button"
                    onClick={() => deleteRow(idx)}
                    className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    title="حذف سطر"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* فوتر جدول: افزودن ردیف و خلاصه */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => addRow(1)}
          className="text-xs font-bold border-dashed border-primary/50 text-primary hover:bg-primary/5"
        >
          <Plus className="size-3.5 ml-1.5" />
          افزودن سطر جدید (یا زدن Enter در آخرین خانه)
        </Button>

        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span>تعداد سطرها: <strong className="text-foreground">{toFa(rows.length)}</strong></span>
          <span>مجموع قطعات فیزیکی: <strong className="text-primary font-bold">{toFa(totalPieces)} عدد</strong></span>
        </div>
      </div>
    </div>
  );
}
