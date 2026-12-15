"use client";

import * as React from "react";
import {
  Box,
  CheckCircle2,
  Eye,
  Layers,
  RotateCcw,
  Ruler,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DoorLeafPreview, type DoorPreviewMode } from "@/components/wood/door-leaf-preview";
import { buildDoorRowBuild, grooveMetrics } from "@/lib/design-library/door-row";
import type { DesignBuild } from "@/lib/design-library/types";
import { faToEn, toFa } from "@/lib/format";
import {
  PLUS_CHOOB_DOORS,
  getPlusChoobDoorByCode,
  type PlusChoobDoorEntry,
} from "@/lib/plus-choob-catalog";
import type { ColorAssignmentMode } from "@/lib/ral-colors";
import { cn } from "@/lib/utils";
import { calculateWebDimensions, parsePvcCodeToEdges, type PartEdgeConfig } from "./edge-deduction";

export type QuickItemKind =
  | "DOOR"
  | "DRAWER"
  | "COVER_PANEL"
  | "COLUMN"
  | "CROWN_PLINTH"
  | "PLINTH"
  | "FLUTED_PANEL"
  | "BODY"
  | "SHELF"
  | "BACK_PANEL"
  | "DRAWER_BOX"
  | "COUNTERTOP"
  | "SPECIAL_PART"
  | "DOOR_CNC"
  | "DOOR_GLASS"
  | "DECOR"
  | "GENERAL";

export type QuickHingeSide = "none" | "left" | "right" | "top";

export type QuickFinishType =
  | "POLYURETHANE"
  | "MEMBRANE"
  | "VENEER"
  | "HIGHGLOSS";

export type QuickGrainDirection = "auto" | "vertical" | "horizontal" | "free";

export interface QuickOrderControlState {
  defaultItemKind: QuickItemKind;
  ralCode: string;
  ralNameFa: string;
  colorHex: string;
  colorMode: ColorAssignmentMode;
  finishType: QuickFinishType;
  defaultDesignCode: string;
  glassPattern: string;
  slatPattern: string;
  columnFlower: string;
  crownPlinth: string;
  stripedPattern: "none" | "vertical" | "horizontal";
  steelStrip: "none" | "gold" | "silver";
  liner: "none" | "vertical" | "horizontal";
  packaging: "none" | "standard" | "premium";
  handleType?: string;
  doubleSidedFinish?: string;
  backGroove?: string;
  shelfPins?: string;
  cornerRadiusMm?: string;
  edgeThicknessMm?: string;
  grainDirection?: QuickGrainDirection;
  cncOversizeMm?: string;
  pressOversizePerSideMm?: number;
  cncTrimOversizePerSideMm?: number;
}

export const DEFAULT_QUICK_CONTROL_STATE: QuickOrderControlState = {
  defaultItemKind: "DOOR",
  ralCode: "",
  ralNameFa: "",
  colorHex: "",
  colorMode: "UNASSIGNED",
  finishType: "POLYURETHANE",
  defaultDesignCode: "",
  glassPattern: "none",
  slatPattern: "none",
  columnFlower: "none",
  crownPlinth: "none",
  stripedPattern: "none",
  steelStrip: "none",
  liner: "none",
  packaging: "none",
  handleType: "none",
  doubleSidedFinish: "none",
  backGroove: "none",
  shelfPins: "none",
  cornerRadiusMm: "0",
  edgeThicknessMm: "2",
  grainDirection: "auto",
  cncOversizeMm: "0",
};

export type QuickItemKindGroup =
  | "درب و نما"
  | "ستون و تزیینی"
  | "بدنه و سازه"
  | "صفحه و خاص";

export interface QuickItemKindOption {
  id: QuickItemKind;
  group: QuickItemKindGroup;
  label: string;
  shortLabel: string;
  category: "door_facade" | "decor" | "carcass" | "special";
  isDoor: boolean;
  supportsHinge: boolean;
  supportsHandle: boolean;
  supportsDesignCode: boolean;
  supportsBackGroove: boolean;
  supportsShelfPins: boolean;
  defaultMaterialId: string;
  defaultThickness: string;
  defaultPvcCode: string;
  defaultNamePrefix: string;
  recommendedOptionKeys: QuickRowOptionKey[];
}

export const QUICK_ITEM_KIND_GROUPS: QuickItemKindGroup[] = [
  "درب و نما",
  "ستون و تزیینی",
  "بدنه و سازه",
  "صفحه و خاص",
];

export const QUICK_ITEM_KIND_OPTIONS: QuickItemKindOption[] = [
  {
    id: "DOOR",
    group: "درب و نما",
    label: "درب",
    shortLabel: "درب",
    category: "door_facade",
    isDoor: true,
    supportsHinge: true,
    supportsHandle: true,
    supportsDesignCode: true,
    supportsBackGroove: false,
    supportsShelfPins: false,
    defaultMaterialId: "raw_mdf_18",
    defaultThickness: "18",
    defaultPvcCode: "0",
    defaultNamePrefix: "درب",
    recommendedOptionKeys: ["finishType", "glassPattern", "slatPattern", "steelStrip", "liner"],
  },
  {
    id: "DRAWER",
    group: "درب و نما",
    label: "جلوکشو",
    shortLabel: "جلوکشو",
    category: "door_facade",
    isDoor: false,
    supportsHinge: false,
    supportsHandle: true,
    supportsDesignCode: true,
    supportsBackGroove: false,
    supportsShelfPins: false,
    defaultMaterialId: "raw_mdf_18",
    defaultThickness: "18",
    defaultPvcCode: "0",
    defaultNamePrefix: "جلوکشو",
    recommendedOptionKeys: ["finishType", "stripedPattern", "steelStrip", "liner"],
  },
  {
    id: "COVER_PANEL",
    group: "درب و نما",
    label: "کاور نما / پنل جزیره",
    shortLabel: "کاور نما",
    category: "door_facade",
    isDoor: false,
    supportsHinge: false,
    supportsHandle: false,
    supportsDesignCode: true,
    supportsBackGroove: false,
    supportsShelfPins: false,
    defaultMaterialId: "raw_mdf_18",
    defaultThickness: "18",
    defaultPvcCode: "0",
    defaultNamePrefix: "کاور نما",
    recommendedOptionKeys: ["finishType", "stripedPattern", "steelStrip", "liner"],
  },
  {
    id: "COLUMN",
    group: "ستون و تزیینی",
    label: "ستون",
    shortLabel: "ستون",
    category: "decor",
    isDoor: false,
    supportsHinge: false,
    supportsHandle: false,
    supportsDesignCode: true,
    supportsBackGroove: false,
    supportsShelfPins: false,
    defaultMaterialId: "raw_mdf_25",
    defaultThickness: "25",
    defaultPvcCode: "0",
    defaultNamePrefix: "ستون",
    recommendedOptionKeys: ["finishType", "columnFlower", "stripedPattern", "liner"],
  },
  {
    id: "CROWN_PLINTH",
    group: "ستون و تزیینی",
    label: "تاج",
    shortLabel: "تاج",
    category: "decor",
    isDoor: false,
    supportsHinge: false,
    supportsHandle: false,
    supportsDesignCode: true,
    supportsBackGroove: false,
    supportsShelfPins: false,
    defaultMaterialId: "raw_mdf_18",
    defaultThickness: "18",
    defaultPvcCode: "0",
    defaultNamePrefix: "تاج",
    recommendedOptionKeys: ["finishType", "crownPlinth", "packaging"],
  },
  {
    id: "PLINTH",
    group: "ستون و تزیینی",
    label: "پاخور / زیرپاخور",
    shortLabel: "پاخور",
    category: "decor",
    isDoor: false,
    supportsHinge: false,
    supportsHandle: false,
    supportsDesignCode: false,
    supportsBackGroove: false,
    supportsShelfPins: false,
    defaultMaterialId: "white_16",
    defaultThickness: "16",
    defaultPvcCode: "1t",
    defaultNamePrefix: "پاخور",
    recommendedOptionKeys: ["finishType", "crownPlinth"],
  },
  {
    id: "FLUTED_PANEL",
    group: "ستون و تزیینی",
    label: "پنل شیاردار / ترمووال",
    shortLabel: "پنل شیاردار",
    category: "decor",
    isDoor: false,
    supportsHinge: false,
    supportsHandle: false,
    supportsDesignCode: true,
    supportsBackGroove: false,
    supportsShelfPins: false,
    defaultMaterialId: "raw_mdf_18",
    defaultThickness: "18",
    defaultPvcCode: "0",
    defaultNamePrefix: "پنل شیاردار",
    recommendedOptionKeys: ["finishType", "stripedPattern", "liner", "steelStrip"],
  },
  {
    id: "BODY",
    group: "بدنه و سازه",
    label: "بدنه / دیواره",
    shortLabel: "بدنه",
    category: "carcass",
    isDoor: false,
    supportsHinge: false,
    supportsHandle: false,
    supportsDesignCode: false,
    supportsBackGroove: true,
    supportsShelfPins: true,
    defaultMaterialId: "white_16",
    defaultThickness: "16",
    defaultPvcCode: "1t",
    defaultNamePrefix: "بدنه",
    recommendedOptionKeys: ["liner", "packaging"],
  },
  {
    id: "SHELF",
    group: "بدنه و سازه",
    label: "طبقه / رف",
    shortLabel: "طبقه",
    category: "carcass",
    isDoor: false,
    supportsHinge: false,
    supportsHandle: false,
    supportsDesignCode: false,
    supportsBackGroove: false,
    supportsShelfPins: false,
    defaultMaterialId: "white_16",
    defaultThickness: "16",
    defaultPvcCode: "1t",
    defaultNamePrefix: "طبقه",
    recommendedOptionKeys: ["liner", "packaging"],
  },
  {
    id: "BACK_PANEL",
    group: "بدنه و سازه",
    label: "فیبر پشت",
    shortLabel: "فیبر پشت",
    category: "carcass",
    isDoor: false,
    supportsHinge: false,
    supportsHandle: false,
    supportsDesignCode: false,
    supportsBackGroove: false,
    supportsShelfPins: false,
    defaultMaterialId: "fiber_4",
    defaultThickness: "4",
    defaultPvcCode: "0",
    defaultNamePrefix: "فیبر پشت",
    recommendedOptionKeys: ["packaging"],
  },
  {
    id: "DRAWER_BOX",
    group: "بدنه و سازه",
    label: "باکس کشو",
    shortLabel: "باکس کشو",
    category: "carcass",
    isDoor: false,
    supportsHinge: false,
    supportsHandle: false,
    supportsDesignCode: false,
    supportsBackGroove: true,
    supportsShelfPins: false,
    defaultMaterialId: "white_16",
    defaultThickness: "16",
    defaultPvcCode: "1t",
    defaultNamePrefix: "باکس کشو",
    recommendedOptionKeys: ["packaging"],
  },
  {
    id: "COUNTERTOP",
    group: "صفحه و خاص",
    label: "صفحه / تاپ",
    shortLabel: "صفحه / تاپ",
    category: "special",
    isDoor: false,
    supportsHinge: false,
    supportsHandle: false,
    supportsDesignCode: false,
    supportsBackGroove: false,
    supportsShelfPins: false,
    defaultMaterialId: "top_32",
    defaultThickness: "32",
    defaultPvcCode: "2t1a",
    defaultNamePrefix: "صفحه",
    recommendedOptionKeys: ["finishType", "packaging"],
  },
  {
    id: "SPECIAL_PART",
    group: "صفحه و خاص",
    label: "قطعه خاص",
    shortLabel: "قطعه خاص",
    category: "special",
    isDoor: false,
    supportsHinge: false,
    supportsHandle: false,
    supportsDesignCode: true,
    supportsBackGroove: true,
    supportsShelfPins: false,
    defaultMaterialId: "raw_mdf_18",
    defaultThickness: "18",
    defaultPvcCode: "4",
    defaultNamePrefix: "قطعه خاص",
    recommendedOptionKeys: ["finishType", "steelStrip", "liner", "packaging"],
  },
];

export function getQuickItemKindMeta(kind: QuickItemKind): QuickItemKindOption {
  if (kind === "DOOR_CNC" || kind === "DOOR_GLASS") return QUICK_ITEM_KIND_OPTIONS[0];
  if (kind === "DECOR") return QUICK_ITEM_KIND_OPTIONS[3];
  if (kind === "GENERAL") return QUICK_ITEM_KIND_OPTIONS[7];
  return (
    QUICK_ITEM_KIND_OPTIONS.find((opt) => opt.id === kind) ?? QUICK_ITEM_KIND_OPTIONS[0]
  );
}

export const HANDLE_TYPE_OPTIONS = [
  { value: "none", label: "ندارد", shortLabel: "ندارد" },
  { value: "two_hole_96", label: "دوپیچ ۹۶mm", shortLabel: "دوپیچ ۹۶" },
  { value: "two_hole_128", label: "دوپیچ ۱۲۸mm", shortLabel: "دوپیچ ۱۲۸" },
  { value: "two_hole_160", label: "دوپیچ ۱۶۰mm", shortLabel: "دوپیچ ۱۶۰" },
  { value: "two_hole_192", label: "دوپیچ ۱۹۲mm", shortLabel: "دوپیچ ۱۹۲" },
  { value: "two_hole_320", label: "دوپیچ ۳۲۰mm", shortLabel: "دوپیچ ۳۲۰" },
  { value: "knob", label: "دکمه‌ای (تک‌پیچ)", shortLabel: "دکمه‌ای" },
  { value: "gola_top", label: "مخفی بالا (J-Pull)", shortLabel: "مخفی بالا" },
  { value: "gola_bottom", label: "مخفی پایین (J-Pull)", shortLabel: "مخفی پایین" },
  { value: "tip_on", label: "تیپ‌آن (مگنتی)", shortLabel: "تیپ‌آن" },
] as const;

export const DOUBLE_SIDED_OPTIONS = [
  { value: "none", label: "یک‌رو (پشت خام/سفید)" },
  { value: "same_color", label: "دورو رنگ هم‌کد" },
  { value: "veneer_both", label: "دورو روکش چوب" },
] as const;

export const BACK_GROOVE_OPTIONS = [
  { value: "none", label: "ندارد" },
  { value: "back_left", label: "شیار فیبر لبه چپ" },
  { value: "back_right", label: "شیار فیبر لبه راست" },
  { value: "back_top", label: "شیار فیبر لبه بالا" },
  { value: "back_bottom", label: "شیار فیبر لبه پایین" },
] as const;

export const SHELF_PIN_OPTIONS = [
  { value: "none", label: "ندارد" },
  { value: "system32_full", label: "سیستم ۳۲ کامل (۲ ردیف)" },
  { value: "system32_mid", label: "میانی (۳ تایی)" },
] as const;

export const CORNER_RADIUS_OPTIONS = [
  { value: "0", label: "تیز (R0)" },
  { value: "10", label: "گوشه‌گرد R10" },
  { value: "20", label: "گوشه‌گرد R20" },
  { value: "30", label: "گوشه‌گرد R30" },
  { value: "50", label: "گوشه‌گرد R50" },
] as const;

export const CNC_OVERSIZE_OPTIONS = [
  { value: "0", label: "۰ mm (خالص)" },
  { value: "3", label: "+۳ mm هر طرف" },
  { value: "5", label: "+۵ mm هر طرف" },
  { value: "10", label: "+۱۰ mm هر طرف" },
  { value: "20", label: "+۲۰ mm هر طرف" },
] as const;

export const GRAIN_DIRECTION_OPTIONS = [
  { value: "auto", label: "خودکار بر اساس ورق" },
  { value: "vertical", label: "قفل عمودی (راستای طول)" },
  { value: "horizontal", label: "قفل افقی (راستای عرض)" },
  { value: "free", label: "آزاد (چرخشی در برش)" },
] as const;

export const EDGE_THICKNESS_OPTIONS = [
  { value: "1", label: "۱ میل" },
  { value: "2", label: "۲ میل" },
] as const;

