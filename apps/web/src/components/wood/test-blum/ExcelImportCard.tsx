"use client";

import * as React from "react";
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  ArrowRight,
  Layers,
  Wrench,
  RotateCcw,
  Download,
  Calendar,
  Workflow,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { faToEn, toFa } from "@/lib/format";
import { snapshotFromImportedPart } from "@/lib/design-library/imported";
import {
  parseBlumExcel,
  generateBlumSampleExcelWorkbook,
  type ParsedExcelCabinet,
  type ParsedExcelSheetSummary,
} from "./excel-importer";
import type { RawPartItem } from "./edge-deduction";

export interface ExcelImportCardProps {
  onImport: (parts: RawPartItem[], projectName?: string) => void;
  onAppend?: (parts: RawPartItem[]) => void;
  existingPartsCount?: number;
  onCancel?: () => void;
  onPreviewChange?: (parts: RawPartItem[] | null) => void;
}

let pasteBatchCounter = 0;

function nextPasteBatchId(): string {
  pasteBatchCounter += 1;
  return `${Date.now().toString(36)}-${pasteBatchCounter}`;
}

function resolvePastedMaterialId(matName: string, thickness: number): string {
  const norm = faToEn(matName).toLowerCase();
  if (norm.includes("فیبر") || norm.includes("fiber") || norm.includes("hdf") || thickness <= 5) {
    return thickness === 3 ? "fiber_3" : "fiber_4";
  }
  if (norm.includes("هایگلاس") || norm.includes("highgloss") || norm.includes("high_gloss")) {
    return "highgloss_16";
  }
  if (norm.includes("گردو") || norm.includes("walnut")) {
    return "walnut_18";
  }
  if (norm.includes("بلوط") || norm.includes("oak")) {
    return "oak_18";
  }
  if (norm.includes("خام") || norm.includes("raw")) {
    return `raw_mdf_${thickness}`;
  }
  return thickness === 16 ? "white_16" : `white_${thickness}`;
}

