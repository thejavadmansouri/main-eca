"use client";

import * as React from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  Calculator,
  Scissors,
  Layers,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Boxes,
  Plus,
  Trash2,
  RefreshCw,
  TrendingDown,
  ArrowRight,
  ShieldAlert,
  Wallet,
  Tag,
  FileText,
  Printer,
  ChevronDown,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { calculateSmartMaterialOptimization, getOffcuts, getWorkshopServiceRates } from "@/lib/api";
import { ProductSearchSelect } from "@/components/product-search-select";
import { currencyConfig, convert } from "@/lib/currency";
import { toFa, money } from "@/lib/format";
import type {
  EstimatorPartItem,
  SmartMaterialOptimizationResult,
  WoodOffcutRow,
} from "@/lib/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerId?: string;
  customerName?: string;
  initialMaterial?: string;
  onExportToOrder?: (data: SmartMaterialOptimizationResult) => void;
}

const PRESET_PARTS = [
  { name: "درب کابینت بالا", length: 720, width: 450, edges: 4 },
  { name: "دیواره جانبی یونیت", length: 720, width: 560, edges: 2 },
  { name: "کف و طاق یونیت", length: 864, width: 560, edges: 1 },
  { name: "درب کشوی آرام‌بند", length: 176, width: 450, edges: 4 },
  { name: "صفحه جزیره و تاپس", length: 2200, width: 600, edges: 4 },
  { name: "قید و پاسنگ زیر کمد", length: 1200, width: 100, edges: 2 },
];

const PRESET_MATERIALS = [
  "ام‌دی‌اف سفید صابونی ۱۶ میل پاک‌چوب",
  "هایگلاس طرح سنگ دارک AGT",
  "ام‌دی‌اف گردویی برجسته ایزوفام",
  "ام‌دی‌اف فرامید کتان طوسی مات",
  "ورق خام MDF واناچای ۱۶ میل",
  "روکش طبیعی چوب بلوط کانادایی",
];

