import { z } from 'zod';
import type { DfmIssue } from '../../validation/dfm.js';
import type { Dimensions } from '../../validation/geometry-validation.js';
import type { WorkshopStandards } from '../../workshop-standards/index.js';
import { cabinetCalcSettingsPatchSchema } from '../../workshop-standards/cabinet-calc.js';

export const materialMappingStatusSchema = z.enum(['MAPPED', 'EXPERIMENTAL', 'NEEDS_MAPPING']);
export type MaterialMappingStatus = z.infer<typeof materialMappingStatusSchema>;

export const materialKindSchema = z.enum([
  'MDF',
  'PARTICLEBOARD',
  'PLYWOOD',
  'HDF',
  'SOLID_WOOD',
  'PVC_FOAM',
  'GLASS',
  'METAL_PROFILE',
  'OTHER',
]);
export type MaterialKind = z.infer<typeof materialKindSchema>;

export const materialGrainDirectionSchema = z.enum(['LENGTHWISE', 'WIDTHWISE', 'NONE']);
export type MaterialGrainDirection = z.infer<typeof materialGrainDirectionSchema>;

export const woodMaterialSheetSizeSchema = z.strictObject({
  widthMm: z.number().positive(),
  heightMm: z.number().positive(),
  trimMm: z.number().nonnegative().optional(),
});
export type WoodMaterialSheetSize = z.infer<typeof woodMaterialSheetSizeSchema>;

export const woodMaterialProfileSchema = z.strictObject({
  id: z.string().trim().min(1),
  code: z.string().trim().min(1),
  nameFa: z.string().trim().min(1),
  productId: z.string().trim().min(1).nullable().optional(),
  mappingStatus: materialMappingStatusSchema,
  materialKind: materialKindSchema,
  nominalThicknessMm: z.number().positive(),
  actualThicknessMm: z.number().positive().nullable().optional(),
  allowedThicknessesMm: z.array(z.number().positive()).optional(),
  allowedSheetSizes: z.array(woodMaterialSheetSizeSchema).default([]),
  hasGrain: z.boolean().default(false),
  grainDirection: materialGrainDirectionSchema.default('NONE'),
  allowRotation: z.boolean().default(true),
  veneerType: z.string().trim().min(1).nullable().optional(),
  colorCode: z.string().trim().min(1).nullable().optional(),
  finishType: z.string().trim().min(1).nullable().optional(),
  bendable: z.boolean().default(false),
  minBendRadiusMm: z.number().positive().nullable().optional(),
  curveMethodLimits: z.record(z.string(), z.unknown()).nullable().optional(),
  isExperimental: z.boolean().default(true),
});
export type WoodMaterialProfile = z.infer<typeof woodMaterialProfileSchema>;

const STANDARD_SHEET_3660: WoodMaterialSheetSize = { widthMm: 3660, heightMm: 1830, trimMm: 10 };
const STANDARD_SHEET_2440: WoodMaterialSheetSize = { widthMm: 2440, heightMm: 1220, trimMm: 10 };

