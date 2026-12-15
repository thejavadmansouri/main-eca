import { z } from 'zod';
import { positiveMm } from '../validation/geometry-validation.js';

export const materialRoleSchema = z.enum(['VISIBLE_FACADE', 'HIDDEN_SUBSTRUCTURE', 'LAMINATION_CORE']);
export const MaterialRole = materialRoleSchema.enum;
export type MaterialRole = z.infer<typeof materialRoleSchema>;

// An absent measurement cannot be inferred from a catalogue or database default.
export const thicknessSchema = z.discriminatedUnion('measurementStatus', [
  z.strictObject({
    measurementStatus: z.literal('UNVERIFIED'),
    nominalThicknessMm: positiveMm.nullable(),
    measuredThicknessMm: z.null(),
  }),
  z.strictObject({
    measurementStatus: z.literal('NOMINAL_ONLY'),
    nominalThicknessMm: positiveMm,
    measuredThicknessMm: z.null(),
  }),
  z.strictObject({
    measurementStatus: z.literal('CALIPER_VERIFIED'),
    nominalThicknessMm: positiveMm.nullable(),
    measuredThicknessMm: positiveMm,
  }),
]);
export type Thickness = z.infer<typeof thicknessSchema>;

export type ThicknessMeasurementStatus = Thickness['measurementStatus'];
export type OffcutGrainDirection = 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';
export type CanonicalCoreMaterial =
  | 'PARTICLEBOARD'
  | 'STRUCTURAL_MDF'
  | 'HDF'
  | 'PLYWOOD'
  | 'OTHER';

export interface OffcutThicknessInput {
  measurementStatus?: ThicknessMeasurementStatus | string | null;
  nominalThicknessMm?: number | null;
  measuredThicknessMm?: number | null;
  thicknessMm?: number | null;
}

export interface ResolvedOffcutThickness {
  measurementStatus: ThicknessMeasurementStatus;
  nominalThicknessMm: number | null;
  measuredThicknessMm: number | null;
  effectiveThicknessMm: number | null;
}

export interface OffcutCandidate extends OffcutThicknessInput {
  id: string;
  barcode?: string;
  materialId?: string | null;
  materialType: string;
  colorCode?: string | null;
  coreMaterial?: string | null;
  grainDirection?: string | null;
  isBendable?: boolean | null;
  lengthMm: number;
  widthMm: number;
  estimatedValue?: number | null;
  shelfLocation?: string | null;
  status?: string | null;
}

export interface OffcutPartRequirement {
  cuttingListItemId?: string | null;
  partName?: string | null;
  role?: MaterialRole | null;
  materialId?: string | null;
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
  quantity?: number | null;
  allowOffcut?: boolean | null;
}

export type OffcutFitCheckKey =
  | 'material'
  | 'coreMaterial'
  | 'colorCode'
  | 'grainDirection'
  | 'thickness'
  | 'bendability'
  | 'dimensions'
  | 'clearance'
  | 'offcutPolicy';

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
  fitScore: number;
  role: MaterialRole;
  resolvedThickness: ResolvedOffcutThickness;
  checks: OffcutFitCheck[];
  failedChecks: OffcutFitCheckKey[];
  reason: string | null;
  clearanceMm: number;
  fitsRegular: boolean;
  fitsWithoutRotation: boolean;
  fitsRotated: boolean;
  fitsWithRotation: boolean;
  rotated: boolean;
  remainingLengthMm: number;
  remainingWidthMm: number;
  remainingRemnantMm: string;
}

export interface DoesOffcutMatchOptions {
  role?: MaterialRole;
  coreMaterial?: string | null;
  requireCaliperVerified?: boolean;
  requireBendable?: boolean;
}

const DEFAULT_THICKNESS_TOLERANCE_MM = 0.5;

const MATERIAL_SYNONYMS: Record<string, string[]> = {
  white_16: ['سفید', 'صابونی', 'white'],
  oak_18: ['بلوط', 'oak'],
  walnut_18: ['گردو', 'walnut'],
  walnut_16: ['گردو', 'walnut'],
  highgloss_16: ['هایگلاس', 'براق', 'highgloss', 'high_gloss'],
  high_gloss_16: ['هایگلاس', 'براق', 'highgloss', 'high_gloss'],
  raw_mdf_16: ['خام', 'ممبران', 'raw'],
  fiber_3: ['فیبر', 'پشت', 'fiber'],
  fiber_4: ['فیبر', 'پشت', 'fiber'],
};

