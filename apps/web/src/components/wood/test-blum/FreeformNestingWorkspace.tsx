"use client";

import * as React from "react";
import {
  Shapes,
  Plus,
  Trash2,
  Upload,
  ShieldAlert,
  Download,
  Printer,
  Archive,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toFa } from "@/lib/format";
import {
  optimizeFreeformNesting,
  parseFreeformDxf,
  parseFreeformSvg,
  type FreeformExclusionZone,
  type FreeformGeometryProvenance,
  type FreeformPartInput,
  type FreeformShapeKind,
} from "./freeform-nesting";
import {
  buildFreeformSheetDxf,
  buildFreeformZipFiles,
  buildZipArchive,
  triggerBinaryDownload,
  triggerTextDownload,
} from "./sheet-dxf-exporter";
import {
  buildFreeformReportHtml,
  openPrintableCuttingReport,
} from "./cutting-report-pdf";
import {
  convertOrderPartsToFreeformParts,
  type UnsupportedCncGeometry,
} from "./cnc-order-parts";
import { buildArtcamReviewFiles, checkArtcamOrder, type ReviewProject } from "./artcam-review";
import { projectSheetOperations } from "./sheet-operations";
import type { RawPartItem } from "./edge-deduction";

const SHAPE_LABELS: Record<FreeformShapeKind, string> = {
  rect: "مستطیل",
  circle: "دایره",
  ellipse: "بیضی",
  triangle: "مثلث",
  l_shape: "L-شکل",
  polygon: "چندضلعی",
  arch: "قوس / طاق",
  custom: "مسیر سفارشی",
};

const PROVENANCE_LABELS: Record<FreeformGeometryProvenance, string> = {
  order: "ابعاد سفارش",
  "order-design": "هندسه طراحی",
  demo: "سفارشی",
  manual: "دستی",
  import: "واردشده",
};

interface FreeformNestingWorkspaceProps {
  reviewProject?: ReviewProject;
  orderName?: string;
  /** ردیف‌های واقعی سفارش جاری؛ وقتی از NestingPanel باز می‌شود ارسال می‌شود. */
  orderParts?: RawPartItem[];
  sourceOrderId?: string;
  sheetWidthMm?: number;
  sheetHeightMm?: number;
}

