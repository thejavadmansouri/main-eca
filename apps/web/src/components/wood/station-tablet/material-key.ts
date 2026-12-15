import type { MultiMaterialNestingResult, StockOffcutInput } from "../test-blum/nesting-engine";
import type { OffcutSuggestion } from "@/lib/types";

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

export function normalizeMaterialToken(value?: string | null): string {
  return String(value ?? "")
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\u200c/g, " ")
    .trim()
    .toLowerCase();
}

function stripThicknessFromLabel(norm: string): string {
  return norm
    .replace(/\b\d+(?:\.\d+)?\s*(?:mm|میل|میلیمتر|میلی\s*متر)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function slugifyMaterial(text: string): string {
  const cleaned = text
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_+/g, "_");
  return cleaned || "generic";
}

/**
 * Generates a consistent deterministic material key for ANY material name + thickness (+ optional colorCode),
 * preserving compatibility with known MATERIALS_CATALOG IDs when an exact catalog match applies.
 */
export function buildDeterministicMaterialKey(
  materialName?: string | null,
  thicknessMm?: number | null,
  colorCode?: string | null,
): string {
  const thickness = Number.isFinite(Number(thicknessMm)) && Number(thicknessMm) > 0
    ? Math.round(Number(thicknessMm) * 10) / 10
    : 16;
  const rawNorm = normalizeMaterialToken(materialName);
  const colorNorm = normalizeMaterialToken(colorCode);
  const baseLabel = stripThicknessFromLabel(rawNorm);

  // If no explicit custom color code differentiates the material, preserve standard catalog IDs
  const hasDistinctColorCode = Boolean(colorNorm && !baseLabel.includes(colorNorm));

  if (!hasDistinctColorCode) {
    if ((baseLabel.includes("فیبر") || baseLabel.includes("پشت") || baseLabel.includes("fiber")) && (thickness === 3 || thickness === 4)) {
      return thickness === 3 ? "fiber_3" : "fiber_4";
    }
    if ((baseLabel.includes("خام") || baseLabel.includes("وانی") || baseLabel.includes("ممبران") || baseLabel.includes("raw")) && thickness === 16) {
      return "raw_mdf_16";
    }
    if ((baseLabel.includes("بلوط") || baseLabel.includes("oak")) && thickness === 18) {
      return "oak_18";
    }
    if ((baseLabel.includes("گردو") || baseLabel.includes("walnut")) && (thickness === 16 || thickness === 18)) {
      return thickness === 18 ? "walnut_18" : "walnut_16";
    }
    if ((baseLabel.includes("هایگلاس") || baseLabel.includes("highgloss") || baseLabel.includes("high_gloss") || baseLabel.includes("high gloss")) && thickness === 16) {
      return "highgloss_16";
    }

    // Only map to generic white_16 if it is actually a white/soapy MDF 16mm without another distinct color/pattern
    const isPlainWhite =
      thickness === 16 &&
      (baseLabel === "" ||
        ((baseLabel.includes("سفید") || baseLabel.includes("صابونی") || baseLabel.includes("white")) &&
          !baseLabel.includes("مشکی") &&
          !baseLabel.includes("طوسی") &&
          !baseLabel.includes("بتن") &&
          !baseLabel.includes("کرم") &&
          !baseLabel.includes("طرح") &&
          !baseLabel.includes("براق") &&
          !baseLabel.includes("هایگلاس") &&
          !baseLabel.includes("کلیاف") &&
          !baseLabel.includes("agt") &&
          !baseLabel.includes("پلی")));
    if (isPlainWhite) {
      return "white_16";
    }
  }

  const combined = colorNorm && !baseLabel.includes(colorNorm)
    ? `${baseLabel}_${colorNorm}`
    : baseLabel;
  const slug = slugifyMaterial(combined);
  return `mat_${slug}_${thickness}`;
}

export function enrichOffcutForNesting(offcut: StockOffcutInput): StockOffcutInput {
  const thickness = offcut.thicknessMm ?? 16;
  const computedId =
    offcut.materialId ||
    buildDeterministicMaterialKey(offcut.materialType, thickness, offcut.colorCode);
  return {
    ...offcut,
    materialId: computedId,
  };
}

export interface SawMatchedOffcutEntry {
  offcutId: string;
  barcode: string;
  materialType: string;
  colorCode?: string | null;
  thicknessMm?: number;
  lengthMm: number;
  widthMm: number;
  shelfLocation?: string | null;
  estimatedValue?: number;
  matchedParts: Array<{
    name: string;
    dimensions: string;
    cuttingListItemId?: string;
    pieceIndex?: number;
  }>;
  /** Location inside nestingResult if the offcut was directly nested as a sheet */
  nestingTarget?: {
    groupIndex: number;
    sheetIndex: number;
    sheetNumber: number | string;
  };
  primaryCuttingListItemId?: string;
}

/**
 * Combines client-side nestingResult offcut sheets and server-side getOffcutSuggestions
 * into a deduplicated list for the SAW operator alert banner.
 */
export function buildMatchedOffcutSummary(
  nestingResult: MultiMaterialNestingResult,
  suggestions: OffcutSuggestion[] = [],
  warehouseOffcuts: StockOffcutInput[] = [],
): SawMatchedOffcutEntry[] {
  const byId = new Map<string, SawMatchedOffcutEntry>();
  const offcutMetaById = new Map<string, StockOffcutInput>();
  for (const off of warehouseOffcuts) {
    offcutMetaById.set(off.id, off);
  }

  // 1. Reused offcut sheets directly produced by nestingResult
  nestingResult.groups.forEach((group, groupIndex) => {
    group.sheets.forEach((sheet, sheetIndex) => {
      if (!sheet.isOffcut) return;
      const offcutId = sheet.offcutId || String(sheet.sheetNumber);
      const meta = sheet.offcutId ? offcutMetaById.get(sheet.offcutId) : undefined;
      const barcode = sheet.offcutBarcode || meta?.barcode || String(sheet.sheetNumber);
      const existing = byId.get(offcutId);
      const partsFromSheet = sheet.parts.map((p) => ({
        name: p.name,
        dimensions: `${Math.round(p.finishedHeight ?? p.height)}×${Math.round(p.finishedWidth ?? p.width)} mm`,
        cuttingListItemId: p.baseId || p.id,
        pieceIndex: p.pieceIndex,
      }));

      if (existing) {
        existing.nestingTarget = { groupIndex, sheetIndex, sheetNumber: sheet.sheetNumber };
        for (const p of partsFromSheet) {
          if (!existing.matchedParts.some((mp) => mp.name === p.name && mp.pieceIndex === p.pieceIndex)) {
            existing.matchedParts.push(p);
          }
        }
      } else {
        byId.set(offcutId, {
          offcutId,
          barcode,
          materialType: meta?.materialType || group.materialName,
          colorCode: meta?.colorCode ?? null,
          thicknessMm: meta?.thicknessMm ?? sheet.parts[0]?.thickness,
          lengthMm: meta?.lengthMm ?? Math.max(sheet.width, sheet.height),
          widthMm: meta?.widthMm ?? Math.min(sheet.width, sheet.height),
          shelfLocation: sheet.shelfLocation ?? meta?.shelfLocation ?? null,
          estimatedValue: meta?.estimatedValue,
          matchedParts: partsFromSheet,
          nestingTarget: { groupIndex, sheetIndex, sheetNumber: sheet.sheetNumber },
          primaryCuttingListItemId: partsFromSheet[0]?.cuttingListItemId,
        });
      }
    });
  });

  // 2. Server-side offcut suggestions from getOffcutSuggestions
  for (const s of suggestions) {
    if (!s?.offcut?.id) continue;
    const offcutId = s.offcut.id;
    const partEntry = {
      name: s.partName,
      dimensions: `${Math.round(s.required.lengthMm ?? 0)}×${Math.round(s.required.widthMm ?? 0)} mm`,
      cuttingListItemId: s.cuttingListItemId,
      pieceIndex: s.pieceIndex,
    };

    const existing = byId.get(offcutId);
    if (existing) {
      if (!existing.shelfLocation && s.offcut.shelfLocation) {
        existing.shelfLocation = s.offcut.shelfLocation;
      }
      if (!existing.colorCode && s.offcut.colorCode) {
        existing.colorCode = s.offcut.colorCode;
      }
      if (!existing.primaryCuttingListItemId) {
        existing.primaryCuttingListItemId = s.cuttingListItemId;
      }
      const alreadyPresent = existing.matchedParts.some(
        (mp) =>
          (mp.cuttingListItemId && mp.cuttingListItemId === partEntry.cuttingListItemId && mp.pieceIndex === partEntry.pieceIndex) ||
          (mp.name === partEntry.name && mp.pieceIndex === partEntry.pieceIndex),
      );
      if (!alreadyPresent) {
        existing.matchedParts.push(partEntry);
      }
    } else {
      byId.set(offcutId, {
        offcutId,
        barcode: s.offcut.barcode,
        materialType: s.offcut.materialType,
        colorCode: s.offcut.colorCode ?? null,
        thicknessMm: s.offcut.thicknessMm ?? undefined,
        lengthMm: s.offcut.lengthMm,
        widthMm: s.offcut.widthMm,
        shelfLocation: s.offcut.shelfLocation ?? null,
        estimatedValue: s.offcut.estimatedValue,
        matchedParts: [partEntry],
        primaryCuttingListItemId: s.cuttingListItemId,
      });
    }
  }

  return Array.from(byId.values());
}