const COLOR_FAMILY_KEYWORDS: Record<string, string[]> = {
  white: ['سفید', 'صابونی', 'برفی', 'white', 'snow'],
  oak: ['بلوط', 'اوک', 'oak'],
  walnut: ['گردویی', 'گردو', 'والنات', 'walnut'],
  gray: ['طوسی', 'خاکستری', 'انتراسیت', 'دودی', 'gray', 'grey', 'anthracite'],
  black: ['مشکی', 'سیاه', 'black'],
  cream: ['کرم', 'بژ', 'استخوانی', 'صدفی', 'شیری', 'cream', 'beige', 'ivory'],
  brown: ['قهوهای', 'فندقی', 'کاج', 'راش', 'ملچ', 'brown', 'beech', 'pine'],
  green: ['سبز', 'یشمی', 'زیتونی', 'پستهای', 'green', 'olive'],
  blue: ['ابی', 'سرمهای', 'فیروزهای', 'blue', 'navy', 'turquoise'],
};

const BOARD_FAMILY_KEYWORDS: Record<string, string[]> = {
  highgloss: ['هایگلاس', 'براق', 'highgloss'],
  raw: ['خام', 'ممبران', 'raw', 'membrane'],
  fiber: ['فیبر', 'پشتبند', 'پشت', 'fiber', 'hdf'],
  particleboard: ['نئوپان', 'particleboard', 'chipboard'],
  plywood: ['پلایوود', 'تختهسهلا', 'plywood'],
};

function toAsciiDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

function canonicalizeText(value?: string | null): string {
  return toAsciiDigits(String(value ?? ''))
    .toLowerCase()
    .replace(/[\u200c\u200f\u200e\u0640]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ام\s*دی\s*اف/g, 'mdf')
    .replace(/امدی\s*اف/g, 'mdf')
    .replace(/های\s*گلاس/g, 'highgloss')
    .replace(/پلای\s*وود/g, 'پلایوود')
    .replace(/تخته\s*سه\s*لا/g, 'تختهسهلا')
    .replace(/پشت\s*بند/g, 'پشتبند')
    .replace(/میلی\s*متر/g, 'mm')
    .replace(/میل/g, 'mm');
}

function normalizeCompact(value?: string | null): string {
  return canonicalizeText(value).replace(/[\s\-_().\/\\,:;]+/g, '');
}

function normalizeWhitespace(value?: string | null): string {
  return canonicalizeText(value).replace(/\s+/g, ' ').trim();
}

function stripThicknessText(value?: string | null, thickness?: number): string {
  let src = canonicalizeText(value);
  src = src.replace(/ضخامت\s*\d+(?:\.\d+)?\s*(?:mm)?/g, ' ');
  src = src.replace(/\d+(?:\.\d+)?\s*mm/g, ' ');
  if (thickness != null && Number.isFinite(thickness)) {
    const tInt = String(Math.round(thickness));
    src = src.replace(new RegExp(`(^|[\\s\\-_().\\/\\\\,:;])${tInt}(?=$|[\\s\\-_().\\/\\\\,:;])`, 'g'), ' ');
  }
  return src.replace(/[\s\-_().\/\\,:;]+/g, '');
}

export function normalizeMaterialId(id?: string | null): string {
  const s = canonicalizeText(id).replace(/[\s-]+/g, '_').trim();
  if (!s) return '';
  if (s === 'mdf_white_16' || s === 'white16') return 'white_16';
  if (s === 'high_gloss_16') return 'highgloss_16';
  return s;
}

/**
 * Extracts exact normalized decor/color codes (e.g. `A12`, `W101`, `RAL 7035` -> `ral7035`)
 * without substring ambiguity (`a12` never equals `a123`).
 */
export function extractDecorCodes(value?: string | null): Set<string> {
  const codes = new Set<string>();
  const src = canonicalizeText(value);
  if (!src) return codes;

  // Strip standalone thickness expressions (e.g. "16mm", "16 mm", "16 میل" -> "16 mm", "3.2mm")
  const cleaned = src
    .replace(/ضخامت\s*\d+(?:\.\d+)?\s*(?:mm|cm)?/g, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*(?:mm|cm)\b/g, ' ');

  // RAL codes: e.g. "RAL 7035", "RAL-7035"
  for (const m of cleaned.matchAll(/\bral\s*[-_]?\s*(\d{3,5})\b/g)) {
    codes.add(`ral${m[1]}`);
  }

  // Alphanumeric decor codes: e.g. "A12", "A123", "A12-B", "A12_B2", "W101", "H1180", "U708"
  for (const m of cleaned.matchAll(/\b([a-z]{1,4}\s*[-_]?\s*\d{1,5}(?:[-_]?[a-z]{1,3}\d{0,2}|[-_]\d{1,4})?)\b/g)) {
    const compact = m[1]!.replace(/[\s\-_]/g, '');
    if (/^(?:mdf|hdf|pb)\d{1,2}(?:mm|cm)?$/.test(compact)) continue;
    if (/^\d+(?:mm|cm)$/.test(compact)) continue;
    if (compact.startsWith('ral') && /^ral\d{3,5}$/.test(compact)) continue;
    codes.add(compact);
  }

  return codes;
}