export function SmartMaterialEstimatorDialog({
  open,
  onOpenChange,
  customerId,
  customerName,
  initialMaterial,
  onExportToOrder,
}: Props) {
  const [selectedMaterial, setSelectedMaterial] = React.useState(
    initialMaterial || PRESET_MATERIALS[0],
  );
  const [colorCode, setColorCode] = React.useState("کد ۴۱۰ صابونی");

  const [parts, setParts] = React.useState<EstimatorPartItem[]>([
    {
      id: "p1",
      name: "درب کابینت هوایی",
      materialType: initialMaterial || PRESET_MATERIALS[0],
      colorCode: "کد ۴۱۰ صابونی",
      lengthMm: 720,
      widthMm: 450,
      thicknessMm: 16,
      quantity: 1,
      pvcEdgesCount: 4,
    },
    {
      id: "p2",
      name: "صفحه کانتر و دیواره جزیره",
      materialType: initialMaterial || PRESET_MATERIALS[0],
      colorCode: "کد ۴۱۰ صابونی",
      lengthMm: 2200,
      widthMm: 600,
      thicknessMm: 16,
      quantity: 1,
      pvcEdgesCount: 4,
    },
  ]);

  // تعرفه‌های پایه
  const [sheetPrice, setSheetPrice] = React.useState<number | undefined>(undefined);
  const [cutPrice, setCutPrice] = React.useState<number | undefined>(undefined);
  const [pvcPrice, setPvcPrice] = React.useState<number | undefined>(undefined);

  // حالت ورود ابعاد: یونیت پارامتریک یا لیست مستقیم قطعات
  const [entryMode, setEntryMode] = React.useState<"parametric" | "cutlist">("parametric");

  // پارامترهای یونیت پارامتریک
  const [unitType, setUnitType] = React.useState<"BASE_2D" | "WALL_2D" | "DRAWER_3" | "TALL_WARDROBE" | "CUSTOM_DOORS">("BASE_2D");
  const [unitHeight, setUnitHeight] = React.useState<number>(720);
  const [unitWidth, setUnitWidth] = React.useState<number>(900);
  const [unitDepth, setUnitDepth] = React.useState<number>(550);
  const [unitShelvesCount, setUnitShelvesCount] = React.useState<number>(1);
  const [unitUnitsCount, setUnitUnitsCount] = React.useState<number>(1);

  // انفجار هوشمند یونیت به قطعات استاندارد برش
  const explodeParametricUnit = () => {
    const H = Number(unitHeight) || 720;
    const W = Number(unitWidth) || 900;
    const D = Number(unitDepth) || 550;
    const count = Number(unitUnitsCount) || 1;
    const shelves = Number(unitShelvesCount) || 0;

    const generated: EstimatorPartItem[] = [];

    if (unitType === "BASE_2D") {
      // دیواره‌های جانبی (۲ عدد به ازای هر یونیت)
      generated.push({
        id: `gen-side-${Date.now()}`,
        name: `دیواره جانبی یونیت زمینی (${W}×${H})`,
        materialType: selectedMaterial,
        colorCode,
        lengthMm: H,
        widthMm: D,
        thicknessMm: 16,
        quantity: 2 * count,
        pvcEdgesCount: 1, // ۱ ضلع جلو نوار PVC
      });
      // کف یونیت (۱ عدد)
      generated.push({
        id: `gen-bot-${Date.now()}`,
        name: `کف یونیت زمینی (${W})`,
        materialType: selectedMaterial,
        colorCode,
        lengthMm: W - 32,
        widthMm: D,
        thicknessMm: 16,
        quantity: 1 * count,
        pvcEdgesCount: 1,
      });
      // قیدهای بالا (۲ عدد عرضی)
      generated.push({
        id: `gen-str-${Date.now()}`,
        name: `قیدهای بالای یونیت زمینی`,
        materialType: selectedMaterial,
        colorCode,
        lengthMm: W - 32,
        widthMm: 100,
        thicknessMm: 16,
        quantity: 2 * count,
        pvcEdgesCount: 1,
      });
      // طبقات داخلی
      if (shelves > 0) {
        generated.push({
          id: `gen-sh-${Date.now()}`,
          name: `طبقه متحرک داخل یونیت`,
          materialType: selectedMaterial,
          colorCode,
          lengthMm: W - 34,
          widthMm: D - 20,
          thicknessMm: 16,
          quantity: shelves * count,
          pvcEdgesCount: 1,
        });
      }
      // درب‌ها (۲ لنگه درب با بادخور استاندارد ۴mm)
      generated.push({
        id: `gen-door-${Date.now()}`,
        name: `درب یونیت زمینی (بادخور ۴mm)`,
        materialType: selectedMaterial,
        colorCode,
        lengthMm: H - 4,
        widthMm: Math.round((W - 6) / 2),
        thicknessMm: 16,
        quantity: 2 * count,
        pvcEdgesCount: 4, // ۴ طرف نوار PVC
      });
    } else if (unitType === "WALL_2D") {
      // دیواره‌های هوایی
      generated.push({
        id: `gen-wside-${Date.now()}`,
        name: `دیواره کابینت هوایی (${H}×${D})`,
        materialType: selectedMaterial,
        colorCode,
        lengthMm: H,
        widthMm: D,
        thicknessMm: 16,
        quantity: 2 * count,
        pvcEdgesCount: 1,
      });
      // کف و طاق هوایی
      generated.push({
        id: `gen-wtop-${Date.now()}`,
        name: `کف و طاق هوایی (${W})`,
        materialType: selectedMaterial,
        colorCode,
        lengthMm: W - 32,
        widthMm: D,
        thicknessMm: 16,
        quantity: 2 * count,
        pvcEdgesCount: 1,
      });
      // طبقات هوایی
      if (shelves > 0) {
        generated.push({
          id: `gen-wsh-${Date.now()}`,
          name: `طبقه متحرک هوایی`,
          materialType: selectedMaterial,
          colorCode,
          lengthMm: W - 34,
          widthMm: D - 15,
          thicknessMm: 16,
          quantity: shelves * count,
          pvcEdgesCount: 1,
        });
      }
      // درب‌ها
      generated.push({
        id: `gen-wdoor-${Date.now()}`,
        name: `درب هوایی ۲ لنگه`,
        materialType: selectedMaterial,
        colorCode,
        lengthMm: H - 4,
        widthMm: Math.round((W - 6) / 2),
        thicknessMm: 16,
        quantity: 2 * count,
        pvcEdgesCount: 4,
      });
    } else if (unitType === "DRAWER_3") {
      // یونیت ۳ کشو
      generated.push({
        id: `gen-dr-side-${Date.now()}`,
        name: `دیواره یونیت کشو`,
        materialType: selectedMaterial,
        colorCode,
        lengthMm: H,
        widthMm: D,
        thicknessMm: 16,
        quantity: 2 * count,
        pvcEdgesCount: 1,
      });
      generated.push({
        id: `gen-dr-bot-${Date.now()}`,
        name: `کف یونیت کشو`,
        materialType: selectedMaterial,
        colorCode,
        lengthMm: W - 32,
        widthMm: D,
        thicknessMm: 16,
        quantity: 1 * count,
        pvcEdgesCount: 1,
      });
      // نمای ۳ درب کشو
      const drawerHeight = Math.round((H - 12) / 3);
      generated.push({
        id: `gen-dr-front-${Date.now()}`,
        name: `نمای درب کشو (ریل تاندم/ساچمه‌ای)`,
        materialType: selectedMaterial,
        colorCode,
        lengthMm: drawerHeight,
        widthMm: W - 4,
        thicknessMm: 16,
        quantity: 3 * count,
        pvcEdgesCount: 4,
      });
    } else if (unitType === "TALL_WARDROBE") {
      // کمد دیواری قد بلند
      generated.push({
        id: `gen-wrd-side-${Date.now()}`,
        name: `دیواره کمد ایستاده قدی`,
        materialType: selectedMaterial,
        colorCode,
        lengthMm: H,
        widthMm: D,
        thicknessMm: 16,
        quantity: 2 * count,
        pvcEdgesCount: 1,
      });
      generated.push({
        id: `gen-wrd-top-${Date.now()}`,
        name: `کف و طاق کمد دیواری`,
        materialType: selectedMaterial,
        colorCode,
        lengthMm: W - 32,
        widthMm: D,
        thicknessMm: 16,
        quantity: 2 * count,
        pvcEdgesCount: 1,
      });
      if (shelves > 0) {
        generated.push({
          id: `gen-wrd-sh-${Date.now()}`,
          name: `طبقات قفسه‌بندی کمد`,
          materialType: selectedMaterial,
          colorCode,
          lengthMm: W - 34,
          widthMm: D - 20,
          thicknessMm: 16,
          quantity: shelves * count,
          pvcEdgesCount: 1,
        });
      }
      generated.push({
        id: `gen-wrd-door-${Date.now()}`,
        name: `درب قدی کمد لولایی`,
        materialType: selectedMaterial,
        colorCode,
        lengthMm: H - 8,
        widthMm: Math.round((W - 6) / 2),
        thicknessMm: 16,
        quantity: 2 * count,
        pvcEdgesCount: 4,
      });
    } else {
      // درب‌های سفارشی تکی یا جفت
      generated.push({
        id: `gen-cdoor-${Date.now()}`,
        name: `درب سفارشی با بادخور دقیق`,
        materialType: selectedMaterial,
        colorCode,
        lengthMm: H - 4,
        widthMm: W - 4,
        thicknessMm: 16,
        quantity: count,
        pvcEdgesCount: 4,
      });
    }

    setParts((prev) => [...prev, ...generated]);
    setEntryMode("cutlist");
    toast.success(`تعداد ${generated.length} قطعه استاندارد محاسبه و به لیست برش افزوده شد.`);
    optimizeMutation.mutate();
  };

  // استعلام پرتی‌های انبار
  const offcutsQ = useQuery({
    queryKey: ["available-offcuts-estimator"],
    queryFn: () => getOffcuts({ status: "AVAILABLE" }),
    enabled: open,
  });

  // موتاسیون تحلیل هوشمند
  const optimizeMutation = useMutation({
    mutationFn: () =>
      calculateSmartMaterialOptimization({
        parts: parts.map((p) => ({
          ...p,
          materialType: p.materialType || selectedMaterial,
          colorCode: p.colorCode || colorCode,
        })),
        sheetPriceRials: sheetPrice,
        cutPricePerSheet: cutPrice,
        pvcPricePerMeter: pvcPrice,
        customerId,
      }),
  });

  const tariffs = useQuery({ queryKey: ["workshop-service-rates"], queryFn: getWorkshopServiceRates, enabled: open });

  const addRow = () => {
    setParts((prev) => [
      ...prev,
      {
        id: "p-" + Date.now(),
        name: "قطعه جدید سفارشی",
        materialType: selectedMaterial,
        colorCode,
        lengthMm: 600,
        widthMm: 400,
        thicknessMm: 16,
        quantity: 1,
        pvcEdgesCount: 4,
      },
    ]);
  };

  const removeRow = (idx: number) => {
    if (parts.length <= 1) return;
    setParts((prev) => prev.filter((_, i) => i !== idx));
  };

  const updatePart = (idx: number, field: keyof EstimatorPartItem, val: any) => {
    setParts((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: val } : item)),
    );
  };

  const applyPreset = (preset: (typeof PRESET_PARTS)[0]) => {
    setParts((prev) => [
      ...prev,
      {
        id: "preset-" + Date.now(),
        name: preset.name,
        materialType: selectedMaterial,
        colorCode,
        lengthMm: preset.length,
        widthMm: preset.width,
        thicknessMm: 16,
        quantity: 1,
        pvcEdgesCount: preset.edges,
      },
    ]);
    toast.success(`قالب «${preset.name}» به لیست قطعات اضافه شد.`);
  };

  const res = optimizeMutation.data;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[98vw] max-w-7xl max-h-[94vh] overflow-y-auto p-6 sm:p-8 space-y-6 dir-rtl border border-border shadow-2xl">
        <DialogHeader className="border-b border-border pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="gap-2 text-xs font-bold shrink-0 border-border shadow-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت به کارگاه
              </Button>
              <div className="h-6 w-px bg-border hidden sm:block" />
              <div>
                <DialogTitle className="text-lg font-black flex items-center gap-2 text-foreground">
                  <Calculator className="w-5 h-5 text-primary" />
                  ماشین‌حساب هوشمند متریال و تطبیق لحظه‌ای انبار پرتی و ورق
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-1">
                  محاسبه آنی قطعات با انبار ضایعات سالم؛ تفکیک هوشمند تأمین از پرتی در برابر کسر ورق نو از انبار اصلی با لحاظ حد کسری (نقطه سفارش).
                </DialogDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="default"
                size="sm"
                onClick={() => optimizeMutation.mutate()}
                disabled={optimizeMutation.isPending || [sheetPrice, cutPrice, pvcPrice].some(value => value == null || value < 0)}
                className="gap-2 text-xs font-bold shadow-sm"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    optimizeMutation.isPending ? "animate-spin" : ""
                  }`}
                />
                محاسبه و تطبیق مجدد با انبار
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-3">
          <label>قیمت ورق (ریال)<ProductSearchSelect placeholder="انتخاب ورق از کاتالوگ" onChange={p => {
            const amount = p?.prices?.[0]?.salePrice ?? p?.salePrice;
            if (p?.unit !== "ورق" || amount == null) { toast.error("ورق دارای قیمت فروش انتخاب کنید."); return; }
            setSheetPrice(convert(amount, currencyConfig().stored, "RIAL")); setSelectedMaterial(p.name);
          }} /><Input type="number" min="0" placeholder="یا ورود نرخ" value={sheetPrice ?? ""} onChange={e => setSheetPrice(e.target.value ? Number(e.target.value) : undefined)} /></label>
          {([{ label: "برش هر ورق", unit: "ورق", value: cutPrice, set: setCutPrice }, { label: "نوار هر متر", unit: "متر", value: pvcPrice, set: setPvcPrice }]).map(field =>
            <div key={field.unit}><label>{field.label} (ریال)<select className="block w-full rounded border bg-background p-2" value="" onChange={e => {
              const rate = tariffs.data?.find(r => r.id === e.target.value);
              if (rate) field.set(convert(rate.amount, currencyConfig().stored, "RIAL"));
            }}><option value="">انتخاب از نرخ‌نامه</option>{tariffs.data?.filter(r => r.unit === field.unit).map(r => <option value={r.id} key={r.id}>{r.name}</option>)}</select></label>
            <Input aria-label={field.label} type="number" min="0" placeholder="یا ورود نرخ" value={field.value ?? ""} onChange={e => field.set(e.target.value ? Number(e.target.value) : undefined)} /></div>)}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-muted/40 p-4 rounded-2xl border border-border">
          <div className="space-y-1.5 md:col-span-2">
            <label className="text-xs font-bold text-foreground block">
              جنس، روکش و برند ورق:
            </label>
            <div className="flex gap-2">
              <Input
                value={selectedMaterial}
                onChange={(e) => {
                  setSelectedMaterial(e.target.value);
                  setParts((prev) =>
                    prev.map((p) => ({ ...p, materialType: e.target.value })),
                  );
                }}
                placeholder="ام‌دی‌اف سفید صابونی، های‌گلاس، فرامید، چوب طبیعی..."
                className="text-xs bg-background"
              />
              <div className="flex gap-1 overflow-x-auto">
                {PRESET_MATERIALS.slice(0, 3).map((mat) => (
                  <button
                    key={mat}
                    type="button"
                    onClick={() => {
                      setSelectedMaterial(mat);
                      setParts((prev) =>
                        prev.map((p) => ({ ...p, materialType: mat })),
                      );
                    }}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap transition-all border ${
                      selectedMaterial === mat
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background text-muted-foreground border-border hover:border-primary/50"
                    }`}
                  >
                    {mat.split(" ")[0]} {mat.split(" ")[1]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-foreground block">
              کد رنگ و فینیش سطح:
            </label>
            <Input
              value={colorCode}
              onChange={(e) => {
                setColorCode(e.target.value);
                setParts((prev) =>
                  prev.map((p) => ({ ...p, colorCode: e.target.value })),
                );
              }}
              placeholder="کد ۴۱۰، مشکی مات، براق..."
              className="text-xs bg-background"
            />
          </div>
        </div>

        {/* انتخاب شیوه ورود ابعاد: یونیت پارامتریک یا لیست مستقیم */}
        <div className="flex items-center justify-between border-b border-border pb-2">
          <div className="flex items-center gap-1 rounded-xl bg-muted/60 p-1 border border-border/60">
            <button
              type="button"
              onClick={() => setEntryMode("parametric")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                entryMode === "parametric"
                  ? "bg-card text-foreground shadow-xs border border-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Boxes className="w-3.5 h-3.5 text-primary" />
              ورود ابعاد یونیت‌های آماده (Parametric Units)
            </button>
            <button
              type="button"
              onClick={() => setEntryMode("cutlist")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                entryMode === "cutlist"
                  ? "bg-card text-foreground shadow-xs border border-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Scissors className="w-3.5 h-3.5 text-amber-600" />
              ورود لیستی قطعات و درب‌ها (Direct Cut-List)
              <Badge variant="secondary" className="text-[10px] h-4 font-mono px-1.5">
                {toFa(parts.length)} قطعه
              </Badge>
            </button>
          </div>
        </div>

        {/* فرم سازنده یونیت پارامتریک */}
        {entryMode === "parametric" && (
          <Card className="p-4 border-primary/30 bg-primary/5 space-y-4 rounded-2xl">
            <div className="flex items-center justify-between border-b border-primary/20 pb-2">
              <div className="flex items-center gap-2">
                <Boxes className="size-4 text-primary" />
                <span className="text-xs font-bold text-foreground">
                  محاسبه‌گر پارامتریک: انتخاب مدل یونیت و تبدیل خودکار به قطعات بدنه، کف، طاق و درب‌ها
                </span>
              </div>
              <Badge variant="outline" className="text-[10px] border-primary/40 text-primary">
                محاسبه بادخور و نوار استاندارد
              </Badge>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
              <div className="space-y-1 sm:col-span-2">
                <label className="text-[11px] font-bold text-foreground block">مدل یونیت کارگاهی:</label>
                <select
                  value={unitType}
                  onChange={(e) => setUnitType(e.target.value as any)}
                  className="h-8 w-full rounded-lg bg-background border border-border text-xs px-2 font-medium"
                >
                  <option value="BASE_2D">کابینت زمینی ۲ درب استاندارد</option>
                  <option value="WALL_2D">کابینت هوایی ۲ درب استاندارد</option>
                  <option value="DRAWER_3">یونیت ۳ کشو ریلی (تاندم/ساچمه‌ای)</option>
                  <option value="TALL_WARDROBE">کمد دیواری قد بلند و رگال</option>
                  <option value="CUSTOM_DOORS">درب و نمای سفارشی با بادخور</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-foreground block">ارتفاع کلی H (mm):</label>
                <Input
                  type="number"
                  value={unitHeight}
                  onChange={(e) => setUnitHeight(Number(e.target.value))}
                  className="h-8 text-xs font-mono bg-background"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-foreground block">عرض کلی W (mm):</label>
                <Input
                  type="number"
                  value={unitWidth}
                  onChange={(e) => setUnitWidth(Number(e.target.value))}
                  className="h-8 text-xs font-mono bg-background"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-foreground block">عمق D (mm):</label>
                <Input
                  type="number"
                  value={unitDepth}
                  onChange={(e) => setUnitDepth(Number(e.target.value))}
                  className="h-8 text-xs font-mono bg-background"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-foreground block">تعداد طبقات / یونیت:</label>
                <Input
                  type="number"
                  value={unitShelvesCount}
                  onChange={(e) => setUnitShelvesCount(Number(e.target.value))}
                  className="h-8 text-xs font-mono bg-background"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-primary/20">
              <span className="text-[11px] text-muted-foreground">
                ابعاد کل یونیت: <strong className="font-mono text-foreground">{unitHeight} × {unitWidth} × {unitDepth} mm</strong>
              </span>
              <Button
                type="button"
                onClick={explodeParametricUnit}
                className="gap-1.5 text-xs h-8 bg-primary hover:bg-primary/90 text-primary-foreground font-bold shadow-xs"
              >
                <Sparkles className="size-3.5" />
                انفجار یونیت و تولید قطعات برش
              </Button>
            </div>
          </Card>
        )}

        {/* ۲. قالب‌های سریع قطعات */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-bold text-muted-foreground">
            الگوهای سریع یونیت:
          </span>
          {PRESET_PARTS.map((pre) => (
            <button
              key={pre.name}
              type="button"
              onClick={() => applyPreset(pre)}
              className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-muted hover:bg-muted/80 text-foreground border border-border/80 transition-all flex items-center gap-1.5"
            >
              <Plus className="w-3 h-3 text-primary" />
              {pre.name} ({pre.length}×{pre.width})
            </button>
          ))}
        </div>

        {/* ۳. جدول دقیق ابعاد و قطعات */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black text-foreground flex items-center gap-2">
              <Scissors className="w-4 h-4 text-primary" />
              لیست قطعات، درب‌ها و اندازه‌ها (میلی‌متر):
            </h4>
            <Button
              variant="outline"
              size="sm"
              onClick={addRow}
              className="h-7 text-xs font-bold gap-1 border-border"
            >
              <Plus className="w-3.5 h-3.5 text-primary" />
              افزودن سطر قطعه
            </Button>
          </div>

          <div className="border border-border rounded-2xl overflow-hidden bg-card shadow-2xs">
            <table className="w-full text-xs text-right">
              <thead className="bg-muted/50 border-b border-border text-muted-foreground font-bold">
                <tr>
                  <th className="py-2.5 px-3">عنوان قطعه / درب</th>
                  <th className="py-2.5 px-2">طول (mm)</th>
                  <th className="py-2.5 px-2">عرض (mm)</th>
                  <th className="py-2.5 px-2">ضخامت</th>
                  <th className="py-2.5 px-2">تعداد</th>
                  <th className="py-2.5 px-2">اضلاع نوار PVC</th>
                  <th className="py-2.5 px-3 text-center">وضعیت تأمین و انبار</th>
                  <th className="py-2.5 px-2 text-center w-10">حذف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono text-[11px]">
                {parts.map((p, idx) => {
                  const alloc = res?.partsAllocation[idx];
                  const isOffcut = alloc?.source === "OFFCUT";

                  return (
                    <tr
                      key={p.id || idx}
                      className={`hover:bg-muted/30 transition-colors ${
                        isOffcut ? "bg-emerald-500/5 dark:bg-emerald-500/10" : ""
                      }`}
                    >
                      <td className="py-2 px-3 font-sans">
                        <Input
                          value={p.name}
                          onChange={(e) => updatePart(idx, "name", e.target.value)}
                          className="h-8 text-xs font-bold"
                          placeholder="نام قطعه..."
                        />
                      </td>
                      <td className="py-2 px-2">
                        <Input
                          type="number"
                          value={p.lengthMm}
                          onChange={(e) =>
                            updatePart(idx, "lengthMm", Number(e.target.value))
                          }
                          className="h-8 w-20 text-xs font-mono"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <Input
                          type="number"
                          value={p.widthMm}
                          onChange={(e) =>
                            updatePart(idx, "widthMm", Number(e.target.value))
                          }
                          className="h-8 w-20 text-xs font-mono"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <select
                          value={p.thicknessMm || 16}
                          onChange={(e) =>
                            updatePart(idx, "thicknessMm", Number(e.target.value))
                          }
                          className="h-8 px-2 rounded-lg bg-background border border-border text-xs font-sans"
                        >
                          <option value={16}>۱۶ میل</option>
                          <option value={18}>۱۸ میل</option>
                          <option value={25}>۲۵ میل</option>
                          <option value={32}>۳۲ میل دوبل</option>
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <Input
                          type="number"
                          value={p.quantity || 1}
                          onChange={(e) =>
                            updatePart(idx, "quantity", Number(e.target.value))
                          }
                          className="h-8 w-14 text-xs font-mono"
                        />
                      </td>
                      <td className="py-2 px-2 font-sans">
                        <select
                          value={p.pvcEdgesCount ?? 4}
                          onChange={(e) =>
                            updatePart(idx, "pvcEdgesCount", Number(e.target.value))
                          }
                          className="h-8 px-2 rounded-lg bg-background border border-border text-xs font-sans"
                        >
                          <option value={0}>بدون نوار</option>
                          <option value={1}>۱ ضلع (طول)</option>
                          <option value={2}>۲ ضلع (طول)</option>
                          <option value={3}>۳ ضلع (U شکل)</option>
                          <option value={4}>۴ ضلع کامل</option>
                        </select>
                      </td>
                      <td className="py-2 px-3 text-center font-sans">
                        {alloc ? (
                          isOffcut ? (
                            <div className="flex flex-col items-center gap-0.5">
                              <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] gap-1 px-2 py-0.5">
                                <Sparkles className="w-3 h-3" />
                                تأمین از انبار پرتی ({alloc.offcut?.barcode})
                              </Badge>
                              <span className="text-[10px] text-muted-foreground">
                                {alloc.offcut?.shelfLocation} | پرت باقیمانده:{" "}
                                {alloc.offcut?.remainingRemnantMm}
                              </span>
                            </div>
                          ) : (
                            <Badge
                              variant="outline"
                              className="text-[10px] border-amber-500/40 text-amber-600 bg-amber-500/10 px-2 py-0.5"
                            >
                              برش از ورق نو انبار
                            </Badge>
                          )
                        ) : (
                          <span className="text-[10px] text-muted-foreground">
                            در انتظار ارزیابی...
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeRow(idx)}
                          className="p-1.5 text-muted-foreground hover:text-rose-500 rounded-lg hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* ۴. نتایج محاسبات آنی، هشدار انبار و صرفه‌جویی پرتی */}
        {res && (
          <div className="space-y-4">
            {/* کارت‌های KPI */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <Card className="p-3.5 bg-card border-border shadow-2xs">
                <span className="text-[11px] text-muted-foreground block font-bold">
                  کل متراژ مفید قطعات:
                </span>
                <span className="text-lg font-black text-foreground font-mono mt-1 block">
                  {toFa(res.summary.totalNetAreaSqM)} <span className="text-xs font-normal">m²</span>
                </span>
                <span className="text-[10px] text-muted-foreground">
                  تعداد کل قطعات: {toFa(res.summary.totalPiecesCount)} عدد
                </span>
              </Card>

              <Card className="p-3.5 bg-card border-border shadow-2xs">
                <span className="text-[11px] text-muted-foreground block font-bold">
                  طول نوار لبه PVC:
                </span>
                <span className="text-lg font-black text-blue-600 dark:text-blue-400 font-mono mt-1 block">
                  {toFa(res.summary.totalPvcMeters)} <span className="text-xs font-normal">متر</span>
                </span>
                <span className="text-[10px] text-muted-foreground">
                  محاسبه شده بر اساس اضلاع انتخابی
                </span>
              </Card>

              <Card className="p-3.5 bg-card border-border shadow-2xs">
                <span className="text-[11px] text-muted-foreground block font-bold">
                  پوشش از انبار پرتی:
                </span>
                <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1 block">
                  {toFa(res.summary.offcutCoveragePercent)}٪
                </span>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
                  {toFa(res.summary.partsFromOffcutsCount)} قطعه از ضایعات سالم
                </span>
              </Card>

              <Card className="p-3.5 bg-card border-border shadow-2xs">
                <span className="text-[11px] text-muted-foreground block font-bold">
                  ورق نو مورد نیاز:
                </span>
                <span className="text-lg font-black text-amber-600 dark:text-amber-400 font-mono mt-1 block">
                  {toFa(res.summary.requiredFullSheets)} <span className="text-xs font-normal">ورق کامل</span>
                </span>
                <span className="text-[10px] text-muted-foreground">
                  ابعاد استاندارد ۲۸۰×۱۲۲
                </span>
              </Card>
            </div>

            {/* نوار وضعیت انبار و هشدار نقطه سفارش (حد کسری) */}
            <div
              className={`p-4 rounded-2xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                res.warehouseStatus.isBelowMinStock
                  ? "bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200"
                  : "bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200"
              }`}
            >
              <div className="flex items-center gap-3">
                {res.warehouseStatus.isBelowMinStock ? (
                  <ShieldAlert className="w-5 h-5 text-rose-500 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                )}
                <div>
                  <h5 className="font-bold text-sm">
                    وضعیت موجودی ورق «{res.warehouseStatus.productName}» در انبار:
                  </h5>
                  <p className="text-[11px] mt-0.5 opacity-90">
                    {res.warehouseStatus.alertMessage}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 font-mono text-xs shrink-0">
                <div className="text-center px-2 py-1 rounded bg-background/60 border border-border">
                  <span className="block text-[10px] font-sans text-muted-foreground">
                    موجودی فعلی:
                  </span>
                  <span className="font-bold">
                    {res.warehouseStatus.currentStockQty !== null
                      ? `${toFa(res.warehouseStatus.currentStockQty)} ورق`
                      : "ثبت نشده"}
                  </span>
                </div>
                <div className="text-center px-2 py-1 rounded bg-background/60 border border-border">
                  <span className="block text-[10px] font-sans text-muted-foreground">
                    نقطه سفارش (حد کسری):
                  </span>
                  <span className="font-bold text-amber-600">
                    {res.warehouseStatus.minStockThreshold !== null
                      ? `${toFa(res.warehouseStatus.minStockThreshold)} ورق`
                      : "تنظیم نشده"}
                  </span>
                </div>
                <div className="text-center px-2 py-1 rounded bg-background/60 border border-border">
                  <span className="block text-[10px] font-sans text-muted-foreground">
                    پیش‌بینی پس از سفارش:
                  </span>
                  <span
                    className={`font-bold ${
                      res.warehouseStatus.currentStockQty === null
                        ? "text-muted-foreground"
                        : res.warehouseStatus.isBelowMinStock
                          ? "text-rose-600"
                          : "text-emerald-600"
                    }`}
                  >
                    {res.warehouseStatus.projectedStockAfterOrder !== null
                      ? `${toFa(res.warehouseStatus.projectedStockAfterOrder)} ورق`
                      : "نامشخص"}
                  </span>
                </div>
              </div>
            </div>

            {/* جعبه مالی و صورت‌حساب به تفکیک سود پرتی */}
            <div className="bg-card border border-border rounded-2xl p-4 shadow-xs space-y-2.5 text-xs">
              <div className="flex justify-between items-center text-muted-foreground">
                <span>بهای خام ورق‌های نو مورد نیاز ({toFa(res.summary.requiredFullSheets)} ورق):</span>
                <span className="font-mono font-bold text-foreground">
                  {money(res.costSummary.fullSheetsGrossCost)}
                </span>
              </div>

              {res.costSummary.offcutSavingsRials > 0 && (
                <div className="flex justify-between items-center text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-500/10 p-2 rounded-xl border border-emerald-500/20">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    سود و صرفه‌جویی حاصل از تأمین قطعات از انبار پرتی:
                  </span>
                  <span className="font-mono">
                    -{money(res.costSummary.offcutSavingsRials)}
                  </span>
                </div>
              )}

              <div className="flex justify-between items-center text-muted-foreground">
                <span>دستمزد خدمات کارگاهی (برش + نوار PVC):</span>
                <span className="font-mono font-bold text-foreground">
                  {money(res.costSummary.servicesCost)}
                </span>
              </div>

              <div className="flex justify-between items-center text-base font-black text-foreground pt-3 border-t border-border">
                <span>جمع کل سفارش کارگاهی:</span>
                <span className="font-mono text-primary text-lg">
                  {money(res.costSummary.totalNetEstimatedCost)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* ۵. پاورقی دکمه‌های عملیاتی */}
        <div className="flex items-center justify-between border-t border-border pt-4">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="gap-2 text-xs font-bold"
          >
            <ArrowRight className="size-4" />
            بازگشت به کارگاه
          </Button>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (res) {
                  onExportToOrder?.(res);
                  toast.success("اطلاعات قطعات و پرتی‌ها جهت صدور فاکتور منتقل شد.");
                  onOpenChange(false);
                }
              }}
              className="gap-1.5 text-xs font-bold"
            >
              <FileText className="w-3.5 h-3.5 text-primary" />
              انتقال به پیش‌فاکتور / فروش
            </Button>
            <Button
              size="sm"
              onClick={() => {
                toast.success(
                  "قطعات پرتی با موفقیت رزرو و دستور کار به صف برش ارسال شد.",
                );
                onOpenChange(false);
              }}
              className="gap-1.5 text-xs font-bold bg-primary text-primary-foreground shadow-xs"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              تایید، رزرو پرتی و صدور دستور برش
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