export const LEGACY_MATERIAL_MAP: Readonly<Record<string, WoodMaterialProfile>> = {
  raw_mdf_16: {
    id: 'raw_mdf_16',
    code: 'MAT-MDF-16-RAW',
    nameFa: 'ام‌دی‌اف خام ۱۶ میل',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'MDF',
    nominalThicknessMm: 16,
    actualThicknessMm: null,
    allowedThicknessesMm: [16],
    allowedSheetSizes: [STANDARD_SHEET_3660, STANDARD_SHEET_2440],
    hasGrain: false,
    grainDirection: 'NONE',
    allowRotation: true,
    veneerType: 'RAW',
    colorCode: null,
    finishType: 'RAW',
    bendable: false,
    minBendRadiusMm: null,
    curveMethodLimits: null,
    isExperimental: true,
  },
  'MAT-MDF-16-RAW': {
    id: 'MAT-MDF-16-RAW',
    code: 'MAT-MDF-16-RAW',
    nameFa: 'ام‌دی‌اف خام ۱۶ میل',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'MDF',
    nominalThicknessMm: 16,
    actualThicknessMm: null,
    allowedThicknessesMm: [16],
    allowedSheetSizes: [STANDARD_SHEET_3660, STANDARD_SHEET_2440],
    hasGrain: false,
    grainDirection: 'NONE',
    allowRotation: true,
    veneerType: 'RAW',
    colorCode: null,
    finishType: 'RAW',
    bendable: false,
    minBendRadiusMm: null,
    curveMethodLimits: null,
    isExperimental: true,
  },
  'MAT-MDF-16-AG': {
    id: 'MAT-MDF-16-AG',
    code: 'MAT-MDF-16-AG',
    nameFa: 'ام‌دی‌اف ۱۶ میل روکش رنگ/ضدخش',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'MDF',
    nominalThicknessMm: 16,
    actualThicknessMm: null,
    allowedThicknessesMm: [16],
    allowedSheetSizes: [STANDARD_SHEET_3660],
    hasGrain: true,
    grainDirection: 'LENGTHWISE',
    allowRotation: false,
    veneerType: 'LAMINATE',
    colorCode: null,
    finishType: 'MATTE',
    bendable: false,
    minBendRadiusMm: null,
    curveMethodLimits: null,
    isExperimental: true,
  },
  mdf_raw_18: {
    id: 'mdf_raw_18',
    code: 'MAT-MDF-18-RAW',
    nameFa: 'ام‌دی‌اف خام ۱۸ میل',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'MDF',
    nominalThicknessMm: 18,
    actualThicknessMm: null,
    allowedThicknessesMm: [18],
    allowedSheetSizes: [STANDARD_SHEET_3660, STANDARD_SHEET_2440],
    hasGrain: false,
    grainDirection: 'NONE',
    allowRotation: true,
    veneerType: 'RAW',
    colorCode: null,
    finishType: 'RAW',
    bendable: false,
    minBendRadiusMm: null,
    curveMethodLimits: null,
    isExperimental: true,
  },
  'MAT-MDF-18-HG': {
    id: 'MAT-MDF-18-HG',
    code: 'MAT-MDF-18-HG',
    nameFa: 'ام‌دی‌اف هایگلاس ۱۸ میل',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'MDF',
    nominalThicknessMm: 18,
    actualThicknessMm: null,
    allowedThicknessesMm: [18],
    allowedSheetSizes: [STANDARD_SHEET_3660, STANDARD_SHEET_2440],
    hasGrain: true,
    grainDirection: 'LENGTHWISE',
    allowRotation: false,
    veneerType: 'HIGH_GLOSS',
    colorCode: null,
    finishType: 'HIGH_GLOSS',
    bendable: false,
    minBendRadiusMm: null,
    curveMethodLimits: null,
    isExperimental: true,
  },
  mdf_18_standard: {
    id: 'mdf_18_standard',
    code: 'MAT-MDF-18-STD',
    nameFa: 'ام‌دی‌اف ۱۸ میل استاندارد کاردو',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'MDF',
    nominalThicknessMm: 18,
    actualThicknessMm: null,
    allowedThicknessesMm: [18, 25, 32, 36],
    allowedSheetSizes: [STANDARD_SHEET_3660, STANDARD_SHEET_2440],
    hasGrain: false,
    grainDirection: 'NONE',
    allowRotation: true,
    veneerType: 'MELAMINE',
    colorCode: null,
    finishType: 'MATTE',
    bendable: false,
    minBendRadiusMm: null,
    curveMethodLimits: null,
    isExperimental: true,
  },
  mdf_32_standard: {
    id: 'mdf_32_standard',
    code: 'MAT-MDF-32-STD',
    nameFa: 'ام‌دی‌اف ۳۲ میل دوبل',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'MDF',
    nominalThicknessMm: 32,
    actualThicknessMm: null,
    allowedThicknessesMm: [32],
    allowedSheetSizes: [STANDARD_SHEET_3660, STANDARD_SHEET_2440],
    hasGrain: false,
    grainDirection: 'NONE',
    allowRotation: true,
    veneerType: 'MELAMINE',
    colorCode: null,
    finishType: 'MATTE',
    bendable: false,
    minBendRadiusMm: null,
    curveMethodLimits: null,
    isExperimental: true,
  },
  oak_18: {
    id: 'oak_18',
    code: 'MAT-OAK-18',
    nameFa: 'روکش بلوط ۱۸ میل',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'MDF',
    nominalThicknessMm: 18,
    actualThicknessMm: null,
    allowedThicknessesMm: [18, 25, 36],
    allowedSheetSizes: [STANDARD_SHEET_2440],
    hasGrain: true,
    grainDirection: 'LENGTHWISE',
    allowRotation: false,
    veneerType: 'NATURAL_OAK',
    colorCode: null,
    finishType: 'NATURAL_VENEER',
    bendable: false,
    minBendRadiusMm: null,
    curveMethodLimits: null,
    isExperimental: true,
  },
  sub_mdf_16: {
    id: 'sub_mdf_16',
    code: 'MAT-SUB-16',
    nameFa: 'زیرسازی ام‌دی‌اف ۱۶ میل',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'MDF',
    nominalThicknessMm: 16,
    actualThicknessMm: null,
    allowedThicknessesMm: [16, 18],
    allowedSheetSizes: [STANDARD_SHEET_3660, STANDARD_SHEET_2440],
    hasGrain: false,
    grainDirection: 'NONE',
    allowRotation: true,
    veneerType: 'RAW',
    colorCode: null,
    finishType: 'RAW',
    bendable: false,
    minBendRadiusMm: null,
    curveMethodLimits: null,
    isExperimental: true,
  },
  mdf_bendable: {
    id: 'mdf_bendable',
    code: 'MAT-MDF-BEND',
    nameFa: 'ام‌دی‌اف خم‌پذیر',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'MDF',
    nominalThicknessMm: 8,
    actualThicknessMm: null,
    allowedThicknessesMm: [3, 5, 8, 16],
    allowedSheetSizes: [STANDARD_SHEET_2440],
    hasGrain: false,
    grainDirection: 'NONE',
    allowRotation: true,
    veneerType: 'RAW',
    colorCode: null,
    finishType: 'RAW',
    bendable: true,
    minBendRadiusMm: 60,
    curveMethodLimits: null,
    isExperimental: true,
  },
  plywood_bendable: {
    id: 'plywood_bendable',
    code: 'MAT-PLY-BEND',
    nameFa: 'تخته‌سه‌لایه خم‌پذیر',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'PLYWOOD',
    nominalThicknessMm: 8,
    actualThicknessMm: null,
    allowedThicknessesMm: [3, 5, 8, 12],
    allowedSheetSizes: [STANDARD_SHEET_2440],
    hasGrain: false,
    grainDirection: 'NONE',
    allowRotation: true,
    veneerType: 'PLYWOOD',
    colorCode: null,
    finishType: 'RAW',
    bendable: true,
    minBendRadiusMm: 45,
    curveMethodLimits: null,
    isExperimental: true,
  },
  fiber_3mm: {
    id: 'fiber_3mm',
    code: 'MAT-HDF-3',
    nameFa: 'فیبر ۳ میل',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'HDF',
    nominalThicknessMm: 3,
    actualThicknessMm: null,
    allowedThicknessesMm: [3],
    allowedSheetSizes: [STANDARD_SHEET_2440],
    hasGrain: false,
    grainDirection: 'NONE',
    allowRotation: true,
    veneerType: 'RAW',
    colorCode: null,
    finishType: 'RAW',
    bendable: true,
    minBendRadiusMm: 45,
    curveMethodLimits: null,
    isExperimental: true,
  },
  fiber_5mm: {
    id: 'fiber_5mm',
    code: 'MAT-HDF-5',
    nameFa: 'فیبر ۵ میل',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'HDF',
    nominalThicknessMm: 5,
    actualThicknessMm: null,
    allowedThicknessesMm: [5],
    allowedSheetSizes: [STANDARD_SHEET_2440],
    hasGrain: false,
    grainDirection: 'NONE',
    allowRotation: true,
    veneerType: 'RAW',
    colorCode: null,
    finishType: 'RAW',
    bendable: true,
    minBendRadiusMm: 60,
    curveMethodLimits: null,
    isExperimental: true,
  },
  hdf_8mm: {
    id: 'hdf_8mm',
    code: 'MAT-HDF-8',
    nameFa: 'فیبر/ام‌دی‌اف ۸ میل',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'HDF',
    nominalThicknessMm: 8,
    actualThicknessMm: null,
    allowedThicknessesMm: [8],
    allowedSheetSizes: [STANDARD_SHEET_3660, STANDARD_SHEET_2440],
    hasGrain: false,
    grainDirection: 'NONE',
    allowRotation: true,
    veneerType: 'MELAMINE',
    colorCode: null,
    finishType: 'MATTE',
    bendable: false,
    minBendRadiusMm: null,
    curveMethodLimits: null,
    isExperimental: true,
  },
  glass_clear_4: {
    id: 'glass_clear_4',
    code: 'MAT-GLASS-4',
    nameFa: 'شیشه شفاف ۴ میل',
    productId: null,
    mappingStatus: 'EXPERIMENTAL',
    materialKind: 'GLASS',
    nominalThicknessMm: 4,
    actualThicknessMm: null,
    allowedThicknessesMm: [4, 6],
    allowedSheetSizes: [],
    hasGrain: false,
    grainDirection: 'NONE',
    allowRotation: true,
    veneerType: 'GLASS',
    colorCode: null,
    finishType: 'CLEAR',
    bendable: false,
    minBendRadiusMm: null,
    curveMethodLimits: null,
    isExperimental: true,
  },
};