export function normalizeColorCode(value?: string | null): string {
  const trimmed = normalizeWhitespace(value);
  if (!trimmed) return '';
  const decor = extractDecorCodes(trimmed);
  if (decor.size === 1 && trimmed.replace(/[\s\-_]/g, '') === [...decor][0]) {
    return [...decor][0]!;
  }
  return trimmed;
}

function extractFamilyMatches(compactText: string, table: Record<string, string[]>): Set<string> {
  const result = new Set<string>();
  if (!compactText) return result;
  for (const [family, keywords] of Object.entries(table)) {
    if (keywords.some((kw) => compactText.includes(normalizeCompact(kw)))) {
      result.add(family);
    }
  }
  return result;
}

function setsIntersect(a: Set<string>, b: Set<string>): boolean {
  for (const item of a) {
    if (b.has(item)) return true;
  }
  return false;
}

export function normalizeCoreMaterial(
  coreMaterial?: string | null,
  materialType?: string | null,
): CanonicalCoreMaterial | null {
  const combined = normalizeCompact([coreMaterial, materialType].filter(Boolean).join(' '));
  if (!combined) return null;

  if (combined.includes('particleboard') || combined.includes('chipboard') || combined.includes('نئوپان')) {
    return 'PARTICLEBOARD';
  }
  if (combined.includes('plywood') || combined.includes('پلایوود') || combined.includes('تختهسهلا')) {
    return 'PLYWOOD';
  }
  if (combined.includes('hdf') || combined.includes('fiber') || combined.includes('فیبر') || combined.includes('پشتبند')) {
    return 'HDF';
  }
  if (
    combined.includes('structuralmdf') ||
    combined.includes('mdf') ||
    combined.includes('highgloss') ||
    combined.includes('هایگلاس') ||
    combined.includes('raw') ||
    combined.includes('خام') ||
    combined.includes('ممبران')
  ) {
    return 'STRUCTURAL_MDF';
  }
  return 'OTHER';
}

function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/**
 * Resolves offcut thickness and measurement status without inventing silent `16mm` defaults.
 * Legacy payloads omitting `measurementStatus` but carrying numeric `thicknessMm` resolve as `NOMINAL_ONLY`.
 */
export function resolveOffcutThickness(input: OffcutThicknessInput): ResolvedOffcutThickness {
  const rawStatus = input.measurementStatus;
  const nom = isPositiveFinite(input.nominalThicknessMm)
    ? input.nominalThicknessMm
    : isPositiveFinite(input.thicknessMm)
      ? input.thicknessMm
      : null;
  const meas = isPositiveFinite(input.measuredThicknessMm) ? input.measuredThicknessMm : null;

  if (rawStatus === 'UNVERIFIED') {
    return {
      measurementStatus: 'UNVERIFIED',
      nominalThicknessMm: nom,
      measuredThicknessMm: null,
      effectiveThicknessMm: null,
    };
  }

  if (rawStatus === 'CALIPER_VERIFIED') {
    if (meas !== null) {
      return {
        measurementStatus: 'CALIPER_VERIFIED',
        nominalThicknessMm: nom,
        measuredThicknessMm: meas,
        effectiveThicknessMm: meas,
      };
    }
    return {
      measurementStatus: 'UNVERIFIED',
      nominalThicknessMm: nom,
      measuredThicknessMm: null,
      effectiveThicknessMm: null,
    };
  }

  if (rawStatus === 'NOMINAL_ONLY') {
    if (nom !== null) {
      return {
        measurementStatus: 'NOMINAL_ONLY',
        nominalThicknessMm: nom,
        measuredThicknessMm: null,
        effectiveThicknessMm: nom,
      };
    }
    return {
      measurementStatus: 'UNVERIFIED',
      nominalThicknessMm: null,
      measuredThicknessMm: null,
      effectiveThicknessMm: null,
    };
  }

  // Legacy payloads without explicit measurementStatus
  if (meas !== null) {
    return {
      measurementStatus: 'CALIPER_VERIFIED',
      nominalThicknessMm: nom,
      measuredThicknessMm: meas,
      effectiveThicknessMm: meas,
    };
  }
  if (nom !== null) {
    return {
      measurementStatus: 'NOMINAL_ONLY',
      nominalThicknessMm: nom,
      measuredThicknessMm: null,
      effectiveThicknessMm: nom,
    };
  }
  return {
    measurementStatus: 'UNVERIFIED',
    nominalThicknessMm: null,
    measuredThicknessMm: null,
    effectiveThicknessMm: null,
  };
}

