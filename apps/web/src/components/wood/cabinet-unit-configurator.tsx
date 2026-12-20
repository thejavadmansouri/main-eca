"use client";

import * as React from "react";
import {
  Box,
  CheckCircle2,
  DoorClosed,
  DoorOpen,
  FileSpreadsheet,
  LayoutGrid,
  Maximize2,
  Plus,
  RotateCcw,
  Ruler,
  ShieldAlert,
  Split,
  Wrench,
} from "lucide-react";
import {
  type CabinetCalcSettings,
  defaultCabinetCalcSettings,
} from "@warehouse-os/wood-engine";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";

import {
  buildTemplate,
  styleLabel,
  toAppliedParts,
  type DesignBuild,
  type FacadeStyle,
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
import { getPlusChoobDoorByCode, type PlusChoobDoorEntry } from "@/lib/plus-choob-catalog";
import { toFa } from "@/lib/format";
import { PlusChoobDoorGallery } from "./door-catalog-photo";
import { RalColorSection, type ColorAssignmentMode } from "./ral-color-section";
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
  nameFa: string;
  category: string;
  pos: [number, number, number]; // [x, y, z] cm (+X راست، +Y بالا، +Z جلو)
  planeSize: [number, number]; // [planeW, planeH] cm پیش از دوران
  rotX?: number;
  rotY?: number;
  explodeDir: [number, number, number];
  color: string;
  isFront?: boolean;
  swing?: "LEFT" | "RIGHT" | "TOP" | "DRAWER";
  drawerSlide?: number;
  dimsMm: [number, number];
}

function categoryLabelFa(category: string): string {
  switch (category) {
    case "CARCASS":
      return "بدنه";
    case "FRONT":
      return "نما / درب";
    case "SHELF":
      return "طبقه";
    case "BACK":
      return "پشت‌بند";
    case "GLASS":
      return "شیشه";
    case "ACCESSORY":
      return "اکسسوری";
    default:
      return category;
  }
}

function grainLabelFa(grain: string): string {
  switch (grain) {
    case "VERTICAL":
      return "طولی";
    case "HORIZONTAL":
      return "عرضی";
    case "NONE":
      return "بدون رگه";
    default:
      return grain;
  }
}

export interface CabinetUnitConfiguratorProps {
  onAddParts: (parts: CustomPartItem[], unitName: string) => void;
  doorMaterial?: string;
  bodyMaterial?: string;
  hardwareScope?: "WORKSHOP" | "ON_SITE" | "INSTALLER" | "NONE";
  cabinetCalc?: CabinetCalcSettings;
  className?: string;
}

