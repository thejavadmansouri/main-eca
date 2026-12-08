"use client";

import * as React from "react";
import {
  FileCode,
  Upload,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  Wrench,
  RotateCcw,
  FolderOpen,
  Layers,
  Eye,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { toFa } from "@/lib/format";
import { DesignPreview } from "@/components/wood/design-preview";
import { getBlumSampleDxfContent } from "./dxf-importer";
import type { RawPartItem } from "./edge-deduction";
import {
  buildProductionRouteForPart,
  importWorkshopCustomerFiles,
  type ImportedWorkshopPart,
  type RawUploadFileInput,
  type WorkshopCustomerImportResult,
  type WorkshopFinishMode,
} from "./workshop-cnc-importer";

interface DxfImportCardProps {
  onImport: (parts: RawPartItem[], projectName?: string) => void;
  onCancel?: () => void;
}

const FINISH_LABELS: Record<WorkshopFinishMode, string> = {
  VACUUM_MEMBRANE: "روکش ممبران / وکیوم PVC",
  POLYURETHANE_PAINT: "رنگ پلی‌اورتان",
  WOOD_VENEER: "روکش چوب طبیعی + رنگ",
};

const VALID_EXT_REGEX = /\.(dxf|gc|nc|tap|mmg|tpl|art|tdb)$/i;

export function DxfImportCard({ onImport }: DxfImportCardProps) {
  const [isDragging, setIsDragging] = React.useState(false);
  const [importResult, setImportResult] = React.useState<WorkshopCustomerImportResult | null>(null);
  const [selectedPartIdx, setSelectedPartIdx] = React.useState<number>(0);
  const [includeTestFiles, setIncludeTestFiles] = React.useState<boolean>(false);
  const [isProcessing, setIsProcessing] = React.useState(false);

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const folderInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    setIsProcessing(true);

    try {
      const inputs: RawUploadFileInput[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i]!;
        if (!VALID_EXT_REGEX.test(file.name)) continue;

        const path = (file as any).webkitRelativePath || file.name;
        if (/\.(tpl|art|tdb)$/i.test(file.name)) {
          const buf = new Uint8Array(await file.arrayBuffer());
          inputs.push({ name: file.name, path, bytes: buf });
        } else {
          const text = await file.text();
          inputs.push({ name: file.name, path, text });
        }
      }

      if (inputs.length === 0) {
        toast.error("فایل معتبری با فرمت DXF، GC، TPL یا ART انتخاب نشد.");
        return;
      }

      const res = importWorkshopCustomerFiles(inputs);
      if (res.parts.length > 0) {
        setImportResult(res);
        setSelectedPartIdx(0);
        toast.success(
          `✓ ${toFa(res.totalPartsCount)} قطعه (${toFa(res.parts.length)} ردیف) و ${toFa(res.detectedBits.length)} نوع تیغ شناسایی شد.`,
        );
      } else {
        res.warnings.slice(0, 4).forEach((warning) => toast.warning(warning));
        toast.error("هیچ قطعه معتبری در فایل‌های انتخاب‌شده یافت نشد.");
      }
    } catch {
      toast.error("خطا در خواندن فایل‌های کارگاهی. لطفاً سلامت فایل‌ها را بررسی کنید.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files) {
      void handleFiles(e.dataTransfer.files);
    }
  };

  const handleLoadSample = () => {
    setIsProcessing(true);
    try {
      const sampleContent = getBlumSampleDxfContent();
      const res = importWorkshopCustomerFiles([
        { name: "sample-blum-cabinet.dxf", text: sampleContent },
      ]);
      setImportResult(res);
      setSelectedPartIdx(0);
      toast.success("پروژه استاندارد تست بلوم بارگذاری شد.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleChangeFinishMode = (nextMode: WorkshopFinishMode) => {
    setImportResult((prev) => {
      if (!prev) return prev;
      const updatedParts: ImportedWorkshopPart[] = prev.parts.map((part) => {
        const { route, workflowSteps, designRouteSteps, materialName, thicknessMm } = buildProductionRouteForPart({
          isCnc: Boolean(part.isCnc),
          isDoor: Boolean(part.isDoor),
          hasMiter45: part.productionRoute.some((r) => r.stationCode === "MITER"),
          hasGlassCutout: part.name.includes("شیشه"),
          finishMode: nextMode,
          matchedBits: part.matchedBits,
          maxDepthMm: part.maxCutDepthMm,
        });
        const nextSnapshot = part.designSnapshot
          ? {
              ...part.designSnapshot,
              material: {
                ...part.designSnapshot.material,
                name: materialName,
                thicknessMm,
              },
              ...(part.designSnapshot.route
                ? { route: { ...part.designSnapshot.route, steps: designRouteSteps } }
                : {}),
            }
          : part.designSnapshot;
        return {
          ...part,
          material: materialName,
          thickness: thicknessMm,
          designSnapshot: nextSnapshot,
          productionRoute: route,
          customWorkflowSteps: workflowSteps,
        };
      });
      return { ...prev, finishMode: nextMode, parts: updatedParts };
    });
  };

  const visibleParts = React.useMemo(() => {
    if (!importResult) return [];
    return includeTestFiles
      ? importResult.parts
      : importResult.parts.filter((p) => !p.isRevisionOrTest);
  }, [importResult, includeTestFiles]);

  const activePart = visibleParts[selectedPartIdx] ?? visibleParts[0] ?? importResult?.parts[0] ?? null;

  const handleConfirmImport = () => {
    if (!importResult || visibleParts.length === 0) return;
    onImport(visibleParts, importResult.projectName);
  };

  return (
    <div className="space-y-6 font-sans text-foreground" dir="rtl">
      {!importResult ? (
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
            accept=".dxf,.gc,.nc,.tap,.mmg,.tpl,.art,.tdb"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void handleFiles(e.target.files);
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            // @ts-expect-error webkitdirectory is supported in Chromium/Desktop Webview
            webkitdirectory=""
            directory=""
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void handleFiles(e.target.files);
            }}
          />

          <div className="max-w-lg mx-auto space-y-4">
            <div className="size-16 rounded-3xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto shadow-xs">
              <FileCode className="size-8" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-black text-foreground">
                ورود پوشه سفارش مشتری (ArtCAM .GC / .TPL / .ART و .DXF)
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                پوشه مشتری یا فایل‌های <strong>.GC</strong> (جی‌کد ابزارزنی CNC)،{" "}
                <strong>.TPL/.ART</strong> (لیست تیغ‌ها و کد طرح) و <strong>.DXF</strong>{" "}
                (نقشه بلوم و اتوکد) را بکشید تا شکل واقعی قطعات، نوع تیغ و مراحل تولید به‌صورت خودکار استخراج شوند.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <Button
                type="button"
                size="sm"
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs rounded-xl shadow-xs gap-1.5"
                disabled={isProcessing}
              >
                <Upload className="size-4" />
                <span>{isProcessing ? "در حال تحلیل..." : "انتخاب فایل‌های طراحی / G-Code"}</span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  folderInputRef.current?.click();
                }}
                disabled={isProcessing}
                className="font-bold text-xs rounded-xl gap-1.5"
              >
                <FolderOpen className="size-4" />
                <span>انتخاب کل پوشه مشتری</span>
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
                <span>نمونه استاندارد بلوم</span>
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {importResult.warnings.length > 0 && (
            <section aria-label="هشدارهای ورود فایل" className="rounded-xl border p-4 text-sm">
              <h3 className="font-bold">موارد نیازمند بررسی پیش از ورود</h3>
              <ul className="mt-2 list-inside list-disc space-y-1">
                {importResult.warnings.map((warning, index) => <li key={index}>{warning}</li>)}
              </ul>
            </section>
          )}
          <Card className="p-5 sm:p-6 rounded-3xl border border-border shadow-xs bg-card space-y-4">
            {/* هدر خلاصه فایل‌ها و تیغ‌های کشف‌شده */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border/70">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-black">
                  <CheckCircle2 className="size-6" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-black text-foreground">
                      {importResult.projectName}
                    </h3>
                    {importResult.designModelCode && (
                      <Badge className="bg-indigo-600 text-white text-[10px] font-mono font-bold">
                        طرح {importResult.designModelCode}
                      </Badge>
                    )}
                    <Badge className="bg-emerald-600 text-white text-[10px] font-bold">
                      {toFa(visibleParts.reduce((s, p) => s + (p.count || 1), 0))} عدد قطعه ({toFa(visibleParts.length)} مدل)
                    </Badge>
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    شکل سه‌بعدی/دوبعدی مسیر تیغ‌ها، ابعاد برش و ایستگاه‌های تولید استخراج شد
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setImportResult(null)}
                  className="rounded-xl text-xs font-bold gap-1"
                >
                  <RotateCcw className="size-3.5 ml-1" />
                  انتخاب پوشه دیگر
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

            {/* نوع پوشش نهایی + تیغ‌های کشف‌شده */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
              <div className="lg:col-span-5 p-3 rounded-2xl border bg-muted/25 space-y-2">
                <div className="font-bold flex items-center gap-1.5 text-[11px]">
                  <Layers className="size-3.5 text-sky-600" />
                  نوع روکش / رنگ سفارش (تعیین‌کننده مسیر تولید):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(FINISH_LABELS) as WorkshopFinishMode[]).map((mode) => (
                    <Button
                      key={mode}
                      type="button"
                      size="sm"
                      variant={importResult.finishMode === mode ? "default" : "outline"}
                      onClick={() => handleChangeFinishMode(mode)}
                      className="h-7 text-[11px] rounded-lg"
                    >
                      {FINISH_LABELS[mode]}
                    </Button>
                  ))}
                </div>
                {importResult.testOrRevisionPartsCount > 0 && (
                  <label className="flex items-center gap-2 pt-1 text-[11px] text-amber-700 dark:text-amber-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeTestFiles}
                      onChange={(e) => setIncludeTestFiles(e.target.checked)}
                    />
                    نمایش و ورود فایل‌های تست / اصلاحی کارگاه ({toFa(importResult.testOrRevisionPartsCount)} مورد)
                  </label>
                )}
              </div>

              <div className="lg:col-span-7 p-3 rounded-2xl border bg-muted/25 space-y-2">
                <div className="font-bold flex items-center gap-1.5 text-[11px]">
                  <Wrench className="size-3.5 text-purple-600" />
                  تیغ‌ها و ابزارهای CNC شناسایی‌شده از فایل‌های طراحی ({toFa(importResult.detectedBits.length)}):
                </div>
                {importResult.detectedBits.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    فایل .TPL یا .ART همراه نداشت؛ ابزارها به‌صورت شماره‌ابزارهای G-Code (T1..T12) شناسایی شدند.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {importResult.detectedBits.map((bit) => (
                      <Badge
                        key={bit.code}
                        variant="outline"
                        className="text-[10px] font-mono bg-background border-purple-500/30 text-purple-700 dark:text-purple-300"
                        title={bit.descriptionFa}
                      >
                        {bit.toolSlot ? `T${bit.toolSlot}: ` : ""}
                        {bit.code} ({bit.familyFa.split(" ")[1] || bit.family})
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* پیش‌نمایش زنده شکل قطعه + مسیر ایستگاه‌های تولید */}
            {activePart && activePart.designSnapshot && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-3.5 rounded-2xl border bg-muted/15">
                <div className="lg:col-span-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-1.5">
                      <Eye className="size-3.5 text-primary" />
                      شکل واقعی استخراج‌شده: {activePart.name}
                    </span>
                    <span className="text-[10px] font-mono text-muted-foreground">
                      {toFa(activePart.length || 0)}×{toFa(activePart.width)} mm
                    </span>
                  </div>
                  <DesignPreview
                    geometry={activePart.designSnapshot.geometry}
                    showDimensions
                    showCrossSection
                    referenceSize={{ widthMm: 520, heightMm: 640 }}
                    className="max-h-[260px] rounded-xl border"
                  />
                </div>

                <div className="lg:col-span-7 space-y-2.5">
                  <div className="text-xs font-bold">
                    مراحل تولید کارگاهی برای قطعه انتخابی ({toFa(activePart.productionRoute.length)} ایستگاه):
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activePart.productionRoute.map((step, i) => (
                      <div
                        key={`${step.stationCode}-${i}`}
                        className="p-2.5 rounded-xl border bg-background flex items-start gap-2 text-xs"
                      >
                        <Badge className="text-[10px] font-mono shrink-0">{step.stationCode}</Badge>
                        <div>
                          <div className="font-bold text-[11px]">{step.titleFa}</div>
                          <div className="text-[10px] text-muted-foreground mt-0.5">{step.reason}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* جدول قطعات استخراج‌شده (با کلیک روی هر سطر، شکل و مراحلش بالا نمایش داده می‌شود) */}
            <div className="overflow-x-auto rounded-2xl border border-border/60">
              <table className="w-full text-xs text-right">
                <thead className="bg-muted/50 border-b border-border/70 text-[11px] font-bold text-muted-foreground">
                  <tr>
                    <th className="p-2.5">#</th>
                    <th className="p-2.5">قطعه / فایل مبدأ</th>
                    <th className="p-2.5 text-center">تعداد</th>
                    <th className="p-2.5 text-center">ابعاد واقعی (mm)</th>
                    <th className="p-2.5">تیغ‌ها و عمق CNC</th>
                    <th className="p-2.5">مسیر تولید</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {visibleParts.map((p, idx) => {
                    const isSelected = idx === selectedPartIdx;
                    return (
                      <tr
                        key={p.id || idx}
                        onClick={() => setSelectedPartIdx(idx)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? "bg-primary/10" : "hover:bg-muted/30"
                        }`}
                      >
                        <td className="p-2.5 font-mono text-muted-foreground">{toFa(idx + 1)}</td>
                        <td className="p-2.5">
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            {p.isDoor && (
                              <Badge variant="outline" className="text-[9px] bg-purple-500/10 text-purple-600 border-purple-500/30">
                                درب
                              </Badge>
                            )}
                            <span>{p.name}</span>
                          </div>
                          <div className="text-[10px] text-muted-foreground font-mono">
                            {p.sourceFiles.join("، ")}
                          </div>
                        </td>
                        <td className="p-2.5 text-center font-mono font-bold">{toFa(p.count || 1)}</td>
                        <td className="p-2.5 font-mono text-center dir-ltr">
                          {p.length} × {p.width} × {p.thickness || 18}
                        </td>
                        <td className="p-2.5 text-[11px] text-muted-foreground">
                          {p.matchedBits.length > 0
                            ? `${p.matchedBits.join(" • ")} (${p.maxCutDepthMm}mm)`
                            : p.isCnc
                              ? `عمق ${p.maxCutDepthMm}mm`
                              : "فقط برش / نوار"}
                        </td>
                        <td className="p-2.5">
                          <div className="flex flex-wrap gap-1">
                            {p.productionRoute.map((r, ri) => (
                              <Badge key={ri} variant="outline" className="text-[9px] font-mono">
                                {r.stationCode}
                              </Badge>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
