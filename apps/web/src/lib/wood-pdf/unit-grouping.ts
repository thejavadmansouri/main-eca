import type { NormalizedOrderPart } from "./order-cutlist-precision";

export type UnitSchematicKind =
  | "BASE"
  | "WALL"
  | "TALL"
  | "DRAWER"
  | "SINK"
  | "PANEL_TRIM"
  | "GENERIC_BOX";

export interface UnitPartRow {
  part: NormalizedOrderPart;
  roleLabel: string;
}

export interface UnitSchematicSpec {
  kind: UnitSchematicKind;
  hasFullTop: boolean;
  hasTopRails: boolean;
  shelfCount: number;
  drawerCount: number;
  hasCenterStile: boolean;
  hasTopGolaNotch: boolean;
  doorLeafCount: number;
}

export interface AggregatedUnitCutlistRow {
  key: string;
  partName: string;
  materialName: string;
  thicknessMm: number;
  cutLengthMm: number;
  cutWidthMm: number;
  finishedLengthMm: number;
  finishedWidthMm: number;
  quantity: number;
  miterEdgeTagFa?: string;
  miterTimingBadgeFa?: string;
  surfaceElementTags?: string[];
}

export interface UnitCardModel {
  id: string;
  unitNumberLabel: string;
  unitTitle: string;
  unitQuantity: number;
  outerDimsMm: { width: number; height: number; depth: number } | null;
  carcassMaterialLabel: string;
  backMaterialLabel: string;
  frontMaterialLabel: string;
  carcassParts: NormalizedOrderPart[];
  backParts: NormalizedOrderPart[];
  frontParts: NormalizedOrderPart[];
  carcassRows: UnitPartRow[];
  backRows: UnitPartRow[];
  frontRows: UnitPartRow[];
  schematic: UnitSchematicSpec;
  notes: string[];
  isPanelOrTrimCard: boolean;
  assemblyGroupId?: string;
  miterTiming?: "BEFORE_COATING" | "AFTER_COATING";
  miterTimingBadgeFa?: string;
  isColumnCard?: boolean;
  aggregatedCutlist?: AggregatedUnitCutlistRow[];
}

const PREFIX_UNIT_RE =
  /^(یونیت\s*[\d۰-۹]+|U\d+|کابینت\s+[^-–—:|]+|کمد\s+[^-–—:|]+|باکس\s+[^-–—:|]+)\s*[-–—:|]\s*(.+)$/i;

const CARCASS_ROLE_ORDER: Array<{ match: RegExp; role: string; order: number }> = [
  { match: /دیواره|بغل/i, role: "دیواره", order: 1 },
  { match: /(?:^|\s|[-–—:|])کف(?:\s|$)|کف\s+یونیت|کفی/i, role: "کف", order: 2 },
  { match: /(?:^|\s|[-–—:|])سقف(?:\s|$)|سقف\s+یونیت/i, role: "سقف", order: 3 },
  { match: /قید\s*عمودی|ستون\s*وسط|قید\s*میانی/i, role: "قید عمودی", order: 4 },
  { match: /قید|تیرک|مهار/i, role: "قید", order: 5 },
  { match: /طبقه/i, role: "طبقه", order: 6 },
  { match: /طول\s*کشو|دیواره\s*کشو/i, role: "طول کشو", order: 7 },
  { match: /عرض\s*کشو|پشت\s*کشو\s*۱۶|جلو\s*کشو/i, role: "عرض کشو", order: 8 },
  { match: /کف\s*کشو/i, role: "کف کشو", order: 9 },
  { match: /پشت/i, role: "پشت", order: 10 },
];

const FRONT_ROLE_ORDER: Array<{ match: RegExp; role: string; order: number }> = [
  { match: /درب|لنگه/i, role: "درب", order: 1 },
  { match: /پیشانی|کشو/i, role: "پیشانی کشو", order: 2 },
  { match: /دیواره/i, role: "دیواره نما", order: 3 },
  { match: /نما|فیلر|باکس\s*نما/i, role: "نما", order: 4 },
  { match: /زه/i, role: "زه", order: 5 },
  { match: /تاج/i, role: "تاج", order: 6 },
  { match: /پاخور|قرنیز/i, role: "پاخور", order: 7 },
];

