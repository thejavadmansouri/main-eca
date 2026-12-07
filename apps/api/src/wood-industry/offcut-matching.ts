export type OffcutGrainDirection = 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';

export interface OffcutCandidate {
  id: string;
  barcode: string;
  materialType: string;
  colorCode?: string | null;
  coreMaterial?: string | null;
  grainDirection?: string | null;
  thicknessMm?: number | null;
  lengthMm: number;
  widthMm: number;
  estimatedValue?: number | null;
  shelfLocation?: string | null;
  status?: string | null;
}

export interface OffcutPartRequirement {
  cuttingListItemId?: string | null;
  partName?: string | null;
  materialType?: string | null;
  coreMaterial?: string | null;
  colorCode?: string | null;
  grainDirection?: string | null;
  thicknessMm?: number | null;
  lengthMm?: number | null;
  widthMm?: number | null;
  clearanceMm?: number | null;
  quantity?: number | null;
}

export type OffcutFitCheckKey =
  | 'material'
  | 'coreMaterial'
  | 'colorCode'
  | 'grainDirection'
  | 'thickness'
  | 'dimensions'
  | 'clearance';

export interface OffcutFitCheck {
  key: OffcutFitCheckKey;
  label: string;
  ok: boolean;
  expected: string | number | null;
  actual: string | number | null;
}

export interface OffcutFitResult {
  ok: boolean;
  score: number;
  checks: OffcutFitCheck[];
  failedChecks: OffcutFitCheckKey[];
  clearanceMm: number;
  fitsRegular: boolean;
  fitsRotated: boolean;
  rotated: boolean;
  remainingLengthMm: number;
  remainingWidthMm: number;
  remainingRemnantMm: string;
}

const THICKNESS_TOLERANCE_MM = 0.5;