function normalizeGrain(value: string | null | undefined): OffcutGrainDirection {
  const grain = normalizeWhitespace(value).toUpperCase();
  if (grain === 'LENGTHWISE' || grain === 'LENGTH' || grain === 'VERTICAL') return 'LENGTHWISE';
  if (grain === 'WIDTHWISE' || grain === 'WIDTH' || grain === 'HORIZONTAL') return 'WIDTHWISE';
  return 'NONE';
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function colorsMatchExact(
  expectedColor: string | null | undefined,
  actualColor: string | null | undefined,
  expectedMaterialContext?: string | null,
  actualMaterialContext?: string | null,
): boolean {
  const expRaw = normalizeWhitespace(expectedColor);
  const actRaw = normalizeWhitespace(actualColor);
  const expCombined = [expectedColor, expectedMaterialContext].filter(Boolean).join(' ');
  const actCombined = [actualColor, actualMaterialContext].filter(Boolean).join(' ');

  if (!expRaw && !normalizeWhitespace(expectedMaterialContext)) return true;

  const expDecor = extractDecorCodes(expectedColor);
  const actDecor = extractDecorCodes(actualColor);
  const expCombinedDecor = extractDecorCodes(expCombined);
  const actCombinedDecor = extractDecorCodes(actCombined);

  // If explicit colorCode decor codes exist on both, require exact set intersection (A12 !== A123)
  if (expDecor.size > 0 && actDecor.size > 0) {
    return setsIntersect(expDecor, actDecor);
  }
  if (expCombinedDecor.size > 0 && actCombinedDecor.size > 0) {
    return setsIntersect(expCombinedDecor, actCombinedDecor);
  }

  // If explicit colorCode values exist on both, never let materialType context override a direct color-family conflict
  if (expRaw && actRaw) {
    const expDirectFamilies = extractFamilyMatches(normalizeCompact(expRaw), COLOR_FAMILY_KEYWORDS);
    const actDirectFamilies = extractFamilyMatches(normalizeCompact(actRaw), COLOR_FAMILY_KEYWORDS);
    if (expDirectFamilies.size > 0 && actDirectFamilies.size > 0) {
      if (!setsIntersect(expDirectFamilies, actDirectFamilies)) {
        return false;
      }
      return true;
    }
    if (expDirectFamilies.size > 0 && actDirectFamilies.size === 0) {
      return false;
    }
    if (expDirectFamilies.size === 0 && actDirectFamilies.size > 0) {
      return false;
    }
  }

  // If expected explicitly carries a decor code (like A12) and actual has none, only match if color family matches
  // or reject when expected was an explicit code without color family
  const expColorFamilies = extractFamilyMatches(normalizeCompact(expCombined), COLOR_FAMILY_KEYWORDS);
  const actColorFamilies = extractFamilyMatches(normalizeCompact(actCombined), COLOR_FAMILY_KEYWORDS);

  if (expDecor.size > 0 && expColorFamilies.size === 0) {
    return false;
  }

  if (expColorFamilies.size > 0 && actColorFamilies.size > 0) {
    return setsIntersect(expColorFamilies, actColorFamilies);
  }

  if (expColorFamilies.size > 0 && actColorFamilies.size === 0) {
    return false;
  }
  if (expColorFamilies.size === 0 && actColorFamilies.size > 0 && expRaw) {
    return false;
  }

  if (!expRaw) return true;
  if (!actRaw) return false;

  if (normalizeColorCode(expRaw) === normalizeColorCode(actRaw)) {
    return true;
  }

  // Token-level equality (never raw substring `.includes` on alphanumeric codes!)
  const expTokens = expRaw.split(/[\s\-_/]+/).filter(Boolean);
  const actTokens = new Set(actRaw.split(/[\s\-_/]+/).filter(Boolean));
  if (expTokens.length > 0 && expTokens.every(t => actTokens.has(t))) {
    return true;
  }
  const actTokenList = [...actTokens];
  const expTokenSet = new Set(expTokens);
  if (actTokenList.length > 0 && actTokenList.every(t => expTokenSet.has(t))) {
    return true;
  }

  return false;
}

function materialsMatch(
  expectedMaterial: string | null | undefined,
  actualMaterial: string | null | undefined,
  expectedThickness?: number | null,
  expectedColor?: string | null,
  actualColor?: string | null,
): boolean {
  const expNorm = normalizeCompact(expectedMaterial);
  const actNorm = normalizeCompact(actualMaterial);
  if (!expNorm) return true;
  if (!actNorm) return false;

  const expDecor = extractDecorCodes(expectedMaterial);
  const actDecor = extractDecorCodes(actualMaterial);
  const actCombinedDecor = extractDecorCodes([actualMaterial, actualColor].filter(Boolean).join(' '));
  if (expDecor.size > 0) {
    if (actDecor.size > 0 && !setsIntersect(expDecor, actDecor)) {
      return false;
    }
    if (actDecor.size === 0 && (actCombinedDecor.size === 0 || !setsIntersect(expDecor, actCombinedDecor))) {
      return false;
    }
  }

  const expBoard = extractFamilyMatches(expNorm, BOARD_FAMILY_KEYWORDS);
  const actBoard = extractFamilyMatches(actNorm, BOARD_FAMILY_KEYWORDS);
  if (expBoard.has('highgloss') !== actBoard.has('highgloss')) return false;
  if (expBoard.has('raw') !== actBoard.has('raw')) return false;
  if (expBoard.has('fiber') !== actBoard.has('fiber')) return false;
  if (expBoard.has('particleboard') !== actBoard.has('particleboard')) return false;
  if (expBoard.has('plywood') !== actBoard.has('plywood')) return false;

  const expColor = extractFamilyMatches(expNorm, COLOR_FAMILY_KEYWORDS);
  const actColor = extractFamilyMatches(actNorm, COLOR_FAMILY_KEYWORDS);
  if (expColor.size > 0 && actColor.size > 0 && !setsIntersect(expColor, actColor)) {
    return false;
  }

  const expCore = normalizeCoreMaterial(null, expectedMaterial);
  const actCore = normalizeCoreMaterial(null, actualMaterial);
  if (expCore && actCore && expCore !== actCore) return false;

  if (expNorm === actNorm) return true;
  const expStripped = stripThicknessText(expectedMaterial, expectedThickness ?? undefined);
  const actStripped = stripThicknessText(actualMaterial, expectedThickness ?? undefined);
  if (expStripped && actStripped && expStripped === actStripped) return true;

  if (expColor.size > 0 && actColor.size > 0 && setsIntersect(expColor, actColor)) {
    return true;
  }
  if (expDecor.size > 0 && actCombinedDecor.size > 0 && setsIntersect(expDecor, actCombinedDecor)) {
    return true;
  }
  if (expCore && actCore && expCore === actCore && expColor.size === 0 && actColor.size === 0 && expDecor.size === 0 && actDecor.size === 0) {
    return true;
  }

  const expWithoutDecor = normalizeCompact(
    [expectedMaterial].join(' ').replace(/\b(?:ral\s*[-_]?\s*\d{3,5}|[a-z]{1,4}\s*[-_]?\s*\d{1,5}(?:[-_]?[a-z]{1,3}\d{0,2}|[-_]\d{1,4})?)\b/gi, ''),
  );
  if (expWithoutDecor && expWithoutDecor === actNorm && (!expectedColor || actCombinedDecor.size > 0)) {
    return true;
  }

  return false;
}

function coresMatch(
  expectedCore: string | null | undefined,
  actualCore: string | null | undefined,
  expectedMaterial: string | null | undefined,
  actualMaterial: string | null | undefined,
  role: MaterialRole,
): boolean {
  const reqCore = normalizeCoreMaterial(expectedCore, expectedMaterial);
  const offCore = normalizeCoreMaterial(actualCore, actualMaterial);

  if (role === 'HIDDEN_SUBSTRUCTURE') {
    // Hidden structural parts accept MDF / PLYWOOD, never PARTICLEBOARD or HDF when structural MDF/PLYWOOD is needed
    if (offCore === 'PARTICLEBOARD' && reqCore !== 'PARTICLEBOARD') return false;
    if (offCore === 'HDF' && reqCore !== 'HDF') return false;
    if (reqCore && offCore && expectedCore) {
      return reqCore === offCore;
    }
    return true;
  }

  if (!reqCore) {
    if (expectedCore && actualCore) {
      return normalizeCompact(expectedCore) === normalizeCompact(actualCore);
    }
    return true;
  }
  if (!offCore) return !expectedCore;
  return reqCore === offCore;
}

function isOffcutBendable(
  offcut: OffcutCandidate,
  resolvedThickness: ResolvedOffcutThickness,
): boolean {
  if (offcut.isBendable === true) return true;
  if (offcut.isBendable === false) return false;

  const combined = normalizeCompact([offcut.coreMaterial, offcut.materialType].filter(Boolean).join(' '));
  if (combined.includes('bendable') || combined.includes('flex') || combined.includes('خمش') || combined.includes('منعطف') || combined.includes('kerf')) {
    return true;
  }
  const core = normalizeCoreMaterial(offcut.coreMaterial, offcut.materialType);
  if (
    resolvedThickness.effectiveThicknessMm !== null &&
    resolvedThickness.effectiveThicknessMm <= 5 &&
    core !== 'PARTICLEBOARD'
  ) {
    return true;
  }
  return false;
}

/**
 * Pure, side-effect-free 3-role offcut evaluator shared across `packages/wood-engine`,
 * `apps/api`, and `apps/web`.
 */
export function evaluateOffcutFit(
  offcut: OffcutCandidate,
  requirement: OffcutPartRequirement,
  options?: { clearanceMm?: number },
): OffcutFitResult {
  const role: MaterialRole = requirement.role ?? 'VISIBLE_FACADE';
  const checks: OffcutFitCheck[] = [];
  const failedChecks: OffcutFitCheckKey[] = [];
  const push = (check: OffcutFitCheck) => {
    checks.push(check);
    if (!check.ok) failedChecks.push(check.key);
  };

  const resolvedThickness = resolveOffcutThickness(offcut);

  if (requirement.allowOffcut === false) {
    push({
      key: 'offcutPolicy',
      label: 'سیاست مصرف پرتی',
      ok: false,
      expected: 'مجاز',
      actual: 'ممنوع (allowOffcut=false)',
    });
  }

  // 1. Material & surface check (relaxed on HIDDEN_SUBSTRUCTURE and LAMINATION_CORE)
  let materialOk = true;
  if (role === 'VISIBLE_FACADE') {
    materialOk = materialsMatch(
      requirement.materialType,
      offcut.materialType,
      requirement.thicknessMm,
      requirement.colorCode,
      offcut.colorCode,
    );
  } else if (role === 'LAMINATION_CORE') {
    const reqCore = normalizeCoreMaterial(requirement.coreMaterial, requirement.materialType);
    const offCore = normalizeCoreMaterial(offcut.coreMaterial, offcut.materialType);
    materialOk = !reqCore || !offCore || reqCore === offCore;
  }
  push({
    key: 'material',
    label: 'جنس و روکش',
    ok: materialOk,
    expected: requirement.materialType ?? null,
    actual: offcut.materialType,
  });

  // 2. Core / structural material check (strictly prevents PARTICLEBOARD <-> STRUCTURAL_MDF mixing)
  const coreOk = coresMatch(
    requirement.coreMaterial,
    offcut.coreMaterial,
    requirement.materialType,
    offcut.materialType,
    role,
  );
  push({
    key: 'coreMaterial',
    label: 'مغز ورق',
    ok: coreOk,
    expected: requirement.coreMaterial ?? null,
    actual: offcut.coreMaterial ?? null,
  });

  // 3. Color / decor code check (exact normalized code equality; skipped for HIDDEN_SUBSTRUCTURE & LAMINATION_CORE)
  const colorOk = role === 'VISIBLE_FACADE'
    ? colorsMatchExact(requirement.colorCode, offcut.colorCode, requirement.materialType, offcut.materialType)
    : true;
  push({
    key: 'colorCode',
    label: 'کد رنگ',
    ok: colorOk,
    expected: requirement.colorCode ?? null,
    actual: offcut.colorCode ?? null,
  });

  // 4. Grain direction check (ignored for HIDDEN_SUBSTRUCTURE & LAMINATION_CORE)
  const requiredGrain = role === 'VISIBLE_FACADE' ? normalizeGrain(requirement.grainDirection) : 'NONE';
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

  // 5. Thickness & caliper verification check (never infers 16mm when UNVERIFIED / missing)
  const toleranceMm = requirement.thicknessToleranceMm ?? DEFAULT_THICKNESS_TOLERANCE_MM;
  const requireCaliper = Boolean(requirement.requireCaliperVerified);
  let thicknessOk = true;
  if (resolvedThickness.measurementStatus === 'UNVERIFIED' || resolvedThickness.effectiveThicknessMm === null) {
    thicknessOk = false;
  } else if (requireCaliper && resolvedThickness.measurementStatus !== 'CALIPER_VERIFIED') {
    thicknessOk = false;
  } else if (requirement.thicknessMm != null) {
    thicknessOk = Math.abs(resolvedThickness.effectiveThicknessMm - Number(requirement.thicknessMm)) <= toleranceMm;
  }
  push({
    key: 'thickness',
    label: 'ضخامت',
    ok: thicknessOk,
    expected: requirement.thicknessMm ?? null,
    actual: resolvedThickness.effectiveThicknessMm,
  });

  // 6. Bendability check (mandatory for LAMINATION_CORE or explicit requireBendable)
  const needsBendable = role === 'LAMINATION_CORE' || Boolean(requirement.requireBendable);
  const bendableOk = needsBendable ? isOffcutBendable(offcut, resolvedThickness) : true;
  if (needsBendable) {
    push({
      key: 'bendability',
      label: 'قابلیت خمش',
      ok: bendableOk,
      expected: 'BENDABLE',
      actual: bendableOk ? 'BENDABLE' : 'RIGID',
    });
  }

  // 7. Dimensions & clearance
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
    expected: `≥ ${round1(clearanceMm)} mm`,
    actual: `${round1(offcut.lengthMm)}×${round1(offcut.widthMm)} mm`,
  });

  const usedLength = rotated ? requiredWidth : requiredLength;
  const usedWidth = rotated ? requiredLength : requiredWidth;
  const remainingLengthMm = Math.max(0, round1(offcut.lengthMm - usedLength));
  const remainingWidthMm = Math.max(0, round1(offcut.widthMm - usedWidth));

  const offcutArea = Math.max(0, offcut.lengthMm * offcut.widthMm);
  const partArea = Math.max(0, requiredLength * requiredWidth);
  const utilization = offcutArea > 0 ? partArea / offcutArea : 0;
  const score = dimensionsOk && failedChecks.length === 0
    ? Math.max(1, Math.min(100, Math.round(utilization * 85 + (offcutGrain === requiredGrain ? 15 : 0))))
    : 0;

  return {
    ok: failedChecks.length === 0,
    score,
    fitScore: score,
    role,
    resolvedThickness,
    checks,
    failedChecks,
    reason: failedChecks.length > 0 ? `Failed checks: ${failedChecks.join(', ')}` : null,
    clearanceMm,
    fitsRegular,
    fitsWithoutRotation: fitsRegular,
    fitsRotated,
    fitsWithRotation: fitsRotated,
    rotated,
    remainingLengthMm,
    remainingWidthMm,
    remainingRemnantMm: `${remainingLengthMm} × ${remainingWidthMm} mm`,
  };
}

