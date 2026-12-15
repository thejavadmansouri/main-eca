import type { DesignPartSnapshot, ParamValue } from "@/lib/design-library/types";
import type { ColorAssignmentMode } from "@/lib/ral-colors";

export interface DoorControlSpecs {
  finishType?: string;
  glassPattern?: string;
  slatPattern?: string;
  columnFlower?: string;
  crownPlinth?: string;
  stripedPattern?: string;
  packaging?: string;
  handleType?: string;
  handlePosition?: string;
  doubleSidedFinish?: string;
  backGroove?: string;
  shelfPins?: string;
  cornerRadiusMm?: string;
  edgeThicknessMm?: string;
  grainDirection?: string;
}

export interface DoorPartMetadata {
  itemKind?: string;
  doorModelCode?: string;
  ralCode?: string;
  ralNameFa?: string;
  colorHex?: string;
  colorAssignMode?: ColorAssignmentMode;
  hingeSide?: "none" | "left" | "right" | "top";
  hingeCount?: number;
  hasHingeHoles?: boolean;
  steelStrip?: string;
  liner?: string;
  miter?: string;
  pvcCode?: string;
  cncOversizeMm?: number;
  doorControlSpecs?: DoorControlSpecs;
}

export interface DoorSpecDisplay {
  modelBadge?: string;
  ralBadge?: string;
  ralHex?: string;
  finishBadge?: string;
  hingeBadge?: string;
  optionBadges: string[];
  summaryLine: string;
}

const NON_EMPTY_VAL = (val?: string | null): string | undefined => {
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed === "none" || trimmed === "NONE") return undefined;
  return trimmed;
};

export function formatFinishTypeFa(finish?: string | null): string | null {
  const clean = NON_EMPTY_VAL(finish);
  if (!clean) return null;
  switch (clean.toUpperCase()) {
    case "POLYURETHANE":
      return "پلی‌اورتان";
    case "MEMBRANE":
    case "PVC_MEMBRANE":
      return "ممبران / وکیوم";
    case "VENEER":
    case "WOOD_VENEER":
      return "روکش چوب";
    case "HIGHGLOSS":
    case "HIGH_GLOSS":
    case "ACRYLIC":
      return "هایگلاس";
    default:
      return clean;
  }
}

export function formatHingeLabelFa(
  hingeSide?: string | null,
  hingeCount?: number | null,
): string | null {
  const clean = NON_EMPTY_VAL(hingeSide)?.toLowerCase();
  if (!clean) return null;
  const sideLabel =
    clean === "left"
      ? "گازور چپ"
      : clean === "right"
        ? "گازور راست"
        : clean === "top"
          ? "گازور بالا"
          : null;
  if (!sideLabel) return null;
  const count = Number(hingeCount);
  if (Number.isFinite(count) && count > 0) {
    return `${sideLabel} (${Math.round(count)})`;
  }
  return sideLabel;
}

export function formatLinerLabelFa(liner?: string | null): string | null {
  const clean = NON_EMPTY_VAL(liner)?.toLowerCase();
  if (!clean) return null;
  switch (clean) {
    case "vertical":
      return "لاینر عمودی";
    case "horizontal":
      return "لاینر افقی";
    case "recessed":
      return "لاینر توکار";
    case "surface":
      return "لاینر روکار";
    default:
      return `لاینر ${liner}`;
  }
}

export function formatSteelStripLabelFa(steelStrip?: string | null): string | null {
  const clean = NON_EMPTY_VAL(steelStrip)?.toLowerCase();
  if (!clean) return null;
  if (clean === "gold") return "استیل طلایی";
  if (clean === "silver") return "استیل نقره‌ای";
  if (clean === "black") return "استیل مشکی";
  return `استیل ${steelStrip}`;
}

export function formatMiterLabelFa(miter?: string | null): string | null {
  const clean = NON_EMPTY_VAL(miter)?.toLowerCase();
  if (!clean) return null;
  if (clean === "45" || clean === "45_all" || clean === "all") return "فارسی‌بر ۴۵°";
  if (clean === "45_top" || clean === "top") return "فارسی‌بر بالا";
  if (clean === "45_bottom" || clean === "bottom") return "فارسی‌بر پایین";
  if (clean === "45_left" || clean === "left") return "فارسی‌بر چپ";
  if (clean === "45_right" || clean === "right") return "فارسی‌بر راست";
  return `فارسی‌بر (${miter})`;
}