export function ExcelImportCard({
  onImport,
  onAppend,
  existingPartsCount = 0,
  onCancel,
  onPreviewChange,
}: ExcelImportCardProps) {
  const [isDragging, setIsDragging] = React.useState(false);
  const [parsedResult, setParsedResult] = React.useState<ParsedExcelCabinet | null>(null);
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [showPasteFallback, setShowPasteFallback] = React.useState(false);
  const [pasteText, setPasteText] = React.useState("");
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    onPreviewChange?.(parsedResult?.parts ?? null);
    return () => onPreviewChange?.(null);
  }, [parsedResult, onPreviewChange]);

  const handleFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    setIsProcessing(true);

    try {
      const allParts: RawPartItem[] = [];
      const allWarnings: string[] = [];
      const allSheetSummaries: ParsedExcelSheetSummary[] = [];
      let totalSheetsSum = 0;
      let hasTotalSheets = false;
      let combinedProjectName = "";
      let combinedIssueDate: string | undefined;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const ext = file.name.split(".").pop()?.toLowerCase();
        if (ext !== "xlsx" && ext !== "xls" && ext !== "csv") {
          const msg = `فایل ${file.name} فرمت اکسل معتبر (.xlsx / .xls / .csv) ندارد.`;
          allWarnings.push(msg);
          toast.error(msg);
          continue;
        }

        const buffer = await file.arrayBuffer();
        const res = parseBlumExcel(buffer, file.name);

        if (res.parts.length > 0) {
          allParts.push(...res.parts);
          if (!combinedProjectName) {
            combinedProjectName = res.projectName || file.name.replace(/\.[^/.]+$/, "");
          }
        }

        if (typeof res.totalSheetsRequired === "number" && res.totalSheetsRequired > 0) {
          totalSheetsSum += res.totalSheetsRequired;
          hasTotalSheets = true;
        }
        if (res.sheetSummaries && res.sheetSummaries.length > 0) {
          allSheetSummaries.push(...res.sheetSummaries);
        }
        if (!combinedIssueDate && res.issueDate) {
          combinedIssueDate = res.issueDate;
        }
        if (res.warnings.length > 0) {
          allWarnings.push(...res.warnings);
          res.warnings.forEach((w) => toast.warning(w));
        }
      }

      if (allParts.length > 0) {
        const fallbackBatchId = nextPasteBatchId();
        const normalizedParts = allParts.map((p, idx) => {
          const fallbackId = `xl-part-${fallbackBatchId}-${idx + 1}`;
          return {
            ...p,
            id: p.id || fallbackId,
            baseId: p.baseId || p.id || fallbackId,
            barcode: p.barcode || `XL-${fallbackBatchId}-${idx + 1}`,
          };
        });

        const result: ParsedExcelCabinet = {
          projectName: combinedProjectName || "پروژه اکسل کاردو",
          parts: normalizedParts,
          totalPartsCount: normalizedParts.reduce((sum, p) => sum + p.count, 0),
          hasCncOperations: normalizedParts.some((p) => p.isCnc),
          warnings: allWarnings,
          totalSheetsRequired: hasTotalSheets ? totalSheetsSum : undefined,
          sheetSummaries: allSheetSummaries.length > 0 ? allSheetSummaries : undefined,
          issueDate: combinedIssueDate,
        };

        setParsedResult(result);
        toast.success(`✓ ${toFa(result.totalPartsCount)} قطعه از فایل اکسل استخراج گردید.`);
      } else {
        toast.error("هیچ قطعه معتبری در فایل اکسل انتخاب‌شده یافت نشد.");
      }
    } catch {
      toast.error("خطا در پردازش فایل اکسل. لطفاً از سالم بودن فایل مطمئن شوید.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files) {
      handleFiles(e.dataTransfer.files);
    }
  };

  // دانلود فایل اکسل خام و آمادهٔ پر کردن جهت استفاده کاربر
  const handleDownloadTemplate = () => {
    try {
      const buffer = generateBlumSampleExcelWorkbook();
      const blob = new Blob([buffer.buffer as ArrayBuffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "kardo-cutting-list-template.xlsx";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("قالب اکسل استاندارد کاردو با موفقیت دانلود شد.");
    } catch {
      toast.error("خطا در دانلود فایل قالب اکسل.");
    }
  };

  const handleConfirmImport = () => {
    if (!parsedResult || parsedResult.parts.length === 0) return;
    onImport(parsedResult.parts, parsedResult.projectName);
  };

  const handleConfirmAppend = () => {
    if (!parsedResult || parsedResult.parts.length === 0 || !onAppend) return;
    onAppend(parsedResult.parts);
  };

  const handleParsePastedText = () => {
    if (!pasteText.trim()) {
      toast.error("ابتدا جدول اکسل را در کادر Paste کنید.");
      return;
    }

    // ابتدا بررسی می‌کنیم آیا فرمت گزارش کامل اکسل/CSV کارگاهی است
    const blumParsed = parseBlumExcel(pasteText, "pasted-excel.csv");
    if (blumParsed.parts.length > 0) {
      setParsedResult(blumParsed);
      if (blumParsed.warnings.length > 0) {
        blumParsed.warnings.forEach((w) => toast.warning(w));
      }
      toast.success(`✓ ${toFa(blumParsed.totalPartsCount)} قطعه از متن Paste شده استخراج گردید.`);
      return;
    }

    // پارس ساده ۶ ستونه: نام، طول، عرض، تعداد، ضخامت، جنس
    const lines = pasteText.trim().split(/\r?\n/);
    const extracted: RawPartItem[] = [];
    const pasteWarnings: string[] = [];
    const pasteBatchId = nextPasteBatchId();
    const parseCell = (cell: string): number => {
      const raw = faToEn(cell)
        .trim()
        .replace(/٬/g, "")
        .replace(/٫/g, ".")
        .replace(/\s*(?:mm|میل|میلی‌متر|میلیمتر)\s*$/i, "")
        .trim();
      if (!raw) return NaN;
      const normalized = raw.includes(".")
        ? raw.replace(/,/g, "")
        : raw.replace(/,(?=\d{3}(?:,|$))/g, "").replace(/,/g, ".");
      return Number(normalized);
    };

    for (const [idx, line] of lines.entries()) {
      if (!line.trim()) continue;
      const delimiter = line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",";
      const cols = line.split(delimiter).map((s) => s.trim());
      const [name, lengthRaw = "", widthRaw = "", qtyRaw, thickRaw, materialRaw] = cols;
      if (idx === 0 && /طول|length/i.test(lengthRaw) && /عرض|width/i.test(widthRaw)) continue;
      const length = parseCell(lengthRaw);
      const width = parseCell(widthRaw);
      const count = qtyRaw ? parseCell(qtyRaw) : 1;
      const thickness = thickRaw ? parseCell(thickRaw) : 16;
      if (
        !name ||
        ![length, width, thickness].every((n) => Number.isFinite(n) && n > 0) ||
        !Number.isSafeInteger(count) ||
        count < 1
      ) {
        pasteWarnings.push(`ردیف ${toFa(idx + 1)} (${name || "بدون نام"}) به دلیل ابعاد یا تعداد نامعتبر نادیده گرفته شد.`);
        continue;
      }
      const matName = materialRaw || "ام‌دی‌اف سفید ۱۶ میل";
      const isDoor = name.includes("درب") || name.includes("نما");
      const isRawOrFiberOrBack =
        thickness <= 5 ||
        /فیبر|پشتی|پشت|خام|fiber|hdf|back|raw/i.test(`${name} ${matName}`);
      const edges = isRawOrFiberOrBack
        ? { top: false, bottom: false, left: false, right: false }
        : { top: true, bottom: false, left: false, right: false };
      const edgeThickness = isRawOrFiberOrBack ? 0 : 2;
      const partId = `xl-paste-${pasteBatchId}-${idx + 1}`;
      const materialId = resolvePastedMaterialId(matName, thickness);
      const snapshot = snapshotFromImportedPart({
        id: partId,
        name,
        lengthMm: length,
        widthMm: width,
        thicknessMm: thickness,
        material: matName,
        materialId,
        isDoor,
        edges,
        designSource: "EXCEL",
        allowOutlineFallback: true,
      }) ?? undefined;
      extracted.push({
        id: partId,
        baseId: partId,
        barcode: `XL-P-${pasteBatchId}-${idx + 1}`,
        name,
        length,
        height: length,
        width,
        thickness,
        count,
        quantity: count,
        material: matName,
        materialId,
        isDoor,
        allowRotation: !/گردو|بلوط|روکش|walnut|oak/i.test(matName),
        edges,
        edgeThickness,
        designSnapshot: snapshot,
      });
    }

    if (pasteWarnings.length > 0) {
      pasteWarnings.forEach((w) => toast.warning(w));
    }

    if (extracted.length === 0) {
      toast.error("فرمت داده‌های Paste شده معتبر نیست. ستون‌ها: نام، طول، عرض، تعداد، ضخامت، جنس");
      return;
    }

    setParsedResult({
      projectName: "لیست برش Paste شده از اکسل",
      parts: extracted,
      totalPartsCount: extracted.reduce((s, p) => s + p.count, 0),
      hasCncOperations: extracted.some((p) => p.isCnc),
      warnings: pasteWarnings,
    });
    toast.success(`✓ ${toFa(extracted.length)} ردیف قطعه استخراج شد.`);
  };

  return (
    <div className="space-y-4">
      {/* ───────────────────────── کارت دراپ‌زون ورود فایل اکسل ───────────────────────── */}
      {!parsedResult ? (
        <div className="space-y-3">
        <Card
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`relative p-6 text-center rounded-[14px] border border-dashed transition-colors cursor-pointer ${
            isDragging
              ? "border-primary bg-primary/5"
              : "border-[var(--separator-strong)] bg-card hover:border-foreground/30"
          }`}
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) handleFiles(e.target.files);
            }}
          />

          <div className="max-w-md mx-auto space-y-3">
            <div className="size-10 rounded-xl bg-muted/70 text-foreground flex items-center justify-center mx-auto">
              <FileSpreadsheet className="size-5" />
            </div>

            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-foreground">
                ورود فایل اکسل لیست برش (XLSX / CSV)
              </h3>
              <p className="text-xs text-muted-foreground">
                فایل را بکشید و رها کنید یا از سیستم انتخاب کنید.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                className="font-semibold text-xs rounded-[8px] gap-1.5"
                disabled={isProcessing}
              >
                <Upload className="size-3.5" />
                <span>{isProcessing ? "در حال پردازش..." : "انتخاب فایل اکسل"}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDownloadTemplate();
                }}
                className="font-medium text-xs rounded-[8px] gap-1.5"
                title="دانلود فایل قالب اکسل جهت تکمیل و ویرایش آفلاین"
              >
                <Download className="size-3.5" />
                <span>دانلود قالب اکسل</span>
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowPasteFallback((v) => !v);
                }}
                className="text-xs font-medium rounded-[8px] text-muted-foreground hover:text-foreground"
              >
                {showPasteFallback ? "بستن کادر Paste" : "چسباندن مستقیم از اکسل (Paste)"}
              </Button>
            </div>
          </div>
        </Card>
        {showPasteFallback && (
          <Card className="p-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-foreground">چسباندن مستقیم ردیف‌های اکسل (نام، طول، عرض، تعداد، ضخامت، جنس)</span>
              <span className="text-[11px] text-muted-foreground font-mono">ابعاد به میلی‌متر</span>
            </div>
            <Textarea
              rows={4}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="نام قطعه	طول(mm)	عرض(mm)	تعداد	ضخامت(mm)	جنس"
              className="font-mono text-xs bg-background text-right"
              dir="rtl"
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                onClick={handleParsePastedText}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl"
              >
                استخراج قطعات از متن Paste شده
              </Button>
            </div>
          </Card>
        )}
        </div>
      ) : (
        /* ───────────────────────── پیش‌نمایش قطعات استخراج‌شده از اکسل قبل از تأیید ───────────────────────── */
        <div className="space-y-5">
          {parsedResult.warnings.length > 0 && (
            <section
              aria-label="هشدارهای ورود اکسل"
              className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200"
            >
              <h3 className="font-bold">موارد نیازمند بررسی پیش از ورود</h3>
              <ul className="mt-2 list-inside list-disc space-y-1">
                {parsedResult.warnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            </section>
          )}
          <Card className="p-5 sm:p-6 rounded-3xl border border-border shadow-xs bg-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border/70">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-black">
                  <CheckCircle2 className="size-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-black text-foreground">
                      {parsedResult.projectName || "لیست برش اکسل"}
                    </h3>
                    <Badge className="bg-emerald-600 text-white text-[10px] font-bold">
                      {toFa(parsedResult.totalPartsCount)} قطعه کل
                    </Badge>
                    {parsedResult.totalSheetsRequired && (
                      <Badge variant="outline" className="border-blue-500/40 text-blue-600 dark:text-blue-400 text-[10px] font-bold">
                        {toFa(parsedResult.totalSheetsRequired)} ورق نو
                      </Badge>
                    )}
                    {parsedResult.issueDate && (
                      <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                        <Calendar className="size-3" />
                        <span>{parsedResult.issueDate}</span>
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    استخراج موفق از فایل اکسل • آماده چیدمان در Kardo AI و ارسال به ایستگاه‌های کارگاهی
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setParsedResult(null)}
                  className="rounded-xl text-xs font-bold gap-1"
                >
                  <RotateCcw className="size-3.5 ml-1" />
                  انتخاب فایل دیگر
                </Button>
                {onCancel && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onCancel}
                    className="rounded-xl text-xs font-bold"
                  >
                    بازگشت
                  </Button>
                )}

                {existingPartsCount > 0 ? (
                  <>
                    {onAppend && (
                      <Button
                        type="button"
                        onClick={handleConfirmAppend}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-4 py-2.5 rounded-xl shadow-xs gap-1.5"
                      >
                        <CheckCircle2 className="size-4" />
                        <span>افزودن به قطعات فعلی</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant={onAppend ? "outline" : "default"}
                      onClick={handleConfirmImport}
                      className={
                        onAppend
                          ? "font-black text-xs px-4 py-2.5 rounded-xl border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 gap-1.5"
                          : "bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-5 py-2.5 rounded-xl shadow-xs gap-1.5"
                      }
                    >
                      <span>جایگزینی کل لیست</span>
                      <ArrowRight className="size-4 rotate-180" />
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    onClick={handleConfirmImport}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-5 py-2.5 rounded-xl shadow-xs gap-1.5"
                  >
                    <CheckCircle2 className="size-4" />
                    <span>تأیید و ورود مستقیم به چیدمان Kardo AI</span>
                    <ArrowRight className="size-4 rotate-180" />
                  </Button>
                )}
              </div>
            </div>

            {/* کارت‌های خلاصه شیت‌ها و راندمان */}
            {parsedResult.sheetSummaries && parsedResult.sheetSummaries.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 bg-muted/30 rounded-2xl border border-border/60">
                {parsedResult.sheetSummaries.map((s, idx) => (
                  <div key={idx} className="flex items-center justify-between p-3 bg-card rounded-xl border border-border/80 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-bold text-foreground flex items-center gap-1.5">
                        <Layers className="size-3.5 text-emerald-600" />
                        <span>{s.material}</span>
                      </div>
                      <div className="text-[10px] text-muted-foreground font-mono dir-ltr">
                        {s.sheetDimensions} • {toFa(s.partsCount)} قطعه
                      </div>
                    </div>
                    <div className="text-left space-y-0.5">
                      <Badge className="bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 font-bold border-0 text-[10px]">
                        {toFa(s.sheetsCount)} شیت
                      </Badge>
                      <div className="text-[10px] text-muted-foreground">
                        راندمان: <span className="font-bold text-emerald-600">{toFa(s.efficiencyPercent)}٪</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* جدول قطعات شناسایی شده با ستون‌های کامل */}
            <div className="overflow-x-auto rounded-2xl border border-border/60">
              <table className="w-full text-xs text-right">
                <thead className="bg-muted/50 border-b border-border/70 text-[11px] font-bold text-muted-foreground">
                  <tr>
                    <th className="p-3">#</th>
                    <th className="p-3">نام و نقش قطعه</th>
                    <th className="p-3 text-center">شیت / مختصات</th>
                    <th className="p-3 text-center">ابعاد برش / نهایی (mm)</th>
                    <th className="p-3">متریال</th>
                    <th className="p-3 text-center">نوار لبه PVC</th>
                    <th className="p-3 text-center">ماشین‌کاری CNC و شیارها</th>
                    <th className="p-3">پایپ‌لاین مراحل کارگاهی</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {parsedResult.parts.map((p, idx) => (
                    <tr key={p.id || idx} className="hover:bg-muted/30 transition-colors">
                      <td className="p-3 font-mono text-muted-foreground">{toFa(idx + 1)}</td>
                      
                      {/* نام و نقش قطعه */}
                      <td className="p-3 font-bold text-foreground">
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1.5">
                            {p.isDoor && (
                              <Badge variant="outline" className="text-[9px] bg-purple-500/10 text-purple-600 border-purple-500/30">
                                درب / نما
                              </Badge>
                            )}
                            <span>{p.name}</span>
                          </div>
                          {p.role && (
                            <span className="text-[10px] text-muted-foreground font-normal">
                              نقش: {p.role}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* شیت و مختصات */}
                      <td className="p-3 text-center">
                        <div className="flex flex-col items-center gap-0.5">
                          {p.sheetNumber ? (
                            <Badge variant="outline" className="text-[9px] font-bold bg-blue-500/5 text-blue-600 border-blue-500/20">
                              {p.sheetNumber}
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground text-[10px]">—</span>
                          )}
                          {p.x !== undefined && p.y !== undefined && (
                            <span className="font-mono text-[9px] text-muted-foreground dir-ltr">
                              X:{p.x} Y:{p.y}
                              {p.isRotated && " (۹۰°)"}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* ابعاد برش و نهایی */}
                      <td className="p-3 font-mono text-center dir-ltr">
                        <div className="font-bold text-foreground">
                          {p.cutLength || p.length} × {p.cutWidth || p.width} × {p.thickness || 16}
                        </div>
                        {p.finishedHeight && p.finishedWidth && (p.finishedHeight !== p.length || p.finishedWidth !== p.width) && (
                          <div className="text-[9px] text-muted-foreground">
                            نهایی: {p.finishedHeight} × {p.finishedWidth}
                          </div>
                        )}
                      </td>

                      {/* متریال */}
                      <td className="p-3">
                        <span className="text-muted-foreground text-[11px]">{p.material}</span>
                      </td>

                      {/* نوار لبه PVC */}
                      <td className="p-3 text-center">
                        {p.edges?.top && p.edges?.bottom && p.edges?.left && p.edges?.right ? (
                          <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-500/30 font-bold">
                            ۴ لبه ({toFa(p.edgeThickness || 2)}mm)
                          </Badge>
                        ) : p.edges?.top || p.edges?.bottom || p.edges?.left || p.edges?.right ? (
                          <Badge variant="outline" className="text-[10px] text-blue-600 border-blue-500/30 font-bold">
                            {p.edges.top && p.edges.bottom ? "۲ لبه" : "نواردار"} ({toFa(p.edgeThickness || 2)}mm)
                          </Badge>
                        ) : (
                          <span className="text-[10px] text-muted-foreground">خام</span>
                        )}
                      </td>

                      {/* ماشین‌کاری CNC */}
                      <td className="p-3 text-center">
                        {p.isCnc ? (
                          <div className="flex flex-wrap items-center justify-center gap-1">
                            <Badge className="bg-purple-600 text-white font-bold text-[9px] gap-0.5">
                              <Wrench className="size-2.5" />
                              <span>CNC</span>
                            </Badge>
                            {p.hasHingeHoles && (
                              <Badge variant="outline" className="text-[9px] text-purple-600 border-purple-500/30">
                                لولا ۳۵mm
                              </Badge>
                            )}
                            {p.hasBackGroove && (
                              <Badge variant="outline" className="text-[9px] text-indigo-600 border-indigo-500/30">
                                شیار فیبر
                              </Badge>
                            )}
                            {p.hasMiter45 && (
                              <Badge variant="outline" className="text-[9px] text-amber-600 border-amber-500/30">
                                فارسی‌بر
                              </Badge>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-[10px]">—</span>
                        )}
                      </td>

                      {/* پایپ‌لاین تولید */}
                      <td className="p-3 text-[11px]">
                        {p.workflowPipeline ? (
                          <div className="flex items-center gap-1 text-muted-foreground text-[10px]">
                            <Workflow className="size-3 text-emerald-600 shrink-0" />
                            <span className="truncate max-w-[200px]" title={p.workflowPipeline}>
                              {p.workflowPipeline}
                            </span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-[10px]">
                            {p.notes || "برش استاندارد دورکن"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 px-1">
              <span>
                تعداد کل قطعات: <strong className="text-foreground">{toFa(parsedResult.totalPartsCount)} عدد</strong>
              </span>
              <span className="text-emerald-600 font-bold">
                ✓ آماده پردازش هوشمند در موتور کاردو AI و همگام با ایستگاه‌های تبلت کارگاهی
              </span>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