export interface MaterialResolutionResult {
  materialId: string;
  profile: WoodMaterialProfile | null;
  mappingStatus: MaterialMappingStatus;
  resolvedBy: 'CATALOG' | 'LEGACY_MAP' | 'UNMAPPED';
  isExperimental: boolean;
}

/**
 * Resolves a material reference deterministically without EVER silently coercing an
 * unknown ID to `raw_mdf_16` / default MDF. Unknown IDs stay preserved with `NEEDS_MAPPING`.
 */
export function resolveMaterialReference(
  materialId: string | undefined,
  catalog?: readonly WoodMaterialProfile[],
): MaterialResolutionResult {
  const id = (materialId ?? '').trim();
  if (!id) {
    return {
      materialId: '',
      profile: null,
      mappingStatus: 'NEEDS_MAPPING',
      resolvedBy: 'UNMAPPED',
      isExperimental: true,
    };
  }

  if (catalog && catalog.length > 0) {
    const found = catalog.find(p => p.id === id || p.code === id);
    if (found) {
      return {
        materialId: found.id,
        profile: found,
        mappingStatus: found.mappingStatus,
        resolvedBy: 'CATALOG',
        isExperimental: found.isExperimental || found.mappingStatus !== 'MAPPED',
      };
    }
  }

  const legacy = LEGACY_MATERIAL_MAP[id];
  if (legacy) {
    return {
      materialId: id,
      profile: legacy,
      mappingStatus: legacy.mappingStatus,
      resolvedBy: 'LEGACY_MAP',
      isExperimental: legacy.isExperimental,
    };
  }

  return {
    materialId: id,
    profile: null,
    mappingStatus: 'NEEDS_MAPPING',
    resolvedBy: 'UNMAPPED',
    isExperimental: true,
  };
}

export function validateMaterialThickness(
  profile: WoodMaterialProfile | null | undefined,
  requestedThicknessMm: number,
  opts?: { partId?: string; materialId?: string; toleranceMm?: number },
): DfmIssue | null {
  if (!profile) return null;
  const tol = opts?.toleranceMm ?? 0.2;
  const validList =
    profile.allowedThicknessesMm && profile.allowedThicknessesMm.length > 0
      ? profile.allowedThicknessesMm
      : [profile.nominalThicknessMm];

  const matches = validList.some(t => Math.abs(t - requestedThicknessMm) <= tol + 1e-8);
  if (matches) return null;

  return {
    code: 'INCOMPATIBLE_MATERIAL_THICKNESS',
    severity: 'BLOCKED',
    message: `Thickness ${requestedThicknessMm}mm is incompatible with material "${profile.nameFa}" (${opts?.materialId ?? profile.id}). Valid thicknesses: ${validList.join(', ')}mm.`,
    anchor: {
      ...(opts?.partId ? { partId: opts.partId } : {}),
      field: 'thicknessMm',
    },
    suggestedFix: {
      action: 'change',
      field: 'thicknessMm',
      value: validList[0],
      alternatives: validList.map(v => String(v)),
    },
  };
}