export function FreeformNestingWorkspace({
  reviewProject,
  orderName = "پروژه نستینگ CNC",
  orderParts,
  sourceOrderId,
  sheetWidthMm: propSheetWidthMm,
  sheetHeightMm: propSheetHeightMm,
}: FreeformNestingWorkspaceProps) {
  const orderConversion = React.useMemo(
    () =>
      Array.isArray(orderParts)
        ? convertOrderPartsToFreeformParts(orderParts, { sourceOrderId })
        : null,
    [orderParts, sourceOrderId],
  );
  const unsupportedParts: UnsupportedCncGeometry[] = orderConversion?.unsupported ?? [];
  const hasOrderParts = Array.isArray(orderParts);

  const [sheetWidthMm, setSheetWidthMm] = React.useState(
    propSheetWidthMm && propSheetWidthMm > 0 ? propSheetWidthMm : 2440,
  );
  const [sheetHeightMm, setSheetHeightMm] = React.useState(
    propSheetHeightMm && propSheetHeightMm > 0 ? propSheetHeightMm : 1220,
  );
  const [edgeClearanceMm, setEdgeClearanceMm] = React.useState(10);
  const minCutter=reviewProject?.calibration?.cutter??0;
  const [minSeparationMm, setMinSeparationMm] = React.useState(minCutter||8);
  const [rotationStepDeg, setRotationStepDeg] = React.useState(90);

  const [parts, setParts] = React.useState<FreeformPartInput[]>(
    () => orderConversion?.parts ?? [],
  );
  const [exclusionZones, setExclusionZones] = React.useState<FreeformExclusionZone[]>([]);

  const prevPropDimsRef = React.useRef({ w: propSheetWidthMm, h: propSheetHeightMm });
  React.useEffect(() => {
    const prev = prevPropDimsRef.current;
    if (propSheetWidthMm !== prev.w) {
      setSheetWidthMm(propSheetWidthMm && propSheetWidthMm > 0 ? propSheetWidthMm : 2440);
    }
    if (propSheetHeightMm !== prev.h) {
      setSheetHeightMm(propSheetHeightMm && propSheetHeightMm > 0 ? propSheetHeightMm : 1220);
    }
    prevPropDimsRef.current = { w: propSheetWidthMm, h: propSheetHeightMm };
  }, [propSheetWidthMm, propSheetHeightMm]);

  const orderPartsSig = React.useMemo(() => {
    if (!orderConversion) return "";
    return JSON.stringify({
      sourceOrderId: sourceOrderId ?? "",
      parts: orderConversion.parts.map((p) => ({
        id: p.id,
        name: p.name,
        kind: p.kind,
        widthMm: p.widthMm,
        heightMm: p.heightMm,
        diameterMm: p.diameterMm,
        count: p.count,
        allowRotation: p.allowRotation,
        vertices: p.vertices,
        material: p.material,
        materialId: p.materialId,
        materialProductId: p.materialProductId,
        thicknessMm: p.thicknessMm,
      })),
    });
  }, [orderConversion, sourceOrderId]);

  const lastOrderSigRef = React.useRef(orderPartsSig);
  React.useEffect(() => {
    if (orderPartsSig === lastOrderSigRef.current) return;
    lastOrderSigRef.current = orderPartsSig;
    setParts((prev) => {
      const manualOrImported = prev.filter(
        (p) => p.geometryProvenance !== "order" && p.geometryProvenance !== "order-design",
      );
      return [...(orderConversion?.parts ?? []), ...manualOrImported];
    });
  }, [orderPartsSig, orderConversion]);

  // فرم افزودن شکل جدید
  const [newKind, setNewKind] = React.useState<FreeformShapeKind>("circle");
  const [newName, setNewName] = React.useState("قطعه دایره‌ای CNC");
  const [newW, setNewW] = React.useState(400);
  const [newH, setNewH] = React.useState(400);
  const [newCount, setNewCount] = React.useState(2);

  // فرم افزودن ناحیه ممنوعه
  const [zoneX, setZoneX] = React.useState(0);
  const [zoneY, setZoneY] = React.useState(0);
  const [zoneW, setZoneW] = React.useState(250);
  const [zoneH, setZoneH] = React.useState(250);

  const [activeSheetIdx, setActiveSheetIdx] = React.useState(0);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const result = React.useMemo(
    () =>
      optimizeFreeformNesting(parts, {
        sheetWidthMm,
        sheetHeightMm,
        edgeClearanceMm,
        minSeparationMm,
        rotationStepDeg,
        exclusionZones,
      }),
    [parts, sheetWidthMm, sheetHeightMm, edgeClearanceMm, minSeparationMm, rotationStepDeg, exclusionZones],
  );

  const safeSheetIdx = activeSheetIdx < result.sheets.length ? activeSheetIdx : 0;
  const activeSheet = result.sheets[safeSheetIdx] || result.sheets[0] || null;

  const [showOperations, setShowOperations] = React.useState(true);
  const needsReview = !!reviewProject;
  const review = React.useMemo(() => needsReview && orderParts && orderConversion
    ? checkArtcamOrder(result, orderParts, orderConversion) : undefined,
    [result, orderParts, orderConversion, needsReview]);
  const [packing, setPacking] = React.useState(false);
  const exportReviewPack = async () => {
    if (!reviewProject || !review || review.issues.length || packing) return;
    setPacking(true);
    try {
      const files = await buildArtcamReviewFiles(review, reviewProject);
      triggerBinaryDownload("artcam-review-r" + reviewProject.revision + ".zip", buildZipArchive(files));
    } catch {
      toast.error("بسته ساخته نشد. مرزهای بسته و عملیات ورق‌ها را بررسی کنید.");
    } finally {
      setPacking(false);
    }
  };
  const { operations, skipped } = React.useMemo(
    () => review?.sheets[safeSheetIdx] ?? (activeSheet
      ? projectSheetOperations(activeSheet, orderParts ?? []) : { operations: [], skipped: [] }),
    [review, safeSheetIdx, activeSheet, orderParts],
  );
  const operationGroups = React.useMemo(() => {
    const groups = new Map<string, { op: typeof operations[number]; count: number }>();
    operations.forEach((op, index) => {
      const key = op.drill
        ? JSON.stringify([op.pieceId, op.drill.kind, op.drill.face, op.drill.diameter, op.depth])
        : String(index);
      const existing = groups.get(key);
      if (existing) existing.count++;
      else groups.set(key, { op, count: 1 });
    });
    return Array.from(groups.values());
  }, [operations]);
  const exportReview = async () => {
    if (!activeSheet || skipped.length) return;
    try {
      const file = await buildFreeformSheetDxf(activeSheet, {}, operations);
      triggerTextDownload(file.filename, file.content);
    } catch {
      toast.error("فایل بازبینی ساخته نشد. هندسهٔ ورق را بررسی کنید.");
    }
  };

  const handleAddShape = () => {
    const safeW = Number.isFinite(newW) && newW > 0 ? newW : 100;
    const safeH = Number.isFinite(newH) && newH > 0 ? newH : 100;
    const safeCount = Number.isFinite(newCount) && newCount >= 1 ? Math.floor(newCount) : 1;
    setParts((prev) => [
      ...prev,
      {
        id: `ff-${Date.now()}`,
        name: newName.trim() || SHAPE_LABELS[newKind],
        kind: newKind,
        geometryProvenance: "manual",
        widthMm: safeW,
        heightMm: safeH,
        diameterMm: newKind === "circle" ? safeW : undefined,
        armWidthMm: newKind === "l_shape" ? Math.round(safeW * 0.4) : undefined,
        armHeightMm: newKind === "l_shape" ? Math.round(safeH * 0.4) : undefined,
        sides: newKind === "polygon" ? 6 : undefined,
        count: safeCount,
      },
    ]);
  };

  const handleAddExclusionZone = () => {
    if (zoneW <= 0 || zoneH <= 0) return;
    setExclusionZones((prev) => [
      ...prev,
      {
        id: `ez-${Date.now()}`,
        name: `عیب/گیره ${prev.length + 1}`,
        x: zoneX,
        y: zoneY,
        width: zoneW,
        height: zoneH,
      },
    ]);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const ext = file.name.toLowerCase();
    let parsed: ReturnType<typeof parseFreeformDxf>;
    try {
      parsed = ext.endsWith(".svg") ? parseFreeformSvg(text) : parseFreeformDxf(text);
    } catch {
      toast.error("ورود فایل متوقف شد. واحد میلی‌متر و مسیرهای بسته با قوس معتبر را بررسی کنید.");
      return;
    }
    if (parsed.length === 0) {
      toast.error("شکل هندسی بسته‌ای در فایل پیدا نشد.");
    } else {
      setParts((prev) => [...prev, ...parsed]);
      toast.success(`${toFa(parsed.length)} شکل از فایل ${file.name} اضافه شد.`);
    }
    e.target.value = "";
  };

  const handleExportActiveDxf = async () => {
    if (!activeSheet) return;
    const file = await buildFreeformSheetDxf(activeSheet);
    triggerTextDownload(file.filename, file.content);
    toast.success(`فایل DXF ورق ${toFa(activeSheet.sheetNumber)} دانلود شد.`);
  };

  const handleExportAllZip = async () => {
    if (!result.sheets.length || review?.issues.length) return;
    const files = await buildFreeformZipFiles(result);
    const zipBytes = buildZipArchive(files.map((f) => ({ name: f.filename, content: f.content })));
    triggerBinaryDownload(`kardo-freeform-dxf-${result.totalSheets}sheets.zip`, zipBytes);
    toast.success(`آرشیو ZIP شامل ${toFa(files.length)} فایل DXF دانلود شد.`);
  };

  const handlePrintReport = () => {
    const html = buildFreeformReportHtml(result, { orderName });
    openPrintableCuttingReport(html, "kardo-freeform-nesting.html");
  };

  return (
    <div className="space-y-4 font-sans" dir="rtl">
      {/* نوار آمار و خروجی نستینگ CNC */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-3.5 rounded-2xl border border-border/70">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-purple-600 dark:text-purple-400">
            <Shapes className="size-4" />
            <span>نستینگ اشکال CNC</span>
          </div>
          <Badge
            variant="outline"
            className={`text-[10px] ${
              hasOrderParts
                ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300"
            }`}
          >
            {hasOrderParts ? `قطعات سفارش جاری (${toFa(parts.length)} ردیف)` : `ورودی دستی (${toFa(parts.length)} ردیف)`}
          </Badge>
          <span>ورق‌ها: <strong className="font-mono">{toFa(result.totalSheets)}</strong></span>
          <span>اشکال چیده‌شده: <strong className="font-mono text-emerald-600">{toFa(result.totalPartsPlaced)}</strong></span>
          <span>راندمان: <strong className="font-mono text-primary">{toFa(result.overallEfficiency)}%</strong></span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".svg,.dxf"
            className="hidden"
            onChange={handleImportFile}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            className="text-xs rounded-xl gap-1.5"
          >
            <Upload className="size-3.5" />
            ایمپورت SVG / DXF
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportActiveDxf}
            disabled={!activeSheet}
            className="text-xs rounded-xl gap-1.5"
          >
            <Download className="size-3.5" />
            DXF ورق
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportAllZip}
            disabled={!result.sheets.length || !!review?.issues.length}
            className="text-xs rounded-xl gap-1.5"
          >
            <Archive className="size-3.5" />
            {review ? "ZIP فقط مرز قطعات" : "ZIP همه ورق‌ها"}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handlePrintReport}
            disabled={!result.sheets.length}
            className="text-xs rounded-xl gap-1.5"
          >
            <Printer className="size-3.5" />
            چاپ / PDF
          </Button>
        </div>
      </div>

      {review && orderConversion && (
        <section data-testid="review-check" className="rounded-xl border border-slate-700 bg-[#152735] p-3 text-xs text-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 leading-6">
              <h3 className="font-semibold text-teal-200">بازبینی ArtCAM</h3>
              <span>{toFa(review.matched)} از {toFa(review.required)} قطعه</span>
              <span>{toFa(review.operationCount)} عملیات</span>
              <span>{toFa(review.sheets.length)} فایل DXF و فهرست قطعات</span>
            </div>
            <Button type="button" data-testid="review-zip" onClick={exportReviewPack}
              disabled={packing || !!review.issues.length}
              className="gap-2 rounded-lg bg-teal-300 text-xs font-bold text-slate-950 hover:bg-teal-200">
              <Archive className="size-4"/>{packing ? "در حال ساخت…" : "ZIP بازبینی ArtCAM"}
            </Button>
          </div>
          {review.issues.length > 0 && <div role="status" className="mt-2 border-t border-slate-600 pt-2 leading-6 text-amber-200">
            {review.issues.map(issue => <p key={issue} className="break-words">{issue}</p>)}
            {parts.filter(p => p.sourcePartId).length !== orderConversion.parts.length &&
              <button type="button" data-testid="review-restore" className="mt-1 rounded border border-teal-700 px-2 text-teal-200"
                onClick={() => {
                  setParts(prev => [...orderConversion.parts, ...prev.filter(p => !p.sourcePartId)]);
                  setActiveSheetIdx(0);
                }}>بازیابی قطعات پروژه</button>}
          </div>}
        </section>
      )}

      {unsupportedParts.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs space-y-2 text-rose-700 dark:text-rose-300">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="size-4 shrink-0" />
            <span>
              {toFa(unsupportedParts.length)} قطعه سفارش هندسه پشتیبانی‌نشده دارد و در نستینگ آزاد CNC قرار نگرفت.
            </span>
          </div>
          <ul className="list-disc list-inside space-y-1 text-[11px] opacity-90">
            {unsupportedParts.map((item) => (
              <li key={item.partId}>
                <strong>{item.name}</strong>: {item.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* ستون تنظیمات، اشکال و نواحی ممنوعه */}
        <div className="lg:col-span-5 space-y-3">
          {/* ابعاد ورق و تیغه CNC */}
          <Card className="p-3.5 rounded-2xl border border-border/70 space-y-2.5 text-xs">
            <div className="font-bold flex items-center justify-between">
              <span>تنظیمات ورق و ابزار فرز CNC</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] text-muted-foreground">عرض ورق (mm)</span>
                <Input type="number" min={100} value={sheetWidthMm} onChange={(e) => { const n = Number(e.target.value); setSheetWidthMm(Number.isFinite(n) && n > 0 ? n : 2440); }} className="h-8 text-xs font-mono" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-muted-foreground">طول ورق (mm)</span>
                <Input type="number" min={100} value={sheetHeightMm} onChange={(e) => { const n = Number(e.target.value); setSheetHeightMm(Number.isFinite(n) && n > 0 ? n : 1220); }} className="h-8 text-xs font-mono" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-muted-foreground">فاصله ابزار (mm)</span>
                <Input type="number" min={minCutter} step={0.1} value={minSeparationMm} onChange={(e) => { const n = Number(e.target.value); setMinSeparationMm(Number.isFinite(n) ? Math.max(minCutter, n) : minCutter); }} className="h-8 text-xs font-mono" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-muted-foreground">حاشیه دور (mm)</span>
                <Input type="number" min={0} value={edgeClearanceMm} onChange={(e) => { const n = Number(e.target.value); setEdgeClearanceMm(Number.isFinite(n) ? Math.max(0, n) : 0); }} className="h-8 text-xs font-mono" />
              </label>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <span className="text-[11px] text-muted-foreground">گام چرخش مجاز:</span>
              {[90, 45, 360].map((deg) => (
                <button
                  key={deg}
                  type="button"
                  onClick={() => setRotationStepDeg(deg)}
                  className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${
                    rotationStepDeg === deg ? "bg-primary text-primary-foreground border-primary" : "bg-muted/50 border-border"
                  }`}
                >
                  {deg === 360 ? "قفل (۰°)" : `${toFa(deg)}°`}
                </button>
              ))}
            </div>
          </Card>

          {/* افزودن شکل هندسی */}
          <Card className="p-3.5 rounded-2xl border border-border/70 space-y-2.5 text-xs">
            <div className="font-bold">افزودن شکل به لیست نستینگ</div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <select
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as FreeformShapeKind)}
                className="h-8 rounded-lg border border-border bg-background px-2 text-xs font-bold col-span-2"
              >
                {(["circle", "arch", "l_shape", "triangle", "ellipse", "polygon", "rect"] as FreeformShapeKind[]).map((k) => (
                  <option key={k} value={k}>{SHAPE_LABELS[k]}</option>
                ))}
              </select>
              <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="نام قطعه" className="h-8 text-xs col-span-3" />
              <Input type="number" value={newW} onChange={(e) => setNewW(Number(e.target.value) || 100)} placeholder={newKind === "circle" ? "قطر" : "عرض"} className="h-8 text-xs font-mono" />
              <Input type="number" value={newH} onChange={(e) => setNewH(Number(e.target.value) || 100)} disabled={newKind === "circle"} placeholder="ارتفاع" className="h-8 text-xs font-mono" />
              <Input type="number" value={newCount} onChange={(e) => setNewCount(Math.max(1, Number(e.target.value)))} placeholder="تعداد" className="h-8 text-xs font-mono" />
              <Button type="button" size="sm" onClick={handleAddShape} className="h-8 rounded-lg text-xs col-span-2 gap-1">
                <Plus className="size-3.5" /> افزودن شکل
              </Button>
            </div>

            <div className="max-h-44 overflow-y-auto space-y-1 pt-1">
              {parts.map((p, idx) => (
                <div key={p.id || idx} className="flex items-center justify-between p-2 rounded-xl border border-border/60 bg-muted/20">
                  <div>
                    <span className="font-bold">{p.name}</span>{" "}
                    <Badge variant="outline" className="text-[10px]">{SHAPE_LABELS[p.kind]}</Badge>
                    {p.geometryProvenance && (
                      <Badge variant="outline" className="text-[10px] border-sky-500/40 text-sky-700 dark:text-sky-300">
                        {PROVENANCE_LABELS[p.geometryProvenance]}
                      </Badge>
                    )}
                    <div className="text-[10px] text-muted-foreground font-mono mt-0.5">
                      {p.kind === "circle" ? `Ø${p.diameterMm || p.widthMm}` : `${p.widthMm || "—"}×${p.heightMm || "—"}`} mm · {toFa(p.count)}×
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={"حذف از چیدمان · " + p.name}
                    data-testid="remove-sheet-part"
                    onClick={() => setParts((prev) => prev.filter((_, i) => i !== idx))}
                    className="size-7 text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </Card>

          {/* مدیریت نواحی ممنوعه */}
          <Card className="p-3.5 rounded-2xl border border-rose-500/30 bg-rose-500/5 space-y-2 text-xs">
            <div className="font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
              <ShieldAlert className="size-4" />
              <span>نواحی ممنوعه روی ورق (عیب ورق / محل گیره CNC)</span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              <Input type="number" value={zoneX} onChange={(e) => setZoneX(Number(e.target.value) || 0)} placeholder="X" className="h-7 text-[11px] font-mono" />
              <Input type="number" value={zoneY} onChange={(e) => setZoneY(Number(e.target.value) || 0)} placeholder="Y" className="h-7 text-[11px] font-mono" />
              <Input type="number" value={zoneW} onChange={(e) => setZoneW(Number(e.target.value) || 0)} placeholder="W" className="h-7 text-[11px] font-mono" />
              <Input type="number" value={zoneH} onChange={(e) => setZoneH(Number(e.target.value) || 0)} placeholder="H" className="h-7 text-[11px] font-mono" />
              <Button type="button" size="sm" variant="outline" onClick={handleAddExclusionZone} className="h-7 text-[11px] border-rose-500/40 text-rose-600">
                + ناحیه
              </Button>
            </div>
            {exclusionZones.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {exclusionZones.map((z) => (
                  <Badge key={z.id} variant="outline" className="text-[10px] border-rose-500/40 bg-background gap-1">
                    <span>{z.name}: ({z.x},{z.y}) {z.width}×{z.height}</span>
                    <button type="button" onClick={() => setExclusionZones((prev) => prev.filter((it) => it.id !== z.id))} className="text-rose-600 font-bold">×</button>
                  </Badge>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* ستون نقشه SVG نستینگ آزاد */}
        <div className="lg:col-span-7 space-y-3">
          {result.unplacedParts.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
              <AlertTriangle className="size-4 shrink-0" />
              <span>{toFa(result.unplacedParts.length)} قطعه در ابعاد ورق فعلی جا نشد.</span>
            </div>
          )}

          {result.sheets.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {result.sheets.map((s, idx) => (
                <Button
                  key={s.sheetNumber}
                  type="button"
                  size="sm"
                  variant={idx === safeSheetIdx ? "default" : "outline"}
                  data-testid={"cnc-sheet-"+s.sheetNumber}
                  aria-pressed={idx === safeSheetIdx}
                  onClick={() => setActiveSheetIdx(idx)}
                  className="text-xs rounded-xl"
                >
                  ورق {toFa(s.sheetNumber)} {s.stock?.thicknessMm ? "· " + toFa(s.stock.thicknessMm) + " میلی‌متر" : ""} ({toFa(s.efficiency)}%)
                </Button>
              ))}
            </div>
          )}

          {activeSheet ? (
            <div className="rounded-2xl border border-border/70 bg-slate-950 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>ورق شماره {toFa(activeSheet.sheetNumber)} — {activeSheet.widthMm}×{activeSheet.heightMm} mm</span>
                <span className="font-mono text-emerald-400">{toFa(activeSheet.parts.length)} شکل · راندمان {toFa(activeSheet.efficiency)}%</span>
              </div>
              {activeSheet.stock?.material && <p data-testid="sheet-stock" className="break-words text-xs text-teal-200">
                {activeSheet.stock.material} · ضخامت {activeSheet.stock.thicknessMm ? toFa(activeSheet.stock.thicknessMm) + " میلی‌متر" : "نامشخص"}
              </p>}
              {activeSheet.parts.length > 0 && (
                <div className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs leading-6 text-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {operations.length > 0 ? <label className="flex cursor-pointer items-center gap-2 font-semibold">
                      <input type="checkbox" checked={showOperations} data-testid="toggle-operations"
                        onChange={event => setShowOperations(event.target.checked)} disabled={!operations.length} />
                      نمایش عملیات روی ورق
                    </label> : <span>بازبینی مرزهای بسته</span>}
                    <Button type="button" data-testid="review-dxf" size="sm" variant="outline"
                      className="border-sky-700 bg-sky-950 text-sky-100" onClick={exportReview}
                      disabled={!!skipped.length}>DXF بازبینی ArtCAM</Button>
                  </div>
                  {skipped.length > 0 && (
                    <p role="status" className="text-amber-300">
                      خروجی بازبینی بسته است. جهت، ابعاد یا نوع عملیات این قطعات قابل نمایش نیست: {skipped.join("، ")}
                    </p>
                  )}
                  {operations.some(op => op.drill?.face === 'BACK') &&
                    <p className="text-sky-200">سوراخ‌های پشت از نمای رو دیده می‌شوند. ورق در فایل بازبینی برنگشته است.</p>}
                  {operationGroups.map(({op,count},index) => (
                    <p key={index} className={op.through ? "text-rose-200" : "text-amber-200"}>
                      {op.part} · {op.drill
                        ? <>{toFa(count)} {op.drill.kind === 'hinge' ? 'گازور' : 'سوراخ ریل'} {op.drill.face === 'BACK' ? 'پشت' : 'رو'} · قطر {toFa(op.drill.diameter)}</>
                        : op.external ? "مرز بیرونی" : op.through ? "برش کامل" : "حفره"}
                      {' · '}عمق {toFa(op.depth)} · باقی‌مانده {toFa(op.remaining)} میلی‌متر
                    </p>
                  ))}
                  {activeSheet.exclusionZones.length > 0 && <p className="text-amber-200">لایهٔ EXCLUSION_ZONES محل ممنوعه است. برای آن مسیر برش تعریف نکنید.</p>}
                  <p className="text-slate-300">ArtCAM · <bdi>{activeSheet.widthMm} × {activeSheet.heightMm} mm</bdi> · مبدأ پایین چپ · بدون کادر و نوشته · OP_REVIEW فقط برای بررسی عمق</p>
                </div>
              )}
              <svg viewBox={`0 0 ${activeSheet.widthMm} ${activeSheet.heightMm}`} className="w-full h-auto max-h-[500px] block">
                <rect x="0" y="0" width={activeSheet.widthMm} height={activeSheet.heightMm} fill="#090d16" stroke="#334155" strokeWidth="4" />
                <rect
                  x={activeSheet.edgeClearanceMm}
                  y={activeSheet.edgeClearanceMm}
                  width={activeSheet.widthMm - activeSheet.edgeClearanceMm * 2}
                  height={activeSheet.heightMm - activeSheet.edgeClearanceMm * 2}
                  fill="none"
                  stroke="#334155"
                  strokeWidth="2"
                  strokeDasharray="12 10"
                />
                {activeSheet.exclusionZones.map((z) => (
                  <g key={z.id}>
                    <rect x={z.x} y={z.y} width={z.width} height={z.height} fill="#7f1d1d" fillOpacity="0.65" stroke="#ef4444" strokeWidth="3" strokeDasharray="8 6" />
                    <text x={z.x + z.width / 2} y={z.y + z.height / 2} fill="#fecaca" fontSize="20" textAnchor="middle" dominantBaseline="middle">
                      {z.name || "منطقه ممنوعه"}
                    </text>
                  </g>
                ))}
                {activeSheet.parts.map((p) => {
                  const pts = p.vertices.map((v) => `${v.x},${v.y}`).join(" ");
                  const cx = p.x + p.bboxWidth / 2;
                  const cy = p.y + p.bboxHeight / 2;
                  return (
                    <g key={p.id} data-part-id={p.id} data-source-part-id={p.sourcePartId} data-piece-index={p.pieceIndex}>
                      <polygon points={pts} fill={p.color} fillOpacity="0.82" stroke="#ffffff" strokeWidth="2.5" />
                      {showOperations && operations.filter(op => op.pieceId === p.id).map((op,index) => op.drill ?
                        <circle key={index} data-testid="sheet-operation" cx={op.drill.center.x} cy={op.drill.center.y}
                          r={op.drill.diameter/2} stroke={op.drill.face === 'BACK' ? '#7dd3fc' : '#fde047'}
                          vectorEffect="non-scaling-stroke" strokeWidth={1.5} fill="#020617">
                          <title>{op.part} · {op.drill.face === 'BACK' ? 'پشت' : 'رو'} · عمق {toFa(op.depth)}</title>
                        </circle> : (
                        <polygon key={index} data-testid="sheet-operation"
                          points={op.vertices.map(v => `${v.x},${v.y}`).join(" ")}
                          stroke={op.through ? "#fda4af" : "#fde047"} strokeWidth="2"
                          vectorEffect="non-scaling-stroke" strokeDasharray={op.through ? undefined : "6 3"}
                          fill="#020617" fillOpacity={op.through ? 0.85 : 0.45}>
                          <title>{op.part} · {toFa(op.depth)} میلی‌متر</title>
                        </polygon>
                      ))}
                      <text x={cx} y={cy} fill="#ffffff" fontSize={Math.max(14, Math.min(26, Math.min(p.bboxWidth, p.bboxHeight) / 6))} fontWeight="bold" textAnchor="middle" dominantBaseline="middle">
                        {p.name}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          ) : (
            <Card className="p-8 text-center text-xs text-muted-foreground border-dashed">
              شکلی برای چیدمان وجود ندارد.
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
