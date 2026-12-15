"use client";

import * as React from "react";
import {
  AlertTriangle,
  FileCode,
  Upload,
  CheckCircle2,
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
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { toFa } from "@/lib/format";
import { DesignPreview } from "@/components/wood/design-preview";
import type { RawPartItem } from "./edge-deduction";
import { attachRouteStepsToSnapshot } from "@/lib/design-library/imported";
import {
  analyzePieceCncRequirement,
  getStationShortLabelFa,
  hasAnyEdgeBanding,
} from "@/lib/piece-routing";
import {
  buildProductionRouteForPart,
  importWorkshopCustomerFiles,
  type ImportedWorkshopPart,
  type RawUploadFileInput,
  type WorkshopCustomerImportResult,
  type WorkshopFinishMode,
} from "./workshop-cnc-importer";

export interface DxfImportCardProps {
  onImport: (parts: RawPartItem[], projectName?: string) => void;
  onAppend?: (parts: RawPartItem[]) => void;
  existingPartsCount?: number;
  onCancel?: () => void;
  onPreviewChange?: (parts: RawPartItem[] | null) => void;
}

const FINISH_LABELS: Record<WorkshopFinishMode, string> = {
  VACUUM_MEMBRANE: "روکش ممبران / وکیوم PVC",
  POLYURETHANE_PAINT: "رنگ پلی‌اورتان",
  WOOD_VENEER: "روکش چوب طبیعی (پرس روکش)",
};

const VALID_EXT_REGEX = /\.(dxf|gc|nc|tap|mmg|tpl|art|tdb)$/i;

/**
 * رمزگشایی هوشمند فایل‌های متنی کارگاهی (DXF / GC):
 * پشتیبانی از BOMهای UTF-16LE/BE، تشخیص UTF-16 بدون BOM و بازگشت به Windows-1256 هنگام وجود `\uFFFD` در UTF-8.
 */
export function decodeWorkshopTextBytes(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le", { fatal: false }).decode(bytes);
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be", { fatal: false }).decode(bytes);
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  }

  // تشخیص احتمالی UTF-16 بدون BOM از روی بایت‌های صفر متناوب
  const sampleLen = Math.min(bytes.length, 200);
  if (sampleLen >= 4) {
    let evenZeros = 0;
    let oddZeros = 0;
    const pairs = Math.floor(sampleLen / 2);
    for (let i = 0; i + 1 < sampleLen; i += 2) {
      if (bytes[i] === 0) evenZeros += 1;
      if (bytes[i + 1] === 0) oddZeros += 1;
    }
    if (oddZeros >= pairs * 0.4 && evenZeros <= pairs * 0.1) {
      return new TextDecoder("utf-16le", { fatal: false }).decode(bytes);
    }
    if (evenZeros >= pairs * 0.4 && oddZeros <= pairs * 0.1) {
      return new TextDecoder("utf-16be", { fatal: false }).decode(bytes);
    }
  }

  const utf8Text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  if (utf8Text.includes("\uFFFD")) {
    try {
      const win1256Text = new TextDecoder("windows-1256", { fatal: false }).decode(bytes);
      if (win1256Text && !win1256Text.includes("\uFFFD")) {
        return win1256Text;
      }
      // حتی اگر یکی دو کاراکتر نامعتبر داشت، اگر تعداد کاراکتر جایگزینی کمتر باشد ارجح است
      const utf8Bad = (utf8Text.match(/\uFFFD/g) ?? []).length;
      const winBad = (win1256Text.match(/\uFFFD/g) ?? []).length;
      if (winBad < utf8Bad) return win1256Text;
    } catch {
      // اگر محیط رمزگشای windows-1256 نداشته باشد، همان UTF-8 بازگردانده می‌شود
    }
  }
  return utf8Text;
}

