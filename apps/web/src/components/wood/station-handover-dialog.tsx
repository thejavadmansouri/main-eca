"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Camera,
  Trash2,
  RefreshCw,
  ArrowLeft,
  UserCheck,
  FileText,
  Boxes,
  HelpCircle,
  ArrowRight,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { processStationHandover, getCuttingList, getWoodOrder, checkOrderMaterialsFeasibility } from "@/lib/api";
import { toFa } from "@/lib/format";
import { useAuthStore } from "@/lib/auth-store";
import { cn } from "@/lib/utils";
import type { ProductionOrderRow, CuttingListItemRow, WorkstationRow } from "@/lib/types";
import { DesignPreview } from "@/components/wood/design-preview";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: ProductionOrderRow | null;
  part?: CuttingListItemRow | null;
  currentStationCode: string;
  nextStationCode?: string | null;
  initialPieceIndex?: number;
  workstations?: WorkstationRow[];
  onSuccess?: () => void;
}

const DEFECT_REASONS = [
  { id: "SAW_CHIP", label: "لب‌پریدگی یا پریدگی دندانه در برش پانل" },
  { id: "DIMENSION_ERROR", label: "مغایرت ابعادی با نقشه (طول/عرض/ضخامت)" },
  { id: "PVC_DEFECT", label: "سوختگی، چسب اضافه یا کنده شدن نوار لبه PVC" },
  { id: "CNC_OFFSET", label: "سوراخ‌کاری جابجا یا عمق اشتباه در CNC" },
  { id: "PAINT_DEFECT", label: "تاول، شرگی، رنگ‌نپریدگی یا گرد روی سطح رنگ" },
  { id: "SCRATCH_WARP", label: "خراشیدگی عمیق روکش یا تابیدگی شدید ورق" },
  { id: "GRAIN_WRONG", label: "اشتباه در جهت رگه یا طرح چوب" },
  { id: "OTHER", label: "سایر عیوب کیفی (شرح در توضیحات)" },
];

