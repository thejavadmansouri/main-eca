"use client";

import * as React from "react";
import {
  FileText,
  Boxes,
  Scissors,
  Layers,
  Wrench,
  Sparkles,
  Printer,
  CheckCircle2,
  Package,
  Layers3,
  Calendar,
  User,
  ShieldCheck,
  Flame,
  Palette,
  Crosshair,
  CornerUpRight,
  Truck,
  ArrowRight,
  FileSpreadsheet,
} from "lucide-react";
import { toast } from "sonner";
import { exportStructuredExcel, printElementAsPdf } from "@/lib/document-export";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toFa } from "@/lib/format";
import { edgeBandValue } from "@/lib/design-library/imported";
import { buildDoorSpecDisplay, extractDoorPartMetadata } from "@/lib/door-spec-metadata";
import { OrderWorkshopPdfButtons } from "@/components/wood/order-workshop-pdf-buttons";

interface MasterProductionDossierModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: any;
  cuttingItems: any[];
  nestingResult?: any;
}

export function MasterProductionDossierModal({
  open,
  onOpenChange,
  order,
  cuttingItems = [],
  nestingResult,
}: MasterProductionDossierModalProps) {
  if (!order) return null;

  // ۱. خوشه‌بندی هوشمند قطعات سفارش (Clustering)
  const clusters = React.useMemo(() => {
    const edgeCluster: any[] = [];
    const cncCluster: any[] = [];
    const drillCluster: any[] = [];
    const miterCluster: any[] = [];
    const finishCluster: any[] = []; // سنباده، رنگ، وکیوم
    const backCluster: any[] = []; // فیبر پشت‌بند
    const rawCluster: any[] = []; // قطعات ساده بدون نوار

    cuttingItems.forEach((part: any, idx: number) => {
      const doorMeta = extractDoorPartMetadata(part, part?.designSnapshot);
      const doorSpec = buildDoorSpecDisplay(doorMeta);
      const p = {
        id: part.id || `p-${idx + 1}`,
        name: part.partName || `قطعه ${idx + 1}`,
        lengthMm: part.lengthMm,
        widthMm: part.widthMm,
        thicknessMm: part.thicknessMm || 16,
        quantity: part.quantity || 1,
        material: part.materialType || "MDF",
        barcode: part.barcode || `P-${idx + 1}`,
        doorMeta,
        doorSpec,
        hasPvc: Boolean(
          edgeBandValue(part.edgeL1) ||
          edgeBandValue(part.edgeL2) ||
          edgeBandValue(part.edgeW1) ||
          edgeBandValue(part.edgeW2)
        ),
        isCnc: Boolean(part.isCnc || part.partName?.includes("درب") || part.partName?.includes("CNC")),
        isBack: Boolean(part.partName?.includes("فیبر") || part.thicknessMm <= 4),
        isMiter: Boolean((doorMeta.miter && doorMeta.miter !== "none") || part.hasMiter45),
      };

      if (p.isBack) {
        backCluster.push(p);
      } else if (p.isCnc) {
        cncCluster.push(p);
        finishCluster.push(p);
      } else if (p.isMiter) {
        miterCluster.push(p);
      } else if (p.hasPvc) {
        edgeCluster.push(p);
        drillCluster.push(p);
      } else {
        rawCluster.push(p);
      }
    });

    const totalQty = cuttingItems.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0);

    return {
      totalQty,
      edgeCluster,
      cncCluster,
      drillCluster,
      miterCluster,
      finishCluster,
      backCluster,
      rawCluster,
    };
  }, [cuttingItems]);

  // ۲. محاسبه لیست تجمیعی یراق‌آلات بر اساس اقلام برش و دیتای سفارش
  const hardwareList = React.useMemo(() => {
    const list: Array<{ name: string; type: string; qty: number; unit: string; notes: string }> = [];

    // استخراج لولا بر اساس درب‌ها و تعداد واقعی گازور
    const totalHinges = cuttingItems
      .filter((p) => p.partName?.includes("درب") || p.isDoor)
      .reduce((sum, p) => {
        const qty = Number(p.quantity) || 1;
        const meta = extractDoorPartMetadata(p, p?.designSnapshot);
        if (meta.hingeSide === "none") return sum;
        const perDoor = Number(meta.hingeCount) > 0 ? Number(meta.hingeCount) : 2;
        return sum + perDoor * qty;
      }, 0);

    if (totalHinges > 0) {
      list.push({
        name: "لولای گازور آرام‌بند کلیپسی",
        type: "HINGE",
        qty: totalHinges,
        unit: "عدد",
        notes: "محاسبه‌شده بر اساس تعداد و مشخصات گازور درب‌ها",
      });
    }

    // استخراج ریل کشو بر اساس دیواره/پیشانی کشو
    const drawerCount = Math.ceil(
      cuttingItems
        .filter((p) => p.partName?.includes("کشو"))
        .reduce((sum, p) => sum + (Number(p.quantity) || 1), 0) / 4
    );

    if (drawerCount > 0) {
      list.push({
        name: "ریل ساچمه‌ای سه زمانه آرام‌بند ۴۵cm",
        type: "SLIDE",
        qty: drawerCount,
        unit: "دست",
        notes: "شامل یک جفت ریل چپ و راست آرام‌بند",
      });
    }

    // اتصالات پیچ و الیت (برآورد سرانگشتی بر اساس تعداد قطعات بدنه)
    const bodyPartsCount = clusters.edgeCluster.reduce((sum, p) => sum + p.quantity, 0);
    if (bodyPartsCount > 0) {
      list.push({
        name: "پیچ خودکار MDF (طول ۴ سانت)",
        type: "SCREW",
        qty: bodyPartsCount * 6,
        unit: "عدد",
        notes: "مونتاژ اسکلت و بدنه اصلی یونیت‌ها",
      });
      list.push({
        name: "پایه کابینت قابل تنظیم ۱۰cm",
        type: "LEG",
        qty: Math.max(4, Math.ceil(bodyPartsCount / 5) * 4),
        unit: "عدد",
        notes: "پایه‌های مشکی پلاستیکی به همراه کلیپس پاخور",
      });
      list.push({
        name: "خار طبقه فلزی (نگه‌دارنده طبقات متحرک)",
        type: "SHELF_PIN",
        qty: 16,
        unit: "عدد",
        notes: "نصب در سوراخ‌های ۵ میلی‌متری بدنه",
      });
    }

    // بررسی اگر در دیتای اولیه سفارش قیمت یا اقلام یراق ثبت شده بود
    const initialPriceLines = order.initialMaterials?.priceLines || [];
    initialPriceLines.forEach((pl: any) => {
      if (pl.name?.includes("یراق") || pl.name?.includes("لولا") || pl.name?.includes("ریل")) {
        const existing = list.find((h) => h.name === pl.name);
        if (!existing) {
          list.push({
            name: pl.name,
            type: "EXTRA",
            qty: pl.quantity || 1,
            unit: pl.unit || "عدد",
            notes: pl.dimensions || "ثبت‌شده در فاکتور اولیه",
          });
        }
      }
    });

    return list;
  }, [cuttingItems, clusters, order]);

  const dossierPrintRef = React.useRef<HTMLDivElement>(null);

  const handleExportDossierExcel = async () => {
    try {
      await exportStructuredExcel({
        filename: `شناسنامه-ساخت-${order?.code || "order"}`,
        sheetName: "شناسنامه ساخت",
        title: `شناسنامه ساخت و روتینگ ${order?.code || ""}`,
        subtitle: `پروژه: ${order?.projectTitle || order?.code || "—"} | مشتری: ${order?.customerName || "عمومی"}`,
        columns: [
          { header: "ردیف", key: "row", width: 8 },
          { header: "نام قطعه / متریال", key: "name", width: 30 },
          { header: "متریال / جنس", key: "material", width: 22 },
          { header: "مدل درب", key: "doorModel", width: 14 },
          { header: "رنگ RAL", key: "ral", width: 18 },
          { header: "پوشش", key: "finish", width: 16 },
          { header: "گازور", key: "hinge", width: 16 },
          { header: "آپشن‌ها و توضیحات", key: "options", width: 28 },
          { header: "طول (mm)", key: "lengthMm", width: 12 },
          { header: "عرض (mm)", key: "widthMm", width: 12 },
          { header: "ضخامت (mm)", key: "thicknessMm", width: 12 },
          { header: "تعداد", key: "quantity", width: 10 },
          { header: "بارکد", key: "barcode", width: 18 },
        ],
        rows: (cuttingItems || []).map((item: any, idx: number) => {
          const doorMeta = extractDoorPartMetadata(item, item?.designSnapshot);
          const doorSpec = buildDoorSpecDisplay(doorMeta);
          return {
            row: idx + 1,
            name: item.partName || item.name || "قطعه",
            material: item.materialType || item.material || "—",
            doorModel: doorSpec.modelBadge || "—",
            ral: doorSpec.ralBadge || "—",
            finish: doorSpec.finishBadge || "—",
            hinge: doorSpec.hingeBadge || "—",
            options:
              [...doorSpec.optionBadges, item.notes].filter(Boolean).join(" · ") || "—",
            lengthMm: item.lengthMm || "—",
            widthMm: item.widthMm || "—",
            thicknessMm: item.thicknessMm || "—",
            quantity: item.quantity || 1,
            barcode: item.barcode || "—",
          };
        }),
        summaryRows: [
          ["تعداد کل قطعات فیزیکی", clusters.totalQty],
          ["تعداد یراق‌آلات", hardwareList.length],
        ],
      });
      toast.success("فایل اکسل شناسنامه ساخت دانلود شد");
    } catch {
      toast.error("خطا در ساخت فایل اکسل شناسنامه");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] max-w-4xl max-h-[92dvh] flex flex-col bg-card border-border/80 p-0 overflow-hidden text-foreground font-sans select-none" dir="rtl">
        <DialogHeader className="shrink-0 space-y-1.5 px-6 py-4 pe-12 border-b border-border/60 no-print">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="size-10 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                <FileText className="size-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-black flex items-center gap-2">
                  <span>شناسنامه جامع ساخت و روتینگ خوشه‌ای Kardo AI</span>
                  <Badge variant="outline" className="font-mono text-xs border-primary/30 text-primary">
                    {order.code}
                  </Badge>
                  <span className="rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                    موتور Kardo AI
                  </span>
                </DialogTitle>
                <div className="text-xs text-muted-foreground mt-0.5">
                  پروژه: <strong className="text-foreground">{order.projectTitle || order.code}</strong> • مشتری: <strong className="text-foreground">{order.customerName || "عمومی"}</strong>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {order?.id && (
                <OrderWorkshopPdfButtons
                  orderId={order.id}
                  orderCode={order.code}
                  variant="light"
                  size="sm"
                />
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleExportDossierExcel()}
                className="text-xs font-bold rounded-xl gap-1.5 border-emerald-600/30 text-emerald-700 hover:bg-emerald-500/10"
              >
                <FileSpreadsheet className="size-3.5" />
                <span>خروجی اکسل</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  void printElementAsPdf(dossierPrintRef.current, {
                    title: `شناسنامه-ساخت-${order.code}`,
                    pageSize: "A4",
                  })
                }
                className="text-xs font-bold rounded-xl gap-1.5"
              >
                <Printer className="size-3.5" />
                <span>چاپ / PDF شناسنامه ساخت</span>
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto p-6">
        <div ref={dossierPrintRef} className="printable-doc space-y-6">
          {/* ۱. کارت خلاصه متریال و ورق‌ها (انبار و برش) */}
          <Card className="p-4 rounded-2xl border border-border/70 bg-muted/20 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Scissors className="size-4 text-emerald-500" />
                <span>برآورد ورق و متریال اولیه (خروجی انبار و ایستگاه برش)</span>
              </span>
              <span>کل قطعات فیزیکی: <strong className="text-foreground font-mono">{toFa(clusters.totalQty)} قطعه</strong></span>
            </div>

            {nestingResult?.groups ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {nestingResult.groups.map((group: any, idx: number) => (
                  <div key={idx} className="p-3 rounded-xl bg-card border border-border/60 space-y-1 text-xs">
                    <div className="font-bold flex items-center justify-between">
                      <span className="truncate max-w-[150px]">{group.materialName}</span>
                      <Badge className="bg-primary text-primary-foreground font-mono text-[10px]">
                        {toFa(group.totalSheetsCount)} ورق
                      </Badge>
                    </div>
                    <div className="text-muted-foreground font-mono text-[11px] flex items-center justify-between">
                      <span>قطعات: {toFa(group.totalPartsCount)}</span>
                      <span className="text-emerald-500">راندمان: {toFa(group.averageEfficiency)}%</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-muted-foreground">ورق‌ها بر اساس الگوریتم برش بارگذاری می‌شوند.</div>
            )}
          </Card>

          {/* ۲. تفکیک خوشه‌ای قطعات در ایستگاه‌های کارگاهی (Cluster Matrix) */}
          <div className="space-y-3">
            <div className="text-xs font-black text-foreground flex items-center gap-2">
              <Layers className="size-4 text-primary" />
              <span>تفکیک خوشه‌ای قطعات خط تولید (Clustered Routing)</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {/* خوشه ۱: قطعات بدنه و نوار PVC */}
              <Card className="p-3.5 rounded-2xl border border-blue-500/30 bg-blue-500/5 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-blue-700 dark:text-blue-300">
                  <span className="flex items-center gap-1.5">
                    <Layers className="size-4 text-blue-500" />
                    <span>خوشه ۱: بدنه یونیت و نوار لبه (PVC)</span>
                  </span>
                  <Badge className="bg-blue-600 text-white font-mono text-[10px]">
                    {toFa(clusters.edgeCluster.reduce((s, p) => s + p.quantity, 0))} قطعه
                  </Badge>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  مسیر خط: <strong>برشکاری (SAW)</strong> ← <strong>نوار لبه PVC (EDGE)</strong> ← <strong>الیت (DRILL)</strong> ← <strong>مونتاژ</strong>
                </div>
                <div className="max-h-28 overflow-y-auto space-y-1 text-xs pr-1">
                  {clusters.edgeCluster.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 text-[11px] py-0.5 border-b border-border/40">
                      <div className="min-w-0">
                        <div className="truncate max-w-[180px]">{p.name} ({toFa(p.quantity)}×)</div>
                        {p.doorSpec?.summaryLine && (
                          <div className="truncate text-[10px] text-muted-foreground">{p.doorSpec.summaryLine}</div>
                        )}
                      </div>
                      <span className="font-mono text-muted-foreground dir-ltr shrink-0">{p.widthMm}×{p.lengthMm}</span>
                    </div>
                  ))}
                </div>
              </Card>

              {/* خوشه ۲: درب‌ها و قطعات CNC و وکیوم/رنگ */}
              <Card className="p-3.5 rounded-2xl border border-purple-500/30 bg-purple-500/5 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-purple-700 dark:text-purple-300">
                  <span className="flex items-center gap-1.5">
                    <Wrench className="size-4 text-purple-500" />
                    <span>خوشه ۲: ماشین‌کاری CNC، سنباده و رنگ/وکیوم</span>
                  </span>
                  <Badge className="bg-purple-600 text-white font-mono text-[10px]">
                    {toFa(clusters.cncCluster.reduce((s, p) => s + p.quantity, 0))} قطعه
                  </Badge>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  مسیر خط: <strong>برشکاری</strong> ← <strong>CNC و ابزار</strong> ← <strong>سنباده</strong> ← <strong>چسب و وکیوم / رنگ</strong>
                </div>
                <div className="max-h-28 overflow-y-auto space-y-1 text-xs pr-1">
                  {clusters.cncCluster.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 text-[11px] py-0.5 border-b border-border/40">
                      <div className="min-w-0">
                        <div className="truncate max-w-[180px]">{p.name} ({toFa(p.quantity)}×)</div>
                        {p.doorSpec?.summaryLine && (
                          <div className="truncate text-[10px] text-muted-foreground">{p.doorSpec.summaryLine}</div>
                        )}
                      </div>
                      <span className="font-mono text-muted-foreground dir-ltr shrink-0">{p.widthMm}×{p.lengthMm}</span>
                    </div>
                  ))}
                </div>
              </Card>

              {/* خوشه ۳: فارسی‌بر و اتصالات زاویه‌دار */}
              {clusters.miterCluster.length > 0 && (
                <Card className="p-3.5 rounded-2xl border border-amber-500/30 bg-amber-500/5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-amber-700 dark:text-amber-300">
                    <span className="flex items-center gap-1.5">
                      <CornerUpRight className="size-4 text-amber-500" />
                      <span>خوشه ۳: فارسی‌بر ۴۵ درجه و فیتینگ</span>
                    </span>
                    <Badge className="bg-amber-600 text-white font-mono text-[10px]">
                      {toFa(clusters.miterCluster.reduce((s, p) => s + p.quantity, 0))} قطعه
                    </Badge>
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    مسیر خط: <strong>برشکاری</strong> ← <strong>فارسی‌بر ۴۵° (MITER)</strong> ← <strong>مونتاژ</strong>
                  </div>
                </Card>
              )}

              {/* خوشه ۴: فیبر پشت‌بند و کف کشو */}
              {clusters.backCluster.length > 0 && (
                <Card className="p-3.5 rounded-2xl border border-teal-500/30 bg-teal-500/5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-teal-700 dark:text-teal-300">
                    <span className="flex items-center gap-1.5">
                      <Layers3 className="size-4 text-teal-500" />
                      <span>خوشه ۴: فیبر ۳ میل پشت‌بند و کف کشو</span>
                    </span>
                    <Badge className="bg-teal-600 text-white font-mono text-[10px]">
                      {toFa(clusters.backCluster.reduce((s, p) => s + p.quantity, 0))} قطعه
                    </Badge>
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    مسیر خط: <strong>برش دورکن</strong> ← <strong>مستقیماً به ایستگاه مونتاژ</strong>
                  </div>
                </Card>
              )}
            </div>
          </div>

          {/* ۳. لیست تجمیعی یراق‌آلات (تحویل مستقیم به مونتاژکار) */}
          <div className="space-y-3">
            <div className="text-xs font-black text-foreground flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Boxes className="size-4 text-cyan-600" />
                <span>لیست تجمیعی یراق‌آلات پروژه (تحویل به ایستگاه مونتاژ یونیت)</span>
              </span>
              <span className="text-muted-foreground text-[11px]">تحویل از انبار ملزومات</span>
            </div>

            <div className="rounded-2xl border border-border/70 overflow-hidden bg-card">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="bg-muted/40 border-b border-border/70 text-muted-foreground">
                    <th className="p-2.5">شرح یراق / کالا</th>
                    <th className="p-2.5 text-center">تعداد</th>
                    <th className="p-2.5">واحد</th>
                    <th className="p-2.5">دستورالعمل و توضیحات مونتاژ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {hardwareList.map((hw, idx) => (
                    <tr key={idx} className="hover:bg-muted/30">
                      <td className="p-2.5 font-bold flex items-center gap-2">
                        <span className="size-2 rounded-full bg-cyan-500" />
                        <span>{hw.name}</span>
                      </td>
                      <td className="p-2.5 text-center font-mono font-bold text-primary">{toFa(hw.qty)}</td>
                      <td className="p-2.5 text-muted-foreground">{hw.unit}</td>
                      <td className="p-2.5 text-[11px] text-muted-foreground">{hw.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}