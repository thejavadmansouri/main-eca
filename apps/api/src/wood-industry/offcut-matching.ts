import {
  doesOffcutMatchMaterial,
  evaluateOffcutFit,
  extractDecorCodes,
  normalizeColorCode,
  normalizeCoreMaterial,
  resolveOffcutThickness,
  type DoesOffcutMatchOptions,
  type MaterialRole,
  type OffcutCandidate,
  type OffcutFitCheck,
  type OffcutFitCheckKey,
  type OffcutFitResult,
  type OffcutGrainDirection,
  type OffcutPartRequirement,
  type ResolvedOffcutThickness,
  type ThicknessMeasurementStatus,
} from '@warehouse-os/wood-engine';

export {
  doesOffcutMatchMaterial,
  evaluateOffcutFit,
  extractDecorCodes,
  normalizeColorCode,
  normalizeCoreMaterial,
  resolveOffcutThickness,
  type DoesOffcutMatchOptions,
  type MaterialRole,
  type OffcutCandidate,
  type OffcutFitCheck,
  type OffcutFitCheckKey,
  type OffcutFitResult,
  type OffcutGrainDirection,
  type OffcutPartRequirement,
  type ResolvedOffcutThickness,
  type ThicknessMeasurementStatus,
};

export function requirementFromCuttingListItem(item: {
  id?: string;
  partName?: string | null;
  materialRole?: string | null;
  role?: string | null;
  materialType?: string | null;
  colorCode?: string | null;
  coreMaterial?: string | null;
  grainDirection?: string | null;
  thicknessMm?: number | null;
  thicknessToleranceMm?: number | null;
  requireCaliperVerified?: boolean | null;
  requireBendable?: boolean | null;
  lengthMm?: number | null;
  widthMm?: number | null;
  quantity?: number | null;
  designSnapshot?: unknown;
}): OffcutPartRequirement {
  const snap =
    item.designSnapshot && typeof item.designSnapshot === 'object' && !Array.isArray(item.designSnapshot)
      ? (item.designSnapshot as Record<string, any>)
      : null;

  const rawRole = (item.materialRole ?? item.role ?? snap?.materialRole ?? snap?.role ?? null) as string | null;
  const role: MaterialRole | null =
    rawRole === 'VISIBLE_FACADE' || rawRole === 'HIDDEN_SUBSTRUCTURE' || rawRole === 'LAMINATION_CORE'
      ? rawRole
      : null;

  const hasCoupledSlots = Array.isArray(snap?.slotCouplings) && snap.slotCouplings.length > 0;

  return {
    cuttingListItemId: item.id ?? null,
    partName: item.partName ?? null,
    role,
    materialType: item.materialType ?? null,
    colorCode:
      item.colorCode ??
      (typeof snap?.material?.colorCode === 'string' ? snap.material.colorCode : null) ??
      (typeof snap?.params?.ralCode === 'string' ? snap.params.ralCode : null) ??
      null,
    coreMaterial:
      item.coreMaterial ??
      (typeof snap?.coreMaterial === 'string' ? snap.coreMaterial : null) ??
      (typeof snap?.material?.core === 'string' ? snap.material.core : null) ??
      null,
    grainDirection: item.grainDirection ?? null,
    thicknessMm: item.thicknessMm ?? null,
    thicknessToleranceMm: item.thicknessToleranceMm ?? null,
    requireCaliperVerified:
      item.requireCaliperVerified ??
      (typeof snap?.requireCaliperVerified === 'boolean' ? snap.requireCaliperVerified : null) ??
      (hasCoupledSlots ? true : null),
    requireBendable:
      item.requireBendable ??
      (typeof snap?.requireBendable === 'boolean' ? snap.requireBendable : null),
    lengthMm: item.lengthMm ?? null,
    widthMm: item.widthMm ?? null,
    quantity: item.quantity ?? 1,
    allowOffcut: typeof snap?.allowOffcut === 'boolean' ? snap.allowOffcut : null,
  };
}

export function requirementFromOffcutDto(dto: {
  cuttingListItemId?: string | null;
  part?: OffcutPartRequirement | null;
  role?: MaterialRole | null;
  materialType?: string | null;
  coreMaterial?: string | null;
  colorCode?: string | null;
  grainDirection?: string | null;
  thicknessMm?: number | null;
  thicknessToleranceMm?: number | null;
  requireCaliperVerified?: boolean | null;
  requireBendable?: boolean | null;
  lengthMm?: number | null;
  widthMm?: number | null;
  clearanceMm?: number | null;
  allowOffcut?: boolean | null;
}): OffcutPartRequirement | null {
  const merged: OffcutPartRequirement = {
    cuttingListItemId: dto.cuttingListItemId ?? dto.part?.cuttingListItemId ?? null,
    partName: dto.part?.partName ?? null,
    role: dto.role ?? dto.part?.role ?? null,
    materialType: dto.materialType ?? dto.part?.materialType ?? null,
    coreMaterial: dto.coreMaterial ?? dto.part?.coreMaterial ?? null,
    colorCode: dto.colorCode ?? dto.part?.colorCode ?? null,
    grainDirection: dto.grainDirection ?? dto.part?.grainDirection ?? null,
    thicknessMm: dto.thicknessMm ?? dto.part?.thicknessMm ?? null,
    thicknessToleranceMm: dto.thicknessToleranceMm ?? dto.part?.thicknessToleranceMm ?? null,
    requireCaliperVerified: dto.requireCaliperVerified ?? dto.part?.requireCaliperVerified ?? null,
    requireBendable: dto.requireBendable ?? dto.part?.requireBendable ?? null,
    lengthMm: dto.lengthMm ?? dto.part?.lengthMm ?? null,
    widthMm: dto.widthMm ?? dto.part?.widthMm ?? null,
    clearanceMm: dto.clearanceMm ?? dto.part?.clearanceMm ?? null,
    allowOffcut: dto.allowOffcut ?? dto.part?.allowOffcut ?? null,
  };

  const hasAnyValue = Object.entries(merged).some(([key, value]) => {
    if (key === 'quantity') return false;
    return value !== null && value !== undefined && value !== '';
  });
  return hasAnyValue ? merged : null;
}

export function normalizeOffcutBarcode(value: string | null | undefined): string {
  return (value ?? '')
    .toString()
    .trim()
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660));
}
