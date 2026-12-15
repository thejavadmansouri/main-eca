"use client";

import * as React from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  HelpCircle,
  Palette,
  Plus,
  Scissors,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PlusChoobDoorGallery } from "@/components/wood/door-catalog-photo";
import { partSnapshot } from "@/lib/design-library/engine";
import {
  applyDoorMetadataToSnapshot,
  extractDoorPartMetadata,
} from "@/lib/door-spec-metadata";
import { faToEn, toFa } from "@/lib/format";
import {
  ALL_STANDARD_COLORS,
  COLOR_SYSTEMS,
  filterStandardColors,
  findStandardColor,
  getSuggestedCabinetColors,
  isLightHex,
  normalizeColorCode,
  type ColorAssignmentMode,
  type ColorSystem,
} from "@/lib/ral-colors";
import { cn } from "@/lib/utils";
import { calculateWebDimensions, type PartEdgeConfig, type RawPartItem } from "./edge-deduction";
import {
  BACK_GROOVE_OPTIONS,
  CNC_OVERSIZE_OPTIONS,
  CORNER_RADIUS_OPTIONS,
  DEFAULT_QUICK_CONTROL_STATE,
  DOUBLE_SIDED_OPTIONS,
  EDGE_THICKNESS_OPTIONS,
  GRAIN_DIRECTION_OPTIONS,
  HANDLE_TYPE_OPTIONS,
  InlineRowMiniSchematic,
  MITER_OPTIONS,
  QUICK_DOOR_STYLE_OPTIONS,
  QUICK_ITEM_KIND_GROUPS,
  QUICK_ITEM_KIND_OPTIONS,
  QuickEntryLivePreviewPanel,
  ROW_OPTION_DEFS,
  SHELF_PIN_OPTIONS,
  buildQuickRowPreviewBuild,
  calculateAutoHingeCount,
  getActiveRowOptionChips,
  getQuickItemKindMeta,
  resolveDesignSelection,
  type QuickFinishType,
  type QuickGrainDirection,
  type QuickHingeSide,
  type QuickItemKind,
  type QuickOrderControlState,
  type QuickRowOptionKey,
} from "./QuickEntrySchematicPreview";

export type {
  QuickFinishType,
  QuickGrainDirection,
  QuickHingeSide,
  QuickItemKind,
  QuickOrderControlState,
};
export type QuickDimensionUnit = "mm" | "cm";

function parseGridNumber(val: string | number | undefined): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : NaN;
  const raw = faToEn(String(val ?? ""))
    .trim()
    .replace(/٬/g, "")
    .replace(/٫/g, ".");
  if (!raw) return NaN;
  const normalized = raw.includes(".")
    ? raw.replace(/,/g, "")
    : raw.replace(/,(?=\d{3}(?:,|$))/g, "").replace(/,/g, ".");
  const num = Number(normalized);
  return Number.isFinite(num) ? num : NaN;
}