export const MITER_OPTIONS = [
  { value: "none", label: "فارسی‌بر: ندارد" },
  { value: "1", label: "۱ لبه (۴۵°)" },
  { value: "2", label: "۲ لبه (۴۵°)" },
  { value: "4", label: "۴ لبه (۴۵°)" },
  { value: "45_top", label: "فارسی‌بر بالا" },
  { value: "45_bottom", label: "فارسی‌بر پایین" },
  { value: "45_left", label: "فارسی‌بر چپ" },
  { value: "45_right", label: "فارسی‌بر راست" },
  { value: "45_all", label: "فارسی‌بر دور تا دور" },
] as const;

export function edgesToPvcCodeFromConfig(edges: PartEdgeConfig): string {
  const lenCount = (edges.top ? 1 : 0) + (edges.bottom ? 1 : 0);
  const widCount = (edges.left ? 1 : 0) + (edges.right ? 1 : 0);
  if (lenCount === 2 && widCount === 2) return "4";
  if (lenCount === 2 && widCount === 1) return "2t1a";
  if (lenCount === 1 && widCount === 2) return "1t2a";
  if (lenCount === 2 && widCount === 0) return "2t";
  if (lenCount === 1 && widCount === 1) return "1t1a";
  if (lenCount === 1 && widCount === 0) return "1t";
  if (lenCount === 0 && widCount === 2) return "2a";
  if (lenCount === 0 && widCount === 1) return "1a";
  return "0";
}

export function resolveMiterSides(miter?: string): {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
} {
  const clean = String(miter || "none").trim().toLowerCase();
  if (!clean || clean === "none") {
    return { top: false, bottom: false, left: false, right: false };
  }
  if (clean === "45_all" || clean === "4" || clean === "45" || clean === "all") {
    return { top: true, bottom: true, left: true, right: true };
  }
  if (clean === "45_top" || clean === "top" || clean === "1") {
    return { top: true, bottom: false, left: false, right: false };
  }
  if (clean === "45_bottom" || clean === "bottom") {
    return { top: false, bottom: true, left: false, right: false };
  }
  if (clean === "45_left" || clean === "left") {
    return { top: false, bottom: false, left: true, right: false };
  }
  if (clean === "45_right" || clean === "right") {
    return { top: false, bottom: false, left: false, right: true };
  }
  if (clean === "2") {
    return { top: true, bottom: true, left: false, right: false };
  }
  return { top: false, bottom: false, left: false, right: false };
}

export type QuickRowOptionKey =
  | "finishType"
  | "glassPattern"
  | "slatPattern"
  | "columnFlower"
  | "crownPlinth"
  | "stripedPattern"
  | "steelStrip"
  | "liner"
  | "packaging";

export interface QuickRowOptionDef {
  key: QuickRowOptionKey;
  shortcutDigit: string;
  label: string;
  ariaLabel: string;
  defaultValue: string;
  options: Array<{ value: string; label: string; chipLabel?: string }>;
}

export const ROW_OPTION_DEFS: QuickRowOptionDef[] = [
  {
    key: "finishType",
    shortcutDigit: "1",
    label: "نوع پوشش / رنگ",
    ariaLabel: "نوع پوشش / رنگ",
    defaultValue: "POLYURETHANE",
    options: [
      { value: "POLYURETHANE", label: "پلی‌اورتان" },
      { value: "MEMBRANE", label: "ممبران / وکیوم", chipLabel: "ممبران" },
      { value: "VENEER", label: "روکش چوب", chipLabel: "روکش چوب" },
      { value: "HIGHGLOSS", label: "هایگلاس", chipLabel: "هایگلاس" },
    ],
  },
  {
    key: "glassPattern",
    shortcutDigit: "2",
    label: "طرح شیشه‌خور",
    ariaLabel: "طرح شیشه‌خور",
    defaultValue: "none",
    options: [
      { value: "none", label: "ندارد" },
      { value: "1x1", label: "شیشه 1x1", chipLabel: "شیشه 1x1" },
      { value: "2x2", label: "شیشه 2x2", chipLabel: "شیشه 2x2" },
      { value: "3x2", label: "شیشه 3x2", chipLabel: "شیشه 3x2" },
      { value: "4x2", label: "شیشه 4x2", chipLabel: "شیشه 4x2" },
    ],
  },
  {
    key: "slatPattern",
    shortcutDigit: "3",
    label: "طرح میله‌ای",
    ariaLabel: "طرح میله‌ای",
    defaultValue: "none",
    options: [
      { value: "none", label: "ندارد" },
      { value: "vertical", label: "میله عمودی", chipLabel: "میله عمودی" },
      { value: "horizontal", label: "میله افقی", chipLabel: "میله افقی" },
    ],
  },
  {
    key: "columnFlower",
    shortcutDigit: "4",
    label: "گل و سرستون",
    ariaLabel: "گل و سرستون",
    defaultValue: "none",
    options: [
      { value: "none", label: "ندارد" },
      { value: "classic", label: "سرستون کلاسیک", chipLabel: "سرستون کلاسیک" },
      { value: "neoclassic", label: "سرستون نئوکلاسیک", chipLabel: "نئوکلاسیک" },
      { value: "fluted", label: "ستون شیاردار", chipLabel: "ستون شیاردار" },
    ],
  },
  {
    key: "crownPlinth",
    shortcutDigit: "5",
    label: "طرح تاج و پاخور",
    ariaLabel: "طرح تاج و پاخور",
    defaultValue: "none",
    options: [
      { value: "none", label: "ندارد" },
      { value: "classic", label: "تاج کلاسیک", chipLabel: "تاج کلاسیک" },
      { value: "neoclassic", label: "تاج نئوکلاسیک", chipLabel: "تاج نئوکلاسیک" },
      { value: "modern", label: "پاخور مدرن", chipLabel: "پاخور مدرن" },
    ],
  },
  {
    key: "stripedPattern",
    shortcutDigit: "6",
    label: "طرح راه‌راه",
    ariaLabel: "طرح راه‌راه",
    defaultValue: "none",
    options: [
      { value: "none", label: "ندارد" },
      { value: "vertical", label: "راه‌راه عمودی", chipLabel: "راه‌راه عمودی" },
      { value: "horizontal", label: "راه‌راه افقی", chipLabel: "راه‌راه افقی" },
    ],
  },
  {
    key: "steelStrip",
    shortcutDigit: "7",
    label: "نوار استیل",
    ariaLabel: "نوار استیل",
    defaultValue: "none",
    options: [
      { value: "none", label: "ندارد" },
      { value: "gold", label: "استیل طلایی", chipLabel: "استیل طلایی" },
      { value: "silver", label: "استیل نقره‌ای", chipLabel: "استیل نقره‌ای" },
    ],
  },
  {
    key: "liner",
    shortcutDigit: "8",
    label: "لاینر",
    ariaLabel: "لاینر",
    defaultValue: "none",
    options: [
      { value: "none", label: "ندارد" },
      { value: "vertical", label: "لاینر عمودی", chipLabel: "لاینر عمودی" },
      { value: "horizontal", label: "لاینر افقی", chipLabel: "لاینر افقی" },
    ],
  },
  {
    key: "packaging",
    shortcutDigit: "9",
    label: "بسته‌بندی",
    ariaLabel: "بسته‌بندی",
    defaultValue: "none",
    options: [
      { value: "none", label: "ندارد" },
      { value: "standard", label: "بسته استاندارد", chipLabel: "بسته استاندارد" },
      { value: "premium", label: "بسته ویژه", chipLabel: "بسته ویژه" },
    ],
  },
];

export function getActiveRowOptionChips(
  ctrl: Pick<QuickOrderControlState, QuickRowOptionKey>,
  includeFinishIfNonDefault = false,
): Array<{ key: QuickRowOptionKey; label: string }> {
  const chips: Array<{ key: QuickRowOptionKey; label: string }> = [];
  for (const def of ROW_OPTION_DEFS) {
    const val = ctrl[def.key];
    if (def.key === "finishType" && !includeFinishIfNonDefault) continue;
    if (!val || val === def.defaultValue) continue;
    const match = def.options.find((o) => o.value === val);
    if (match) {
      chips.push({ key: def.key, label: match.chipLabel || match.label });
    }
  }
  return chips;
}

export const FINISH_TYPE_LABELS: Record<QuickFinishType, string> = {
  POLYURETHANE: "پلی‌اورتان",
  MEMBRANE: "ممبران / وکیوم",
  VENEER: "روکش چوب",
  HIGHGLOSS: "هایگلاس",
};

export const HINGE_SIDE_LABELS: Record<QuickHingeSide, string> = {
  none: "ندارد",
  left: "گازور چپ",
  right: "گازور راست",
  top: "گازور بالا (جکی)",
};

export interface QuickDoorStyleOption {
  code: string;
  titleFa: string;
  isCnc: boolean;
  templateCode: string;
  templateParams: Record<string, number | string | boolean>;
  plusChoobDoor?: PlusChoobDoorEntry;
}

const KARDO_BASE_DOOR_STYLES: QuickDoorStyleOption[] = [
  {
    code: "KD-DOOR-FLAT",
    titleFa: "درب ساده / تخت",
    isCnc: false,
    templateCode: "KD-DOOR-FLAT",
    templateParams: { frameWidth: 0, grooveCount: 0 },
  },
  {
    code: "KD-DOOR-SHAKER",
    titleFa: "درب شیکر مونتاژی (۵ تکه)",
    isCnc: true,
    templateCode: "KD-DOOR-SHAKER",
    templateParams: { frameWidth: 65, borderLeft: 65, borderTop: 65, borderRight: 65, borderBottom: 65 },
  },
  {
    code: "KD-CAB-DOOR-SHAKER-CNC",
    titleFa: "درب شیکر یک‌تکه CNC",
    isCnc: true,
    templateCode: "KD-CAB-DOOR-SHAKER-CNC",
    templateParams: { frameWidth: 65, borderLeft: 65, borderTop: 65, borderRight: 65, borderBottom: 65 },
  },
  {
    code: "KD-DOOR-DOUBLE-FRAME",
    titleFa: "درب قاب دوبل کلاسیک",
    isCnc: true,
    templateCode: "KD-DOOR-DOUBLE-FRAME",
    templateParams: { frameWidth: 75, borderLeft: 75, borderTop: 75, borderRight: 75, borderBottom: 75 },
  },
  {
    code: "KD-DOOR-ARCH-CROWN",
    titleFa: "درب تاج قوسی کلاسیک",
    isCnc: true,
    templateCode: "KD-DOOR-ARCH-CROWN",
    templateParams: { frameWidth: 70, crownRise: 75, crownMode: "INTERNAL" },
  },
  {
    code: "KD-DOOR-GLASS",
    titleFa: "درب قاب شیشه‌خور",
    isCnc: true,
    templateCode: "KD-DOOR-GLASS",
    templateParams: { frameWidth: 65, glass: true, rows: 1, cols: 1 },
  },
  {
    code: "KD-DOOR-SLAT",
    titleFa: "درب میله‌ای / کرکره‌ای",
    isCnc: true,
    templateCode: "KD-DOOR-SLAT",
    templateParams: { frameWidth: 55, slatCount: 8, slatWidth: 40, slatGap: 8 },
  },
  {
    code: "KD-DOOR-GROOVE-V",
    titleFa: "درب شیاردار عمودی (راه‌راه)",
    isCnc: true,
    templateCode: "KD-DOOR-GROOVE-V",
    templateParams: { frameWidth: 0, grooveCount: 8, grooveDirection: "V", grooveMargin: 25, grooveWidth: 6 },
  },
  {
    code: "KD-DOOR-GROOVE-H",
    titleFa: "درب شیاردار افقی",
    isCnc: true,
    templateCode: "KD-DOOR-GROOVE-H",
    templateParams: { frameWidth: 0, grooveCount: 6, grooveDirection: "H", grooveMargin: 25, grooveWidth: 6 },
  },
];

export const QUICK_DOOR_STYLE_OPTIONS: QuickDoorStyleOption[] = [
  ...PLUS_CHOOB_DOORS.map((door) => ({
    code: door.code,
    titleFa: door.titleFa,
    isCnc: true,
    templateCode: door.kardoTemplateCode,
    templateParams: door.kardoTemplateParams,
    plusChoobDoor: door,
  })),
  ...KARDO_BASE_DOOR_STYLES,
];

/**
 * تشخیص فوری کد طرح از روی کد پلاس‌چوب (مثل DN 2030 یا 2030)،
 * کد الگوی کاردو (KD-DOOR-SHAKER) یا کلیدواژه‌های فارسی.
 */
export function resolveDesignSelection(codeOrQuery: string | undefined | null): QuickDoorStyleOption | null {
  const raw = faToEn(String(codeOrQuery ?? "")).trim();
  if (!raw) return null;

  const plusChoob = getPlusChoobDoorByCode(raw);
  if (plusChoob) {
    return {
      code: plusChoob.code,
      titleFa: plusChoob.titleFa,
      isCnc: true,
      templateCode: plusChoob.kardoTemplateCode,
      templateParams: plusChoob.kardoTemplateParams,
      plusChoobDoor: plusChoob,
    };
  }

  const upper = raw.toUpperCase();
  const byCode = KARDO_BASE_DOOR_STYLES.find((s) => s.code.toUpperCase() === upper);
  if (byCode) return byCode;

  const lower = raw.toLowerCase();
  if (lower.includes("شیشه") || lower === "glass") {
    return KARDO_BASE_DOOR_STYLES.find((s) => s.code === "KD-DOOR-GLASS") ?? null;
  }
  if (lower.includes("میله") || lower.includes("لوور") || lower === "slat") {
    return KARDO_BASE_DOOR_STYLES.find((s) => s.code === "KD-DOOR-SLAT") ?? null;
  }
  if (lower.includes("دوبل") || lower.includes("کلاسیک")) {
    return KARDO_BASE_DOOR_STYLES.find((s) => s.code === "KD-DOOR-DOUBLE-FRAME") ?? null;
  }
  if (lower.includes("قوس") || lower.includes("تاج")) {
    return KARDO_BASE_DOOR_STYLES.find((s) => s.code === "KD-DOOR-ARCH-CROWN") ?? null;
  }
  if (lower.includes("شیکر") || lower === "shaker") {
    return KARDO_BASE_DOOR_STYLES.find((s) => s.code === "KD-CAB-DOOR-SHAKER-CNC") ?? null;
  }
  if (lower.includes("شیار افقی")) {
    return KARDO_BASE_DOOR_STYLES.find((s) => s.code === "KD-DOOR-GROOVE-H") ?? null;
  }
  if (lower.includes("شیار") || lower.includes("راه‌راه") || lower.includes("راه راه") || lower.includes("فلوت")) {
    return KARDO_BASE_DOOR_STYLES.find((s) => s.code === "KD-DOOR-GROOVE-V") ?? null;
  }
  if (lower.includes("ساده") || lower.includes("تخت") || lower === "flat") {
    return KARDO_BASE_DOOR_STYLES.find((s) => s.code === "KD-DOOR-FLAT") ?? null;
  }

  const titleMatch = QUICK_DOOR_STYLE_OPTIONS.find((opt) =>
    opt.titleFa.toLowerCase().includes(lower),
  );
  return titleMatch ?? null;
}

export function calculateAutoHingeCount(heightMm: number, hingeSide: QuickHingeSide): number {
  if (hingeSide === "none") return 0;
  if (hingeSide === "top") return 2;
  if (heightMm >= 1600) return 4;
  if (heightMm >= 900) return 3;
  return 2;
}

/**
 * محاسبه دقیق مختصات مرکز سوراخ‌های گازور (بر حسب میلی‌متر از لبه بالا)
 */
export function computeHingeYPositionsMm(
  heightMm: number,
  hingeSide: QuickHingeSide,
): number[] {
  const count = calculateAutoHingeCount(heightMm, hingeSide);
  if (count <= 0) return [];
  if (hingeSide === "top") return [22.5, 22.5];

  const H = Math.max(100, heightMm);
  const edgeMargin = H < 320 ? Math.round(H * 0.25) : 100;
  const firstY = edgeMargin;
  const lastY = H - edgeMargin;
  if (count === 1) return [Math.round(H / 2)];
  const step = (lastY - firstY) / (count - 1);
  return Array.from({ length: count }, (_, i) => Math.round(firstY + step * i));
}