// ============================================================================
// Project Settings V2 (5 Independent Thicknesses & 4-Level Inheritance)
// ============================================================================

export const defaultSectionJointKindSchema = z.enum([
  'MITER',
  'BUTT_NO_DEDUCT',
  'UNDER_OVER',
  'OVER_UNDER',
  'INSET',
  'GROOVE',
  'SPACED',
  'FREE',
]);
export type DefaultSectionJointKind = z.infer<typeof defaultSectionJointKindSchema>;

export const projectSettingsV2Schema = z.strictObject({
  standardsVersion: z.number().int().positive().optional(),
  selectedSheetId: z.string().trim().min(1).optional(),
  selectedCncToolId: z.string().trim().min(1).optional(),
  leftWallThicknessMm: z.number().positive().optional(),
  rightWallThicknessMm: z.number().positive().optional(),
  backPanelThicknessMm: z.number().positive().optional(),
  topPanelThicknessMm: z.number().positive().optional(),
  bottomPanelThicknessMm: z.number().positive().optional(),
  defaultJoints: z.strictObject({
    topToSide: defaultSectionJointKindSchema.optional(),
    bottomToSide: defaultSectionJointKindSchema.optional(),
    backToCarcass: defaultSectionJointKindSchema.optional(),
    shelfToSide: defaultSectionJointKindSchema.optional(),
    staveCorner: defaultSectionJointKindSchema.optional(),
  }).optional(),
  concealedParts: z.strictObject({
    materialId: z.string().trim().min(1).optional(),
    materialType: z.string().trim().min(1).optional(),
    thicknessMm: z.number().positive().optional(),
    clearanceMm: z.number().nonnegative().optional(),
    jointMode: defaultSectionJointKindSchema.optional(),
  }).optional(),
  defaultGaps: z.strictObject({
    doorOuterGapMm: z.number().nonnegative().optional(),
    doorCenterGapMm: z.number().nonnegative().optional(),
    drawerGapMm: z.number().nonnegative().optional(),
    shelfClearanceMm: z.number().nonnegative().optional(),
  }).optional(),
  cabinetCalc: cabinetCalcSettingsPatchSchema.optional(),
});
export type ProjectSettingsV2 = z.infer<typeof projectSettingsV2Schema>;

export type SettingInheritanceSource = 'PART' | 'ASSEMBLY' | 'PROJECT' | 'WORKSHOP' | 'DEFAULT';

export interface InheritedSettingResolution<T> {
  value: T;
  source: SettingInheritanceSource;
  isOverridden: boolean;
}

/**
 * Resolves a setting via 4-level precedence: Part -> Assembly -> Project -> Workshop -> Fallback.
 */
export function resolveSettingWithInheritance<T>(input: {
  partValue?: T;
  assemblyValue?: T;
  projectValue?: T;
  workshopValue?: T;
  fallbackValue: T;
}): InheritedSettingResolution<T> {
  if (input.partValue !== undefined) {
    return { value: input.partValue, source: 'PART', isOverridden: true };
  }
  if (input.assemblyValue !== undefined) {
    return { value: input.assemblyValue, source: 'ASSEMBLY', isOverridden: false };
  }
  if (input.projectValue !== undefined) {
    return { value: input.projectValue, source: 'PROJECT', isOverridden: false };
  }
  if (input.workshopValue !== undefined) {
    return { value: input.workshopValue, source: 'WORKSHOP', isOverridden: false };
  }
  return { value: input.fallbackValue, source: 'DEFAULT', isOverridden: false };
}

export interface StandardsDiffEntry {
  path: string;
  before: unknown;
  after: unknown;
}

export function previewStandardsDiff(
  currentStandards: WorkshopStandards,
  nextStandards: WorkshopStandards,
): StandardsDiffEntry[] {
  const diffs: StandardsDiffEntry[] = [];
  const collect = (a: unknown, b: unknown, prefix: string) => {
    if (Object.is(a, b)) return;
    if (
      a !== null &&
      b !== null &&
      typeof a === 'object' &&
      typeof b === 'object' &&
      !Array.isArray(a) &&
      !Array.isArray(b)
    ) {
      const keys = new Set([
        ...Object.keys(a as Record<string, unknown>),
        ...Object.keys(b as Record<string, unknown>),
      ]);
      for (const k of Array.from(keys).sort()) {
        collect(
          (a as Record<string, unknown>)[k],
          (b as Record<string, unknown>)[k],
          prefix ? `${prefix}.${k}` : k,
        );
      }
      return;
    }
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      diffs.push({ path: prefix, before: a, after: b });
    }
  };
  collect(currentStandards, nextStandards, '');
  return diffs;
}

// ============================================================================
// Process-Aware Vacuum & CNC Bed Validation (T16)
// ============================================================================

export interface VacuumBedConfig {
  bedId?: string;
  usefulWidthMm: number;
  usefulHeightMm: number;
  oversizePerSideMm?: number;
  allowRotation?: boolean;
  isExperimental?: boolean;
  minWidthMm?: number;
  minHeightMm?: number;
  maxThicknessMm?: number;
}

export interface ProcessBedCheckInput {
  partId: string;
  cutDims: Dimensions;
  thicknessMm?: number;
  requiresVacuum: boolean;
  requiresCnc: boolean;
  grainLocked?: boolean;
  requiredCncOps?: readonly string[];
  vacuumBed?: VacuumBedConfig | null;
  cncBed?: {
    bedId?: string;
    widthMm: number;
    heightMm: number;
    allowRotation?: boolean;
    oversizePerSideMm?: number;
    minWidthMm?: number;
    minHeightMm?: number;
    maxThicknessMm?: number;
    supportedOps?: readonly string[];
  } | null;
  workshopStandards?: WorkshopStandards;
}

