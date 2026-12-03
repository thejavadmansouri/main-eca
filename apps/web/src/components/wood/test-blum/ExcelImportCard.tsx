"use client";

import * as React from "react";
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  ArrowRight,
  Layers,
  Wrench,
  Boxes,
  FileText,
  RotateCcw,
  Download,
  Calendar,
  Compass,
  Workflow,
  Drill,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { toFa } from "@/lib/format";
import {
  parseBlumExcel,
  generateBlumSampleExcelWorkbook,
  type ParsedExcelCabinet,
} from "./excel-importer";
import type { RawPartItem } from "./edge-deduction";

interface ExcelImportCardProps {
  onImport: (parts: RawPartItem[], projectName?: string) => void;
  onCancel?: () => void;
  onPreviewChange?: (parts: RawPartItem[] | null) => void;
}

export function ExcelImportCard({ onImport, onCancel, onPreviewChange }: ExcelImportCardProps) {
  const [isDragging, setIsDragging] = React.useState(false);
  const [parsedResult, setParsedResult] = React.useState<ParsedExcelCabinet | null>(null);
  const [isProcessing, setIsProcessing] = React.useState(false);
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
      let combinedProjectName = "";
      let lastRes: ParsedExcelCabinet | null = null;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const ext = file.name.split(".").pop()?.toLowerCase();
        if (ext !== "xlsx" && ext !== "xls" && ext !== "csv") {
          toast.error(`فایل ${file.name} فرمت اکسل معتبر (.xlsx / .xls / .csv) ندارد.`);
          continue;
        }

        const buffer = await file.arrayBuffer();
        const res = parseBlumExcel(buffer, file.name);
        lastRes = res;

        if (res.parts.length > 0) {
          allParts.push(...res.parts);
          if (!combinedProjectName) {
            combinedProjectName = res.projectName || file.name.replace(/\.[^/.]+$/, "");
          }
        }

        if (res.warnings.length > 0) {
          res.warnings.forEach((w) => toast.warning(w));
        }
      }

      if (allParts.length > 0) {
        // شناسه یکتا در صورت چند فایلی بودن
        const normalizedParts = allParts.map((p, idx) => ({
          ...p,
          id: p.id || `xl-part-${idx + 1}`,
          baseId: p.baseId || `xl-part-${idx + 1}`,
          barcode: p.barcode || `XL-${idx + 1}`,
        }));

        const result: ParsedExcelCabinet = {
          projectName: combinedProjectName || "پروژه اکسل بلوم",
          parts: normalizedParts,
          totalPartsCount: normalizedParts.reduce((sum, p) => sum + p.count, 0),
          hasCncOperations: normalizedParts.some((p) => p.isCnc),
          warnings: [],
          totalSheetsRequired: lastRes?.totalSheetsRequired,
          sheetSummaries: lastRes?.sheetSummaries,
          issueDate: lastRes?.issueDate,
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

  // بارگذاری داده‌های نمونه اکسل بلوم برای تست فوری با ۱ کلیک
  const handleLoadSample = () => {
    setIsProcessing(true);
    try {
      const buffer = generateBlumSampleExcelWorkbook();
      const res = parseBlumExcel(buffer, "sample-kardo-blum.xlsx");
      setParsedResult(res);
      toast.success("لیست برش استاندارد تست بلوم و کاردو AI بارگذاری گردید.");
    } finally {
      setIsProcessing(false);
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
      a.download = "kardo-blum-cutting-list-template.xlsx";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("قالب اکسل استاندارد بلوم و کاردو AI با موفقیت دانلود شد.");
    } catch {
      toast.error("خطا در دانلود فایل قالب اکسل.");
    }
  };

  const handleConfirmImport = () => {
    if (!parsedResult || parsedResult.parts.length === 0) return;
    onImport(parsedResult.parts, parsedResult.projectName);
  };

  return (
    <div className="space-y-4">
      {/* ───────────────────────── کارت دراپ‌زون ورود فایل اکسل ───────────────────────── */}
      {!parsedResult ? (
        <Card
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`relative p-8 sm:p-12 text-center rounded-3xl border-2 border-dashed transition-all cursor-pointer ${
            isDragging
              ? "border-emerald-500 bg-emerald-500/5 scale-[1.01]"
              : "border-border/80 bg-card hover:border-emerald-500/50"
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

          <div className="max-w-md mx-auto space-y-4">
            <div className="size-16 rounded-3xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto shadow-xs">
              <FileSpreadsheet className="size-8" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-black text-foreground">
                ورود فایل خروجی اکسل تست بلوم و کاردو AI (XLSX / CSV)
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                فایل‌های خروجی تست بلوم (گزارش جامع چیدمان، برش، CNC، پایپ‌لاین تولید) یا لیست برش <strong>.xlsx</strong> / <strong>.csv</strong> کارگاهی را به اینجا بکشید یا کلیک کنید تا تمام قطعات، ابعاد برش، نوارها، سوراخکاری‌ها و مراحل کارگاهی استخراج شوند.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button
                type="button"
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs gap-1.5"
                disabled={isProcessing}
              >
                <Upload className="size-4" />
                <span>{isProcessing ? "در حال پردازش..." : "انتخاب فایل اکسل از سیستم"}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  handleLoadSample();
                }}
                className="border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 font-bold text-xs rounded-xl gap-1.5"
              >
                <Sparkles className="size-4" />
                <span>بارگذاری نمونه بلوم / کاردو AI</span>
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDownloadTemplate();
                }}
                className="text-muted-foreground hover:text-foreground font-bold text-xs rounded-xl gap-1.5"
                title="دانلود فایل نمونه اکسل جهت تکمیل و ویرایش آفلاین"
              >
                <Download className="size-4" />
                <span>دانلود قالب ۲۶ ستونه استاندارد</span>
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        /* ───────────────────────── پیش‌نمایش قطعات استخراج‌شده از اکسل قبل از تأیید ───────────────────────── */
        <div className="space-y-5">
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
                    استخراج موفق از فایل تست بلوم • آماده چیدمان در Kardo AI و ارسال به ایستگاه‌های کارگاهی
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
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

                <Button
                  type="button"
                  onClick={handleConfirmImport}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-5 py-2.5 rounded-xl shadow-xs gap-1.5"
                >
                  <CheckCircle2 className="size-4" />
                  <span>تأیید و ورود مستقیم به چیدمان Kardo AI</span>
                  <ArrowRight className="size-4 rotate-180" />
                </Button>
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