function formatCleanNumber(value: number): string {
  if (!Number.isFinite(value)) return "";
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

function toMmFromUnit(parsed: number, unit: QuickDimensionUnit): number {
  if (!Number.isFinite(parsed)) return NaN;
  return unit === "cm" ? Math.round(parsed * 100) / 10 : parsed;
}

function isGrainedWoodMaterial(materialValue: string): boolean {
  const clean = materialValue.trim().toLowerCase();
  return (
    clean === "walnut_18" ||
    clean === "oak_18" ||
    clean.includes("گردو") ||
    clean.includes("بلوط") ||
    clean.includes("walnut") ||
    clean.includes("oak")
  );
}

/**
 * تبدیل کد نوار لبه PVC به آرایش لبه‌ها بر اساس قرارداد ۳:
 * - `top` / `bottom` = لبه‌های طول (L1 / L2، کسر از عرض)
 * - `left` / `right` = لبه‌های عرض (W1 / W2، کسر از طول)
 */
export function parseEdgeCode(code: string) {
  const c = faToEn(String(code || "")).trim().toLowerCase();
  switch (c) {
    case "4":
    case "all":
    case "۴":
      return { top: true, bottom: true, left: true, right: true };
    case "2t":
    case "2l":
    case "l1l2":
    case "2طول":
      return { top: true, bottom: true, left: false, right: false };
    case "1t":
    case "1l":
    case "l1":
    case "1طول":
      return { top: true, bottom: false, left: false, right: false };
    case "2a":
    case "2w":
    case "w1w2":
    case "2عرض":
      return { top: false, bottom: false, left: true, right: true };
    case "1a":
    case "1w":
    case "w1":
    case "1عرض":
      return { top: false, bottom: false, left: true, right: false };
    case "1t1a":
    case "1l1w":
      return { top: true, bottom: false, left: true, right: false };
    case "2t1a":
    case "2l1w":
      return { top: true, bottom: true, left: true, right: false };
    case "1t2a":
    case "1l2w":
      return { top: true, bottom: false, left: true, right: true };
    default:
      return { top: false, bottom: false, left: false, right: false };
  }
}

export function edgesToPvcCode(edges?: RawPartItem["edges"]): string {
  if (!edges) return "0";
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

export const MATERIAL_OPTIONS = [
  { id: "white_16", name: "MDF سفید ۱۶", thickness: 16, color: "#f8fafc" },
  { id: "raw_mdf_18", name: "MDF خام ۱۸ (CNC)", thickness: 18, color: "#e5dccb" },
  { id: "raw_mdf_25", name: "MDF خام ۲۵ (فلوت)", thickness: 25, color: "#dfd3be" },
  { id: "oak_18", name: "روکش بلوط ۱۸", thickness: 18, color: "#d97706" },
  { id: "walnut_18", name: "روکش گردو ۱۸", thickness: 18, color: "#78350f" },
  { id: "highgloss_16", name: "هایگلاس سفید ۱۶", thickness: 16, color: "#e0f2fe" },
  { id: "fiber_4", name: "فیبر پشت ۳/۴", thickness: 4, color: "#cbd5e1" },
  { id: "top_32", name: "صفحه ۳۲ میل (تاپ)", thickness: 32, color: "#cbd5e1" },
];

export interface QuickEntryRow {
  id: string;
  itemKind: QuickItemKind;
  name: string;
  width: string;
  height: string;
  count: string;
  thickness: string;
  material: string;
  designCode: string;
  hingeSide: QuickHingeSide;
  handleType: string;
  ralCode: string;
  ralNameFa: string;
  colorHex: string;
  colorMode: ColorAssignmentMode;
  finishType: QuickFinishType;
  glassPattern: string;
  slatPattern: string;
  columnFlower: string;
  crownPlinth: string;
  stripedPattern: "none" | "vertical" | "horizontal";
  steelStrip: string;
  liner: string;
  packaging: "none" | "standard" | "premium";
  doubleSidedFinish: string;
  backGroove: string;
  shelfPins: string;
  cornerRadiusMm: string;
  edgeThicknessMm: string;
  grainDirection: QuickGrainDirection;
  cncOversizeMm: string;
  pressOversizePerSideMm?: number;
  cncTrimOversizePerSideMm?: number;
  initialMaterialValue?: string;
  initialPvcCode?: string;
  initialEdgeThicknessMm?: string;
  initialOversizeMm?: string;
  initialWidthValue?: string;
  initialHeightValue?: string;
  initialDesignCode?: string;
  initialHingeSide?: QuickHingeSide;
  initialItemKind?: QuickItemKind;
  pvcCode: string;
  pvcEdges: PartEdgeConfig;
  miter: string;
  allowRotation: boolean;
  notes: string;
  confirmed?: boolean;
}

const isDoorKind = (kind: QuickItemKind): boolean =>
  kind === "DOOR" || kind === "DOOR_CNC" || kind === "DOOR_GLASS";

function normalizeQuickItemKind(kind: QuickItemKind, name = ""): QuickItemKind {
  if (kind === "DOOR_CNC" || kind === "DOOR_GLASS" || kind === "DOOR") return "DOOR";
  if (kind === "DECOR") {
    return name.includes("ستون") ? "COLUMN" : "CROWN_PLINTH";
  }
  if (kind === "GENERAL") return "BODY";
  return kind;
}

const AUTO_NAME_PREFIXES = [
  "قطعه",
  "درب",
  "جلوکشو",
  "کاور نما",
  "ستون",
  "تاج/پاخور",
  "تاج",
  "پاخور",
  "پنل شیاردار",
  "بدنه",
  "طبقه",
  "فیبر پشت",
  "باکس کشو",
  "صفحه",
  "قطعه خاص",
];

const isAutoPlaceholderName = (name: string): boolean => {
  const t = name.trim();
  if (!t) return true;
  if (/^قطعه \d+$/.test(t)) return true;
  return AUTO_NAME_PREFIXES.some((prefix) => t === prefix || t.startsWith(`${prefix} `));
};

function getDefaultRowName(index: number, itemKind: QuickItemKind, designCode = ""): string {
  const meta = getQuickItemKindMeta(itemKind);
  if (isDoorKind(itemKind) || itemKind === "DRAWER" || itemKind === "COVER_PANEL") {
    const cleanCode = designCode.trim();
    return cleanCode ? `${meta.defaultNamePrefix} ${cleanCode}` : `${meta.defaultNamePrefix} ${index}`;
  }
  return `${meta.defaultNamePrefix} ${index}`;
}

export function rowToControlState(row: QuickEntryRow): QuickOrderControlState {
  return {
    colorMode: row.colorMode,
    ralCode: row.ralCode,
    ralNameFa: row.ralNameFa,
    colorHex: row.colorHex,
    finishType: row.finishType,
    defaultItemKind: row.itemKind,
    defaultDesignCode: row.designCode,
    glassPattern: row.glassPattern,
    slatPattern: row.slatPattern,
    columnFlower: row.columnFlower,
    crownPlinth: row.crownPlinth,
    stripedPattern: row.stripedPattern,
    steelStrip:
      row.steelStrip === "gold" || row.steelStrip === "silver" ? row.steelStrip : "none",
    liner:
      row.liner === "vertical" || row.liner === "horizontal" ? row.liner : "none",
    packaging: row.packaging,
    handleType: row.handleType,
    doubleSidedFinish: row.doubleSidedFinish,
    backGroove: row.backGroove,
    shelfPins: row.shelfPins,
    cornerRadiusMm: row.cornerRadiusMm,
    edgeThicknessMm: row.edgeThicknessMm,
    grainDirection: row.grainDirection,
    cncOversizeMm: row.cncOversizeMm,
    pressOversizePerSideMm: row.pressOversizePerSideMm,
    cncTrimOversizePerSideMm: row.cncTrimOversizePerSideMm,
  };
}

function resolveRowRalPatch(
  codeOrNumber: string,
): Pick<QuickEntryRow, "colorMode" | "ralCode" | "ralNameFa" | "colorHex"> {
  const clean = faToEn(codeOrNumber).trim();
  if (!clean) {
    return {
      colorMode: "UNASSIGNED",
      ralCode: "",
      ralNameFa: "",
      colorHex: "",
    };
  }
  const matched = findStandardColor(clean);
  if (matched) {
    return {
      colorMode: matched.system,
      ralCode: matched.ralCode,
      ralNameFa: matched.nameFa,
      colorHex: matched.hex,
    };
  }
  const normalized = normalizeColorCode(clean);
  return {
    colorMode: "CUSTOM",
    ralCode: normalized,
    ralNameFa: normalized,
    colorHex: "#D7D7D7",
  };
}

const createEmptyRow = (
  index: number,
  seedRow?: QuickEntryRow,
  initialRal?: QuickEntryGridProps["defaultRalColor"],
): QuickEntryRow => {
  const itemKind = seedRow ? normalizeQuickItemKind(seedRow.itemKind, seedRow.name) : "DOOR";
  const kindMeta = getQuickItemKindMeta(itemKind);
  const designCode = seedRow?.designCode ?? "";
  const resolved = resolveDesignSelection(designCode);
  const defaultThickness = seedRow
    ? seedRow.thickness
    : String(
        resolved?.plusChoobDoor?.thicknessesMm[0] ??
          (resolved?.isCnc ? 18 : kindMeta.defaultThickness),
      );
  const defaultMat = seedRow
    ? seedRow.material
    : defaultThickness === "32"
      ? "top_32"
      : defaultThickness === "25"
        ? "raw_mdf_25"
        : defaultThickness === "18"
          ? "raw_mdf_18"
          : defaultThickness === "4"
            ? "fiber_4"
            : kindMeta.defaultMaterialId;
  const inheritedRal = seedRow
    ? {
        colorMode: seedRow.colorMode,
        ralCode: seedRow.ralCode,
        ralNameFa: seedRow.ralNameFa,
        colorHex: seedRow.colorHex,
      }
    : initialRal && initialRal.mode !== "UNASSIGNED"
      ? {
          colorMode: initialRal.mode,
          ralCode: initialRal.ralCode,
          ralNameFa: initialRal.ralNameFa,
          colorHex: initialRal.hex,
        }
      : {
          colorMode: "UNASSIGNED" as ColorAssignmentMode,
          ralCode: "",
          ralNameFa: "",
          colorHex: "",
        };

  const defaultFinish = seedRow?.finishType ?? DEFAULT_QUICK_CONTROL_STATE.finishType;
  const defaultPvc =
    seedRow?.pvcCode ??
    ((isDoorKind(itemKind) &&
      (defaultFinish === "POLYURETHANE" || defaultFinish === "MEMBRANE"))
      ? "0"
      : kindMeta.defaultPvcCode);
  const defaultPvcEdges = seedRow?.pvcEdges
    ? { ...seedRow.pvcEdges }
    : parseEdgeCode(defaultPvc);

  return {
    id: `quick-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemKind,
    name: getDefaultRowName(index, itemKind, designCode),
    width: "",
    height: "",
    count: "1",
    thickness: defaultThickness,
    material: defaultMat,
    designCode,
    hingeSide: kindMeta.supportsHinge ? (seedRow ? seedRow.hingeSide : "right") : "none",
    handleType: kindMeta.supportsHandle ? (seedRow?.handleType ?? "none") : "none",
    ...inheritedRal,
    finishType: defaultFinish,
    // آپشن‌های ویژه برای ردیف جدید همیشه خالی شروع می‌شوند تا با ردیف قبلی تداخل نکند
    glassPattern: "none",
    slatPattern: "none",
    columnFlower: "none",
    crownPlinth: "none",
    stripedPattern: "none",
    steelStrip: "none",
    liner: "none",
    packaging: "none",
    doubleSidedFinish: "none",
    backGroove: "none",
    shelfPins: "none",
    cornerRadiusMm: "0",
    edgeThicknessMm: seedRow?.edgeThicknessMm ?? "2",
    grainDirection: seedRow?.grainDirection ?? "auto",
    cncOversizeMm: "0",
    pvcCode: defaultPvc,
    pvcEdges: defaultPvcEdges,
    miter: "none",
    allowRotation: seedRow ? seedRow.allowRotation : !isGrainedWoodMaterial(defaultMat),
    notes: "",
    confirmed: false,
  };
};

const isRowPopulated = (row: QuickEntryRow): boolean =>
  row.width.trim().length > 0 || row.height.trim().length > 0;

function getInitialPartsIdsSignature(parts?: RawPartItem[]): string {
  if (!parts || parts.length === 0) return "";
  return parts.map((p, idx) => p.id || `init-${idx + 1}`).join("|");
}

function inferItemKind(p: RawPartItem): QuickItemKind {
  if (p.itemKind) return normalizeQuickItemKind(p.itemKind, p.name);
  if (p.isDoor) return "DOOR";
  if (p.name.includes("پاخور")) return "PLINTH";
  if (p.name.includes("تاج")) return "CROWN_PLINTH";
  if (p.name.includes("ستون")) return "COLUMN";
  if (p.name.includes("کشو")) return "DRAWER";
  if ((p.thickness && p.thickness <= 5) || p.name.includes("فیبر")) return "BACK_PANEL";
  if (p.name.includes("طبقه")) return "SHELF";
  return "BODY";
}

function inferHingeSide(p: RawPartItem, itemKind: QuickItemKind): QuickHingeSide {
  if (!isDoorKind(itemKind)) return "none";
  if (p.hingeSide) return p.hingeSide;
  const swing = p.design?.params?.swing;
  if (p.hasHingeHoles || isDoorKind(itemKind)) {
    if (swing === "LEFT") return "left";
    if (swing === "TOP") return "top";
    if (p.hasHingeHoles) return "right";
  }
  return "none";
}

function hydrateRowsFromInitialParts(
  parts?: RawPartItem[],
  unit: QuickDimensionUnit = "mm",
  defaultRalColor?: QuickEntryGridProps["defaultRalColor"],
): QuickEntryRow[] {
  if (!parts || parts.length === 0) {
    return [createEmptyRow(1, undefined, defaultRalColor)];
  }
  const divisor = unit === "cm" ? 10 : 1;
  return parts.map((p, idx) => {
    const snapMeta = extractDoorPartMetadata(
      p as unknown as Record<string, unknown>,
      p.designSnapshot,
    );
    const matchedMat =
      MATERIAL_OPTIONS.find((m) => m.id === p.materialId) ||
      MATERIAL_OPTIONS.find((m) => m.name === p.material) ||
      MATERIAL_OPTIONS.find((m) => m.name === (p as { rawMaterial?: string }).rawMaterial);
    const materialVal = matchedMat?.id || p.materialId || p.material || "white_16";
    const pvcVal = p.pvcCode || snapMeta.pvcCode || edgesToPvcCode(p.edges);
    const hydratedEdges: PartEdgeConfig = p.edges
      ? {
          top: Boolean(p.edges.top),
          bottom: Boolean(p.edges.bottom),
          left: Boolean(p.edges.left),
          right: Boolean(p.edges.right),
        }
      : parseEdgeCode(pvcVal);
    const rawW = Number(p.finishedWidth || p.width || 0);
    const rawH = Number(p.finishedHeight || p.length || p.height || 0);
    const widthVal = rawW > 0 ? formatCleanNumber(rawW / divisor) : "";
    const heightVal = rawH > 0 ? formatCleanNumber(rawH / divisor) : "";
    const thicknessVal = String(p.thickness || matchedMat?.thickness || 16);
    const countVal = String(p.count || 1);
    const itemKind = inferItemKind({
      ...p,
      ...(snapMeta.itemKind ? { itemKind: snapMeta.itemKind as QuickItemKind } : {}),
    });
    const designCode = p.doorModelCode || snapMeta.doorModelCode || "";
    const hingeSide = inferHingeSide(
      { ...p, ...(snapMeta.hingeSide ? { hingeSide: snapMeta.hingeSide } : {}) },
      itemKind,
    );

    const effectiveRalCode = snapMeta.ralCode;
    const matchedRal = effectiveRalCode ? findStandardColor(effectiveRalCode) : undefined;
    const colorMode: ColorAssignmentMode = effectiveRalCode
      ? snapMeta.colorAssignMode || (matchedRal ? matchedRal.system : "CUSTOM")
      : defaultRalColor && defaultRalColor.mode !== "UNASSIGNED"
        ? defaultRalColor.mode
        : "UNASSIGNED";
    const ralCode = effectiveRalCode
      ? matchedRal?.ralCode || effectiveRalCode
      : defaultRalColor && defaultRalColor.mode !== "UNASSIGNED"
        ? defaultRalColor.ralCode
        : "";
    const ralNameFa = effectiveRalCode
      ? snapMeta.ralNameFa || matchedRal?.nameFa || effectiveRalCode
      : defaultRalColor && defaultRalColor.mode !== "UNASSIGNED"
        ? defaultRalColor.ralNameFa
        : "";
    const colorHex = effectiveRalCode
      ? snapMeta.colorHex || matchedRal?.hex || "#D7D7D7"
      : defaultRalColor && defaultRalColor.mode !== "UNASSIGNED"
        ? defaultRalColor.hex
        : "";

    const specs = snapMeta.doorControlSpecs;
    const edgeThicknessVal = specs?.edgeThicknessMm || (p.edgeThickness && p.edgeThickness > 0 ? String(p.edgeThickness) : "2");
    const oversizeVal = String(p.cncOversizeMm ?? snapMeta.cncOversizeMm ?? 0);
    const backGrooveVal = specs?.backGroove || (p.hasBackGroove ? "back_left" : "none");
    const grainDirVal: QuickGrainDirection =
      specs?.grainDirection === "vertical" ||
      specs?.grainDirection === "horizontal" ||
      specs?.grainDirection === "free"
        ? specs.grainDirection
        : "auto";

    return {
      id: p.id || `init-${idx + 1}`,
      itemKind,
      name: p.name,
      width: widthVal,
      height: heightVal,
      count: countVal,
      thickness: thicknessVal,
      material: materialVal,
      designCode,
      hingeSide,
      handleType: specs?.handleType || "none",
      ralCode,
      ralNameFa,
      colorHex,
      colorMode,
      finishType: (specs?.finishType as QuickFinishType) || DEFAULT_QUICK_CONTROL_STATE.finishType,
      glassPattern: specs?.glassPattern || "none",
      slatPattern: specs?.slatPattern || "none",
      columnFlower: specs?.columnFlower || "none",
      crownPlinth: specs?.crownPlinth || "none",
      stripedPattern:
        (specs?.stripedPattern as "none" | "vertical" | "horizontal") || "none",
      steelStrip: snapMeta.steelStrip || "none",
      liner: snapMeta.liner || "none",
      packaging: (specs?.packaging as "none" | "standard" | "premium") || "none",
      doubleSidedFinish: specs?.doubleSidedFinish || "none",
      backGroove: backGrooveVal,
      shelfPins: specs?.shelfPins || "none",
      cornerRadiusMm: specs?.cornerRadiusMm || "0",
      edgeThicknessMm: edgeThicknessVal,
      grainDirection: grainDirVal,
      cncOversizeMm: oversizeVal,
      pressOversizePerSideMm: p.pressOversizePerSideMm,
      cncTrimOversizePerSideMm: p.cncTrimOversizePerSideMm,
      initialMaterialValue: materialVal,
      initialPvcCode: pvcVal,
      initialEdgeThicknessMm: edgeThicknessVal,
      initialOversizeMm: oversizeVal,
      initialWidthValue: rawW > 0 ? String(rawW) : "",
      initialHeightValue: rawH > 0 ? String(rawH) : "",
      initialDesignCode: designCode,
      initialHingeSide: hingeSide,
      initialItemKind: itemKind,
      pvcCode: pvcVal,
      pvcEdges: hydratedEdges,
      miter: snapMeta.miter || "none",
      allowRotation:
        p.allowRotation !== undefined
          ? p.allowRotation
          : !isGrainedWoodMaterial(materialVal) && !isGrainedWoodMaterial(p.material || ""),
      notes: p.notes || "",
      confirmed: true,
    };
  });
}

// ترتیب پیمایش کیبوردی با Enter:
// 0: نوع قطعه | 1: عرض | 2: ارتفاع | 3: تعداد | 4: نوع ورق | 5: ضخامت | 6: کد طرح | 7: رنگ(RAL) | 8: نوار PVC | 9: گازور | 10: دستگیره | 11: آپشن‌ها | 12: توضیحات
const TOTAL_NAV_COLS = 13;

export interface QuickEntryDraftSnapshot {
  unit: QuickDimensionUnit;
  rows: QuickEntryRow[];
  activeRowIdx: number;
}

function cloneQuickEntryRow(row: QuickEntryRow): QuickEntryRow {
  return {
    ...row,
    pvcEdges: row.pvcEdges
      ? { ...row.pvcEdges }
      : { top: false, bottom: false, left: false, right: false },
  };
}

export interface QuickEntryGridProps {
  readPartsRef?: React.Ref<() => RawPartItem[] | undefined>;
  readDraftSnapshotRef?: React.Ref<() => QuickEntryDraftSnapshot>;
  onDirectNesting: (parts: RawPartItem[]) => void;
  onRowsChange?: (parts: RawPartItem[]) => void;
  onDraftSnapshotChange?: (snapshot: QuickEntryDraftSnapshot) => void;
  initialParts?: RawPartItem[];
  initialDraftSnapshot?: QuickEntryDraftSnapshot | null;
  draftRestoreToken?: number;
  defaultRalColor?: {
    mode: ColorAssignmentMode;
    ralCode: string;
    ralNameFa: string;
    hex: string;
  };
  onRalColorChange?: (ral: {
    mode: ColorAssignmentMode;
    ralCode: string;
    ralNameFa: string;
    hex: string;
    partId?: string;
  }) => void;
}

export function QuickEntryGrid({
  onDirectNesting,
  onRowsChange,
  onDraftSnapshotChange,
  initialParts,
  initialDraftSnapshot,
  draftRestoreToken,
  readPartsRef,
  readDraftSnapshotRef,
  defaultRalColor,
  onRalColorChange,
}: QuickEntryGridProps) {
  const initialPartsById = React.useMemo(
    () => new Map((initialParts ?? []).map((p, idx) => [p.id || `init-${idx + 1}`, p])),
    [initialParts],
  );
  const lastInitialIdsSigRef = React.useRef<string>(getInitialPartsIdsSignature(initialParts));
  const lastSelfEmittedSigRef = React.useRef<string | null>(null);
  const suppressNextEmitRef = React.useRef<boolean>(false);
  const suppressNextSnapshotEmitRef = React.useRef<boolean>(false);

  const [unit, setUnit] = React.useState<QuickDimensionUnit>(() =>
    initialDraftSnapshot?.unit === "cm" ? "cm" : "mm",
  );
  const unitRef = React.useRef<QuickDimensionUnit>(unit);
  const defaultRalColorRef = React.useRef(defaultRalColor);

  const [rows, setRows] = React.useState<QuickEntryRow[]>(() => {
    if (Array.isArray(initialDraftSnapshot?.rows) && initialDraftSnapshot.rows.length > 0) {
      return initialDraftSnapshot.rows.map(cloneQuickEntryRow);
    }
    const initUnit: QuickDimensionUnit = initialDraftSnapshot?.unit === "cm" ? "cm" : "mm";
    return hydrateRowsFromInitialParts(initialParts, initUnit, defaultRalColor);
  });
  const rowsRef = React.useRef<QuickEntryRow[]>(rows);

  React.useEffect(() => {
    defaultRalColorRef.current = defaultRalColor;
  }, [defaultRalColor]);

  const [activeRowIdx, setActiveRowIdx] = React.useState<number>(() => {
    if (typeof initialDraftSnapshot?.activeRowIdx === "number" && Number.isFinite(initialDraftSnapshot.activeRowIdx)) {
      const count = Array.isArray(initialDraftSnapshot.rows) && initialDraftSnapshot.rows.length > 0
        ? initialDraftSnapshot.rows.length
        : 1;
      return Math.max(0, Math.min(count - 1, initialDraftSnapshot.activeRowIdx));
    }
    return 0;
  });
  const activeRowIdxRef = React.useRef<number>(activeRowIdx);
  const [catalogTarget, setCatalogTarget] = React.useState<number | null>(null);
  const [openOptionsRowIdx, setOpenOptionsRowIdx] = React.useState<number | null>(null);
  const [highlightedOptionIdx, setHighlightedOptionIdx] = React.useState<number>(0);
  const optionsPopoverRef = React.useRef<HTMLDivElement | null>(null);
  const [openColorRowIdx, setOpenColorRowIdx] = React.useState<number | null>(null);
  const [colorSystemTab, setColorSystemTab] = React.useState<ColorSystem | "ALL">("ALL");
  const [colorQuery, setColorQuery] = React.useState("");
  const colorPopoverRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (openColorRowIdx === null) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (colorPopoverRef.current?.contains(target)) return;
      if (target.closest?.(`[data-testid="row-color-trigger-${openColorRowIdx + 1}"]`)) {
        return;
      }
      setOpenColorRowIdx(null);
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [openColorRowIdx]);

  React.useEffect(() => {
    if (openOptionsRowIdx === null) return;
    const frame = window.requestAnimationFrame(() => {
      optionsPopoverRef.current?.focus();
    });
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (optionsPopoverRef.current?.contains(target)) return;
      if (target.closest?.(`[data-testid="row-options-trigger-${openOptionsRowIdx + 1}"]`)) {
        return;
      }
      setOpenOptionsRowIdx(null);
    };
    document.addEventListener("mousedown", handleOutside);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", handleOutside);
    };
  }, [openOptionsRowIdx]);

  const onRowsChangeRef = React.useRef(onRowsChange);
  const onDraftSnapshotChangeRef = React.useRef(onDraftSnapshotChange);
  const pendingRowsChangeRef = React.useRef<(() => void) | null>(null);
  const pendingSnapshotChangeRef = React.useRef<(() => void) | null>(null);
  const lastRestoreTokenRef = React.useRef<number | undefined>(draftRestoreToken);

  React.useEffect(() => {
    unitRef.current = unit;
    rowsRef.current = rows;
    activeRowIdxRef.current = activeRowIdx;
    onRowsChangeRef.current = onRowsChange;
    onDraftSnapshotChangeRef.current = onDraftSnapshotChange;
  }, [unit, rows, activeRowIdx, onRowsChange, onDraftSnapshotChange]);

  React.useEffect(() => {
    if (draftRestoreToken === undefined || draftRestoreToken === lastRestoreTokenRef.current) return;
    lastRestoreTokenRef.current = draftRestoreToken;
    suppressNextEmitRef.current = true;
    suppressNextSnapshotEmitRef.current = true;
    pendingRowsChangeRef.current = null;
    pendingSnapshotChangeRef.current = null;
    lastInitialIdsSigRef.current = getInitialPartsIdsSignature(initialParts);

    const nextUnit: QuickDimensionUnit = initialDraftSnapshot?.unit === "cm" ? "cm" : "mm";
    const nextRows =
      Array.isArray(initialDraftSnapshot?.rows) && initialDraftSnapshot.rows.length > 0
        ? initialDraftSnapshot.rows.map(cloneQuickEntryRow)
        : hydrateRowsFromInitialParts(initialParts, nextUnit, defaultRalColorRef.current);
    const nextActive =
      typeof initialDraftSnapshot?.activeRowIdx === "number" && Number.isFinite(initialDraftSnapshot.activeRowIdx)
        ? Math.max(0, Math.min(nextRows.length - 1, initialDraftSnapshot.activeRowIdx))
        : 0;

    setUnit(nextUnit);
    setRows(nextRows);
    setActiveRowIdx(nextActive);
    setOpenOptionsRowIdx(null);
  }, [draftRestoreToken, initialDraftSnapshot, initialParts]);

  React.useEffect(() => {
    const nextSig = getInitialPartsIdsSignature(initialParts);
    if (nextSig === lastInitialIdsSigRef.current) return;
    lastInitialIdsSigRef.current = nextSig;

    if (lastSelfEmittedSigRef.current !== null && nextSig === lastSelfEmittedSigRef.current) {
      return;
    }

    if (!initialParts || initialParts.length === 0) {
      if (rowsRef.current.some(isRowPopulated)) {
        suppressNextEmitRef.current = true;
        pendingRowsChangeRef.current = null;
        setRows([createEmptyRow(1, undefined, defaultRalColorRef.current)]);
        setActiveRowIdx(0);
        setOpenOptionsRowIdx(null);
      }
      return;
    }

    suppressNextEmitRef.current = true;
    pendingRowsChangeRef.current = null;
    setRows(hydrateRowsFromInitialParts(initialParts, unitRef.current, defaultRalColorRef.current));
    setActiveRowIdx(0);
    setOpenOptionsRowIdx(null);
  }, [initialParts]);

  const inputsRef = React.useRef<Record<string, HTMLElement | null>>({});
  const pendingFocusRef = React.useRef<{ row: number; col: number } | null>(null);

  React.useEffect(() => {
    const target = pendingFocusRef.current;
    if (!target) return;
    pendingFocusRef.current = null;
    const el = inputsRef.current[`${target.row}-${target.col}`];
    if (el) {
      el.focus();
      if ("select" in el && typeof (el as HTMLInputElement).select === "function") {
        (el as HTMLInputElement).select();
      }
    }
  }, [rows]);

  const setRef = (rowIdx: number, colIdx: number) => (el: HTMLElement | null) => {
    inputsRef.current[`${rowIdx}-${colIdx}`] = el;
  };

  const openRowOptions = React.useCallback((rowIdx: number) => {
    setActiveRowIdx(rowIdx);
    setHighlightedOptionIdx(0);
    setOpenOptionsRowIdx(rowIdx);
  }, []);

  const updateRowRal = React.useCallback(
    (rowIdx: number, codeOrNumber: string) => {
      const patch = resolveRowRalPatch(codeOrNumber);
      const targetRow = rowsRef.current[rowIdx];
      setRows((prev) =>
        prev.map((row, idx) => (idx === rowIdx ? { ...row, ...patch } : row)),
      );
      onRalColorChange?.({
        mode: patch.colorMode,
        ralCode: patch.ralCode,
        ralNameFa: patch.ralNameFa,
        hex: patch.colorHex,
        partId: targetRow?.id,
      });
    },
    [onRalColorChange],
  );

  const cycleRowOption = React.useCallback(
    (rowIdx: number, def: (typeof ROW_OPTION_DEFS)[number], delta = 1) => {
      setRows((prev) =>
        prev.map((row, idx) => {
          if (idx !== rowIdx) return row;
          const currentVal = String(row[def.key] ?? def.defaultValue);
          const curIdx = def.options.findIndex((o) => o.value === currentVal);
          const safeIdx = curIdx >= 0 ? curIdx : 0;
          const nextIdx = (safeIdx + delta + def.options.length) % def.options.length;
          return {
            ...row,
            [def.key]: def.options[nextIdx].value,
          };
        }),
      );
    },
    [],
  );

  const resetAllRowOptions = React.useCallback((rowIdx: number) => {
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== rowIdx) return row;
        return {
          ...row,
          finishType: DEFAULT_QUICK_CONTROL_STATE.finishType,
          glassPattern: "none",
          slatPattern: "none",
          columnFlower: "none",
          crownPlinth: "none",
          stripedPattern: "none",
          steelStrip: "none",
          liner: "none",
          packaging: "none",
          handleType: "none",
          miter: "none",
          doubleSidedFinish: "none",
          backGroove: "none",
          shelfPins: "none",
          cornerRadiusMm: "0",
          edgeThicknessMm: "2",
          grainDirection: "auto",
          allowRotation: !isGrainedWoodMaterial(row.material),
          cncOversizeMm: "0",
        };
      }),
    );
  }, []);

  const handleOptionsPopoverKeyDown = (
    e: React.KeyboardEvent<HTMLDivElement>,
    rowIdx: number,
  ) => {
    const keyEn = faToEn(e.key);
    const tagName = (e.target as HTMLElement | null)?.tagName;
    const isSelectTarget = tagName === "SELECT";

    if (/^[1-9]$/.test(keyEn)) {
      e.preventDefault();
      e.stopPropagation();
      const optIdx = Number(keyEn) - 1;
      const def = ROW_OPTION_DEFS[optIdx];
      if (def) {
        setHighlightedOptionIdx(optIdx);
        cycleRowOption(rowIdx, def, 1);
      }
      return;
    }

    if (keyEn === "0" || e.key === "Backspace") {
      e.preventDefault();
      e.stopPropagation();
      const def = ROW_OPTION_DEFS[highlightedOptionIdx];
      if (def) {
        setRows((prev) =>
          prev.map((row, idx) =>
            idx === rowIdx ? { ...row, [def.key]: def.defaultValue } : row,
          ),
        );
      }
      return;
    }

    if (e.key === "ArrowDown" && !isSelectTarget) {
      e.preventDefault();
      e.stopPropagation();
      setHighlightedOptionIdx((prev) => (prev + 1) % ROW_OPTION_DEFS.length);
      return;
    }

    if (e.key === "ArrowUp" && !isSelectTarget) {
      e.preventDefault();
      e.stopPropagation();
      setHighlightedOptionIdx(
        (prev) => (prev - 1 + ROW_OPTION_DEFS.length) % ROW_OPTION_DEFS.length,
      );
      return;
    }

    if ((e.key === "ArrowLeft" || e.key === " ") && !isSelectTarget) {
      e.preventDefault();
      e.stopPropagation();
      const def = ROW_OPTION_DEFS[highlightedOptionIdx];
      if (def) cycleRowOption(rowIdx, def, 1);
      return;
    }

    if (e.key === "ArrowRight" && !isSelectTarget) {
      e.preventDefault();
      e.stopPropagation();
      const def = ROW_OPTION_DEFS[highlightedOptionIdx];
      if (def) cycleRowOption(rowIdx, def, -1);
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      setOpenOptionsRowIdx(null);
      window.requestAnimationFrame(() => {
        const notesEl = inputsRef.current[`${rowIdx}-12`];
        notesEl?.focus();
        if (notesEl && "select" in notesEl && typeof (notesEl as HTMLInputElement).select === "function") {
          (notesEl as HTMLInputElement).select();
        }
      });
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpenOptionsRowIdx(null);
      window.requestAnimationFrame(() => {
        inputsRef.current[`${rowIdx}-11`]?.focus();
      });
    }
  };

  const handleSwitchUnit = (nextUnit: QuickDimensionUnit) => {
    if (nextUnit === unit) return;
    const factor = nextUnit === "cm" ? 0.1 : 10;
    setRows((prev) =>
      prev.map((r) => {
        const w = parseGridNumber(r.width);
        const h = parseGridNumber(r.height);
        return {
          ...r,
          width: Number.isFinite(w) && w > 0 ? formatCleanNumber(w * factor) : r.width,
          height: Number.isFinite(h) && h > 0 ? formatCleanNumber(h * factor) : r.height,
        };
      }),
    );
    setUnit(nextUnit);
  };

  const updateRow = (rowIdx: number, field: keyof QuickEntryRow, value: any) => {
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== rowIdx) return row;
        if (field === "itemKind") {
          const nextKind = normalizeQuickItemKind(value as QuickItemKind, row.name);
          const prevMeta = getQuickItemKindMeta(row.itemKind);
          const nextMeta = getQuickItemKindMeta(nextKind);
          const nextHinge: QuickHingeSide = !nextMeta.supportsHinge
            ? "none"
            : !prevMeta.supportsHinge && row.hingeSide === "none"
              ? "right"
              : row.hingeSide;
          const nextHandle = !nextMeta.supportsHandle ? "none" : row.handleType;
          const nextBackGroove = !nextMeta.supportsBackGroove ? "none" : row.backGroove;
          const nextShelfPins = !nextMeta.supportsShelfPins ? "none" : row.shelfPins;
          const nextDesignCode = nextMeta.supportsDesignCode ? row.designCode : "";
          const nextName = isAutoPlaceholderName(row.name)
            ? getDefaultRowName(idx + 1, nextKind, nextDesignCode)
            : row.name;
          let nextMaterial = row.material;
          let nextThickness = row.thickness;
          let nextPvcCode = row.pvcCode;
          let nextPvcEdges = row.pvcEdges;
          let nextAllowRotation = row.allowRotation;
          if (!row.initialMaterialValue) {
            const resolvedDesign = nextDesignCode ? resolveDesignSelection(nextDesignCode) : null;
            if (nextKind === "DOOR" && resolvedDesign?.plusChoobDoor) {
              nextThickness = String(resolvedDesign.plusChoobDoor.thicknessesMm[0] ?? 18);
              nextMaterial = nextThickness === "25" ? "raw_mdf_25" : "raw_mdf_18";
            } else {
              nextMaterial = nextMeta.defaultMaterialId;
              nextThickness = nextMeta.defaultThickness;
            }
            nextPvcCode = nextMeta.defaultPvcCode;
            nextPvcEdges = parseEdgeCode(nextPvcCode);
            if (row.grainDirection === "auto") {
              nextAllowRotation = !isGrainedWoodMaterial(nextMaterial);
            }
          }
          return {
            ...row,
            itemKind: nextKind,
            hingeSide: nextHinge,
            handleType: nextHandle,
            backGroove: nextBackGroove,
            shelfPins: nextShelfPins,
            designCode: nextDesignCode,
            ...(!nextMeta.supportsDesignCode
              ? {
                  glassPattern: "none",
                  slatPattern: "none",
                  columnFlower: "none",
                  crownPlinth: "none",
                  stripedPattern: "none",
                }
              : {}),
            name: nextName,
            material: nextMaterial,
            thickness: nextThickness,
            pvcCode: nextPvcCode,
            pvcEdges: nextPvcEdges,
            allowRotation: nextAllowRotation,
          };
        }
        if (field === "pvcCode") {
          const code = String(value);
          return {
            ...row,
            pvcCode: code,
            pvcEdges: parseEdgeCode(code),
          };
        }
        if (field === "designCode") {
          const codeStr = String(value);
          const resolved = resolveDesignSelection(codeStr);
          if (resolved) {
            const nextKind: QuickItemKind =
              row.itemKind === "COLUMN" ||
              row.itemKind === "CROWN_PLINTH" ||
              row.itemKind === "FLUTED_PANEL" ||
              row.itemKind === "COVER_PANEL" ||
              row.itemKind === "DRAWER"
                ? row.itemKind
                : "DOOR";
            const nextThickness =
              resolved.plusChoobDoor?.thicknessesMm[0] && !row.initialMaterialValue
                ? String(resolved.plusChoobDoor.thicknessesMm[0])
                : row.thickness;
            const nextMaterial =
              !row.initialMaterialValue &&
              row.material === "white_16" &&
              (resolved.isCnc || Boolean(resolved.plusChoobDoor))
                ? nextThickness === "25"
                  ? "raw_mdf_25"
                  : "raw_mdf_18"
                : row.material;
            const nextName = isAutoPlaceholderName(row.name)
              ? getDefaultRowName(idx + 1, nextKind, resolved.code)
              : row.name;
            return {
              ...row,
              designCode: codeStr,
              itemKind: nextKind,
              material: nextMaterial,
              thickness: nextThickness,
              name: nextName,
            };
          }
        }
        if (field === "grainDirection") {
          const nextGrain = value as QuickGrainDirection;
          const nextAllowRotation =
            nextGrain === "vertical" || nextGrain === "horizontal"
              ? false
              : nextGrain === "free"
                ? true
                : !isGrainedWoodMaterial(row.material);
          return {
            ...row,
            grainDirection: nextGrain,
            allowRotation: nextAllowRotation,
          };
        }
        return { ...row, [field]: value };
      }),
    );
  };

  const addRow = (focusCol = 1, confirmPrevIdx?: number) => {
    const nextRowIndex = rowsRef.current.length;
    pendingFocusRef.current = { row: nextRowIndex, col: focusCol };
    setActiveRowIdx(nextRowIndex);
    setOpenOptionsRowIdx(null);
    setRows((prev) => {
      const updated =
        confirmPrevIdx !== undefined
          ? prev.map((r, i) => (i === confirmPrevIdx ? { ...r, confirmed: true } : r))
          : prev;
      const seedRow = updated[updated.length - 1];
      return [
        ...updated,
        createEmptyRow(updated.length + 1, seedRow, defaultRalColorRef.current),
      ];
    });
  };

  const confirmRowAndGoNext = React.useCallback((rowIdx: number) => {
    const nextRowIndex = rowIdx + 1;
    pendingFocusRef.current = { row: nextRowIndex, col: 1 };
    setActiveRowIdx(nextRowIndex);
    setOpenOptionsRowIdx(null);
    setRows((prev) => {
      const updated = prev.map((r, i) => (i === rowIdx ? { ...r, confirmed: true } : r));
      if (rowIdx < updated.length - 1) {
        return updated;
      }
      const seedRow = updated[rowIdx] ?? updated[updated.length - 1];
      return [
        ...updated,
        createEmptyRow(updated.length + 1, seedRow, defaultRalColorRef.current),
      ];
    });
  }, []);

  const duplicateRowAt = (rowIdx: number) => {
    const newId = `quick-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    pendingFocusRef.current = { row: rowIdx + 1, col: 1 };
    setActiveRowIdx(rowIdx + 1);
    setOpenOptionsRowIdx(null);
    setRows((prev) => {
      const src = prev[rowIdx];
      const copy: QuickEntryRow = {
        ...src,
        id: newId,
        name: `${src.name} (کپی)`,
        pvcEdges: { ...src.pvcEdges },
        initialMaterialValue: undefined,
        initialPvcCode: undefined,
        initialEdgeThicknessMm: undefined,
        initialOversizeMm: undefined,
        initialWidthValue: undefined,
        initialHeightValue: undefined,
        initialDesignCode: undefined,
        initialHingeSide: undefined,
        initialItemKind: undefined,
        confirmed: false,
      };
      return [...prev.slice(0, rowIdx + 1), copy, ...prev.slice(rowIdx + 1)];
    });
  };

  const deleteRow = (rowIdx: number) => {
    setOpenOptionsRowIdx(null);
    if (rows.length === 1) {
      setRows([createEmptyRow(1, undefined, defaultRalColorRef.current)]);
      setActiveRowIdx(0);
      return;
    }
    setRows((prev) => prev.filter((_, idx) => idx !== rowIdx));
    setActiveRowIdx((prevIdx) => Math.max(0, Math.min(prevIdx, rows.length - 2)));
  };

  const handleKeyDown = (e: React.KeyboardEvent, rowIdx: number, colIdx: number) => {
    if (e.key === "F2") {
      e.preventDefault();
      openRowOptions(rowIdx);
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      confirmRowAndGoNext(rowIdx);
      return;
    }

    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "d" || e.code === "KeyD")) {
      e.preventDefault();
      const newId = `quick-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      if (rowIdx === 0) {
        const firstRow = rows[0];
        const duplicated: QuickEntryRow = {
          ...firstRow,
          id: newId,
          name: `${firstRow.name} (کپی)`,
          pvcEdges: { ...firstRow.pvcEdges },
          initialMaterialValue: undefined,
          initialPvcCode: undefined,
          initialEdgeThicknessMm: undefined,
          initialOversizeMm: undefined,
          initialWidthValue: undefined,
          initialHeightValue: undefined,
          initialDesignCode: undefined,
          initialHingeSide: undefined,
          initialItemKind: undefined,
        };
        pendingFocusRef.current = { row: 1, col: colIdx };
        setActiveRowIdx(1);
        setRows((prev) => [prev[0], duplicated, ...prev.slice(1)]);
      } else {
        const prevRow = rows[rowIdx - 1];
        setRows((prev) =>
          prev.map((r, idx) =>
            idx === rowIdx
              ? {
                  ...prevRow,
                  id: newId,
                  name: `${prevRow.name} (کپی)`,
                  pvcEdges: { ...prevRow.pvcEdges },
                  initialMaterialValue: undefined,
                  initialPvcCode: undefined,
                  initialEdgeThicknessMm: undefined,
                  initialOversizeMm: undefined,
                  initialWidthValue: undefined,
                  initialHeightValue: undefined,
                  initialDesignCode: undefined,
                  initialHingeSide: undefined,
                  initialItemKind: undefined,
                }
              : r,
          ),
        );
      }
      return;
    }

    if (colIdx === 11 && (e.key === "Enter" || e.key === " " || e.key === "ArrowDown")) {
      e.preventDefault();
      openRowOptions(rowIdx);
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      let nextCol = colIdx + 1;
      while (nextCol < TOTAL_NAV_COLS) {
        const candidate = inputsRef.current[`${rowIdx}-${nextCol}`] as
          | HTMLInputElement
          | HTMLSelectElement
          | HTMLButtonElement
          | null
          | undefined;
        if (candidate && !(candidate as HTMLSelectElement).disabled) {
          candidate.focus();
          if ("select" in candidate && typeof (candidate as HTMLInputElement).select === "function") {
            (candidate as HTMLInputElement).select();
          }
          return;
        }
        nextCol += 1;
      }
      confirmRowAndGoNext(rowIdx);
    }
  };

  const totalPieces = React.useMemo(() => {
    return rows.reduce((sum, r) => {
      const c = parseGridNumber(r.count);
      const w = parseGridNumber(r.width);
      const h = parseGridNumber(r.height);
      return Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0 && Number.isFinite(c) && c > 0
        ? sum + c
        : sum;
    }, 0);
  }, [rows]);

  const looksLikeCentimeters = React.useMemo(() => {
    if (unit !== "mm") return false;
    return rows.some((r) => {
      const w = parseGridNumber(r.width);
      const h = parseGridNumber(r.height);
      return (
        (Number.isFinite(w) && w > 0 && w < 150 && !Number.isInteger(w)) ||
        (Number.isFinite(h) && h > 0 && h < 150 && !Number.isInteger(h))
      );
    });
  }, [rows, unit]);

  const convertRows = React.useCallback(
    (
      sourceRows: QuickEntryRow[],
      activeUnit: QuickDimensionUnit,
    ): RawPartItem[] | undefined => {
      const validRows = sourceRows.filter(isRowPopulated);
      if (validRows.length === 0) return undefined;

      const invalid = validRows.find((r) => {
        const w = toMmFromUnit(parseGridNumber(r.width), activeUnit);
        const h = toMmFromUnit(parseGridNumber(r.height), activeUnit);
        const t = parseGridNumber(r.thickness);
        const c = parseGridNumber(r.count);
        return (
          ![w, h, t].every((n) => Number.isFinite(n) && n > 0) ||
          !Number.isSafeInteger(c) ||
          c < 1
        );
      });
      if (invalid) return undefined;

      const parts = validRows.map((r, idx) => {
        const existing = r.id ? initialPartsById.get(r.id) : undefined;
        const mat = MATERIAL_OPTIONS.find((m) => m.id === r.material);
        const parsedWidth = Math.round(toMmFromUnit(parseGridNumber(r.width), activeUnit) * 10) / 10;
        const parsedHeight = Math.round(toMmFromUnit(parseGridNumber(r.height), activeUnit) * 10) / 10;
        const parsedThickness = parseGridNumber(r.thickness);
        const parsedCount = parseGridNumber(r.count);
        const rowCtrl = rowToControlState(r);

        const materialChanged =
          existing !== undefined && r.initialMaterialValue !== undefined
            ? r.material !== r.initialMaterialValue
            : false;
        const pvcChanged =
          existing !== undefined && r.initialPvcCode !== undefined
            ? r.pvcCode !== r.initialPvcCode
            : true;
        const edgeThicknessChanged =
          existing !== undefined && r.initialEdgeThicknessMm !== undefined
            ? r.edgeThicknessMm !== r.initialEdgeThicknessMm
            : false;
        const oversizeChanged =
          existing !== undefined && r.initialOversizeMm !== undefined
            ? r.cncOversizeMm !== r.initialOversizeMm
            : false;
        const dimsChanged =
          existing !== undefined &&
          (String(parsedWidth) !== r.initialWidthValue ||
            String(parsedHeight) !== r.initialHeightValue);
        const designChanged =
          existing === undefined ||
          r.designCode !== (r.initialDesignCode ?? "");
        const hingeChanged =
          existing === undefined ||
          r.hingeSide !== (r.initialHingeSide ?? "none");
        const kindChanged =
          existing === undefined ||
          r.itemKind !== (r.initialItemKind ?? "GENERAL");

        const kindMeta = getQuickItemKindMeta(r.itemKind);
        const edges = r.pvcEdges;
        const pvcEdgesChanged = existing?.edges
          ? Boolean(edges.top) !== Boolean(existing.edges.top) ||
            Boolean(edges.bottom) !== Boolean(existing.edges.bottom) ||
            Boolean(edges.left) !== Boolean(existing.edges.left) ||
            Boolean(edges.right) !== Boolean(existing.edges.right)
          : true;
        const hasAnyEdge = Boolean(edges.top || edges.bottom || edges.left || edges.right);
        const parsedEdgeMm = parseGridNumber(r.edgeThicknessMm);
        const effectiveEdgeMm = hasAnyEdge
          ? Number.isFinite(parsedEdgeMm) && parsedEdgeMm > 0
            ? parsedEdgeMm
            : existing?.edgeThickness || 2
          : 0;
        const parsedOversize = parseGridNumber(r.cncOversizeMm);
        const effectiveOversizeMm =
          Number.isFinite(parsedOversize) && parsedOversize > 0 ? parsedOversize : undefined;
        const parsedCornerRadius = parseGridNumber(r.cornerRadiusMm);
        const hasCornerRadius = Number.isFinite(parsedCornerRadius) && parsedCornerRadius > 0;
        const hasBackGroove = Boolean(
          kindMeta.supportsBackGroove && r.backGroove && r.backGroove !== "none",
        );
        const hasShelfPins = Boolean(
          kindMeta.supportsShelfPins && r.shelfPins && r.shelfPins !== "none",
        );

        const resolvedDesign = resolveDesignSelection(r.designCode);
        const effectiveHingeSide: QuickHingeSide = kindMeta.supportsHinge ? r.hingeSide : "none";
        const hingeCount = calculateAutoHingeCount(parsedHeight, effectiveHingeSide);
        const hasHingeHoles = effectiveHingeSide !== "none" && hingeCount > 0;
        const effectiveHingeCount = hasHingeHoles ? hingeCount : 0;

        const effectiveSteel = r.steelStrip || "none";
        const effectiveLiner = r.liner || "none";
        const hasActiveOption =
          r.glassPattern !== "none" ||
          r.slatPattern !== "none" ||
          r.columnFlower !== "none" ||
          r.crownPlinth !== "none" ||
          r.stripedPattern !== "none" ||
          effectiveSteel !== "none" ||
          effectiveLiner !== "none";

        const isDoor = Boolean(
          (existing && !kindChanged ? existing.isDoor : false) ||
            kindMeta.isDoor ||
            r.name.includes("درب"),
        );
        const hasMiter45 = Boolean(r.miter && r.miter !== "none");
        const hasLedGroove = Boolean(effectiveLiner && effectiveLiner !== "none");
        const isCnc = Boolean(
          existing?.isCnc ||
            r.itemKind === "DOOR_CNC" ||
            r.itemKind === "DOOR_GLASS" ||
            r.itemKind === "COLUMN" ||
            r.itemKind === "CROWN_PLINTH" ||
            r.itemKind === "FLUTED_PANEL" ||
            resolvedDesign?.isCnc ||
            hasHingeHoles ||
            hasMiter45 ||
            hasBackGroove ||
            hasShelfPins ||
            hasCornerRadius ||
            (r.name.includes("درب") && resolvedDesign?.isCnc !== false) ||
            r.name.includes("CNC") ||
            r.notes.includes("CNC") ||
            hasActiveOption ||
            existing?.designSnapshot?.cncOps?.length,
        );

        const resolvedMaterialName =
          existing && !materialChanged
            ? existing.material || mat?.name || r.material || MATERIAL_OPTIONS[0].name
            : mat?.name || r.material || MATERIAL_OPTIONS[0].name;
        const resolvedMaterialId =
          existing && !materialChanged
            ? existing.materialId || mat?.id || r.material || MATERIAL_OPTIONS[0].id
            : mat?.id || r.material || MATERIAL_OPTIONS[0].id;
        const resolvedRawMaterial =
          existing && !materialChanged
            ? existing.rawMaterial ?? existing.material
            : mat?.name || r.material || MATERIAL_OPTIONS[0].name;

        const resolvedGrain: RawPartItem["grain"] =
          r.grainDirection === "vertical"
            ? "VERTICAL"
            : r.grainDirection === "horizontal"
              ? "HORIZONTAL"
              : r.grainDirection === "free"
                ? "NONE"
                : !existing || materialChanged
                  ? isGrainedWoodMaterial(r.material)
                    ? existing?.grain && existing.grain !== "NONE"
                      ? existing.grain
                      : "VERTICAL"
                    : existing
                      ? "NONE"
                      : undefined
                  : existing?.grain;

        const effectiveAllowRotation =
          r.grainDirection === "vertical" || r.grainDirection === "horizontal"
            ? false
            : r.grainDirection === "free"
              ? true
              : r.allowRotation;

        const hasExtraSpecs =
          (kindMeta.supportsHandle && r.handleType !== "none") ||
          r.doubleSidedFinish !== "none" ||
          hasBackGroove ||
          hasShelfPins ||
          hasCornerRadius ||
          edgeThicknessChanged ||
          r.grainDirection !== "auto" ||
          hasActiveOption;

        const doorControlSpecs =
          isDoor ||
          r.itemKind === "COLUMN" ||
          r.itemKind === "CROWN_PLINTH" ||
          r.itemKind === "PLINTH" ||
          r.itemKind === "COVER_PANEL" ||
          r.itemKind === "FLUTED_PANEL" ||
          r.itemKind === "COUNTERTOP" ||
          r.itemKind === "SPECIAL_PART" ||
          hasExtraSpecs ||
          r.edgeThicknessMm !== "2"
            ? {
                finishType: r.finishType,
                glassPattern: r.glassPattern,
                slatPattern: r.slatPattern,
                columnFlower: r.columnFlower,
                crownPlinth: r.crownPlinth,
                stripedPattern: r.stripedPattern,
                packaging: r.packaging,
                ...(kindMeta.supportsHandle && r.handleType !== "none"
                  ? { handleType: r.handleType }
                  : {}),
                ...(r.doubleSidedFinish !== "none"
                  ? { doubleSidedFinish: r.doubleSidedFinish }
                  : {}),
                ...(hasBackGroove ? { backGroove: r.backGroove } : {}),
                ...(hasShelfPins ? { shelfPins: r.shelfPins } : {}),
                ...(hasCornerRadius ? { cornerRadiusMm: String(parsedCornerRadius) } : {}),
                ...(r.edgeThicknessMm !== "2" ? { edgeThicknessMm: r.edgeThicknessMm } : {}),
                ...(r.grainDirection !== "auto" ? { grainDirection: r.grainDirection } : {}),
              }
            : undefined;

        const hasExplicitDesignCode = Boolean(r.designCode.trim());
        const isExternalCadSnapshot =
          existing?.designSnapshot?.source?.kind === "GEOMETRY_FILE" ||
          existing?.designSnapshot?.source?.kind === "FABRICATION_FILE";
        const shouldAttachBuiltDesign =
          (!existing || designChanged || hasActiveOption || hasCornerRadius || (!isExternalCadSnapshot && dimsChanged)) &&
          (hasExplicitDesignCode ||
            hasActiveOption ||
            hasCornerRadius ||
            r.itemKind === "DOOR_CNC" ||
            r.itemKind === "DOOR_GLASS" ||
            r.itemKind === "COLUMN" ||
            r.itemKind === "CROWN_PLINTH" ||
            r.itemKind === "FLUTED_PANEL");
        const builtDesign = shouldAttachBuiltDesign
          ? buildQuickRowPreviewBuild({
              name: r.name.trim() || `قطعه ${idx + 1}`,
              widthMm: parsedWidth,
              heightMm: parsedHeight,
              thicknessMm: parsedThickness || mat?.thickness || 16,
              itemKind: r.itemKind,
              designCode: r.designCode,
              hingeSide: effectiveHingeSide,
              steelStrip: effectiveSteel,
              liner: effectiveLiner,
              materialColorHex: mat?.color ?? "#f8fafc",
              materialId: r.material,
              controlState: rowCtrl,
            })
          : undefined;

        const effectiveRal =
          r.colorMode !== "UNASSIGNED" && r.ralCode
            ? {
                ralCode: r.ralCode,
                ralNameFa: r.ralNameFa || undefined,
                colorHex: r.colorHex || undefined,
                colorAssignMode: r.colorMode,
              }
            : {
                ralCode: undefined,
                ralNameFa: undefined,
                colorHex: undefined,
                colorAssignMode: "UNASSIGNED" as ColorAssignmentMode,
              };

        const rowMeta = {
          itemKind: r.itemKind,
          ...(resolvedDesign ? { doorModelCode: resolvedDesign.code } : {}),
          ralCode: effectiveRal.ralCode ?? "",
          ralNameFa: effectiveRal.ralNameFa ?? "",
          colorHex: effectiveRal.colorHex,
          colorAssignMode: effectiveRal.colorAssignMode,
          hingeSide: effectiveHingeSide,
          hingeCount: effectiveHingeCount,
          hasHingeHoles,
          steelStrip: effectiveSteel,
          liner: effectiveLiner,
          miter: r.miter,
          pvcCode: r.pvcCode,
          ...(effectiveOversizeMm !== undefined
            ? { cncOversizeMm: effectiveOversizeMm }
            : oversizeChanged
              ? { cncOversizeMm: 0 }
              : {}),
          ...(doorControlSpecs ? { doorControlSpecs } : {}),
        };

        const canUseBuiltDesign = Boolean(
          builtDesign &&
            builtDesign.parts[0] &&
            (!isExternalCadSnapshot || designChanged),
        );
        const builtPart = canUseBuiltDesign ? builtDesign!.parts[0] : undefined;
        const shouldSyncExistingSnapshot = Boolean(
          existing?.designSnapshot &&
            (designChanged ||
              hingeChanged ||
              kindChanged ||
              oversizeChanged ||
              hasActiveOption ||
              hasExtraSpecs ||
              r.colorMode !== "UNASSIGNED" ||
              Boolean(existing.ralCode) ||
              Boolean(existing.doorControlSpecs)),
        );
        const syncedSnapshot =
          builtDesign && builtPart
            ? applyDoorMetadataToSnapshot(
                partSnapshot(builtDesign, builtPart, existing?.designInstanceId),
                rowMeta,
              )
            : existing?.designSnapshot
              ? shouldSyncExistingSnapshot
                ? applyDoorMetadataToSnapshot(existing.designSnapshot, rowMeta)
                : existing.designSnapshot
              : undefined;

        const merged: RawPartItem = {
          ...(existing ?? {}),
          id: r.id || `row-${idx + 1}`,
          name: r.name.trim() || `قطعه ${idx + 1}`,
          width: parsedWidth,
          height: parsedHeight,
          length: parsedHeight,
          count: parsedCount,
          quantity: parsedCount,
          thickness: parsedThickness || mat?.thickness || 16,
          material: resolvedMaterialName,
          materialId: resolvedMaterialId,
          ...(resolvedRawMaterial !== undefined ? { rawMaterial: resolvedRawMaterial } : {}),
          ...(resolvedGrain !== undefined ? { grain: resolvedGrain } : {}),
          pvcCode: r.pvcCode,
          edges,
          edgeThickness: effectiveEdgeMm,
          ...(effectiveOversizeMm !== undefined ? { cncOversizeMm: effectiveOversizeMm } : {}),
          ...(r.pressOversizePerSideMm !== undefined ? { pressOversizePerSideMm: r.pressOversizePerSideMm } : {}),
          ...(r.cncTrimOversizePerSideMm !== undefined ? { cncTrimOversizePerSideMm: r.cncTrimOversizePerSideMm } : {}),
          ...(hasBackGroove ? { hasBackGroove: true } : { ...(existing?.hasBackGroove ? { hasBackGroove: false } : {}) }),
          miter: r.miter,
          hasMiter45,
          liner: effectiveLiner,
          hasLedGroove,
          steelStrip: effectiveSteel,
          allowRotation: effectiveAllowRotation,
          notes: r.notes,
          isCnc,
          isDoor,
          itemKind: r.itemKind,
          ...(hasHingeHoles ||
          (existing && !hingeChanged && existing.hasHingeHoles && effectiveHingeSide !== "none")
            ? {
                hasHingeHoles: true,
                hingeSide: effectiveHingeSide,
                hingeCount: effectiveHingeCount,
              }
            : {
                hasHingeHoles: false,
                hingeSide: effectiveHingeSide,
                hingeCount: 0,
              }),
          ...(resolvedDesign ? { doorModelCode: resolvedDesign.code } : {}),
          ...(r.colorMode !== "UNASSIGNED" && r.ralCode
            ? {
                ralCode: r.ralCode,
                ralNameFa: r.ralNameFa || undefined,
                colorHex: r.colorHex || undefined,
                colorAssignMode: r.colorMode,
              }
            : {
                ralCode: undefined,
                ralNameFa: undefined,
                colorHex: undefined,
                colorAssignMode: undefined,
              }),
          ...(doorControlSpecs ? { doorControlSpecs } : {}),
          ...(canUseBuiltDesign && builtDesign && builtPart
            ? {
                design: builtDesign,
                designPartKey: builtPart.key,
              }
            : {}),
          ...(syncedSnapshot ? { designSnapshot: syncedSnapshot } : {}),
        };

        // QuickEntryGrid همیشه ابعاد نهایی (finished) را در width/height/length برمی‌گرداند؛
        // بنابراین cutLength/cutWidth/edgeDeducted قبلی باید پاک شوند تا applyEdgeDeduction دوباره به‌درستی کسر را انجام دهد.
        if (merged.finishedWidth !== undefined || existing?.edgeDeducted) {
          merged.finishedWidth = parsedWidth;
        }
        if (merged.finishedHeight !== undefined || existing?.edgeDeducted) {
          merged.finishedHeight = parsedHeight;
        }
        delete merged.cutLength;
        delete merged.cutWidth;
        delete (merged as RawPartItem & { edgeDeducted?: boolean }).edgeDeducted;

        if (effectiveOversizeMm === undefined) {
          delete merged.cncOversizeMm;
        }
        if (!resolvedDesign) {
          delete merged.doorModelCode;
        }

        if (!existing || pvcChanged || pvcEdgesChanged || edgeThicknessChanged) {
          delete merged.edgeThicknessBySide;
        }

        if (materialChanged) {
          delete (merged as RawPartItem & { materialProductId?: string }).materialProductId;
          delete (merged as RawPartItem & { materialProductName?: string }).materialProductName;
        }

        return merged;
      });
      return parts.some(part => calculateWebDimensions(part).status === "BLOCKED") ? undefined : parts;
    },
    [initialPartsById],
  );

  const readParts = React.useCallback(() => {
    const validRows = rows.filter(isRowPopulated);
    const invalid = validRows.find((r) => {
      const w = toMmFromUnit(parseGridNumber(r.width), unit);
      const h = toMmFromUnit(parseGridNumber(r.height), unit);
      const t = parseGridNumber(r.thickness);
      const c = parseGridNumber(r.count);
      return (
        ![w, h, t].every((n) => Number.isFinite(n) && n > 0) ||
        !Number.isSafeInteger(c) ||
        c < 1
      );
    });
    if (invalid) {
      toast.error(`طول، عرض، ضخامت و تعداد «${invalid.name}» را بررسی کنید.`);
      return;
    }

    if (validRows.length === 0) {
      toast.error("حداقل یک قطعه با طول و عرض معتبر وارد کنید.");
      return;
    }

    return convertRows(rows, unit);
  }, [rows, unit, convertRows]);

  React.useImperativeHandle(readPartsRef, () => readParts, [readParts]);

  React.useImperativeHandle(
    readDraftSnapshotRef,
    () => () => ({
      unit: unitRef.current,
      rows: rowsRef.current.map(cloneQuickEntryRow),
      activeRowIdx: activeRowIdxRef.current,
    }),
    [],
  );

  const didSnapshotMountRef = React.useRef(false);
  React.useEffect(() => {
    if (!didSnapshotMountRef.current) {
      didSnapshotMountRef.current = true;
      return;
    }
    if (suppressNextSnapshotEmitRef.current) {
      suppressNextSnapshotEmitRef.current = false;
      return;
    }
    if (!onDraftSnapshotChangeRef.current) return;

    const emitSnapshot = () => {
      onDraftSnapshotChangeRef.current?.({
        unit: unitRef.current,
        rows: rowsRef.current.map(cloneQuickEntryRow),
        activeRowIdx: activeRowIdxRef.current,
      });
    };

    pendingSnapshotChangeRef.current = emitSnapshot;
    const timer = window.setTimeout(() => {
      pendingSnapshotChangeRef.current = null;
      emitSnapshot();
    }, 150);

    return () => {
      window.clearTimeout(timer);
    };
  }, [rows, unit, activeRowIdx]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const flushSnapshot = () => {
      const pending = pendingSnapshotChangeRef.current;
      if (pending) {
        pendingSnapshotChangeRef.current = null;
        pending();
      }
    };
    window.addEventListener("pagehide", flushSnapshot);
    window.addEventListener("beforeunload", flushSnapshot);
    return () => {
      window.removeEventListener("pagehide", flushSnapshot);
      window.removeEventListener("beforeunload", flushSnapshot);
      flushSnapshot();
    };
  }, []);

  const didMountRef = React.useRef(false);
  React.useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (suppressNextEmitRef.current) {
      suppressNextEmitRef.current = false;
      return;
    }
    if (!onRowsChangeRef.current) return;

    const validRows = rows.filter(isRowPopulated);
    let emitFn: (() => void) | null = null;
    if (validRows.length === 0) {
      emitFn = () => {
        lastSelfEmittedSigRef.current = "";
        onRowsChangeRef.current?.([]);
      };
    } else {
      const converted = convertRows(rows, unit);
      if (converted) {
        emitFn = () => {
          lastSelfEmittedSigRef.current = getInitialPartsIdsSignature(converted);
          onRowsChangeRef.current?.(converted);
        };
      }
    }

    pendingRowsChangeRef.current = emitFn;
    if (!emitFn) return;

    const timer = window.setTimeout(() => {
      pendingRowsChangeRef.current = null;
      emitFn();
    }, 300);

    return () => {
      window.clearTimeout(timer);
    };
  }, [rows, unit, convertRows]);

  React.useEffect(() => {
    return () => {
      const pending = pendingRowsChangeRef.current;
      if (pending) {
        pendingRowsChangeRef.current = null;
        pending();
      }
    };
  }, []);

  const handleSendToNesting = () => {
    const parts = readParts();
    if (parts) {
      pendingRowsChangeRef.current = null;
      onDirectNesting(parts);
    }
  };

  const safeActiveIdx = Math.max(0, Math.min(activeRowIdx, rows.length - 1));
  const activeRow = rows[safeActiveIdx] ?? rows[0];
  const activeMat = MATERIAL_OPTIONS.find((m) => m.id === activeRow.material);
  const activeWidthMm = toMmFromUnit(parseGridNumber(activeRow.width), unit);
  const activeHeightMm = toMmFromUnit(parseGridNumber(activeRow.height), unit);
  const activeThicknessMm = parseGridNumber(activeRow.thickness) || activeMat?.thickness || 18;
  const activeCountNum = parseGridNumber(activeRow.count) || 1;

  const activeControlState = rowToControlState(activeRow);
  const sourcePart = activeRow.id ? initialPartsById.get(activeRow.id) : undefined;
  const keepSideThickness = sourcePart?.edges && activeRow.pvcCode === activeRow.initialPvcCode &&
    activeRow.edgeThicknessMm === activeRow.initialEdgeThicknessMm &&
    (["top", "bottom", "left", "right"] as const).every(side =>
      Boolean(activeRow.pvcEdges[side]) === Boolean(sourcePart.edges?.[side]));

  const datalistId = React.useId();
  const ralDatalistId = React.useId();

  const [showShortcutHelp, setShowShortcutHelp] = React.useState(false);

  const openOptionsRow =
    openOptionsRowIdx !== null && openOptionsRowIdx >= 0 && openOptionsRowIdx < rows.length
      ? rows[openOptionsRowIdx]
      : null;

  return (
    <div className="relative space-y-3 text-foreground font-sans" dir="rtl">
      {/* هدر باریک جدول */}
      <div
        data-testid="quick-entry-control-panel"
        className="rounded-[12px] border border-[var(--separator)] bg-card px-3 py-1.5 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-foreground">ورود سریع</span>
          <span className="text-[11px] text-muted-foreground hidden sm:inline">
            (درب، ستون، تاج، پاخور، بدنه، طبقه و...)
          </span>
          <button
            type="button"
            aria-label="راهنمای کلیدهای میانبر"
            aria-expanded={showShortcutHelp}
            onClick={() => setShowShortcutHelp((v) => !v)}
            title="کلیدهای میانبر"
            className={cn(
              "inline-flex size-6 items-center justify-center rounded-[6px] text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors",
              showShortcutHelp && "bg-muted text-foreground",
            )}
          >
            <HelpCircle className="size-3.5" />
          </button>
        </div>

        {/* واحد ورود ابعاد + دکمه چیدمان ورق */}
        <div className="ms-auto flex items-center gap-1.5">
          <div
            role="group"
            aria-label="واحد ورود ابعاد"
            className="inline-flex items-center rounded-[8px] border border-[var(--separator)] bg-muted/70 p-0.5 text-[11px] font-medium"
          >
            <button
              type="button"
              aria-label="میلی‌متر (mm)"
              aria-pressed={unit === "mm"}
              onClick={() => handleSwitchUnit("mm")}
              className={cn(
                "px-2 py-0.5 rounded-[6px] transition-colors font-mono",
                unit === "mm"
                  ? "bg-card text-foreground font-semibold shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              mm
            </button>
            <button
              type="button"
              aria-label="سانتی‌متر (cm)"
              aria-pressed={unit === "cm"}
              onClick={() => handleSwitchUnit("cm")}
              className={cn(
                "px-2 py-0.5 rounded-[6px] transition-colors font-mono",
                unit === "cm"
                  ? "bg-card text-foreground font-semibold shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              cm
            </button>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={handleSendToNesting}
            className="h-7 rounded-[8px] px-2.5 text-[11px] font-semibold gap-1"
          >
            <Scissors className="size-3" />
            <span>چیدمان ({toFa(totalPieces)})</span>
          </Button>
        </div>
      </div>

      {showShortcutHelp && (
        <div className="rounded-[10px] border border-[var(--separator)] bg-muted/40 px-3 py-1.5 text-[11px] text-muted-foreground flex flex-wrap items-center gap-3">
          <span><kbd className="font-mono">Enter</kbd> خانه بعد</span>
          <span><kbd className="font-mono">F2</kbd> آپشن‌های ردیف (۱ تا ۹)</span>
          <span><kbd className="font-mono">Ctrl+Enter</kbd> تأیید و ردیف بعد</span>
          <span><kbd className="font-mono">Ctrl+D</kbd> کپی ردیف</span>
        </div>
      )}

      {/* پیشنهاد هوشمند تغییر واحد هنگام تایپ اعشار کوچک */}
      {looksLikeCentimeters && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs">
          <span className="font-bold text-amber-900 dark:text-amber-200">
            ابعاد واردشده شبیه سانتی‌متر است. واحد جدول روی سانتی‌متر (cm) تنظیم شود؟
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setUnit("cm")}
            className="h-7 rounded-lg text-xs font-bold border-amber-500/50 bg-background"
          >
            تغییر به سانتی‌متر (cm)
          </Button>
        </div>
      )}

      {/* فهرست پیشنهادی کدهای طرح و رنگ */}
      <datalist id={datalistId}>
        {QUICK_DOOR_STYLE_OPTIONS.map((opt) => (
          <option key={opt.code} value={opt.code}>
            {opt.titleFa}
          </option>
        ))}
      </datalist>
      <datalist id={ralDatalistId}>
        {ALL_STANDARD_COLORS.map((c) => (
          <option key={c.ralCode} value={c.ralCode}>
            {c.nameFa}
          </option>
        ))}
      </datalist>

      {/* جدول تمام‌عرض و تک‌خطی */}
      <div className="overflow-x-auto rounded-[12px] border border-[var(--separator)] bg-card">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-muted/35 text-muted-foreground border-b border-[var(--separator)] text-[11px]">
              <th className="p-2 text-right font-medium w-28">نوع قطعه</th>
              <th className="p-2 text-center font-medium w-11">ردیف</th>
              <th className="p-2 text-center font-medium w-20">عرض ({unit})</th>
              <th className="p-2 text-center font-medium w-20">ارتفاع ({unit})</th>
              <th className="p-2 text-center font-medium w-14">تعداد</th>
              <th className="p-2 text-right font-medium min-w-[168px]">نوع ورق</th>
              <th className="p-2 text-right font-medium min-w-[118px]">کد طرح</th>
              <th className="p-2 text-center font-medium w-28">رنگ (RAL)</th>
              <th className="p-2 text-center font-medium w-24">نوار PVC</th>
              <th className="p-2 text-center font-medium w-22">گازور</th>
              <th className="p-2 text-center font-medium w-24">دستگیره</th>
              <th className="p-2 text-right font-medium min-w-[132px]">آپشن‌ها</th>
              <th className="p-2 text-right font-medium min-w-[105px]">توضیحات</th>
              <th className="p-2 text-center font-medium w-24">نمای کلی</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--separator)]">
            {rows.map((row, idx) => {
              const isActive = idx === safeActiveIdx;
              const rowW = toMmFromUnit(parseGridNumber(row.width), unit);
              const rowH = toMmFromUnit(parseGridNumber(row.height), unit);
              const rowT = parseGridNumber(row.thickness) || 18;
              const rowMat = MATERIAL_OPTIONS.find((m) => m.id === row.material);
              const rowCtrl = rowToControlState(row);
              const rowBuild = buildQuickRowPreviewBuild({
                name: row.name,
                widthMm: rowW,
                heightMm: rowH,
                thicknessMm: rowT,
                itemKind: row.itemKind,
                designCode: row.designCode,
                hingeSide: row.hingeSide,
                steelStrip: row.steelStrip,
                liner: row.liner,
                materialColorHex: rowMat?.color ?? "#efe2cc",
                materialId: row.material,
                controlState: rowCtrl,
              });
              const rowOptionChips = getActiveRowOptionChips(rowCtrl, true);
              const rowKindMeta = getQuickItemKindMeta(row.itemKind);
              const rowCanHinge = rowKindMeta.supportsHinge;
              const rowCanHandle = rowKindMeta.supportsHandle;
              const rowExtraSpecCount =
                (row.doubleSidedFinish !== "none" ? 1 : 0) +
                (row.backGroove !== "none" ? 1 : 0) +
                (row.shelfPins !== "none" ? 1 : 0) +
                (Number(row.cornerRadiusMm) > 0 ? 1 : 0) +
                (Number(row.cncOversizeMm) > 0 ? 1 : 0) +
                (row.miter !== "none" ? 1 : 0);
              const totalActiveBadges = rowOptionChips.length + rowExtraSpecCount;
              const isCustomLegacyKind = !QUICK_ITEM_KIND_OPTIONS.some(
                (k) => k.id === row.itemKind,
              );

              return (
                <tr
                  key={row.id}
                  onFocus={() => setActiveRowIdx(idx)}
                  onClick={() => setActiveRowIdx(idx)}
                  data-active-row={isActive ? "true" : undefined}
                  className={cn(
                    "transition-colors",
                    isActive ? "bg-primary/5" : "hover:bg-muted/30",
                  )}
                >
                  {/* ۱. نوع قطعه — col 0 */}
                  <td className="p-1.5">
                    <select
                      ref={setRef(idx, 0) as any}
                      aria-label={`نوع کنترل ردیف ${idx + 1}`}
                      value={row.itemKind}
                      onChange={(e) => updateRow(idx, "itemKind", e.target.value)}
                      onKeyDown={(e) => handleKeyDown(e, idx, 0)}
                      className="h-7 w-full text-[11px] rounded-[8px] border border-input bg-background px-1.5 font-bold"
                    >
                      {QUICK_ITEM_KIND_GROUPS.map((group) => (
                        <optgroup key={group} label={group}>
                          {QUICK_ITEM_KIND_OPTIONS.filter((k) => k.group === group).map((k) => (
                            <option key={k.id} value={k.id}>
                              {k.shortLabel}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                      {isCustomLegacyKind && (
                        <option value={row.itemKind}>{row.itemKind}</option>
                      )}
                    </select>
                  </td>

                  {/* ۲. ردیف */}
                  <td className="p-1.5 text-center font-mono">
                    <div className="inline-flex items-center justify-center gap-1">
                      <span
                        className={cn(
                          "text-[11px] tabular-nums",
                          isActive
                            ? "font-bold text-primary"
                            : "font-medium text-muted-foreground",
                        )}
                      >
                        {toFa(idx + 1)}
                      </span>
                      {row.confirmed && (
                        <CheckCircle2
                          className="size-3.5 text-emerald-600"
                          aria-label={`ردیف ${idx + 1} تأیید شده`}
                        />
                      )}
                    </div>
                  </td>

                  {/* ۳. عرض — col 1 */}
                  <td className="p-1.5">
                    <Input
                      ref={setRef(idx, 1) as any}
                      aria-label={`عرض (${unit}) ردیف ${idx + 1}`}
                      value={row.width}
                      onChange={(e) => updateRow(idx, "width", e.target.value)}
                      onKeyDown={(e) => handleKeyDown(e, idx, 1)}
                      placeholder={unit === "cm" ? "59.6" : "عرض"}
                      className="h-7 w-[68px] mx-auto text-xs font-mono nums-en text-center font-bold"
                      dir="ltr"
                    />
                  </td>

                  {/* ۴. ارتفاع / طول — col 2 */}
                  <td className="p-1.5">
                    <Input
                      ref={setRef(idx, 2) as any}
                      aria-label={`طول (${unit}) ردیف ${idx + 1}`}
                      value={row.height}
                      onChange={(e) => updateRow(idx, "height", e.target.value)}
                      onKeyDown={(e) => handleKeyDown(e, idx, 2)}
                      placeholder={unit === "cm" ? "60.4" : "ارتفاع"}
                      className="h-7 w-[68px] mx-auto text-xs font-mono nums-en text-center font-bold"
                      dir="ltr"
                    />
                  </td>

                  {/* ۵. تعداد — col 3 */}
                  <td className="p-1.5">
                    <Input
                      ref={setRef(idx, 3) as any}
                      type="text"
                      inputMode="numeric"
                      aria-label={`تعداد ردیف ${idx + 1}`}
                      value={row.count}
                      onChange={(e) => updateRow(idx, "count", e.target.value)}
                      onKeyDown={(e) => handleKeyDown(e, idx, 3)}
                      className="h-7 w-[50px] mx-auto text-xs font-mono nums-en text-center font-black text-primary"
                      dir="ltr"
                    />
                  </td>

                  {/* ۶. نوع ورق + ضخامت در یک خط — col 4 & col 5 */}
                  <td className="p-1.5">
                    <div className="flex items-center gap-1">
                      <select
                        ref={setRef(idx, 4) as any}
                        aria-label={`جنس و متریال ردیف ${idx + 1}`}
                        value={row.material}
                        onChange={(e) => {
                          const matId = e.target.value;
                          const mat = MATERIAL_OPTIONS.find((m) => m.id === matId);
                          setRows((prev) =>
                            prev.map((r, rIdx) => {
                              if (rIdx !== idx) return r;
                              const nextThickness = mat ? String(mat.thickness) : r.thickness;
                              const nextAllowRotation =
                                r.grainDirection === "auto"
                                  ? isGrainedWoodMaterial(matId)
                                    ? false
                                    : isGrainedWoodMaterial(r.material)
                                      ? true
                                      : r.allowRotation
                                  : r.allowRotation;
                              return {
                                ...r,
                                material: matId,
                                thickness: nextThickness,
                                allowRotation: nextAllowRotation,
                              };
                            }),
                          );
                        }}
                        onKeyDown={(e) => handleKeyDown(e, idx, 4)}
                        className="h-7 flex-1 min-w-[110px] text-[11px] rounded-[8px] border border-input bg-background px-1.5 font-medium"
                      >
                        {!MATERIAL_OPTIONS.some((m) => m.id === row.material) && row.material && (
                          <option value={row.material}>{row.material}</option>
                        )}
                        {MATERIAL_OPTIONS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                      <Input
                        ref={setRef(idx, 5) as any}
                        type="text"
                        inputMode="decimal"
                        aria-label={`ضخامت (mm) ردیف ${idx + 1}`}
                        value={row.thickness}
                        onChange={(e) => updateRow(idx, "thickness", e.target.value)}
                        onKeyDown={(e) => handleKeyDown(e, idx, 5)}
                        placeholder="18"
                        className="h-7 w-[44px] text-[11px] font-mono nums-en text-center font-bold shrink-0"
                        dir="ltr"
                      />
                    </div>
                  </td>

                  {/* ۷. کد طرح در یک خط — col 6 */}
                  <td className="p-1.5">
                    <div className="flex items-center gap-1">
                      <Input
                        ref={setRef(idx, 6) as any}
                        aria-label={`کد طرح ردیف ${idx + 1}`}
                        list={datalistId}
                        disabled={!rowKindMeta.supportsDesignCode}
                        value={rowKindMeta.supportsDesignCode ? row.designCode : ""}
                        onChange={(e) => updateRow(idx, "designCode", e.target.value)}
                        onKeyDown={(e) => handleKeyDown(e, idx, 6)}
                        placeholder={rowKindMeta.supportsDesignCode ? "DN 2030" : "—"}
                        className={cn(
                          "h-7 w-[88px] text-[11px] font-mono nums-en",
                          !rowKindMeta.supportsDesignCode && "opacity-50 cursor-not-allowed bg-muted/50",
                        )}
                        dir="ltr"
                      />
                      <button
                        type="button"
                        disabled={!rowKindMeta.supportsDesignCode}
                        onClick={(e) => {
                          e.stopPropagation();
                          setCatalogTarget(idx);
                        }}
                        title="انتخاب کد طرح از کاتالوگ پلاس‌چوب"
                        className={cn(
                          "h-7 px-1.5 rounded-[8px] border border-input bg-background text-muted-foreground shrink-0",
                          rowKindMeta.supportsDesignCode
                            ? "hover:bg-muted"
                            : "opacity-40 cursor-not-allowed",
                        )}
                      >
                        <Eye className="size-3.5" />
                      </button>
                    </div>
                  </td>

                  {/* ۸. رنگ (RAL / NCS / NOVA) یکتا برای هر ردیف — col 7 */}
                  <td className="p-1.5">
                    <div className="inline-flex items-center gap-1 rounded-[8px] border border-input bg-background px-1.5 h-7 w-full">
                      <button
                        type="button"
                        data-testid={`row-color-trigger-${idx + 1}`}
                        aria-label={`پالت رنگ ردیف ${idx + 1}`}
                        aria-expanded={openColorRowIdx === idx}
                        title={row.ralNameFa ? `${row.ralNameFa} — باز کردن پالت رنگ` : "باز کردن پالت رنگ (RAL / NCS / NOVA)"}
                        onClick={() => {
                          setActiveRowIdx(idx);
                          setOpenColorRowIdx((cur) => (cur === idx ? null : idx));
                        }}
                        className="inline-flex size-4 shrink-0 items-center justify-center rounded-full hover:ring-2 hover:ring-violet-500/40"
                      >
                        {row.colorHex ? (
                          <span
                            className="size-3 rounded-full border border-black/20"
                            style={{ backgroundColor: row.colorHex }}
                          />
                        ) : (
                          <span className="size-3 rounded-full border border-dashed border-muted-foreground/60" />
                        )}
                      </button>
                      <input
                        ref={setRef(idx, 7) as any}
                        type="text"
                        aria-label={`کد رنگ (RAL) ردیف ${idx + 1}`}
                        list={ralDatalistId}
                        value={row.ralCode}
                        onChange={(e) => updateRowRal(idx, e.target.value)}
                        onKeyDown={(e) => handleKeyDown(e, idx, 7)}
                        placeholder="RAL / NCS / NOVA"
                        className="w-[82px] bg-transparent text-[11px] font-mono nums-en outline-none"
                        dir="ltr"
                      />
                    </div>
                  </td>

                  {/* ۹. نوار PVC در یک نگاه — col 8 */}
                  <td className="p-1.5">
                    <select
                      ref={setRef(idx, 8) as any}
                      aria-label={`نوار PVC ردیف ${idx + 1}`}
                      value={row.pvcCode}
                      onChange={(e) => updateRow(idx, "pvcCode", e.target.value)}
                      onKeyDown={(e) => handleKeyDown(e, idx, 8)}
                      className={cn(
                        "w-full h-7 text-[11px] rounded-[8px] border px-1 font-bold text-center",
                        row.pvcCode && row.pvcCode !== "0"
                          ? "border-sky-500/50 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                          : "border-input bg-background text-muted-foreground",
                      )}
                    >
                      <option value="0">ندارد</option>
                      <option value="1t">۱ طول</option>
                      <option value="2t">۲ طول</option>
                      <option value="1a">۱ عرض</option>
                      <option value="2a">۲ عرض</option>
                      <option value="1t1a">۱ط+۱ع</option>
                      <option value="2t1a">۲ط+۱ع</option>
                      <option value="1t2a">۱ط+۲ع</option>
                      <option value="4">۴ طرف</option>
                    </select>
                  </td>

                  {/* ۱۰. گازور — col 9 */}
                  <td className="p-1.5">
                    <select
                      ref={setRef(idx, 9) as any}
                      aria-label={`گازور ردیف ${idx + 1}`}
                      value={rowCanHinge ? row.hingeSide : "none"}
                      disabled={!rowCanHinge}
                      onChange={(e) => updateRow(idx, "hingeSide", e.target.value)}
                      onKeyDown={(e) => handleKeyDown(e, idx, 9)}
                      className={cn(
                        "w-full h-7 text-[11px] rounded-[8px] border border-input bg-background px-1 font-bold text-center",
                        !rowCanHinge && "opacity-50 cursor-not-allowed bg-muted/50",
                      )}
                    >
                      <option value="none">ندارد</option>
                      <option value="right">راست</option>
                      <option value="left">چپ</option>
                      <option value="top">بالا</option>
                    </select>
                  </td>

                  {/* ۱۱. دستگیره در یک نگاه — col 10 */}
                  <td className="p-1.5">
                    <select
                      ref={setRef(idx, 10) as any}
                      aria-label={`دستگیره ردیف ${idx + 1}`}
                      value={rowCanHandle ? row.handleType : "none"}
                      disabled={!rowCanHandle}
                      onChange={(e) => updateRow(idx, "handleType", e.target.value)}
                      onKeyDown={(e) => handleKeyDown(e, idx, 10)}
                      className={cn(
                        "w-full h-7 text-[10.5px] rounded-[8px] border border-input bg-background px-1 font-bold text-center",
                        !rowCanHandle && "opacity-50 cursor-not-allowed bg-muted/50",
                      )}
                    >
                      {HANDLE_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.shortLabel}
                        </option>
                      ))}
                    </select>
                  </td>

                  {/* ۱۲. آپشن‌های یکتای ردیف (کیبوردی + F2) — col 11 */}
                  <td className="p-1.5">
                    <button
                      ref={setRef(idx, 11) as any}
                      type="button"
                      data-testid={`row-options-trigger-${idx + 1}`}
                      aria-label={`آپشن‌های ردیف ${idx + 1}`}
                      aria-expanded={openOptionsRowIdx === idx}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (openOptionsRowIdx === idx) {
                          setOpenOptionsRowIdx(null);
                        } else {
                          openRowOptions(idx);
                        }
                      }}
                      onKeyDown={(e) => handleKeyDown(e, idx, 11)}
                      className={cn(
                        "h-7 w-full max-w-[180px] rounded-[8px] border px-2 text-[10.5px] font-bold inline-flex items-center justify-between gap-1 transition-colors",
                        openOptionsRowIdx === idx || totalActiveBadges > 0
                          ? "border-primary/50 bg-primary/10 text-primary"
                          : "border-input bg-background text-muted-foreground hover:text-foreground hover:bg-muted/40",
                      )}
                    >
                      <span className="inline-flex items-center gap-1 truncate">
                        <SlidersHorizontal className="size-3 shrink-0" />
                        {rowOptionChips.length > 0 ? (
                          <span className="truncate">
                            {rowOptionChips.map((c) => c.label).join(" · ")}
                          </span>
                        ) : rowExtraSpecCount > 0 ? (
                          <span>تنظیمات تخصصی</span>
                        ) : (
                          <span>+ آپشن</span>
                        )}
                      </span>
                      {totalActiveBadges > 0 && (
                        <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary text-[9.5px] text-primary-foreground font-mono shrink-0">
                          {toFa(totalActiveBadges)}
                        </span>
                      )}
                    </button>
                  </td>

                  {/* ۱۳. توضیحات تک‌خطی — col 12 */}
                  <td className="p-1.5">
                    <Input
                      ref={setRef(idx, 12) as any}
                      aria-label={`توضیحات ردیف ${idx + 1}`}
                      value={row.notes}
                      onChange={(e) => updateRow(idx, "notes", e.target.value)}
                      onKeyDown={(e) => handleKeyDown(e, idx, 12)}
                      placeholder="توضیحات..."
                      className="h-7 text-[11px]"
                    />
                  </td>

                  {/* ۱۴. نمای کلی + تکثیر/حذف در یک خط */}
                  <td className="p-1.5 text-center">
                    <div className="inline-flex items-center justify-center gap-1">
                      <InlineRowMiniSchematic
                        widthMm={Number.isFinite(rowW) ? rowW : 400}
                        heightMm={Number.isFinite(rowH) ? rowH : 716}
                        build={rowBuild}
                        hingeSide={row.hingeSide}
                        steelStrip={row.steelStrip}
                        liner={row.liner}
                        itemKind={row.itemKind}
                        pvcCode={row.pvcCode}
                        pvcEdges={row.pvcEdges}
                        miter={row.miter}
                        handleType={row.handleType}
                        backGroove={row.backGroove}
                        shelfPins={row.shelfPins}
                        cornerRadiusMm={Number(row.cornerRadiusMm || 0)}
                        grainDirection={row.grainDirection}
                        isActive={isActive}
                        onClick={() => setActiveRowIdx(idx)}
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateRowAt(idx);
                        }}
                        title="کپی ردیف (Ctrl+D)"
                        className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted"
                      >
                        <Copy className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteRow(idx);
                        }}
                        title="حذف ردیف"
                        className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* پنل جمع‌وجور انتخاب رنگ ردیف فعال (پیشنهادها + RAL / NCS / NOVA) */}
      {openColorRowIdx !== null && rows[openColorRowIdx] && (
        <div
          ref={colorPopoverRef}
          data-testid="row-color-popover"
          role="dialog"
          aria-label={`پالت رنگ ردیف ${openColorRowIdx + 1}`}
          className="rounded-[12px] border border-violet-500/40 bg-popover p-2.5 shadow-lg space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--separator)] pb-1.5">
            <div className="flex items-center gap-1.5 text-xs font-black">
              <Palette className="size-3.5 text-violet-600" />
              <span>انتخاب رنگ ردیف {toFa(openColorRowIdx + 1)}</span>
              {rows[openColorRowIdx].ralCode && (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                  <bdi dir="ltr">{rows[openColorRowIdx].ralCode}</bdi>
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {rows[openColorRowIdx].ralCode && (
                <button
                  type="button"
                  onClick={() => {
                    updateRowRal(openColorRowIdx, "");
                    setOpenColorRowIdx(null);
                  }}
                  className="rounded px-1.5 py-0.5 text-[10px] font-bold text-rose-700 hover:bg-rose-500/10"
                >
                  حذف کد
                </button>
              )}
              <button
                type="button"
                aria-label="بستن پالت رنگ ردیف"
                onClick={() => setOpenColorRowIdx(null)}
                className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] font-bold text-muted-foreground">پیشنهادها:</span>
            {getSuggestedCabinetColors().map((entry) => {
              const isSelected = rows[openColorRowIdx]?.ralCode === entry.ralCode;
              return (
                <button
                  key={entry.ralCode}
                  type="button"
                  aria-label={`پیشنهاد ${entry.ralCode}`}
                  onClick={() => {
                    updateRowRal(openColorRowIdx, entry.ralCode);
                    setOpenColorRowIdx(null);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-mono font-bold",
                    isSelected
                      ? "border-emerald-600 bg-emerald-500/15"
                      : "border-border bg-background hover:border-violet-500/60",
                  )}
                >
                  <span
                    className="size-3 rounded-full border border-black/20"
                    style={{ backgroundColor: entry.hex }}
                  />
                  <bdi dir="ltr">{entry.ralCode}</bdi>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-md border bg-background p-0.5">
              <button
                type="button"
                onClick={() => setColorSystemTab("ALL")}
                className={cn(
                  "rounded px-2 py-0.5 text-[10px] font-bold",
                  colorSystemTab === "ALL" ? "bg-violet-600 text-white" : "text-muted-foreground",
                )}
              >
                همه
              </button>
              {COLOR_SYSTEMS.map((sys) => (
                <button
                  key={sys.id}
                  type="button"
                  onClick={() => setColorSystemTab(sys.id)}
                  className={cn(
                    "rounded px-2 py-0.5 font-mono text-[10px] font-bold",
                    colorSystemTab === sys.id ? "bg-violet-600 text-white" : "text-muted-foreground",
                  )}
                >
                  {sys.shortLabel}
                </button>
              ))}
            </div>
            <Input
              type="search"
              aria-label="جست‌وجوی رنگ ردیف"
              value={colorQuery}
              onChange={(e) => setColorQuery(e.target.value)}
              placeholder="جست‌وجو: 7035، NCS 0502، F497..."
              className="h-7 flex-1 min-w-36 text-[11px]"
            />
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-8 gap-1 max-h-36 overflow-y-auto pe-1">
            {filterStandardColors({
              system: colorSystemTab,
              query: faToEn(colorQuery).trim(),
            }).map((entry) => {
              const isSelected = rows[openColorRowIdx]?.ralCode === entry.ralCode;
              return (
                <button
                  key={entry.ralCode}
                  type="button"
                  aria-label={`انتخاب رنگ ${entry.ralCode} ${entry.nameFa}`}
                  title={`${entry.ralCode} · ${entry.nameFa}`}
                  onClick={() => {
                    updateRowRal(openColorRowIdx, entry.ralCode);
                    setOpenColorRowIdx(null);
                  }}
                  className={cn(
                    "flex flex-col items-stretch rounded-md border p-0.5 bg-background",
                    isSelected
                      ? "border-emerald-600 ring-1 ring-emerald-500/40"
                      : "border-border hover:border-violet-500/60",
                  )}
                >
                  <span
                    className="flex h-5 w-full items-center justify-center rounded-[4px] border border-black/15"
                    style={{ backgroundColor: entry.hex }}
                  >
                    {isSelected && (
                      <Check
                        className={cn(
                          "size-3",
                          isLightHex(entry.hex) ? "text-slate-900" : "text-white",
                        )}
                      />
                    )}
                  </span>
                  <span className="mt-0.5 truncate text-center font-mono text-[9px] font-bold">
                    <bdi dir="ltr">{colorSystemTab === "ALL" ? entry.ralCode : entry.number}</bdi>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* پنل کیبوردی آپشن‌های یکتای ردیف فعال */}
      {openOptionsRow && openOptionsRowIdx !== null && (
        <div
          ref={optionsPopoverRef}
          data-testid="row-options-popover"
          role="dialog"
          aria-label={`آپشن‌های ردیف ${openOptionsRowIdx + 1}`}
          tabIndex={-1}
          onKeyDown={(e) => handleOptionsPopoverKeyDown(e, openOptionsRowIdx)}
          className="rounded-[14px] border border-primary/40 bg-popover p-3 shadow-lg outline-none space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--separator)] pb-2">
            <div className="flex items-center gap-2 text-xs font-black">
              <SlidersHorizontal className="size-3.5 text-primary" />
              <span>
                آپشن‌های ردیف {toFa(openOptionsRowIdx + 1)} ({openOptionsRow.name})
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
              <span>کلیدهای ۱ تا ۹: تغییر</span>
              <span>·</span>
              <span>۰/Backspace: پاک کردن</span>
              <span>·</span>
              <span>Enter: تأیید</span>
              <button
                type="button"
                aria-label="بستن پنل آپشن‌ها"
                onClick={() => setOpenOptionsRowIdx(null)}
                className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>

          {/* بخش تنظیمات تخصصی وابسته به نوع قطعه */}
          {(() => {
            const openKindMeta = getQuickItemKindMeta(openOptionsRow.itemKind);
            return (
              <>
                <div className="rounded-[10px] border border-[var(--separator)] bg-muted/25 p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-foreground">
                      تنظیمات تخصصی «{openKindMeta.label}»
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      پیشنهاد متناسب با این نوع قطعه
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                    {openKindMeta.supportsHandle && (
                      <label className="flex items-center justify-between gap-2 rounded-[8px] border border-input bg-background px-2 py-1">
                        <span className="font-bold truncate">دستگیره:</span>
                        <select
                          aria-label="دستگیره ردیف در آپشن‌ها"
                          value={openOptionsRow.handleType}
                          onChange={(e) => updateRow(openOptionsRowIdx, "handleType", e.target.value)}
                          className="h-6 rounded border border-input bg-background px-1 text-[10.5px] font-bold"
                        >
                          {HANDLE_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </label>
                    )}

                    {(openKindMeta.category === "door_facade" ||
                      openKindMeta.category === "decor" ||
                      openOptionsRow.itemKind === "SPECIAL_PART") && (
                      <label className="flex items-center justify-between gap-2 rounded-[8px] border border-input bg-background px-2 py-1">
                        <span className="font-bold truncate">نوع روکاری:</span>
                        <select
                          aria-label="نوع روکاری ردیف"
                          value={openOptionsRow.doubleSidedFinish}
                          onChange={(e) => updateRow(openOptionsRowIdx, "doubleSidedFinish", e.target.value)}
                          className="h-6 rounded border border-input bg-background px-1 text-[10.5px] font-bold"
                        >
                          {DOUBLE_SIDED_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </label>
                    )}

                    {openKindMeta.supportsBackGroove && (
                      <label className="flex items-center justify-between gap-2 rounded-[8px] border border-input bg-background px-2 py-1">
                        <span className="font-bold truncate">شیار فیبر پشت:</span>
                        <select
                          aria-label="شیار فیبر پشت ردیف"
                          value={openOptionsRow.backGroove}
                          onChange={(e) => updateRow(openOptionsRowIdx, "backGroove", e.target.value)}
                          className="h-6 rounded border border-input bg-background px-1 text-[10.5px] font-bold"
                        >
                          {BACK_GROOVE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </label>
                    )}

                    {openKindMeta.supportsShelfPins && (
                      <label className="flex items-center justify-between gap-2 rounded-[8px] border border-input bg-background px-2 py-1">
                        <span className="font-bold truncate">پین طبقه (۳۲):</span>
                        <select
                          aria-label="پین طبقه ردیف"
                          value={openOptionsRow.shelfPins}
                          onChange={(e) => updateRow(openOptionsRowIdx, "shelfPins", e.target.value)}
                          className="h-6 rounded border border-input bg-background px-1 text-[10.5px] font-bold"
                        >
                          {SHELF_PIN_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </label>
                    )}

                    {openOptionsRow.itemKind !== "BACK_PANEL" && (
                      <label className="flex items-center justify-between gap-2 rounded-[8px] border border-input bg-background px-2 py-1">
                        <span className="font-bold truncate">ضخامت نوار PVC:</span>
                        <select
                          aria-label="ضخامت نوار PVC ردیف"
                          value={openOptionsRow.edgeThicknessMm}
                          onChange={(e) => updateRow(openOptionsRowIdx, "edgeThicknessMm", e.target.value)}
                          className="h-6 rounded border border-input bg-background px-1 text-[10.5px] font-bold"
                        >
                          {EDGE_THICKNESS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </label>
                    )}

                    {openOptionsRow.itemKind !== "BACK_PANEL" && (
                      <label className="flex items-center justify-between gap-2 rounded-[8px] border border-input bg-background px-2 py-1">
                        <span className="font-bold truncate">فارسی‌بر ۴۵°:</span>
                        <select
                          aria-label="فارسی‌بر ردیف در آپشن‌ها"
                          value={openOptionsRow.miter}
                          onChange={(e) => updateRow(openOptionsRowIdx, "miter", e.target.value)}
                          className="h-6 rounded border border-input bg-background px-1 text-[10.5px] font-bold"
                        >
                          {MITER_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </label>
                    )}

                    {(openKindMeta.category !== "carcass" || openOptionsRow.itemKind === "SPECIAL_PART") && (
                      <label className="flex items-center justify-between gap-2 rounded-[8px] border border-input bg-background px-2 py-1">
                        <span className="font-bold truncate">گوشه‌گرد (R):</span>
                        <select
                          aria-label="گوشه‌گرد ردیف"
                          value={openOptionsRow.cornerRadiusMm}
                          onChange={(e) => updateRow(openOptionsRowIdx, "cornerRadiusMm", e.target.value)}
                          className="h-6 rounded border border-input bg-background px-1 text-[10.5px] font-bold"
                        >
                          {CORNER_RADIUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </label>
                    )}

                    {(openKindMeta.category === "door_facade" ||
                      openKindMeta.category === "decor" ||
                      openOptionsRow.itemKind === "SPECIAL_PART") && (
                      <label className="flex items-center justify-between gap-2 rounded-[8px] border border-input bg-background px-2 py-1">
                        <span className="font-bold truncate">اضافه برش CNC:</span>
                        <select
                          aria-label="اضافه برش CNC ردیف"
                          value={openOptionsRow.cncOversizeMm}
                          onChange={(e) => updateRow(openOptionsRowIdx, "cncOversizeMm", e.target.value)}
                          className="h-6 rounded border border-input bg-background px-1 text-[10.5px] font-bold"
                        >
                          {CNC_OVERSIZE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </label>
                    )}

                    <label className="flex items-center justify-between gap-2 rounded-[8px] border border-input bg-background px-2 py-1">
                      <span className="font-bold truncate">جهت رگه:</span>
                      <select
                        aria-label="جهت رگه ردیف"
                        value={openOptionsRow.grainDirection}
                        onChange={(e) => updateRow(openOptionsRowIdx, "grainDirection", e.target.value)}
                        className="h-6 rounded border border-input bg-background px-1 text-[10.5px] font-bold"
                      >
                        {GRAIN_DIRECTION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {ROW_OPTION_DEFS.map((def, optIdx) => {
                    const currentVal = String(openOptionsRow[def.key] ?? def.defaultValue);
                    const isHighlighted = highlightedOptionIdx === optIdx;
                    const isModified = currentVal !== def.defaultValue;
                    const isRecommended = openKindMeta.recommendedOptionKeys.includes(def.key);
                    return (
                      <div
                        key={def.key}
                        onMouseEnter={() => setHighlightedOptionIdx(optIdx)}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-[10px] border px-2 py-1.5 transition-colors",
                          isHighlighted
                            ? "border-primary bg-primary/10"
                            : isModified
                              ? "border-primary/40 bg-primary/5"
                              : "border-input bg-background",
                        )}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <kbd className="inline-flex size-5 items-center justify-center rounded border border-input bg-muted text-[10px] font-mono font-bold nums-en shrink-0">
                            {def.shortcutDigit}
                          </kbd>
                          <span className="text-[11px] font-bold truncate">{def.label}</span>
                          {isRecommended && (
                            <span className="rounded bg-primary/10 px-1 text-[9px] font-semibold text-primary shrink-0">
                              پیشنهادی
                            </span>
                          )}
                        </div>
                        <select
                          aria-label={def.ariaLabel}
                          value={currentVal}
                          onFocus={() => setHighlightedOptionIdx(optIdx)}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setRows((prev) =>
                              prev.map((row, idx) =>
                                idx === openOptionsRowIdx
                                  ? { ...row, [def.key as QuickRowOptionKey]: nextVal }
                                  : row,
                              ),
                            );
                          }}
                          className={cn(
                            "h-6 rounded-[6px] border px-1.5 text-[10.5px] font-bold",
                            isModified
                              ? "border-primary/50 bg-background text-primary"
                              : "border-input bg-background text-muted-foreground",
                          )}
                        >
                          {def.options.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </>
            );
          })()}

          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => resetAllRowOptions(openOptionsRowIdx)}
              className="h-7 rounded-[8px] px-2 text-[11px] text-muted-foreground hover:text-destructive"
            >
              پاک کردن آپشن‌ها
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                const targetRow = openOptionsRowIdx;
                setOpenOptionsRowIdx(null);
                window.requestAnimationFrame(() => {
                  inputsRef.current[`${targetRow}-12`]?.focus();
                });
              }}
              className="h-7 rounded-[8px] px-3 text-[11px] font-bold"
            >
              تأیید و بستن (Enter)
            </Button>
          </div>
        </div>
      )}

      {/* فوتر جمع‌وجور جدول */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => addRow(1)}
            className="h-7.5 rounded-[8px] text-xs font-medium gap-1"
          >
            <Plus className="size-3.5" />
            <span>افزودن ردیف جدید</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => confirmRowAndGoNext(safeActiveIdx)}
            className="h-7.5 rounded-[8px] px-2.5 text-xs font-medium gap-1"
          >
            <CheckCircle2 className="size-3.5 text-emerald-600" />
            <span>تأیید ردیف</span>
          </Button>
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          <span>
            ردیف: <strong className="text-foreground font-mono">{toFa(rows.length)}</strong>
          </span>
          <span>·</span>
          <span>
            قطعه: <strong className="text-foreground font-mono">{toFa(totalPieces)} عدد</strong>
          </span>
        </div>
      </div>

      {/* پیش‌نمایش تمام‌عرض ۲D + ۳D + مشخصات فنی ردیف انتخاب‌شده */}
      <QuickEntryLivePreviewPanel
        rowIndex={safeActiveIdx}
        name={activeRow.name}
        itemKind={activeRow.itemKind}
        widthMm={Number.isFinite(activeWidthMm) ? activeWidthMm : 0}
        heightMm={Number.isFinite(activeHeightMm) ? activeHeightMm : 0}
        thicknessMm={activeThicknessMm}
        count={activeCountNum}
        designCode={activeRow.designCode}
        hingeSide={activeRow.hingeSide}
        pvcCode={activeRow.pvcCode}
        pvcEdges={activeRow.pvcEdges}
        edgeThicknessBySide={keepSideThickness ? sourcePart?.edgeThicknessBySide : undefined}
        miter={activeRow.miter}
        allowRotation={activeRow.allowRotation}
        steelStrip={activeRow.steelStrip}
        liner={activeRow.liner}
        materialName={activeMat?.name ?? activeRow.material}
        materialColorHex={activeMat?.color ?? "#efe2cc"}
        materialId={activeRow.material}
        confirmed={activeRow.confirmed}
        controlState={activeControlState}
        onConfirmAndNext={() => confirmRowAndGoNext(safeActiveIdx)}
        onOpenCatalogForRow={() => setCatalogTarget(safeActiveIdx)}
        onUpdateActiveRow={(patch) => {
          setRows((prev) =>
            prev.map((r, i) => {
              if (i !== safeActiveIdx) return r;
              const nextPatch = { ...patch };
              if (patch.pvcCode !== undefined && patch.pvcEdges === undefined) {
                nextPatch.pvcEdges = parseEdgeCode(patch.pvcCode);
              }
              if (patch.allowRotation !== undefined && patch.grainDirection === undefined) {
                nextPatch.grainDirection = patch.allowRotation ? "free" : "vertical";
              }
              return { ...r, ...nextPatch };
            }),
          );
        }}
      />

      {/* مودال انتخاب کد طرح پلاس‌چوب */}
      <Dialog
        open={catalogTarget !== null}
        onOpenChange={(open) => {
          if (!open) setCatalogTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-4xl max-h-[88dvh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-sm font-black">
              انتخاب کد طرح درب CNC از کاتالوگ پلاس‌چوب
            </DialogTitle>
          </DialogHeader>
          <PlusChoobDoorGallery
            selectedCode={
              catalogTarget !== null ? rows[catalogTarget]?.designCode : undefined
            }
            onSelectDoor={(door) => {
              if (catalogTarget !== null) {
                updateRow(catalogTarget, "designCode", door.code);
              }
              setCatalogTarget(null);
            }}
            onClearSelection={() => setCatalogTarget(null)}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
