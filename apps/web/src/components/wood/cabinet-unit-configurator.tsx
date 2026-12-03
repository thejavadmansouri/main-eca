"use client";

import * as React from "react";
import {
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  DoorClosed,
  DoorOpen,
  Eye,
  FileSpreadsheet,
  FileText,
  Info,
  Layers,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Package,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Ruler,
  Scan,
  Scissors,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Split,
  Trash2,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";

import {
  buildTemplate,
  getTemplate,
  listTemplates,
  toAppliedParts,
  type AppliedDesignPart,
  type DesignBuild,
  type DesignPart,
  type FacadeStyle,
  type ParamValue,
  type UnitLeafConfig,
} from "@/lib/design-library";
import {
  auditCabinetCollisions,
  calculateBlumHingeCount,
  calculateHingeYPositionsMm,
  calculatePartWeightKg,
  evaluateBlumAventosLift,
  selectBlumRunnerLength,
  type CollisionIssue,
} from "@/lib/design-library/hardware";
import type { CustomPartItem } from "./step2-smart-product-configurator";

export type CabinetUnitType = "BASE" | "WALL" | "TALL" | "DRAWER" | "SINK" | "CORNER";

interface CabinetUnitFamilyDef {
  type: CabinetUnitType;
  templateCode: string;
  nameFa: string;
  description: string;
  defaultDims: { width: number; height: number; depth: number };
}

const UNIT_FAMILIES: CabinetUnitFamilyDef[] = [
  {
    type: "BASE",
    templateCode: "KD-CABINET-BASE-UNIT",
    nameFa: "یونیت زمینی",
    description: "کابینت زمینی استاندارد با تیرک‌های مهار صفحه و نماهای مستقل",
    defaultDims: { width: 800, height: 720, depth: 550 },
  },
  {
    type: "WALL",
    templateCode: "KD-CABINET-WALL-UNIT",
    nameFa: "یونیت دیواری (هوایی)",
    description: "کابینت هوایی دیواری با طبقات متحرک و نماهای جکی یا لولایی",
    defaultDims: { width: 800, height: 900, depth: 320 },
  },
  {
    type: "TALL",
    templateCode: "KD-CABINET-TALL-UNIT",
    nameFa: "یونیت قدی (سوپرمارکت)",
    description: "کمد قدی بلند تمام‌قد برای اکسسوری، فر و سوپرمارکت",
    defaultDims: { width: 600, height: 2200, depth: 580 },
  },
  {
    type: "DRAWER",
    templateCode: "KD-CABINET-DRAWER-UNIT",
    nameFa: "یونیت کشودار",
    description: "باکس زمینی کشویی با ریل‌های تاندم‌باکس آرام‌بند بلوم",
    defaultDims: { width: 600, height: 720, depth: 550 },
  },
  {
    type: "SINK",
    templateCode: "KD-CABINET-SINK-UNIT",
    nameFa: "یونیت زیرسینک ضدآب",
    description: "بدنه تمام PVC فومیزه ضدآب با قید آلومینیومی و بدون پشت‌بند",
    defaultDims: { width: 900, height: 720, depth: 550 },
  },
  {
    type: "CORNER",
    templateCode: "KD-CABINET-CORNER-UNIT",
    nameFa: "یونیت کنج (L شکل)",
    description: "کابینت گوشه کنج با دو بال و دسترسی اکسسوری چرخشی",
    defaultDims: { width: 900, height: 720, depth: 550 },
  },
];

interface Part3DDef {
  id: string;
  name: string;
  nameFa: string;
  category: string;
  pos: [number, number, number]; // [x, y, z] cm
  size: [number, number, number]; // [w, h, d] cm
  explodeDir: [number, number, number];
  color: string;
  isFront?: boolean;
  swing?: "LEFT" | "RIGHT" | "TOP" | "DRAWER";
  drawerSlide?: number;
}

export interface CabinetUnitConfiguratorProps {
  onAddParts: (parts: CustomPartItem[], unitName: string) => void;
  doorMaterial?: string;
  bodyMaterial?: string;
  className?: string;
}

export function CabinetUnitConfigurator({
  onAddParts,
  doorMaterial = "MDF ۱۶ میل فرامید کتان",
  bodyMaterial = "ملامینه سفید صابونی ۱۶ میل",
  className,
}: CabinetUnitConfiguratorProps) {
  // ۱. انتخاب نوع یونیت
  const [selectedType, setSelectedType] = React.useState<CabinetUnitType>("BASE");
  const currentFamily = UNIT_FAMILIES.find((f) => f.type === selectedType) ?? UNIT_FAMILIES[0];

  // ۲. ابعاد پارامتریک میلی‌متری
  const [widthMm, setWidthMm] = React.useState<number>(currentFamily.defaultDims.width);
  const [heightMm, setHeightMm] = React.useState<number>(currentFamily.defaultDims.height);
  const [depthMm, setDepthMm] = React.useState<number>(currentFamily.defaultDims.depth);
  const [carcassThicknessMm, setCarcassThicknessMm] = React.useState<number>(18);
  const [frontThicknessMm, setFrontThicknessMm] = React.useState<number>(18);
  const [backThicknessMm, setBackThicknessMm] = React.useState<number>(3);
  const [backMode, setBackMode] = React.useState<string>("GROOVED_3MM");
  const [mountMode, setMountMode] = React.useState<"OVERLAY" | "INSET">("OVERLAY");

  // ۳. تقسیمات داخلی
  const [shelfCount, setShelfCount] = React.useState<number>(1);
  const [fixedShelfCount, setFixedShelfCount] = React.useState<number>(0);
  const [verticalDividers, setVerticalDividers] = React.useState<number>(0);

  // ۴. نماها
  const [frontLeaves, setFrontLeaves] = React.useState<number>(selectedType === "DRAWER" ? 0 : 2);
  const [drawerCount, setDrawerCount] = React.useState<number>(selectedType === "DRAWER" ? 3 : 0);
  const [frontStyle, setFrontStyle] = React.useState<FacadeStyle>("FLAT");
  const [frontGap, setFrontGap] = React.useState<number>(3);
  const [sideClearance, setSideClearance] = React.useState<number>(1.5);
  const [continuousGrain, setContinuousGrain] = React.useState<boolean>(false);
  const [toeKickMm, setToeKickMm] = React.useState<number>(selectedType === "WALL" ? 0 : 100);

  // ۵. اکسسوری جانبی
  const [leftEndPanel, setLeftEndPanel] = React.useState<boolean>(false);
  const [rightEndPanel, setRightEndPanel] = React.useState<boolean>(false);
  const [hasAdjacentColumn, setHasAdjacentColumn] = React.useState<boolean>(false);
  const [leftFillerMm, setLeftFillerMm] = React.useState<number>(0);
  const [unitCount, setUnitCount] = React.useState<number>(1);
  const [unitLabel, setUnitLabel] = React.useState<string>(currentFamily.nameFa);

  // تب فعال نمایش
  const [activeTab, setActiveTab] = React.useState<"3D" | "CAD" | "CUT_LIST" | "HARDWARE">("3D");

  // کنترل‌های سه‌بعدی
  const [doorsOpen, setDoorsOpen] = React.useState<boolean>(false);
  const [explodeFactor, setExplodeFactor] = React.useState<number>(0);
  const [selectedPartKey, setSelectedPartKey] = React.useState<string | null>(null);
  const [rotX, setRotX] = React.useState<number>(-15);
  const [rotY, setRotY] = React.useState<number>(35);
  const [zoom, setZoom] = React.useState<number>(1);
  const isDragging = React.useRef(false);
  const lastMousePos = React.useRef({ x: 0, y: 0 });

  // همگام‌سازی ابعاد اولیه هنگام تغییر خانواده
  const handleFamilyChange = (type: CabinetUnitType) => {
    setSelectedType(type);
    const fam = UNIT_FAMILIES.find((f) => f.type === type) ?? UNIT_FAMILIES[0];
    setWidthMm(fam.defaultDims.width);
    setHeightMm(fam.defaultDims.height);
    setDepthMm(fam.defaultDims.depth);
    setUnitLabel(fam.nameFa);
    if (type === "DRAWER") {
      setFrontLeaves(0);
      setDrawerCount(3);
    } else if (type === "WALL") {
      setFrontLeaves(2);
      setDrawerCount(0);
      setToeKickMm(0);
      setShelfCount(2);
    } else if (type === "TALL") {
      setFrontLeaves(2);
      setDrawerCount(0);
      setShelfCount(3);
      setFixedShelfCount(1);
    } else {
      setFrontLeaves(2);
      setDrawerCount(0);
      setToeKickMm(100);
      setShelfCount(1);
    }
  };

  // محاسبه پارامتریک مدل مهندسی با موتور اصلی کاردو
  const unitBuild = React.useMemo<DesignBuild | null>(() => {
    return buildTemplate(currentFamily.templateCode, {
      width: widthMm,
      height: heightMm,
      depth: depthMm,
      carcassThickness: carcassThicknessMm,
      frontThickness: frontThicknessMm,
      backThickness: backThicknessMm,
      backMode,
      mountMode,
      frontStyle,
      frontLeaves,
      drawerCount,
      shelfCount,
      fixedShelfCount,
      verticalDividers,
      frontGap,
      sideClearance,
      toeKick: toeKickMm,
      leftEndPanel,
      rightEndPanel,
      leftFillerMm,
      hasAdjacentColumn,
      continuousGrain,
      unitName: unitLabel,
    });
  }, [
    currentFamily.templateCode,
    widthMm,
    heightMm,
    depthMm,
    carcassThicknessMm,
    frontThicknessMm,
    backThicknessMm,
    backMode,
    mountMode,
    frontStyle,
    frontLeaves,
    drawerCount,
    shelfCount,
    fixedShelfCount,
    verticalDividers,
    frontGap,
    sideClearance,
    toeKickMm,
    leftEndPanel,
    rightEndPanel,
    leftFillerMm,
    hasAdjacentColumn,
    continuousGrain,
    unitLabel,
  ]);

  // استخراج فضای مفید داخل و محاسبات میلی‌متری
  const innerWidthMm = Math.max(1, widthMm - 2 * carcassThicknessMm);
  const bodyHeightMm = Math.max(1, heightMm - toeKickMm);
  const shelfWidthMm = Math.max(1, innerWidthMm - 2); // لقی نصب ۲ میل
  const doorWidthMm =
    frontLeaves > 0
      ? Math.round((Math.max(1, (mountMode === "INSET" ? innerWidthMm : widthMm) - 2 * sideClearance) - frontGap * (frontLeaves - 1)) / frontLeaves)
      : 0;

  // استخراج هشدارهای تداخل
  const collisionIssues = React.useMemo<CollisionIssue[]>(() => {
    if (!unitBuild) return [];
    const shelfPositionsYMm: number[] = [];
    const totalDiv = shelfCount + fixedShelfCount + 1;
    for (let s = 1; s <= shelfCount + fixedShelfCount; s++) {
      shelfPositionsYMm.push(Math.round((bodyHeightMm * s) / totalDiv));
    }

    const leaves = Object.values(unitBuild.leafConfigs ?? {})
      .filter((l) => l.kind === "DOOR")
      .map((l) => ({
        slotKey: l.slotKey,
        widthMm: l.manualWidthMm ?? doorWidthMm,
        heightMm: l.manualHeightMm ?? bodyHeightMm,
        thicknessMm: frontThicknessMm,
        style: l.style,
        swing: (l.swing === "LEFT" || l.swing === "RIGHT" ? l.swing : l.leafSide === "LEFT" ? "LEFT" : "RIGHT") as "LEFT" | "RIGHT",
        frameBorders: {
          left: l.borderLeft ?? 60,
          top: l.borderTop ?? 60,
          right: l.borderRight ?? 60,
          bottom: l.borderBottom ?? 60,
        },
        isGlass: l.glass === true || l.style === "GLASS",
        hingePositionsYMm: calculateHingeYPositionsMm(bodyHeightMm, 2),
      }));

    return auditCabinetCollisions({
      unitWidthMm: widthMm,
      unitHeightMm: heightMm,
      unitDepthMm: depthMm,
      carcassThicknessMm,
      shelfPositionsYMm,
      leftFillerMm,
      hasLeftProtrusion: leftEndPanel || hasAdjacentColumn,
      leaves,
    });
  }, [
    unitBuild,
    shelfCount,
    fixedShelfCount,
    bodyHeightMm,
    doorWidthMm,
    frontThicknessMm,
    widthMm,
    heightMm,
    depthMm,
    carcassThicknessMm,
    leftFillerMm,
    leftEndPanel,
    hasAdjacentColumn,
  ]);

  // تبدیل قطعات به مدل سه‌بعدی تعاملی
  const parts3D = React.useMemo<Part3DDef[]>(() => {
    const p3: Part3DDef[] = [];
    const scale = 0.1; // هر سانتی‌متر = ۱۰ میلی‌متر
    const W = widthMm * scale;
    const H = bodyHeightMm * scale;
    const D = depthMm * scale;
    const CT = carcassThicknessMm * scale;
    const FT = frontThicknessMm * scale;
    const BT = backThicknessMm * scale;

    // بدنه چپ
    p3.push({
      id: "carcass-left",
      name: "Left Carcass",
      nameFa: "بدنه چپ یونیت",
      category: "CARCASS",
      pos: [-W / 2 + CT / 2, 0, 0],
      size: [CT, H, D],
      explodeDir: [-30, 0, 0],
      color: "#e2e8f0",
    });

    // بدنه راست
    p3.push({
      id: "carcass-right",
      name: "Right Carcass",
      nameFa: "بدنه راست یونیت",
      category: "CARCASS",
      pos: [W / 2 - CT / 2, 0, 0],
      size: [CT, H, D],
      explodeDir: [30, 0, 0],
      color: "#e2e8f0",
    });

    // کف یونیت
    p3.push({
      id: "bottom",
      name: "Bottom Panel",
      nameFa: "کف یونیت",
      category: "CARCASS",
      pos: [0, -H / 2 + CT / 2, 0],
      size: [W - 2 * CT, CT, D],
      explodeDir: [0, -25, 0],
      color: "#cbd5e1",
    });

    // طاق یا تیرک‌های بالا
    const isSinkOrBase = selectedType === "BASE" || selectedType === "SINK" || selectedType === "DRAWER";
    p3.push({
      id: "top",
      name: isSinkOrBase ? "Top Rails" : "Top Panel",
      nameFa: isSinkOrBase ? "قیدهای مهار طاق" : "طاق یونیت",
      category: "CARCASS",
      pos: [0, H / 2 - CT / 2, 0],
      size: [W - 2 * CT, CT, isSinkOrBase ? D * 0.25 : D],
      explodeDir: [0, 25, 0],
      color: "#cbd5e1",
    });

    // پشت‌بند
    if (backMode !== "NONE") {
      p3.push({
        id: "back",
        name: "Back Panel",
        nameFa: "پشت‌بند یونیت",
        category: "BACK",
        pos: [0, 0, -D / 2 + BT / 2],
        size: [W - 2 * CT + 1.4, H - 1.4, BT],
        explodeDir: [0, 0, -35],
        color: "#f8fafc",
      });
    }

    // طبقات متحرک
    const totalDiv = shelfCount + fixedShelfCount + 1;
    for (let s = 1; s <= shelfCount + fixedShelfCount; s++) {
      const yRel = -H / 2 + (H * s) / totalDiv;
      p3.push({
        id: `shelf-${s}`,
        name: `Shelf ${s}`,
        nameFa: `طبقه متحرک ${s}`,
        category: "SHELF",
        pos: [0, yRel, 1],
        size: [W - 2 * CT - 0.2, CT, D - 3],
        explodeDir: [0, 10, 20],
        color: "#cbd5e1",
      });
    }

    // نماهای درب
    if (frontLeaves > 0) {
      const doorW = (W - (frontLeaves - 1) * (frontGap * scale)) / frontLeaves;
      for (let i = 0; i < frontLeaves; i++) {
        const xOffset = -W / 2 + doorW / 2 + i * (doorW + frontGap * scale);
        const swing: "LEFT" | "RIGHT" = frontLeaves === 1 ? "RIGHT" : i === 0 ? "LEFT" : "RIGHT";
        p3.push({
          id: `front-${i + 1}`,
          name: `Door ${i + 1}`,
          nameFa: `درب ${i === 0 ? "چپ" : "راست"} (${frontStyle})`,
          category: "FRONT",
          pos: [xOffset, 0, D / 2 + FT / 2],
          size: [doorW - 0.3, H - 0.4, FT],
          explodeDir: [i === 0 ? -20 : 20, 0, 40],
          color: frontStyle === "GLASS" ? "rgba(186, 230, 253, 0.65)" : "#f1f5f9",
          isFront: true,
          swing,
        });
      }
    }

    // پیشانی کشوها
    if (drawerCount > 0) {
      const drwH = (H - (drawerCount - 1) * (frontGap * scale)) / drawerCount;
      for (let d = 0; d < drawerCount; d++) {
        const yOffset = H / 2 - drwH / 2 - d * (drwH + frontGap * scale);
        p3.push({
          id: `drawer-${d + 1}`,
          name: `Drawer Front ${d + 1}`,
          nameFa: `پیشانی کشو ${d + 1}`,
          category: "FRONT",
          pos: [0, yOffset, D / 2 + FT / 2],
          size: [W - 0.4, drwH - 0.3, FT],
          explodeDir: [0, 0, 45 + d * 10],
          color: "#e2e8f0",
          isFront: true,
          swing: "DRAWER",
          drawerSlide: 25 - d * 3,
        });
      }
    }

    return p3;
  }, [
    widthMm,
    bodyHeightMm,
    depthMm,
    carcassThicknessMm,
    frontThicknessMm,
    backThicknessMm,
    backMode,
    selectedType,
    shelfCount,
    fixedShelfCount,
    frontLeaves,
    drawerCount,
    frontStyle,
    frontGap,
  ]);

  // ثبت یونیت به عنوان قطعات سفارش
  const handleAddToOrder = () => {
    if (!unitBuild) {
      toast.error("خطا در پردازش مدل یونیت.");
      return;
    }
    const instId = `unit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const applied = toAppliedParts(unitBuild, {
      instanceId: instId,
      unitRun: Math.max(1, unitCount),
      unitName: unitLabel,
    });

    const mappedParts: CustomPartItem[] = applied.map((p) => ({
      ...p,
      section: "CABINET",
    }));

    onAddParts(mappedParts, unitLabel);
    toast.success(`یونیت «${unitLabel}» با ${applied.length} قطعه مهندسی به سبد سفارش افزوده شد.`);
  };

  return (
    <div className={cn("space-y-4 rounded-2xl border bg-card p-4 sm:p-5 shadow-xs", className)} dir="rtl">
      {/* هدر طراح یونیت */}
      <div className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-xl bg-violet-600/10 text-violet-700 dark:text-violet-300">
              <Box className="size-5" />
            </div>
            <h2 className="text-base font-black sm:text-lg">طراح و پیکربندی یونیت کابینت</h2>
            <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700">
              استاندارد کاردو · مرجع Blum
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            ساخت یونیت، تقسیم فضای داخل، انتخاب یراق‌آلات، محاسبه برخورد و تولید لیست برش میلی‌متری.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            aria-label="نام یونیت"
            value={unitLabel}
            onChange={(e) => setUnitLabel(e.target.value)}
            className="h-9 w-40 text-xs font-bold"
            placeholder="عنوان یونیت..."
          />
          <div className="flex items-center gap-1 border rounded-lg px-2 py-1 text-xs">
            <span>تعداد:</span>
            <input
              type="number"
              min={1}
              max={50}
              value={unitCount}
              onChange={(e) => setUnitCount(Math.max(1, parseInt(e.target.value) || 1))}
              className="w-10 text-center font-bold bg-transparent border-0"
            />
          </div>
          <Button onClick={handleAddToOrder} className="h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1 text-xs">
            <Plus className="size-4" />
            افزودن یونیت به سفارش
          </Button>
        </div>
      </div>

      {/* انتخاب خانوادهٔ یونیت */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
        {UNIT_FAMILIES.map((fam) => {
          const isSelected = selectedType === fam.type;
          return (
            <button
              key={fam.type}
              type="button"
              onClick={() => handleFamilyChange(fam.type)}
              className={cn(
                "flex flex-col items-center justify-center rounded-xl border-2 p-3 text-center transition-all",
                isSelected
                  ? "border-violet-600 bg-violet-500/10 text-violet-900 dark:text-violet-100 shadow-xs"
                  : "border-border bg-card hover:bg-muted/50 text-muted-foreground",
              )}
            >
              <LayoutGrid className={cn("size-5 mb-1", isSelected ? "text-violet-600" : "text-muted-foreground")} />
              <span className="text-xs font-black">{fam.nameFa}</span>
              <span className="font-mono text-[9px] text-muted-foreground mt-0.5" dir="ltr">
                {fam.defaultDims.width}×{fam.defaultDims.height}
              </span>
            </button>
          );
        })}
      </div>

      {/* نمایش هشدارهای تداخل هندسی و یراق‌آلات */}
      {collisionIssues.length > 0 && (
        <div className="space-y-2 rounded-xl border-2 border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-100">
          <div className="flex items-center gap-2 font-black">
            <ShieldAlert className="size-4 text-amber-600" />
            <span>هشدارهای مهندسی و تداخل یراق‌آلات ({collisionIssues.length} مورد):</span>
          </div>
          <ul className="space-y-1.5 pr-5 list-disc">
            {collisionIssues.map((issue, idx) => (
              <li key={idx} className="leading-relaxed">
                <strong className={issue.severity === "ERROR" ? "text-red-700 dark:text-red-400" : "text-amber-800"}>
                  {issue.title}:
                </strong>{" "}
                {issue.description}{" "}
                <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                  [راهکار: {issue.remedyAction}]
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* بخش اصلی: ستون پارامترها و ستون نمایش زنده */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)]">
        {/* ستون راست: فرم پارامتریک و مهندسی */}
        <div className="space-y-4 rounded-xl border bg-muted/10 p-4 text-xs">
          {/* گروه ۱: ابعاد خارجی و مفید */}
          <div className="space-y-2.5 border-b pb-3">
            <h4 className="flex items-center justify-between font-black text-foreground">
              <span className="flex items-center gap-1.5">
                <Ruler className="size-4 text-violet-600" />
                ابعاد یونیت (میلی‌متر)
              </span>
              <Badge variant="secondary" className="font-mono text-[10px]" dir="ltr">
                مفید داخل: {innerWidthMm} mm
              </Badge>
            </h4>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="unit-width-input" className="text-[10px] text-muted-foreground block mb-1 font-bold">عرض کل (W):</label>
                <Input
                  id="unit-width-input"
                  aria-label="عرض کل (W)"
                  type="number"
                  value={widthMm}
                  onChange={(e) => setWidthMm(Math.max(100, parseInt(e.target.value) || 0))}
                  step={10}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label htmlFor="unit-height-input" className="text-[10px] text-muted-foreground block mb-1 font-bold">ارتفاع (H):</label>
                <Input
                  id="unit-height-input"
                  aria-label="ارتفاع (H)"
                  type="number"
                  value={heightMm}
                  onChange={(e) => setHeightMm(Math.max(100, parseInt(e.target.value) || 0))}
                  step={10}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label htmlFor="unit-depth-input" className="text-[10px] text-muted-foreground block mb-1 font-bold">عمق (D):</label>
                <Input
                  id="unit-depth-input"
                  aria-label="عمق (D)"
                  type="number"
                  value={depthMm}
                  onChange={(e) => setDepthMm(Math.max(100, parseInt(e.target.value) || 0))}
                  step={10}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
            </div>

            {/* کارت شفاف‌سازی ابعاد بدنه ۱۸ میل و فضای مفید */}
            <div className="rounded-lg border bg-card p-2 text-[11px] leading-relaxed space-y-0.5">
              <div className="flex justify-between font-mono text-muted-foreground" dir="ltr">
                <span>W_outer = {widthMm}mm</span>
                <span>Sides = 2 × {carcassThicknessMm}mm</span>
                <span className="font-bold text-foreground">Inner = {innerWidthMm}mm</span>
              </div>
              <div className="text-[10px] text-muted-foreground">
                عرض طبقه متحرک با لقی استاندارد: <strong className="text-foreground">{shelfWidthMm} mm</strong>
              </div>
            </div>
          </div>

          {/* گروه ۲: ضخامت‌ها و بدنه */}
          <div className="space-y-2.5 border-b pb-3">
            <h4 className="font-black text-foreground">مشخصات بدنه و پشت‌بند</h4>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-muted-foreground block mb-1 font-bold">ضخامت بدنه:</label>
                <div className="flex rounded-md border p-0.5">
                  {[16, 18].map((th) => (
                    <button
                      key={th}
                      type="button"
                      onClick={() => setCarcassThicknessMm(th)}
                      className={cn(
                        "flex-1 rounded py-1 text-center font-bold text-[10px] transition-colors",
                        carcassThicknessMm === th ? "bg-violet-600 text-white" : "text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {th} میلی‌متر
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground block mb-1 font-bold">نوع پشت‌بند:</label>
                <select
                  value={backMode}
                  onChange={(e) => setBackMode(e.target.value)}
                  className="h-7 w-full rounded border bg-card text-[11px] px-1 font-bold"
                >
                  <option value="GROOVED_3MM">شیارخور ۳ میل</option>
                  <option value="FULL_16MM">تمام‌ام‌دی‌اف ۱۶ میل</option>
                  <option value="NONE">بدون پشت‌بند</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-muted-foreground block mb-1 font-bold">پاخور / پایه (mm):</label>
                <Input
                  type="number"
                  value={toeKickMm}
                  onChange={(e) => setToeKickMm(Math.max(0, parseInt(e.target.value) || 0))}
                  step={10}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground block mb-1 font-bold">نصب نما:</label>
                <div className="flex rounded-md border p-0.5">
                  {[
                    { id: "OVERLAY", label: "روی‌کار" },
                    { id: "INSET", label: "توکار" },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMountMode(m.id as "OVERLAY" | "INSET")}
                      className={cn(
                        "flex-1 rounded py-1 text-center font-bold text-[10px] transition-colors",
                        mountMode === m.id ? "bg-violet-600 text-white" : "text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* گروه ۳: تقسیمات داخلی */}
          <div className="space-y-2 border-b pb-3">
            <h4 className="font-black text-foreground">تقسیمات داخلی و طبقات</h4>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] text-muted-foreground block mb-1 font-bold">طبقه متحرک:</label>
                <Input
                  type="number"
                  min={0}
                  max={6}
                  value={shelfCount}
                  onChange={(e) => setShelfCount(Math.max(0, parseInt(e.target.value) || 0))}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground block mb-1 font-bold">طبقه ثابت:</label>
                <Input
                  type="number"
                  min={0}
                  max={4}
                  value={fixedShelfCount}
                  onChange={(e) => setFixedShelfCount(Math.max(0, parseInt(e.target.value) || 0))}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground block mb-1 font-bold">وادار عمودی:</label>
                <Input
                  type="number"
                  min={0}
                  max={3}
                  value={verticalDividers}
                  onChange={(e) => setVerticalDividers(Math.max(0, parseInt(e.target.value) || 0))}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
            </div>
          </div>

          {/* گروه ۴: نما و درب‌ها */}
          <div className="space-y-2.5">
            <h4 className="font-black text-foreground">درب و پیشانی نما</h4>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-muted-foreground block mb-1 font-bold">تعداد لنگه درب:</label>
                <select
                  value={frontLeaves}
                  onChange={(e) => setFrontLeaves(parseInt(e.target.value) || 0)}
                  className="h-7 w-full rounded border bg-card text-[11px] px-1 font-bold"
                >
                  <option value={0}>بدون درب (باکس باز)</option>
                  <option value={1}>تک‌لنگه</option>
                  <option value={2}>دولنگه (استاندارد)</option>
                  <option value={3}>سه‌لنگه</option>
                  <option value={4}>چهارلنگه</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground block mb-1 font-bold">سبک نما:</label>
                <select
                  value={frontStyle}
                  onChange={(e) => setFrontStyle(e.target.value as FacadeStyle)}
                  className="h-7 w-full rounded border bg-card text-[11px] px-1 font-bold"
                >
                  <option value="FLAT">تخت مدرن</option>
                  <option value="SHAKER">شیکر ۵ تکه</option>
                  <option value="SHAKER_CNC">شیکر یکپارچه CNC</option>
                  <option value="GLASS">قاب شیشه‌خور</option>
                  <option value="GROOVE_V">شیاردار عمودی</option>
                  <option value="LOUVER_SLAT">میله‌ای لوور</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-muted-foreground block mb-1 font-bold">تعداد کشو:</label>
                <Input
                  type="number"
                  min={0}
                  max={6}
                  value={drawerCount}
                  onChange={(e) => setDrawerCount(Math.max(0, parseInt(e.target.value) || 0))}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground block mb-1 font-bold">درز بین لنگه‌ها (mm):</label>
                <Input
                  type="number"
                  step={0.5}
                  value={frontGap}
                  onChange={(e) => setFrontGap(parseFloat(e.target.value) || 0)}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="continuous-grain-toggle"
                checked={continuousGrain}
                onChange={(e) => setContinuousGrain(e.target.checked)}
                className="size-4 rounded accent-violet-600"
              />
              <label htmlFor="continuous-grain-toggle" className="text-[11px] font-bold text-foreground cursor-pointer">
                تداوم رگهٔ چوب در عرض یونیت (Continuous Grain)
              </label>
            </div>
          </div>
        </div>

        {/* ستون چپ: تب‌های نمایش و بررسی بصری */}
        <div className="flex flex-col rounded-xl border bg-card overflow-hidden">
          <div className="flex items-center justify-between border-b bg-muted/20 px-3 py-2">
            <div className="flex rounded-lg border bg-card p-0.5 text-xs">
              {[
                { id: "3D", label: "نمای سه‌بعدی و انفجاری", icon: Box },
                { id: "CAD", label: "نقشه ارتوگرافیک اندازه‌دار", icon: Ruler },
                { id: "CUT_LIST", label: "لیست برش و نوار ۴ لبه", icon: FileSpreadsheet },
                { id: "HARDWARE", label: "یراق‌آلات و کاتالوگ بلوم", icon: Wrench },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id as typeof activeTab)}
                    className={cn(
                      "flex items-center gap-1.5 rounded-md px-2.5 py-1 font-bold text-[11px] transition-colors",
                      isActive ? "bg-violet-600 text-white" : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    <Icon className="size-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-xs">
              {activeTab === "3D" && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDoorsOpen((v) => !v)}
                    className="h-7 text-[10px] gap-1 font-bold"
                  >
                    {doorsOpen ? <DoorOpen className="size-3.5 text-violet-600" /> : <DoorClosed className="size-3.5" />}
                    <span>{doorsOpen ? "بستن درب‌ها" : "باز کردن درب‌ها"}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setRotX(-15);
                      setRotY(35);
                      setZoom(1);
                      setExplodeFactor(0);
                    }}
                    className="h-7 text-[10px]"
                    title="بازنشانی زاویه دید"
                  >
                    <RotateCcw className="size-3.5" />
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="flex-1 p-4 min-h-[460px] flex flex-col justify-center">
            {/* ۱. نمای سه‌بعدی تعاملی */}
            {activeTab === "3D" && (
              <div className="space-y-3 flex-1 flex flex-col">
                <div
                  className="relative flex-1 w-full min-h-[380px] rounded-xl bg-gradient-to-b from-slate-900 to-slate-950 overflow-hidden cursor-grab active:cursor-grabbing select-none flex items-center justify-center"
                  onMouseDown={(e) => {
                    isDragging.current = true;
                    lastMousePos.current = { x: e.clientX, y: e.clientY };
                  }}
                  onMouseMove={(e) => {
                    if (!isDragging.current) return;
                    const dx = e.clientX - lastMousePos.current.x;
                    const dy = e.clientY - lastMousePos.current.y;
                    setRotY((prev) => prev + dx * 0.5);
                    setRotX((prev) => Math.max(-80, Math.min(80, prev - dy * 0.5)));
                    lastMousePos.current = { x: e.clientX, y: e.clientY };
                  }}
                  onMouseUp={() => {
                    isDragging.current = false;
                  }}
                  onMouseLeave={() => {
                    isDragging.current = false;
                  }}
                >
                  {/* شبکه شطرنجی کف */}
                  <div className="absolute inset-0 opacity-15 pointer-events-none bg-[radial-gradient(#94a3b8_1px,transparent_1px)] [background-size:16px_16px]" />

                  {/* صحنه سه‌بعدی CSS 3D Transforms */}
                  <div
                    style={{
                      transform: `perspective(1200px) scale(${zoom}) rotateX(${rotX}deg) rotateY(${rotY}deg)`,
                      transformStyle: "preserve-3d",
                      transition: isDragging.current ? "none" : "transform 0.15s ease-out",
                    }}
                    className="relative size-0 flex items-center justify-center pointer-events-none"
                  >
                    {parts3D.map((part) => {
                      const ex = explodeFactor;
                      const [posX, posY, posZ] = part.pos;
                      const [szW, szH, szD] = part.size;
                      const [dirX, dirY, dirZ] = part.explodeDir;

                      // محاسبه انیمیشن بازشوی درب
                      let rotDoor = 0;
                      let slideDrawer = 0;
                      if (doorsOpen && part.isFront) {
                        if (part.swing === "LEFT") rotDoor = -105;
                        else if (part.swing === "RIGHT") rotDoor = 105;
                        else if (part.swing === "DRAWER") slideDrawer = part.drawerSlide ?? 20;
                      }

                      const finalX = (posX + dirX * ex) * 4;
                      const finalY = (-posY + dirY * ex) * 4;
                      const finalZ = (posZ + dirZ * ex + slideDrawer) * 4;
                      const isSelected = selectedPartKey === part.id;

                      return (
                        <div
                          key={part.id}
                          style={{
                            width: `${szW * 4}px`,
                            height: `${szH * 4}px`,
                            position: "absolute",
                            transform: `translate3d(${finalX}px, ${finalY}px, ${finalZ}px) rotateY(${rotDoor}deg)`,
                            transformOrigin: part.swing === "LEFT" ? "left center" : part.swing === "RIGHT" ? "right center" : "center center",
                            transformStyle: "preserve-3d",
                            backgroundColor: part.color,
                            border: isSelected ? "2px solid #a855f7" : "1px solid rgba(15, 23, 42, 0.4)",
                            boxShadow: "0 4px 12px rgba(0,0,0,0.25)",
                            borderRadius: "2px",
                            pointerEvents: "auto",
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedPartKey(part.id);
                          }}
                          className="transition-all duration-200 hover:brightness-110 flex items-center justify-center"
                          title={`${part.nameFa} (${Math.round(szW * 10)}×${Math.round(szH * 10)} mm)`}
                        >
                          <span className="text-[8px] font-mono font-bold text-slate-800 opacity-60 pointer-events-none select-none">
                            {part.nameFa.slice(0, 10)}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* شناور قطعه انتخابی */}
                  {selectedPartKey && (
                    <div className="absolute bottom-3 right-3 rounded-lg border border-violet-500/40 bg-slate-900/90 p-2.5 text-xs text-white shadow-lg backdrop-blur">
                      <div className="font-bold flex items-center gap-1.5 text-violet-400">
                        <CheckCircle2 className="size-3.5" />
                        <span>قطعهٔ انتخابی: {parts3D.find((p) => p.id === selectedPartKey)?.nameFa}</span>
                      </div>
                      <div className="text-[10px] text-slate-300 mt-1 font-mono" dir="ltr">
                        شناسه: {selectedPartKey}
                      </div>
                    </div>
                  )}
                </div>

                {/* نوار لغزنده نمای انفجاری و زوم */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-muted/20 p-2 rounded-xl text-xs">
                  <div className="flex items-center gap-2">
                    <Split className="size-3.5 text-muted-foreground shrink-0" />
                    <span className="text-[11px] font-bold text-muted-foreground shrink-0">نمای انفجاری:</span>
                    <Slider
                      value={[explodeFactor]}
                      onValueChange={(val) => setExplodeFactor(val[0])}
                      min={0}
                      max={1}
                      step={0.01}
                      className="flex-1"
                    />
                    <span className="font-mono text-[10px] w-8 text-center">{Math.round(explodeFactor * 100)}%</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Maximize2 className="size-3.5 text-muted-foreground shrink-0" />
                    <span className="text-[11px] font-bold text-muted-foreground shrink-0">بزرگ‌نمایی:</span>
                    <Slider
                      value={[zoom]}
                      onValueChange={(val) => setZoom(val[0])}
                      min={0.5}
                      max={2}
                      step={0.05}
                      className="flex-1"
                    />
                    <span className="font-mono text-[10px] w-8 text-center">{zoom.toFixed(2)}x</span>
                  </div>
                </div>
              </div>
            )}

            {/* ۲. نقشه ارتوگرافیک مهندسی (CAD 2D Blueprint) */}
            {activeTab === "CAD" && (
              <div className="space-y-3 flex-1 flex flex-col items-center justify-center">
                <div className="w-full max-w-xl aspect-[4/3] rounded-xl border bg-slate-950 p-4 relative overflow-hidden flex items-center justify-center">
                  <svg
                    viewBox={`-50 -50 ${widthMm + 100} ${heightMm + 100}`}
                    className="w-full h-full text-slate-100"
                    style={{ maxHeight: "400px" }}
                  >
                    {/* کادر بدنه یونیت */}
                    <rect
                      x={0}
                      y={0}
                      width={widthMm}
                      height={bodyHeightMm}
                      fill="none"
                      stroke="#94a3b8"
                      strokeWidth={2}
                    />

                    {/* پهلوهای چپ و راست */}
                    <rect
                      x={0}
                      y={0}
                      width={carcassThicknessMm}
                      height={bodyHeightMm}
                      fill="#334155"
                      stroke="#64748b"
                      strokeWidth={1}
                    />
                    <rect
                      x={widthMm - carcassThicknessMm}
                      y={0}
                      width={carcassThicknessMm}
                      height={bodyHeightMm}
                      fill="#334155"
                      stroke="#64748b"
                      strokeWidth={1}
                    />

                    {/* کف و طاق */}
                    <rect
                      x={carcassThicknessMm}
                      y={bodyHeightMm - carcassThicknessMm}
                      width={innerWidthMm}
                      height={carcassThicknessMm}
                      fill="#475569"
                    />
                    <rect
                      x={carcassThicknessMm}
                      y={0}
                      width={innerWidthMm}
                      height={carcassThicknessMm}
                      fill="#475569"
                    />

                    {/* طبقات */}
                    {Array.from({ length: shelfCount + fixedShelfCount }).map((_, s) => {
                      const totalDiv = shelfCount + fixedShelfCount + 1;
                      const sY = Math.round((bodyHeightMm * (s + 1)) / totalDiv);
                      return (
                        <g key={s}>
                          <rect
                            x={carcassThicknessMm + 1}
                            y={sY - carcassThicknessMm / 2}
                            width={shelfWidthMm}
                            height={carcassThicknessMm}
                            fill="#64748b"
                            stroke="#cbd5e1"
                            strokeDasharray="4 2"
                          />
                          <text
                            x={widthMm / 2}
                            y={sY - 4}
                            fill="#94a3b8"
                            fontSize={12}
                            textAnchor="middle"
                            fontFamily="monospace"
                          >
                            طبقه {s + 1} ({shelfWidthMm} mm)
                          </text>
                        </g>
                      );
                    })}

                    {/* خطوط اندازه بیرونی W */}
                    <line x1={0} y1={-25} x2={widthMm} y2={-25} stroke="#38bdf8" strokeWidth={1.5} />
                    <line x1={0} y1={-30} x2={0} y2={-15} stroke="#38bdf8" strokeWidth={1.5} />
                    <line x1={widthMm} y1={-30} x2={widthMm} y2={-15} stroke="#38bdf8" strokeWidth={1.5} />
                    <text
                      x={widthMm / 2}
                      y={-32}
                      fill="#38bdf8"
                      fontSize={16}
                      fontWeight="bold"
                      textAnchor="middle"
                      fontFamily="monospace"
                    >
                      W = {widthMm} mm
                    </text>

                    {/* خط اندازه مفید داخلی */}
                    <line
                      x1={carcassThicknessMm}
                      y1={bodyHeightMm / 2}
                      x2={widthMm - carcassThicknessMm}
                      y2={bodyHeightMm / 2}
                      stroke="#4ade80"
                      strokeWidth={1.5}
                      strokeDasharray="3 3"
                    />
                    <text
                      x={widthMm / 2}
                      y={bodyHeightMm / 2 - 8}
                      fill="#4ade80"
                      fontSize={15}
                      fontWeight="bold"
                      textAnchor="middle"
                      fontFamily="monospace"
                    >
                      فضای مفید بین پهلوها: {innerWidthMm} mm
                    </text>

                    {/* خط اندازه ارتفاع H */}
                    <line x1={widthMm + 25} y1={0} x2={widthMm + 25} y2={bodyHeightMm} stroke="#38bdf8" strokeWidth={1.5} />
                    <line x1={widthMm + 20} y1={0} x2={widthMm + 30} y2={0} stroke="#38bdf8" strokeWidth={1.5} />
                    <line x1={widthMm + 20} y1={bodyHeightMm} x2={widthMm + 30} y2={bodyHeightMm} stroke="#38bdf8" strokeWidth={1.5} />
                    <text
                      x={widthMm + 35}
                      y={bodyHeightMm / 2}
                      fill="#38bdf8"
                      fontSize={14}
                      fontWeight="bold"
                      fontFamily="monospace"
                    >
                      H = {bodyHeightMm} mm
                    </text>
                  </svg>
                </div>
              </div>
            )}

            {/* ۳. لیست مهندسی برش و نوار ۴ لبه */}
            {activeTab === "CUT_LIST" && (
              <div className="space-y-3 flex-1 flex flex-col overflow-x-auto text-xs">
                <table className="w-full border-collapse border text-start">
                  <thead>
                    <tr className="bg-muted/50 border-b">
                      <th className="p-2 border">ردیف</th>
                      <th className="p-2 border">نام قطعه</th>
                      <th className="p-2 border">دسته</th>
                      <th className="p-2 border">طول نهایی (L)</th>
                      <th className="p-2 border">عرض نهایی (W)</th>
                      <th className="p-2 border">ضخامت</th>
                      <th className="p-2 border">تعداد</th>
                      <th className="p-2 border">رگه</th>
                      <th className="p-2 border">نوار L1 / L2</th>
                      <th className="p-2 border">نوار W1 / W2</th>
                    </tr>
                  </thead>
                  <tbody>
                    {unitBuild?.parts
                      .filter((p) => p.category !== "HARDWARE")
                      .map((part, idx) => (
                        <tr key={part.key} className="border-b hover:bg-muted/20">
                          <td className="p-2 border text-center font-mono">{idx + 1}</td>
                          <td className="p-2 border font-bold">{part.name}</td>
                          <td className="p-2 border">
                            <Badge variant="outline" className="text-[10px]">
                              {part.category}
                            </Badge>
                          </td>
                          <td className="p-2 border font-mono font-bold">{part.final.lengthMm} mm</td>
                          <td className="p-2 border font-mono font-bold">{part.final.widthMm} mm</td>
                          <td className="p-2 border font-mono">{part.final.thicknessMm} mm</td>
                          <td className="p-2 border font-bold text-center">{part.quantityPerUnit * unitCount}</td>
                          <td className="p-2 border text-muted-foreground">{part.grain}</td>
                          <td className="p-2 border font-mono text-[10px]">
                            {part.edge.L1 || "-"} / {part.edge.L2 || "-"}
                          </td>
                          <td className="p-2 border font-mono text-[10px]">
                            {part.edge.W1 || "-"} / {part.edge.W2 || "-"}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* ۴. یراق‌آلات و کاتالوگ بلوم */}
            {activeTab === "HARDWARE" && (
              <div className="space-y-4 flex-1 flex flex-col text-xs leading-relaxed">
                <div className="rounded-xl border bg-muted/10 p-3 space-y-2">
                  <h4 className="font-black text-sm flex items-center gap-1.5 text-foreground">
                    <Wrench className="size-4 text-violet-600" />
                    انتخاب مهندسی یراق‌آلات (کاتالوگ بلوم ۲۰۲۴/۲۰۲۵)
                  </h4>
                  <p className="text-muted-foreground text-[11px]">
                    بر اساس ابعاد خالص، وزن فیزیکی و فاکتور توان (Power Factor).
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* لولاهای بلوم */}
                  <div className="rounded-xl border p-3 bg-card space-y-2">
                    <span className="font-bold block text-foreground">لولا‌های درب (CLIP top BLUMOTION 110°)</span>
                    <div className="text-[11px] text-muted-foreground space-y-1">
                      <div>
                        وزن محاسبه‌شده هر لنگه:{" "}
                        <strong className="text-foreground">
                          {calculatePartWeightKg(doorWidthMm, bodyHeightMm, frontThicknessMm).weightKg} kg
                        </strong>
                      </div>
                      <div>
                        تعداد لولای مجاز برای هر درب:{" "}
                        <strong className="text-emerald-600 font-bold">
                          {calculateBlumHingeCount(bodyHeightMm, 4).count} عدد
                        </strong>
                      </div>
                      <div>قطر کاسه گازور: ۳۵mm · عمق: ۱۳mm · الگوی مته: ۴۵/۹.۵</div>
                    </div>
                  </div>

                  {/* ریل‌های کشو یا جک بالابر */}
                  <div className="rounded-xl border p-3 bg-card space-y-2">
                    {selectedType === "WALL" ? (
                      <>
                        <span className="font-bold block text-foreground">جک بالابر اونتوس (AVENTOS HF/HK)</span>
                        {(() => {
                          const evalHf = evaluateBlumAventosLift("AVENTOS_HF", bodyHeightMm, widthMm, frontThicknessMm);
                          return (
                            <div className="text-[11px] text-muted-foreground space-y-1">
                              <div>
                                فاکتور توان (Power Factor):{" "}
                                <strong className="font-mono text-foreground">{evalHf.powerFactor}</strong>
                              </div>
                              <div>
                                مکانیزم انتخابی:{" "}
                                <strong className="text-emerald-600 font-bold">
                                  {evalHf.selectedMechanism?.nameFa || "خارج از محدوده"}
                                </strong>
                              </div>
                              <div className="text-[10px] text-slate-500">{evalHf.message}</div>
                            </div>
                          );
                        })()}
                      </>
                    ) : (
                      <>
                        <span className="font-bold block text-foreground">ریل کشو بلوم (TANDEMBOX antaro)</span>
                        {(() => {
                          const runner = selectBlumRunnerLength(depthMm, carcassThicknessMm, backThicknessMm, backMode);
                          return (
                            <div className="text-[11px] text-muted-foreground space-y-1">
                              <div>
                                طول نامی استاندارد ریل:{" "}
                                <strong className="font-mono text-foreground">{runner.nominalLengthMm} mm</strong>
                              </div>
                              <div>
                                حداقل عمق داخلی یونیت موردنیاز:{" "}
                                <strong className="font-mono text-foreground">
                                  {runner.minInternalDepthRequiredMm} mm
                                </strong>
                              </div>
                              <div className="text-[10px] text-emerald-600 font-bold">{runner.reason}</div>
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