export function CabinetUnitConfigurator({
  onAddParts,
  doorMaterial = "MDF ۱۶ میل فرامید کتان",
  bodyMaterial = "ملامینه سفید صابونی ۱۶ میل",
  hardwareScope = "WORKSHOP",
  cabinetCalc,
  className,
}: CabinetUnitConfiguratorProps) {
  const activeCalc = cabinetCalc ?? defaultCabinetCalcSettings();
  const hideHardware = hardwareScope === "NONE";
  const getFamilyDefaultDims = (type: CabinetUnitType) => {
    const fam = UNIT_FAMILIES.find((f) => f.type === type) ?? UNIT_FAMILIES[0];
    if (!cabinetCalc) return fam.defaultDims;
    if (type === "BASE") {
      return {
        width: fam.defaultDims.width,
        height: activeCalc.units.baseHeightMm,
        depth: activeCalc.units.baseDepthMm,
      };
    }
    if (type === "WALL") {
      return {
        width: fam.defaultDims.width,
        height: activeCalc.units.wallHeightMm,
        depth: activeCalc.units.wallDepthMm,
      };
    }
    if (type === "TALL") {
      return {
        width: fam.defaultDims.width,
        height: activeCalc.units.tallHeightMm,
        depth: activeCalc.units.tallDepthMm,
      };
    }
    if (type === "SINK") {
      return {
        width: fam.defaultDims.width,
        height: activeCalc.units.baseHeightMm,
        depth: activeCalc.units.baseDepthMm,
      };
    }
    return fam.defaultDims;
  };
  // ۱. انتخاب نوع یونیت
  const [selectedType, setSelectedType] = React.useState<CabinetUnitType>("BASE");
  const currentFamily = UNIT_FAMILIES.find((f) => f.type === selectedType) ?? UNIT_FAMILIES[0];

  // ۲. ابعاد پارامتریک میلی‌متری
  const initialDims = getFamilyDefaultDims(selectedType);
  const [widthMm, setWidthMm] = React.useState<number>(initialDims.width);
  const [heightMm, setHeightMm] = React.useState<number>(initialDims.height);
  const [depthMm, setDepthMm] = React.useState<number>(initialDims.depth);
  const [rightArmWidthMm, setRightArmWidthMm] = React.useState<number>(900);
  const [carcassThicknessMm, setCarcassThicknessMm] = React.useState<number>(
    cabinetCalc ? activeCalc.units.boardThicknessMm : 18,
  );
  const [frontThicknessMm, setFrontThicknessMm] = React.useState<number>(
    cabinetCalc ? activeCalc.units.boardThicknessMm : 18,
  );
  const [backThicknessMm, setBackThicknessMm] = React.useState<number>(
    cabinetCalc ? activeCalc.carcass.backThicknessMm : 3,
  );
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
  const [selectedPlusChoobCode, setSelectedPlusChoobCode] = React.useState<string | null>(null);
  const [showDoorPicker, setShowDoorPicker] = React.useState<boolean>(false);
  const [ralState, setRalState] = React.useState<{
    mode: ColorAssignmentMode;
    ralCode: string;
    ralNameFa: string;
    hex: string;
  }>({ mode: "UNASSIGNED", ralCode: "", ralNameFa: "", hex: "" });

  const selectedPlusChoobDoor = React.useMemo(
    () => getPlusChoobDoorByCode(selectedPlusChoobCode ?? undefined),
    [selectedPlusChoobCode],
  );

  const handleSelectPlusChoobDoor = React.useCallback((door: PlusChoobDoorEntry) => {
    setSelectedPlusChoobCode(door.code);
    setFrontStyle(door.series === "DL" ? "GROOVE_V" : "SHAKER_CNC");
    setFrontThicknessMm(door.thicknessesMm[0] ?? 18);
  }, []);

  // ۵. اکسسوری جانبی
  const [leftEndPanel, setLeftEndPanel] = React.useState<boolean>(false);
  const [rightEndPanel, setRightEndPanel] = React.useState<boolean>(false);
  const [hasAdjacentColumn] = React.useState<boolean>(false);
  const [leftFillerMm] = React.useState<number>(0);
  const [unitCount, setUnitCount] = React.useState<number>(1);
  const [unitLabel, setUnitLabel] = React.useState<string>(currentFamily.nameFa);

  // تب فعال نمایش
  const [activeTab, setActiveTab] = React.useState<"3D" | "CAD" | "CUT_LIST" | "HARDWARE">("3D");
  React.useEffect(() => {
    if (hideHardware && activeTab === "HARDWARE") {
      setActiveTab("3D");
    }
  }, [hideHardware, activeTab]);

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
    const dims = getFamilyDefaultDims(type);
    setWidthMm(dims.width);
    setHeightMm(dims.height);
    setDepthMm(dims.depth);
    setUnitLabel(fam.nameFa);
    if (type === "CORNER") {
      setRightArmWidthMm(900);
    }
    if (type === "DRAWER") {
      setFrontLeaves(0);
      setDrawerCount(3);
      setBackMode("GROOVED_3MM");
    } else if (type === "WALL") {
      setFrontLeaves(2);
      setDrawerCount(0);
      setToeKickMm(0);
      setShelfCount(2);
      setBackMode("GROOVED_3MM");
    } else if (type === "TALL") {
      setFrontLeaves(2);
      setDrawerCount(0);
      setShelfCount(3);
      setFixedShelfCount(1);
      setBackMode("GROOVED_3MM");
    } else if (type === "SINK") {
      setFrontLeaves(2);
      setDrawerCount(0);
      setToeKickMm(100);
      setShelfCount(0);
      setBackMode("NONE");
    } else {
      setFrontLeaves(2);
      setDrawerCount(0);
      setToeKickMm(100);
      setShelfCount(1);
      setBackMode("GROOVED_3MM");
    }
  };

  // محاسبه پارامتریک مدل مهندسی با موتور اصلی کاردو
  const unitBuild = React.useMemo<DesignBuild | null>(() => {
    return buildTemplate(currentFamily.templateCode, {
      width: widthMm,
      height: heightMm,
      depth: depthMm,
      ...(selectedType === "CORNER" ? { rightArmWidth: rightArmWidthMm } : {}),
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
      doorMaterial,
      bodyMaterial,
      core:
        selectedType === "SINK"
          ? cabinetCalc
            ? activeCalc.accessoriesAndLighting.sinkDefaultMaterial
            : "PVC"
          : /pvc|فومیزه/i.test(bodyMaterial)
            ? "PVC"
            : "MDF",
      ...(selectedPlusChoobDoor
        ? {
            doorModelCode: selectedPlusChoobDoor.code,
            ...(typeof selectedPlusChoobDoor.kardoTemplateParams.frameWidth === "number"
              ? { frameWidth: selectedPlusChoobDoor.kardoTemplateParams.frameWidth }
              : {}),
            ...(typeof selectedPlusChoobDoor.kardoTemplateParams.grooveCount === "number"
              ? { grooveCount: selectedPlusChoobDoor.kardoTemplateParams.grooveCount }
              : {}),
          }
        : {}),
      ...(ralState.mode !== "UNASSIGNED" && ralState.ralCode
        ? {
            ralCode: ralState.ralCode,
            ralNameFa: ralState.ralNameFa,
            colorAssignMode: ralState.mode,
            displayColor: ralState.hex,
          }
        : selectedPlusChoobDoor
          ? { displayColor: selectedPlusChoobDoor.defaultColorHex, colorAssignMode: "UNASSIGNED" }
          : { colorAssignMode: "UNASSIGNED" }),
    });
  }, [
    currentFamily.templateCode,
    selectedType,
    widthMm,
    heightMm,
    depthMm,
    rightArmWidthMm,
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
    doorMaterial,
    bodyMaterial,
    selectedPlusChoobDoor,
    ralState,
  ]);

  // استخراج فضای مفید داخل و محاسبات میلی‌متری
  const innerWidthMm = Math.max(1, widthMm - 2 * carcassThicknessMm);
  const bodyHeightMm = Math.max(1, heightMm - toeKickMm);
  const clearSpanMm =
    verticalDividers > 0
      ? Math.max(1, (innerWidthMm - verticalDividers * carcassThicknessMm) / (verticalDividers + 1))
      : innerWidthMm;
  const shelfWidthMm = Math.max(1, Math.round(clearSpanMm - 2)); // لقی نصب ۲ میل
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
      hasRightProtrusion: rightEndPanel || hasAdjacentColumn,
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
    rightEndPanel,
    hasAdjacentColumn,
  ]);

  // تبدیل قطعات به مدل سه‌بعدی تعاملی با دوران‌های واقعی CSS 3D
  const parts3D = React.useMemo<Part3DDef[]>(() => {
    const p3: Part3DDef[] = [];
    const scale = 0.1; // هر سانتی‌متر = ۱۰ میلی‌متر
    const W = widthMm * scale;
    const H = bodyHeightMm * scale;
    const D = depthMm * scale;
    const CT = carcassThicknessMm * scale;
    const FT = frontThicknessMm * scale;
    const BT = backThicknessMm * scale;
    const TK = toeKickMm * scale;
    const facadeStyleFa = styleLabel(frontStyle);

    // بدنه چپ (دوران -۹۰ درجه حول محور Y)
    p3.push({
      id: "carcass-left",
      nameFa: "بدنه چپ یونیت",
      category: "CARCASS",
      pos: [-W / 2, 0, 0],
      planeSize: [D, H],
      rotY: -90,
      explodeDir: [-30, 0, 0],
      color: "#e2e8f0",
      dimsMm: [depthMm, bodyHeightMm],
    });

    // بدنه راست (دوران +۹۰ درجه حول محور Y)
    p3.push({
      id: "carcass-right",
      nameFa: "بدنه راست یونیت",
      category: "CARCASS",
      pos: [W / 2, 0, 0],
      planeSize: [D, H],
      rotY: 90,
      explodeDir: [30, 0, 0],
      color: "#e2e8f0",
      dimsMm: [depthMm, bodyHeightMm],
    });

    // کف یونیت (دوران -۹۰ درجه حول محور X)
    p3.push({
      id: "bottom",
      nameFa: "کف یونیت",
      category: "CARCASS",
      pos: [0, -H / 2, 0],
      planeSize: [W, D],
      rotX: -90,
      explodeDir: [0, -25, 0],
      color: "#cbd5e1",
      dimsMm: [innerWidthMm, depthMm],
    });

    // طاق یا قیدهای بالا (دوران +۹۰ درجه حول محور X)
    const isSinkOrBase = selectedType === "BASE" || selectedType === "SINK" || selectedType === "DRAWER";
    if (isSinkOrBase) {
      const railDepth = Math.max(8, D * 0.2);
      p3.push({
        id: "top",
        nameFa: "قید جلوی مهار طاق",
        category: "CARCASS",
        pos: [0, H / 2, D / 2 - railDepth / 2],
        planeSize: [W, railDepth],
        rotX: 90,
        explodeDir: [0, 25, 10],
        color: "#cbd5e1",
        dimsMm: [innerWidthMm, Math.round(railDepth * 10)],
      });
      p3.push({
        id: "top-back-rail",
        nameFa: "قید عقب مهار طاق",
        category: "CARCASS",
        pos: [0, H / 2, -D / 2 + railDepth / 2],
        planeSize: [W, railDepth],
        rotX: 90,
        explodeDir: [0, 25, -10],
        color: "#cbd5e1",
        dimsMm: [innerWidthMm, Math.round(railDepth * 10)],
      });
    } else {
      p3.push({
        id: "top",
        nameFa: "طاق یونیت",
        category: "CARCASS",
        pos: [0, H / 2, 0],
        planeSize: [W, D],
        rotX: 90,
        explodeDir: [0, 25, 0],
        color: "#cbd5e1",
        dimsMm: [innerWidthMm, depthMm],
      });
    }

    // پشت‌بند
    if (backMode !== "NONE") {
      p3.push({
        id: "back",
        nameFa: "پشت‌بند یونیت",
        category: "BACK",
        pos: [0, 0, -D / 2 + BT / 2],
        planeSize: [W, H],
        explodeDir: [0, 0, -35],
        color: "#f8fafc",
        dimsMm: [innerWidthMm, bodyHeightMm],
      });
    }

    // پاخور / پایه
    if (TK > 0) {
      p3.push({
        id: "toe-kick",
        nameFa: "پاخور / پایه جلویی",
        category: "CARCASS",
        pos: [0, -H / 2 - TK / 2, D / 2 - 3],
        planeSize: [W, TK],
        explodeDir: [0, -30, 15],
        color: "#94a3b8",
        dimsMm: [widthMm, toeKickMm],
      });
    }

    // وادارهای عمودی (دوران +۹۰ درجه حول محور Y)
    const clearSpanCm = Math.max(1, (W - 2 * CT - verticalDividers * CT) / (verticalDividers + 1));
    for (let vd = 0; vd < verticalDividers; vd++) {
      const divX = -W / 2 + CT + (vd + 1) * clearSpanCm + vd * CT + CT / 2;
      p3.push({
        id: `divider-${vd + 1}`,
        nameFa: `وادار عمودی ${vd + 1}`,
        category: "CARCASS",
        pos: [divX, 0, -0.5],
        planeSize: [Math.max(2, D - 1), Math.max(2, H - 2 * CT)],
        rotY: 90,
        explodeDir: [0, 0, 18],
        color: "#cbd5e1",
        dimsMm: [Math.max(10, depthMm - 10), Math.max(10, bodyHeightMm - 2 * carcassThicknessMm)],
      });
    }

    // طبقات متحرک و ثابت (دوران -۹۰ درجه حول محور X)
    const totalDiv = shelfCount + fixedShelfCount + 1;
    for (let s = 1; s <= shelfCount + fixedShelfCount; s++) {
      const yRel = -H / 2 + (H * s) / totalDiv;
      if (verticalDividers > 0) {
        for (let bay = 0; bay <= verticalDividers; bay++) {
          const bayX = -W / 2 + CT + bay * (clearSpanCm + CT) + clearSpanCm / 2;
          p3.push({
            id: `shelf-${s}-bay-${bay + 1}`,
            nameFa: `طبقه ${s} (دهانه ${bay + 1})`,
            category: "SHELF",
            pos: [bayX, yRel, 0.5],
            planeSize: [Math.max(2, clearSpanCm - 0.2), Math.max(2, D - 3)],
            rotX: -90,
            explodeDir: [0, 10, 20],
            color: "#cbd5e1",
            dimsMm: [shelfWidthMm, Math.max(10, depthMm - 30)],
          });
        }
      } else {
        p3.push({
          id: `shelf-${s}`,
          nameFa: `طبقه ${s}`,
          category: "SHELF",
          pos: [0, yRel, 0.5],
          planeSize: [Math.max(2, W - 2 * CT - 0.2), Math.max(2, D - 3)],
          rotX: -90,
          explodeDir: [0, 10, 20],
          color: "#cbd5e1",
          dimsMm: [shelfWidthMm, Math.max(10, depthMm - 30)],
        });
      }
    }

    // نمای انتهایی چپ و راست
    if (leftEndPanel) {
      p3.push({
        id: "end-panel-left",
        nameFa: "نمای انتهایی چپ",
        category: "FRONT",
        pos: [-W / 2 - FT, -TK / 2, FT / 2],
        planeSize: [D + FT, H + TK],
        rotY: -90,
        explodeDir: [-45, 0, 0],
        color: "#e2e8f0",
        dimsMm: [depthMm + frontThicknessMm, heightMm],
      });
    }
    if (rightEndPanel) {
      p3.push({
        id: "end-panel-right",
        nameFa: "نمای انتهایی راست",
        category: "FRONT",
        pos: [W / 2 + FT, -TK / 2, FT / 2],
        planeSize: [D + FT, H + TK],
        rotY: 90,
        explodeDir: [45, 0, 0],
        color: "#e2e8f0",
        dimsMm: [depthMm + frontThicknessMm, heightMm],
      });
    }

    // بال دوم یونیت کنج (L شکل)
    if (selectedType === "CORNER") {
      const arm2Ext = Math.max(10, (rightArmWidthMm - depthMm) * scale);
      p3.push({
        id: "corner-return-outer",
        nameFa: "بدنه بیرونی بال دوم کنج",
        category: "CARCASS",
        pos: [W / 2, 0, D / 2 + arm2Ext / 2],
        planeSize: [arm2Ext, H],
        rotY: 90,
        explodeDir: [30, 0, 20],
        color: "#cbd5e1",
        dimsMm: [Math.max(100, rightArmWidthMm - depthMm), bodyHeightMm],
      });
      p3.push({
        id: "corner-return-inner",
        nameFa: "بدنه داخلی بال دوم کنج",
        category: "CARCASS",
        pos: [W / 2 - D, 0, D / 2 + arm2Ext / 2],
        planeSize: [arm2Ext, H],
        rotY: -90,
        explodeDir: [-15, 0, 20],
        color: "#e2e8f0",
        dimsMm: [Math.max(100, rightArmWidthMm - depthMm), bodyHeightMm],
      });
      p3.push({
        id: "corner-return-end",
        nameFa: "دیواره انتهایی بال دوم کنج",
        category: "CARCASS",
        pos: [W / 2 - D / 2, 0, D / 2 + arm2Ext],
        planeSize: [D, H],
        explodeDir: [0, 0, 40],
        color: "#e2e8f0",
        dimsMm: [depthMm, bodyHeightMm],
      });
      p3.push({
        id: "corner-return-bottom",
        nameFa: "کف بال دوم کنج",
        category: "CARCASS",
        pos: [W / 2 - D / 2, -H / 2, D / 2 + arm2Ext / 2],
        planeSize: [D, arm2Ext],
        rotX: -90,
        explodeDir: [0, -25, 20],
        color: "#cbd5e1",
        dimsMm: [depthMm, Math.max(100, rightArmWidthMm - depthMm)],
      });
      p3.push({
        id: "corner-return-top",
        nameFa: "طاق بال دوم کنج",
        category: "CARCASS",
        pos: [W / 2 - D / 2, H / 2, D / 2 + arm2Ext / 2],
        planeSize: [D, arm2Ext],
        rotX: 90,
        explodeDir: [0, 25, 20],
        color: "#cbd5e1",
        dimsMm: [depthMm, Math.max(100, rightArmWidthMm - depthMm)],
      });
    }

    // تقسیم ارتفاع نما بین کشوها و درب‌ها تا روی هم نیفتند
    const gapCm = frontGap * scale;
    const drawerAreaH =
      drawerCount > 0
        ? frontLeaves > 0
          ? Math.min(H * 0.45, drawerCount * 16)
          : H
        : 0;
    const doorAreaH =
      frontLeaves > 0 ? Math.max(4, H - drawerAreaH - (drawerCount > 0 ? gapCm : 0)) : 0;

    // پیشانی کشوها
    const activeFrontColor =
      ralState.mode !== "UNASSIGNED" && ralState.hex
        ? ralState.hex
        : selectedPlusChoobDoor?.defaultColorHex;
    if (drawerCount > 0) {
      const drwH = (drawerAreaH - (drawerCount - 1) * gapCm) / drawerCount;
      const topEdge = H / 2;
      for (let d = 0; d < drawerCount; d++) {
        const yOffset = topEdge - drwH / 2 - d * (drwH + gapCm);
        p3.push({
          id: `drawer-${d + 1}`,
          nameFa: `پیشانی کشو ${d + 1}`,
          category: "FRONT",
          pos: [0, yOffset, D / 2 + FT / 2],
          planeSize: [Math.max(2, W - 0.4), Math.max(2, drwH - 0.3)],
          explodeDir: [0, 0, 45 + d * 10],
          color: activeFrontColor || "#e2e8f0",
          isFront: true,
          swing: "DRAWER",
          drawerSlide: 25 - d * 3,
          dimsMm: [widthMm, Math.round(drwH * 10)],
        });
      }
    }

    // نماهای درب
    if (frontLeaves > 0) {
      const spanW = selectedType === "CORNER" ? Math.max(15, W - D) : W;
      const spanStartX = -W / 2;
      const doorW = (spanW - (frontLeaves - 1) * gapCm) / frontLeaves;
      const doorCenterY = drawerCount > 0 ? -H / 2 + doorAreaH / 2 : 0;
      for (let i = 0; i < frontLeaves; i++) {
        const xOffset = spanStartX + doorW / 2 + i * (doorW + gapCm);
        const swing: "LEFT" | "RIGHT" = frontLeaves === 1 ? "RIGHT" : i === 0 ? "LEFT" : "RIGHT";
        p3.push({
          id: `front-${i + 1}`,
          nameFa: `درب ${frontLeaves === 1 ? "تک‌لنگه" : i === 0 ? "چپ" : "راست"} (${facadeStyleFa})`,
          category: "FRONT",
          pos: [xOffset, doorCenterY, D / 2 + FT / 2],
          planeSize: [Math.max(2, doorW - 0.3), Math.max(2, doorAreaH - 0.4)],
          explodeDir: [i === 0 ? -20 : 20, 0, 40],
          color: frontStyle === "GLASS" ? "rgba(186, 230, 253, 0.65)" : activeFrontColor || "#f1f5f9",
          isFront: true,
          swing,
          dimsMm: [Math.round(doorW * 10), Math.round(doorAreaH * 10)],
        });
      }
    }

    return p3;
  }, [
    widthMm,
    bodyHeightMm,
    heightMm,
    depthMm,
    rightArmWidthMm,
    carcassThicknessMm,
    frontThicknessMm,
    backThicknessMm,
    toeKickMm,
    backMode,
    selectedType,
    shelfCount,
    fixedShelfCount,
    verticalDividers,
    shelfWidthMm,
    innerWidthMm,
    leftEndPanel,
    rightEndPanel,
    frontLeaves,
    drawerCount,
    frontStyle,
    frontGap,
    ralState,
    selectedPlusChoobDoor,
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

    const assignedRalCode = ralState.mode !== "UNASSIGNED" && ralState.ralCode ? ralState.ralCode : undefined;
    const assignedRalNameFa = assignedRalCode ? ralState.ralNameFa || undefined : undefined;
    const doorModelCode = selectedPlusChoobDoor?.code;
    const frontNotes = [
      doorModelCode ? `مدل پلاس چوب: ${doorModelCode}` : "",
      assignedRalCode ? `رنگ: ${assignedRalCode}${assignedRalNameFa ? ` (${assignedRalNameFa})` : ""}` : "",
    ]
      .filter(Boolean)
      .join(" · ");

    const mappedParts: CustomPartItem[] = applied.map((p) => {
      const nextMaterial =
        p.partCategory === "FRONT" &&
        p.partType !== "GLASS" &&
        doorMaterial?.trim() &&
        /^(MDF|PVC)-\d+-COL1(?:-DRAWER)?$/i.test(p.material)
          ? doorMaterial.trim()
          : (p.partCategory === "CARCASS" || p.partCategory === "SHELF" || (p.partCategory === "BACK" && backMode === "FULL_16MM")) &&
              bodyMaterial?.trim() &&
              /^(MDF|PVC)-\d+-CARCASS$/i.test(p.material)
            ? bodyMaterial.trim()
            : p.material;
      const isFrontNonGlass = p.partCategory === "FRONT" && p.partType !== "GLASS";
      return {
        ...p,
        material: nextMaterial,
        rawMaterial: nextMaterial,
        ...(isFrontNonGlass && doorModelCode ? { doorModelCode, isCnc: true } : {}),
        ...(isFrontNonGlass && assignedRalCode
          ? { ralCode: assignedRalCode, ralNameFa: assignedRalNameFa, colorAssignMode: ralState.mode }
          : isFrontNonGlass
            ? { colorAssignMode: "UNASSIGNED" as ColorAssignmentMode }
            : {}),
        ...(isFrontNonGlass && frontNotes ? { notes: frontNotes } : {}),
        section: "CABINET",
      };
    });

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
            <NumericInput
              min={1}
              max={500}
              value={unitCount}
              onChange={(val) => setUnitCount(val)}
              className="w-12 h-6 px-1 text-center font-bold bg-transparent border-0 shadow-none"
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
                <NumericInput
                  id="unit-width-input"
                  aria-label="عرض کل (W)"
                  min={50}
                  max={10000}
                  step={10}
                  value={widthMm}
                  onChange={(val) => setWidthMm(val)}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label htmlFor="unit-height-input" className="text-[10px] text-muted-foreground block mb-1 font-bold">ارتفاع (H):</label>
                <NumericInput
                  id="unit-height-input"
                  aria-label="ارتفاع (H)"
                  min={100}
                  max={5000}
                  step={10}
                  value={heightMm}
                  onChange={(val) => setHeightMm(val)}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label htmlFor="unit-depth-input" className="text-[10px] text-muted-foreground block mb-1 font-bold">عمق (D):</label>
                <NumericInput
                  id="unit-depth-input"
                  aria-label="عمق (D)"
                  min={50}
                  max={3000}
                  step={10}
                  value={depthMm}
                  onChange={(val) => setDepthMm(val)}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
            </div>

            {selectedType === "CORNER" && (
              <div>
                <label htmlFor="unit-right-arm-input" className="text-[10px] text-muted-foreground block mb-1 font-bold">
                  طول بال دوم کنج (mm):
                </label>
                <NumericInput
                  id="unit-right-arm-input"
                  aria-label="طول بال دوم کنج"
                  min={200}
                  max={5000}
                  step={10}
                  value={rightArmWidthMm}
                  onChange={(val) => setRightArmWidthMm(val)}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
            )}

            {/* کارت شفاف‌سازی ابعاد بدنه ۱۸ میل و فضای مفید */}
            <div className="rounded-lg border bg-card p-2 text-[11px] leading-relaxed space-y-0.5">
              <div className="flex justify-between font-mono text-muted-foreground" dir="ltr">
                <span>عرض کل = {widthMm}mm</span>
                <span>پهلوها = 2 × {carcassThicknessMm}mm</span>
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
                <NumericInput
                  min={0}
                  max={500}
                  step={10}
                  value={toeKickMm}
                  onChange={(val) => setToeKickMm(val)}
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
                <NumericInput
                  min={0}
                  max={12}
                  value={shelfCount}
                  onChange={(val) => setShelfCount(val)}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground block mb-1 font-bold">طبقه ثابت:</label>
                <NumericInput
                  min={0}
                  max={8}
                  value={fixedShelfCount}
                  onChange={(val) => setFixedShelfCount(val)}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label htmlFor="unit-vertical-dividers-input" className="text-[10px] text-muted-foreground block mb-1 font-bold">وادار عمودی:</label>
                <NumericInput
                  id="unit-vertical-dividers-input"
                  aria-label="وادار عمودی"
                  min={0}
                  max={6}
                  value={verticalDividers}
                  onChange={(val) => setVerticalDividers(val)}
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
                <NumericInput
                  min={0}
                  max={10}
                  value={drawerCount}
                  onChange={(val) => setDrawerCount(val)}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground block mb-1 font-bold">درز بین لنگه‌ها (mm):</label>
                <NumericInput
                  min={0}
                  max={20}
                  step={0.5}
                  allowDecimal
                  value={frontGap}
                  onChange={(val) => setFrontGap(val)}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <label htmlFor="left-end-panel-toggle" className="flex items-center gap-2 text-[11px] font-bold text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  id="left-end-panel-toggle"
                  aria-label="نمای انتهایی چپ"
                  checked={leftEndPanel}
                  onChange={(e) => setLeftEndPanel(e.target.checked)}
                  className="size-4 rounded accent-violet-600"
                />
                <span>نمای انتهایی چپ</span>
              </label>
              <label htmlFor="right-end-panel-toggle" className="flex items-center gap-2 text-[11px] font-bold text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  id="right-end-panel-toggle"
                  aria-label="نمای انتهایی راست"
                  checked={rightEndPanel}
                  onChange={(e) => setRightEndPanel(e.target.checked)}
                  className="size-4 rounded accent-violet-600"
                />
                <span>نمای انتهایی راست</span>
              </label>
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
                تداوم رگهٔ چوب در عرض یونیت
              </label>
            </div>

            {(frontLeaves > 0 || drawerCount > 0) && (
              <div className="space-y-3 border-t pt-3">
                <div>
                  <span className="text-[10px] text-muted-foreground block mb-1 font-bold">ضخامت ورق درب و نما (mm):</span>
                  <div className="flex rounded-md border p-0.5" role="group" aria-label="ضخامت ورق درب و نما">
                    {[16, 18, 25].map((th) => {
                      const allowed = !selectedPlusChoobDoor || selectedPlusChoobDoor.thicknessesMm.includes(th);
                      return (
                        <button
                          key={th}
                          type="button"
                          disabled={!allowed}
                          aria-pressed={frontThicknessMm === th}
                          onClick={() => setFrontThicknessMm(th)}
                          className={cn(
                            "flex-1 rounded py-1 text-center font-bold text-[10px] transition-colors",
                            frontThicknessMm === th
                              ? "bg-violet-600 text-white"
                              : allowed
                                ? "text-muted-foreground hover:bg-muted"
                                : "text-muted-foreground/40 line-through cursor-not-allowed",
                          )}
                        >
                          {toFa(th)} میل
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border bg-background p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-black text-foreground">طرح درب پلاس چوب (۳۴ مدل CNC)</span>
                      <p className="text-[10px] text-muted-foreground">
                        {selectedPlusChoobDoor
                          ? `${selectedPlusChoobDoor.code} · ${selectedPlusChoobDoor.titleFa}`
                          : "انتخاب طرح CNC برای درب‌های این یونیت"}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-[10px] font-bold"
                      onClick={() => setShowDoorPicker((v) => !v)}
                    >
                      {showDoorPicker ? "بستن کاتالوگ" : "انتخاب طرح درب"}
                    </Button>
                  </div>
                  {showDoorPicker && (
                    <PlusChoobDoorGallery
                      compact
                      maxGridHeightClass="max-h-64"
                      selectedCode={selectedPlusChoobCode}
                      onSelectDoor={handleSelectPlusChoobDoor}
                      onClearSelection={() => setSelectedPlusChoobCode(null)}
                    />
                  )}
                </div>

                <RalColorSection
                  compact
                  defaultOpen={false}
                  value={ralState}
                  onSelectRal={(entry) =>
                    setRalState({
                      mode: entry.system ?? "RAL",
                      ralCode: entry.ralCode,
                      ralNameFa: entry.nameFa,
                      hex: entry.hex,
                    })
                  }
                  onSelectCustom={(code, hex, nameFa) =>
                    setRalState({
                      mode: "CUSTOM",
                      ralCode: code,
                      ralNameFa: nameFa || code,
                      hex,
                    })
                  }
                  onDeferColor={() =>
                    setRalState({ mode: "UNASSIGNED", ralCode: "", ralNameFa: "", hex: "" })
                  }
                />
              </div>
            )}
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
                ...(!hideHardware
                  ? [{ id: "HARDWARE", label: "یراق‌آلات و کاتالوگ بلوم", icon: Wrench }]
                  : []),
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
                    {(() => {
                      const maxDimCm = Math.max(
                        widthMm * 0.1,
                        bodyHeightMm * 0.1,
                        depthMm * 0.1,
                        selectedType === "CORNER" ? rightArmWidthMm * 0.1 : 0,
                      );
                      const pxScale = Math.min(4, 240 / Math.max(10, maxDimCm));

                      return parts3D.map((part) => {
                        const ex = explodeFactor;
                        const [posX, posY, posZ] = part.pos;
                        const [planeW, planeH] = part.planeSize;
                        const [dirX, dirY, dirZ] = part.explodeDir;

                        // محاسبه انیمیشن بازشوی درب
                        let rotDoor = 0;
                        let slideDrawer = 0;
                        if (doorsOpen && part.isFront) {
                          if (part.swing === "LEFT") rotDoor = -105;
                          else if (part.swing === "RIGHT") rotDoor = 105;
                          else if (part.swing === "DRAWER") slideDrawer = part.drawerSlide ?? 20;
                        }

                        const finalX = (posX + dirX * ex) * pxScale;
                        const finalY = (-posY - dirY * ex) * pxScale;
                        const finalZ = (posZ + dirZ * ex + slideDrawer) * pxScale;
                        const wPx = planeW * pxScale;
                        const hPx = planeH * pxScale;
                        const rotateXDeg = part.rotX ?? 0;
                        const rotateYDeg = (part.rotY ?? 0) + rotDoor;

                        const transformSegments = [
                          `translate3d(${finalX}px, ${finalY}px, ${finalZ}px)`,
                          ...(rotateXDeg !== 0 ? [`rotateX(${rotateXDeg}deg)`] : []),
                          ...(rotateYDeg !== 0 ? [`rotateY(${rotateYDeg}deg)`] : []),
                        ];
                        const isSelected = selectedPartKey === part.id;

                        return (
                          <div
                            key={part.id}
                            data-part-id={part.id}
                            style={{
                              width: `${wPx}px`,
                              height: `${hPx}px`,
                              left: `${-wPx / 2}px`,
                              top: `${-hPx / 2}px`,
                              position: "absolute",
                              transform: transformSegments.join(" "),
                              transformOrigin: part.swing === "LEFT" ? "left center" : part.swing === "RIGHT" ? "right center" : "center center",
                              transformStyle: "preserve-3d",
                              backgroundColor: part.color,
                              border: isSelected ? "2px solid #a855f7" : "1px solid rgba(15, 23, 42, 0.45)",
                              boxShadow: "0 4px 12px rgba(0,0,0,0.22)",
                              borderRadius: "2px",
                              pointerEvents: "auto",
                              opacity: part.isFront ? 0.94 : 0.88,
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPartKey(part.id);
                            }}
                            className="transition-all duration-200 hover:brightness-110 flex items-center justify-center"
                            title={`${part.nameFa} (${Math.round(part.dimsMm[0])}×${Math.round(part.dimsMm[1])} mm)`}
                          >
                            <span className="text-[8px] font-mono font-bold text-slate-800 opacity-65 pointer-events-none select-none">
                              {part.nameFa.slice(0, 14)}
                            </span>
                          </div>
                        );
                      });
                    })()}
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
            {activeTab === "CAD" && (() => {
              const leftPad = (leftEndPanel ? frontThicknessMm : 0) + 60;
              const rightPad = (rightEndPanel ? frontThicknessMm : 0) + 140;
              const planOffsetY = bodyHeightMm + (toeKickMm > 0 ? toeKickMm : 0) + 80;
              const totalSvgH =
                selectedType === "CORNER"
                  ? planOffsetY + rightArmWidthMm + 70
                  : heightMm + 110;
              const totalSvgW = widthMm + leftPad + rightPad;
              const planOriginX = Math.max(0, (widthMm - widthMm) / 2);

              return (
                <div className="space-y-3 flex-1 flex flex-col items-center justify-center">
                  <div className="w-full max-w-xl aspect-[4/3] rounded-xl border bg-slate-950 p-4 relative overflow-hidden flex items-center justify-center">
                    <svg
                      viewBox={`${-leftPad} -55 ${totalSvgW} ${totalSvgH}`}
                      className="w-full h-full text-slate-100"
                      style={{ maxHeight: "420px" }}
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

                      {/* نمای انتهایی چپ */}
                      {leftEndPanel && (
                        <g data-testid="cad-left-end-panel">
                          <rect
                            x={-frontThicknessMm}
                            y={0}
                            width={frontThicknessMm}
                            height={heightMm}
                            fill="#6366f1"
                            fillOpacity={0.35}
                            stroke="#818cf8"
                            strokeWidth={1.5}
                          />
                          <text
                            x={-frontThicknessMm - 6}
                            y={heightMm / 2}
                            fill="#a5b4fc"
                            fontSize={12}
                            textAnchor="end"
                          >
                            نمای چپ
                          </text>
                        </g>
                      )}

                      {/* نمای انتهایی راست */}
                      {rightEndPanel && (
                        <g data-testid="cad-right-end-panel">
                          <rect
                            x={widthMm}
                            y={0}
                            width={frontThicknessMm}
                            height={heightMm}
                            fill="#6366f1"
                            fillOpacity={0.35}
                            stroke="#818cf8"
                            strokeWidth={1.5}
                          />
                          <text
                            x={widthMm + frontThicknessMm + 6}
                            y={heightMm / 2}
                            fill="#a5b4fc"
                            fontSize={12}
                            textAnchor="start"
                          >
                            نمای راست
                          </text>
                        </g>
                      )}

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

                      {/* وادارهای عمودی */}
                      {Array.from({ length: verticalDividers }).map((_, vd) => {
                        const divX = Math.round(
                          carcassThicknessMm + (vd + 1) * clearSpanMm + vd * carcassThicknessMm,
                        );
                        return (
                          <g key={`div-${vd}`} data-testid={`cad-divider-${vd + 1}`}>
                            <rect
                              x={divX}
                              y={carcassThicknessMm}
                              width={carcassThicknessMm}
                              height={Math.max(1, bodyHeightMm - 2 * carcassThicknessMm)}
                              fill="#334155"
                              stroke="#cbd5e1"
                              strokeWidth={1}
                            />
                            <text
                              x={divX + carcassThicknessMm / 2}
                              y={bodyHeightMm - carcassThicknessMm - 8}
                              fill="#cbd5e1"
                              fontSize={11}
                              textAnchor="middle"
                            >
                              وادار {vd + 1}
                            </text>
                          </g>
                        );
                      })}

                      {/* طبقات (تفکیک در دهانه‌ها در صورت وجود وادار) */}
                      {Array.from({ length: shelfCount + fixedShelfCount }).map((_, s) => {
                        const totalDiv = shelfCount + fixedShelfCount + 1;
                        const sY = Math.round((bodyHeightMm * (s + 1)) / totalDiv);
                        if (verticalDividers > 0) {
                          return (
                            <g key={s}>
                              {Array.from({ length: verticalDividers + 1 }).map((__, bay) => {
                                const bayX = Math.round(
                                  carcassThicknessMm + bay * (clearSpanMm + carcassThicknessMm) + 1,
                                );
                                return (
                                  <rect
                                    key={`${s}-${bay}`}
                                    x={bayX}
                                    y={sY - carcassThicknessMm / 2}
                                    width={shelfWidthMm}
                                    height={carcassThicknessMm}
                                    fill="#64748b"
                                    stroke="#cbd5e1"
                                    strokeDasharray="4 2"
                                  />
                                );
                              })}
                              <text
                                x={widthMm / 2}
                                y={sY - 6}
                                fill="#94a3b8"
                                fontSize={12}
                                textAnchor="middle"
                              >
                                طبقه {s + 1} (دهانه {shelfWidthMm} mm)
                              </text>
                            </g>
                          );
                        }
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

                      {/* خطوط اندازه بیرونی عرض */}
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

                      {/* خط اندازه ارتفاع */}
                      <line x1={widthMm + (rightEndPanel ? frontThicknessMm + 25 : 25)} y1={0} x2={widthMm + (rightEndPanel ? frontThicknessMm + 25 : 25)} y2={bodyHeightMm} stroke="#38bdf8" strokeWidth={1.5} />
                      <line x1={widthMm + (rightEndPanel ? frontThicknessMm + 20 : 20)} y1={0} x2={widthMm + (rightEndPanel ? frontThicknessMm + 30 : 30)} y2={0} stroke="#38bdf8" strokeWidth={1.5} />
                      <line x1={widthMm + (rightEndPanel ? frontThicknessMm + 20 : 20)} y1={bodyHeightMm} x2={widthMm + (rightEndPanel ? frontThicknessMm + 30 : 30)} y2={bodyHeightMm} stroke="#38bdf8" strokeWidth={1.5} />
                      <text
                        x={widthMm + (rightEndPanel ? frontThicknessMm + 35 : 35)}
                        y={bodyHeightMm / 2}
                        fill="#38bdf8"
                        fontSize={14}
                        fontWeight="bold"
                      >
                        ارتفاع = {bodyHeightMm} mm
                      </text>

                      {/* نمای پلان L شکل از بالا برای یونیت کنج */}
                      {selectedType === "CORNER" && (
                        <g data-testid="cad-corner-l-plan" transform={`translate(${planOriginX}, ${planOffsetY})`}>
                          <text
                            x={widthMm / 2}
                            y={-18}
                            fill="#c4b5fd"
                            fontSize={16}
                            fontWeight="bold"
                            textAnchor="middle"
                          >
                            نمای پلان L شکل از بالا (بال اول {widthMm} × بال دوم {rightArmWidthMm} mm)
                          </text>
                          <path
                            d={`M 0 0 H ${widthMm} V ${rightArmWidthMm} H ${Math.max(0, widthMm - depthMm)} V ${depthMm} H 0 Z`}
                            fill="#1e293b"
                            stroke="#a78bfa"
                            strokeWidth={3}
                          />
                          <text
                            x={widthMm / 2}
                            y={depthMm / 2}
                            fill="#e2e8f0"
                            fontSize={14}
                            textAnchor="middle"
                          >
                            عمق بال: {depthMm} mm
                          </text>
                        </g>
                      )}
                    </svg>
                  </div>
                </div>
              );
            })()}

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
                              {categoryLabelFa(part.category)}
                            </Badge>
                          </td>
                          <td className="p-2 border font-mono font-bold">{part.final.lengthMm} mm</td>
                          <td className="p-2 border font-mono font-bold">{part.final.widthMm} mm</td>
                          <td className="p-2 border font-mono">{part.final.thicknessMm} mm</td>
                          <td className="p-2 border font-bold text-center">{part.quantityPerUnit * unitCount}</td>
                          <td className="p-2 border text-muted-foreground">{grainLabelFa(part.grain)}</td>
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