export function computePartEngineeringMetrics(params: {
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  count: number;
  itemKind: QuickItemKind;
  hingeSide: QuickHingeSide;
  pvcCode: string;
  pvcEdges?: PartEdgeConfig;
  steelStrip: string;
  liner: string;
  hasCnc: boolean;
  edgeThicknessMm?: number;
  edgeThicknessBySide?: Partial<Record<keyof PartEdgeConfig, number>>;
  cncOversizeMm?: number;
  pressOversizePerSideMm?: number;
  cncTrimOversizePerSideMm?: number;
  miter?: string;
  backGroove?: string;
  shelfPins?: string;
  doubleSidedFinish?: string;
  handleType?: string;
  cornerRadiusMm?: number;
}) {
  const W = params.widthMm;
  const H = params.heightMm;
  const T = Math.max(3, params.thicknessMm || 18);
  const qty = Math.max(1, params.count || 1);

  const areaM2 = Number(((W * H) / 1_000_000).toFixed(3));
  const totalAreaM2 = Number((areaM2 * qty).toFixed(3));
  const perimeterM = Number(((2 * (W + H)) / 1000).toFixed(2));
  // چگالی استاندارد ام‌دی‌اف کارگاهی ~ ۷۵۰ کیلوگرم بر مترمکعب
  const weightKg = Number((areaM2 * (T / 1000) * 750).toFixed(2));
  const hingeYPositionsMm = computeHingeYPositionsMm(H, params.hingeSide);

  // قرارداد کانونی ۳: top/bottom (L1/L2) در راستای ارتفاع H و کسر از W؛ left/right (W1/W2) در راستای عرض W و کسر از H
  const edges = params.pvcEdges ?? parsePvcCodeToEdges(params.pvcCode) ?? {};
  const pvcMmPerPiece =
    (edges.top ? H : 0) + (edges.bottom ? H : 0) + (edges.left ? W : 0) + (edges.right ? W : 0);
  const pvcMetersPerPiece = Number((pvcMmPerPiece / 1000).toFixed(2));
  const totalPvcMeters = Number((pvcMetersPerPiece * qty).toFixed(2));

  const dimensions = calculateWebDimensions({
    name: params.itemKind, count: qty, width: W, height: H,
    edges, edgeThickness: params.edgeThicknessMm, edgeThicknessBySide: params.edgeThicknessBySide,
    cncOversizeMm: params.cncOversizeMm,
    pressOversizePerSideMm: params.pressOversizePerSideMm,
    cncTrimOversizePerSideMm: params.cncTrimOversizePerSideMm,
  });
  const cutWidthMm = dimensions.cutDims?.widthMm ?? null;
  const cutHeightMm = dimensions.cutDims?.heightMm ?? null;
  const hasEdgeDeduction = dimensions.status === "OK" && Object.keys(dimensions.edgeBandsMm).length > 0;
  const hasOversize = dimensions.status === "OK" &&
    (dimensions.pressOversizePerSideMm > 0 || dimensions.cncTrimOversizePerSideMm > 0);

  const hasBackGroove = Boolean(params.backGroove && params.backGroove !== "none");
  const hasShelfPins = Boolean(params.shelfPins && params.shelfPins !== "none");
  const hasMiter = Boolean(params.miter && params.miter !== "none");
  const hasCornerRadius = Number(params.cornerRadiusMm) > 0;
  const hasGolaHandle = params.handleType === "gola_top" || params.handleType === "gola_bottom";

  const workshopRoute: string[] = ["برش"];
  if (pvcMmPerPiece > 0 || (params.pvcCode && params.pvcCode !== "0")) workshopRoute.push("نوار PVC");
  if (hasMiter) workshopRoute.push("فارسی‌بر ۴۵°");
  if (
    params.hasCnc ||
    params.hingeSide !== "none" ||
    params.steelStrip !== "none" ||
    params.liner !== "none" ||
    hasBackGroove ||
    hasShelfPins ||
    hasCornerRadius ||
    hasGolaHandle
  ) {
    workshopRoute.push("CNC / سوراخ");
  }
  if (
    params.itemKind === "DOOR" ||
    params.itemKind === "DOOR_CNC" ||
    params.itemKind === "DOOR_GLASS" ||
    params.itemKind === "DRAWER" ||
    params.itemKind === "COVER_PANEL" ||
    params.itemKind === "COLUMN" ||
    params.itemKind === "CROWN_PLINTH" ||
    params.itemKind === "PLINTH" ||
    params.itemKind === "FLUTED_PANEL" ||
    (params.doubleSidedFinish && params.doubleSidedFinish !== "none")
  ) {
    if (params.doubleSidedFinish === "same_color") {
      workshopRoute.push("رنگ دو رو");
    } else if (params.doubleSidedFinish === "veneer_both") {
      workshopRoute.push("تکمیل / روکش");
    } else {
      workshopRoute.push("تکمیل / رنگ");
    }
  }
  workshopRoute.push("کنترل و بسته‌بندی");

  return {
    areaM2,
    totalAreaM2,
    perimeterM,
    weightKg,
    hingeCount: hingeYPositionsMm.length,
    hingeYPositionsMm,
    workshopRoute,
    pvcMetersPerPiece,
    totalPvcMeters,
    dimensions,
    cutWidthMm,
    cutHeightMm,
    hasEdgeDeduction,
    hasOversize,
  };
}

export function parseGlassGrid(pattern: string): { rows: number; cols: number } {
  const en = faToEn(String(pattern || "")).trim();
  const m = en.match(/(\d+)\s*[x×*\/]\s*(\d+)/i);
  if (m) {
    const r = Math.max(1, Math.min(8, Number(m[1]) || 1));
    const c = Math.max(1, Math.min(8, Number(m[2]) || 1));
    return { rows: r, cols: c };
  }
  const singleNum = en.match(/^(\d+)$/);
  if (singleNum) {
    const n = Math.max(1, Math.min(6, Number(singleNum[1]) || 1));
    return { rows: n, cols: 1 };
  }
  return { rows: 1, cols: 1 };
}

export interface QuickRowPreviewInput {
  name: string;
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  itemKind: QuickItemKind;
  designCode: string;
  hingeSide: QuickHingeSide;
  steelStrip: string;
  liner: string;
  materialColorHex: string;
  materialId?: string;
  controlState: QuickOrderControlState;
}

export function buildQuickRowPreviewBuild(input: QuickRowPreviewInput): DesignBuild | null {
  const W = Number.isFinite(input.widthMm) && input.widthMm > 20 ? input.widthMm : 400;
  const H = Number.isFinite(input.heightMm) && input.heightMm > 20 ? input.heightMm : 716;
  const T = Number.isFinite(input.thicknessMm) && input.thicknessMm > 2 ? input.thicknessMm : 18;

  const resolved = resolveDesignSelection(input.designCode || input.controlState.defaultDesignCode);

  let templateCode = resolved?.templateCode;
  if (!templateCode) {
    if (input.itemKind === "DOOR_GLASS") templateCode = "KD-DOOR-GLASS";
    else if (input.itemKind === "DOOR_CNC") templateCode = "KD-CAB-DOOR-SHAKER-CNC";
    else if (input.itemKind === "FLUTED_PANEL") templateCode = "KD-DOOR-GROOVE-V";
    else if (input.itemKind === "COVER_PANEL") templateCode = "KD-CAB-FIXED-PANEL";
    else if (input.itemKind === "COLUMN" || input.itemKind === "DECOR") {
      templateCode =
        input.controlState.columnFlower === "classic" ||
        input.controlState.columnFlower === "neoclassic"
          ? "KD-DOOR-SHAKER"
          : "KD-DOOR-GROOVE-V";
    } else if (input.itemKind === "CROWN_PLINTH") {
      templateCode =
        input.controlState.crownPlinth === "classic" ||
        input.controlState.crownPlinth === "neoclassic"
          ? "KD-DOOR-ARCH-CROWN"
          : "KD-DOOR-GROOVE-H";
    } else if (input.itemKind === "PLINTH") {
      templateCode =
        input.controlState.crownPlinth !== "none" ? "KD-DOOR-GROOVE-H" : "KD-DOOR-FLAT";
    } else if (input.itemKind === "DRAWER") templateCode = "KD-DRAWER-FRONT";
    else if (
      input.itemKind === "BODY" ||
      input.itemKind === "SHELF" ||
      input.itemKind === "BACK_PANEL" ||
      input.itemKind === "DRAWER_BOX" ||
      input.itemKind === "COUNTERTOP" ||
      input.itemKind === "SPECIAL_PART" ||
      input.itemKind === "GENERAL"
    ) {
      templateCode = "KD-DOOR-FLAT";
    } else if (
      input.controlState.slatPattern !== "none" &&
      input.controlState.slatPattern.trim() !== ""
    ) {
      templateCode = "KD-DOOR-SLAT";
    } else templateCode = "KD-DOOR-FLAT";
  }

  const hasGlass =
    input.itemKind === "DOOR_GLASS" ||
    templateCode === "KD-DOOR-GLASS" ||
    (input.controlState.glassPattern !== "none" && input.controlState.glassPattern.trim() !== "");

  if (
    hasGlass &&
    (templateCode === "KD-DOOR-FLAT" ||
      templateCode === "KD-DOOR-GROOVE-V" ||
      templateCode === "KD-DOOR-GROOVE-H")
  ) {
    templateCode = "KD-DOOR-GLASS";
  }
  const glassGrid = parseGlassGrid(input.controlState.glassPattern);

  const effectiveSteel =
    input.steelStrip && input.steelStrip !== "none"
      ? input.steelStrip
      : input.controlState.steelStrip;
  const steelStripColor =
    effectiveSteel === "gold" ? "GOLD" : effectiveSteel === "silver" ? "SILVER" : "NONE";

  const effectiveLiner =
    input.liner && input.liner !== "none" ? input.liner : input.controlState.liner;

  const isNaturalWoodMat = Boolean(
    input.materialId?.includes("walnut") || input.materialId?.includes("oak"),
  );

  const colorHex =
    (input.controlState.colorMode !== "UNASSIGNED" && input.controlState.colorHex) ||
    (isNaturalWoodMat ? input.materialColorHex : "") ||
    resolved?.plusChoobDoor?.defaultColorHex ||
    input.materialColorHex ||
    "#efe2cc";

  const coatingType =
    input.controlState.finishType === "POLYURETHANE"
      ? "POLYURETHANE"
      : input.controlState.finishType === "VENEER" || isNaturalWoodMat
        ? "WOOD_VENEER"
        : input.controlState.finishType === "HIGHGLOSS"
          ? "HIGH_GLOSS"
          : "PVC_MEMBRANE";

  const glossLevel =
    input.controlState.finishType === "HIGHGLOSS"
      ? "GLOSS"
      : resolved?.plusChoobDoor?.defaultFinish === "gloss"
        ? "GLOSS"
        : resolved?.plusChoobDoor?.defaultFinish === "semi_gloss"
          ? "SATIN"
          : "MATTE";

  const baseParams: Record<string, number | string | boolean> = {
    ...(resolved?.templateParams ?? {}),
  };

  // محدودکردن پهنای قاب روی ابعاد کوچک تا هندسهٔ وسط معتبر بماند
  const maxSafeBorder = Math.max(15, Math.floor(Math.min(W, H) * 0.25));
  const rawFrame = Number(
    baseParams.frameWidth ?? (templateCode === "KD-DOOR-FLAT" ? 0 : 60),
  );
  const safeFrame =
    rawFrame > 0
      ? Math.min(rawFrame, maxSafeBorder)
      : hasGlass
        ? Math.min(60, maxSafeBorder)
        : 0;

  let grooveCount = Number(baseParams.grooveCount ?? 0);
  let grooveDirection = String(baseParams.grooveDirection ?? "V");

  if (
    (input.itemKind === "COLUMN" || input.itemKind === "DECOR") &&
    !resolved &&
    grooveCount === 0 &&
    input.controlState.columnFlower !== "classic" &&
    input.controlState.columnFlower !== "neoclassic"
  ) {
    grooveCount = Math.max(3, Math.min(8, Math.floor(W / 28)));
    grooveDirection = "V";
  }
  if (input.itemKind === "FLUTED_PANEL" && !resolved && grooveCount === 0) {
    grooveCount = Math.max(5, Math.min(18, Math.floor(W / 24)));
    grooveDirection = "V";
  }
  if (input.itemKind === "CROWN_PLINTH" && !resolved && grooveCount === 0) {
    grooveCount = 2;
    grooveDirection = "H";
  }
  if (input.controlState.stripedPattern !== "none") {
    grooveCount = Math.max(grooveCount, 8);
    grooveDirection = input.controlState.stripedPattern === "horizontal" ? "H" : "V";
  }
  if (effectiveLiner !== "none" && grooveCount === 0) {
    grooveCount = 1;
    grooveDirection = effectiveLiner === "horizontal" ? "H" : "V";
  }

  const kindMeta = getQuickItemKindMeta(input.itemKind);
  const isDoorItem = kindMeta.isDoor;
  const hingeCountForBuilder =
    !kindMeta.supportsHinge || input.hingeSide === "none" || input.hingeSide === "top"
      ? 0
      : calculateAutoHingeCount(H, input.hingeSide);
  const swingForBuilder =
    input.hingeSide === "left"
      ? "LEFT"
      : input.hingeSide === "top"
        ? "TOP"
        : "RIGHT";

  const rawHandle = input.controlState.handleType || "none";
  const handleCcMatch = rawHandle.match(/^two_hole_(\d+)$/);
  const mappedHandleType =
    !kindMeta.supportsHandle || rawHandle === "none" || rawHandle.startsWith("gola_") || rawHandle === "tip_on"
      ? "NONE"
      : rawHandle === "knob"
        ? "KNOB"
        : handleCcMatch
          ? "TWO_HOLE"
          : "NONE";
  const mappedHandleCc = handleCcMatch ? Number(handleCcMatch[1]) : 128;
  const cornerRadiusVal = Math.max(0, Number(input.controlState.cornerRadiusMm || 0));
  const grainVal = input.controlState.grainDirection === "horizontal" ? "HORIZONTAL" : "VERTICAL";

  return buildDoorRowBuild({
    templateCode,
    params: {
      ...baseParams,
      width: W,
      height: H,
      thickness: T,
      displayColor: colorHex,
      coatingType,
      glossLevel,
      grain: grainVal,
      core: isNaturalWoodMat ? "WOOD" : "MDF",
      frameWidth: safeFrame,
      borderLeft: safeFrame,
      borderTop: safeFrame,
      borderRight: safeFrame,
      borderBottom: safeFrame,
      cornerRadius: cornerRadiusVal,
      glass: hasGlass,
      rows: hasGlass ? glassGrid.rows : 1,
      cols: hasGlass ? glassGrid.cols : 1,
      grooveCount,
      grooveDirection,
      grooveMargin: Number(baseParams.grooveMargin ?? 20),
      grooveWidth: Number(baseParams.grooveWidth ?? 6),
      steelStripColor,
      linerLed: effectiveLiner !== "none",
      swing: swingForBuilder,
      hingeCount: hingeCountForBuilder,
      handleType: mappedHandleType,
      handleCCMm: mappedHandleCc,
      unitName: input.name,
    },
  });
}

/**
 * پیش‌نمایش مینیاتوری خطی داخل ستون «نمای کلی» جدول
 */
