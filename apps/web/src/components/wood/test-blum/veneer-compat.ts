import { toFa } from "@/lib/format";
import type { MaterialSpec } from "@/lib/design-library/types";
import type { VeneerPiece } from "./veneer-layout";

export interface VeneerInstallMetaLike {
  continuousGrain?: boolean | null;
  grainGroupCode?: string | null;
}

export interface VeneerPieceInput {
  id: string;
  name: string;
  width: number | string | null | undefined;
  height: number | string | null | undefined;
  /** Placement rotation reported by the nesting engine, if any. */
  rotated?: boolean | null;
  /** Raw material label from the cutting row, used when no snapshot is available. */
  materialLabel?: string | null;
  materialId?: string | null;
  material?: Partial<MaterialSpec> | null;
  thickness?: number | string | null;
  grain?: string | null;
  allowRotation?: boolean | null;
  continuousGrain?: boolean | null;
  grainGroupCode?: string | null;
  barcode?: string | null;
}

const text = (value: unknown) => {
  if (value === null || value === undefined) return "";
  return String(value).trim();
};

const numericText = (value: unknown) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? String(numeric) : "";
};

const dimension = (value: unknown) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : NaN;
};

/**
 * The nesting engine reports the placed orientation. The veneer press needs the
 * physical part dimensions, so undo a placement rotation before creating a piece.
 */
export function canonicalVeneerDimensions(
  width: number | string | null | undefined,
  height: number | string | null | undefined,
  rotated?: boolean | null,
) {
  const w = dimension(width);
  const h = dimension(height);
  return rotated ? { width: h, height: w } : { width: w, height: h };
}

/**
 * Pieces may share a press bed only when every finishing attribute matches.
 * Empty and missing values are kept as distinct positions so an unspecified
 * finish never silently joins a specified one.
 */
export function veneerCompatibilityKey(input: VeneerPieceInput): string {
  const material = input.material ?? {};
  const thickness = input.thickness ?? material.thicknessMm;
  const materialIdentity = text(material.code) || text(input.materialLabel) || text(input.materialId);
  return JSON.stringify([
    materialIdentity,
    text(material.core),
    text(material.finish),
    text(material.colorSlot),
    text(material.displayColor),
    text(material.realSampleCode),
    text(material.coatingType),
    text(material.glossLevel),
    text(material.backFinish),
    numericText(thickness),
    text(input.grainGroupCode),
  ]);
}

export function veneerCompatibilityLabel(input: VeneerPieceInput): string {
  const material = input.material ?? {};
  const thickness = input.thickness ?? material.thicknessMm;
  return [
    text(material.code) || text(input.materialLabel) || text(input.materialId),
    text(material.realSampleCode),
    text(material.coatingType),
    text(material.finish),
    text(material.colorSlot) ? `رنگ ${text(material.colorSlot)}` : "",
    text(material.displayColor),
    text(material.glossLevel),
    text(material.backFinish) ? `پشت ${text(material.backFinish)}` : "",
    numericText(thickness) ? `${toFa(Number(thickness))} میل` : "",
    text(input.grainGroupCode) ? `گروه رگه ${text(input.grainGroupCode)}` : "",
  ].filter(Boolean).join(" · ");
}

/**
 * Conservative rotation rule: rotate only when the part has no directional
 * grain, does not need continuous grain, and was not explicitly locked.
 */
export function canRotateVeneerPiece(input: Pick<VeneerPieceInput, "grain" | "allowRotation" | "continuousGrain">): boolean {
  if (text(input.grain).toUpperCase() !== "NONE") return false;
  if (input.continuousGrain === true) return false;
  if (input.allowRotation === false) return false;
  return true;
}

export function buildVeneerPiece(input: VeneerPieceInput): VeneerPiece {
  const { width, height } = canonicalVeneerDimensions(input.width, input.height, input.rotated);
  return {
    id: input.id,
    name: input.name,
    width,
    height,
    group: veneerCompatibilityLabel(input),
    groupKey: veneerCompatibilityKey(input),
    allowRotation: canRotateVeneerPiece(input),
    barcode: text(input.barcode) || undefined,
  };
}