export function formatGlassPatternLabelFa(pattern?: string | null): string | null {
  const clean = NON_EMPTY_VAL(pattern);
  if (!clean) return null;
  return `شیشه ${clean}`;
}

export function formatSlatPatternLabelFa(pattern?: string | null): string | null {
  const clean = NON_EMPTY_VAL(pattern)?.toLowerCase();
  if (!clean) return null;
  if (clean === "vertical") return "میله عمودی";
  if (clean === "horizontal") return "میله افقی";
  return `میله ${pattern}`;
}

export function formatColumnFlowerLabelFa(pattern?: string | null): string | null {
  const clean = NON_EMPTY_VAL(pattern)?.toLowerCase();
  if (!clean) return null;
  if (clean === "classic") return "سرستون کلاسیک";
  if (clean === "neoclassic") return "سرستون نئوکلاسیک";
  if (clean === "fluted") return "ستون شیاردار";
  return `سرستون ${pattern}`;
}

export function formatCrownPlinthLabelFa(pattern?: string | null): string | null {
  const clean = NON_EMPTY_VAL(pattern)?.toLowerCase();
  if (!clean) return null;
  if (clean === "classic") return "تاج کلاسیک";
  if (clean === "neoclassic") return "تاج نئوکلاسیک";
  if (clean === "modern") return "پاخور مدرن";
  return `تاج/پاخور ${pattern}`;
}

export function formatStripedPatternLabelFa(pattern?: string | null): string | null {
  const clean = NON_EMPTY_VAL(pattern)?.toLowerCase();
  if (!clean) return null;
  if (clean === "vertical") return "راه‌راه عمودی";
  if (clean === "horizontal") return "راه‌راه افقی";
  return `راه‌راه ${pattern}`;
}

export function formatPackagingLabelFa(packaging?: string | null): string | null {
  const clean = NON_EMPTY_VAL(packaging)?.toLowerCase();
  if (!clean) return null;
  if (clean === "standard") return "بسته استاندارد";
  if (clean === "premium") return "بسته ویژه";
  return `بسته‌بندی ${packaging}`;
}

export function formatHandleTypeLabelFa(handleType?: string | null): string | null {
  const clean = NON_EMPTY_VAL(handleType)?.toLowerCase();
  if (!clean) return null;
  switch (clean) {
    case "two_hole_96":
      return "دستگیره دوپیچ ۹۶";
    case "two_hole_128":
      return "دستگیره دوپیچ ۱۲۸";
    case "two_hole_160":
      return "دستگیره دوپیچ ۱۶۰";
    case "two_hole_192":
      return "دستگیره دوپیچ ۱۹۲";
    case "two_hole_320":
      return "دستگیره دوپیچ ۳۲۰";
    case "knob":
      return "دستگیره دکمه‌ای";
    case "gola_top":
      return "دستگیره مخفی بالا";
    case "gola_bottom":
      return "دستگیره مخفی پایین";
    case "tip_on":
      return "تیپ‌آن (مگنتی)";
    default:
      return `دستگیره ${handleType}`;
  }
}

export function formatDoubleSidedLabelFa(doubleSided?: string | null): string | null {
  const clean = NON_EMPTY_VAL(doubleSided)?.toLowerCase();
  if (!clean) return null;
  if (clean === "same_color") return "دورو رنگ";
  if (clean === "veneer_both") return "دورو روکش";
  return `دورو ${doubleSided}`;
}

export function formatBackGrooveLabelFa(backGroove?: string | null): string | null {
  const clean = NON_EMPTY_VAL(backGroove)?.toLowerCase();
  if (!clean) return null;
  switch (clean) {
    case "back_left":
      return "شیار فیبر چپ";
    case "back_right":
      return "شیار فیبر راست";
    case "back_top":
      return "شیار فیبر بالا";
    case "back_bottom":
      return "شیار فیبر پایین";
    default:
      return `شیار فیبر ${backGroove}`;
  }
}