export function InlineRowMiniSchematic({
  widthMm,
  heightMm,
  build,
  hingeSide,
  steelStrip,
  liner,
  isActive,
  onClick,
  itemKind = "DOOR",
  pvcCode = "0",
  pvcEdges,
  miter = "none",
  handleType = "none",
  backGroove = "none",
  shelfPins = "none",
  cornerRadiusMm = 0,
  grainDirection = "auto",
}: {
  widthMm: number;
  heightMm: number;
  build: DesignBuild | null;
  hingeSide: QuickHingeSide;
  steelStrip: string;
  liner: string;
  isActive: boolean;
  onClick: () => void;
  itemKind?: QuickItemKind;
  pvcCode?: string;
  pvcEdges?: PartEdgeConfig;
  miter?: string;
  handleType?: string;
  backGroove?: string;
  shelfPins?: string;
  cornerRadiusMm?: number;
  grainDirection?: QuickGrainDirection;
}) {
  const W = Math.max(40, widthMm || 400);
  const H = Math.max(40, heightMm || 716);
  const box = 40;
  const scale = Math.min((box - 8) / W, (box - 8) / H);
  const dw = Math.max(9, W * scale);
  const dh = Math.max(9, H * scale);
  const ox = (box - dw) / 2;
  const oy = (box - dh) / 2;

  const baseColor = build?.materials[0]?.displayColor ?? "#efe2cc";
  const framed = Boolean(
    build &&
      (build.style === "SHAKER" ||
        build.style === "SHAKER_CNC" ||
        build.style === "DOUBLE_FRAME" ||
        build.style === "ARCH_CROWN" ||
        build.style === "GLASS"),
  );
  const isGlass = Boolean(build?.parts.some((p) => p.category === "GLASS"));
  const grooves = (build?.geometry.primitives ?? []).filter(
    (p): p is Extract<typeof p, { kind: "line" }> => p.kind === "line" && p.layer === "GROOVE",
  );
  const hingeCount = calculateAutoHingeCount(H, hingeSide);
  const frameInset = Math.min(dw, dh) * 0.16;
  const edges = pvcEdges ?? parsePvcCodeToEdges(pvcCode) ?? {};
  const miterSides = resolveMiterSides(miter);
  const rx = cornerRadiusMm > 0 ? Math.min(dw * 0.25, dh * 0.25, Math.max(2, cornerRadiusMm * scale)) : 1.2;
  const isBackPanel = itemKind === "BACK_PANEL";
  const isColumn = itemKind === "COLUMN";
  const isCrown = itemKind === "CROWN_PLINTH" || itemKind === "PLINTH";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="مشاهده پیش‌نمایش ردیف"
      title="نمایش دوبعدی و سه‌بعدی این ردیف"
      className={cn(
        "group relative inline-flex items-center justify-center rounded-[8px] border p-0.5 transition-all",
        isActive
          ? "border-primary bg-primary/10 ring-2 ring-primary/30"
          : "border-border/80 bg-muted/30 hover:border-primary/60 hover:bg-primary/5",
      )}
    >
      <svg width={box} height={box} viewBox={`0 0 ${box} ${box}`} className="block">
        <rect
          x={ox}
          y={oy}
          width={dw}
          height={dh}
          rx={rx}
          fill={baseColor}
          stroke="#334155"
          strokeWidth={1.1}
        />

        {isBackPanel && (
          <>
            <line x1={ox + 2} y1={oy + 2} x2={ox + dw - 2} y2={oy + dh - 2} stroke="#94a3b8" strokeWidth={0.7} strokeDasharray="2 2" />
            <line x1={ox + dw - 2} y1={oy + 2} x2={ox + 2} y2={oy + dh - 2} stroke="#94a3b8" strokeWidth={0.7} strokeDasharray="2 2" />
          </>
        )}

        {isColumn && (
          <>
            <line x1={ox} y1={oy + Math.min(5, dh * 0.16)} x2={ox + dw} y2={oy + Math.min(5, dh * 0.16)} stroke="#475569" strokeWidth={0.85} />
            <line x1={ox} y1={oy + dh - Math.min(5, dh * 0.16)} x2={ox + dw} y2={oy + dh - Math.min(5, dh * 0.16)} stroke="#475569" strokeWidth={0.85} />
          </>
        )}

        {isCrown && (
          <line x1={ox + 1} y1={oy + dh * 0.45} x2={ox + dw - 1} y2={oy + dh * 0.45} stroke="#475569" strokeWidth={0.85} />
        )}

        {framed && (
          <rect
            x={ox + frameInset}
            y={oy + frameInset}
            width={Math.max(4, dw - frameInset * 2)}
            height={Math.max(4, dh - frameInset * 2)}
            fill={isGlass ? "#bae6fd" : "none"}
            fillOpacity={isGlass ? 0.78 : 1}
            stroke={isGlass ? "#0284c7" : "#475569"}
            strokeWidth={0.9}
          />
        )}

        {grooves.slice(0, 10).map((g, i) => (
          <line
            key={i}
            x1={ox + (g.x1 / W) * dw}
            y1={oy + (g.y1 / H) * dh}
            x2={ox + (g.x2 / W) * dw}
            y2={oy + (g.y2 / H) * dh}
            stroke="#92400e"
            strokeOpacity={0.65}
            strokeWidth={0.75}
          />
        ))}

        {backGroove && backGroove !== "none" && (
          <line
            x1={backGroove === "back_top" || backGroove === "back_bottom" ? ox + 1.5 : backGroove === "back_left" ? ox + 2.5 : ox + dw - 2.5}
            y1={backGroove === "back_top" ? oy + 2.5 : backGroove === "back_bottom" ? oy + dh - 2.5 : oy + 1.5}
            x2={backGroove === "back_top" || backGroove === "back_bottom" ? ox + dw - 1.5 : backGroove === "back_left" ? ox + 2.5 : ox + dw - 2.5}
            y2={backGroove === "back_top" ? oy + 2.5 : backGroove === "back_bottom" ? oy + dh - 2.5 : oy + dh - 1.5}
            stroke="#7c3aed"
            strokeWidth={0.9}
            strokeDasharray="2 1.5"
          />
        )}

        {shelfPins && shelfPins !== "none" && (
          <>
            {[0.25, 0.5, 0.75].map((f) => (
              <React.Fragment key={f}>
                <circle cx={ox + 3} cy={oy + dh * f} r={0.85} fill="#0f766e" />
                <circle cx={ox + dw - 3} cy={oy + dh * f} r={0.85} fill="#0f766e" />
              </React.Fragment>
            ))}
          </>
        )}

        {steelStrip !== "none" && (
          <line
            x1={ox + dw * 0.22}
            y1={oy + 2}
            x2={ox + dw * 0.22}
            y2={oy + dh - 2}
            stroke={steelStrip === "gold" ? "#eab308" : "#cbd5e1"}
            strokeWidth={1.4}
          />
        )}

        {liner !== "none" && (
          <line
            x1={liner === "horizontal" ? ox + 2 : ox + dw - 3.5}
            y1={liner === "horizontal" ? oy + 3.5 : oy + 2}
            x2={liner === "horizontal" ? ox + dw - 2 : ox + dw - 3.5}
            y2={liner === "horizontal" ? oy + 3.5 : oy + dh - 2}
            stroke="#06b6d4"
            strokeWidth={1.2}
          />
        )}

        {grainDirection === "horizontal" && (
          <line x1={ox + dw * 0.3} y1={oy + dh * 0.5} x2={ox + dw * 0.7} y2={oy + dh * 0.5} stroke="#78350f" strokeOpacity={0.45} strokeWidth={0.8} />
        )}

        {/* قرارداد ۳: top/bottom (L1/L2) = لبه‌های طولی عمودی راست و چپ؛ left/right (W1/W2) = لبه‌های عرضی افقی بالا و پایین */}
        {edges.top && <line x1={ox + dw} y1={oy} x2={ox + dw} y2={oy + dh} stroke="#0284c7" strokeWidth={1.7} />}
        {edges.bottom && <line x1={ox} y1={oy} x2={ox} y2={oy + dh} stroke="#0284c7" strokeWidth={1.7} />}
        {edges.left && <line x1={ox} y1={oy} x2={ox + dw} y2={oy} stroke="#0284c7" strokeWidth={1.7} />}
        {edges.right && <line x1={ox} y1={oy + dh} x2={ox + dw} y2={oy + dh} stroke="#0284c7" strokeWidth={1.7} />}

        {miterSides.top && <line x1={ox} y1={oy + 0.8} x2={ox + dw} y2={oy + 0.8} stroke="#ea580c" strokeWidth={1.3} strokeDasharray="2 1" />}
        {miterSides.bottom && <line x1={ox} y1={oy + dh - 0.8} x2={ox + dw} y2={oy + dh - 0.8} stroke="#ea580c" strokeWidth={1.3} strokeDasharray="2 1" />}
        {miterSides.left && <line x1={ox + 0.8} y1={oy} x2={ox + 0.8} y2={oy + dh} stroke="#ea580c" strokeWidth={1.3} strokeDasharray="2 1" />}
        {miterSides.right && <line x1={ox + dw - 0.8} y1={oy} x2={ox + dw - 0.8} y2={oy + dh} stroke="#ea580c" strokeWidth={1.3} strokeDasharray="2 1" />}

        {handleType && handleType !== "none" && handleType !== "tip_on" && (
          handleType === "knob" ? (
            <circle
              cx={
                itemKind === "DRAWER" || hingeSide === "top"
                  ? ox + dw * 0.5
                  : hingeSide === "left"
                    ? ox + dw - 3.2
                    : ox + 3.2
              }
              cy={
                hingeSide === "top" ? oy + dh - 3.2 : oy + dh * 0.5
              }
              r={1.3}
              fill="#0f172a"
            />
          ) : handleType === "gola_top" || handleType === "gola_bottom" ? (
            <line
              x1={ox + 2}
              y1={handleType === "gola_top" ? oy + 2.2 : oy + dh - 2.2}
              x2={ox + dw - 2}
              y2={handleType === "gola_top" ? oy + 2.2 : oy + dh - 2.2}
              stroke="#0f172a"
              strokeWidth={1.3}
            />
          ) : itemKind === "DRAWER" || hingeSide === "top" ? (
            <line
              x1={ox + dw * 0.32}
              y1={hingeSide === "top" ? oy + dh - 3.2 : oy + dh * 0.5}
              x2={ox + dw * 0.68}
              y2={hingeSide === "top" ? oy + dh - 3.2 : oy + dh * 0.5}
              stroke="#0f172a"
              strokeWidth={1.3}
              strokeLinecap="round"
            />
          ) : (
            <line
              x1={hingeSide === "left" ? ox + dw - 3.2 : ox + 3.2}
              y1={oy + dh * 0.35}
              x2={hingeSide === "left" ? ox + dw - 3.2 : ox + 3.2}
              y2={oy + dh * 0.65}
              stroke="#0f172a"
              strokeWidth={1.3}
              strokeLinecap="round"
            />
          )
        )}

        {hingeSide === "left" &&
          Array.from({ length: hingeCount }, (_, idx) => (
            <circle
              key={`hl-${idx}`}
              cx={ox + 2.8}
              cy={oy + (dh * (idx + 1)) / (hingeCount + 1)}
              r={1.6}
              fill="#dc2626"
            />
          ))}
        {hingeSide === "right" &&
          Array.from({ length: hingeCount }, (_, idx) => (
            <circle
              key={`hr-${idx}`}
              cx={ox + dw - 2.8}
              cy={oy + (dh * (idx + 1)) / (hingeCount + 1)}
              r={1.6}
              fill="#dc2626"
            />
          ))}
        {hingeSide === "top" &&
          [0.24, 0.76].map((frac, idx) => (
            <circle
              key={`ht-${idx}`}
              cx={ox + dw * frac}
              cy={oy + 2.8}
              r={1.6}
              fill="#dc2626"
            />
          ))}
      </svg>
    </button>
  );
}

/**
 * مقطع عرضی مهندسی زنده (Cross-Section) زیر نمای دوبعدی:
 * نمایش ضخامت ورق، نوار PVC، فارسی‌بر ۴۵°، شیار CNC/فیبر پشت، گازور Ø35×13 و پروفیل تاج/ستون
 */
export function PartCrossSectionDiagram({
  thicknessMm,
  pvcCode,
  pvcEdges,
  edgeThicknessMm,
  miter,
  backGroove,
  hingeSide,
  itemKind,
  hasCnc,
  doubleSidedFinish,
  baseColor,
}: {
  thicknessMm: number;
  pvcCode: string;
  pvcEdges?: PartEdgeConfig;
  edgeThicknessMm: number;
  miter: string;
  backGroove: string;
  hingeSide: QuickHingeSide;
  itemKind: QuickItemKind;
  hasCnc: boolean;
  doubleSidedFinish: string;
  baseColor: string;
}) {
  const edges = pvcEdges ?? parsePvcCodeToEdges(pvcCode) ?? {};
  const miterSides = resolveMiterSides(miter);
  const T = Math.max(3, Math.round(thicknessMm || 18));
  const svgW = 280;
  const svgH = 74;
  const barX = 36;
  const barW = 208;
  const barH = Math.max(14, Math.min(34, T * 1.35));
  const barY = (svgH - barH) / 2;
  const hasBackGroove = Boolean(backGroove && backGroove !== "none");
  const isCrown = itemKind === "CROWN_PLINTH" || itemKind === "PLINTH";
  const isColumn = itemKind === "COLUMN" || itemKind === "FLUTED_PANEL";
  const wSidesLabel = [edges.left && "W1", edges.right && "W2"].filter(Boolean).join("+");

  return (
    <div
      className="rounded-[9px] border border-[var(--separator)] bg-muted/25 px-2 py-1.5 space-y-1"
      aria-label="مقطع جانبی قطعه"
    >
      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span className="font-semibold text-foreground">مقطع جانبی (برش عرضی)</span>
        <div className="flex items-center gap-1.5 font-mono nums-en" dir="ltr">
          {wSidesLabel && (
            <span className="rounded bg-sky-500/15 px-1 text-[9px] font-bold text-sky-700 dark:text-sky-300">
              {wSidesLabel} {edgeThicknessMm}mm
            </span>
          )}
          <span>T={T}mm</span>
        </div>
      </div>
      <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-[58px] block">
        <rect
          x={barX}
          y={barY}
          width={barW}
          height={barH}
          fill={baseColor}
          stroke="#334155"
          strokeWidth={1.3}
          rx={1}
        />

        <line x1={barX} y1={barY + 1.5} x2={barX + barW} y2={barY + 1.5} stroke="#0f172a" strokeOpacity={0.35} strokeWidth={1.5} />
        {doubleSidedFinish && doubleSidedFinish !== "none" && (
          <line x1={barX} y1={barY + barH - 1.5} x2={barX + barW} y2={barY + barH - 1.5} stroke="#0284c7" strokeOpacity={0.8} strokeWidth={2} />
        )}

        {edges.bottom && (
          <rect x={barX - 4} y={barY} width={4} height={barH} fill="#0284c7" rx={0.5} />
        )}
        {edges.top && (
          <rect x={barX + barW} y={barY} width={4} height={barH} fill="#0284c7" rx={0.5} />
        )}

        {miterSides.left && (
          <polygon
            points={`${barX},${barY} ${barX + barH * 0.65},${barY} ${barX},${barY + barH * 0.65}`}
            fill="#f97316"
            fillOpacity={0.78}
          />
        )}
        {miterSides.right && (
          <polygon
            points={`${barX + barW},${barY} ${barX + barW - barH * 0.65},${barY} ${barX + barW},${barY + barH * 0.65}`}
            fill="#f97316"
            fillOpacity={0.78}
          />
        )}
        {(miterSides.top || miterSides.bottom) && !miterSides.left && !miterSides.right && (
          <line x1={barX} y1={barY + 2} x2={barX + barW} y2={barY + 2} stroke="#f97316" strokeWidth={2} strokeDasharray="5 3" />
        )}

        {isCrown && (
          <polygon
            points={`${barX + 18},${barY} ${barX + 42},${barY + 7} ${barX + barW - 42},${barY + 7} ${barX + barW - 18},${barY}`}
            fill="#ffffff"
            fillOpacity={0.65}
            stroke="#64748b"
            strokeWidth={0.9}
          />
        )}
        {(hasCnc || isColumn) && !isCrown && (
          <>
            {[0.25, 0.4, 0.55, 0.7].map((f, i) => (
              <polygon
                key={i}
                points={`${barX + barW * f - 4},${barY} ${barX + barW * f},${barY + 5} ${barX + barW * f + 4},${barY}`}
                fill="#ffffff"
                stroke="#b45309"
                strokeWidth={0.8}
              />
            ))}
          </>
        )}

        {hasBackGroove && (
          <rect
            x={
              backGroove === "back_right"
                ? barX + barW - 24
                : backGroove === "back_top" || backGroove === "back_bottom"
                  ? barX + barW / 2 - 14
                  : barX + 16
            }
            y={barY + barH - 7}
            width={backGroove === "back_top" || backGroove === "back_bottom" ? 28 : 8}
            height={7}
            fill="#ffffff"
            stroke="#7c3aed"
            strokeWidth={1}
          />
        )}

        {hingeSide !== "none" && (
          <rect
            x={
              hingeSide === "left"
                ? barX + 18
                : hingeSide === "top"
                  ? barX + barW / 2 - 12
                  : barX + barW - 42
            }
            y={barY + barH - Math.min(barH * 0.72, 13)}
            width={24}
            height={Math.min(barH * 0.72, 13)}
            fill="#fee2e2"
            stroke="#dc2626"
            strokeWidth={1}
          />
        )}

        <text x={18} y={svgH / 2 + 3} textAnchor="middle" fontSize="9" fontWeight="700" fill="#0284c7">
          {edges.bottom ? `L2 ${edgeThicknessMm}` : "L2"}
        </text>
        <text x={svgW - 18} y={svgH / 2 + 3} textAnchor="middle" fontSize="9" fontWeight="700" fill="#0284c7">
          {edges.top ? `L1 ${edgeThicknessMm}` : "L1"}
        </text>
        <text x={barX + barW / 2} y={barY - 5} textAnchor="middle" fontSize="8.5" fill="#475569">
          {isCrown
            ? "پروفیل ابزارخور رو"
            : isColumn
              ? "شیار فلوت / رویه"
              : hasCnc
                ? "حکاکی / قاب CNC رویه"
                : "سطح رویه"}
        </text>
        <text x={barX + barW / 2} y={barY + barH + 11} textAnchor="middle" fontSize="8.5" fill="#64748b">
          {hingeSide !== "none"
            ? "پشت: گازور Ø35×13"
            : hasBackGroove
              ? "پشت: شیار فیبر ۴×۸mm"
              : doubleSidedFinish && doubleSidedFinish !== "none"
                ? "پشت: هم‌رو / تکمیل‌شده"
                : "پشت قطعه"}
        </text>
      </svg>
    </div>
  );
}