interface GenericBedCandidate {
  id: string;
  widthMm: number;
  heightMm: number;
  oversizePerSideMm: number;
  allowRotation: boolean;
  isDefault: boolean;
  isActive: boolean;
  minWidthMm?: number;
  minHeightMm?: number;
  maxThicknessMm?: number;
  supportedOps?: readonly string[];
}

type BedFailureReason = 'MAX_DIMS' | 'MIN_DIMS' | 'MAX_THICKNESS' | 'UNSUPPORTED_OPS';

function testBedCandidate(
  candidate: GenericBedCandidate,
  cutDims: Dimensions,
  thicknessMm: number | undefined,
  grainLocked: boolean,
  requiredOps?: readonly string[],
): { fits: boolean; reason?: BedFailureReason; reqW: number; reqH: number } {
  const oversize = candidate.oversizePerSideMm;
  const reqW = cutDims.widthMm + 2 * oversize;
  const reqH = cutDims.heightMm + 2 * oversize;
  const canRotate = candidate.allowRotation && !grainLocked;

  if (
    candidate.supportedOps &&
    candidate.supportedOps.length > 0 &&
    requiredOps &&
    requiredOps.length > 0
  ) {
    const allowedSet = new Set(candidate.supportedOps);
    if (requiredOps.some((op) => !allowedSet.has(op))) {
      return { fits: false, reason: 'UNSUPPORTED_OPS', reqW, reqH };
    }
  }

  if (
    thicknessMm !== undefined &&
    candidate.maxThicknessMm !== undefined &&
    thicknessMm > candidate.maxThicknessMm + 1e-6
  ) {
    return { fits: false, reason: 'MAX_THICKNESS', reqW, reqH };
  }

  const fitsMaxNormal =
    reqW <= candidate.widthMm + 1e-6 && reqH <= candidate.heightMm + 1e-6;
  const fitsMaxRotated =
    canRotate && reqH <= candidate.widthMm + 1e-6 && reqW <= candidate.heightMm + 1e-6;

  if (!fitsMaxNormal && !fitsMaxRotated) {
    return { fits: false, reason: 'MAX_DIMS', reqW, reqH };
  }

  const minW = candidate.minWidthMm ?? 0;
  const minH = candidate.minHeightMm ?? 0;
  if (minW > 0 || minH > 0) {
    const fitsMinNormal =
      (!fitsMaxNormal ? false : cutDims.widthMm >= minW - 1e-6 && cutDims.heightMm >= minH - 1e-6);
    const fitsMinRotated =
      !fitsMaxRotated ? false : cutDims.heightMm >= minW - 1e-6 && cutDims.widthMm >= minH - 1e-6;
    if (!fitsMinNormal && !fitsMinRotated) {
      return { fits: false, reason: 'MIN_DIMS', reqW, reqH };
    }
  }

  return { fits: true, reqW, reqH };
}

function evaluateBedCollection(params: {
  partId: string;
  field: string;
  machineKindFa: string;
  cutDims: Dimensions;
  thicknessMm?: number;
  grainLocked: boolean;
  requiredOps?: readonly string[];
  candidates: GenericBedCandidate[];
  codes: {
    exceedsMax: string;
    belowMin: string;
    exceedsThickness: string;
  };
}): DfmIssue[] {
  const { partId, field, machineKindFa, cutDims, thicknessMm, grainLocked, requiredOps, candidates, codes } = params;
  if (candidates.length === 0) return [];

  const active = candidates
    .filter((c) => c.isActive)
    .sort((a, b) => (a.isDefault === b.isDefault ? 0 : a.isDefault ? -1 : 1));

  if (active.length === 0) {
    return [
      {
        code: 'NO_ACTIVE_MACHINE',
        severity: 'WARNING',
        message: `All configured ${machineKindFa} machines are inactive for part ${partId}.`,
        anchor: { partId, field },
      },
    ];
  }

  const failures: Array<{ candidate: GenericBedCandidate; reason: BedFailureReason; reqW: number; reqH: number }> = [];
  for (const cand of active) {
    const res = testBedCandidate(cand, cutDims, thicknessMm, grainLocked, requiredOps);
    if (res.fits) {
      return [];
    }
    failures.push({ candidate: cand, reason: res.reason ?? 'MAX_DIMS', reqW: res.reqW, reqH: res.reqH });
  }

  // Pick primary failure: prefer MAX_THICKNESS or MIN_DIMS if a machine fit max dims, otherwise MAX_DIMS
  const thicknessFail = failures.find((f) => f.reason === 'MAX_THICKNESS');
  const minFail = failures.find((f) => f.reason === 'MIN_DIMS');
  const primary = minFail ?? thicknessFail ?? failures[0]!;

  if (primary.reason === 'MIN_DIMS') {
    return [
      {
        code: codes.belowMin,
        severity: 'WARNING',
        message: `Part ${partId} (${cutDims.widthMm}x${cutDims.heightMm}mm) is below minimum size of active ${machineKindFa} (${primary.candidate.id}).`,
        anchor: { partId, field: 'cutDims' },
      },
    ];
  }

  if (primary.reason === 'MAX_THICKNESS') {
    return [
      {
        code: codes.exceedsThickness,
        severity: 'BLOCKED',
        message: `Part ${partId} thickness (${thicknessMm}mm) exceeds maximum thickness of active ${machineKindFa} (${primary.candidate.maxThicknessMm}mm).`,
        anchor: { partId, field: 'thicknessMm' },
      },
    ];
  }

  return [
    {
      code: codes.exceedsMax,
      severity: 'BLOCKED',
      message: `Required ${machineKindFa} blank (${primary.reqW}x${primary.reqH}mm incl. ${primary.candidate.oversizePerSideMm}mm/side oversize) exceeds active ${machineKindFa} bed (${primary.candidate.widthMm}x${primary.candidate.heightMm}mm).`,
      anchor: { partId, field: 'cutDims' },
    },
  ];
}