export function DxfImportCard({
  onImport,
  onAppend,
  existingPartsCount = 0,
  onCancel,
  onPreviewChange,
}: DxfImportCardProps) {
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
        } else if (typeof file.arrayBuffer === "function") {
          const buf = new Uint8Array(await file.arrayBuffer());
          const text = buf.length > 0 ? decodeWorkshopTextBytes(buf) : await file.text();
          inputs.push({ name: file.name, path, text });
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

  const handleChangeFinishMode = (nextMode: WorkshopFinishMode) => {
    setImportResult((prev) => {
      if (!prev) return prev;
      const updatedParts: ImportedWorkshopPart[] = prev.parts.map((part) => {
        const preservedThickness =
          typeof part.thickness === "number" && Number.isFinite(part.thickness) && part.thickness > 0
            ? part.thickness
            : part.designSnapshot?.material?.thicknessMm;
        const { route, workflowSteps, designRouteSteps, materialName, thicknessMm } = buildProductionRouteForPart({
          isCnc: Boolean(part.isCnc),
          isDoor: Boolean(part.isDoor),
          hasMiter45: part.productionRoute.some((r) => r.stationCode === "MITER"),
          hasGlassCutout: part.name.includes("شیشه") || part.productionRoute.some((r) => r.stationCode === "GLASS"),
          finishMode: nextMode,
          matchedBits: part.matchedBits,
          maxDepthMm: part.maxCutDepthMm,
          thicknessMm: preservedThickness,
          hasEdges: hasAnyEdgeBanding(part),
          cncReasons: part.cncReasons,
        });
        const syncedSnapshot = part.designSnapshot
          ? attachRouteStepsToSnapshot(
              part.designSnapshot,
              designRouteSteps,
              part.isDoor ? "FRONT" : "CARCASS",
            )
          : part.designSnapshot;
        const nextSnapshot = syncedSnapshot
          ? {
              ...syncedSnapshot,
              material: {
                ...syncedSnapshot.material,
                finish: materialName,
                thicknessMm,
              },
            }
          : syncedSnapshot;
        return {
          ...part,
          material: materialName,
          thickness: thicknessMm,
          designSnapshot: nextSnapshot,
          productionRoute: route,
          customWorkflowSteps: workflowSteps,
          designRouteSteps,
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

  const hiddenRevisionStats = React.useMemo(() => {
    if (!importResult || includeTestFiles) {
      return { filesCount: 0, piecesCount: 0 };
    }
    const hiddenParts = importResult.parts.filter((p) => p.isRevisionOrTest);
    if (hiddenParts.length === 0) {
      return { filesCount: 0, piecesCount: 0 };
    }
    const hiddenFiles = new Set<string>();
    let piecesCount = 0;
    for (const part of hiddenParts) {
      piecesCount += Number(part.count || 1);
      if (Array.isArray(part.sourceFiles) && part.sourceFiles.length > 0) {
        part.sourceFiles.forEach((file) => hiddenFiles.add(file));
      } else {
        hiddenFiles.add(part.id || part.name || String(piecesCount));
      }
    }
    return {
      filesCount: hiddenFiles.size || hiddenParts.length,
      piecesCount,
    };
  }, [importResult, includeTestFiles]);

  React.useEffect(() => {
    if (visibleParts.length === 0) {
      if (selectedPartIdx !== 0) setSelectedPartIdx(0);
    } else if (selectedPartIdx >= visibleParts.length) {
      setSelectedPartIdx(Math.max(0, visibleParts.length - 1));
    }
  }, [visibleParts.length, selectedPartIdx]);

  React.useEffect(() => {
    onPreviewChange?.(visibleParts.length > 0 ? visibleParts : null);
    return () => onPreviewChange?.(null);
  }, [visibleParts, onPreviewChange]);

  const clampedIdx = visibleParts.length > 0 ? Math.min(selectedPartIdx, visibleParts.length - 1) : 0;
  const activePart = visibleParts[clampedIdx] ?? visibleParts[0] ?? importResult?.parts[0] ?? null;

  const handleConfirmImport = () => {
    if (!importResult || visibleParts.length === 0) return;
    onImport(visibleParts, importResult.projectName);
  };

  const handleConfirmAppend = () => {
    if (!importResult || visibleParts.length === 0 || !onAppend) return;
    onAppend(visibleParts);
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

          <div className="max-w-md mx-auto space-y-3">
            <div className="size-10 rounded-xl bg-muted/70 text-foreground flex items-center justify-center mx-auto">
              <FileCode className="size-5" />
            </div>

            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-foreground">
                ورود نقشه و پوشه سفارش (DXF / ArtCAM .GC / .TPL)
              </h3>
              <p className="text-xs text-muted-foreground">
                فایل یا پوشه طراحی مشتری را بکشید و رها کنید یا انتخاب نمایید.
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
                <span>{isProcessing ? "در حال تحلیل..." : "انتخاب فایل نقشه"}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  folderInputRef.current?.click();
                }}
                disabled={isProcessing}
                className="font-medium text-xs rounded-[8px] gap-1.5"
              >
                <FolderOpen className="size-3.5" />
                <span>انتخاب پوشه مشتری</span>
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
                  <div className="space-y-1.5 pt-1">
                    <label className="flex items-center gap-2 text-[12px] text-[#9c4500] dark:text-[#ffb340] cursor-pointer">
                      <Checkbox
                        checked={includeTestFiles}
                        onCheckedChange={(checked) => {
                          const nextInclude = Boolean(checked);
                          setIncludeTestFiles(nextInclude);
                          if (importResult) {
                            const nextCount = nextInclude
                              ? importResult.parts.length
                              : importResult.parts.filter((p) => !p.isRevisionOrTest).length;
                            setSelectedPartIdx((prevIdx) =>
                              nextCount > 0 ? Math.min(prevIdx, nextCount - 1) : 0,
                            );
                          }
                        }}
                      />
                      <span>نمایش و ورود فایل‌های اصلاحی کارگاه ({toFa(importResult.testOrRevisionPartsCount)} مورد)</span>
                    </label>
                    {!includeTestFiles && hiddenRevisionStats.piecesCount > 0 && (
                      <div
                        role="status"
                        data-testid="hidden-revision-files-warning"
                        className="flex items-center gap-1.5 rounded-[10px] border border-[#b25000]/30 bg-[#b25000]/10 px-2.5 py-1.5 text-[12px] font-medium text-[#9c4500] dark:border-[#b25000]/40 dark:bg-[#b25000]/20 dark:text-[#ffb340]"
                      >
                        <AlertTriangle className="size-3.5 shrink-0" />
                        <span>
                          {toFa(hiddenRevisionStats.filesCount)} فایل ({toFa(hiddenRevisionStats.piecesCount)} قطعه) اصلاحی کارگاه در این فهرست مخفی است
                        </span>
                      </div>
                    )}
                  </div>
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
                  <div className="text-xs font-bold flex flex-wrap items-center justify-between gap-2">
                    <span>
                      مراحل تولید کارگاهی برای قطعه انتخابی ({toFa(activePart.productionRoute.length)} ایستگاه):
                    </span>
                    <div className="flex flex-wrap items-center gap-1 text-[10px]">
                      {activePart.productionRoute.map((step, i) => (
                        <React.Fragment key={`${step.stationCode}-pill-${i}`}>
                          <Badge variant="secondary" className="text-[10px] font-bold">
                            {getStationShortLabelFa(step.stationCode)}
                          </Badge>
                          {i < activePart.productionRoute.length - 1 && (
                            <span className="text-muted-foreground">←</span>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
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
                  {(() => {
                    const activeCncReasons =
                      activePart.cncReasons && activePart.cncReasons.length > 0
                        ? activePart.cncReasons
                        : analyzePieceCncRequirement(activePart).reasons;
                    if (activePart.designSnapshot.cncOps.length > 0 || activeCncReasons.length > 0) {
                      return (
                        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] font-bold text-amber-900 dark:text-amber-200 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span>نیازمند تأیید فنی CNC پس از ثبت سفارش</span>
                            <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-800 dark:text-amber-300">
                              {toFa(activePart.designSnapshot.cncOps.length)} عملیات
                            </Badge>
                          </div>
                          {activeCncReasons.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {activeCncReasons.map((reason, rIdx) => (
                                <Badge
                                  key={rIdx}
                                  variant="outline"
                                  className="text-[10px] bg-background/80 border-amber-500/40 text-amber-900 dark:text-amber-200"
                                >
                                  {reason}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    }
                    return (
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                        ✓ بدون نیاز به CNC (برش مستقیم{hasAnyEdgeBanding(activePart) ? " + نوارکاری" : " بدون نوارکاری"})
                      </div>
                    );
                  })()}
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
                    const isSelected = idx === clampedIdx;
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
                        <td className="p-2.5 text-[11px] text-muted-foreground space-y-1">
                          {(() => {
                            const cncOps = p.designSnapshot?.cncOps ?? [];
                            const rowReasons =
                              p.cncReasons && p.cncReasons.length > 0
                                ? p.cncReasons
                                : analyzePieceCncRequirement(p).reasons;
                            if (cncOps.length === 0 && rowReasons.length === 0) {
                              return (
                                <div className="space-y-0.5">
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold"
                                  >
                                    بدون نیاز به CNC
                                  </Badge>
                                  <div className="text-[10px] text-muted-foreground">
                                    {hasAnyEdgeBanding(p) ? "فقط برش / نوار" : "فقط برش"}
                                  </div>
                                </div>
                              );
                            }
                            const hasSourceDepth = cncOps.some(
                              (op) => op.depthSource === "SOURCE_FILE" && typeof op.depthMm === "number" && op.depthMm > 0,
                            );
                            return (
                              <>
                                <div>
                                  {p.matchedBits.length > 0
                                    ? `${p.matchedBits.join(" • ")}${hasSourceDepth ? ` (${toFa(p.maxCutDepthMm)}mm)` : ""}`
                                    : rowReasons.length > 0
                                      ? rowReasons.join(" • ")
                                      : hasSourceDepth
                                        ? `عمق فایل ${toFa(p.maxCutDepthMm)}mm`
                                        : "عمق تعیین‌نشده (نیازمند تعیین توسط مسئول فنی)"}
                                </div>
                                {cncOps.length > 0 && (
                                  <div className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                                    <span>نیازمند تأیید فنی CNC پس از ثبت سفارش</span>
                                    <span>({toFa(cncOps.length)} عملیات)</span>
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </td>
                        <td className="p-2.5">
                          <div className="flex flex-wrap items-center gap-1">
                            {p.productionRoute.map((r, ri) => (
                              <React.Fragment key={`${r.stationCode}-${ri}`}>
                                <Badge variant="outline" className="text-[9px] font-bold" title={r.stationCode}>
                                  {getStationShortLabelFa(r.stationCode)}
                                </Badge>
                                {ri < p.productionRoute.length - 1 && (
                                  <span className="text-[10px] text-muted-foreground">←</span>
                                )}
                              </React.Fragment>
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