export function StationHandoverDialog({
  open,
  onOpenChange,
  order,
  part: providedPart,
  currentStationCode,
  nextStationCode,
  initialPieceIndex = 1,
  workstations = [],
  onSuccess,
}: Props) {
  const { toast } = useToast();
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  const [selectedPartId, setSelectedPartId] = React.useState("");
  const partsQuery = useQuery({
    queryKey: ["cutting-list", order?.id],
    queryFn: () => getCuttingList(order!.id),
    enabled: open && !!order?.id && !providedPart,
  });
  const detailQuery = useQuery({
    queryKey: ["handover-order", order?.id],
    queryFn: () => getWoodOrder(order!.id),
    enabled: open && !!order?.id,
  });
  const part = providedPart || partsQuery.data?.find((item) => item.id === selectedPartId);
  const route: string[] = detailQuery.data?.customRoute || order?.customRoute || [];
  const aliases: Record<string, string> = { CUTTING: "SAW", EDGE_BANDING: "EDGE", ASSEMBLY: "ASSM", QC_PACKING: "QC_PACK", INSTALLED: "INST", FINISHING: "PAINT" };
  const normalize = (code: string) => aliases[code] || code;
  const currentIndex = route.findIndex((code) => normalize(code) === normalize(currentStationCode));
  const stock = useQuery({
    queryKey: ["order-feasibility", order?.id],
    queryFn: () => checkOrderMaterialsFeasibility(order!.id),
    enabled: open && !!order && normalize(currentStationCode) === "SAW",
  });
  const material = part?.materialType.trim();
  const matches = material ? stock.data?.materials.filter(row => row.materialName.trim() === material) : [];
  const cutMaterial = matches?.length === 1 ? matches[0] : undefined;
  const suggestedNext = nextStationCode || (currentIndex >= 0 ? route[currentIndex + 1] : undefined);

  const [status, setStatus] = React.useState<"ACCEPTED" | "DEFECT_REPORTED" | "REWORK">("ACCEPTED");
  const [targetNextStation, setTargetNextStation] = React.useState<string>("");
  const [defectReason, setDefectReason] = React.useState<string>(DEFECT_REASONS[0].id);
  const [defectNotes, setDefectNotes] = React.useState("");
  const [photoUrl, setPhotoUrl] = React.useState<string>("");
  const [selectedPieces, setSelectedPieces] = React.useState<number[]>([1]);

  async function printPieces() {
    if (!part || !order || !selectedPieces.length) return;
    const page = window.open("", "_blank");
    if (!page) return toast({ title: "برای چاپ، باز شدن پنجرهٔ چاپ را مجاز کنید." });
    page.opener = null;
    try {
      const qr = await import("qrcode");
      const doc = page.document;
      doc.title = "لیبل برش " + order.code;
      doc.documentElement.dir = "rtl";
      const style = doc.createElement("style");
      style.textContent = "@page{size:50mm 50mm;margin:0}*{box-sizing:border-box}body{margin:0;font:10pt Tahoma,sans-serif}section{width:50mm;height:50mm;padding:2mm;display:grid;align-content:center;justify-items:center;break-inside:avoid;text-align:center}section+section{break-before:page}img{width:23mm;height:23mm}small{direction:ltr;overflow-wrap:anywhere}";
      doc.head.append(style);
      for (const index of selectedPieces) {
        const barcode = part.barcode + "-" + index;
        const label = doc.createElement("section");
        const image = doc.createElement("img");
        image.src = await qr.toDataURL(barcode);
        await image.decode();
        label.append(image);
        for (const line of [part.partName + " · " + toFa(index), part.lengthMm + " × " + part.widthMm + " mm", order.code, barcode]) {
          const text = doc.createElement("small");
          text.textContent = line;
          label.append(text);
        }
        doc.body.append(label);
      }
      page.focus();
      page.print();
    } catch {
      page.close();
      toast({title: "آماده‌سازی لیبل ناموفق بود", variant: "destructive"});
    }
  }

  React.useEffect(() => {
    if (open) {
      setStatus("ACCEPTED");
      setTargetNextStation(suggestedNext || "");
      setSelectedPartId("");
      setDefectReason(DEFECT_REASONS[0].id);
      setDefectNotes("");
      setPhotoUrl("");
      setSelectedPieces([initialPieceIndex]);
    }
  }, [open, suggestedNext, order?.id, initialPieceIndex]);

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) setPhotoUrl(result);
    };
    reader.readAsDataURL(file);
  };

  const handoverMutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error("سفارش مشخص نشده است.");
      if (!part) throw new Error("قطعهٔ واقعی سفارش را انتخاب کنید.");
      if (status === "ACCEPTED" && !targetNextStation && !suggestedNext) throw new Error("این آخرین ایستگاه مسیر است؛ تحویل نهایی را از پرونده ثبت کنید.");

      const toStation =
        status === "ACCEPTED"
          ? targetNextStation || suggestedNext!
          : currentStationCode; // اگر نقص گزارش شود در همین مرحله باقی می‌ماند یا به مرحله قبل جهت ری‌ورک ارجاع می‌شود

      const initialSelected = [...selectedPieces];
      const errors: { index: number; error: string }[] = [];
      let successCount = 0;

      for (const pieceIndex of initialSelected) {
        try {
          await processStationHandover({
            productionOrderId: order.id,
            partId: part?.id,
            pieceIndex,
            disposition: status === "ACCEPTED" ? "REWORK_ACCEPTED" : "REWORK_IN_PROGRESS",
            fromStationCode: currentStationCode,
            toStationCode: toStation,
            operatorName: user?.fullName || user?.username || "اپراتور ایستگاه",
            status,
            defectReason: status !== "ACCEPTED" ? defectReason : undefined,
            defectNotes: defectNotes.trim() || undefined,
            photoUrl: photoUrl || undefined,
          });
          successCount++;
          setSelectedPieces((remaining) => remaining.filter((index) => index !== pieceIndex));
        } catch (err: any) {
          const errMsg = err?.response?.data?.message || err?.message || `خطا در تحویل قطعه ${pieceIndex}`;
          errors.push({ index: pieceIndex, error: errMsg });
        }
      }

      if (successCount === 0 && errors.length > 0) {
        throw new Error(errors[0].error);
      }

      return { successCount, errors };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["cutting-list"] });
      queryClient.invalidateQueries({ queryKey: ["station-queue"] });

      if (data?.errors && data.errors.length > 0) {
        toast({
          title: `تحویل جزئی (${toFa(data.successCount)} موفق، ${toFa(data.errors.length)} با خطا)`,
          description: `قطعات با خطا در لیست باقی ماندند: ${data.errors.map((e) => `قطعه ${toFa(e.index)}: ${e.error}`).join("؛ ")}`,
          variant: "destructive",
        });
        onSuccess?.();
        return;
      }

      if (status === "ACCEPTED") {
        toast({
          title: "تأیید کیفی و تحویل موفق",
          description: `سفارش/قطعه (${toFa(data?.successCount || 1)} قطعه) با سلامت کامل به مرحله بعدی تحویل گردید.`,
        });
      } else {
        toast({
          title: "گزارش نقص کیفی ثبت شد",
          description: "اطلاعیه نقص در پرونده ثبت و به واحد مدیریت ارسال گردید.",
          variant: "destructive",
        });
      }

      onSuccess?.();
      onOpenChange(false);
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت فرآیند تحویل",
        description: err?.message || "امکان ثبت اطلاعات وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!handoverMutation.isPending) onOpenChange(value); }}>
      <DialogContent className="w-[92vw] max-w-3xl max-h-[90vh] flex flex-col p-0 overflow-hidden border border-border shadow-2xl">
        <DialogHeader className="p-4 sm:p-5 border-b border-border bg-card/95 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="gap-2 font-bold text-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
              <div className="h-6 w-px bg-border hidden sm:block" />
              <div className="flex items-center gap-2">
                <div
                  className={cn(
                    "size-8 rounded-lg flex items-center justify-center",
                    status === "ACCEPTED" ? "bg-emerald-600/10 text-emerald-600" : "bg-destructive/10 text-destructive"
                  )}
                >
                  {status === "ACCEPTED" ? <ShieldCheck className="size-4" /> : <ShieldAlert className="size-4" />}
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    گیت کنترل کیفیت و تحویل قطعه به ایستگاه بعدی
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    ایستگاه مبدا: <strong className="text-foreground">{currentStationCode}</strong> | سفارش:{" "}
                    <strong className="text-foreground font-mono">{order?.code}</strong>
                  </DialogDescription>
                </div>
              </div>
            </div>
            {part && (
              <Badge variant="outline" className="text-xs font-mono">
                {part.partName}
              </Badge>
            )}
          </div>
        </DialogHeader>

        <fieldset disabled={handoverMutation.isPending} className="p-4 space-y-4">
          {/* مشخصات قطعه / سفارش */}
          <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">کارفرما و پروژه:</span>
              <span className="font-bold text-foreground">{order?.customerName || "عمومی"} - {order?.projectTitle}</span>
            </div>
            {part && (
              <div className="flex items-center justify-between pt-1 border-t border-border/50">
                <span className="text-muted-foreground">ابعاد قطعه:</span>
                <span className="font-bold text-foreground font-mono">
                  {part.lengthMm} × {part.widthMm} × {part.thicknessMm} mm
                </span>
              </div>
            )}
            {part && part.designSnapshot ? (
              <div className="space-y-2 pt-2 border-t border-border/50">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-muted-foreground">طرح و نسخه:</span>
                  <span className="flex flex-wrap items-center gap-1">
                    <strong className="text-foreground">{part.designSnapshot.nameFa || "طرح کاردو"}</strong>
                    <Badge variant="outline" className="font-mono text-[10px] h-5 px-1">
                      {part.designSnapshot.templateCode} · v{part.designSnapshot.templateVersion}
                    </Badge>
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">وجه کار:</span>
                  <strong className="text-foreground">
                    {part.designSnapshot.workFace === "FRONT"
                      ? "وجه رو"
                      : part.designSnapshot.workFace === "BACK"
                        ? "وجه پشت"
                        : "لبه"}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">وضعیت ساخت:</span>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-[10px] h-5 px-1.5",
                      part.designSnapshot.readiness?.production === "PRODUCTION_READY"
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700"
                        : "border-amber-500/40 bg-amber-500/10 text-amber-700",
                    )}
                  >
                    {part.designSnapshot.readiness?.production === "PRODUCTION_READY"
                      ? "آمادهٔ تولید"
                      : "آمادهٔ طراحی (CNC قفل)"}
                  </Badge>
                </div>
                {part.designSnapshot.geometry?.primitives ? (
                  <div className="mx-auto w-36 rounded border bg-background p-1">
                    <DesignPreview geometry={part.designSnapshot.geometry} showDimensions={false} ariaLabel={part.partName} fill={part.designSnapshot.material?.displayColor} />
                  </div>
                ) : null}
                {Array.isArray(part.designSnapshot.cncOps) && part.designSnapshot.cncOps.length ? (
                  <div className="rounded border bg-background/80 p-2">
                    <p className="mb-1 font-bold text-foreground">عملیات CNC تأییدشده</p>
                    <ul className="space-y-1">
                      {part.designSnapshot.cncOps.map((op: any) => (
                        <li key={op.id} className="flex items-center justify-between gap-2">
                          <span>{op.label}</span>
                          <span className="font-mono text-[10px]">
                            {op.depthMm != null ? `${toFa(op.depthMm)} mm` : "عمق تأیید نشده"} · {op.toolFamily || "ابزار نامشخص"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="rounded border border-emerald-500/30 bg-emerald-500/10 p-1.5 text-emerald-800">این قطعه عملیات CNC ندارد.</p>
                )}
                {part.designSnapshot.route?.steps?.length ? (
                  <p className="text-[10px] text-muted-foreground">
                    مسیر: {part.designSnapshot.route.steps.map((s: any) => s.title).join(" ← ")}
                  </p>
                ) : null}
              </div>
            ) : null}
            <div className="flex items-center justify-between pt-1 border-t border-border/50">
              <span className="text-muted-foreground">اپراتور تاییدکننده:</span>
              <span className="font-bold text-emerald-600 flex items-center gap-1">
                <UserCheck className="size-3" />
                {user?.fullName || user?.username || "اپراتور کارگاه"}
              </span>
            </div>

            {normalize(currentStationCode) === "SAW" && <div aria-live="polite" className="space-y-1 rounded border p-2">
              <strong>وضعیت مواد برش</strong>
              <p>{stock.isError ? "استعلام ناموفق بود" : !stock.data ? "در حال استعلام…" : stock.data.feasibilityStatus === "READY_FOR_PRODUCTION" ? "مواد فرمول برای سفارش موجود است" : cutMaterial ? (cutMaterial.shortageQty ? "کسری مادهٔ این ردیف: " + toFa(cutMaterial.shortageQty) + " " + cutMaterial.unit : "مادهٔ این ردیف موجود است") : "آمادگی این قطعه تأیید نشده؛ جنس قطعه را با اقلام فرمول تطبیق دهید."}</p>
              {stock.data?.materials.filter(row => row.shortageQty > 0).map(row => <p key={row.materialName}>{row.materialName} · کسری {toFa(row.shortageQty)} {row.unit}</p>)}
            </div>}
            {/* کنترل و انتخاب قطعه در ردیف‌های با تعداد بیش از ۱ */}
            {!providedPart && (
              <div className="space-y-2">
                <Label htmlFor="handover-part">قطعهٔ سفارش (موجود در ایستگاه {currentStationCode})</Label>
                <select
                  id="handover-part"
                  value={selectedPartId}
                  onChange={(event) => {
                    setSelectedPartId(event.target.value);
                    setSelectedPieces([1]);
                  }}
                  className="w-full rounded-lg border bg-background p-2 text-sm"
                >
                  <option value="">قطعه را انتخاب کنید</option>
                  {(partsQuery.data || [])
                    .filter((item) => {
                      const curSt = normalize(currentStationCode);
                      if (Array.isArray(item.pieceStatuses) && item.pieceStatuses.length > 0) {
                        return (item.pieceStatuses as any[]).some(
                          (p) => normalize(p.currentStationCode || item.currentStationCode || "SAW") === curSt
                        );
                      }
                      return normalize(item.currentStationCode || "SAW") === curSt;
                    })
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.partName} — {item.barcode}
                      </option>
                    ))}
                </select>
                {partsQuery.isError && (
                  <p role="alert">
                    دریافت قطعات ناموفق بود.{" "}
                    <button type="button" onClick={() => partsQuery.refetch()}>
                      تلاش دوباره
                    </button>
                  </p>
                )}
                {partsQuery.isSuccess && !partsQuery.data.length && (
                  <p className="text-sm text-muted-foreground">ابتدا لیست قطعات این سفارش را در کارگاه ثبت کنید.</p>
                )}
              </div>
            )}
            {part && (part.quantity || 1) > 1 && (
              <div className="pt-2 border-t border-border/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground font-semibold">انتخاب قطعه جهت کنترل کیفی و تحویل:</span>
                  <Badge variant="outline" className="text-[10px] font-mono">
                    {toFa(selectedPieces.length)} انتخاب از {toFa(part.quantity)}
                  </Badge>
                </div>
                <label className="flex gap-2"><input type="checkbox" checked={selectedPieces.length === part.quantity} onChange={(e) => setSelectedPieces(e.target.checked ? Array.from({length: part.quantity}, (_, i) => i + 1) : [])} /> انتخاب همهٔ قطعات این ردیف</label>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from({ length: part.quantity }, (_, i) => i + 1).map((idx) => {
                    const pieceInfo = Array.isArray(part.pieceStatuses)
                      ? (part.pieceStatuses as any[]).find((p) => p.index === idx)
                      : null;
                    const isDefective = pieceInfo?.status === "DEFECT_REPORTED" || pieceInfo?.status === "REWORK";
                    const isPieceAccepted = pieceInfo?.status === "ACCEPTED";

                    return (
                      <label
                        key={idx}
                        className={cn(
                          "px-3 py-1 rounded-md text-xs font-bold border transition-all flex items-center gap-1.5",
                          selectedPieces.includes(idx)
                            ? "bg-primary text-primary-foreground border-primary shadow-xs"
                            : "bg-background text-foreground border-border hover:bg-muted"
                        )}
                      >
                        <input type="checkbox" checked={selectedPieces.includes(idx)} onChange={(e) => setSelectedPieces(e.target.checked ? [...selectedPieces, idx] : selectedPieces.filter((i) => i !== idx))} />
                        <span>قطعهٔ {toFa(idx)}</span>
                        {isDefective && (
                          <span className="size-2 rounded-full bg-destructive animate-pulse" title="نقص کیفی گزارش‌شده" />
                        )}
                        {isPieceAccepted && (
                          <span className="size-2 rounded-full bg-emerald-500" title="تایید سلامت" />
                        )}
                      </label>
                    );
                  })}
                </div>
                {Array.isArray(part.pieceStatuses) && part.pieceStatuses.length > 0 && (
                  <div className="text-[11px] bg-background/80 p-2 rounded border border-dashed space-y-1">
                    {(part.pieceStatuses as any[]).map((p) => (
                      <div key={p.index} className="flex items-center justify-between">
                        <span className="font-mono">قطعهٔ {toFa(p.index)}:</span>
                        <span className={cn(
                          "font-bold",
                          p.status === "DEFECT_REPORTED" ? "text-destructive" : p.status === "ACCEPTED" ? "text-emerald-600" : "text-muted-foreground"
                        )}>
                          {p.status === "DEFECT_REPORTED"
                            ? `نقص کیفی (${p.defectReason || "خرابی"}) در ایستگاه ${p.currentStationCode}`
                            : p.status === "ACCEPTED"
                            ? `تایید سلامت در ایستگاه ${p.currentStationCode}`
                            : "در انتظار بازرسی"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* انتخاب وضعیت پذیرش یا گزارش نقص */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setStatus("ACCEPTED")}
              className={cn(
                "p-3 rounded-lg border-2 text-right transition-all flex flex-col justify-between gap-2",
                status === "ACCEPTED"
                  ? "border-emerald-600 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200 shadow-xs"
                  : "border-border bg-card hover:bg-muted/30 text-muted-foreground"
              )}
            >
              <div className="flex items-center justify-between">
                <CheckCircle2 className={cn("size-5", status === "ACCEPTED" ? "text-emerald-600" : "text-muted-foreground")} />
                <Badge variant="secondary" className="text-[9px] bg-emerald-600/15 text-emerald-700">
                  تایید سلامت
                </Badge>
              </div>
              <div>
                <p className="text-xs font-bold text-foreground">تأیید کامل و ارسال به مرحله بعد</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  قطعه فاقد لب‌پریدگی یا نقص ابعادی است و تحویل گرفته شد.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatus("DEFECT_REPORTED")}
              className={cn(
                "p-3 rounded-lg border-2 text-right transition-all flex flex-col justify-between gap-2",
                status !== "ACCEPTED"
                  ? "border-destructive bg-destructive/10 text-destructive-foreground shadow-xs"
                  : "border-border bg-card hover:bg-muted/30 text-muted-foreground"
              )}
            >
              <div className="flex items-center justify-between">
                <AlertTriangle className={cn("size-5", status !== "ACCEPTED" ? "text-destructive" : "text-muted-foreground")} />
                <Badge variant="secondary" className="text-[9px] bg-destructive/15 text-destructive">
                  گزارش خرابی
                </Badge>
              </div>
              <div>
                <p className="text-xs font-bold text-foreground">ثبت خرابی / نقص مرحله قبل</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  قطعه ایراد دارد و مسئولیت به اپراتور مرحله قبل ارجاع می‌شود.
                </p>
              </div>
            </button>
          </div>

          {status === "ACCEPTED" ? (
            /* فرم تایید و تعیین ایستگاه بعدی */
            <div className="space-y-3 p-3 rounded-lg bg-emerald-500/5 border border-emerald-500/20">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">ایستگاه مقصد جهت تحویل کار:</Label>
                <Select value={targetNextStation} onValueChange={setTargetNextStation}>
                  <SelectTrigger className="text-xs">
                    <SelectValue placeholder="ایستگاه بعدی..." />
                  </SelectTrigger>
                  <SelectContent>
                    {workstations
                      .filter((w) => route.some((code) => normalize(code) === normalize(w.code)) && normalize(w.code) !== normalize(currentStationCode))
                      .map((w) => (
                        <SelectItem key={w.id} value={w.code}>
                          {w.name} ({w.code}) - اپراتور: {w.assignedUserName || "عمومی"}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">یادداشت تکنسین (اختیاری):</Label>
                <Input
                  placeholder="مثال: قطعات سالم و بدون خط تحویل ایستگاه بعدی شد."
                  value={defectNotes}
                  onChange={(e) => setDefectNotes(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>
          ) : (
            /* فرم گزارش نقص و خرابی */
            <div className="space-y-3 p-3 rounded-lg bg-destructive/5 border border-destructive/20 animate-in fade-in-50 duration-200">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-destructive">علت اصلی خرابی قطعه:</Label>
                <Select value={defectReason} onValueChange={setDefectReason}>
                  <SelectTrigger className="text-xs border-destructive/40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DEFECT_REASONS.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">توضیحات تکمیلی نقص و میزان خسارت:</Label>
                <Textarea
                  placeholder="دقیقاً شرح دهید چه نقصی مشاهده شده و آیا قطعه قابل اصلاح است یا باید مجدداً برش بخورد..."
                  value={defectNotes}
                  onChange={(e) => setDefectNotes(e.target.value)}
                  className="text-xs min-h-[60px]"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold flex items-center justify-between">
                  <span>پیوست عکس مستندسازی نقص:</span>
                  {photoUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setPhotoUrl("")}
                      className="text-destructive h-5 text-[10px] gap-1 p-0"
                    >
                      <Trash2 className="size-3" /> حذف عکس
                    </Button>
                  )}
                </Label>
                {photoUrl ? (
                  <div className="relative rounded-md overflow-hidden border border-border h-28 bg-black/5 flex items-center justify-center">
                    <img src={photoUrl} alt="Defect Proof" className="max-h-full object-contain" />
                  </div>
                ) : (
                  <label className="border-2 border-dashed border-border hover:border-destructive rounded-lg p-3 flex flex-col items-center justify-center cursor-pointer transition-colors bg-card">
                    <Camera className="size-5 text-muted-foreground mb-1" />
                    <span className="text-xs text-muted-foreground font-medium">عکس‌برداری از قطعه معیوب با دوربین / انتخاب فایل</span>
                    <input type="file" accept="image/*" capture="environment" onChange={handlePhotoUpload} className="hidden" />
                  </label>
                )}
              </div>
            </div>
          )}
        </fieldset>

        <DialogFooter className="p-3 border-t border-border bg-muted/20 flex items-center justify-between sm:justify-between shrink-0">
          {part && normalize(currentStationCode) === "SAW" && <Button size="sm" variant="outline" disabled={!selectedPieces.length || handoverMutation.isPending} onClick={printPieces}>چاپ لیبل برش</Button>}
          <Button disabled={handoverMutation.isPending} variant="outline" size="sm" onClick={() => onOpenChange(false)} className="gap-2 text-xs font-bold h-8">
            <ArrowRight className="size-4" />
            بازگشت
          </Button>
          <Button
            size="sm"
            disabled={handoverMutation.isPending || !part || !selectedPieces.length}
            onClick={() => handoverMutation.mutate()}
            className={cn(
              "text-xs h-8 shadow-xs gap-1.5",
              status === "ACCEPTED"
                ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                : "bg-destructive hover:bg-destructive/90 text-destructive-foreground"
            )}
          >
            {handoverMutation.isPending && <RefreshCw className="size-3.5 animate-spin" />}
            {status === "ACCEPTED" ? "تایید نهایی و انتقال به مرحله بعد" : "ثبت رسمی گزارش خرابی در پرونده"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