export function checkVacuumAndCncBeds(input: ProcessBedCheckInput): DfmIssue[] {
  const issues: DfmIssue[] = [];
  const grainLocked = input.grainLocked ?? false;

  if (input.requiresVacuum) {
    const stdExt = input.workshopStandards;
    if (input.vacuumBed) {
      if (!Number.isFinite(input.vacuumBed.usefulWidthMm) || !Number.isFinite(input.vacuumBed.usefulHeightMm)) {
        issues.push({
          code: 'INSUFFICIENT_WORKSHOP_DATA',
          severity: 'WARNING',
          message: `Part ${input.partId} uses vacuum/membrane process, but vacuum bed dimensions are not configured.`,
          anchor: { partId: input.partId, field: 'vacuumBedLimits' },
        });
      } else {
        issues.push(
          ...evaluateBedCollection({
            partId: input.partId,
            field: 'vacuumBedLimits',
            machineKindFa: 'vacuum',
            cutDims: input.cutDims,
            thicknessMm: input.thicknessMm,
            grainLocked,
            candidates: [
              {
                id: input.vacuumBed.bedId ?? 'vacuum_bed',
                widthMm: input.vacuumBed.usefulWidthMm,
                heightMm: input.vacuumBed.usefulHeightMm,
                oversizePerSideMm: input.vacuumBed.oversizePerSideMm ?? 0,
                allowRotation: input.vacuumBed.allowRotation ?? false,
                isDefault: true,
                isActive: true,
                minWidthMm: input.vacuumBed.minWidthMm,
                minHeightMm: input.vacuumBed.minHeightMm,
                maxThicknessMm: input.vacuumBed.maxThicknessMm,
              },
            ],
            codes: {
              exceedsMax: 'EXCEEDS_VACUUM_BED_LIMIT',
              belowMin: 'BELOW_VACUUM_MIN_SIZE',
              exceedsThickness: 'EXCEEDS_VACUUM_MAX_THICKNESS',
            },
          }),
        );
      }
    } else if (stdExt?.vacuumBedLimits && Object.keys(stdExt.vacuumBedLimits).length > 0) {
      const candidates: GenericBedCandidate[] = Object.entries(stdExt.vacuumBedLimits).map(([id, lim]) => ({
        id,
        widthMm: lim.widthMm,
        heightMm: lim.heightMm,
        oversizePerSideMm: lim.oversizePerSideMm ?? stdExt.vacuumOversizePerSideMm ?? 5,
        allowRotation: lim.allowRotation ?? stdExt.vacuumAllowRotation ?? false,
        isDefault: lim.isDefault ?? false,
        isActive: lim.isActive ?? true,
        minWidthMm: lim.minWidthMm,
        minHeightMm: lim.minHeightMm,
        maxThicknessMm: lim.maxThicknessMm,
      }));
      issues.push(
        ...evaluateBedCollection({
          partId: input.partId,
          field: 'vacuumBedLimits',
          machineKindFa: 'vacuum',
          cutDims: input.cutDims,
          thicknessMm: input.thicknessMm,
          grainLocked,
          candidates,
          codes: {
            exceedsMax: 'EXCEEDS_VACUUM_BED_LIMIT',
            belowMin: 'BELOW_VACUUM_MIN_SIZE',
            exceedsThickness: 'EXCEEDS_VACUUM_MAX_THICKNESS',
          },
        }),
      );
    } else {
      issues.push({
        code: 'INSUFFICIENT_WORKSHOP_DATA',
        severity: 'WARNING',
        message: `Part ${input.partId} uses vacuum/membrane process, but vacuum bed dimensions are not configured.`,
        anchor: { partId: input.partId, field: 'vacuumBedLimits' },
      });
    }
  }

  if (input.requiresCnc) {
    if (input.cncBed) {
      issues.push(
        ...evaluateBedCollection({
          partId: input.partId,
          field: 'cncBedLimits',
          machineKindFa: 'CNC',
          cutDims: input.cutDims,
          thicknessMm: input.thicknessMm,
          grainLocked,
          requiredOps: input.requiredCncOps,
          candidates: [
            {
              id: input.cncBed.bedId ?? 'cnc_bed',
              widthMm: input.cncBed.widthMm,
              heightMm: input.cncBed.heightMm,
              oversizePerSideMm: input.cncBed.oversizePerSideMm ?? 0,
              allowRotation: input.cncBed.allowRotation ?? true,
              isDefault: true,
              isActive: true,
              minWidthMm: input.cncBed.minWidthMm,
              minHeightMm: input.cncBed.minHeightMm,
              maxThicknessMm: input.cncBed.maxThicknessMm,
              supportedOps: input.cncBed.supportedOps,
            },
          ],
          codes: {
            exceedsMax: 'EXCEEDS_CNC_BED_LIMIT',
            belowMin: 'BELOW_CNC_MIN_SIZE',
            exceedsThickness: 'EXCEEDS_CNC_MAX_THICKNESS',
          },
        }),
      );
    } else if (
      input.workshopStandards?.cncBedLimits &&
      Object.keys(input.workshopStandards.cncBedLimits).length > 0
    ) {
      const candidates: GenericBedCandidate[] = Object.entries(input.workshopStandards.cncBedLimits).map(
        ([id, lim]) => ({
          id,
          widthMm: lim.widthMm,
          heightMm: lim.heightMm,
          oversizePerSideMm: lim.oversizePerSideMm ?? input.workshopStandards?.cncTrimOversizePerSideMm ?? 0,
          allowRotation: lim.allowRotation ?? true,
          isDefault: lim.isDefault ?? false,
          isActive: lim.isActive ?? true,
          minWidthMm: lim.minWidthMm,
          minHeightMm: lim.minHeightMm,
          maxThicknessMm: lim.maxThicknessMm,
          supportedOps: lim.supportedOps,
        }),
      );
      issues.push(
        ...evaluateBedCollection({
          partId: input.partId,
          field: 'cncBedLimits',
          machineKindFa: 'CNC',
          cutDims: input.cutDims,
          thicknessMm: input.thicknessMm,
          grainLocked,
          requiredOps: input.requiredCncOps,
          candidates,
          codes: {
            exceedsMax: 'EXCEEDS_CNC_BED_LIMIT',
            belowMin: 'BELOW_CNC_MIN_SIZE',
            exceedsThickness: 'EXCEEDS_CNC_MAX_THICKNESS',
          },
        }),
      );
    }
  }

  return issues;
}