function normalize(value: string | null | undefined): string {
  return (value ?? '')
    .toString()
    .replace(/[\u200c\u200f\u200e]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function textMatches(expected: string | null | undefined, actual: string | null | undefined) {
  const a = normalize(expected);
  const b = normalize(actual);
  if (!a) return true;
  if (!b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

function normalizeGrain(value: string | null | undefined): OffcutGrainDirection {
  const grain = normalize(value).toUpperCase();
  if (grain === 'LENGTHWISE' || grain === 'LENGTH') return 'LENGTHWISE';
  if (grain === 'WIDTHWISE' || grain === 'WIDTH') return 'WIDTHWISE';
  return 'NONE';
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Pure, side-effect-free fit validator shared by suggestions and consume.
 * It intentionally never touches Prisma so callers can use it for read-only
 * previews as well as the final server-side confirmation.
 */
export function evaluateOffcutFit(
  offcut: OffcutCandidate,
  requirement: OffcutPartRequirement,
  options?: { clearanceMm?: number },
): OffcutFitResult {
  const checks: OffcutFitCheck[] = [];
  const failedChecks: OffcutFitCheckKey[] = [];
  const push = (check: OffcutFitCheck) => {
    checks.push(check);
    if (!check.ok) failedChecks.push(check.key);
  };

  const materialOk = textMatches(requirement.materialType, offcut.materialType);
  push({
    key: 'material',
    label: 'جنس و روکش',
    ok: materialOk,
    expected: requirement.materialType ?? null,
    actual: offcut.materialType,
  });

  const coreOk = textMatches(requirement.coreMaterial, offcut.coreMaterial);
  push({
    key: 'coreMaterial',
    label: 'مغز ورق',
    ok: coreOk,
    expected: requirement.coreMaterial ?? null,
    actual: offcut.coreMaterial ?? null,
  });

  const colorOk = textMatches(requirement.colorCode, offcut.colorCode);
  push({
    key: 'colorCode',
    label: 'کد رنگ',
    ok: colorOk,
    expected: requirement.colorCode ?? null,
    actual: offcut.colorCode ?? null,
  });

  const requiredGrain = normalizeGrain(requirement.grainDirection);
  const offcutGrain = normalizeGrain(offcut.grainDirection);
  const grainOk =
    requiredGrain === 'NONE' ||
    offcutGrain === requiredGrain ||
    offcutGrain === 'NONE';
  push({
    key: 'grainDirection',
    label: 'جهت رگه',
    ok: grainOk,
    expected: requiredGrain,
    actual: offcutGrain,
  });

  const requiredThickness = requirement.thicknessMm;
  const thicknessOk =
    requiredThickness == null ||
    offcut.thicknessMm == null ||
    Math.abs(Number(offcut.thicknessMm) - Number(requiredThickness)) <= THICKNESS_TOLERANCE_MM;
  push({
    key: 'thickness',
    label: 'ضخامت',
    ok: thicknessOk,
    expected: requiredThickness ?? null,
    actual: offcut.thicknessMm ?? null,
  });

  const clearanceMm = Math.max(
    0,
    Number(options?.clearanceMm ?? requirement.clearanceMm ?? 0) || 0,
  );
  const requiredLength = Number(requirement.lengthMm ?? 0);
  const requiredWidth = Number(requirement.widthMm ?? 0);
  const lengthWithClearance = requiredLength + clearanceMm;
  const widthWithClearance = requiredWidth + clearanceMm;

  const fitsRegular =
    requiredLength > 0 &&
    requiredWidth > 0 &&
    offcut.lengthMm >= lengthWithClearance &&
    offcut.widthMm >= widthWithClearance;
  const fitsRotated =
    requiredLength > 0 &&
    requiredWidth > 0 &&
    offcut.lengthMm >= widthWithClearance &&
    offcut.widthMm >= lengthWithClearance;

  let rotated = false;
  if (requiredGrain === 'LENGTHWISE') {
    rotated = false;
  } else if (requiredGrain === 'WIDTHWISE') {
    rotated = true;
  } else {
    rotated = !fitsRegular && fitsRotated;
  }
  const dimensionsOk =
    requiredLength > 0 && requiredWidth > 0
      ? requiredGrain === 'LENGTHWISE'
        ? fitsRegular
        : requiredGrain === 'WIDTHWISE'
          ? fitsRotated
          : fitsRegular || fitsRotated
      : true;

  push({
    key: 'dimensions',
    label: 'ابعاد قطعه',
    ok: dimensionsOk,
    expected:
      requiredLength > 0 && requiredWidth > 0
        ? `${requiredLength}×${requiredWidth}`
        : null,
    actual: `${offcut.lengthMm}×${offcut.widthMm}`,
  });

  push({
    key: 'clearance',
    label: 'کلیرنس برش',
    ok: clearanceMm >= 0 && dimensionsOk,
    expected: `≥ ${round(clearanceMm)} mm`,
    actual: `${round(offcut.lengthMm)}×${round(offcut.widthMm)} mm`,
  });

  const usedLength = rotated ? requiredWidth : requiredLength;
  const usedWidth = rotated ? requiredLength : requiredWidth;
  const remainingLengthMm = Math.max(0, round(offcut.lengthMm - usedLength));
  const remainingWidthMm = Math.max(0, round(offcut.widthMm - usedWidth));

  const offcutArea = Math.max(0, offcut.lengthMm * offcut.widthMm);
  const partArea = Math.max(0, requiredLength * requiredWidth);
  const utilization = offcutArea > 0 ? partArea / offcutArea : 0;
  const score = dimensionsOk
    ? Math.max(1, Math.min(100, Math.round(utilization * 85 + (offcutGrain === requiredGrain ? 15 : 0))))
    : 0;

  return {
    ok: failedChecks.length === 0,
    score,
    checks,
    failedChecks,
    clearanceMm,
    fitsRegular,
    fitsRotated,
    rotated,
    remainingLengthMm,
    remainingWidthMm,
    remainingRemnantMm: `${remainingLengthMm} × ${remainingWidthMm} mm`,
  };
}

export function requirementFromCuttingListItem(item: {
  id?: string;
  partName?: string | null;
  materialType?: string | null;
  colorCode?: string | null;
  coreMaterial?: string | null;
  grainDirection?: string | null;
  thicknessMm?: number | null;
  lengthMm?: number | null;
  widthMm?: number | null;
  quantity?: number | null;
}): OffcutPartRequirement {
  return {
    cuttingListItemId: item.id ?? null,
    partName: item.partName ?? null,
    materialType: item.materialType ?? null,
    colorCode: item.colorCode ?? null,
    coreMaterial: item.coreMaterial ?? null,
    grainDirection: item.grainDirection ?? null,
    thicknessMm: item.thicknessMm ?? null,
    lengthMm: item.lengthMm ?? null,
    widthMm: item.widthMm ?? null,
    quantity: item.quantity ?? 1,
  };
}

export function requirementFromOffcutDto(dto: {
  cuttingListItemId?: string | null;
  part?: OffcutPartRequirement | null;
  materialType?: string | null;
  coreMaterial?: string | null;
  colorCode?: string | null;
  grainDirection?: string | null;
  thicknessMm?: number | null;
  lengthMm?: number | null;
  widthMm?: number | null;
  clearanceMm?: number | null;
}): OffcutPartRequirement | null {
  const merged: OffcutPartRequirement = {
    cuttingListItemId: dto.cuttingListItemId ?? dto.part?.cuttingListItemId ?? null,
    partName: dto.part?.partName ?? null,
    materialType: dto.materialType ?? dto.part?.materialType ?? null,
    coreMaterial: dto.coreMaterial ?? dto.part?.coreMaterial ?? null,
    colorCode: dto.colorCode ?? dto.part?.colorCode ?? null,
    grainDirection: dto.grainDirection ?? dto.part?.grainDirection ?? null,
    thicknessMm: dto.thicknessMm ?? dto.part?.thicknessMm ?? null,
    lengthMm: dto.lengthMm ?? dto.part?.lengthMm ?? null,
    widthMm: dto.widthMm ?? dto.part?.widthMm ?? null,
    clearanceMm: dto.clearanceMm ?? dto.part?.clearanceMm ?? null,
  };

  const hasAnyValue = Object.entries(merged).some(([key, value]) => {
    if (key === 'quantity') return false;
    return value !== null && value !== undefined && value !== '';
  });
  return hasAnyValue ? merged : null;
}

export function normalizeOffcutBarcode(value: string | null | undefined): string {
  return (value ?? '').toString().trim();
}