export function formatShelfPinsLabelFa(shelfPins?: string | null): string | null {
  const clean = NON_EMPTY_VAL(shelfPins)?.toLowerCase();
  if (!clean) return null;
  if (clean === "system32_full") return "پین طبقه (سیستم ۳۲ کامل)";
  if (clean === "system32_mid") return "پین طبقه (میانی)";
  return `پین طبقه ${shelfPins}`;
}

export function formatCornerRadiusLabelFa(cornerRadiusMm?: string | number | null): string | null {
  if (cornerRadiusMm === undefined || cornerRadiusMm === null) return null;
  const num = Number(String(cornerRadiusMm).trim());
  if (!Number.isFinite(num) || num <= 0) return null;
  return `گوشه‌گرد R${Math.round(num)}`;
}

export function formatItemKindLabelFa(itemKind?: string | null): string | null {
  const clean = NON_EMPTY_VAL(itemKind)?.toUpperCase();
  if (!clean) return null;
  switch (clean) {
    case "DOOR":
    case "DOOR_CNC":
    case "DOOR_GLASS":
      return "درب";
    case "DRAWER":
      return "جلوکشو";
    case "COVER_PANEL":
      return "کاور نما";
    case "COLUMN":
      return "ستون";
    case "CROWN_PLINTH":
      return "تاج و پاخور";
    case "PLINTH":
      return "پاخور";
    case "FLUTED_PANEL":
      return "پنل شیاردار";
    case "BODY":
      return "بدنه";
    case "SHELF":
      return "طبقه";
    case "BACK_PANEL":
      return "فیبر پشت";
    case "DRAWER_BOX":
      return "باکس کشو";
    case "COUNTERTOP":
      return "صفحه / تاپ";
    case "SPECIAL_PART":
      return "قطعه خاص";
    case "DECOR":
      return "دکور";
    default:
      return null;
  }
}

function readStr(obj: Record<string, unknown> | undefined | null, key: string): string | undefined {
  if (!obj) return undefined;
  const val = obj[key];
  return typeof val === "string" ? val : undefined;
}