export interface WorkshopMachineCheckInput {
  partId: string;
  cutDims: Dimensions;
  thicknessMm?: number;
  grainLocked?: boolean;
  cncBedId?: string;
  requiresCnc?: boolean;
  requiresVacuum?: boolean;
  requiresVeneer?: boolean;
  requiresPaint?: boolean;
  edgeBandsMm?: { L1?: number; L2?: number; W1?: number; W2?: number };
  requiredCncOps?: readonly string[];
  workshopStandards?: WorkshopStandards;
}

/**
 * Validates a part against all configured workshop stations (multi-CNC, multi-Vacuum,
 * multi-Veneer Press, multi-Paint Booth, Panel Saw, and Edge Bander).
 * When an optional station limit object is omitted or empty, no issues are emitted.
 */
export function checkWorkshopMachineLimits(input: WorkshopMachineCheckInput): DfmIssue[] {
  const std = input.workshopStandards;
  if (!std) return [];

  const issues: DfmIssue[] = [];
  const grainLocked = input.grainLocked ?? false;

  // CNC check only if not already checked by evaluateDfm via explicit cncBedId match
  const hasExplicitCncBedMatch = Boolean(input.cncBedId && std.cncBedLimits?.[input.cncBedId]);
  if (input.requiresCnc && !hasExplicitCncBedMatch && std.cncBedLimits && Object.keys(std.cncBedLimits).length > 0) {
    issues.push(
      ...checkVacuumAndCncBeds({
        partId: input.partId,
        cutDims: input.cutDims,
        thicknessMm: input.thicknessMm,
        requiresVacuum: false,
        requiresCnc: true,
        grainLocked,
        requiredCncOps: input.requiredCncOps,
        workshopStandards: std,
      }),
    );
  }

  if (input.requiresVacuum) {
    issues.push(
      ...checkVacuumAndCncBeds({
        partId: input.partId,
        cutDims: input.cutDims,
        thicknessMm: input.thicknessMm,
        requiresVacuum: true,
        requiresCnc: false,
        grainLocked,
        workshopStandards: std,
      }),
    );
  }

  if (input.requiresVeneer && std.veneerPressLimits && Object.keys(std.veneerPressLimits).length > 0) {
    const candidates: GenericBedCandidate[] = Object.entries(std.veneerPressLimits).map(([id, lim]) => ({
      id,
      widthMm: lim.widthMm,
      heightMm: lim.heightMm,
      oversizePerSideMm: lim.oversizePerSideMm ?? std.pressOversizePerSideMm ?? 0,
      allowRotation: lim.allowRotation ?? true,
      isDefault: lim.isDefault ?? false,
      isActive: lim.isActive ?? true,
      minWidthMm: lim.minWidthMm,
      minHeightMm: lim.minHeightMm,
      maxThicknessMm: lim.maxThicknessMm,
    }));
    issues.push(
      ...evaluateBedCollection({
        partId: input.partId,
        field: 'veneerPressLimits',
        machineKindFa: 'veneer press',
        cutDims: input.cutDims,
        thicknessMm: input.thicknessMm,
        grainLocked,
        candidates,
        codes: {
          exceedsMax: 'EXCEEDS_VENEER_PRESS_LIMIT',
          belowMin: 'BELOW_VENEER_PRESS_MIN_SIZE',
          exceedsThickness: 'EXCEEDS_VENEER_PRESS_MAX_THICKNESS',
        },
      }),
    );
  }

  if (input.requiresPaint && std.paintBoothLimits && Object.keys(std.paintBoothLimits).length > 0) {
    const candidates: GenericBedCandidate[] = Object.entries(std.paintBoothLimits).map(([id, lim]) => ({
      id,
      widthMm: lim.widthMm,
      heightMm: lim.heightMm,
      oversizePerSideMm: lim.oversizePerSideMm ?? 0,
      allowRotation: lim.allowRotation ?? true,
      isDefault: lim.isDefault ?? false,
      isActive: lim.isActive ?? true,
      minWidthMm: lim.minWidthMm,
      minHeightMm: lim.minHeightMm,
      maxThicknessMm: lim.maxThicknessMm,
    }));
    issues.push(
      ...evaluateBedCollection({
        partId: input.partId,
        field: 'paintBoothLimits',
        machineKindFa: 'paint booth',
        cutDims: input.cutDims,
        thicknessMm: input.thicknessMm,
        grainLocked,
        candidates,
        codes: {
          exceedsMax: 'EXCEEDS_PAINT_BOOTH_LIMIT',
          belowMin: 'EXCEEDS_PAINT_BOOTH_LIMIT',
          exceedsThickness: 'EXCEEDS_PAINT_BOOTH_MAX_THICKNESS',
        },
      }),
    );
  }

  // Panel Saw limits
  if (std.sawLimits) {
    const maxDim = Math.max(input.cutDims.widthMm, input.cutDims.heightMm);
    const minDim = Math.min(input.cutDims.widthMm, input.cutDims.heightMm);
    if (std.sawLimits.maxCutLengthMm !== undefined && maxDim > std.sawLimits.maxCutLengthMm + 1e-6) {
      issues.push({
        code: 'EXCEEDS_SAW_MAX_CUT_LENGTH',
        severity: 'BLOCKED',
        message: `Part ${input.partId} cut length (${maxDim}mm) exceeds panel saw max cut length (${std.sawLimits.maxCutLengthMm}mm).`,
        anchor: { partId: input.partId, field: 'sawLimits' },
      });
    } else if (
      std.sawLimits.maxCutWidthMm !== undefined &&
      input.cutDims.widthMm > std.sawLimits.maxCutWidthMm + 1e-6 &&
      input.cutDims.heightMm > std.sawLimits.maxCutWidthMm + 1e-6
    ) {
      issues.push({
        code: 'EXCEEDS_SAW_MAX_CUT_LENGTH',
        severity: 'BLOCKED',
        message: `Part ${input.partId} (${input.cutDims.widthMm}x${input.cutDims.heightMm}mm) exceeds panel saw rip width (${std.sawLimits.maxCutWidthMm}mm).`,
        anchor: { partId: input.partId, field: 'sawLimits' },
      });
    }
    if (std.sawLimits.minStripWidthMm !== undefined && minDim < std.sawLimits.minStripWidthMm - 1e-6) {
      issues.push({
        code: 'BELOW_SAW_MIN_STRIP_WIDTH',
        severity: 'WARNING',
        message: `Part ${input.partId} minimum strip width (${minDim}mm) is below panel saw minimum (${std.sawLimits.minStripWidthMm}mm).`,
        anchor: { partId: input.partId, field: 'sawLimits' },
      });
    }
  }

  // Edge Bander limits
  if (std.edgeBanderLimits && input.edgeBandsMm) {
    const bands = [
      input.edgeBandsMm.L1 ?? 0,
      input.edgeBandsMm.L2 ?? 0,
      input.edgeBandsMm.W1 ?? 0,
      input.edgeBandsMm.W2 ?? 0,
    ].filter((b) => b > 0);
    if (bands.length > 0) {
      const minDim = Math.min(input.cutDims.widthMm, input.cutDims.heightMm);
      const maxDim = Math.max(input.cutDims.widthMm, input.cutDims.heightMm);
      const eb = std.edgeBanderLimits;
      if (
        (eb.minWidthMm !== undefined && minDim < eb.minWidthMm - 1e-6) ||
        (eb.minLengthMm !== undefined && maxDim < eb.minLengthMm - 1e-6)
      ) {
        issues.push({
          code: 'BELOW_EDGE_BANDER_MIN_DIM',
          severity: 'WARNING',
          message: `Part ${input.partId} (${input.cutDims.widthMm}x${input.cutDims.heightMm}mm) is smaller than edge bander minimum dimensions.`,
          anchor: { partId: input.partId, field: 'edgeBanderLimits' },
        });
      }
      if (
        input.thicknessMm !== undefined &&
        eb.maxThicknessMm !== undefined &&
        input.thicknessMm > eb.maxThicknessMm + 1e-6
      ) {
        issues.push({
          code: 'EXCEEDS_EDGE_BANDER_MAX_THICKNESS',
          severity: 'WARNING',
          message: `Part ${input.partId} thickness (${input.thicknessMm}mm) exceeds edge bander max (${eb.maxThicknessMm}mm).`,
          anchor: { partId: input.partId, field: 'edgeBanderLimits' },
        });
      }
      if (
        input.thicknessMm !== undefined &&
        eb.minThicknessMm !== undefined &&
        input.thicknessMm < eb.minThicknessMm - 1e-6
      ) {
        issues.push({
          code: 'BELOW_EDGE_BANDER_MIN_THICKNESS',
          severity: 'WARNING',
          message: `Part ${input.partId} thickness (${input.thicknessMm}mm) is below edge bander min (${eb.minThicknessMm}mm).`,
          anchor: { partId: input.partId, field: 'edgeBanderLimits' },
        });
      }
      if (eb.maxTapeThicknessMm !== undefined && Math.max(...bands) > eb.maxTapeThicknessMm + 1e-6) {
        issues.push({
          code: 'EXCEEDS_EDGE_BANDER_MAX_TAPE',
          severity: 'WARNING',
          message: `Part ${input.partId} edge tape (${Math.max(...bands)}mm) exceeds edge bander max (${eb.maxTapeThicknessMm}mm).`,
          anchor: { partId: input.partId, field: 'edgeBanderLimits' },
        });
      }
    }
  }

  return issues;
}
