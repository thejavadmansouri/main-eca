"use client";

import { planDoorOperations } from "@/lib/wood-door-operations";
import { FacadeEditor, type Facade } from "./facade-editor";
import { DesignGallery, type DesignLibraryPart } from "./design-gallery";
import { DesignPreview, STANDARD_CABINET_DOOR_REF } from "./design-preview";
import type { CncOperation, DesignBuild } from "@/lib/design-library/types";
import * as React from "react";
import {
  Box,
  Boxes,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  Download,
  Eye,
  FileSpreadsheet,
  Info,
  Layers,
  LayoutGrid,
  Maximize2,
  Package,
  PackagePlus,
  Percent,
  Plus,
  RefreshCw,
  RotateCw,
  Ruler,
  Scissors,
  Share2,
  ShieldAlert,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Split,
  Trash2,
  Truck,
  Warehouse,
  Wrench,
  Zap,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { faToEn, money, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Cabinet3DExplodedViewer } from "./cabinet-3d-exploded-viewer";
import { ContextualNotice } from "./order-wizard-guide";
import { ProductSearchSelect } from "@/components/product-search-select";
import type { Product } from "@/lib/types";
import { CabinetUnitConfigurator } from "./cabinet-unit-configurator";

export type ProductType = "" | "CABINET" | "DOOR" | "CLOSET" | "DESK" | "CUSTOM";
export type DimensionInputMode = "MANUAL" | "EXCEL" | "DESIGNER_PORTAL" | "UNIT_PRESETS" | "UNIT_BUILDER";
export type PricingMethod = "BOM_ENGINEERING" | "LINEAR_METER";
export type TechnicalReadinessStatus = ""
  | "READY_DESIGN"
  | "COLLABORATOR_DIMENSIONS"
  | "NEEDS_MEASUREMENT"
  | "PRELIMINARY_ESTIMATE";

export interface CustomPartItem {
  notes?: string;
  isCnc?: boolean;
  section?: ProductType;
  facade?: Facade;
  thicknessMm?: number;
  id: string;
  name: string;
  lengthMm: number;
  widthMm: number;
  count: number;
  price?: number;
  partType?: "CARCASS" | "DOOR" | "DRAWER" | "BACK" | "SHELF" | "RAIL" | "GLASS" | "CUSTOM";
  material?: string;
  rawMaterial?: string;
  materialProductId?: string;
  edgeL1?: string;
  edgeL2?: string;
  edgeW1?: string;
  edgeW2?: string;
  grain?: "VERTICAL" | "HORIZONTAL" | "NONE";
  isFromOffcut?: boolean;
  /** نسخهٔ ثابت شناسنامهٔ طراحی و ساخت (فقط برای قطعات کتابخانه) */
  design?: DesignBuild;
  designInstanceId?: string;
  designPartKey?: string;
  designWorkFace?: "FRONT" | "BACK" | "EDGE";
  designOps?: CncOperation[];
  designRoute?: DesignBuild["routes"][number] | null;
  designStatus?: string;
  /** تیراژ مستقل طرح در `count` حساب شده؛ از ضرب مجدد تیراژ بخش معاف است. */
  ignoreSectionRun?: boolean;
  sheetNestable?: boolean;
  // فیلدهای نسخهٔ طرح که از AppliedDesignPart همراه ردیف می‌آیند (مسیر تولید/اپراتور)
  unitRun?: number;
  quantityPerUnit?: number;
  materialCore?: string;
  partCategory?: import("@/lib/design-library/types").PartCategory;
  designSnapshot?: import("@/lib/design-library/types").DesignPartSnapshot;
  glassSpec?: import("@/lib/design-library/types").GlassSpec;
  installMeta?: import("@/lib/design-library/types").PartInstallMeta;
  sharedGroupKey?: string;
  unitName?: string;
}

export interface UnitPreset {
  id: string;
  category: "BASE" | "WALL" | "TALL" | "DOOR";
  title: string;
  subtitle: string;
  widthMm: number;
  heightMm: number;
  depthMm: number;
  iconName: string;
  badge?: string;
  // قطعات تفکیکی استاندارد نجاری
  generateParts: (width: number, height: number, depth: number) => Omit<CustomPartItem, "id">[];
}

// کتابخانه یونیت‌های استاندارد نجاری و کابینت‌سازی (مشابه IMOS و PolyBoard)
export const UNIT_PRESETS: UnitPreset[] = [
  // ─── یونیت‌های زمینی (Base) ───
  {
    id: "base-2door-80",
    category: "BASE",
    title: "یونیت زمینی دو درب",
    subtitle: "عرض ۸۰ سانت استاندارد",
    widthMm: 800,
    heightMm: 720,
    depthMm: 550,
    iconName: "LayoutGrid",
    badge: "پرفروش",
    generateParts: (W, H, D) => [
      { name: `بدنه چپ زمینی (${W}cm)`, lengthMm: H, widthMm: D, count: 1, partType: "CARCASS", grain: "VERTICAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `بدنه راست زمینی (${W}cm)`, lengthMm: H, widthMm: D, count: 1, partType: "CARCASS", grain: "VERTICAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `کف یونیت زمینی (${W}cm)`, lengthMm: W - 32, widthMm: D, count: 1, partType: "CARCASS", grain: "HORIZONTAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `قیدهای بالا زمینی (${W}cm)`, lengthMm: W - 32, widthMm: 80, count: 2, partType: "RAIL", grain: "HORIZONTAL", edgeL1: "-", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `طبقه متحرک زمینی (${W}cm)`, lengthMm: W - 34, widthMm: D - 20, count: 1, partType: "SHELF", grain: "HORIZONTAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `فیبر پشت‌بند ۳ میل (${W}cm)`, lengthMm: H - 5, widthMm: W - 5, count: 1, partType: "BACK", material: "فیبر ۳ میل سفید پرینتی" },
      { name: `درب زمینی چپ (${W}cm)`, lengthMm: H - 4, widthMm: Math.round(W / 2) - 4, count: 1, partType: "DOOR", grain: "VERTICAL", edgeL1: "PVC 2mm", edgeL2: "PVC 2mm", edgeW1: "PVC 2mm", edgeW2: "PVC 2mm" },
      { name: `درب زمینی راست (${W}cm)`, lengthMm: H - 4, widthMm: Math.round(W / 2) - 4, count: 1, partType: "DOOR", grain: "VERTICAL", edgeL1: "PVC 2mm", edgeL2: "PVC 2mm", edgeW1: "PVC 2mm", edgeW2: "PVC 2mm" },
    ],
  },
  {
    id: "base-3drawer-60",
    category: "BASE",
    title: "یونیت زمینی ۳ کشو",
    subtitle: "ریل تاندم باکس آرام‌بند (عرض ۶۰)",
    widthMm: 600,
    heightMm: 720,
    depthMm: 550,
    iconName: "Boxes",
    badge: "مدرن",
    generateParts: (W, H, D) => [
      { name: `بدنه چپ کشودار (${W}cm)`, lengthMm: H, widthMm: D, count: 1, partType: "CARCASS", grain: "VERTICAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `بدنه راست کشودار (${W}cm)`, lengthMm: H, widthMm: D, count: 1, partType: "CARCASS", grain: "VERTICAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `کف یونیت کشو (${W}cm)`, lengthMm: W - 32, widthMm: D, count: 1, partType: "CARCASS", grain: "HORIZONTAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `نمای کشو کوچک بالا (${W}cm)`, lengthMm: 140, widthMm: W - 4, count: 1, partType: "DOOR", grain: "HORIZONTAL", edgeL1: "PVC 2mm", edgeL2: "PVC 2mm", edgeW1: "PVC 2mm", edgeW2: "PVC 2mm" },
      { name: `نمای کشو دیپ متوسط (${W}cm)`, lengthMm: 284, widthMm: W - 4, count: 1, partType: "DOOR", grain: "HORIZONTAL", edgeL1: "PVC 2mm", edgeL2: "PVC 2mm", edgeW1: "PVC 2mm", edgeW2: "PVC 2mm" },
      { name: `نمای کشو دیپ بزرگ (${W}cm)`, lengthMm: 284, widthMm: W - 4, count: 1, partType: "DOOR", grain: "HORIZONTAL", edgeL1: "PVC 2mm", edgeL2: "PVC 2mm", edgeW1: "PVC 2mm", edgeW2: "PVC 2mm" },
      { name: `باکس داخلی کشوها (ست ۳ عددی)`, lengthMm: 500, widthMm: W - 90, count: 3, partType: "DRAWER" },
    ],
  },
  {
    id: "base-sink-90",
    category: "BASE",
    title: "یونیت زیر سینک ضدآب",
    subtitle: "بدنه تمام PVC فومیزه ۱۶ میل",
    widthMm: 900,
    heightMm: 720,
    depthMm: 550,
    iconName: "Warehouse",
    badge: "ضدآب PVC",
    generateParts: (W, H, D) => [
      { name: `بدنه چپ PVC زیرسینک (${W}cm)`, lengthMm: H, widthMm: D, count: 1, partType: "CARCASS", material: "PVC فومیزه ۱۶ میل ضدآب", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `بدنه راست PVC زیرسینک (${W}cm)`, lengthMm: H, widthMm: D, count: 1, partType: "CARCASS", material: "PVC فومیزه ۱۶ میل ضدآب", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `کف PVC زیرسینک شیب‌دار (${W}cm)`, lengthMm: W - 32, widthMm: D, count: 1, partType: "CARCASS", material: "PVC فومیزه ۱۶ میل ضدآب", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `قید فلزی آلومینیومی تقویت سینک`, lengthMm: W - 32, widthMm: 60, count: 2, partType: "RAIL" },
      { name: `درب ضدآب زیرسینک چپ`, lengthMm: H - 4, widthMm: Math.round(W / 2) - 4, count: 1, partType: "DOOR", edgeL1: "PVC 2mm", edgeL2: "PVC 2mm", edgeW1: "PVC 2mm", edgeW2: "PVC 2mm" },
      { name: `درب ضدآب زیرسینک راست`, lengthMm: H - 4, widthMm: Math.round(W / 2) - 4, count: 1, partType: "DOOR", edgeL1: "PVC 2mm", edgeL2: "PVC 2mm", edgeW1: "PVC 2mm", edgeW2: "PVC 2mm" },
    ],
  },

  // ─── یونیت‌های هوایی (Wall) ───
  {
    id: "wall-2door-90",
    category: "WALL",
    title: "یونیت هوایی دو درب",
    subtitle: "ارتفاع ۹۰ سانت + ۲ طبقه متحرک",
    widthMm: 800,
    heightMm: 900,
    depthMm: 320,
    iconName: "LayoutGrid",
    badge: "هوایی",
    generateParts: (W, H, D) => [
      { name: `بدنه چپ هوایی بلند (${W}cm)`, lengthMm: H, widthMm: D, count: 1, partType: "CARCASS", grain: "VERTICAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `بدنه راست هوایی بلند (${W}cm)`, lengthMm: H, widthMm: D, count: 1, partType: "CARCASS", grain: "VERTICAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `طاق بالای هوایی (${W}cm)`, lengthMm: W - 32, widthMm: D, count: 1, partType: "CARCASS", grain: "HORIZONTAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `کف زیر هوایی (${W}cm)`, lengthMm: W - 32, widthMm: D, count: 1, partType: "CARCASS", grain: "HORIZONTAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `طبقات متحرک هوایی (${W}cm)`, lengthMm: W - 34, widthMm: D - 15, count: 2, partType: "SHELF", grain: "HORIZONTAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `فیبر پشت‌بند هوایی (${W}cm)`, lengthMm: H - 5, widthMm: W - 5, count: 1, partType: "BACK", material: "فیبر ۳ میل سفید پرینتی" },
      { name: `درب هوایی ۹۰ سانت چپ`, lengthMm: H - 4, widthMm: Math.round(W / 2) - 4, count: 1, partType: "DOOR", grain: "VERTICAL", edgeL1: "PVC 2mm", edgeL2: "PVC 2mm", edgeW1: "PVC 2mm", edgeW2: "PVC 2mm" },
      { name: `درب هوایی ۹۰ سانت راست`, lengthMm: H - 4, widthMm: Math.round(W / 2) - 4, count: 1, partType: "DOOR", grain: "VERTICAL", edgeL1: "PVC 2mm", edgeL2: "PVC 2mm", edgeW1: "PVC 2mm", edgeW2: "PVC 2mm" },
    ],
  },
  {
    id: "wall-dish-rack-90",
    category: "WALL",
    title: "یونیت آبچکان استیل",
    subtitle: "عرض ۹۰ سانت کف استیل بازشو",
    widthMm: 900,
    heightMm: 720,
    depthMm: 320,
    iconName: "Warehouse",
    badge: "آبچکان",
    generateParts: (W, H, D) => [
      { name: `بدنه چپ یونیت آبچکان (${W}cm)`, lengthMm: H, widthMm: D, count: 1, partType: "CARCASS", grain: "VERTICAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `بدنه راست یونیت آبچکان (${W}cm)`, lengthMm: H, widthMm: D, count: 1, partType: "CARCASS", grain: "VERTICAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `طاق بالای یونیت آبچکان (${W}cm)`, lengthMm: W - 32, widthMm: D, count: 1, partType: "CARCASS", grain: "HORIZONTAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `درب جکی آبچکان (Aventos)`, lengthMm: H - 4, widthMm: W - 4, count: 1, partType: "DOOR", grain: "HORIZONTAL", edgeL1: "PVC 2mm", edgeL2: "PVC 2mm", edgeW1: "PVC 2mm", edgeW2: "PVC 2mm" },
      { name: `پشت‌بند شیارخور آبچکان`, lengthMm: H - 5, widthMm: W - 5, count: 1, partType: "BACK", material: "فیبر ۳ میل ضدآب" },
    ],
  },

  // ─── یونیت‌های قدی (Tall) ───
  {
    id: "tall-pantry-60",
    category: "TALL",
    title: "کمد قدی سوپرمارکت",
    subtitle: "ارتفاع ۲۴۰ × عرض ۶۰ سانت اکسسوری",
    widthMm: 600,
    heightMm: 2400,
    depthMm: 580,
    iconName: "Building2",
    badge: "کمد قدی",
    generateParts: (W, H, D) => [
      { name: `بدنه چپ کمد قدی (${W}cm)`, lengthMm: H, widthMm: D, count: 1, partType: "CARCASS", grain: "VERTICAL", edgeL1: "PVC 2mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `بدنه راست کمد قدی (${W}cm)`, lengthMm: H, widthMm: D, count: 1, partType: "CARCASS", grain: "VERTICAL", edgeL1: "PVC 2mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `طاق بالای کمد قدی (${W}cm)`, lengthMm: W - 32, widthMm: D, count: 1, partType: "CARCASS", grain: "HORIZONTAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `کف کمد قدی (${W}cm)`, lengthMm: W - 32, widthMm: D, count: 1, partType: "CARCASS", grain: "HORIZONTAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `طبقه میانی قید فیکس کمد`, lengthMm: W - 32, widthMm: D, count: 1, partType: "CARCASS", grain: "HORIZONTAL", edgeL1: "PVC 1mm", edgeL2: "-", edgeW1: "-", edgeW2: "-" },
      { name: `درب قدی سوپرمارکت بالا`, lengthMm: 1500, widthMm: W - 4, count: 1, partType: "DOOR", grain: "VERTICAL", edgeL1: "PVC 2mm", edgeL2: "PVC 2mm", edgeW1: "PVC 2mm", edgeW2: "PVC 2mm" },
      { name: `درب قدی سوپرمارکت پایین`, lengthMm: 880, widthMm: W - 4, count: 1, partType: "DOOR", grain: "VERTICAL", edgeL1: "PVC 2mm", edgeL2: "PVC 2mm", edgeW1: "PVC 2mm", edgeW2: "PVC 2mm" },
      { name: `فیبر پشت‌بند دوبل قدی`, lengthMm: H - 10, widthMm: W - 10, count: 1, partType: "BACK", material: "فیبر ۳ میل سفید پرینتی" },
    ],
  },

  // ─── درب‌ها (Doors) ───
  {
    id: "door-frameless-90",
    category: "DOOR",
    title: "درب فریم‌لس اتاقی",
    subtitle: "چهارچوب مخفی + قفل مگنتی بونومی",
    widthMm: 900,
    heightMm: 2150,
    depthMm: 45,
    iconName: "Boxes",
    badge: "فریم‌لس VIP",
    generateParts: (W, H, D) => [
      { name: `لنگه درب فریم‌لس پلی‌اورتان (${W}×${H})`, lengthMm: H, widthMm: W, count: 1, partType: "DOOR", grain: "VERTICAL", edgeL1: "PVC 2mm", edgeL2: "PVC 2mm", edgeW1: "PVC 2mm", edgeW2: "PVC 2mm" },
      { name: `چهارچوب مخفی آلومینیومی آنادایز`, lengthMm: H + 30, widthMm: 80, count: 2, partType: "RAIL" },
      { name: `سردر چهارچوب مخفی آلومینیومی`, lengthMm: W + 20, widthMm: 80, count: 1, partType: "RAIL" },
      { name: `کلاف چوب روسی اشباع خشک‌کن`, lengthMm: H - 50, widthMm: 60, count: 2, partType: "CARCASS" },
    ],
  },
];

interface Step2SmartProductConfiguratorProps {
  designParts:CustomPartItem[]; sectionRuns:Record<string,number>; setRun:(t:ProductType,n:number)=>void;
  sections: ProductType[]; allParts: CustomPartItem[]; removeSection:(t:ProductType)=>void; deskDims:number[]; setDeskDims:((v:number)=>void)[];
  productType: ProductType;
  setProductType: (t: ProductType) => void;
  customUnits: CustomPartItem[];
  setCustomUnits: React.Dispatch<React.SetStateAction<CustomPartItem[]>>;
  baseLengthM: number;
  setBaseLengthM: (v: number) => void;
  wallLengthM: number;
  setWallLengthM: (v: number) => void;
  totalMeters: number;
  bodyMaterial: string;
  setBodyMaterial: (v: string) => void;
  doorMaterial: string;
  setDoorMaterial: (v: string) => void;
  edgePvc: string;
  setEdgePvc: (v: string) => void;
  hardwareBrand: string;
  setHardwareBrand: (v: string) => void;
  countertopType: string;
  setCountertopType: (v: string) => void;
  // مشخصات درب و کمد
  doorHeightMm: number;
  setDoorHeightMm: (v: number) => void;
  doorWidthMm: number;
  setDoorWidthMm: (v: number) => void;
  doorThicknessMm: number;
  setDoorThicknessMm: (v: number) => void;
  doorCount: number;
  setDoorCount: (v: number) => void;
  doorSwing: "RIGHT" | "LEFT" | "DOUBLE";
  setDoorSwing: (v: "RIGHT" | "LEFT" | "DOUBLE") => void;
  closetLengthM: number;
  setClosetLengthM: (v: number) => void;
  closetHeightM: number;
  setClosetHeightM: (v: number) => void;
  closetDepthCm: number;
  setClosetDepthCm: (v: number) => void;
  // ضایعات و صرفه‌جویی
  // باز کردن مودال بهینه‌ساز برش
  onOpenNestingModal: () => void;
  projectTitle: string;
  // محاسبات و تحلیل پرتی
  nestingAnalysis: ReturnType<typeof import("@/lib/wood-sheet-plan").planSheets>;
  technicalReadinessStatus?: TechnicalReadinessStatus;
  setTechnicalReadinessStatus?: (status: TechnicalReadinessStatus) => void;
  /** مجوز ذخیرهٔ الگوی جدید کارگاه روی کتابخانهٔ سرور */
  canManageDesignLibrary?: boolean;
}

export function Step2SmartProductConfigurator(props: Step2SmartProductConfiguratorProps) {
  const {
    productType,
    setProductType,
    customUnits,
    setCustomUnits,
    baseLengthM,
    setBaseLengthM,
    wallLengthM,
    setWallLengthM,
    totalMeters,
    bodyMaterial,
    setBodyMaterial,
    doorMaterial,
    setDoorMaterial,
    edgePvc,
    setEdgePvc,
    hardwareBrand,
    setHardwareBrand,
    countertopType,
    setCountertopType,
    doorHeightMm,
    setDoorHeightMm,
    doorWidthMm,
    setDoorWidthMm,
    doorThicknessMm,
    setDoorThicknessMm,
    doorCount,
    setDoorCount,
    doorSwing,
    setDoorSwing,
    closetLengthM,
    setClosetLengthM,
    closetHeightM,
    setClosetHeightM,
    closetDepthCm,
    setClosetDepthCm,
    onOpenNestingModal,
    projectTitle,
    nestingAnalysis,
    technicalReadinessStatus = "",
    setTechnicalReadinessStatus,
    canManageDesignLibrary = false,
  } = props;

  const labels: Record<ProductType,string>={"":"",CABINET:"کابینت آشپزخانه",DOOR:"درب اتاق و لابی",CLOSET:"کمد و کلوزت",DESK:"میز",CUSTOM:"سازه سفارشی"};
  const [previewTarget,setPreviewTarget]=React.useState<HTMLDivElement|null>(null);
  // حالت گالری طراحی؛ جای فرم دستی را در ستون راست می‌گیرد و پیش‌نمایش را به ستون چپ می‌فرستد.
  const [designMode, setDesignMode] = React.useState(false);
  // ویرایش طراحی قبلی داخل همان سفارش (بدون ایجاد ردیف تکراری)
  const [editingDesign, setEditingDesign] = React.useState<{
    instanceId: string;
    templateCode: string;
    params: Record<string, import("@/lib/design-library/types").ParamValue>;
    leafConfigs?: Record<string, import("@/lib/design-library/types").UnitLeafConfig>;
    unitRun: number;
    unitName: string;
  } | null>(null);
  // انتخابگر حالت ورود ابعاد
  const [inputMode, setInputMode] = React.useState<DimensionInputMode>("UNIT_BUILDER");
  // متن اکسل جهت Paste
  const [excelPasteText, setExcelPasteText] = React.useState("");

  // فیلدهای دستی قطعه جدید
  const doorOps = React.useMemo(() => planDoorOperations(props.allParts, nestingAnalysis), [props.allParts, nestingAnalysis]);
  const [newPartName, setNewPartName] = React.useState("");
  const [newPartLength, setNewPartLength] = React.useState<number | "">("");
  const [newPartWidth, setNewPartWidth] = React.useState<number | "">("");
  const [newPartCount, setNewPartCount] = React.useState<number>(1);
  const [newPartType, setNewPartType] = React.useState<CustomPartItem["partType"]>("CARCASS");

  // افزودن قطعه دستی
  const handleAddManualPart = () => {
    if (!newPartName.trim()) {
      toast.error("نام قطعه را وارد نمایید.");
      return;
    }
    if (!newPartLength || !newPartWidth) {
      toast.error("طول و عرض قطعه (میلی‌متر) الزامی است.");
      return;
    }

    const newItem: CustomPartItem = {
      id: `part-${Date.now()}`,
      name: newPartName.trim(),
      lengthMm: Number(newPartLength),
      widthMm: Number(newPartWidth),
      count: newPartCount || 1,
      partType: newPartType,
      material: newPartType === "DOOR" ? doorMaterial : bodyMaterial,
      edgeL1: edgePvc,
      edgeL2: "-",
      edgeW1: "-",
      edgeW2: "-",
    };

    setCustomUnits((prev) => [...prev, newItem]);
    setNewPartName("");
    setNewPartLength("");
    setNewPartWidth("");
    setNewPartCount(1);
    toast.success(`قطعه «${newItem.name}» به لیست برش اضافه شد.`);
  };

  // حذف یک قطعه
  const handleRemovePart = (id: string) => {
    setCustomUnits((prev) => prev.filter((u) => u.id !== id));
  };

  // پاک کردن کل لیست قطعات
  const handleClearAllParts = () => {
    if (confirm("آیا از پاک کردن تمامی قطعات لیست برش اطمینان دارید؟")) {
      setCustomUnits([]);
      toast.info("لیست قطعات خالی شد.");
    }
  };

  // پردازش پیست اکسل
  const handleImportExcelPaste = () => {
    if (!excelPasteText.trim()) {
      toast.error("ابتدا متن جدول اکسل را در کادر Paste کنید.");
      return;
    }

    const lines = excelPasteText.trim().split("\n");
    const imported: CustomPartItem[] = [];

    const parseCell = (cell: string) => Number(faToEn(cell).replace("٫", "."));
    for (const [idx, line] of lines.entries()) {
      if (!line.trim()) continue;
      const [name, length = "", width = "", qty, thickness, material] = line.split(line.includes("\t") ? "\t" : /[,;]/).map(s => s.trim());
      if (idx === 0 && /طول|length/i.test(length) && /عرض|width/i.test(width)) continue;
      const lengthMm = parseCell(length);
      const widthMm = parseCell(width);
      const count = qty ? parseCell(qty) : 1;
      const thicknessMm = thickness ? parseCell(thickness) : undefined;
      if (!name || ![lengthMm, widthMm, thicknessMm ?? 1].every(n => Number.isFinite(n) && n > 0) || !Number.isSafeInteger(count) || count < 1) {
        toast.error(`ابعاد یا تعداد در ردیف ${toFa(idx + 1)} معتبر نیست. جدول را اصلاح کنید.`);
        return;
      }
      imported.push({ id: `excel-${Date.now()}-${idx}`, name, lengthMm, widthMm, thicknessMm, count, material: material || bodyMaterial, rawMaterial: material || bodyMaterial });
    }

    if (imported.length > 0) {
      setCustomUnits((prev) => [...prev, ...imported]);
      setExcelPasteText("");
      toast.success(`${imported.length} قطعه از اکسل با موفقیت استخراج و اضافه گردید.`);
    } else {
      toast.error("فرمت داده‌های اکسل نامعتبر است. باید دارای ستون‌های نام، طول و عرض باشد.");
    }
  };

  // گروه‌بندی جنس‌های وارد شده از اکسل/دستی بر اساس نام جنس و ضخامت (بدون یکی کردن نام‌های یکسان با ضخامت‌های متفاوت)
  const rawMaterialGroups = React.useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        rawMaterial: string;
        thicknessMm: number;
        rowsCount: number;
        totalPieces: number;
        matchedProductId?: string;
        matchedProductName?: string;
      }
    >();

    for (const part of customUnits) {
      const raw = (part.rawMaterial || part.material || "نامشخص").trim();
      const thick = part.thicknessMm ?? 16;
      const key = `${raw}__${thick}`;
      const existing = groups.get(key);
      if (!existing) {
        groups.set(key, {
          key,
          rawMaterial: raw,
          thicknessMm: thick,
          rowsCount: 1,
          totalPieces: part.count,
          matchedProductId: part.materialProductId,
          matchedProductName: part.materialProductId ? part.material : undefined,
        });
      } else {
        existing.rowsCount += 1;
        existing.totalPieces += part.count;
        if (part.materialProductId && !existing.matchedProductId) {
          existing.matchedProductId = part.materialProductId;
          existing.matchedProductName = part.material;
        }
      }
    }
    return Array.from(groups.values());
  }, [customUnits]);

  const handleMapGroupToProduct = (rawMaterial: string, thicknessMm: number, product: Product | null) => {
    if (!product) {
      setCustomUnits((prev) =>
        prev.map((part) => {
          const partRaw = (part.rawMaterial || part.material || "نامشخص").trim();
          const partThick = part.thicknessMm ?? 16;
          if (partRaw === rawMaterial && partThick === thicknessMm) {
            return {
              ...part,
              material: part.rawMaterial || part.material,
              materialProductId: undefined,
            };
          }
          return part;
        })
      );
      toast.info(`اتصال جنس «${rawMaterial}» به کالا لغو شد.`);
      return;
    }

    setCustomUnits((prev) =>
      prev.map((part) => {
        const partRaw = (part.rawMaterial || part.material || "نامشخص").trim();
        const partThick = part.thicknessMm ?? 16;
        if (partRaw === rawMaterial && partThick === thicknessMm) {
          return {
            ...part,
            rawMaterial: partRaw,
            material: product.name,
            materialProductId: product.id,
          };
        }
        return part;
      })
    );
    toast.success(`جنس «${rawMaterial}» (${toFa(thicknessMm)}mm) با موفقیت به کالای انبار «${product.name}» وصل شد.`);
  };

  const designInstances = React.useMemo(() => {
    const map = new Map<
      string,
      {
        instanceId: string;
        templateCode: string;
        name: string;
        unitName: string;
        unitRun: number;
        partCount: number;
      }
    >();
    for (const p of customUnits) {
      if (!p.designInstanceId || !p.design) continue;
      let e = map.get(p.designInstanceId);
      if (!e) {
        e = {
          instanceId: p.designInstanceId,
          templateCode: p.design.templateCode,
          name: p.design.nameFa,
          unitName: p.designInstanceId,
          unitRun: 1,
          partCount: 0,
        };
        map.set(p.designInstanceId, e);
      }
      e.partCount += 1;
    }
    return Array.from(map.values());
  }, [customUnits]);

  const renderPartThumb = (p: CustomPartItem, t: ProductType) => {
    if (p.design && p.designPartKey) {
      const dp = p.design.parts.find((item) => item.key === p.designPartKey);
      if (dp) {
        return (
          <DesignPreview
            geometry={{
              widthMm: dp.final.widthMm,
              heightMm: dp.final.lengthMm,
              unit: "mm",
              origin: "TOP_LEFT",
              axes: "X_RIGHT_Y_DOWN",
              primitives: dp.geometry,
            }}
            showDimensions={false}
            ariaLabel={p.name}
            fill={p.design?.materials[0]?.displayColor}
            referenceSize={STANDARD_CABINET_DOOR_REF}
          />
        );
      }
    }
    if (p.facade) {
      return (
        <FacadeEditor
          thumbnail={p}
          product={t}
          width={p.widthMm}
          height={p.lengthMm}
          thickness={p.thicknessMm ?? 0}
          count={p.count}
          material={p.material ?? ""}
          parts={[]}
          save={() => {}}
        />
      );
    }
    return (
      <svg aria-hidden="true" viewBox={`0 0 ${p.widthMm} ${p.lengthMm}`} className="h-10 w-10">
        <rect width={p.widthMm} height={p.lengthMm} fill="#cfb794" />
      </svg>
    );
  };


  return (
    <div className="space-y-5 animate-in fade-in-50 slide-in-from-bottom-2 duration-300">
      {/* ═════════════════════════ هدر مدرن گام ۲ ═════════════════════════ */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="size-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-black">
              <Ruler className="size-4.5" />
            </div>
            <h2 className="text-base sm:text-lg font-black text-foreground">
              مشخصات سفارش و اندازه‌ها
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            نوع محصول و وضعیت اندازه‌ها را مشخص کنید، سپس قطعات سفارش را اضافه کنید.
          </p>
        </div>

      </div>

      {/* ═════════════════════════ ۴ وضعیت صریح آمادگی فنی و نقشه ═════════════════════════ */}
      <div className="space-y-2.5">
        <label className="text-xs font-black text-foreground block">
          اطلاعات ساخت را چطور دریافت کرده‌اید؟
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {[
            {
              id: "READY_DESIGN" as TechnicalReadinessStatus,
              title: "طرح و نقشه آماده ساخت",
              desc: "نقشه اجرایی و ابعاد قطعی و نهایی است",
              icon: CheckCircle2,
              color: "text-emerald-600 bg-emerald-500/10 border-emerald-500/30",
              activeBorder: "border-emerald-600 ring-2 ring-emerald-600/20 bg-emerald-500/5",
            },
            {
              id: "COLLABORATOR_DIMENSIONS" as TechnicalReadinessStatus,
              title: "اندازه‌های دریافتی از همکار",
              desc: "ابعاد اعلامی همکار بدون اندازه‌گیری مجدد کارگاه",
              icon: Layers,
              color: "text-blue-600 bg-blue-500/10 border-blue-500/30",
              activeBorder: "border-blue-600 ring-2 ring-blue-600/20 bg-blue-500/5",
            },
            {
              id: "NEEDS_MEASUREMENT" as TechnicalReadinessStatus,
              title: "نیاز به اندازه‌گیری در محل",
              desc: "اعزام تیم فنی جهت برداشت پلان و شابلون‌برداری",
              icon: Ruler,
              color: "text-amber-600 bg-amber-500/10 border-amber-500/30",
              activeBorder: "border-amber-600 ring-2 ring-amber-600/20 bg-amber-500/5",
            },
            {
              id: "PRELIMINARY_ESTIMATE" as TechnicalReadinessStatus,
              title: "برآورد اولیه و تخمینی",
              desc: "محاسبه بر اساس متراژ حدودی جهت استعلام قیمت",
              icon: Sparkles,
              color: "text-purple-600 bg-purple-500/10 border-purple-500/30",
              activeBorder: "border-purple-600 ring-2 ring-purple-600/20 bg-purple-500/5",
            },
          ].map((st) => {
            const Icon = st.icon;
            const isSelected = technicalReadinessStatus === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setTechnicalReadinessStatus?.(st.id)}
                className={cn(
                  "p-3 rounded-xl border text-start transition-all flex items-start gap-2.5",
                  isSelected
                    ? st.activeBorder
                    : "border-border bg-card hover:bg-muted/40"
                )}
              >
                <div className={cn("size-8 rounded-lg flex items-center justify-center shrink-0 border", st.color)}>
                  <Icon className="size-4" />
                </div>
                <div className="space-y-0.5 min-w-0">
                  <div className="font-bold text-xs text-foreground truncate">{st.title}</div>
                  <div className="text-xs text-muted-foreground leading-tight">{st.desc}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* هشدار تخمینی بودن در صورت انتخاب نیاز به اندازه‌گیری یا برآورد اولیه */}
        {(technicalReadinessStatus === "NEEDS_MEASUREMENT" || technicalReadinessStatus === "PRELIMINARY_ESTIMATE") && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs flex items-center justify-between gap-3 animate-in fade-in-50">
            <div className="flex items-center gap-2">
              <ShieldAlert className="size-4.5 text-amber-600 shrink-0" />
              <span className="font-bold">
                ⚠️ توجه: مقادیر، قطعات و متراژ در این وضعیت تخمینی است و قبل از صدور دستور برش نیاز به تأیید نهایی ابعاد در محل دارد.
              </span>
            </div>
            <Badge variant="outline" className="border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10 font-bold text-xs shrink-0">
              ابعاد و متراژ تخمینی
            </Badge>
          </div>
        )}

        {/* راهنمای ورودی ابعاد و فایل‌های CAD/DXF */}
        <ContextualNotice
          variant="info"
          title="روش‌های مجاز ورود مشخصات فنی"
          reason="ابعاد قطعات را دستی وارد کنید یا از فایل اکسل بخوانید."
        />
      </div>

      {/* ═════════════════════════ چیدمان دو ستونه مدرن (Split-Screen) ═════════════════════════ */}
      {technicalReadinessStatus === "NEEDS_MEASUREMENT" ? (
        <div className="space-y-3">
          <ContextualNotice
            variant="warning"
            title="سفارش در انتظار بازدید و اندازه‌گیری در محل پروژه"
            reason="ابعاد و قطعات هنوز آماده نیست. می‌توانید این سفارش را به عنوان درخواست ذخیره کنید تا کارشناس جهت اندازه‌گیری اعزام شود. پس از ثبت اندازه‌ها، در پروندهٔ سفارش در میز کارگاه دکمهٔ تکمیل ابعاد فعال خواهد بود و قیمت قطعی و بررسی انبار محاسبه می‌شود."
          />
          {customUnits.length > 0 && (
            <p className="text-xs text-muted-foreground ps-2">
              • قطعاتی که قبلاً وارد کرده‌اید حفظ شده‌اند اما تا زمان تأیید اندازه‌گیری در خط تولید اعمال نخواهند شد.
            </p>
          )}
        </div>
      ) : (
      <div dir="rtl" className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* ─── ستون راست (ورودی ابعاد، کاتالوگ یونیت‌ها و لیست قطعات - ۷ ستون) ─── */}
        <div className="lg:col-span-8 space-y-4">
          <section className="rounded-xl border p-3 space-y-3"><h3 className="font-bold">بخش‌های همین سفارش</h3><div className="flex flex-wrap gap-2">{(Object.keys(labels) as ProductType[]).filter(t=>t&&!props.sections.includes(t)).map(t=><button type="button" className="rounded-lg border px-3 py-2" key={t} onClick={()=>setProductType(t)}>＋ {labels[t]}</button>)}</div><div className="flex flex-wrap gap-2">{props.sections.map(t=><button type="button" key={t} aria-pressed={productType===t} className={cn("rounded-lg border px-3 py-2",productType===t&&"bg-primary text-primary-foreground")} onClick={()=>setProductType(t)}>{labels[t]}</button>)}</div>{productType && !customUnits.length && <button type="button" className="text-xs underline" onClick={()=>props.removeSection(productType)}>برداشتن بخش خالی {labels[productType]}</button>}</section>
          {productType && <label className="flex items-center gap-3 rounded-lg border p-3 font-semibold">تیراژ {labels[productType]} <Input className="w-24" type="number" min="1" step="1" value={props.sectionRuns[productType]??1} onChange={e=>{const n=Number(e.target.value);if(Number.isSafeInteger(n)&&n>0)props.setRun(productType,n);}}/> واحد</label>}
          {/* نوار ۴ حالته ورود داده‌ها */}
          <div className="flex items-center justify-between bg-muted/40 p-1.5 rounded-xl border">
            <div className="flex items-center gap-1 overflow-x-auto">

              <button
                type="button"
                onClick={() => {
                  setInputMode("UNIT_BUILDER");
                  setDesignMode(false);
                }}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap",
                  inputMode === "UNIT_BUILDER" && !designMode
                    ? "bg-violet-600 text-white shadow-xs font-black"
                    : "border border-violet-500/40 bg-violet-500/10 text-violet-700 hover:bg-violet-500/20"
                )}
              >
                <Box className="size-3.5" />
                <span>طراح هوشمند یونیت (Blum 3D)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setInputMode("MANUAL");
                  setDesignMode(false);
                }}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap",
                  inputMode === "MANUAL" && !designMode
                    ? "bg-primary text-primary-foreground shadow-xs font-black"
                    : "text-muted-foreground hover:bg-muted"
                )}
              >
                <Ruler className="size-3.5" />
                <span>ورود دستی قطعات</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setInputMode("EXCEL");
                  setDesignMode(false);
                }}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap",
                  inputMode === "EXCEL" && !designMode
                    ? "bg-emerald-600 text-white shadow-xs font-black"
                    : "text-muted-foreground hover:bg-muted"
                )}
              >
                <FileSpreadsheet className="size-3.5" />
                <span>ورود از اکسل</span>
              </button>

              <button
                type="button"
                disabled={!productType}
                onClick={() => setDesignMode(true)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50",
                  designMode
                    ? "bg-violet-600 text-white shadow-xs font-black"
                    : "border border-violet-500/40 bg-violet-500/10 text-violet-700 hover:bg-violet-500/20"
                )}
                title={!productType ? "اول یک بخش سفارش انتخاب کنید" : "کتابخانهٔ مدل‌های آماده"}
              >
                <Sparkles className="size-3.5" />
                <span>کاتالوگ کامل کتابخانه</span>
              </button>
            </div>
          </div>

          {/* حالت طراح هوشمند یونیت (Blum 3D) */}
          {!designMode && inputMode === "UNIT_BUILDER" && (
            <CabinetUnitConfigurator
              onAddParts={(newParts) => {
                const mapped = newParts.map((p) => ({
                  ...p,
                  section: productType || "CABINET",
                }));
                setCustomUnits((prev) => [...prev, ...mapped]);
              }}
              doorMaterial={doorMaterial}
              bodyMaterial={bodyMaterial}
            />
          )}

          {designMode && (
            <DesignGallery
              productType={productType}
              defaultWidth={doorWidthMm}
              defaultHeight={doorHeightMm}
              defaultThickness={doorThicknessMm}
              previewTarget={previewTarget}
              canManageLibrary={canManageDesignLibrary}
              initialTemplateCode={editingDesign?.templateCode}
              initialParams={editingDesign?.params}
              initialLeafConfigs={editingDesign?.leafConfigs}
              initialUnitRun={editingDesign?.unitRun}
              initialUnitName={editingDesign?.unitName}
              editingInstanceId={editingDesign?.instanceId}
              onClose={() => {
                setDesignMode(false);
                setEditingDesign(null);
              }}
              onApply={(parts, build, meta) => {
                const mapped: CustomPartItem[] = parts.map((part) => ({
                  ...part,
                  section: productType || "CABINET",
                }));
                const instanceId = meta?.instanceId || parts[0]?.designInstanceId;
                setCustomUnits((prev) => {
                  const filtered = instanceId
                    ? prev.filter((p) => p.designInstanceId !== instanceId)
                    : prev;
                  return [...filtered, ...mapped];
                });
                const width = Number(build.params.width);
                const height = Number(build.params.height);
                const thickness = Number(build.params.thickness);
                if (build.family === "DOOR" && width > 0) {
                  setDoorWidthMm(width);
                  if (height > 0) setDoorHeightMm(height);
                  if (thickness > 0) setDoorThicknessMm(thickness);
                }
                setDesignMode(false);
                setEditingDesign(null);
              }}
            />
          )}

          {/* حالت ۲: ورود دستی متراژ و قطعات */}
          {!designMode && inputMode === "MANUAL" && (
            <div className="rounded-2xl border border-border/80 bg-card p-4 space-y-3.5 shadow-xs">
              <div className="flex items-center justify-between border-b pb-2.5">
                <div className="flex items-center gap-2">
                  <Ruler className="size-4 text-primary" />
                  <span className="text-xs font-black text-foreground">
                    ورود متراژ کلی یا افزودن قطعه با ابعاد دستی:
                  </span>
                </div>
              </div>

              {/* متراژ کابینت */}
              {productType === "CABINET" && (
                <div className="grid grid-cols-3 gap-2.5 bg-muted/30 p-2.5 rounded-xl border">
                  <div>
                    <label className="text-sm font-bold text-muted-foreground block mb-1">
                      متراژ زمینی (متر طول):
                    </label>
                    <Input
                      type="number"
                      step="0.1"
                      value={baseLengthM}
                      onChange={(e) => setBaseLengthM(Number(e.target.value) || 0)}
                      className="h-8 text-xs font-mono text-center font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-bold text-muted-foreground block mb-1">
                      متراژ هوایی (متر طول):
                    </label>
                    <Input
                      type="number"
                      step="0.1"
                      value={wallLengthM}
                      onChange={(e) => setWallLengthM(Number(e.target.value) || 0)}
                      className="h-8 text-xs font-mono text-center font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-bold text-muted-foreground block mb-1">
                      معادل متراژ کل:
                    </label>
                    <div className="h-8 rounded-md bg-background border flex items-center justify-center font-bold text-xs text-primary font-mono">
                      {toFa(totalMeters)} m
                    </div>
                  </div>
                </div>
              )}

              {(productType==="DESK"||productType==="CLOSET")&&<div className="flex flex-wrap gap-2">{(productType==="DESK"?["طول میز (cm)","عرض میز (cm)","ارتفاع میز (cm)"]:["طول کمد (m)","ارتفاع کمد (m)","عمق کمد (cm)"]).map((label,i)=><label key={label}>{label}<Input type="number" min="0" step="any" value={(productType==="DESK"?props.deskDims:[closetLengthM,closetHeightM,closetDepthCm])[i]||""} onChange={e=>(productType==="DESK"?props.setDeskDims:[setClosetLengthM,setClosetHeightM,setClosetDepthCm])[i](Number(e.target.value))}/></label>)}</div>}
              {/* درب‌ها */}
              {productType === "DOOR" && (
                <div className="grid grid-cols-4 gap-2 bg-muted/30 p-2.5 rounded-xl border">
                  <div>
                    <label className="text-sm font-bold text-muted-foreground block mb-1">ارتفاع (mm):</label>
                    <Input
                      type="number"
                      value={doorHeightMm}
                      onChange={(e) => setDoorHeightMm(Number(e.target.value) || 2100)}
                      className="h-8 text-xs font-mono text-center font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-bold text-muted-foreground block mb-1">عرض (mm):</label>
                    <Input
                      type="number"
                      value={doorWidthMm}
                      onChange={(e) => setDoorWidthMm(Number(e.target.value) || 900)}
                      className="h-8 text-xs font-mono text-center font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-bold text-muted-foreground block mb-1">ضخامت (mm):</label>
                    <Input
                      type="number"
                      value={doorThicknessMm}
                      onChange={(e) => setDoorThicknessMm(Number(e.target.value) || 45)}
                      className="h-8 text-xs font-mono text-center font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-bold text-muted-foreground block mb-1">تعداد لنگه:</label>
                    <Input
                      type="number"
                      value={doorCount}
                      onChange={(e) => setDoorCount(Number(e.target.value) || 1)}
                      className="h-8 text-xs font-mono text-center font-bold"
                    />
                  </div>
                </div>
              )}

              {props.sections.map(t=><div hidden={productType!==t} key={t}><FacadeEditor previewTarget={previewTarget} previewLabel={labels[t]} product={t} width={doorWidthMm} height={doorHeightMm} thickness={doorThicknessMm} count={doorCount} material={doorMaterial} parts={props.designParts.filter(p=>(p.section||productType)===t)} save={setCustomUnits}/></div>)}

              {/* فرم افزودن قطعه تکی */}
              <div className="space-y-2 pt-2">
                <span className="text-sm font-bold text-foreground block">
                  افزودن قطعه دلخواه به لیست برش:
                </span>
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-4">
                    <Input
                      placeholder="نام قطعه (قید بالا)..."
                      value={newPartName}
                      onChange={(e) => setNewPartName(e.target.value)}
                      className="h-8 text-xs font-medium"
                    />
                  </div>
                  <div className="col-span-2">
                    <Input
                      type="number"
                      placeholder="طول mm"
                      value={newPartLength}
                      onChange={(e) => setNewPartLength(e.target.value ? Number(e.target.value) : "")}
                      className="h-8 text-xs font-mono text-center"
                    />
                  </div>
                  <div className="col-span-2">
                    <Input
                      type="number"
                      placeholder="عرض mm"
                      value={newPartWidth}
                      onChange={(e) => setNewPartWidth(e.target.value ? Number(e.target.value) : "")}
                      className="h-8 text-xs font-mono text-center"
                    />
                  </div>
                  <div className="col-span-2">
                    <Input
                      type="number"
                      min="1"
                      placeholder="تعداد"
                      value={newPartCount}
                      onChange={(e) => setNewPartCount(Number(e.target.value) || 1)}
                      className="h-8 text-xs font-mono text-center"
                    />
                  </div>
                  <div className="col-span-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleAddManualPart}
                      className="w-full h-8 text-xs font-bold bg-primary text-primary-foreground gap-1"
                    >
                      <Plus className="size-3.5" />
                      ثبت
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* حالت ۳: پیست و ایمپورت اکسل */}
          {!designMode && inputMode === "EXCEL" && (
            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/5 p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between border-b border-emerald-500/20 pb-2">
                <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                  <FileSpreadsheet className="size-4 text-emerald-600" />
                  <span>ورود لیست قطعات از اکسل</span>
                </div>
                <span className="text-xs text-muted-foreground font-mono">
                  ستون‌ها به‌ترتیب نام قطعه، طول، عرض، تعداد، ضخامت و جنس هستند. ابعاد را به میلی‌متر وارد کنید.
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-sm">
                <a download href="/samples/cutting-template.xlsx" className="underline">دانلود قالب خالی</a>
                <a download href="/samples/cutting-example.xlsx" className="underline">دانلود نمونه تکمیل‌شده</a>
                <a download href="/samples/kitchen-50m.xlsx" className="underline">نمونهٔ کابینت ۵۰ متری</a>
                <a href="/samples/kitchen-50m.html" target="_blank" rel="noopener noreferrer" className="underline">نقشهٔ نمونه</a>
                <label>خواندن فایل اکسل
                  <Input type="file" accept=".xlsx" onChange={async event => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    try {
                      if (file.size > 5_000_000) throw new Error();
                      const XLSX = await import("xlsx");
                      const book = XLSX.read(await file.arrayBuffer(), { sheetRows: 5002 });
                      const sheet = book.Sheets[book.SheetNames[0]];
                      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {header: 1, blankrows: false});
                      if (rows.length < 2 || rows.length > 5001 || rows.some(row => row.length > 6)) throw new Error();
                      setExcelPasteText(rows.map(row => row.join("\t")).join("\n"));
                    } catch { toast.error("فایل باید یک جدول اندازه‌ها با حداکثر ۶ ستون، ۵۰۰۰ ردیف و حجم ۵ مگابایت باشد."); }
                  }} />
                </label>
              </div>
              <Textarea
                rows={3}
                placeholder="داده‌های سلول‌های اکسل را کپی و اینجا Paste کنید (Ctrl+V)..."
                value={excelPasteText}
                onChange={(e) => setExcelPasteText(e.target.value)}
                className="font-mono text-xs bg-background"
                dir="ltr"
              />

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleImportExcelPaste}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5 h-8"
                >
                  <Check className="size-3.5" />
                  استخراج و درج قطعات در جدول برش
                </Button>
              </div>
            </div>
          )}

          {/* ════════════ جدول استاندارد لیست برش (Cutting List Table) ════════════ */}
          <div className="rounded-2xl border border-border/80 bg-card p-4 space-y-3 shadow-xs">
            <div className="flex items-center justify-between border-b pb-2.5">
              <div className="flex items-center gap-2">
                <Scissors className="size-4 text-primary" />
                <h3 className="text-xs font-black text-foreground">
                  جدول مهندسی لیست برش قطعات ({toFa(customUnits.length)} ردیف • مجموع{" "}
                  {toFa(customUnits.reduce((acc, u) => acc + u.count, 0))} قطعه)
                </h3>
              </div>

              {customUnits.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleClearAllParts}
                  className="text-xs text-rose-600 hover:bg-rose-50 hover:text-rose-700 h-7 px-2"
                >
                  <Trash2 className="size-3.5 me-1" />
                  پاک‌سازی همه
                </Button>
              )}
            </div>

            {/* کارت تطبیق جنس‌های مبهم اکسل/دستی با کالای انبار (بسته اول) */}
            {customUnits.length > 0 && rawMaterialGroups.length > 0 && (
              <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Boxes className="size-4 text-primary" />
                    <span className="text-xs font-black text-foreground">
                      تطبیق جنس و ورق‌های فایل با انبار مواد اولیه:
                    </span>
                  </div>
                  <Badge variant="outline" className="text-xs font-bold border-primary/30 text-primary">
                    {toFa(rawMaterialGroups.length)} جنس مجزا (تفکیک جنس و ضخامت)
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  با یک‌بار انتخاب کالای انبار، تمام قطعات هم‌جنس و هم‌ضخامت این سفارش به کالای متناظر در انبار وصل می‌شوند تا رزرو و صدور حواله از قفسه به‌درستی انجام شود. ضخامت‌های متفاوت به‌صورت مجزا نگه‌داری شده و با یکدیگر ادغام نمی‌شوند.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                  {rawMaterialGroups.map((grp) => (
                    <div
                      key={grp.key}
                      className={cn(
                        "p-2.5 rounded-lg border text-xs flex flex-col gap-2 transition-all",
                        grp.matchedProductId
                          ? "bg-emerald-500/10 border-emerald-500/30 dark:bg-emerald-950/20"
                          : "bg-background border-border/70 hover:border-border"
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 font-bold text-foreground">
                          <span>جنس فایل: «{grp.rawMaterial}»</span>
                          <Badge variant="secondary" className="font-mono text-[11px] h-5 px-1.5 font-bold">
                            {toFa(grp.thicknessMm)} mm
                          </Badge>
                        </div>
                        <span className="text-[11px] text-muted-foreground font-medium">
                          {toFa(grp.totalPieces)} قطعه ({toFa(grp.rowsCount)} ردیف)
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0">
                          <ProductSearchSelect
                            value={grp.matchedProductId}
                            placeholder="انتخاب کالای متناظر در انبار..."
                            initialProduct={
                              grp.matchedProductId
                                ? { id: grp.matchedProductId, name: grp.matchedProductName || "" }
                                : null
                            }
                            onChange={(p) => handleMapGroupToProduct(grp.rawMaterial, grp.thicknessMm, p)}
                          />
                        </div>
                      </div>
                      {grp.matchedProductId && (
                        <div className="flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 font-bold">
                          <CheckCircle2 className="size-3.5" />
                          <span>متصل به کالا: {grp.matchedProductName || grp.matchedProductId}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {customUnits.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground space-y-2">
                <Package className="size-8 mx-auto opacity-30 text-primary" />
                <p className="text-xs">هنوز هیچ قطعه‌ای به لیست اضافه نشده است.</p>
                <p className="text-sm text-muted-foreground/80">
                  قطعه را دستی وارد کنید یا فهرست اندازه‌ها را از اکسل بخوانید.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-sm text-start">
                  <thead>
                    <tr className="border-b bg-muted/50 text-muted-foreground font-semibold sticky top-0">
                      <th className="p-2 text-start">نام قطعه</th>
                      <th className="p-2 text-center">طول (mm)</th>
                      <th className="p-2 text-center">عرض (mm)</th>
                      <th className="p-2 text-center">جنس</th>
                      <th className="p-2 text-center">ضخامت (mm)</th>
                      <th className="p-2 text-center">تعداد</th>
                      <th className="p-2 text-center">راه‌چوب</th>
                      <th className="p-2 text-center">نوار PVC</th>
                      <th className="p-2 text-center">انبار پرتی</th>
                      <th className="p-2 text-center w-10">حذف</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {customUnits.map((u, idx) => (
                      <tr key={u.id} className="hover:bg-muted/30 transition-colors">
                        <td className="p-2 font-bold text-foreground">
                          <div className="flex items-center gap-1.5">
                            <span className="size-1.5 rounded-full bg-primary shrink-0" />
                            <span>{u.name}</span>
                          </div>
                          {u.design ? (
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              <Badge variant="outline" className="font-mono text-[10px] h-5 px-1.5">
                                {u.design.templateCode} · v{u.design.templateVersion}
                              </Badge>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[10px] h-5 px-1.5",
                                  u.design.readiness.production === "PRODUCTION_READY"
                                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700"
                                    : "border-amber-500/40 bg-amber-500/10 text-amber-700"
                                )}
                              >
                                {u.design.readiness.production === "PRODUCTION_READY" ? "آمادهٔ تولید" : "آمادهٔ طراحی"}
                              </Badge>
                              {u.designOps?.length ? (
                                <span className="text-[10px] text-muted-foreground">{toFa(u.designOps.length)} عملیات CNC</span>
                              ) : null}
                            </div>
                          ) : null}
                        </td>
                        <td className="p-2 text-center font-mono font-semibold">{toFa(u.lengthMm)}</td>
                        <td className="p-2 text-center font-mono font-semibold">{toFa(u.widthMm)}</td>
                        <td className="p-2">
                          <div className="flex flex-col gap-0.5">
                            <Input
                              className="w-32 text-xs"
                              aria-label={"جنس " + u.name}
                              value={u.material || ""}
                              onChange={(e) => {
                                const material = e.target.value;
                                setCustomUnits((rows) =>
                                  rows.map((row) =>
                                    row.id === u.id
                                      ? { ...row, material, rawMaterial: row.rawMaterial || material }
                                      : row
                                  )
                                );
                              }}
                            />
                            {u.materialProductId && (
                              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-0.5">
                                <CheckCircle2 className="size-2.5" /> متصل به انبار
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-2"><Input aria-label={`ضخامت ${u.name} به میلی‌متر`} className="w-20" type="number" min="0.1" step="any" placeholder="ضخامت" value={u.thicknessMm ?? ""} onChange={e => {
                          const thicknessMm = e.target.value ? Number(e.target.value) : undefined;
                          setCustomUnits(rows => rows.map(row => row.id === u.id ? { ...row, thicknessMm } : row));
                        }} /></td>
                        <td className="p-2 text-center font-mono font-black text-primary">
                          {toFa(u.count)}×
                        </td>
                        <td className="p-2 text-center text-xs text-muted-foreground">
                          {u.grain === "VERTICAL" ? "طولی ↕" : u.grain === "HORIZONTAL" ? "عرضی ↔" : "آزاد"}
                        </td>
                        <td className="p-2 text-center text-xs text-muted-foreground font-mono">
                          {u.edgeL1 && u.edgeL1 !== "-" ? u.edgeL1 : "بدون نوار"}
                        </td>
                        <td className="p-2 text-center">
                          تخصیص ثبت نشده
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemovePart(u.id)}
                            className="text-muted-foreground hover:text-destructive transition-colors p-1"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* ─── ستون چپ (دید ۳ بعدی، مدیریت ضایعات و آنالیز زنده قیمت - ۵ ستون) ─── */}
        <details open className="lg:col-span-4 space-y-4 rounded-2xl border border-primary/25 bg-primary/5 p-4">
          <summary className="cursor-pointer text-sm font-bold text-primary focus-visible:outline focus-visible:outline-2">پیش‌نمایش و برآورد مهندسی</summary>
          <div ref={setPreviewTarget} />
          {designInstances.length > 0 ? (
            <div className="space-y-1.5 rounded-xl border border-violet-500/30 bg-violet-500/5 p-2.5">
              <p className="text-[11px] font-black text-violet-800 dark:text-violet-200">
                طرحهای ثبتشده در این سفارش ({toFa(designInstances.length)} نمونه محصول)
              </p>
              {designInstances.map((inst) => (
                <div key={inst.instanceId} className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border bg-background p-2 text-[11px]">
                  <span className="min-w-0">
                    <strong className="block truncate">{inst.name}</strong>
                    <span className="text-muted-foreground font-mono">
                      {inst.templateCode} · {toFa(inst.partCount)} ردیف قطعه · تیراژ {toFa(inst.unitRun)} واحد
                    </span>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px] gap-1"
                    onClick={() => {
                      const first = customUnits.find((p) => p.designInstanceId === inst.instanceId);
                      setEditingDesign({
                        instanceId: inst.instanceId,
                        templateCode: inst.templateCode,
                        params: (first?.design?.params ?? {}) as Record<string, import("@/lib/design-library/types").ParamValue>,
                        leafConfigs: first?.design?.leafConfigs,
                        unitRun: inst.unitRun,
                        unitName: inst.unitName,
                      });
                      setDesignMode(true);
                    }}
                  >
                    ویرایش طرح
                  </Button>
                </div>
              ))}
            </div>
          ) : null}
          <div className="space-y-2">{props.sections.map(t=><section className="rounded-lg border bg-background p-2" key={t}><strong>{labels[t]} · تیراژ {toFa(props.sectionRuns[t]??1)}</strong>
            {t==="CABINET" && (baseLengthM>0 || wallLengthM>0) && <div className="my-2 rounded-lg bg-stone-50 p-3 text-stone-800">{[["هوایی",wallLengthM],["زمینی",baseLengthM]].map(([k,v])=>Number(v)>0 && <div className="my-2" key={k}><span>{k} · {toFa(Number(v))} متر</span><div className="h-5 rounded-sm border border-amber-900/40 bg-gradient-to-l from-amber-200 to-stone-300" style={{width:(100*Number(v)/Math.max(baseLengthM,wallLengthM))+"%"}}/></div>)}</div>}{props.allParts.filter(p=>(p.section||productType)===t).map(p=><div className="flex items-center gap-2" key={p.id}><span className="w-16 shrink-0 [&_svg]:h-12">{renderPartThumb(p,t)}</span><span className="min-w-0">{p.name} · {toFa(p.widthMm)} × {toFa(p.lengthMm)} · {toFa(p.count)} عدد{p.design && <span className="ms-1 rounded border px-1 text-[10px] text-muted-foreground">{p.design.templateCode}</span>}</span></div>)}</section>)}</div>
          {props.allParts.length === 0 ? <p className="text-sm text-muted-foreground py-4">پس از افزودن قطعات، پیش‌نمایش و برآورد در دسترس قرار می‌گیرد.</p> : <>
          {/* ════════════ کارت ۲: مدیریت جامع ضایعات و دم‌قیچی‌های انبار (Waste & Offcuts) ════════════ */}
          <div className="rounded-2xl border-2 border-amber-500/30 bg-amber-500/5 p-4 space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between border-b border-amber-500/20 pb-2.5">
              <div className="flex items-center gap-2">
                <Scissors className="size-4 text-amber-600" />
                <h3 className="text-xs font-black text-foreground">
                  چیدمان قطعات و برآورد پرتی
                </h3>
              </div>

              <Button
                type="button"
                size="sm"
                onClick={onOpenNestingModal}
                className="bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold h-7 gap-1"
              >
                <Scissors className="size-3" />
                جزئیات برآورد
              </Button>
            </div>

            {nestingAnalysis.errors.length ? <p role="alert">برای برآورد، جنس، ضخامت، تعداد و ابعاد این موارد را بررسی کنید · {nestingAnalysis.errors.join("، ")}</p> : <div aria-live="polite" className="space-y-2 text-sm">
              <p className="font-bold">{toFa(nestingAnalysis.sheets.length)} ورق کامل</p>
              {doorOps.length > 0 && <details open={doorOps.length <= 6} className="rounded-lg border p-2"><summary>مسیر پیشنهادی ساخت درب‌ها · پیش از آزادسازی</summary><ul>{doorOps.map(op => <li key={op.partId + ":" + op.piece}>{op.name} · قطعه {toFa(op.piece)} · ورق {toFa(op.sheet)} · {op.route.map(s => s === "SAW" ? "برش" : "CNC").join(" ← ")}{op.review && " · روش ساخت نیاز به تأیید دارد"}</li>)}</ul></details>}
              <p>پرتی قابل نگهداری · {toFa((nestingAnalysis.saved/1e6).toFixed(2))} مترمربع</p>
              <p>ضایعات شامل تیغ و دوربری · {toFa((nestingAnalysis.scrap/1e6).toFixed(2))} مترمربع ({toFa((100*nestingAnalysis.scrap/(nestingAnalysis.raw || 1)).toFixed(1))}٪)</p>
              <p>ورق ۲۸۰۰ × ۱۲۲۰، تیغ ۳ و دوربری هر طرف ۵ میلی‌متر. حداقل تکهٔ قابل نگهداری ۱۵۰ × ۳۰۰ میلی‌متر است. ابعاد واقعی بعد از برش تأیید می‌شوند.</p>
            </div>}
          </div>
          </>}
        </details>
      </div>
      )}
    </div>
  );
}