/**
 * شماتیک مهندسی دوبعدی اختصاصی برای قطعات غیر-درب (بدنه، ستون، تاج، پاخور، طبقه، فیبر پشت، صفحه، قطعه خاص)
 */
export function Part2DTechnicalSchematic({
  name,
  itemKind,
  widthMm,
  heightMm,
  mode,
  baseColor,
  pvcCode,
  pvcEdges,
  edgeThicknessMm,
  miter,
  backGroove,
  shelfPins,
  columnFlower,
  crownPlinth,
  steelStrip,
  liner,
  cornerRadiusMm,
  grainDirection,
}: {
  name: string;
  itemKind: QuickItemKind;
  widthMm: number;
  heightMm: number;
  mode: DoorPreviewMode;
  baseColor: string;
  pvcCode: string;
  pvcEdges?: PartEdgeConfig;
  edgeThicknessMm: number;
  miter: string;
  backGroove: string;
  shelfPins: string;
  columnFlower: string;
  crownPlinth: string;
  steelStrip: string;
  liner: string;
  cornerRadiusMm: number;
  grainDirection: QuickGrainDirection;
}) {
  const W = Math.max(40, widthMm || 400);
  const H = Math.max(40, heightMm || 716);
  const dim = mode === "DIMENSIONED";
  const maxDim = Math.max(W, H);
  const fs = Math.max(16, Math.min(90, maxDim * 0.042));
  const padX = dim ? Math.max(fs * 4.2, W * 0.17) : 14;
  const padY = dim ? Math.max(fs * 2.4, H * 0.15) : 14;
  const kindMeta = getQuickItemKindMeta(itemKind);
  const edges = pvcEdges ?? parsePvcCodeToEdges(pvcCode) ?? {};
  const miterSides = resolveMiterSides(miter);
  const rx = cornerRadiusMm > 0 ? Math.min(W * 0.35, H * 0.35, cornerRadiusMm) : 0;
  const isColumn = itemKind === "COLUMN" || itemKind === "DECOR";
  const isCrown = itemKind === "CROWN_PLINTH" || itemKind === "PLINTH";
  const isBackPanel = itemKind === "BACK_PANEL";
  const isBodyOrBox = itemKind === "BODY" || itemKind === "DRAWER_BOX";
  const isShelf = itemKind === "SHELF";
  const hasMiter = miterSides.top || miterSides.bottom || miterSides.left || miterSides.right;
  const grooveCount = isColumn ? Math.max(3, Math.min(8, Math.floor(W / 26))) : 0;

  return (
    <div className="rounded-lg border bg-white/95 dark:bg-slate-950/60 p-2">
      <svg
        viewBox={`${-padX} ${-padY} ${W + padX * 2} ${H + padY * 2}`}
        className="w-full max-h-[240px] block"
        aria-label={`پیش‌نمای ${name || kindMeta.label} — ${dim ? "نمای اندازه‌دار" : "نمای ظاهر"}`}
      >
        <rect
          x={0}
          y={0}
          width={W}
          height={H}
          rx={rx}
          fill={baseColor}
          stroke="#1e293b"
          strokeWidth={Math.max(2, Math.max(W, H) * 0.004)}
        />

        {isColumn && (
          <g>
            <rect x={0} y={0} width={W} height={Math.min(H * 0.14, 90)} fill="#00000010" stroke="#475569" strokeWidth={1.5} />
            <rect x={0} y={H - Math.min(H * 0.14, 90)} width={W} height={Math.min(H * 0.14, 90)} fill="#00000010" stroke="#475569" strokeWidth={1.5} />
            {Array.from({ length: grooveCount }, (_, i) => {
              const x = (W * (i + 1)) / (grooveCount + 1);
              return (
                <line
                  key={`col-g-${i}`}
                  x1={x}
                  y1={Math.min(H * 0.16, 100)}
                  x2={x}
                  y2={H - Math.min(H * 0.16, 100)}
                  stroke="#92400e"
                  strokeOpacity={0.65}
                  strokeWidth={Math.max(2, W * 0.018)}
                />
              );
            })}
            {columnFlower !== "none" && (
              <circle
                cx={W / 2}
                cy={Math.min(H * 0.07, 45)}
                r={Math.min(W * 0.2, 22)}
                fill="#fef3c7"
                stroke="#b45309"
                strokeWidth={1.8}
              />
            )}
          </g>
        )}

        {isCrown && (
          <g>
            {[0.25, 0.5, 0.78].map((f, idx) => (
              <line
                key={`cr-${idx}`}
                x1={8}
                y1={H * f}
                x2={W - 8}
                y2={H * f}
                stroke={crownPlinth === "classic" ? "#92400e" : "#475569"}
                strokeWidth={Math.max(1.8, H * 0.015)}
              />
            ))}
          </g>
        )}

        {isBackPanel && (
          <g stroke="#64748b" strokeOpacity={0.4} strokeWidth={1.5} strokeDasharray="8 6">
            <line x1={12} y1={12} x2={W - 12} y2={H - 12} />
            <line x1={W - 12} y1={12} x2={12} y2={H - 12} />
          </g>
        )}

        {isShelf && (
          <line
            x1={0}
            y1={H - 12}
            x2={W}
            y2={H - 12}
            stroke="#0284c7"
            strokeOpacity={0.35}
            strokeDasharray="6 4"
            strokeWidth={2}
          />
        )}

        {backGroove && backGroove !== "none" && (
          <rect
            x={backGroove === "back_left" ? 16 : backGroove === "back_right" ? W - 22 : 0}
            y={backGroove === "back_top" ? 16 : backGroove === "back_bottom" ? H - 22 : 0}
            width={backGroove === "back_top" || backGroove === "back_bottom" ? W : 6}
            height={backGroove === "back_top" || backGroove === "back_bottom" ? 6 : H}
            fill="#7c3aed"
            fillOpacity={0.28}
            stroke="#7c3aed"
            strokeWidth={1.5}
            strokeDasharray="6 4"
          />
        )}

        {(shelfPins && shelfPins !== "none" && (isBodyOrBox || itemKind === "SPECIAL_PART")) && (
          <g fill="#0f766e">
            {(shelfPins === "system32_full" ? [0.18, 0.28, 0.38, 0.5, 0.62, 0.72, 0.82] : [0.38, 0.5, 0.62]).map((f, i) => (
              <React.Fragment key={`sp-${i}`}>
                <circle cx={Math.min(37, W * 0.1)} cy={H * f} r={Math.max(2.5, Math.min(5, W * 0.01))} />
                <circle cx={Math.max(W - 37, W * 0.9)} cy={H * f} r={Math.max(2.5, Math.min(5, W * 0.01))} />
              </React.Fragment>
            ))}
          </g>
        )}

        {steelStrip !== "none" && (
          <rect
            x={W * 0.2}
            y={0}
            width={Math.max(6, W * 0.025)}
            height={H}
            fill={steelStrip === "gold" ? "#eab308" : "#cbd5e1"}
          />
        )}
        {liner !== "none" && (
          <rect
            x={liner === "horizontal" ? 10 : W - 24}
            y={liner === "horizontal" ? 14 : 10}
            width={liner === "horizontal" ? Math.max(10, W - 20) : 10}
            height={liner === "horizontal" ? 10 : Math.max(10, H - 20)}
            fill="#06b6d4"
          />
        )}

        {grainDirection !== "free" && (
          <g stroke="#78350f" strokeOpacity={0.45} strokeWidth={1.6}>
            {grainDirection === "horizontal" ? (
              <>
                <line x1={W * 0.25} y1={H * 0.5} x2={W * 0.75} y2={H * 0.5} />
                <polyline points={`${W * 0.68},${H * 0.45} ${W * 0.75},${H * 0.5} ${W * 0.68},${H * 0.55}`} fill="none" />
              </>
            ) : (
              <>
                <line x1={W * 0.5} y1={H * 0.25} x2={W * 0.5} y2={H * 0.75} />
                <polyline points={`${W * 0.45},${H * 0.32} ${W * 0.5},${H * 0.25} ${W * 0.55},${H * 0.32}`} fill="none" />
              </>
            )}
          </g>
        )}

        {edges.top && (
          <line x1={W} y1={0} x2={W} y2={H} stroke="#0284c7" strokeWidth={Math.max(5, W * 0.015)} />
        )}
        {edges.bottom && (
          <line x1={0} y1={0} x2={0} y2={H} stroke="#0284c7" strokeWidth={Math.max(5, W * 0.015)} />
        )}
        {edges.left && (
          <line x1={0} y1={0} x2={W} y2={0} stroke="#0284c7" strokeWidth={Math.max(5, H * 0.015)} />
        )}
        {edges.right && (
          <line x1={0} y1={H} x2={W} y2={H} stroke="#0284c7" strokeWidth={Math.max(5, H * 0.015)} />
        )}

        {hasMiter && (
          <g stroke="#ea580c" strokeWidth={Math.max(4, Math.max(W, H) * 0.01)} strokeDasharray="10 6">
            {miterSides.top && <line x1={0} y1={3} x2={W} y2={3} />}
            {miterSides.bottom && <line x1={0} y1={H - 3} x2={W} y2={H - 3} />}
            {miterSides.left && <line x1={3} y1={0} x2={3} y2={H} />}
            {miterSides.right && <line x1={W - 3} y1={0} x2={W - 3} y2={H} />}
          </g>
        )}

        {dim && (
          <g pointerEvents="none">
            <line x1={0} y1={H + fs * 0.8} x2={W} y2={H + fs * 0.8} stroke="#475569" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
            <text x={W / 2} y={H + fs * 1.9} textAnchor="middle" fontSize={fs} fontWeight="700" fill="#0f172a">
              عرض {Math.round(W)} mm
            </text>
            <line x1={-fs * 0.8} y1={0} x2={-fs * 0.8} y2={H} stroke="#475569" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
            <text x={-fs * 1.4} y={H / 2} textAnchor="middle" fontSize={fs} fontWeight="700" fill="#0f172a" transform={`rotate(-90 ${-fs * 1.4} ${H / 2})`}>
              طول {Math.round(H)} mm
            </text>
            {(edges.top || edges.bottom || edges.left || edges.right) && (
              <text x={W / 2} y={-fs * 0.65} textAnchor="middle" fontSize={fs * 0.8} fontWeight="700" fill="#0284c7">
                نوار PVC ({edgeThicknessMm}mm): {[edges.top && "L1", edges.bottom && "L2", edges.left && "W1", edges.right && "W2"].filter(Boolean).join(" + ")}
              </text>
            )}
            {cornerRadiusMm > 0 && (
              <text x={W - 6} y={fs * 1.1} textAnchor="end" fontSize={fs * 0.78} fontWeight="700" fill="#7c3aed">
                R{cornerRadiusMm}
              </text>
            )}
          </g>
        )}
      </svg>
    </div>
  );
}

/**
 * ویجت ۴ ضلعی انتخاب نوار PVC هم‌راستا با قرارداد کانونی ۳:
 * - L1 (top) = طول ۱ (عمودی راست) -> کسر از عرض
 * - L2 (bottom) = طول ۲ (عمودی چپ) -> کسر از عرض
 * - W1 (left) = عرض ۱ (افقی بالا) -> کسر از طول
 * - W2 (right) = عرض ۲ (افقی پایین) -> کسر از طول
 */
export function PvcFourEdgeSelector({
  edges: explicitEdges,
  pvcCode,
  edgeThicknessMm,
  onChangeEdges,
}: {
  edges?: PartEdgeConfig;
  pvcCode: string;
  edgeThicknessMm: number;
  onChangeEdges: (nextEdges: PartEdgeConfig, nextCode: string) => void;
}) {
  const edges = explicitEdges ?? parsePvcCodeToEdges(pvcCode) ?? {};
  const toggleSide = (side: keyof PartEdgeConfig) => {
    const next: PartEdgeConfig = {
      top: Boolean(edges.top),
      bottom: Boolean(edges.bottom),
      left: Boolean(edges.left),
      right: Boolean(edges.right),
      [side]: !edges[side],
    };
    onChangeEdges(next, edgesToPvcCodeFromConfig(next));
  };

  const btnClass = (active?: boolean) =>
    cn(
      "rounded-[6px] border px-2 py-0.5 text-[10px] font-bold transition-colors",
      active
        ? "border-sky-600 bg-sky-500/15 text-sky-700 dark:text-sky-300"
        : "border-input bg-background text-muted-foreground hover:text-foreground",
    );

  return (
    <div className="rounded-[9px] border border-[var(--separator)] bg-muted/20 p-2 space-y-1.5">
      <div className="flex items-center justify-between text-[10px]">
        <span className="font-bold text-foreground">نوار لبه‌به‌لبه ({toFa(edgeThicknessMm)} میل)</span>
        <span className="font-mono nums-en text-muted-foreground" dir="ltr">
          {pvcCode === "0" ? "بدون نوار" : pvcCode.toUpperCase()}
        </span>
      </div>
      <div className="grid grid-cols-3 items-center gap-1 text-center">
        <div />
        <button
          type="button"
          onClick={() => toggleSide("left")}
          aria-pressed={Boolean(edges.left)}
          aria-label="نوار لبه عرض ۱ (بالا)"
          className={btnClass(edges.left)}
        >
          عرض ۱ (W1)
        </button>
        <div />
        <button
          type="button"
          onClick={() => toggleSide("top")}
          aria-pressed={Boolean(edges.top)}
          aria-label="نوار لبه طول ۱ (راست)"
          className={btnClass(edges.top)}
        >
          طول ۱ (L1)
        </button>
        <div className="rounded border border-dashed border-border py-1 text-[9.5px] font-mono text-muted-foreground">
          قطعه
        </div>
        <button
          type="button"
          onClick={() => toggleSide("bottom")}
          aria-pressed={Boolean(edges.bottom)}
          aria-label="نوار لبه طول ۲ (چپ)"
          className={btnClass(edges.bottom)}
        >
          طول ۲ (L2)
        </button>
        <div />
        <button
          type="button"
          onClick={() => toggleSide("right")}
          aria-pressed={Boolean(edges.right)}
          aria-label="نوار لبه عرض ۲ (پایین)"
          className={btnClass(edges.right)}
        >
          عرض ۲ (W2)
        </button>
        <div />
      </div>
    </div>
  );
}

