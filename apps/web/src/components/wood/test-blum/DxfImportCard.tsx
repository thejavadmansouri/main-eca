"use client";

import * as React from "react";
import {
  FileCode,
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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { toFa } from "@/lib/format";
import { parseBlumDxf, getBlumSampleDxfContent, type ParsedDxfCabinet } from "./dxf-importer";
import type { RawPartItem } from "./edge-deduction";

interface DxfImportCardProps {
  onImport: (parts: RawPartItem[], projectName?: string) => void;
  onCancel?: () => void;
}

export function DxfImportCard({ onImport, onCancel }: DxfImportCardProps) {
  const [isDragging, setIsDragging] = React.useState(false);
  const [parsedResult, setParsedResult] = React.useState<ParsedDxfCabinet | null>(null);
  const [isProcessing, setIsProcessing] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    setIsProcessing(true);

    try {
      const allParts: RawPartItem[] = [];
      let combinedProjectName = "";

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.name.toLowerCase().endsWith(".dxf")) {
          toast.error(`فایل ${file.name} فرمت DXF معتبر ندارد.`);
          continue;
        }

        const text = await file.text();
        const res = parseBlumDxf(text, file.name);

        if (res.parts.length > 0) {
          allParts.push(...res.parts);
          if (!combinedProjectName) {
            combinedProjectName = res.projectName || file.name.replace(/\.dxf$/i, "");
          }
        }

        if (res.warnings.length > 0) {
          res.warnings.forEach((w) => toast.warning(w));
        }
      }

      if (allParts.length > 0) {
        // نام‌گذاری یکتا در صورت چند فایلی بودن
        const normalizedParts = allParts.map((p, idx) => ({
          ...p,
          id: `dxf-part-${idx + 1}`,
          baseId: `dxf-part-${idx + 1}`,
          barcode: `DXF-${idx + 1}`,
        }));

        const result: ParsedDxfCabinet = {
          projectName: combinedProjectName || "پروژه تست بلوم",
          parts: normalizedParts,
          totalPartsCount: normalizedParts.length,
          hasCncOperations: normalizedParts.some((p) => p.isCnc),
          warnings: [],
        };

        setParsedResult(result);
        toast.success(`✓ ${toFa(result.totalPartsCount)} قطعه از فایل‌های DXF استخراج گردید.`);
      } else {
        toast.error("هیچ قطعه معتبری در فایل(های) DXF انتخاب‌شده یافت نشد.");
      }
    } catch {
      toast.error("خطا در خواندن فایل DXF. لطفاً از صحت فرمت مطمئن شوید.");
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

  // بارگذاری داده‌های نمونه تست بلوم برای تست فوری با ۱ کلیک
  const handleLoadSample = () => {
    setIsProcessing(true);
    try {
      const sampleContent = getBlumSampleDxfContent();
      const res = parseBlumDxf(sampleContent, "sample-blum-cabinet.dxf");
      setParsedResult(res);
      toast.success("پروژه استاندارد تست بلوم بارگذاری شد.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmImport = () => {
    if (!parsedResult || parsedResult.parts.length === 0) return;
    onImport(parsedResult.parts, parsedResult.projectName);
  };

  return (
    <div className="space-y-6 font-sans text-foreground" dir="rtl">
      {/* ───────────────────────── کارت دراپ‌زون ورود فایل DXF ───────────────────────── */}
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
              ? "border-primary bg-primary/5 scale-[1.01]"
              : "border-border/80 bg-card hover:border-primary/50"
          }`}
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".dxf"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) handleFiles(e.target.files);
            }}
          />

          <div className="max-w-md mx-auto space-y-4">
            <div className="size-16 rounded-3xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto shadow-xs">
              <FileCode className="size-8" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-black text-foreground">
                ورود فایل خروجی تست بلوم (DXF)
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                فایل‌های نقشه <strong>.DXF</strong> خروجی نرم‌افزار بلوم (Blum DYNAPLAN / CAD) را به اینجا بکشید یا کلیک کنید تا ابعاد، سوراخ لولاها، شیارها و نوار لبه به طور خودکار استخراج شوند.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button
                type="button"
                size="sm"
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs rounded-xl shadow-xs gap-1.5"
                disabled={isProcessing}
              >
                <Upload className="size-4" />
                <span>{isProcessing ? "در حال پردازش..." : "انتخاب فایل DXF از سیستم"}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  handleLoadSample();
                }}
                className="border-primary/40 text-primary hover:bg-primary/10 font-bold text-xs rounded-xl gap-1.5"
              >
                <Sparkles className="size-4" />
                <span>بارگذاری نمونه استاندارد تست بلوم</span>
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        /* ───────────────────────── پیش‌نمایش قطعات استخراج‌شده از DXF قبل از تأیید ───────────────────────── */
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
                      {parsedResult.projectName || "پروژه بلوم"}
                    </h3>
                    <Badge className="bg-emerald-600 text-white text-[10px] font-bold">
                      {toFa(parsedResult.totalPartsCount)} قطعه
                    </Badge>
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    استخراج موفق از فایل DXF • آماده چیدمان ورق و ورود به خط تولید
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

            {/* جدول قطعات شناسایی شده */}
            <div className="overflow-x-auto rounded-2xl border border-border/60">
              <table className="w-full text-xs text-right">
                <thead className="bg-muted/50 border-b border-border/70 text-[11px] font-bold text-muted-foreground">
                  <tr>
                    <th className="p-3">#</th>
                    <th className="p-3">نام قطعه</th>
                    <th className="p-3 text-center">ابعاد نهایی (mm)</th>
                    <th className="p-3">متریال شناسایی‌شده</th>
                    <th className="p-3 text-center">نوار PVC</th>
                    <th className="p-3 text-center">ماشین‌کاری CNC</th>
                    <th className="p-3">توضیحات و مشخصات سوراخکاری</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {parsedResult.parts.map((p, idx) => (
                    <tr key={p.id || idx} className="hover:bg-muted/30 transition-colors">
                      <td className="p-3 font-mono text-muted-foreground">{toFa(idx + 1)}</td>
                      <td className="p-3 font-bold text-foreground">
                        <div className="flex items-center gap-1.5">
                          {p.isDoor && <Badge variant="outline" className="text-[9px] bg-purple-500/10 text-purple-600 border-purple-500/30">درب</Badge>}
                          <span>{p.name}</span>
                        </div>
                      </td>
                      <td className="p-3 font-mono text-center dir-ltr">
                        {p.length} × {p.width} × {p.thickness || 16} mm
                      </td>
                      <td className="p-3">
                        <span className="text-muted-foreground">{p.material}</span>
                      </td>
                      <td className="p-3 text-center">
                        {p.edges?.top && p.edges?.bottom && p.edges?.left && p.edges?.right ? (
                          <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-500/30 font-bold">۴ لبه نوار</Badge>
                        ) : p.edges?.top ? (
                          <Badge variant="outline" className="text-[10px] text-blue-600 border-blue-500/30 font-bold">۲ لبه نوار</Badge>
                        ) : (
                          <span className="text-[10px] text-muted-foreground">خام</span>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        {p.isCnc ? (
                          <Badge className="bg-purple-600 text-white font-bold text-[10px] gap-1">
                            <Wrench className="size-3" />
                            <span>CNC</span>
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground text-[10px]">—</span>
                        )}
                      </td>
                      <td className="p-3 text-[11px] text-muted-foreground">
                        {p.notes || "برش استاندارد دورکن"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 px-1">
              <span>تعداد کل قطعات: <strong className="text-foreground">{toFa(parsedResult.totalPartsCount)} عدد</strong></span>
              <span className="text-emerald-600 font-bold">
                ✓ آماده پردازش هوشمند الگوریتم برش و ارسال به تبلت اپراتورها
              </span>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