function classifyCarcassRole(partName: string): { role: string; order: number } {
  for (const rule of CARCASS_ROLE_ORDER) {
    if (rule.match.test(partName)) return { role: rule.role, order: rule.order };
  }
  return { role: partName, order: 99 };
}

function classifyFrontRole(partName: string): { role: string; order: number } {
  for (const rule of FRONT_ROLE_ORDER) {
    if (rule.match.test(partName)) return { role: rule.role, order: rule.order };
  }
  return { role: partName, order: 99 };
}

export function formatWorkshopDim(mm: number, unit: "cm" | "mm"): string {
  if (!Number.isFinite(mm) || mm <= 0) return "—";
  if (unit === "mm") {
    const rounded = Math.round(mm * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }
  const cm = Math.round(mm) / 10;
  return Number.isInteger(cm) ? String(cm) : cm.toFixed(1);
}

function inferOuterDimsFromParts(
  parts: NormalizedOrderPart[],
  unitParams?: Record<string, unknown>,
  unitRun = 1,
): { width: number; height: number; depth: number } | null {
  if (unitParams) {
    const w = Number(unitParams.widthMm ?? unitParams.width);
    const h = Number(unitParams.heightMm ?? unitParams.height);
    const d = Number(unitParams.depthMm ?? unitParams.depth);
    if (w > 0 && h > 0 && d > 0) {
      return { width: Math.round(w), height: Math.round(h), depth: Math.round(d) };
    }
  }

  const sides = parts.filter((p) => !p.isBack && !p.isDoor && /دیواره|بغل/i.test(p.partName));
  const bottomOrTop = parts.filter(
    (p) =>
      !p.isBack &&
      !p.isDoor &&
      /(?:^|\s|[-–—:|])کف(?:\s|$)|کف\s*یونیت|کفی|(?:^|\s|[-–—:|])سقف(?:\s|$)|سقف\s*یونیت/i.test(p.partName),
  );
  if (sides.length > 0 && bottomOrTop.length > 0) {
    const side = sides[0];
    const plate = bottomOrTop[0];
    const thickness = side.thicknessMm || 16;
    const height = Math.max(side.finishedLengthMm, side.finishedWidthMm);
    const depth = Math.min(side.finishedLengthMm, side.finishedWidthMm);
    const plateSpan = Math.max(plate.finishedLengthMm, plate.finishedWidthMm);
    const plateDepth = Math.min(plate.finishedLengthMm, plate.finishedWidthMm);

    // اگر عمق صفحه با عمق دیواره هم‌خوانی دارد، عرض خارجی یا مساوی plateSpan (اگر کف بین دو دیواره نیست) یا plateSpan + 2*thickness است
    if (Math.abs(plateDepth - depth) <= 30) {
      // اگر کف زیر دیواره نشسته (دیواره 720 و ارتفاع کل 736) یا بین دو دیواره است:
      const hasRails = parts.some((p) => /قید/i.test(p.partName));
      const inferredHeight = hasRails && height === 720 ? height + thickness : height;
      // اگر سقف باریک‌تر از کف (مثلاً ۳۳۰ در مقابل ۳۵۰) یا سقف هم‌اندازه کف باشد یعنی بین دو دیواره نشسته
      const top = parts.find((p) => /(?:^|\s|[-–—:|])سقف(?:\s|$)|سقف\s*یونیت/i.test(p.partName));
      const width =
        top && Math.abs(Math.max(top.finishedLengthMm, top.finishedWidthMm) - plateSpan) <= 1
          ? plateSpan + thickness * 2
          : plateSpan;
      return {
        width: Math.round(width),
        height: Math.round(inferredHeight),
        depth: Math.round(depth),
      };
    }
  }

  // برای پنل‌های نما/دکور مثل دیواره کنار یخچال
  if (parts.length > 0 && parts.every((p) => p.isDoor || /دیواره|نما|تاج|پاخور/i.test(p.partName))) {
    const tallPanel = parts.find((p) => Math.max(p.finishedLengthMm, p.finishedWidthMm) >= 1800 && Math.min(p.finishedLengthMm, p.finishedWidthMm) >= 400);
    if (tallPanel) {
      return {
        width: Math.round(Math.min(tallPanel.finishedLengthMm, tallPanel.finishedWidthMm)),
        height: Math.round(Math.max(tallPanel.finishedLengthMm, tallPanel.finishedWidthMm)),
        depth: Math.round(tallPanel.thicknessMm),
      };
    }
  }

  void unitRun;
  return null;
}

function detectUnitSchematic(
  unitTitle: string,
  unitCode: string | undefined,
  carcassParts: NormalizedOrderPart[],
  frontParts: NormalizedOrderPart[],
  unitRun: number,
  isPanelCard: boolean,
): UnitSchematicSpec {
  if (isPanelCard) {
    return {
      kind: "PANEL_TRIM",
      hasFullTop: false,
      hasTopRails: false,
      shelfCount: 0,
      drawerCount: 0,
      hasCenterStile: false,
      hasTopGolaNotch: false,
      doorLeafCount: 0,
    };
  }

  const hasFullTop = carcassParts.some((p) => /(?:^|\s|[-–—:|])سقف(?:\s|$)|سقف\s*یونیت/i.test(p.partName));
  const hasTopRails = carcassParts.some((p) => /(?:^|\s|[-–—:|])قید(?:\s|$)|تیرک|مهار/i.test(p.partName));
  const hasCenterStile = carcassParts.some((p) => /قید\s*عمودی|ستون\s*وسط/i.test(p.partName));
  const totalShelves = carcassParts
    .filter((p) => /طبقه/i.test(p.partName))
    .reduce((sum, p) => sum + p.quantity, 0);
  const shelfCount = Math.max(0, Math.round(totalShelves / Math.max(1, unitRun)));

  const drawerBoxes = carcassParts
    .filter((p) => /کف\s*کشو/i.test(p.partName))
    .reduce((sum, p) => sum + p.quantity, 0);
  const drawerFronts = frontParts
    .filter((p) => /کشو|پیشانی/i.test(p.partName))
    .reduce((sum, p) => sum + p.quantity, 0);
  const drawerCount = Math.max(
    Math.round(drawerBoxes / Math.max(1, unitRun)),
    Math.round(drawerFronts / Math.max(1, unitRun)),
  );

  const doorLeaves = frontParts
    .filter((p) => /درب|لنگه/i.test(p.partName))
    .reduce((sum, p) => sum + p.quantity, 0);
  const doorLeafCount = Math.round(doorLeaves / Math.max(1, unitRun));

  const side = carcassParts.find((p) => /دیواره/i.test(p.partName));
  const sideHeight = side ? Math.max(side.finishedLengthMm, side.finishedWidthMm) : 0;

  let kind: UnitSchematicKind = "GENERIC_BOX";
  if (/زیرسینک|سینک|sink/i.test(unitTitle) || unitCode?.includes("SINK")) {
    kind = "SINK";
  } else if (drawerCount > 0 || unitCode?.includes("DRAWER") || /کشو/i.test(unitTitle)) {
    kind = "DRAWER";
  } else if (sideHeight >= 1600 || unitCode?.includes("TALL") || /قدی|سوپرمارکت|کمد|یخچال|فر/i.test(unitTitle)) {
    kind = "TALL";
  } else if ((hasTopRails && !hasFullTop) || unitCode?.includes("BASE") || /زمینی/i.test(unitTitle)) {
    kind = "BASE";
  } else if ((hasFullTop && !hasTopRails) || unitCode?.includes("WALL") || /دیواری|هوایی|آبچکان/i.test(unitTitle)) {
    kind = "WALL";
  }

  const hasTopGolaNotch =
    (kind === "BASE" || kind === "DRAWER") &&
    frontParts.some((p) => /درب|کشو/i.test(p.partName) && Math.max(p.finishedLengthMm, p.finishedWidthMm) <= sideHeight - 5);

  return {
    kind,
    hasFullTop,
    hasTopRails,
    shelfCount,
    drawerCount,
    hasCenterStile,
    hasTopGolaNotch,
    doorLeafCount,
  };
}

function pickMostFrequentLabel(parts: NormalizedOrderPart[], fallback: string): string {
  if (parts.length === 0) return fallback;
  const counts = new Map<string, number>();
  for (const p of parts) {
    counts.set(p.materialName, (counts.get(p.materialName) || 0) + p.quantity);
  }
  let best = fallback;
  let bestCount = -1;
  for (const [name, c] of counts.entries()) {
    if (c > bestCount) {
      best = name;
      bestCount = c;
    }
  }
  return best;
}

function buildAggregatedUnitCutlist(
  parts: readonly NormalizedOrderPart[],
): AggregatedUnitCutlistRow[] {
  const map = new Map<string, AggregatedUnitCutlistRow>();
  for (const p of parts) {
    if (!p.sheetNestable) continue;
    const surfaceKey = (p.surfaceElementTags ?? []).join("|");
    const routeKey = (p.routeStations ?? []).join(",");
    const sig = [
      p.materialId,
      p.thicknessMm,
      p.cutLengthMm,
      p.cutWidthMm,
      p.grain,
      p.miterEdgeTagFa ?? "",
      p.miterTiming ?? "",
      p.assemblyGroupId ?? "",
      surfaceKey,
      routeKey,
    ].join("::");
    const existing = map.get(sig);
    if (existing) {
      existing.quantity += p.quantity;
    } else {
      map.set(sig, {
        key: sig,
        partName: p.partName,
        materialName: p.materialName,
        thicknessMm: p.thicknessMm,
        cutLengthMm: p.cutLengthMm,
        cutWidthMm: p.cutWidthMm,
        finishedLengthMm: p.finishedLengthMm,
        finishedWidthMm: p.finishedWidthMm,
        quantity: p.quantity,
        ...(p.miterEdgeTagFa ? { miterEdgeTagFa: p.miterEdgeTagFa } : {}),
        ...(p.miterTimingBadgeFa ? { miterTimingBadgeFa: p.miterTimingBadgeFa } : {}),
        ...(p.surfaceElementTags?.length ? { surfaceElementTags: [...p.surfaceElementTags] } : {}),
      });
    }
  }
  return Array.from(map.values());
}

function buildCardFromBucket(params: {
  id: string;
  unitNumberLabel: string;
  unitTitle: string;
  parts: NormalizedOrderPart[];
  isPanelOrTrimCard: boolean;
  assemblyGroupId?: string;
  isColumnCard?: boolean;
}): UnitCardModel {
  const { id, unitNumberLabel, unitTitle, parts, isPanelOrTrimCard } = params;

  const subAssemblyPart = parts.find((p) => p.partKind === "SUB_ASSEMBLY");
  const componentParts = parts.filter(
    (p) =>
      p.partKind !== "SUB_ASSEMBLY" &&
      p.bomKind !== "CONSUMABLE" &&
      p.bomKind !== "HARDWARE_ACCESSORY",
  );
  const displayParts =
    componentParts.length > 0 && (params.isColumnCard || Boolean(params.assemblyGroupId))
      ? componentParts
      : parts;

  const firstSnapPart =
    subAssemblyPart ||
    displayParts.find((p) => p.unitRun && p.unitRun > 0) ||
    displayParts[0] ||
    parts[0];
  let unitQuantity = subAssemblyPart?.quantity ?? firstSnapPart?.unitRun ?? 1;
  if (!subAssemblyPart && !firstSnapPart?.unitRun) {
    // استنباط تعداد یونیت از تعداد کف یا دیواره در صورتی که برای همه قطعات ضریب مشترک باشد
    const floorPart = displayParts.find((p) =>
      /(?:^|\s|[-–—:|])کف(?:\s|$)|کف\s*یونیت|کفی/i.test(p.partName),
    );
    if (
      floorPart &&
      floorPart.quantity > 1 &&
      displayParts.every((p) => p.quantity % floorPart.quantity === 0)
    ) {
      unitQuantity = floorPart.quantity;
    }
  }

  const backParts = displayParts.filter((p) => p.isBack);
  const frontParts = displayParts.filter((p) => !p.isBack && p.isDoor);
  const carcassParts = displayParts.filter((p) => !p.isBack && !p.isDoor);

  const carcassRows: UnitPartRow[] = carcassParts
    .map((part) => ({ part, ...classifyCarcassRole(part.partName) }))
    .sort((a, b) => a.order - b.order || a.part.rowIndex - b.part.rowIndex)
    .map(({ part, role }) => ({ part, roleLabel: role }));

  const backRows: UnitPartRow[] = backParts.map((part) => ({
    part,
    roleLabel: /کشو/i.test(part.partName) ? "کشو" : "پشت یونیت",
  }));

  const frontRows: UnitPartRow[] = frontParts
    .map((part) => ({ part, ...classifyFrontRole(part.partName) }))
    .sort((a, b) => a.order - b.order || a.part.rowIndex - b.part.rowIndex)
    .map(({ part, role }) => ({ part, roleLabel: role }));

  const outerDimsMm = inferOuterDimsFromParts(displayParts, firstSnapPart?.unitParams, unitQuantity);
  const schematic = detectUnitSchematic(
    unitTitle,
    firstSnapPart?.unitCode,
    carcassParts,
    frontParts,
    unitQuantity,
    isPanelOrTrimCard,
  );

  const notesSet = new Set<string>();
  for (const p of parts) {
    if (p.notes && p.notes.length > 0) {
      notesSet.add(p.notes);
    }
    for (const tag of p.surfaceElementTags ?? []) {
      notesSet.add(tag);
    }
  }

  const resolvedAssemblyGroupId =
    params.assemblyGroupId ??
    parts.find((p) => p.assemblyGroupId)?.assemblyGroupId;
  const resolvedMiterTiming = parts.find((p) => p.miterTiming)?.miterTiming;
  const resolvedMiterTimingBadgeFa =
    parts.find((p) => p.miterTimingBadgeFa)?.miterTimingBadgeFa ??
    (resolvedMiterTiming === "AFTER_COATING"
      ? "فارسی بعد از روکش"
      : resolvedMiterTiming === "BEFORE_COATING"
        ? "فارسی قبل از روکش"
        : undefined);
  const isColumnCard =
    params.isColumnCard ||
    Boolean(resolvedAssemblyGroupId) ||
    parts.some((p) => p.isColumnStave);
  const aggregatedCutlist = isColumnCard
    ? buildAggregatedUnitCutlist(displayParts)
    : undefined;

  return {
    id,
    unitNumberLabel,
    unitTitle,
    unitQuantity,
    outerDimsMm,
    carcassMaterialLabel: pickMostFrequentLabel(carcassParts, "ام‌دی‌اف سفید ۱۶ میل"),
    backMaterialLabel: pickMostFrequentLabel(backParts, "سه‌میل سفید"),
    frontMaterialLabel: pickMostFrequentLabel(frontParts, "درب و نما"),
    carcassParts,
    backParts,
    frontParts,
    carcassRows,
    backRows,
    frontRows,
    schematic,
    notes: Array.from(notesSet),
    isPanelOrTrimCard,
    ...(resolvedAssemblyGroupId ? { assemblyGroupId: resolvedAssemblyGroupId } : {}),
    ...(resolvedMiterTiming ? { miterTiming: resolvedMiterTiming } : {}),
    ...(resolvedMiterTimingBadgeFa ? { miterTimingBadgeFa: resolvedMiterTimingBadgeFa } : {}),
    ...(isColumnCard ? { isColumnCard: true } : {}),
    ...(aggregatedCutlist && aggregatedCutlist.length > 0 ? { aggregatedCutlist } : {}),
  };
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

/**
 * گروه‌بندی قطعات سفارش به کارت‌های یونیت‌به‌یونیت (سبک برگه‌های کارگاهی Wood House)
 */
export function buildUnitSheetCards(parts: ReadonlyArray<NormalizedOrderPart>): UnitCardModel[] {
  if (!parts.length) return [];

  const unitBuckets = new Map<
    string,
    {
      title: string;
      parts: NormalizedOrderPart[];
      assemblyGroupId?: string;
      isColumnCard?: boolean;
    }
  >();
  const looseParts: NormalizedOrderPart[] = [];

  for (const part of parts) {
    if (part.unitInstanceId) {
      const key = `inst:${part.unitInstanceId}`;
      const existing = unitBuckets.get(key);
      const title = part.unitName || part.partName;
      if (existing) {
        existing.parts.push(part);
      } else {
        unitBuckets.set(key, { title, parts: [part] });
      }
      continue;
    }

    if (part.assemblyGroupId) {
      const key = `asm:${part.studioRowId ?? "col"}:${part.assemblyGroupId}`;
      const existing = unitBuckets.get(key);
      const title =
        part.partKind === "SUB_ASSEMBLY"
          ? part.partName
          : part.unitName || `ستون — گروه ${part.assemblyGroupId}`;
      if (existing) {
        existing.parts.push(part);
        if (part.partKind === "SUB_ASSEMBLY") {
          existing.title = part.partName;
        }
      } else {
        unitBuckets.set(key, {
          title,
          parts: [part],
          assemblyGroupId: part.assemblyGroupId,
          isColumnCard: true,
        });
      }
      continue;
    }

    if (
      part.studioRowId &&
      (part.isColumnStave || part.partKind === "SUB_ASSEMBLY")
    ) {
      const key = `colrow:${part.studioRowId}`;
      const existing = unitBuckets.get(key);
      const title =
        part.partKind === "SUB_ASSEMBLY"
          ? part.partName
          : part.unitName || `ستون (${part.studioRowId})`;
      if (existing) {
        existing.parts.push(part);
        if (part.partKind === "SUB_ASSEMBLY") {
          existing.title = part.partName;
        }
      } else {
        unitBuckets.set(key, {
          title,
          parts: [part],
          isColumnCard: true,
        });
      }
      continue;
    }

    if (part.unitName) {
      const key = `name:${part.unitName}`;
      const existing = unitBuckets.get(key);
      if (existing) {
        existing.parts.push(part);
      } else {
        unitBuckets.set(key, { title: part.unitName, parts: [part] });
      }
      continue;
    }

    const prefixMatch = part.partName.match(PREFIX_UNIT_RE);
    if (prefixMatch) {
      const unitLabel = prefixMatch[1].trim();
      const key = `prefix:${unitLabel}`;
      const existing = unitBuckets.get(key);
      if (existing) {
        existing.parts.push(part);
      } else {
        unitBuckets.set(key, { title: unitLabel, parts: [part] });
      }
      continue;
    }

    looseParts.push(part);
  }

  const cards: UnitCardModel[] = [];
  let serial = 1;

  for (const [key, bucket] of unitBuckets.entries()) {
    const unitNumberLabel = String(serial++);
    cards.push(
      buildCardFromBucket({
        id: key,
        unitNumberLabel,
        unitTitle: bucket.title,
        parts: bucket.parts,
        isPanelOrTrimCard: false,
        assemblyGroupId: bucket.assemblyGroupId,
        isColumnCard: bucket.isColumnCard,
      }),
    );
  }

  if (looseParts.length > 0) {
    // تفکیک قطعات آزاد به: (الف) قطعات بدنه عمومی و (ب) نما/تاج/پاخور
    const looseTrimOrPanels = looseParts.filter(
      (p) => p.isDoor || /تاج|پاخور|نما|فیلر|قرنیز|زه/i.test(p.partName),
    );
    const looseOther = looseParts.filter((p) => !looseTrimOrPanels.includes(p));

    if (looseOther.length > 0) {
      const chunks = chunkArray(looseOther, 12);
      chunks.forEach((chunk, idx) => {
        cards.push(
          buildCardFromBucket({
            id: `loose-body-${idx + 1}`,
            unitNumberLabel: String(serial++),
            unitTitle: chunks.length > 1 ? `قطعات بدنه و متفرقه (${idx + 1})` : "قطعات بدنه و متفرقه",
            parts: chunk,
            isPanelOrTrimCard: false,
          }),
        );
      });
    }

    if (looseTrimOrPanels.length > 0) {
      const chunks = chunkArray(looseTrimOrPanels, 10);
      chunks.forEach((chunk, idx) => {
        cards.push(
          buildCardFromBucket({
            id: `loose-trim-${idx + 1}`,
            unitNumberLabel: chunks.length > 1 ? `ن-${idx + 1}` : "نما",
            unitTitle:
              chunks.length > 1
                ? `نماها، تاج، پاخور و کاورها (${idx + 1})`
                : "نماها، تاج، پاخور و کاورها",
            parts: chunk,
            isPanelOrTrimCard: true,
          }),
        );
      });
    }
  }

  return cards;
}

export function paginateUnitCards(cards: ReadonlyArray<UnitCardModel>, perPage = 2): UnitCardModel[][] {
  return chunkArray([...cards], Math.max(1, perPage));
}