/**
 * نمایشگر سه‌بعدی تعاملی و غنی با CSS 3D + SVG — تغییر لحظه‌ای با هر تایپ و نقشه سوراخ گازور در پشت
 */
export function Door3DPreview({
  build,
  widthMm,
  heightMm,
  thicknessMm,
  hingeSide,
  steelStrip,
  liner,
  compact = false,
  itemKind = "DOOR",
  pvcCode = "0",
  pvcEdges,
  miter = "none",
  handleType = "none",
  doubleSidedFinish = "none",
  backGroove = "none",
  shelfPins = "none",
  cornerRadiusMm = 0,
  grainDirection = "auto",
}: {
  build: DesignBuild | null;
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  hingeSide: QuickHingeSide;
  steelStrip: string;
  liner: string;
  compact?: boolean;
  itemKind?: QuickItemKind;
  pvcCode?: string;
  pvcEdges?: PartEdgeConfig;
  miter?: string;
  handleType?: string;
  doubleSidedFinish?: string;
  backGroove?: string;
  shelfPins?: string;
  cornerRadiusMm?: number;
  grainDirection?: QuickGrainDirection;
}) {
  const uid = React.useId().replace(/[:]/g, "");
  const [rotY, setRotY] = React.useState(-26);
  const [rotX, setRotX] = React.useState(8);
  const [isDragging, setIsDragging] = React.useState(false);
  const dragRef = React.useRef<{ x: number; y: number; ry: number; rx: number } | null>(null);

  const W = Math.max(40, widthMm || 400);
  const H = Math.max(40, heightMm || 716);
  const T = Math.max(4, thicknessMm || 18);

  const maxBoxW = compact ? 165 : 215;
  const maxBoxH = compact ? 205 : 250;
  const scale = Math.min(maxBoxW / W, maxBoxH / H);
  const pxW = Math.max(42, Math.round(W * scale));
  const pxH = Math.max(42, Math.round(H * scale));
  const pxD = Math.max(8, Math.min(28, Math.round(T * Math.max(scale * 1.45, 0.45))));

  const baseColor = build?.materials[0]?.displayColor ?? "#efe2cc";
  const framed = Boolean(
    build &&
      (build.style === "SHAKER" ||
        build.style === "SHAKER_CNC" ||
        build.style === "DOUBLE_FRAME" ||
        build.style === "ARCH_CROWN" ||
        build.style === "GLASS"),
  );
  const isGlass = Boolean(build?.parts.some((p) => p.category === "GLASS"));
  const isSlat = build?.style === "LOUVER_SLAT";
  const bLeft = Number(build?.params.borderLeft ?? build?.params.frameWidth ?? 60);
  const bTop = Number(build?.params.borderTop ?? build?.params.frameWidth ?? 60);
  const innerX = Math.min(W * 0.3, bLeft);
  const innerY = Math.min(H * 0.3, bTop);
  const innerW = Math.max(10, W - innerX * 2);
  const innerH = Math.max(10, H - innerY * 2);
  const rows = Number(build?.params.rows ?? 1);
  const cols = Number(build?.params.cols ?? 1);
  const grooves = (build?.geometry.primitives ?? []).filter(
    (p): p is Extract<typeof p, { kind: "line" }> => p.kind === "line" && p.layer === "GROOVE",
  );
  const hingeYPositions = computeHingeYPositionsMm(H, hingeSide);
  const edges = pvcEdges ?? parsePvcCodeToEdges(pvcCode) ?? {};
  const miterSides = resolveMiterSides(miter);
  const cornerPx = cornerRadiusMm > 0 ? Math.min(pxW * 0.28, pxH * 0.28, Math.max(4, cornerRadiusMm * scale)) : 3;
  const isColumn = itemKind === "COLUMN" || itemKind === "DECOR";
  const isCrown = itemKind === "CROWN_PLINTH" || itemKind === "PLINTH";
  const isBodyOrBox = itemKind === "BODY" || itemKind === "DRAWER_BOX";
  const hasBackGroove = Boolean(backGroove && backGroove !== "none");
  const hasDoubleSided = Boolean(doubleSidedFinish && doubleSidedFinish !== "none");

  const onPointerDown = (e: React.PointerEvent) => {
    dragRef.current = { x: e.clientX, y: e.clientY, ry: rotY, rx: rotX };
    setIsDragging(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    setRotY(Math.max(-180, Math.min(180, Math.round(dragRef.current.ry + dx * 0.6))));
    setRotX(Math.max(-35, Math.min(35, Math.round(dragRef.current.rx - dy * 0.35))));
  };
  const onPointerUp = () => {
    dragRef.current = null;
    setIsDragging(false);
  };

  return (
    <div
      className="rounded-[12px] border border-[var(--separator)] bg-gradient-to-b from-slate-200/95 via-slate-300/70 to-slate-200/95 dark:from-slate-800/80 dark:via-slate-900 dark:to-slate-950 p-2.5 space-y-2 select-none"
      aria-label="پیشنمایش سهبعدی قطعه"
    >
      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
        <span className="font-bold text-foreground flex items-center gap-1">
          <Box className="size-3.5 text-sky-600" />
          <span>نمای سه‌بعدی (۳D)</span>
        </span>
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setRotY(-26);
              setRotX(8);
            }}
            className="px-1.5 py-0.5 rounded border border-border bg-background hover:bg-muted font-bold"
          >
            سه‌رخ چپ
          </button>
          <button
            type="button"
            onClick={() => {
              setRotY(0);
              setRotX(0);
            }}
            className="px-1.5 py-0.5 rounded border border-border bg-background hover:bg-muted font-bold"
          >
            روبه‌رو
          </button>
          <button
            type="button"
            onClick={() => {
              setRotY(26);
              setRotX(8);
            }}
            className="px-1.5 py-0.5 rounded border border-border bg-background hover:bg-muted font-bold"
          >
            سه‌رخ راست
          </button>
          <button
            type="button"
            onClick={() => {
              setRotY(180);
              setRotX(4);
            }}
            className="px-1.5 py-0.5 rounded border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 font-bold"
            title="نمایش نقشه سوراخ‌کاری گازور در پشت درب"
          >
            پشت / گازور
          </button>
        </div>
      </div>

      <div
        className={cn(
          "relative flex items-center justify-center cursor-grab active:cursor-grabbing overflow-hidden",
          compact ? "min-h-[220px]" : "min-h-[250px]",
        )}
        style={{ perspective: "920px" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
      >
        {/* نشانگرهای ابعاد سه‌بعدی اطراف صحنه */}
        <div className="pointer-events-none absolute top-1.5 start-2 flex items-center gap-1 text-[9.5px] font-mono nums-en text-slate-700 dark:text-slate-200" dir="ltr">
          <span className="rounded bg-background/90 px-1.5 py-0.5 border border-border/70 shadow-2xs">
            {Math.round(W)}×{Math.round(H)} mm
          </span>
          <span className="rounded bg-background/90 px-1.5 py-0.5 border border-border/70 shadow-2xs">
            T{Math.round(T)}
          </span>
        </div>

        <div
          style={{
            width: `${pxW}px`,
            height: `${pxH}px`,
            position: "relative",
            transformStyle: "preserve-3d",
            transform: `rotateX(${rotX}deg) rotateY(${rotY}deg)`,
            transition: isDragging ? "none" : "transform 220ms ease-out",
          }}
        >
          {/* وجه روبه‌رو */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              transform: `translateZ(${pxD / 2}px)`,
              backfaceVisibility: "hidden",
              boxShadow: "0 20px 38px rgba(15, 23, 42, 0.34), 0 4px 12px rgba(15, 23, 42, 0.18)",
              borderRadius: `${cornerPx}px`,
              overflow: "hidden",
            }}
          >
            <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" preserveAspectRatio="none">
              <defs>
                <linearGradient id={`sheen-${uid}`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
                  <stop offset="50%" stopColor="#ffffff" stopOpacity="0.02" />
                  <stop offset="100%" stopColor="#000000" stopOpacity="0.16" />
                </linearGradient>
                <linearGradient id={`shaker-${uid}`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#000000" stopOpacity="0.16" />
                  <stop offset="45%" stopColor="#000000" stopOpacity="0.06" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0.22" />
                </linearGradient>
                <linearGradient id={`glass3d-${uid}`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.86" />
                  <stop offset="50%" stopColor="#bae6fd" stopOpacity="0.52" />
                  <stop offset="100%" stopColor="#7dd3fc" stopOpacity="0.72" />
                </linearGradient>
              </defs>

              <rect x={0} y={0} width={W} height={H} fill={baseColor} />
              <rect x={0} y={0} width={W} height={H} fill={`url(#sheen-${uid})`} />

              {grainDirection === "horizontal" && (
                <g stroke="#78350f" strokeOpacity={0.14} strokeWidth={Math.max(1.5, H * 0.004)}>
                  <line x1={W * 0.1} y1={H * 0.3} x2={W * 0.9} y2={H * 0.3} />
                  <line x1={W * 0.15} y1={H * 0.7} x2={W * 0.85} y2={H * 0.7} />
                </g>
              )}

              {isColumn && (
                <>
                  <rect x={0} y={0} width={W} height={Math.min(H * 0.14, 90)} fill="#00000012" stroke="#1e293b44" strokeWidth={2} />
                  <rect x={0} y={H - Math.min(H * 0.14, 90)} width={W} height={Math.min(H * 0.14, 90)} fill="#00000012" stroke="#1e293b44" strokeWidth={2} />
                </>
              )}

              {isCrown && (
                <>
                  <line x1={0} y1={H * 0.35} x2={W} y2={H * 0.35} stroke="#00000038" strokeWidth={Math.max(2, H * 0.015)} />
                  <line x1={0} y1={H * 0.7} x2={W} y2={H * 0.7} stroke="#00000028" strokeWidth={Math.max(2, H * 0.015)} />
                </>
              )}

              {shelfPins && shelfPins !== "none" && isBodyOrBox && (
                <g fill="#0f766e">
                  {[0.25, 0.4, 0.55, 0.7].map((f, i) => (
                    <React.Fragment key={`3d-sp-${i}`}>
                      <circle cx={Math.min(37, W * 0.1)} cy={H * f} r={Math.max(3, W * 0.01)} />
                      <circle cx={Math.max(W - 37, W * 0.9)} cy={H * f} r={Math.max(3, W * 0.01)} />
                    </React.Fragment>
                  ))}
                </g>
              )}

              {framed && (
                <>
                  <rect
                    x={innerX}
                    y={innerY}
                    width={innerW}
                    height={innerH}
                    fill={isGlass ? `url(#glass3d-${uid})` : baseColor}
                    stroke="#0f172a55"
                    strokeWidth={Math.max(2.5, W * 0.01)}
                  />
                  {!isGlass && (
                    <>
                      <rect
                        x={innerX}
                        y={innerY}
                        width={innerW}
                        height={innerH}
                        fill={`url(#shaker-${uid})`}
                      />
                      <line
                        x1={innerX + 2}
                        y1={innerY + 2}
                        x2={innerX + innerW - 2}
                        y2={innerY + 2}
                        stroke="#00000035"
                        strokeWidth={Math.max(2, W * 0.008)}
                      />
                      <line
                        x1={innerX + 2}
                        y1={innerY + 2}
                        x2={innerX + 2}
                        y2={innerY + innerH - 2}
                        stroke="#00000030"
                        strokeWidth={Math.max(2, W * 0.008)}
                      />
                    </>
                  )}
                  {build?.style === "DOUBLE_FRAME" && (
                    <rect
                      x={innerX + Math.min(18, innerW * 0.12)}
                      y={innerY + Math.min(18, innerH * 0.12)}
                      width={Math.max(8, innerW - Math.min(36, innerW * 0.24))}
                      height={Math.max(8, innerH - Math.min(36, innerH * 0.24))}
                      fill="none"
                      stroke="#00000038"
                      strokeWidth={Math.max(1.5, W * 0.006)}
                    />
                  )}
                  {isGlass && (
                    <>
                      <line
                        x1={innerX + innerW * 0.16}
                        y1={innerY + innerH * 0.85}
                        x2={innerX + innerW * 0.45}
                        y2={innerY + innerH * 0.14}
                        stroke="#ffffff"
                        strokeOpacity="0.58"
                        strokeWidth={Math.max(5, innerW * 0.03)}
                      />
                      {Array.from({ length: Math.max(0, cols - 1) }, (_, cIdx) => {
                        const x = innerX + (innerW * (cIdx + 1)) / cols;
                        return (
                          <line
                            key={`gc-${cIdx}`}
                            x1={x}
                            y1={innerY}
                            x2={x}
                            y2={innerY + innerH}
                            stroke={baseColor}
                            strokeWidth={Math.max(4, W * 0.02)}
                          />
                        );
                      })}
                      {Array.from({ length: Math.max(0, rows - 1) }, (_, rIdx) => {
                        const y = innerY + (innerH * (rIdx + 1)) / rows;
                        return (
                          <line
                            key={`gr-${rIdx}`}
                            x1={innerX}
                            y1={y}
                            x2={innerX + innerW}
                            y2={y}
                            stroke={baseColor}
                            strokeWidth={Math.max(4, W * 0.02)}
                          />
                        );
                      })}
                    </>
                  )}
                </>
              )}

              {isSlat &&
                Array.from({ length: 8 }, (_, sIdx) => (
                  <line
                    key={`sl-${sIdx}`}
                    x1={innerX + (innerW * (sIdx + 0.5)) / 8}
                    y1={innerY}
                    x2={innerX + (innerW * (sIdx + 0.5)) / 8}
                    y2={innerY + innerH}
                    stroke="#00000038"
                    strokeWidth={Math.max(3, W * 0.015)}
                  />
                ))}

              {grooves.map((g, i) => (
                <line
                  key={`gv-${i}`}
                  x1={g.x1}
                  y1={g.y1}
                  x2={g.x2}
                  y2={g.y2}
                  stroke="#00000048"
                  strokeWidth={Math.max(3, Number(build?.params.grooveWidth ?? 6))}
                />
              ))}

              {steelStrip !== "none" && (
                <rect
                  x={W * 0.18}
                  y={framed ? innerY : 0}
                  width={Math.max(8, W * 0.025)}
                  height={framed ? innerH : H}
                  fill={steelStrip === "gold" ? "#eab308" : "#e2e8f0"}
                />
              )}

              {liner !== "none" && (
                <rect
                  x={liner === "horizontal" ? 12 : W - 26}
                  y={liner === "horizontal" ? 16 : 12}
                  width={liner === "horizontal" ? Math.max(10, W - 24) : 10}
                  height={liner === "horizontal" ? 10 : Math.max(10, H - 24)}
                  fill="#22d3ee"
                  fillOpacity="0.85"
                />
              )}

              {handleType && handleType !== "none" && handleType !== "tip_on" && (
                handleType === "knob" ? (
                  <circle
                    cx={
                      itemKind === "DRAWER" || hingeSide === "top"
                        ? W / 2
                        : hingeSide === "left"
                          ? W - 36
                          : 36
                    }
                    cy={hingeSide === "top" ? H - Math.min(40, H * 0.14) : H / 2}
                    r={Math.max(7, Math.min(14, W * 0.03))}
                    fill="#1e293b"
                    stroke="#f8fafc"
                    strokeWidth={2}
                  />
                ) : handleType === "gola_top" || handleType === "gola_bottom" ? (
                  <rect
                    x={4}
                    y={handleType === "gola_top" ? 2 : H - 16}
                    width={Math.max(12, W - 8)}
                    height={14}
                    fill="#334155"
                    fillOpacity={0.85}
                  />
                ) : itemKind === "DRAWER" || hingeSide === "top" ? (
                  (() => {
                    const hy = hingeSide === "top" ? H - Math.min(40, H * 0.14) : H / 2;
                    const hSpan = Math.min(W * 0.55, Number(handleType.replace("two_hole_", "")) || 128);
                    return (
                      <line
                        x1={W / 2 - hSpan / 2}
                        y1={hy}
                        x2={W / 2 + hSpan / 2}
                        y2={hy}
                        stroke="#0f172a"
                        strokeWidth={Math.max(5, H * 0.018)}
                        strokeLinecap="round"
                      />
                    );
                  })()
                ) : (
                  (() => {
                    const hx = hingeSide === "left" ? W - 34 : 34;
                    const hSpan = Math.min(H * 0.45, Number(handleType.replace("two_hole_", "")) || 128);
                    return (
                      <line
                        x1={hx}
                        y1={H / 2 - hSpan / 2}
                        x2={hx}
                        y2={H / 2 + hSpan / 2}
                        stroke="#0f172a"
                        strokeWidth={Math.max(5, W * 0.015)}
                        strokeLinecap="round"
                      />
                    );
                  })()
                )
              )}

              <rect
                x={0}
                y={0}
                width={W}
                height={H}
                fill="none"
                stroke="#1e293b"
                strokeOpacity="0.45"
                strokeWidth={Math.max(2, W * 0.006)}
              />
            </svg>
          </div>

          {/* وجه پشت + نقشه مختصات گازور Ø35mm + شیار فیبر پشت (قرینه‌شده در نمای پشت ۱۸۰°) */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              transform: `rotateY(180deg) translateZ(${pxD / 2}px)`,
              backfaceVisibility: "hidden",
              borderRadius: `${cornerPx}px`,
              overflow: "hidden",
            }}
          >
            <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" preserveAspectRatio="none">
              <rect
                x={0}
                y={0}
                width={W}
                height={H}
                fill={hasDoubleSided ? baseColor : "#f8fafc"}
                stroke="#475569"
                strokeWidth={2}
              />
              {hasBackGroove && (
                <rect
                  x={backGroove === "back_left" ? W - 24 : backGroove === "back_right" ? 16 : 0}
                  y={backGroove === "back_top" ? 16 : backGroove === "back_bottom" ? H - 24 : 0}
                  width={backGroove === "back_top" || backGroove === "back_bottom" ? W : 8}
                  height={backGroove === "back_top" || backGroove === "back_bottom" ? 8 : H}
                  fill="#7c3aed"
                  fillOpacity={0.35}
                  stroke="#7c3aed"
                  strokeWidth={2}
                />
              )}
              {hingeSide === "left" &&
                hingeYPositions.map((hy, idx) => (
                  <g key={`bh-l-${idx}`}>
                    <circle
                      cx={W - 22.5}
                      cy={hy}
                      r={17.5}
                      fill="#fee2e2"
                      stroke="#dc2626"
                      strokeWidth={2.5}
                    />
                    <text
                      x={W - 46}
                      y={hy + 4}
                      textAnchor="end"
                      fontSize={Math.max(14, Math.min(24, W * 0.045))}
                      fill="#b91c1c"
                      fontWeight="700"
                    >
                      Y{hy}
                    </text>
                  </g>
                ))}
              {hingeSide === "right" &&
                hingeYPositions.map((hy, idx) => (
                  <g key={`bh-r-${idx}`}>
                    <circle
                      cx={22.5}
                      cy={hy}
                      r={17.5}
                      fill="#fee2e2"
                      stroke="#dc2626"
                      strokeWidth={2.5}
                    />
                    <text
                      x={46}
                      y={hy + 4}
                      textAnchor="start"
                      fontSize={Math.max(14, Math.min(24, W * 0.045))}
                      fill="#b91c1c"
                      fontWeight="700"
                    >
                      Y{hy}
                    </text>
                  </g>
                ))}
              {hingeSide === "top" &&
                [0.24, 0.76].map((frac, idx) => (
                  <circle
                    key={`bh-t-${idx}`}
                    cx={W * frac}
                    cy={22.5}
                    r={17.5}
                    fill="#fee2e2"
                    stroke="#dc2626"
                    strokeWidth={2.5}
                  />
                ))}
              <text
                x={W / 2}
                y={H / 2}
                textAnchor="middle"
                fontSize={Math.max(15, Math.min(30, W * 0.052))}
                fill="#475569"
                fontWeight="700"
              >
                {hingeSide !== "none"
                  ? `گازور Ø35×13 (${toFa(hingeYPositions.length)} عدد) · لبه 22.5`
                  : hasBackGroove
                    ? "پشت قطعه · شیار فیبر ۴×۸mm"
                    : hasDoubleSided
                      ? "پشت قطعه (دورو رنگ/روکش)"
                      : "پشت قطعه (بدون گازور)"}
              </text>
            </svg>
          </div>

          {/* لبه‌های ضخامت ۳D — هم‌راستا با قرارداد ۳ (چپ=L2، راست=L1، بالا=W1، پایین=W2) و فارسی‌بر دقیق هر لبه */}
          <div
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 0,
              width: `${pxD}px`,
              backgroundColor: edges.bottom ? "#0284c7" : baseColor,
              filter: edges.bottom ? "none" : "brightness(0.78)",
              border: miterSides.left ? "2px solid #ea580c" : "1px solid rgba(15,23,42,0.35)",
              transform: `rotateY(-90deg) translateZ(${pxD / 2}px)`,
            }}
          />
          <div
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              right: 0,
              width: `${pxD}px`,
              backgroundColor: edges.top ? "#0284c7" : baseColor,
              filter: edges.top ? "none" : "brightness(0.86)",
              border: miterSides.right ? "2px solid #ea580c" : "1px solid rgba(15,23,42,0.35)",
              transform: `rotateY(90deg) translateZ(${pxD / 2}px)`,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              height: `${pxD}px`,
              backgroundColor: edges.left ? "#0ea5e9" : baseColor,
              filter: edges.left ? "none" : "brightness(1.04)",
              border: miterSides.top ? "2px solid #ea580c" : "1px solid rgba(15,23,42,0.3)",
              transform: `rotateX(90deg) translateZ(${pxD / 2}px)`,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: `${pxD}px`,
              backgroundColor: edges.right ? "#0284c7" : baseColor,
              filter: edges.right ? "none" : "brightness(0.7)",
              border: miterSides.bottom ? "2px solid #ea580c" : "1px solid rgba(15,23,42,0.35)",
              transform: `rotateX(-90deg) translateZ(${pxD / 2}px)`,
            }}
          />
        </div>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-[10px] text-muted-foreground shrink-0">زاویه:</span>
        <input
          type="range"
          min={-180}
          max={180}
          value={rotY}
          onChange={(e) => setRotY(Number(e.target.value))}
          aria-label="چرخش سه‌بعدی قطعه"
          className="flex-1 h-1.5 accent-primary cursor-pointer"
        />
        <span className="font-mono text-[10px] text-muted-foreground w-9 text-end" dir="ltr">
          {rotY}°
        </span>
        <button
          type="button"
          onClick={() => {
            setRotY(-26);
            setRotX(8);
          }}
          title="بازنشانی زاویه"
          className="text-muted-foreground hover:text-foreground"
        >
          <RotateCcw className="size-3" />
        </button>
      </div>
    </div>
  );
}