/**
 * Unified Web/Nesting offcut-to-material matcher backed by the same exact decor-code,
 * core-material, thickness verification, and 3-role rules as `evaluateOffcutFit`.
 */
export function doesOffcutMatchMaterial(
  offcut: OffcutCandidate,
  matId: string,
  matLabel: string,
  thickness: number,
  options: DoesOffcutMatchOptions = {},
): boolean {
  if (offcut.status && offcut.status !== 'AVAILABLE') return false;
  if (offcut.lengthMm < 100 || offcut.widthMm < 100) return false;

  const role: MaterialRole = options.role ?? 'VISIBLE_FACADE';
  const resolvedThickness = resolveOffcutThickness(offcut);
  if (resolvedThickness.measurementStatus === 'UNVERIFIED' || resolvedThickness.effectiveThicknessMm === null) {
    return false;
  }
  if (options.requireCaliperVerified && resolvedThickness.measurementStatus !== 'CALIPER_VERIFIED') {
    return false;
  }
  if (Math.abs(resolvedThickness.effectiveThicknessMm - thickness) > DEFAULT_THICKNESS_TOLERANCE_MM) {
    return false;
  }

  // Core separation across all 3 roles (PARTICLEBOARD !== STRUCTURAL_MDF)
  const normalizedTargetMatId = normalizeMaterialId(matId);
  const offCore = normalizeCoreMaterial(offcut.coreMaterial, offcut.materialType);
  const reqCore = normalizeCoreMaterial(options.coreMaterial, matLabel);
  if (role === 'HIDDEN_SUBSTRUCTURE') {
    if (offCore === 'PARTICLEBOARD' && reqCore !== 'PARTICLEBOARD') return false;
    if (offCore === 'HDF' && reqCore !== 'HDF') return false;
    if (options.coreMaterial && reqCore && offCore && reqCore !== offCore) return false;
    return true;
  }
  if (reqCore && offCore && reqCore !== offCore) {
    return false;
  }

  if (role === 'LAMINATION_CORE') {
    return isOffcutBendable(offcut, resolvedThickness);
  }
  if (options.requireBendable && !isOffcutBendable(offcut, resolvedThickness)) {
    return false;
  }

  const offCombinedSource = [offcut.materialType, offcut.colorCode].filter(Boolean).join(' ');
  const offCombinedCompact = normalizeCompact(offCombinedSource);
  const offTypeStripped = stripThicknessText(offcut.materialType, thickness);
  const offCombinedStripped = stripThicknessText(offCombinedSource, thickness);

  const labelCompact = normalizeCompact(matLabel);
  const labelStripped = stripThicknessText(matLabel, thickness);

  const offColorFamilies = extractFamilyMatches(offCombinedCompact, COLOR_FAMILY_KEYWORDS);
  const offBoardFamilies = extractFamilyMatches(offCombinedCompact, BOARD_FAMILY_KEYWORDS);

  let partColorFamilies = extractFamilyMatches(labelCompact, COLOR_FAMILY_KEYWORDS);
  let partBoardFamilies = extractFamilyMatches(labelCompact, BOARD_FAMILY_KEYWORDS);

  const synonyms = MATERIAL_SYNONYMS[normalizedTargetMatId] ?? [];
  if (partColorFamilies.size === 0 && partBoardFamilies.size === 0 && synonyms.length > 0) {
    const synCombined = synonyms.map(normalizeCompact).join(' ');
    const isExplicitCatalogId = !labelStripped || labelStripped === normalizeCompact(normalizedTargetMatId);
    if (isExplicitCatalogId) {
      partColorFamilies = extractFamilyMatches(synCombined, COLOR_FAMILY_KEYWORDS);
      partBoardFamilies = extractFamilyMatches(synCombined, BOARD_FAMILY_KEYWORDS);
    }
  }

  // Exact decor code check (A12 !== A123)
  const offDecorCodes = extractDecorCodes(offCombinedSource);
  const partDecorCodes = extractDecorCodes(matLabel);
  if (offDecorCodes.size > 0 && partDecorCodes.size > 0) {
    if (!setsIntersect(offDecorCodes, partDecorCodes)) {
      return false;
    }
  }
  const offExplicitColorDecor = extractDecorCodes(offcut.colorCode);
  if (offExplicitColorDecor.size > 0 && partDecorCodes.size > 0 && !setsIntersect(offExplicitColorDecor, partDecorCodes)) {
    return false;
  }

  // Color family conflict prevention
  if (partColorFamilies.size > 0 && offColorFamilies.size > 0 && !setsIntersect(partColorFamilies, offColorFamilies)) {
    return false;
  }

  // Board surface/type separation
  if (partBoardFamilies.has('fiber') !== offBoardFamilies.has('fiber')) return false;
  if (partBoardFamilies.has('highgloss') !== offBoardFamilies.has('highgloss')) return false;
  if (partBoardFamilies.has('raw') !== offBoardFamilies.has('raw')) return false;
  if (partBoardFamilies.has('particleboard') !== offBoardFamilies.has('particleboard')) return false;
  if (partBoardFamilies.has('plywood') !== offBoardFamilies.has('plywood')) return false;

  // 1. Direct materialId match (after thickness, core, color, and board checks)
  if (offcut.materialId && normalizeMaterialId(offcut.materialId) === normalizedTargetMatId) {
    return true;
  }

  // 2. Exact decor code match
  if (offDecorCodes.size > 0 && partDecorCodes.size > 0 && setsIntersect(offDecorCodes, partDecorCodes)) {
    return true;
  }

  // 3. Exact colorCode token match (without partial substring matching like A12 inside A123)
  const offColorNorm = normalizeWhitespace(offcut.colorCode);
  const labelNorm = normalizeWhitespace(matLabel);
  if (offColorNorm && labelNorm) {
    const labelTokens = new Set(labelNorm.split(/[\s\-_/]+/).filter(Boolean));
    const colorTokens = offColorNorm.split(/[\s\-_/]+/).filter(Boolean);
    if (colorTokens.length > 0 && colorTokens.every(t => labelTokens.has(t))) {
      return true;
    }
  }

  if (!offCombinedCompact) return false;

  // 4. Shared color family match (e.g. "MDF سفید ۱۶ میل" <-> "ام‌دی‌اف صابونی" + W101)
  if (partColorFamilies.size > 0 && offColorFamilies.size > 0 && setsIntersect(partColorFamilies, offColorFamilies)) {
    return true;
  }

  // 5. Stripped material text equality
  const isGenericCoreOnly = (s: string) => s === 'mdf' || s === 'ورق' || s === 'چوب';
  const colorMismatchWithGeneric =
    (offColorFamilies.size > 0 && partColorFamilies.size === 0) ||
    (partColorFamilies.size > 0 && offColorFamilies.size === 0);

  if (labelStripped && offCombinedStripped && !colorMismatchWithGeneric) {
    if (offCombinedStripped === labelStripped || offTypeStripped === labelStripped) {
      return true;
    }
    if (
      !isGenericCoreOnly(labelStripped) &&
      !isGenericCoreOnly(offCombinedStripped) &&
      partDecorCodes.size === 0 &&
      offDecorCodes.size === 0 &&
      (offCombinedStripped.includes(labelStripped) || labelStripped.includes(offCombinedStripped))
    ) {
      return true;
    }
  }

  // 6. Board family match when no color conflict exists
  if (
    partBoardFamilies.size > 0 &&
    offBoardFamilies.size > 0 &&
    !colorMismatchWithGeneric &&
    setsIntersect(partBoardFamilies, offBoardFamilies)
  ) {
    return true;
  }

  // 7. Catalog synonym fallback when part has no conflicting explicit color
  if (partColorFamilies.size === 0 && offColorFamilies.size === 0 && partDecorCodes.size === 0 && offDecorCodes.size === 0 && synonyms.length > 0) {
    return synonyms.some((kw) => offCombinedCompact.includes(normalizeCompact(kw)));
  }

  return false;
}