function readNum(obj: Record<string, unknown> | undefined | null, key: string): number | undefined {
  if (!obj) return undefined;
  const val = obj[key];
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function readBool(obj: Record<string, unknown> | undefined | null, key: string): boolean | undefined {
  if (!obj) return undefined;
  const val = obj[key];
  if (typeof val === "boolean") return val;
  return undefined;
}

function normalizeHingeSide(raw?: string): DoorPartMetadata["hingeSide"] {
  if (!raw) return undefined;
  const lower = raw.trim().toLowerCase();
  if (lower === "left" || lower === "right" || lower === "top" || lower === "none") {
    return lower;
  }
  return undefined;
}

function extractControlSpecs(
  src?: Record<string, unknown> | null,
  snapParams?: Record<string, unknown> | null,
): DoorControlSpecs | undefined {
  const srcSpecs =
    src?.doorControlSpecs && typeof src.doorControlSpecs === "object"
      ? (src.doorControlSpecs as Record<string, unknown>)
      : undefined;
  const snapSpecs =
    snapParams?.doorControlSpecs && typeof snapParams.doorControlSpecs === "object"
      ? (snapParams.doorControlSpecs as Record<string, unknown>)
      : undefined;

  const pick = (key: keyof DoorControlSpecs): string | undefined => {
    const val =
      readStr(srcSpecs, key) ??
      readStr(src, key) ??
      readStr(snapSpecs, key) ??
      readStr(snapParams, key);
    return val !== undefined && val.trim() !== "" ? val.trim() : undefined;
  };

  const specs: DoorControlSpecs = {
    ...(pick("finishType") ? { finishType: pick("finishType") } : {}),
    ...(pick("glassPattern") ? { glassPattern: pick("glassPattern") } : {}),
    ...(pick("slatPattern") ? { slatPattern: pick("slatPattern") } : {}),
    ...(pick("columnFlower") ? { columnFlower: pick("columnFlower") } : {}),
    ...(pick("crownPlinth") ? { crownPlinth: pick("crownPlinth") } : {}),
    ...(pick("stripedPattern") ? { stripedPattern: pick("stripedPattern") } : {}),
    ...(pick("packaging") ? { packaging: pick("packaging") } : {}),
    ...(pick("handleType") ? { handleType: pick("handleType") } : {}),
    ...(pick("handlePosition") ? { handlePosition: pick("handlePosition") } : {}),
    ...(pick("doubleSidedFinish") ? { doubleSidedFinish: pick("doubleSidedFinish") } : {}),
    ...(pick("backGroove") ? { backGroove: pick("backGroove") } : {}),
    ...(pick("shelfPins") ? { shelfPins: pick("shelfPins") } : {}),
    ...(pick("cornerRadiusMm") ? { cornerRadiusMm: pick("cornerRadiusMm") } : {}),
    ...(pick("edgeThicknessMm") ? { edgeThicknessMm: pick("edgeThicknessMm") } : {}),
    ...(pick("grainDirection") ? { grainDirection: pick("grainDirection") } : {}),
  };

  return Object.keys(specs).length > 0 ? specs : undefined;
}

export function extractDoorPartMetadata(
  source?: Record<string, any> | null,
  snapshot?: Partial<DesignPartSnapshot> | null,
): DoorPartMetadata {
  const src = (source ?? undefined) as Record<string, unknown> | undefined;
  const effectiveSnap = snapshot ?? (src?.designSnapshot as Partial<DesignPartSnapshot> | undefined) ?? undefined;
  const snapParams = (effectiveSnap?.params ?? undefined) as Record<string, unknown> | undefined;

  const srcAssignMode = readStr(src, "colorAssignMode") ?? readStr(src, "colorMode");
  const srcRalCode = readStr(src, "ralCode");
  const explicitlyClearedRal =
    srcAssignMode === "UNASSIGNED" || (src !== undefined && "ralCode" in src && srcRalCode === "");

  const itemKind = readStr(src, "itemKind")?.trim() || readStr(snapParams, "itemKind")?.trim() || undefined;
  const doorModelCode =
    readStr(src, "doorModelCode")?.trim() ||
    readStr(src, "doorPattern")?.trim() ||
    readStr(snapParams, "doorModelCode")?.trim() ||
    undefined;

  const ralCode = explicitlyClearedRal
    ? undefined
    : srcRalCode?.trim() || readStr(snapParams, "ralCode")?.trim() || undefined;
  const ralNameFa = explicitlyClearedRal
    ? undefined
    : readStr(src, "ralNameFa")?.trim() || readStr(snapParams, "ralNameFa")?.trim() || undefined;
  const colorAssignMode = explicitlyClearedRal
    ? ("UNASSIGNED" as ColorAssignmentMode)
    : ((srcAssignMode ?? readStr(snapParams, "colorAssignMode")) as ColorAssignmentMode | undefined);

  const rawHex = explicitlyClearedRal
    ? undefined
    : readStr(src, "colorHex")?.trim() ||
      readStr(snapParams, "colorHex")?.trim() ||
      readStr(snapParams, "displayColor")?.trim() ||
      effectiveSnap?.material?.displayColor?.trim() ||
      undefined;
  const colorHex = ralCode ? rawHex : readStr(src, "colorHex")?.trim() || undefined;

  const hingeSide =
    normalizeHingeSide(readStr(src, "hingeSide")) ??
    normalizeHingeSide(readStr(snapParams, "hingeSide")) ??
    normalizeHingeSide(readStr(snapParams, "swing"));

  const hingeCount =
    readNum(src, "hingeCount") ??
    readNum(snapParams, "hingeCount") ??
    effectiveSnap?.hardwareSpec?.hingeCount;

  const hasHingeHoles =
    readBool(src, "hasHingeHoles") ??
    readBool(snapParams, "hasHingeHoles") ??
    (hingeSide !== undefined && hingeSide !== "none" ? true : undefined);

  const steelStrip =
    readStr(src, "steelStrip")?.trim() ||
    readStr(snapParams, "steelStrip")?.trim() ||
    readStr(snapParams, "steelStripColor")?.trim().toLowerCase() ||
    undefined;
  const liner =
    readStr(src, "liner")?.trim() ||
    readStr(snapParams, "liner")?.trim() ||
    undefined;
  const miter =
    readStr(src, "miter")?.trim() ||
    readStr(snapParams, "miter")?.trim() ||
    undefined;
  const pvcCode =
    readStr(src, "pvcCode")?.trim() ||
    readStr(snapParams, "pvcCode")?.trim() ||
    undefined;
  const cncOversizeMm =
    readNum(src, "cncOversizeMm") ??
    readNum(snapParams, "cncOversizeMm");

  const doorControlSpecs = extractControlSpecs(src, snapParams);

  return {
    ...(itemKind ? { itemKind } : {}),
    ...(doorModelCode ? { doorModelCode } : {}),
    ...(ralCode ? { ralCode } : {}),
    ...(ralNameFa ? { ralNameFa } : {}),
    ...(colorHex ? { colorHex } : {}),
    ...(colorAssignMode ? { colorAssignMode } : {}),
    ...(hingeSide ? { hingeSide } : {}),
    ...(hingeCount !== undefined ? { hingeCount } : {}),
    ...(hasHingeHoles !== undefined ? { hasHingeHoles } : {}),
    ...(steelStrip ? { steelStrip } : {}),
    ...(liner ? { liner } : {}),
    ...(miter ? { miter } : {}),
    ...(pvcCode ? { pvcCode } : {}),
    ...(cncOversizeMm !== undefined ? { cncOversizeMm } : {}),
    ...(doorControlSpecs ? { doorControlSpecs } : {}),
  };
}

export function applyDoorMetadataToSnapshot(
  snapshot: DesignPartSnapshot,
  meta: DoorPartMetadata,
): DesignPartSnapshot {
  const prevParams = (snapshot.params ?? {}) as Record<string, ParamValue>;
  const nextParams: Record<string, ParamValue> = { ...prevParams };
  let paramsChanged = false;

  const setParamIfChanged = (key: string, val: ParamValue) => {
    if (nextParams[key] !== val) {
      nextParams[key] = val;
      paramsChanged = true;
    }
  };

  const setActiveOrUpdateExisting = (key: string, val?: string) => {
    if (val === undefined) return;
    const trimmed = val.trim();
    const isNeutral =
      !trimmed ||
      trimmed === "none" ||
      trimmed === "NONE" ||
      trimmed === "0" ||
      trimmed === "auto";
    if (!isNeutral || key in prevParams) {
      setParamIfChanged(key, trimmed);
    }
  };

  if (meta.itemKind && (meta.itemKind !== "BODY" || "itemKind" in prevParams)) {
    setParamIfChanged("itemKind", meta.itemKind);
  }
  if (meta.doorModelCode) {
    setParamIfChanged("doorModelCode", meta.doorModelCode);
  }

  if (meta.colorAssignMode === "UNASSIGNED") {
    const hadRal =
      Boolean(prevParams.ralCode) ||
      Boolean(prevParams.ralNameFa) ||
      Boolean(prevParams.colorHex) ||
      (typeof prevParams.colorAssignMode === "string" &&
        prevParams.colorAssignMode !== "UNASSIGNED");
    if (hadRal) {
      setParamIfChanged("ralCode", "");
      setParamIfChanged("ralNameFa", "");
      setParamIfChanged("colorAssignMode", "UNASSIGNED");
      if ("colorHex" in nextParams) {
        delete nextParams.colorHex;
        paramsChanged = true;
      }
    }
  } else {
    if (meta.ralCode) setParamIfChanged("ralCode", meta.ralCode);
    if (meta.ralNameFa) setParamIfChanged("ralNameFa", meta.ralNameFa);
    if (meta.colorAssignMode) setParamIfChanged("colorAssignMode", meta.colorAssignMode);
    if (meta.colorHex) {
      setParamIfChanged("colorHex", meta.colorHex);
      setParamIfChanged("displayColor", meta.colorHex);
    }
  }

  if (meta.hingeSide && (meta.hingeSide !== "none" || "hingeSide" in prevParams)) {
    setParamIfChanged("hingeSide", meta.hingeSide);
  }
  if (
    meta.hingeCount !== undefined &&
    (meta.hingeCount > 0 || "hingeCount" in prevParams)
  ) {
    setParamIfChanged("hingeCount", meta.hingeCount);
  }
  if (
    meta.hasHingeHoles !== undefined &&
    (meta.hasHingeHoles || "hasHingeHoles" in prevParams)
  ) {
    setParamIfChanged("hasHingeHoles", meta.hasHingeHoles);
  }
  setActiveOrUpdateExisting("steelStrip", meta.steelStrip);
  setActiveOrUpdateExisting("liner", meta.liner);
  setActiveOrUpdateExisting("miter", meta.miter);
  setActiveOrUpdateExisting("pvcCode", meta.pvcCode);
  if (
    meta.cncOversizeMm !== undefined &&
    (meta.cncOversizeMm > 0 || "cncOversizeMm" in prevParams)
  ) {
    setParamIfChanged("cncOversizeMm", meta.cncOversizeMm);
  }

  if (meta.doorControlSpecs) {
    const specs = meta.doorControlSpecs;
    const hasAnyDoorSignal = Boolean(
      meta.doorModelCode ||
        (meta.ralCode && meta.colorAssignMode !== "UNASSIGNED") ||
        (meta.hingeSide && meta.hingeSide !== "none") ||
        (meta.steelStrip && meta.steelStrip !== "none") ||
        (meta.liner && meta.liner !== "none") ||
        (meta.miter && meta.miter !== "none") ||
        NON_EMPTY_VAL(specs.glassPattern) ||
        NON_EMPTY_VAL(specs.slatPattern) ||
        NON_EMPTY_VAL(specs.columnFlower) ||
        NON_EMPTY_VAL(specs.crownPlinth) ||
        NON_EMPTY_VAL(specs.stripedPattern) ||
        NON_EMPTY_VAL(specs.packaging) ||
        NON_EMPTY_VAL(specs.handleType) ||
        NON_EMPTY_VAL(specs.doubleSidedFinish) ||
        NON_EMPTY_VAL(specs.backGroove) ||
        NON_EMPTY_VAL(specs.shelfPins) ||
        (specs.cornerRadiusMm !== undefined && Number(specs.cornerRadiusMm) > 0) ||
        "finishType" in prevParams,
    );
    if (specs.finishType && hasAnyDoorSignal) {
      setParamIfChanged("finishType", specs.finishType);
    }
    setActiveOrUpdateExisting("glassPattern", specs.glassPattern);
    setActiveOrUpdateExisting("slatPattern", specs.slatPattern);
    setActiveOrUpdateExisting("columnFlower", specs.columnFlower);
    setActiveOrUpdateExisting("crownPlinth", specs.crownPlinth);
    setActiveOrUpdateExisting("stripedPattern", specs.stripedPattern);
    setActiveOrUpdateExisting("packaging", specs.packaging);
    setActiveOrUpdateExisting("handleType", specs.handleType);
    setActiveOrUpdateExisting("handlePosition", specs.handlePosition);
    setActiveOrUpdateExisting("doubleSidedFinish", specs.doubleSidedFinish);
    setActiveOrUpdateExisting("backGroove", specs.backGroove);
    setActiveOrUpdateExisting("shelfPins", specs.shelfPins);
    setActiveOrUpdateExisting("cornerRadiusMm", specs.cornerRadiusMm);
    if (specs.edgeThicknessMm && specs.edgeThicknessMm !== "2") {
      setActiveOrUpdateExisting("edgeThicknessMm", specs.edgeThicknessMm);
    } else if ("edgeThicknessMm" in prevParams && specs.edgeThicknessMm !== undefined) {
      setActiveOrUpdateExisting("edgeThicknessMm", specs.edgeThicknessMm);
    }
    setActiveOrUpdateExisting("grainDirection", specs.grainDirection);
  }

  let materialChanged = false;
  let nextMaterial = snapshot.material;
  if (snapshot.material && typeof snapshot.material === "object") {
    const matUpdates: Partial<DesignPartSnapshot["material"]> = {};
    if (
      meta.colorHex &&
      meta.colorAssignMode !== "UNASSIGNED" &&
      snapshot.material.displayColor !== meta.colorHex
    ) {
      matUpdates.displayColor = meta.colorHex;
      materialChanged = true;
    }
    const finishLabel = formatFinishTypeFa(meta.doorControlSpecs?.finishType);
    const shouldApplyFinish =
      finishLabel &&
      Boolean(
        meta.doorModelCode ||
          (meta.ralCode && meta.colorAssignMode !== "UNASSIGNED") ||
          "finishType" in nextParams,
      ) &&
      (!snapshot.material.finish ||
        snapshot.material.finish === "MDF" ||
        snapshot.material.finish === "ملامینه سفید" ||
        snapshot.material.finish.startsWith("روکش MDF"));
    if (shouldApplyFinish && snapshot.material.finish !== finishLabel) {
      matUpdates.finish = finishLabel;
      materialChanged = true;
    }
    if (materialChanged) {
      nextMaterial = { ...snapshot.material, ...matUpdates };
    }
  }

  if (!paramsChanged && !materialChanged) {
    return snapshot;
  }

  return {
    ...snapshot,
    ...(paramsChanged ? { params: nextParams } : {}),
    ...(materialChanged ? { material: nextMaterial } : {}),
  };
}

export function buildDoorSpecDisplay(meta: DoorPartMetadata): DoorSpecDisplay {
  const modelBadge = NON_EMPTY_VAL(meta.doorModelCode);
  const ralCode = meta.colorAssignMode === "UNASSIGNED" ? undefined : NON_EMPTY_VAL(meta.ralCode);
  const ralNameFa = meta.colorAssignMode === "UNASSIGNED" ? undefined : NON_EMPTY_VAL(meta.ralNameFa);
  const ralBadge = ralCode
    ? ralNameFa && ralNameFa !== ralCode
      ? `${ralCode} (${ralNameFa})`
      : ralCode
    : undefined;
  const finishBadge = formatFinishTypeFa(meta.doorControlSpecs?.finishType) ?? undefined;
  const hingeBadge = formatHingeLabelFa(meta.hingeSide, meta.hingeCount) ?? undefined;

  const optionBadges = [
    formatGlassPatternLabelFa(meta.doorControlSpecs?.glassPattern),
    formatSlatPatternLabelFa(meta.doorControlSpecs?.slatPattern),
    formatColumnFlowerLabelFa(meta.doorControlSpecs?.columnFlower),
    formatCrownPlinthLabelFa(meta.doorControlSpecs?.crownPlinth),
    formatStripedPatternLabelFa(meta.doorControlSpecs?.stripedPattern),
    formatHandleTypeLabelFa(meta.doorControlSpecs?.handleType),
    formatDoubleSidedLabelFa(meta.doorControlSpecs?.doubleSidedFinish),
    formatBackGrooveLabelFa(meta.doorControlSpecs?.backGroove),
    formatShelfPinsLabelFa(meta.doorControlSpecs?.shelfPins),
    formatCornerRadiusLabelFa(meta.doorControlSpecs?.cornerRadiusMm),
    formatSteelStripLabelFa(meta.steelStrip),
    formatLinerLabelFa(meta.liner),
    formatMiterLabelFa(meta.miter),
    formatPackagingLabelFa(meta.doorControlSpecs?.packaging),
  ].filter((x): x is string => Boolean(x));

  // در خلاصه تک‌خطی: اگر فقط پوشش پیش‌فرض بدون هیچ کد مدل/رنگ/گازور/آپشن بود و نام نوع غیرخاص نیست،
  // همچنان summary را برای قطعاتی که واقعاً متادیتای درب/کنترل دارند می‌سازیم
  const summaryParts = [
    modelBadge,
    ralCode,
    hingeBadge,
    ...optionBadges,
    ...(finishBadge && (modelBadge || ralCode || hingeBadge || optionBadges.length > 0)
      ? [finishBadge]
      : []),
  ].filter((x): x is string => Boolean(x));

  return {
    modelBadge,
    ralBadge,
    ralHex: ralCode ? meta.colorHex : undefined,
    finishBadge,
    hingeBadge,
    optionBadges,
    summaryLine: summaryParts.join(" · "),
  };
}