export interface QuickEntryLivePreviewPanelProps {
  edgeThicknessBySide?: Partial<Record<keyof PartEdgeConfig, number>>;
  rowIndex: number;
  name: string;
  itemKind: QuickItemKind;
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  count: number;
  designCode: string;
  hingeSide: QuickHingeSide;
  pvcCode: string;
  pvcEdges?: PartEdgeConfig;
  miter: string;
  allowRotation: boolean;
  steelStrip: string;
  liner: string;
  materialName: string;
  materialColorHex: string;
  materialId?: string;
  confirmed?: boolean;
  controlState: QuickOrderControlState;
  onConfirmAndNext?: () => void;
  onOpenCatalogForRow?: () => void;
  onUpdateActiveRow?: (patch: {
    name?: string;
    pvcCode?: string;
    pvcEdges?: PartEdgeConfig;
    miter?: string;
    allowRotation?: boolean;
    handleType?: string;
    edgeThicknessMm?: string;
    backGroove?: string;
    shelfPins?: string;
    doubleSidedFinish?: string;
    cornerRadiusMm?: string;
    grainDirection?: QuickGrainDirection;
    cncOversizeMm?: string;
  }) => void;
}

export function QuickEntryLivePreviewPanel(props: QuickEntryLivePreviewPanelProps) {
  const [leafMode, setLeafMode] = React.useState<DoorPreviewMode>("DIMENSIONED");

  const resolvedDesign = React.useMemo(
    () => resolveDesignSelection(props.designCode || props.controlState.defaultDesignCode),
    [props.designCode, props.controlState.defaultDesignCode],
  );

  const previewBuild = React.useMemo(
    () =>
      buildQuickRowPreviewBuild({
        name: props.name,
        widthMm: props.widthMm,
        heightMm: props.heightMm,
        thicknessMm: props.thicknessMm,
        itemKind: props.itemKind,
        designCode: props.designCode,
        hingeSide: props.hingeSide,
        steelStrip: props.steelStrip,
        liner: props.liner,
        materialColorHex: props.materialColorHex,
        materialId: props.materialId,
        controlState: props.controlState,
      }),
    [
      props.name,
      props.widthMm,
      props.heightMm,
      props.thicknessMm,
      props.itemKind,
      props.designCode,
      props.hingeSide,
      props.steelStrip,
      props.liner,
      props.materialColorHex,
      props.materialId,
      props.controlState,
    ],
  );

  const hasValidDims = props.widthMm > 0 && props.heightMm > 0;
  const displayW = hasValidDims ? props.widthMm : 400;
  const displayH = hasValidDims ? props.heightMm : 716;
  const displayT = props.thicknessMm || 18;
  const cmW = Number((displayW / 10).toFixed(1));
  const cmH = Number((displayH / 10).toFixed(1));
  const itemKindMeta = getQuickItemKindMeta(props.itemKind);
  const activeOptionChips = getActiveRowOptionChips(props.controlState, false);

  const activeSteel = props.steelStrip !== "none" ? props.steelStrip : props.controlState.steelStrip;
  const activeLiner = props.liner !== "none" ? props.liner : props.controlState.liner;
  const edgeThicknessNum = Number(props.controlState.edgeThicknessMm || 2);
  const cncOversizeNum = Number(props.controlState.cncOversizeMm || 0);
  const cornerRadiusNum = Number(props.controlState.cornerRadiusMm || 0) || 0;
  const activeHandle = props.controlState.handleType || "none";
  const activeDoubleSided = props.controlState.doubleSidedFinish || "none";
  const activeBackGroove = props.controlState.backGroove || "none";
  const activeShelfPins = props.controlState.shelfPins || "none";
  const activeGrain: QuickGrainDirection = props.controlState.grainDirection || "auto";

  const hasCncFlag = Boolean(
    resolvedDesign?.isCnc ||
      props.itemKind === "DOOR_CNC" ||
      props.itemKind === "DOOR_GLASS" ||
      props.itemKind === "COLUMN" ||
      props.itemKind === "CROWN_PLINTH" ||
      props.itemKind === "FLUTED_PANEL" ||
      props.controlState.glassPattern !== "none" ||
      props.controlState.slatPattern !== "none" ||
      props.controlState.columnFlower !== "none" ||
      props.controlState.crownPlinth !== "none" ||
      props.controlState.stripedPattern !== "none" ||
      cornerRadiusNum > 0,
  );

  const metrics = React.useMemo(
    () =>
      computePartEngineeringMetrics({
        widthMm: Math.round(props.widthMm * 10) / 10,
        heightMm: Math.round(props.heightMm * 10) / 10,
        thicknessMm: displayT,
        count: props.count || 1,
        itemKind: props.itemKind,
        hingeSide: props.hingeSide,
        pvcCode: props.pvcCode,
        pvcEdges: props.pvcEdges,
        steelStrip: activeSteel,
        liner: activeLiner,
        hasCnc: hasCncFlag,
        edgeThicknessMm: edgeThicknessNum,
        edgeThicknessBySide: props.edgeThicknessBySide,
        pressOversizePerSideMm: props.controlState.pressOversizePerSideMm,
        cncTrimOversizePerSideMm: props.controlState.cncTrimOversizePerSideMm,
        cncOversizeMm: cncOversizeNum,
        miter: props.miter,
        backGroove: activeBackGroove,
        shelfPins: activeShelfPins,
        doubleSidedFinish: activeDoubleSided,
        handleType: activeHandle,
        cornerRadiusMm: cornerRadiusNum,
      }),
    [
      props.widthMm,
      props.heightMm,
      displayT,
      props.count,
      props.itemKind,
      props.hingeSide,
      props.pvcCode,
      props.pvcEdges,
      activeSteel,
      activeLiner,
      hasCncFlag,
      edgeThicknessNum,
      props.edgeThicknessBySide,
      props.controlState.pressOversizePerSideMm,
      props.controlState.cncTrimOversizePerSideMm,
      cncOversizeNum,
      props.miter,
      activeBackGroove,
      activeShelfPins,
      activeDoubleSided,
      activeHandle,
      cornerRadiusNum,
    ],
  );

  const gm = React.useMemo(() => (previewBuild ? grooveMetrics(previewBuild) : null), [previewBuild]);
  const frameW = Number(previewBuild?.params.frameWidth ?? 0);
  const innerW = frameW > 0 ? Math.max(0, Math.round(displayW - frameW * 2)) : 0;
  const innerH = frameW > 0 ? Math.max(0, Math.round(displayH - frameW * 2)) : 0;
  const useDoorLeafView =
    props.itemKind === "DOOR" ||
    props.itemKind === "DOOR_CNC" ||
    props.itemKind === "DOOR_GLASS" ||
    props.itemKind === "DRAWER" ||
    props.itemKind === "COVER_PANEL" ||
    props.itemKind === "FLUTED_PANEL";
  const baseColor = previewBuild?.materials[0]?.displayColor ?? props.materialColorHex ?? "#efe2cc";
  const handleMeta = HANDLE_TYPE_OPTIONS.find((h) => h.value === activeHandle);
  const resolvedEdges = props.pvcEdges ?? parsePvcCodeToEdges(props.pvcCode) ?? {};
  const activePvcSideBadges = [
    resolvedEdges.top && "L1",
    resolvedEdges.bottom && "L2",
    resolvedEdges.left && "W1",
    resolvedEdges.right && "W2",
  ].filter(Boolean) as string[];

  return (
    <section
      data-testid="quick-entry-live-preview"
      aria-label={`شماتیک زنده ردیف ${props.rowIndex + 1}`}
      className="rounded-[14px] border border-[var(--separator)] bg-card overflow-hidden"
    >
      {/* سربرگ ساده ردیف فعال */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--separator)] px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0 text-xs">
          <span className="font-semibold text-foreground">
            ردیف {toFa(props.rowIndex + 1)} · {itemKindMeta?.label ?? "قطعه"}
          </span>
          <span className="text-muted-foreground truncate">
            {props.name || `قطعه ${toFa(props.rowIndex + 1)}`}
          </span>
          {resolvedDesign && (
            <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono nums-en text-[10.5px] font-semibold text-foreground" dir="ltr">
              {resolvedDesign.code}
            </span>
          )}
          {props.confirmed && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="size-3" />
              تأیید شده
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <span className="font-mono nums-en font-medium text-foreground" dir="ltr">
            {cmW} × {cmH} cm ({Math.round(displayW)} × {Math.round(displayH)} mm)
          </span>
          <span>·</span>
          <span>
            {props.materialName} · <span className="font-mono nums-en" dir="ltr">{Math.round(displayT)} mm</span>
          </span>
        </div>
      </div>

      {/* چیدمان سه‌ستونی یکپارچه با خط تفکیک مویی */}
      <div className="grid grid-cols-1 lg:grid-cols-12 lg:divide-x lg:divide-x-reverse divide-y lg:divide-y-0 divide-[var(--separator)] items-start">
        {/* ستون ۱: نمای دوبعدی مهندسی (2D) */}
        <div className="lg:col-span-4 p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-foreground flex items-center gap-1.5">
              <Layers className="size-3.5 text-muted-foreground" />
              <span>نمای دوبعدی (۲D)</span>
            </span>
            <div className="inline-flex items-center rounded-[7px] border border-[var(--separator)] bg-muted/60 p-0.5">
              <button
                type="button"
                onClick={() => setLeafMode("DIMENSIONED")}
                className={cn(
                  "px-2 py-0.5 rounded-[5px] text-[10px] transition-colors",
                  leafMode === "DIMENSIONED"
                    ? "bg-card text-foreground font-semibold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                اندازه‌دار
              </button>
              <button
                type="button"
                onClick={() => setLeafMode("CUSTOMER")}
                className={cn(
                  "px-2 py-0.5 rounded-[5px] text-[10px] transition-colors",
                  leafMode === "CUSTOMER"
                    ? "bg-card text-foreground font-semibold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                نمای ظاهر
              </button>
            </div>
          </div>

          {props.hingeSide === "top" && (
            <div className="rounded-[8px] bg-rose-500/10 border border-rose-500/25 px-2 py-1 text-[10px] font-medium text-rose-700 dark:text-rose-300">
              جای ۲ عدد گازور روی لبهٔ بالا (لولای جکی) لحاظ شد.
            </div>
          )}

          {useDoorLeafView && previewBuild ? (
            <>
              <DoorLeafPreview
                build={previewBuild}
                mode={leafMode}
                showCrossSection={false}
                className="[&_svg]:max-h-[240px]"
              />
              {(activePvcSideBadges.length > 0 ||
                (props.miter && props.miter !== "none") ||
                activeHandle === "gola_top" ||
                activeHandle === "gola_bottom") && (
                <div className="flex flex-wrap items-center gap-1 text-[10px]">
                  {activePvcSideBadges.length > 0 && (
                    <span className="rounded bg-sky-500/15 border border-sky-500/35 px-1.5 py-0.5 font-mono font-bold text-sky-700 dark:text-sky-300" dir="ltr">
                      PVC ({edgeThicknessNum}mm): {activePvcSideBadges.join(" + ")}
                    </span>
                  )}
                  {props.miter && props.miter !== "none" && (
                    <span className="rounded bg-orange-500/15 border border-orange-500/35 px-1.5 py-0.5 font-bold text-orange-700 dark:text-orange-300">
                      فارسی‌بر ۴۵°
                    </span>
                  )}
                  {(activeHandle === "gola_top" || activeHandle === "gola_bottom") && (
                    <span className="rounded bg-slate-500/15 border border-slate-500/35 px-1.5 py-0.5 font-bold text-slate-700 dark:text-slate-200">
                      {activeHandle === "gola_top" ? "شیار مخفی بالا (J-Pull)" : "شیار مخفی پایین (J-Pull)"}
                    </span>
                  )}
                </div>
              )}
            </>
          ) : (
            <Part2DTechnicalSchematic
              name={props.name}
              itemKind={props.itemKind}
              widthMm={displayW}
              heightMm={displayH}
              mode={leafMode}
              baseColor={baseColor}
              pvcCode={props.pvcCode}
              pvcEdges={props.pvcEdges}
              edgeThicknessMm={edgeThicknessNum}
              miter={props.miter}
              backGroove={activeBackGroove}
              shelfPins={activeShelfPins}
              columnFlower={props.controlState.columnFlower}
              crownPlinth={props.controlState.crownPlinth}
              steelStrip={activeSteel}
              liner={activeLiner}
              cornerRadiusMm={cornerRadiusNum}
              grainDirection={activeGrain}
            />
          )}

          <div className="flex flex-wrap gap-1.5 text-[10px] text-muted-foreground">
            <span className="rounded-md bg-muted px-2 py-0.5 font-mono nums-en font-medium text-foreground" dir="ltr">
              {cmW} × {cmH} cm · {Math.round(displayW)} × {Math.round(displayH)} mm
            </span>
            {hasValidDims && metrics.dimensions.status === "BLOCKED" && (
              <span role="alert" className="text-destructive">{metrics.dimensions.issues[0]?.message}</span>
            )}
            {(metrics.hasEdgeDeduction || metrics.hasOversize) && (
              <span className="rounded-md bg-sky-500/10 border border-sky-500/30 px-2 py-0.5 font-mono nums-en font-semibold text-sky-700 dark:text-sky-300" dir="ltr">
                Cut {metrics.cutWidthMm} × {metrics.cutHeightMm} mm
              </span>
            )}
            {frameW > 0 && (
              <span className="rounded-md bg-muted px-2 py-0.5 font-mono nums-en" dir="ltr">
                Frame {Math.round(frameW)}mm · Inner {innerW}×{innerH}mm
              </span>
            )}
            {gm && gm.count > 0 && (
              <span className="rounded-md bg-muted px-2 py-0.5 font-medium text-foreground">
                {toFa(gm.count)} شیار {gm.direction === "H" ? "افقی" : "عمودی"} (<span className="font-mono nums-en" dir="ltr">{gm.widthMm}mm</span>)
              </span>
            )}
          </div>

          <PartCrossSectionDiagram
            thicknessMm={displayT}
            pvcCode={props.pvcCode}
            pvcEdges={props.pvcEdges}
            edgeThicknessMm={edgeThicknessNum}
            miter={props.miter}
            backGroove={activeBackGroove}
            hingeSide={props.hingeSide}
            itemKind={props.itemKind}
            hasCnc={hasCncFlag}
            doubleSidedFinish={activeDoubleSided}
            baseColor={baseColor}
          />
        </div>

        {/* ستون ۲: نمای سه‌بعدی تعاملی (3D) + کاتالوگ پلاس‌چوب */}
        <div className="lg:col-span-4 p-3 space-y-2.5">
          <Door3DPreview
            build={previewBuild}
            widthMm={displayW}
            heightMm={displayH}
            thicknessMm={displayT}
            hingeSide={props.hingeSide}
            steelStrip={activeSteel}
            liner={activeLiner}
            itemKind={props.itemKind}
            pvcCode={props.pvcCode}
            pvcEdges={props.pvcEdges}
            miter={props.miter}
            handleType={activeHandle}
            doubleSidedFinish={activeDoubleSided}
            backGroove={activeBackGroove}
            shelfPins={activeShelfPins}
            cornerRadiusMm={cornerRadiusNum}
            grainDirection={activeGrain}
          />

          {resolvedDesign?.plusChoobDoor && (
            <div className="flex items-center gap-2.5 rounded-[10px] border border-[var(--separator)] bg-muted/25 p-2">
              <div className="size-10 shrink-0 overflow-hidden rounded-lg border bg-white p-0.5">
                <img
                  src={resolvedDesign.plusChoobDoor.imagePath}
                  alt={resolvedDesign.plusChoobDoor.titleFa}
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold font-mono nums-en text-foreground truncate" dir="ltr">
                    {resolvedDesign.plusChoobDoor.code}
                  </span>
                  <span className="rounded bg-muted px-1 py-0.2 text-[9px] font-medium text-muted-foreground">
                    CNC
                  </span>
                </div>
                <p className="text-[10px] text-muted-foreground truncate">
                  {resolvedDesign.plusChoobDoor.titleFa}
                </p>
              </div>
              {props.onOpenCatalogForRow && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={props.onOpenCatalogForRow}
                  className="h-7 px-2 text-[10px] font-medium shrink-0 gap-1"
                >
                  <Eye className="size-3" />
                  تغییر
                </Button>
              )}
            </div>
          )}
        </div>

        {/* ستون ۳: مشخصات فنی و تنظیمات ردیف فعال */}
        <div className="lg:col-span-4 p-3 space-y-2.5 text-xs">
          <div className="flex items-center justify-between border-b border-[var(--separator)] pb-1.5">
            <span className="font-semibold text-foreground flex items-center gap-1.5">
              <Ruler className="size-3.5 text-muted-foreground" />
              <span>مشخصات فنی ردیف</span>
            </span>
            <span className="text-[10px] font-mono text-muted-foreground">
              {toFa(props.count || 1)} عدد · ضخامت {toFa(displayT)}mm
            </span>
          </div>

          <dl className="divide-y divide-[var(--separator)] text-[11px]">
            <div className="flex items-center justify-between py-1">
              <dt className="text-muted-foreground">مساحت تک‌لنگه / کل:</dt>
              <dd className="font-mono nums-en font-bold text-foreground" dir="ltr">
                {metrics.areaM2} m² / {metrics.totalAreaM2} m²
              </dd>
            </div>
            <div className="flex items-center justify-between py-1">
              <dt className="text-muted-foreground">محیط دور / وزن تقریبی:</dt>
              <dd className="font-mono nums-en font-bold text-foreground" dir="ltr">
                {metrics.perimeterM} m · {metrics.weightKg} kg
              </dd>
            </div>
            <div className="flex items-center justify-between py-1">
              <dt className="text-muted-foreground">رنگ و جنس:</dt>
              <dd className="flex items-center gap-1.5 font-bold text-foreground">
                {props.controlState.colorMode !== "UNASSIGNED" && props.controlState.colorHex && (
                  <span
                    className="size-3 rounded-full border border-black/20 shrink-0"
                    style={{ backgroundColor: props.controlState.colorHex }}
                  />
                )}
                <span>
                  {props.controlState.colorMode !== "UNASSIGNED" && props.controlState.ralCode && (
                    <span className="font-mono nums-en me-1" dir="ltr">
                      {props.controlState.ralCode} ·
                    </span>
                  )}
                  {FINISH_TYPE_LABELS[props.controlState.finishType]}
                </span>
              </dd>
            </div>
            <div className="flex items-center justify-between py-1">
              <dt className="text-muted-foreground">متراژ نوار PVC (تکی / کل):</dt>
              <dd className="font-mono nums-en font-bold text-foreground" dir="ltr">
                {metrics.pvcMetersPerPiece} m / {metrics.totalPvcMeters} m
              </dd>
            </div>
            {(metrics.hasEdgeDeduction || metrics.hasOversize) && (
              <div className="flex items-center justify-between py-1">
                <dt className="text-muted-foreground">ابعاد برش خام (پس از کسر/اورسایز):</dt>
                <dd className="font-mono nums-en font-bold text-sky-700 dark:text-sky-300" dir="ltr">
                  {metrics.cutWidthMm} × {metrics.cutHeightMm} mm
                </dd>
              </div>
            )}
            {itemKindMeta.supportsHandle && (
              <div className="flex items-center justify-between py-1">
                <dt className="text-muted-foreground">دستگیره:</dt>
                <dd className="font-bold text-foreground">
                  {handleMeta?.label ?? "ندارد"}
                </dd>
              </div>
            )}
            <div className="flex flex-col gap-0.5 py-1">
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">نقشه گازور (Ø۳۵×۱۳):</dt>
                <dd className="font-bold text-rose-700 dark:text-rose-300">
                  {props.hingeSide === "none"
                    ? "ندارد"
                    : `${HINGE_SIDE_LABELS[props.hingeSide]} (${toFa(metrics.hingeCount)} عدد)`}
                </dd>
              </div>
              {props.hingeSide !== "none" && metrics.hingeYPositionsMm.length > 0 && (
                <div className="text-[10px] font-mono nums-en text-muted-foreground text-end" dir="ltr">
                  {props.hingeSide === "top"
                    ? "Top edge 22.5mm (24% & 76% W)"
                    : `Edge 22.5mm · Y: ${metrics.hingeYPositionsMm.join(", ")} mm`}
                </div>
              )}
            </div>
          </dl>

          {(activeOptionChips.length > 0 ||
            activeDoubleSided !== "none" ||
            activeBackGroove !== "none" ||
            activeShelfPins !== "none" ||
            cornerRadiusNum > 0) && (
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              {activeOptionChips.map((chip) => (
                <Badge
                  key={chip.key}
                  variant="outline"
                  className="text-[10px] font-bold px-1.5 py-0 h-5 border-primary/35 bg-primary/10 text-primary"
                >
                  {chip.label}
                </Badge>
              ))}
              {activeDoubleSided !== "none" && (
                <Badge variant="outline" className="text-[10px] font-bold px-1.5 py-0 h-5 border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300">
                  {DOUBLE_SIDED_OPTIONS.find((o) => o.value === activeDoubleSided)?.label}
                </Badge>
              )}
              {activeBackGroove !== "none" && (
                <Badge variant="outline" className="text-[10px] font-bold px-1.5 py-0 h-5 border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300">
                  {BACK_GROOVE_OPTIONS.find((o) => o.value === activeBackGroove)?.label}
                </Badge>
              )}
              {activeShelfPins !== "none" && (
                <Badge variant="outline" className="text-[10px] font-bold px-1.5 py-0 h-5 border-teal-500/35 bg-teal-500/10 text-teal-700 dark:text-teal-300">
                  {SHELF_PIN_OPTIONS.find((o) => o.value === activeShelfPins)?.label}
                </Badge>
              )}
              {cornerRadiusNum > 0 && (
                <Badge variant="outline" className="text-[10px] font-bold px-1.5 py-0 h-5 border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                  گوشه‌گرد R{cornerRadiusNum}
                </Badge>
              )}
            </div>
          )}

          {/* مسیر کارگاهی */}
          <div className="space-y-1 pt-0.5">
            <div className="text-[10px] font-bold text-muted-foreground">مسیر کارگاهی پیشنهادی:</div>
            <div className="flex flex-wrap items-center gap-1">
              {metrics.workshopRoute.map((st, idx) => (
                <React.Fragment key={st}>
                  <Badge variant="outline" className="text-[10px] font-bold px-1.5 py-0 h-5">
                    {st}
                  </Badge>
                  {idx < metrics.workshopRoute.length - 1 && (
                    <span className="text-[10px] text-muted-foreground">←</span>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>

          {/* تنظیمات تکمیلی ردیف فعال (نام قطعه، ویجت ۴ ضلعی PVC، فارسی‌بر، چرخش) */}
          {props.onUpdateActiveRow && (
            <div className="border-t border-[var(--separator)] pt-2 space-y-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold text-muted-foreground shrink-0">نام:</span>
                <Input
                  value={props.name}
                  aria-label="نام قطعه ردیف فعال"
                  onChange={(e) => props.onUpdateActiveRow?.({ name: e.target.value })}
                  placeholder="نام قطعه"
                  className="h-7 text-[11px] flex-1"
                />
              </div>

              <PvcFourEdgeSelector
                edges={props.pvcEdges}
                pvcCode={props.pvcCode}
                edgeThicknessMm={edgeThicknessNum}
                onChangeEdges={(nextEdges, nextCode) =>
                  props.onUpdateActiveRow?.({ pvcEdges: nextEdges, pvcCode: nextCode })
                }
              />

              <div className="flex items-center gap-1.5">
                <select
                  aria-label="نوار PVC ردیف فعال"
                  value={props.pvcCode}
                  onChange={(e) => props.onUpdateActiveRow?.({ pvcCode: e.target.value })}
                  className="h-7 flex-1 text-[11px] rounded-md border border-input bg-background px-1.5 font-bold"
                >
                  <option value="0">نوار PVC: ندارد</option>
                  <option value="1t">۱ طول (1T)</option>
                  <option value="2t">۲ طول (2T)</option>
                  <option value="1a">۱ عرض (1A)</option>
                  <option value="2a">۲ عرض (2A)</option>
                  <option value="1t1a">۱طول ۱عرض</option>
                  <option value="1t2a">۱طول ۲عرض</option>
                  <option value="2t1a">۲طول ۱عرض</option>
                  <option value="4">۴ طرف</option>
                </select>
                <select
                  aria-label="فارسی‌بر ردیف فعال"
                  value={props.miter}
                  onChange={(e) => props.onUpdateActiveRow?.({ miter: e.target.value })}
                  className="h-7 text-[11px] rounded-md border border-input bg-background px-1.5"
                >
                  {MITER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => props.onUpdateActiveRow?.({ allowRotation: !props.allowRotation })}
                  className={cn(
                    "h-7 px-2 rounded-md text-[10px] font-bold border shrink-0",
                    props.allowRotation
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                      : "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300",
                  )}
                >
                  {props.allowRotation ? "چرخشی" : "قفل رگه"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
