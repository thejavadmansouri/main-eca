import { z } from 'zod';
import { resolveCurveGeometryFromMode } from './curve-arch.js';
import { distributeEqualSpan, elevationToWorldY, fromUm, toUm } from './parametric/coordinates.js';
import {
  type BackPanelConfig,
  PARAMETRIC_MODEL_TYPE,
  PARAMETRIC_MODEL_VERSION,
  PARAMETRIC_SCHEMA_VERSION,
  type ParametricAssemblySpec,
  type ParametricPart,
  type PartFaceSpec,
  type PartJointRelation,
  type PartOverrideConflict,
  createDefaultDesignLayers,
} from './parametric/schema.js';
import {
  type ParametricAssemblySolveResult,
  solveParametricAssembly,
} from './parametric/solver.js';
import {
  solveLinearTrim,
  type SolvedLinearTrimResult,
  type TrimBodyProfile,
  type TrimCoatingMode,
  type TrimTopCapMode,
} from './trim/index.js';
import {
  type CabinetCalcSettings,
  type CabinetCalcSettingsPatch,
  defaultCabinetCalcSettings,
  mergeCabinetCalcSettings,
} from '../workshop-standards/cabinet-calc.js';

export const trimWrapSidesSchema = z.enum([
  'FRONT_ONLY',
  'FRONT_AND_LEFT',
  'FRONT_AND_RIGHT',
  'THREE_SIDED',
]);
export type TrimWrapSides = z.infer<typeof trimWrapSidesSchema>;

export const attachedCrownConfigSchema = z.strictObject({
  enabled: z.boolean().default(false),
  wrapSides: trimWrapSidesSchema.default('FRONT_ONLY'),
  heightMm: z.number().positive().default(100),
  thicknessMm: z.number().positive().default(18),
  profile: z.enum(['FLAT', 'TWO_STEP', 'THREE_STEP', 'ARCHED', 'CLASSIC_OGEE', 'FLUTED']).default('THREE_STEP'),
  topCapMode: z.enum(['NONE', 'SEPARATE_GLUED', 'DOUBLED_PROCESSED']).default('NONE'),
  setbackFromUnitFrontMm: z.number().default(0),
  coatingMode: z.enum(['RAW', 'POLYURETHANE', 'PVC_MEMBRANE', 'NATURAL_VENEER']).default('POLYURETHANE'),
});

export const attachedPlinthTrimConfigSchema = z.strictObject({
  enabled: z.boolean().default(false),
  wrapSides: trimWrapSidesSchema.default('FRONT_ONLY'),
  heightMm: z.number().positive().default(100),
  thicknessMm: z.number().positive().default(18),
  linerEnabled: z.boolean().default(false),
  waterproofSeal: z.boolean().default(false),
  coatingMode: z.enum(['RAW', 'POLYURETHANE', 'PVC_MEMBRANE', 'NATURAL_VENEER']).default('POLYURETHANE'),
});

export const attachedUnderLightConfigSchema = z.strictObject({
  enabled: z.boolean().default(false),
  wrapSides: trimWrapSidesSchema.default('FRONT_ONLY'),
  kind: z.enum(['STRIP', 'COVER_PANEL']).default('COVER_PANEL'),
  heightOrDepthMm: z.number().positive().default(320),
  thicknessMm: z.number().positive().default(18),
  linerEnabled: z.boolean().default(true),
  flangedFlush: z.boolean().default(true),
  coatingMode: z.enum(['RAW', 'POLYURETHANE', 'PVC_MEMBRANE', 'NATURAL_VENEER']).default('POLYURETHANE'),
});

export const attachedTrimsConfigSchema = z.strictObject({
  crown: attachedCrownConfigSchema.optional(),
  plinthTrim: attachedPlinthTrimConfigSchema.optional(),
  underLight: attachedUnderLightConfigSchema.optional(),
});
export type AttachedTrimsConfig = z.infer<typeof attachedTrimsConfigSchema>;

export function computeTrimPerimeterMm(
  totalLengthMm: number,
  totalDepthMm: number,
  wrapSides: TrimWrapSides = 'FRONT_ONLY',
): number {
  const L = Math.max(10, totalLengthMm);
  const D = Math.max(10, totalDepthMm);
  switch (wrapSides) {
    case 'THREE_SIDED':
      return Math.round((L + 2 * D) * 100) / 100;
    case 'FRONT_AND_LEFT':
    case 'FRONT_AND_RIGHT':
      return Math.round((L + D) * 100) / 100;
    case 'FRONT_ONLY':
    default:
      return Math.round(L * 100) / 100;
  }
}

export const furnitureSideWallSchema = z.strictObject({
  kind: z.enum(['NONE', 'SINGLE_LAYER', 'VOLUMETRIC_COLUMN', 'CURVED']).default('SINGLE_LAYER'),
  thicknessMm: z.number().positive().default(18),
  columnWidthMm: z.number().positive().optional(),
  radiusMm: z.number().positive().optional(),
  curveMethod: z.enum(['5+3', '3+3+3', 'Kerf 16+3']).default('5+3'),
  curveSweepDeg: z.number().positive().max(180).optional(),
  fluted: z.boolean().optional(),
  exteriorVisible: z.boolean().default(true),
  waterfall: z.boolean().default(false),
  materialId: z.string().trim().min(1).optional(),
  materialType: z.string().trim().min(1).optional(),
  finish: z.string().trim().min(1).optional(),
});
export type FurnitureSideWallConfig = z.infer<typeof furnitureSideWallSchema>;

export const furnitureTopStyleSchema = z.strictObject({
  kind: z.enum(['RECTANGLE', 'ARCH', 'CHAMFERED', 'CUSTOM_PROFILE']).default('RECTANGLE'),
  thicknessMm: z.number().positive().default(18),
  fasciaHeightMm: z.number().positive().default(300),
  chordMm: z.number().positive().optional(),
  sagittaMm: z.number().positive().optional(),
  radiusMm: z.number().positive().optional(),
  chamferDxMm: z.number().positive().optional(),
  chamferDyMm: z.number().positive().optional(),
  archShape: z.enum(['SYMMETRIC', 'LEFT_ASYMMETRIC', 'RIGHT_ASYMMETRIC', 'SEMI_CIRCLE']).optional(),
  ribCount: z.number().int().nonnegative().max(24).optional(),
  ribThicknessMm: z.number().positive().optional(),
  materialId: z.string().trim().min(1).optional(),
  materialType: z.string().trim().min(1).optional(),
  finish: z.string().trim().min(1).optional(),
});
export type FurnitureTopStyleConfig = z.infer<typeof furnitureTopStyleSchema>;

export const furnitureBackConfigSchema = z.strictObject({
  mode: z.enum(['NONE', 'FULL_OVERLAY', 'GROOVED', 'INSET', 'DECORATIVE']).default('INSET'),
  thicknessMm: z.number().positive().default(18),
  grooveEngagementMm: z.number().nonnegative().default(6),
  setbackFromRearMm: z.number().nonnegative().default(18),
  exteriorVisible: z.boolean().default(false),
  doubleSided: z.boolean().default(false),
  materialId: z.string().trim().min(1).optional(),
  materialType: z.string().trim().min(1).optional(),
  finish: z.string().trim().min(1).optional(),
});
export type FurnitureBackConfig = z.infer<typeof furnitureBackConfigSchema>;

export const furnitureZoneSchema = z.strictObject({
  id: z.string().trim().min(1),
  label: z.string().trim().min(1).optional(),
  side: z.enum(['FRONT', 'BACK']).default('FRONT'),
  depthMm: z.number().positive().optional(),
  kind: z.enum(['CABINET', 'OPEN', 'SHELF_BAY', 'DRAWER_STACK', 'DECOR']).default('CABINET'),
  widthMode: z.enum(['FIXED_MM', 'FLEX']).default('FLEX'),
  widthMm: z.number().positive().optional(),
  weight: z.number().positive().default(1),
  startXMm: z.number().nonnegative().optional(),
  bottomElevationMm: z.number().nonnegative().optional(),
  heightMm: z.number().positive().optional(),
  front: z.enum(['OPEN', 'DOOR', 'GLASS_DOOR']).default('OPEN'),
  leafCount: z.number().int().positive().default(1),
  drawerCount: z.number().int().nonnegative().default(0),
  boardShelfCount: z.number().int().min(0).max(8).optional(),
  drawerHeightsMm: z.array(z.number().positive()).optional(),
  doorOuterGapMm: z.number().nonnegative().default(2),
  doorCenterGapMm: z.number().nonnegative().default(2),
  frameWidthMm: z.number().positive().default(60),
  glassClearanceMm: z.number().nonnegative().default(2),
  materialId: z.string().trim().min(1).optional(),
  materialType: z.string().trim().min(1).optional(),
  finish: z.string().trim().min(1).optional(),
});
export type FurnitureZoneConfig = z.infer<typeof furnitureZoneSchema>;

export const furnitureShelfSchema = z.strictObject({
  id: z.string().trim().min(1),
  kind: z.enum(['SHELF', 'FLOATING_SHELF']).default('SHELF'),
  elevationFromFloorMm: z.number().nonnegative(),
  thicknessMm: z.number().positive().default(18),
  depthMm: z.number().positive().optional(),
  frontSetbackMm: z.number().nonnegative().default(0),
  zoneId: z.string().trim().min(1).optional(),
  startXMm: z.number().optional(),
  endXMm: z.number().optional(),
  lightLiner: z.boolean().optional(),
  materialId: z.string().trim().min(1).optional(),
  finish: z.string().trim().min(1).optional(),
});
export type FurnitureShelfConfig = z.infer<typeof furnitureShelfSchema>;

export const furnitureDividerSchema = z.strictObject({
  id: z.string().trim().min(1),
  xMm: z.number(),
  thicknessMm: z.number().positive().default(18),
  depthMm: z.number().positive().optional(),
  bottomYMm: z.number().nonnegative().default(0),
  topYMm: z.number().positive().optional(),
});
export type FurnitureDividerConfig = z.infer<typeof furnitureDividerSchema>;

export const furnitureStemwareRackSchema = z.strictObject({
  id: z.string().trim().min(1),
  mode: z.enum(['HARDWARE_ACCESSORY', 'INDEPENDENT_PART', 'MACHINING_ONLY']).default('HARDWARE_ACCESSORY'),
  widthMm: z.number().positive().default(360),
  depthMm: z.number().positive().default(240),
  heightMm: z.number().positive().default(32),
  shelfId: z.string().trim().min(1).optional(),
  xMm: z.number().nonnegative().optional(),
  yMm: z.number().nonnegative().optional(),
  railCount: z.number().int().positive().default(3),
  pitchMm: z.number().positive().default(90),
  slotWidthMm: z.number().positive().default(22),
  sku: z.string().trim().min(1).optional(),
});
export type FurnitureStemwareRackConfig = z.infer<typeof furnitureStemwareRackSchema>;

export const linerLocationSchema = z.enum([
  'UNDER_ARCH',
  'FASCIA',
  'LEFT_SIDE',
  'RIGHT_SIDE',
  'UNDER_SHELF',
  'PLINTH',
]);
export type LinerLocation = z.infer<typeof linerLocationSchema>;

export const countertopCutoutSchema = z.strictObject({
  id: z.string().trim().min(1),
  label: z.string().trim().min(1).optional(),
  purpose: z.enum(['SINK', 'HOB', 'GROMMET', 'CUSTOM']).default('SINK'),
  shape: z.enum(['RECT', 'CIRCLE']).default('RECT'),
  xMm: z.number().nonnegative(),
  yMm: z.number().nonnegative(),
  widthMm: z.number().positive().default(760),
  heightMm: z.number().positive().default(480),
  diameterMm: z.number().positive().default(60),
  cornerRadiusMm: z.number().nonnegative().default(15),
});
export type CountertopCutoutConfig = z.infer<typeof countertopCutoutSchema>;

export const countertopBarTierSchema = z.strictObject({
  enabled: z.boolean().default(false),
  elevationAboveCounterMm: z.number().positive().default(150),
  depthMm: z.number().positive().default(320),
  lengthMm: z.number().positive().optional(),
  thicknessMm: z.number().positive().default(36),
  side: z.enum(['BACK', 'FRONT', 'LEFT', 'RIGHT']).default('BACK'),
  materialId: z.string().trim().min(1).optional(),
  materialType: z.string().trim().min(1).optional(),
  finish: z.string().trim().min(1).optional(),
});
export type CountertopBarTierConfig = z.infer<typeof countertopBarTierSchema>;

export const furnitureCustomPartSchema = z.strictObject({
  id: z.string().trim().min(1),
  label: z.string().trim().min(1),
  role: z.enum(['CUSTOM', 'SHELF', 'FLOATING_SHELF', 'DIVIDER', 'DOOR', 'COUNTERTOP', 'PLINTH']).default('CUSTOM'),
  orientation: z.enum(['VERTICAL_FACE', 'VERTICAL_SIDE', 'HORIZONTAL_BOARD']).default('HORIZONTAL_BOARD'),
  widthMm: z.number().positive(),
  heightMm: z.number().positive(),
  thicknessMm: z.number().positive().default(18),
  xMm: z.number().default(0),
  yMm: z.number().default(500),
  zMm: z.number().default(0),
  rotYDeg: z.number().default(0),
  materialId: z.string().trim().min(1).optional(),
  materialType: z.string().trim().min(1).optional(),
  finish: z.string().trim().min(1).optional(),
});
export type FurnitureCustomPartConfig = z.infer<typeof furnitureCustomPartSchema>;

export const parametricFurnitureConfigSchema = z.strictObject({
  // Local stock for the bottom, plinth and fronts, including subsequent rebuilds.
  boardThicknessMm: z.number().positive().optional(),
  boardUnits: z.boolean().optional(),
  includeTop: z.boolean().optional(),
  includeBottom: z.boolean().optional(),
  subKind: z.enum(['COFFEE_BAR', 'DECOR', 'ISLAND']).default('COFFEE_BAR'),
  partName: z.string().trim().min(1).optional(),
  totalLengthMm: z.number().positive(),
  totalDepthMm: z.number().positive(),
  totalHeightMm: z.number().positive(),
  plinthHeightMm: z.number().nonnegative().default(100),
  lowerHeightMm: z.number().positive().default(800),
  countertop: z.strictObject({
    enabled: z.boolean().default(false),
    thicknessMm: z.number().positive().default(36),
    overhangLeftMm: z.number().nonnegative().default(0),
    overhangRightMm: z.number().nonnegative().default(0),
    overhangFrontMm: z.number().nonnegative().default(0),
    overhangBackMm: z.number().nonnegative().default(0),
    cornerRadiusMm: z.number().nonnegative().default(0),
    cutouts: z.array(countertopCutoutSchema).default([]),
    barTier: countertopBarTierSchema.optional(),
    materialId: z.string().trim().min(1).optional(),
    materialType: z.string().trim().min(1).optional(),
    finish: z.string().trim().min(1).optional(),
  }).optional(),
  leftWall: furnitureSideWallSchema.default({
    kind: 'SINGLE_LAYER',
    thicknessMm: 18,
    curveMethod: '5+3',
    exteriorVisible: true,
    waterfall: false,
  }),
  rightWall: furnitureSideWallSchema.default({
    kind: 'SINGLE_LAYER',
    thicknessMm: 18,
    curveMethod: '5+3',
    exteriorVisible: true,
    waterfall: false,
  }),
  topStyle: furnitureTopStyleSchema.default({
    kind: 'RECTANGLE',
    thicknessMm: 18,
    fasciaHeightMm: 300,
  }),
  back: furnitureBackConfigSchema.default({
    mode: 'INSET',
    thicknessMm: 18,
    grooveEngagementMm: 6,
    setbackFromRearMm: 18,
    exteriorVisible: false,
    doubleSided: false,
  }),
  lowerForm: z.enum(['ARCH', 'TABLE_DESK', 'DRAWER_BASE', 'DOOR_BASE', 'FLOOR_TO_TOP_DECOR']).default('DOOR_BASE'),
  zones: z.array(furnitureZoneSchema).default([]),
  linerLocations: z.array(linerLocationSchema).default([]),
  shelves: z.array(furnitureShelfSchema).default([]),
  dividers: z.array(furnitureDividerSchema).default([]),
  stemwareRacks: z.array(furnitureStemwareRackSchema).default([]),
  customParts: z.array(furnitureCustomPartSchema).default([]),
  materialId: z.string().trim().min(1).optional(),
  materialType: z.string().trim().min(1).optional(),
  substructureMaterialId: z.string().trim().min(1).optional(),
  substructureMaterialType: z.string().trim().min(1).optional(),
  finish: z.string().trim().min(1).optional(),
  plinthFinish: z.string().trim().min(1).optional(),
  attachedTrims: attachedTrimsConfigSchema.optional(),
});
export type ParametricFurnitureConfig = z.infer<typeof parametricFurnitureConfigSchema>;
export type ParametricFurnitureConfigInput = z.input<typeof parametricFurnitureConfigSchema>;

export function createBlankFurnitureAssembly(thicknessMm = 18, materialId?: string): ParametricAssemblySpec {
  return buildParametricFurnitureAssembly({
    subKind: 'DECOR', partName: 'مونتاژ سفارشی',
    totalLengthMm: 1000, totalDepthMm: 500, totalHeightMm: 900,
    materialId, plinthHeightMm: 0, includeTop: false, includeBottom: false,
    topStyle: { thicknessMm }, leftWall: { kind: 'NONE', thicknessMm },
    rightWall: { kind: 'NONE', thicknessMm }, back: { mode: 'NONE' },
  }).spec;
}

export interface BuiltFurnitureMetadata {
  carcassEnvelopeMm: {
    lengthMm: number;
    depthMm: number;
    heightMm: number;
  };
  archGeometry?: {
    chordMm: number;
    sagittaMm: number;
    arcReferenceRadiusMm: number;
    developedSkinArcLengthMm: number;
    sweepDeg: number;
    archShape?: string;
  };
  leftOccupiedWidthMm: number;
  rightOccupiedWidthMm: number;
  innerWidthMm: number;
  attachedTrims?: {
    crown?: SolvedLinearTrimResult;
    plinthTrim?: SolvedLinearTrimResult;
    underLight?: SolvedLinearTrimResult;
  };
}

function resolveSideOccupiedWidth(wall: FurnitureSideWallConfig): number {
  if (wall.kind === 'NONE') return 0;
  if (wall.kind === 'VOLUMETRIC_COLUMN') return wall.columnWidthMm ?? wall.thicknessMm * 4;
  if (wall.kind === 'CURVED') return wall.radiusMm ?? wall.thicknessMm;
  return wall.thicknessMm;
}

export function buildParametricFurnitureAssembly(
  rawConfig: ParametricFurnitureConfigInput,
  previousSpec?: ParametricAssemblySpec,
  calcSettings?: CabinetCalcSettingsPatch | null,
): {
  spec: ParametricAssemblySpec;
  metadata: BuiltFurnitureMetadata;
  solved: ParametricAssemblySolveResult;
} {
  const cfg = parametricFurnitureConfigSchema.parse(rawConfig);
  const calc: CabinetCalcSettings | null = calcSettings
    ? mergeCabinetCalcSettings(defaultCabinetCalcSettings(), calcSettings)
    : null;
  const L = cfg.totalLengthMm;
  const D = cfg.totalDepthMm;
  const H = cfg.totalHeightMm;

  const isIsland = cfg.subKind === 'ISLAND' || Boolean(cfg.countertop?.enabled);
  const topOvL = isIsland ? (cfg.countertop?.overhangLeftMm ?? 0) : 0;
  const topOvR = isIsland ? (cfg.countertop?.overhangRightMm ?? 0) : 0;
  const topOvF = isIsland ? (cfg.countertop?.overhangFrontMm ?? 0) : 0;
  const topOvB = isIsland ? (cfg.countertop?.overhangBackMm ?? 0) : 0;
  const countertopT = isIsland ? (cfg.countertop?.thicknessMm ?? calc?.units.countertopThicknessMm ?? 36) : 0;
  const plinthH = cfg.plinthHeightMm ?? 0;

  const carcassLengthMm = fromUm(toUm(L) - toUm(topOvL) - toUm(topOvR));
  const carcassDepthMm = fromUm(toUm(D) - toUm(topOvF) - toUm(topOvB));
  const carcassHeightMm = isIsland
    ? fromUm(toUm(H) - toUm(plinthH) - toUm(countertopT))
    : fromUm(toUm(H) - toUm(plinthH));

  const bottomMountBetween = calc?.carcass.bottomMountMode === 'BETWEEN_SIDES';
  const boardT = cfg.boardThicknessMm ?? calc?.units.boardThicknessMm ?? 18;
  const leftOccupied = bottomMountBetween
    ? resolveSideOccupiedWidth(cfg.leftWall)
    : resolveSideOccupiedWidth(cfg.leftWall);
  const rightOccupied = resolveSideOccupiedWidth(cfg.rightWall);
  const innerWidthMm = Math.max(1, fromUm(toUm(carcassLengthMm) - toUm(leftOccupied) - toUm(rightOccupied)));
  const bottomWidthMm = calc
    ? (bottomMountBetween ? innerWidthMm : carcassLengthMm)
    : innerWidthMm;
  const carcassCenterX = (topOvL - topOvR) / 2;
  // Z increases towards the front. A longer rear overhang shifts the body forward.
  const carcassCenterZ = cfg.boardThicknessMm ? (topOvB - topOvF) / 2 : (topOvF - topOvB) / 2;

  const prevPartById = new Map<string, ParametricPart>();
  const prevPartByKey = new Map<string, ParametricPart>();
  const instanceIds = new Map<string, string>();
  if (previousSpec) {
    for (const pp of previousSpec.parts) {
      prevPartById.set(pp.partId, pp);
      prevPartByKey.set(pp.partKey, pp);
    }
  }

  const parts: ParametricPart[] = [];
  const joints: PartJointRelation[] = [];

  const commonMat = {
    ...(cfg.materialId ? { materialId: cfg.materialId } : {}),
    ...(cfg.materialType ? { materialType: cfg.materialType } : {}),
    ...(cfg.finish ? { finish: cfg.finish } : {}),
  };

  const mergeManualPartState = (part: ParametricPart): ParametricPart => {
    const prev = prevPartById.get(part.partId);
    if (!prev) return part;
    const mergedFaces: Record<string, PartFaceSpec> = { ...part.faces };
    for (const [fk, fv] of Object.entries(prev.faces ?? {})) {
      const baseFace = mergedFaces[fk];
      if (!baseFace) {
        mergedFaces[fk] = fv;
      } else {
        mergedFaces[fk] = {
          ...baseFace,
          ...(fv.canvas ? { canvas: fv.canvas } : {}),
          ...(fv.surface ? { surface: fv.surface } : {}),
          ...(fv.features ? { features: fv.features } : {}),
          ...(fv.cncOps ? { cncOps: fv.cncOps } : {}),
        };
      }
    }
    return {
      ...part,
      layerId: prev.layerId,
      ...(prev.edgeBandsMm !== undefined ? { edgeBandsMm: prev.edgeBandsMm } : {}),
      dimsMm: {
        widthMm: prev.overrides?.widthMm?.isOverridden ? prev.dimsMm.widthMm : part.dimsMm.widthMm,
        heightMm: prev.overrides?.heightMm?.isOverridden ? prev.dimsMm.heightMm : part.dimsMm.heightMm,
        thicknessMm: prev.overrides?.thicknessMm?.isOverridden ? prev.dimsMm.thicknessMm : part.dimsMm.thicknessMm,
      },
      ...(prev.overrides?.label?.isOverridden ? { label: prev.label } : {}),
      ...(prev.materialId && prev.overrides?.materialId?.isOverridden
        ? {
            materialId: prev.materialId,
            ...(prev.materialType ? { materialType: prev.materialType } : {}),
          }
        : {}),
      ...(prev.finish && prev.overrides?.finish?.isOverridden ? { finish: prev.finish } : {}),
      ...(prev.grainDirection && prev.overrides?.grainDirection?.isOverridden
        ? { grainDirection: prev.grainDirection }
        : {}),
      ...(prev.materialRole !== undefined ? { materialRole: prev.materialRole } : {}),
      ...(prev.overrides ? {
        overrides: Object.fromEntries(Object.entries(prev.overrides).map(([key, value]) => {
          // Reset must target the current generated size, not the pre-resize size.
          if (key === 'widthMm' || key === 'heightMm' || key === 'thicknessMm') {
            return [key, { ...value, baseValue: part.dimsMm[key] }];
          }
          return [key, value];
        })),
      } : {}),
      visibilityFlags: { ...prev.visibilityFlags },
      locked: prev.locked,
      faces: mergedFaces,
      ...(prev.metadata?.boardDrilling !== undefined
        ? { metadata: { ...part.metadata, boardDrilling: prev.metadata.boardDrilling } } : {}),
    };
  };

  const addPart = (p: ParametricPart) => {
    // Duplicated assemblies have instance-specific IDs but retain the generator's partKey.
    const prior = prevPartByKey.get(p.partKey);
    if (prior && prior.partId !== p.partId) instanceIds.set(p.partId, prior.partId);
    parts.push(mergeManualPartState(prior ? { ...p, partId: prior.partId } : p));
  };

  // 1. Countertop (Island)
  const hasWaterfallLeft = isIsland && cfg.leftWall.kind !== 'NONE' && cfg.leftWall.waterfall;
  const hasWaterfallRight = isIsland && cfg.rightWall.kind !== 'NONE' && cfg.rightWall.waterfall;
  if (isIsland && countertopT > 0) {
    const cornerR = Math.min(
      cfg.countertop?.cornerRadiusMm ?? 0,
      Math.max(0, Math.min(L, D) / 2 - 2),
    );
    const topFeatures: Record<string, unknown>[] = [];
    if (cornerR > 0.1) {
      for (const corner of ['TL', 'TR', 'BL', 'BR'] as const) {
        topFeatures.push({
          id: `ct-fillet-${corner.toLowerCase()}`,
          kind: 'CORNER_FILLET',
          corner,
          radiusMm: cornerR,
        });
      }
    }
    for (const cut of cfg.countertop?.cutouts ?? []) {
      if (cut.shape === 'CIRCLE') {
        topFeatures.push({
          id: `ct-cut-${cut.id}`,
          kind: 'CIRCULAR_HOLE',
          refEdgeX: 'LEFT',
          refEdgeY: 'BOTTOM',
          xMm: cut.xMm,
          yMm: cut.yMm,
          diameterMm: cut.diameterMm,
          face: 'FRONT',
          through: true,
          purpose: cut.purpose === 'GROMMET' ? 'CABLE' : 'GENERAL',
          ...(cut.label ? { label: cut.label } : {}),
        });
      } else {
        topFeatures.push({
          id: `ct-cut-${cut.id}`,
          kind: 'RECT_CUTOUT',
          refEdgeX: 'LEFT',
          refEdgeY: 'BOTTOM',
          xMm: cut.xMm,
          yMm: cut.yMm,
          centered: false,
          widthMm: cut.widthMm,
          heightMm: cut.heightMm,
          cornerRadiusMm: cut.cornerRadiusMm ?? 15,
          face: 'FRONT',
          through: true,
          purpose: 'GENERAL',
          ...(cut.label ? { label: cut.label } : {}),
        });
      }
    }

    addPart({
      partId: 'part-countertop',
      partKey: 'countertop',
      label: 'صفحه رویی جزیره',
      semanticRole: 'COUNTERTOP',
      layerId: 'layer-facade',
      orientation: 'HORIZONTAL_BOARD',
      dimsMm: { widthMm: L, heightMm: D, thicknessMm: countertopT },
      localTransformMm: {
        xMm: 0,
        yMm: elevationToWorldY(H - countertopT, countertopT, 'BOTTOM'),
        zMm: 0,
        rotXDeg: 0,
        rotYDeg: 0,
        rotZDeg: 0,
      },
      ...commonMat,
      ...(cfg.countertop?.materialId ? { materialId: cfg.countertop.materialId } : {}),
      ...(cfg.countertop?.materialType ? { materialType: cfg.countertop.materialType } : {}),
      ...(cfg.countertop?.finish ? { finish: cfg.countertop.finish } : {}),
      visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
      locked: false,
      faces: topFeatures.length > 0
        ? {
            TOP: {
              faceId: 'part-countertop-top',
              features: topFeatures,
            },
          }
        : {},
      ...((hasWaterfallLeft || hasWaterfallRight || cornerR > 0)
        ? {
            metadata: {
              ...(hasWaterfallLeft || hasWaterfallRight ? { bookmatchGroup: 'waterfall-grain', hasMiter45: true } : {}),
              ...(cornerR > 0 ? { cornerRadiusMm: cornerR } : {}),
            },
          }
        : {}),
    });

    const barTier = cfg.countertop?.barTier;
    if (barTier?.enabled) {
      const barThick = barTier.thicknessMm;
      const barElev = H + barTier.elevationAboveCounterMm;
      const isSideLR = barTier.side === 'LEFT' || barTier.side === 'RIGHT';
      const barLen = barTier.lengthMm ?? (isSideLR ? D : L);
      const barW = isSideLR ? barTier.depthMm : barLen;
      const barD = isSideLR ? barLen : barTier.depthMm;
      const barX =
        barTier.side === 'LEFT'
          ? -L / 2 + barTier.depthMm / 2
          : barTier.side === 'RIGHT'
            ? L / 2 - barTier.depthMm / 2
            : 0;
      const barZ =
        barTier.side === 'BACK'
          ? -D / 2 + barTier.depthMm / 2
          : barTier.side === 'FRONT'
            ? D / 2 - barTier.depthMm / 2
            : 0;
      const barMat = {
        ...commonMat,
        ...(barTier.materialId ? { materialId: barTier.materialId } : {}),
        ...(barTier.materialType ? { materialType: barTier.materialType } : {}),
        ...(barTier.finish ? { finish: barTier.finish } : {}),
      };
      addPart({
        partId: 'part-bar-tier-top',
        partKey: 'bar-tier-top',
        label: 'صفحه طبقه بار',
        semanticRole: 'COUNTERTOP',
        layerId: 'layer-facade',
        orientation: 'HORIZONTAL_BOARD',
        dimsMm: { widthMm: barW, heightMm: barD, thicknessMm: barThick },
        localTransformMm: {
          xMm: barX,
          yMm: elevationToWorldY(barElev - barThick, barThick, 'BOTTOM'),
          zMm: barZ,
          rotXDeg: 0,
          rotYDeg: 0,
          rotZDeg: 0,
        },
        ...barMat,
        visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
        locked: false,
        faces: {},
      });
      const riserH = Math.max(20, barTier.elevationAboveCounterMm - barThick);
      const riserW = isSideLR ? barLen : barLen;
      const riserX = isSideLR
        ? (barTier.side === 'LEFT' ? -L / 2 + barTier.depthMm - boardT : L / 2 - barTier.depthMm + boardT)
        : 0;
      const riserZ = isSideLR
        ? 0
        : (barTier.side === 'BACK' ? -D / 2 + barTier.depthMm - boardT : D / 2 - barTier.depthMm + boardT);
      addPart({
        partId: 'part-bar-tier-riser',
        partKey: 'bar-tier-riser',
        label: 'پایه / رایز طبقه بار',
        semanticRole: 'CUSTOM',
        layerId: 'layer-facade',
        orientation: isSideLR ? 'VERTICAL_SIDE' : 'VERTICAL_FACE',
        dimsMm: isSideLR
          ? { widthMm: riserH, heightMm: riserW, thicknessMm: boardT }
          : { widthMm: riserW, heightMm: riserH, thicknessMm: boardT },
        localTransformMm: {
          xMm: riserX,
          yMm: elevationToWorldY(H, riserH, 'BOTTOM'),
          zMm: riserZ,
          rotXDeg: 0,
          rotYDeg: 0,
          rotZDeg: 0,
        },
        ...barMat,
        visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
        locked: false,
        faces: {},
      });
    }
  }

  // 2. Plinth
  if (plinthH > 0) {
    const plinthSetback = calc?.units.plinthSetbackMm ?? 40;
    addPart({
      partId: 'part-plinth',
      partKey: 'plinth',
      label: 'پاخور',
      semanticRole: 'PLINTH',
      layerId: 'layer-substructure',
      orientation: 'VERTICAL_FACE',
      dimsMm: { widthMm: carcassLengthMm, heightMm: plinthH, thicknessMm: boardT },
      localTransformMm: {
        xMm: carcassCenterX,
        yMm: elevationToWorldY(0, plinthH, 'BOTTOM'),
        zMm: carcassCenterZ + carcassDepthMm / 2 - plinthSetback,
        rotXDeg: 0,
        rotYDeg: 0,
        rotZDeg: 0,
      },
      ...(cfg.substructureMaterialId ? { materialId: cfg.substructureMaterialId } : commonMat),
      ...(cfg.plinthFinish ? { finish: cfg.plinthFinish } : {}),
      visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
      locked: false,
      faces: {
        FRONT: {
          faceId: 'part-plinth-front',
          ...(cfg.linerLocations.includes('PLINTH')
            ? {
                surface: {
                  surfaceElements: [{
                    id: 'liner-plinth',
                    kind: 'LIGHT_LINER',
                    variant: 'recessed',
                    orientation: 'HORIZONTAL',
                    refEdge: 'TOP',
                    offsetMm: 5,
                    widthMm: 12,
                    depthMm: 6,
                    spanMode: 'FULL',
                    startMarginMm: 0,
                    endMarginMm: 0,
                  }],
                },
              }
            : {}),
        },
      },
    });
  }

  // 3. Left & Right Walls (independent, with real curved ribs, volumetric column staves/bulkheads, and waterfall miter)
  const emitSideWall = (side: 'LEFT' | 'RIGHT', wallCfg: FurnitureSideWallConfig, occupiedW: number) => {
    if (wallCfg.kind === 'NONE') return;
    const isLeft = side === 'LEFT';
    const sideLower = isLeft ? 'left' : 'right';
    const sideLabelFa = isLeft ? 'چپ' : 'راست';
    const wallT = wallCfg.thicknessMm;
    const isWaterfall = wallCfg.waterfall;
    const wallH = isWaterfall ? H : carcassHeightMm;
    const wallD = isWaterfall ? D : carcassDepthMm;
    const wallBaseY = isWaterfall ? 0 : plinthH;
    const wallZ = isWaterfall ? 0 : carcassCenterZ;
    const outerBoundaryX = isLeft
      ? carcassCenterX - carcassLengthMm / 2
      : carcassCenterX + carcassLengthMm / 2;
    const wallX = isLeft ? outerBoundaryX + occupiedW / 2 : outerBoundaryX - occupiedW / 2;
    const outerStaveX = isLeft ? outerBoundaryX + wallT / 2 : outerBoundaryX - wallT / 2;
    const wallPartId = `part-side-${sideLower}`;
    const curveR = wallCfg.radiusMm ?? Math.max(80, Math.min(200, occupiedW));
    const curveSweepDeg = wallCfg.curveSweepDeg ?? 90;
    const developedArcLengthMm = Math.round(((curveSweepDeg * Math.PI) / 180) * curveR * 100) / 100;
    const wallMat = {
      ...(wallCfg.materialId ? { materialId: wallCfg.materialId } : commonMat),
      ...(wallCfg.finish ? { finish: wallCfg.finish } : {}),
    };
    const linerEnabled = cfg.linerLocations.includes(isLeft ? 'LEFT_SIDE' : 'RIGHT_SIDE');
    const flutedOps = wallCfg.fluted
      ? [{
          id: `flute-${sideLower}-wall`,
          kind: 'FLUTED',
          orientation: 'VERTICAL',
          pitchMm: 20,
          grooveWidthMm: 6,
          depthMm: 4,
          withFrame: false,
          margins: { top: 20, bottom: 20, left: 20, right: 20 },
        }]
      : undefined;

    addPart({
      partId: wallPartId,
      partKey: `side-${sideLower}`,
      label:
        wallCfg.kind === 'CURVED'
          ? `دیواره ${sideLabelFa} قوسی`
          : wallCfg.kind === 'VOLUMETRIC_COLUMN'
            ? `ستون دیواره ${sideLabelFa}`
            : `دیواره ${sideLabelFa}`,
      semanticRole: isWaterfall ? 'WATERFALL' : isLeft ? 'SIDE_LEFT' : 'SIDE_RIGHT',
      layerId: 'layer-structure',
      orientation: 'VERTICAL_SIDE',
      dimsMm: { widthMm: wallH, heightMm: wallD, thicknessMm: wallT },
      localTransformMm: {
        xMm: wallCfg.kind === 'VOLUMETRIC_COLUMN' ? outerStaveX : wallX,
        yMm: elevationToWorldY(wallBaseY, wallH, 'BOTTOM'),
        zMm: wallZ,
        rotXDeg: 0,
        rotYDeg: 0,
        rotZDeg: 0,
      },
      ...wallMat,
      materialRole: wallCfg.exteriorVisible ? 'VISIBLE_FACADE' : 'HIDDEN_SUBSTRUCTURE',
      visibilityFlags: {
        hiddenInScene: false,
        exteriorVisible: wallCfg.exteriorVisible,
        concealedStructure: !wallCfg.exteriorVisible,
        excludeFromBuild: false,
      },
      locked: false,
      faces: {
        FRONT: {
          faceId: `${wallPartId}-front`,
          ...(linerEnabled || flutedOps
            ? {
                surface: {
                  ...(flutedOps ? { machiningOperations: flutedOps as never } : {}),
                  ...(linerEnabled
                    ? {
                        surfaceElements: [{
                          id: `liner-${sideLower}-side`,
                          kind: 'LIGHT_LINER',
                          variant: 'recessed',
                          orientation: 'VERTICAL',
                          refEdge: side,
                          offsetMm: 20,
                          widthMm: 14,
                          depthMm: 6,
                          spanMode: 'FULL',
                          startMarginMm: 0,
                          endMarginMm: 0,
                        }],
                      }
                    : {}),
                },
              }
            : {}),
        },
      },
      metadata: {
        wallKind: wallCfg.kind,
        occupiedWidthMm: occupiedW,
        ...(wallCfg.kind === 'CURVED'
          ? {
              radiusMm: curveR,
              curveSweepDeg,
              curveMethod: wallCfg.curveMethod,
              developedArcLengthMm,
              side,
              carcassDepthMm: wallD,
            }
          : {}),
        ...(wallCfg.kind === 'VOLUMETRIC_COLUMN' ? { columnWidthMm: occupiedW, side } : {}),
        ...(isWaterfall && isIsland ? { bookmatchGroup: 'waterfall-grain', hasMiter45: true } : {}),
      },
    });

    if (isWaterfall && isIsland && countertopT > 0) {
      joints.push({
        jointId: `joint-waterfall-${sideLower}`,
        partAId: 'part-countertop',
        edgeOrFaceA: side,
        partBId: wallPartId,
        edgeOrFaceB: 'TOP',
        kind: 'MITER',
        deductFrom: 'NEITHER',
        clearanceMm: 0,
        angleDeg: 45,
      });
    }

    if (wallCfg.kind === 'CURVED') {
      const ribCount = Math.max(3, Math.floor(wallH / 500) + 1);
      const ribMat = cfg.substructureMaterialId ? { materialId: cfg.substructureMaterialId } : commonMat;
      for (let rIdx = 0; rIdx < ribCount; rIdx++) {
        const frac = ribCount === 1 ? 0.5 : rIdx / (ribCount - 1);
        const ribY = wallBaseY + wallT / 2 + frac * Math.max(20, wallH - wallT);
        addPart({
          partId: `${wallPartId}-curve-rib-${rIdx + 1}`,
          partKey: `side-${sideLower}-curve-rib-${rIdx + 1}`,
          label: `قید قوس دیواره ${sideLabelFa} ${rIdx + 1}`,
          semanticRole: 'DIVIDER',
          layerId: 'layer-substructure',
          orientation: 'HORIZONTAL_BOARD',
          dimsMm: { widthMm: Math.max(40, occupiedW), heightMm: Math.max(60, curveR), thicknessMm: wallT },
          localTransformMm: {
            xMm: wallX,
            yMm: ribY,
            zMm: wallZ + wallD / 2 - curveR / 2,
            rotXDeg: 0,
            rotYDeg: 0,
            rotZDeg: 0,
          },
          ...ribMat,
          materialRole: 'HIDDEN_SUBSTRUCTURE',
          visibilityFlags: { hiddenInScene: false, exteriorVisible: false, concealedStructure: true, excludeFromBuild: false },
          locked: false,
          faces: {},
          metadata: {
            curveRib: true,
            side,
            radiusMm: curveR,
            sweepDeg: curveSweepDeg,
          },
        });
      }
    } else if (wallCfg.kind === 'VOLUMETRIC_COLUMN') {
      const colFrontId = `${wallPartId}-col-front`;
      const colBackId = `${wallPartId}-col-back`;
      const innerStaveX = isLeft ? outerBoundaryX + occupiedW - wallT / 2 : outerBoundaryX - occupiedW + wallT / 2;
      addPart({
        partId: colFrontId,
        partKey: `side-${sideLower}-col-front`,
        label: `پیشانی ستون ${sideLabelFa}`,
        semanticRole: 'COLUMN_STAVE',
        layerId: 'layer-structure',
        orientation: 'VERTICAL_FACE',
        dimsMm: { widthMm: occupiedW, heightMm: wallH, thicknessMm: wallT },
        localTransformMm: {
          xMm: wallX,
          yMm: elevationToWorldY(wallBaseY, wallH, 'BOTTOM'),
          zMm: wallZ + wallD / 2 - wallT / 2,
          rotXDeg: 0,
          rotYDeg: 0,
          rotZDeg: 0,
        },
        ...wallMat,
        materialRole: wallCfg.exteriorVisible ? 'VISIBLE_FACADE' : 'HIDDEN_SUBSTRUCTURE',
        visibilityFlags: {
          hiddenInScene: false,
          exteriorVisible: wallCfg.exteriorVisible,
          concealedStructure: !wallCfg.exteriorVisible,
          excludeFromBuild: false,
        },
        locked: false,
        faces: {},
        metadata: { hasMiter45: true, side },
      });
      addPart({
        partId: colBackId,
        partKey: `side-${sideLower}-col-back`,
        label: `دیواره داخلی ستون ${sideLabelFa}`,
        semanticRole: 'COLUMN_STAVE',
        layerId: 'layer-structure',
        orientation: 'VERTICAL_SIDE',
        dimsMm: { widthMm: wallH, heightMm: wallD, thicknessMm: wallT },
        localTransformMm: {
          xMm: innerStaveX,
          yMm: elevationToWorldY(wallBaseY, wallH, 'BOTTOM'),
          zMm: wallZ,
          rotXDeg: 0,
          rotYDeg: 0,
          rotZDeg: 0,
        },
        ...wallMat,
        materialRole: wallCfg.exteriorVisible ? 'VISIBLE_FACADE' : 'HIDDEN_SUBSTRUCTURE',
        visibilityFlags: {
          hiddenInScene: false,
          exteriorVisible: wallCfg.exteriorVisible,
          concealedStructure: !wallCfg.exteriorVisible,
          excludeFromBuild: false,
        },
        locked: false,
        faces: {},
        metadata: { hasMiter45: true, side },
      });
      joints.push(
        {
          jointId: `joint-${sideLower}-col-outer-front`,
          partAId: wallPartId,
          edgeOrFaceA: 'FRONT',
          partBId: colFrontId,
          edgeOrFaceB: side,
          kind: 'MITER',
          deductFrom: 'NEITHER',
          clearanceMm: 0,
          angleDeg: 45,
        },
        {
          jointId: `joint-${sideLower}-col-inner-front`,
          partAId: colBackId,
          edgeOrFaceA: 'FRONT',
          partBId: colFrontId,
          edgeOrFaceB: isLeft ? 'RIGHT' : 'LEFT',
          kind: 'MITER',
          deductFrom: 'NEITHER',
          clearanceMm: 0,
          angleDeg: 45,
        },
      );
      const bhCount = Math.max(2, Math.floor(wallH / 600) + 1);
      const bhW = Math.max(20, occupiedW - 2 * wallT);
      const bhD = Math.max(40, wallD - 2 * wallT);
      const bhMat = cfg.substructureMaterialId ? { materialId: cfg.substructureMaterialId } : commonMat;
      for (let bIdx = 0; bIdx < bhCount; bIdx++) {
        const frac = bhCount === 1 ? 0.5 : bIdx / (bhCount - 1);
        const bhY = wallBaseY + wallT / 2 + frac * Math.max(20, wallH - wallT);
        addPart({
          partId: `${wallPartId}-col-bh-${bIdx + 1}`,
          partKey: `side-${sideLower}-col-bh-${bIdx + 1}`,
          label: `قید داخلی ستون ${sideLabelFa} ${bIdx + 1}`,
          semanticRole: 'DIVIDER',
          layerId: 'layer-substructure',
          orientation: 'HORIZONTAL_BOARD',
          dimsMm: { widthMm: bhW, heightMm: bhD, thicknessMm: wallT },
          localTransformMm: {
            xMm: wallX,
            yMm: bhY,
            zMm: wallZ,
            rotXDeg: 0,
            rotYDeg: 0,
            rotZDeg: 0,
          },
          ...bhMat,
          materialRole: 'HIDDEN_SUBSTRUCTURE',
          visibilityFlags: { hiddenInScene: false, exteriorVisible: false, concealedStructure: true, excludeFromBuild: false },
          locked: false,
          faces: {},
        });
      }
    }
  };

  emitSideWall('LEFT', cfg.leftWall, leftOccupied);
  emitSideWall('RIGHT', cfg.rightWall, rightOccupied);

  // 4. Carcass Top & Bottom Boards
  const innerCenterX = carcassCenterX + (leftOccupied - rightOccupied) / 2;
  const topBoardT = cfg.topStyle.thicknessMm;

  const topInset = cfg.includeTop === false ? 0 : topBoardT;
  const bottomInset = cfg.includeBottom === false ? 0 : boardT;
  if (cfg.includeTop !== false) addPart({
    partId: 'part-top',
    partKey: 'top-panel',
    label: 'سقف بدنه',
    semanticRole: 'TOP',
    layerId: 'layer-structure',
    orientation: 'HORIZONTAL_BOARD',
    dimsMm: { widthMm: innerWidthMm, heightMm: carcassDepthMm, thicknessMm: topBoardT },
    localTransformMm: {
      xMm: innerCenterX,
      yMm: elevationToWorldY(plinthH + carcassHeightMm - topBoardT, topBoardT, 'BOTTOM'),
      zMm: carcassCenterZ,
      rotXDeg: 0,
      rotYDeg: 0,
      rotZDeg: 0,
    },
    ...commonMat,
    visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
    locked: false,
    faces: {},
  });

  if (cfg.includeBottom !== false) addPart({
    partId: 'part-bottom',
    partKey: 'bottom-panel',
    label: 'کف بدنه',
    semanticRole: 'BOTTOM',
    layerId: 'layer-structure',
    orientation: 'HORIZONTAL_BOARD',
    dimsMm: { widthMm: bottomWidthMm, heightMm: carcassDepthMm, thicknessMm: boardT },
    localTransformMm: {
      xMm: bottomMountBetween || !calc ? innerCenterX : carcassCenterX,
      yMm: elevationToWorldY(plinthH, boardT, 'BOTTOM'),
      zMm: carcassCenterZ,
      rotXDeg: 0,
      rotYDeg: 0,
      rotZDeg: 0,
    },
    ...commonMat,
    visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
    locked: false,
    faces: {},
  });

  // 5. Top Fascia / Arch / Chamfered (`T13`)
  let archGeometry: BuiltFurnitureMetadata['archGeometry'] | undefined;
  const topFasciaMat = {
    ...commonMat,
    ...(cfg.topStyle.materialId ? { materialId: cfg.topStyle.materialId } : {}),
    ...(cfg.topStyle.materialType ? { materialType: cfg.topStyle.materialType } : {}),
    ...(cfg.topStyle.finish ? { finish: cfg.topStyle.finish } : {}),
  };
  if (cfg.topStyle.kind === 'ARCH' || cfg.topStyle.kind === 'CHAMFERED' || cfg.linerLocations.includes('FASCIA')) {
    const chordMm = cfg.topStyle.chordMm ?? innerWidthMm;
    const sagittaMm =
      cfg.topStyle.sagittaMm ??
      (cfg.topStyle.archShape === 'SEMI_CIRCLE' ? Math.max(40, Math.round(chordMm / 2)) : 250);
    if (cfg.topStyle.kind === 'ARCH') {
      const geomRes = resolveCurveGeometryFromMode({
        mode: 'CHORD_SAGITTA',
        curvatureDirection: 'CONCAVE',
        chordMm,
        sagittaMm,
      });
      if (geomRes.ok) {
        const arcReferenceRadiusMm = geomRes.value.finishedRadiusMm;
        const developedSkinArcLengthMm = Math.round(arcReferenceRadiusMm * ((geomRes.value.sweepDeg * Math.PI) / 180) * 100) / 100;
        archGeometry = {
          chordMm,
          sagittaMm,
          arcReferenceRadiusMm,
          developedSkinArcLengthMm,
          sweepDeg: geomRes.value.sweepDeg,
          ...(cfg.topStyle.archShape ? { archShape: cfg.topStyle.archShape } : {}),
        };
      }
    }

    const fasciaH = cfg.topStyle.fasciaHeightMm;
    const hasUnderArchLiner = cfg.linerLocations.includes('UNDER_ARCH') || cfg.linerLocations.includes('FASCIA');
    const isChamfered = cfg.topStyle.kind === 'CHAMFERED';
    const chamferDx = isChamfered ? Math.min(cfg.topStyle.chamferDxMm ?? 40, Math.max(10, innerWidthMm / 2 - 10)) : 0;
    const chamferDy = isChamfered ? Math.min(cfg.topStyle.chamferDyMm ?? 40, Math.max(10, fasciaH - 20)) : 0;

    addPart({
      partId: 'part-arch-fascia',
      partKey: 'arch-fascia',
      label: cfg.topStyle.kind === 'ARCH' ? 'پیشانی قوسی' : isChamfered ? 'پیشانی پخ‌دار' : 'پیشانی بالا',
      semanticRole: 'ARCH_FACIA',
      layerId: 'layer-facade',
      orientation: 'VERTICAL_FACE',
      dimsMm: { widthMm: innerWidthMm, heightMm: fasciaH, thicknessMm: topBoardT },
      localTransformMm: {
        xMm: innerCenterX,
        yMm: elevationToWorldY(H - fasciaH, fasciaH, 'BOTTOM'),
        zMm: carcassCenterZ + carcassDepthMm / 2 - topBoardT / 2,
        rotXDeg: 0,
        rotYDeg: 0,
        rotZDeg: 0,
      },
      ...topFasciaMat,
      visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
      locked: false,
      faces: {
        FRONT: {
          faceId: 'part-arch-fascia-front',
          ...(isChamfered && chamferDx > 0 && chamferDy > 0
            ? {
                features: [
                  { id: 'fascia-chamfer-bl', kind: 'CORNER_CHAMFER', corner: 'BL', dxMm: chamferDx, dyMm: chamferDy },
                  { id: 'fascia-chamfer-br', kind: 'CORNER_CHAMFER', corner: 'BR', dxMm: chamferDx, dyMm: chamferDy },
                ],
              }
            : {}),
          ...(hasUnderArchLiner
            ? {
                surface: {
                  surfaceElements: [{
                    id: 'liner-under-arch',
                    kind: 'LIGHT_LINER',
                    variant: 'recessed',
                    orientation: 'HORIZONTAL',
                    refEdge: 'BOTTOM',
                    offsetMm: 12,
                    widthMm: 14,
                    depthMm: 6,
                    spanMode: 'FULL',
                    startMarginMm: 0,
                    endMarginMm: 0,
                  }],
                },
              }
            : {}),
        },
      },
      ...(archGeometry
        ? {
            metadata: {
              archGeometry,
              archContour: {
                chordMm: archGeometry.chordMm,
                sagittaMm: archGeometry.sagittaMm,
                archShape: cfg.topStyle.archShape ?? 'SYMMETRIC',
                fasciaHeightMm: fasciaH,
                panelWidthMm: innerWidthMm,
              },
            },
          }
        : {}),
    });

    if (cfg.topStyle.kind === 'ARCH' && archGeometry) {
      const soffitDepthMm = Math.max(40, carcassDepthMm - (cfg.back.mode === 'NONE' ? 0 : cfg.back.thicknessMm + 12));
      const soffitT = 8;
      addPart({
        partId: 'part-arch-soffit-skin',
        partKey: 'arch-soffit-skin',
        label: 'پوسته زیر قوس (۵+۳)',
        semanticRole: 'CUSTOM',
        layerId: 'layer-facade',
        orientation: 'HORIZONTAL_BOARD',
        dimsMm: {
          widthMm: Math.max(40, archGeometry.developedSkinArcLengthMm),
          heightMm: soffitDepthMm,
          thicknessMm: soffitT,
        },
        localTransformMm: {
          xMm: innerCenterX,
          yMm: H - fasciaH + archGeometry.sagittaMm / 2,
          zMm: carcassCenterZ + (cfg.back.mode === 'NONE' ? 0 : (cfg.back.thicknessMm + 12) / 2),
          rotXDeg: 0,
          rotYDeg: 0,
          rotZDeg: 0,
        },
        materialId: 'mdf_bendable',
        materialType: 'ام‌دی‌اف خم‌پذیر (پوسته قوس ۵+۳)',
        ...(cfg.topStyle.finish ? { finish: cfg.topStyle.finish } : cfg.finish ? { finish: cfg.finish } : {}),
        visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
        locked: false,
        faces: {},
        metadata: {
          archSoffit: true,
          archGeometry,
          fasciaHeightMm: fasciaH,
          soffitDepthMm,
        },
      });
    }

    const ribCount = cfg.topStyle.kind === 'ARCH' ? (cfg.topStyle.ribCount ?? 0) : 0;
    if (ribCount > 0) {
      const ribH = Math.max(40, fasciaH - topBoardT);
      const ribD = Math.max(60, carcassDepthMm - cfg.back.thicknessMm - 18);
      const ribT = cfg.topStyle.ribThicknessMm ?? 18;
      for (let rIdx = 0; rIdx < ribCount; rIdx++) {
        const offsetX = ((rIdx + 1) / (ribCount + 1)) * innerWidthMm;
        addPart({
          partId: `part-arch-rib-${rIdx + 1}`,
          partKey: `arch-rib-${rIdx + 1}`,
          label: `قید قوس ${rIdx + 1}`,
          semanticRole: 'DIVIDER',
          layerId: 'layer-substructure',
          orientation: 'VERTICAL_SIDE',
          dimsMm: { widthMm: ribH, heightMm: ribD, thicknessMm: ribT },
          localTransformMm: {
            xMm: innerCenterX - innerWidthMm / 2 + offsetX,
            yMm: elevationToWorldY(H - fasciaH, ribH, 'BOTTOM'),
            zMm: carcassCenterZ,
            rotXDeg: 0,
            rotYDeg: 0,
            rotZDeg: 0,
          },
          ...(cfg.substructureMaterialId ? { materialId: cfg.substructureMaterialId } : commonMat),
          materialRole: 'HIDDEN_SUBSTRUCTURE',
          visibilityFlags: { hiddenInScene: false, exteriorVisible: false, concealedStructure: true, excludeFromBuild: false },
          locked: false,
          faces: {},
        });
      }
    }
  }

  // 6. Dividers
  // Keep only the layout intent in the config. Resolve clear openings from
  // the current carcass on every rebuild, including an advanced width edit.
  const boardZones = cfg.boardUnits && cfg.zones.every(z => z.side === 'FRONT' &&
    z.widthMode === 'FLEX' && z.startXMm === undefined && z.bottomElevationMm === undefined)
    ? cfg.zones : [];
  const innerBase = plinthH + bottomInset;
  const workTop = cfg.shelves.find(sh => sh.id === 'work')?.elevationFromFloorMm;
  const innerCeiling = Math.min(workTop ?? Infinity, plinthH + carcassHeightMm - topInset);
  const clearHeight = innerCeiling - innerBase;
  const backReserve = cfg.back.mode === 'NONE' ? 0 : cfg.back.thicknessMm +
    (cfg.back.mode === 'FULL_OVERLAY' ? 0 : calc?.carcass.backSetbackMm ?? cfg.back.setbackFromRearMm);
  const usableDepth = Math.max(1, carcassDepthMm - backReserve);
  const dividers = [...cfg.dividers];
  const shelves = [...cfg.shelves];
  const openings = new Map<string, { start: number; width: number }>();
  const openingSpan = innerWidthMm - boardT * (boardZones.length - 1);
  const sumWeight = boardZones.reduce((sum, z) => sum + z.weight, 0);
  let weight = 0;
  for (const [index, zone] of boardZones.entries()) {
    const start = fromUm(Math.round(toUm(openingSpan) * weight / sumWeight)) + index * boardT;
    weight += zone.weight;
    const end = fromUm(Math.round(toUm(openingSpan) * weight / sumWeight)) + index * boardT;
    openings.set(zone.id, { start, width: Math.max(1, end - start) });
    if (index > 0) dividers.push({
      id: 'bay-' + zone.id, xMm: start - boardT / 2, thicknessMm: boardT, depthMm: usableDepth,
      bottomYMm: innerBase, topYMm: innerCeiling,
    });
    const count = zone.kind === 'DRAWER_STACK' || zone.drawerCount ? 0 : zone.boardShelfCount ?? 0;
    for (let n = 1; n <= count; n++) {
      shelves.push({
        id: 'bay-' + zone.id + '-' + n, kind: 'SHELF', zoneId: zone.id,
        elevationFromFloorMm: innerBase + fromUm(Math.round(toUm(clearHeight + boardT) * n / (count + 1))) - boardT,
        thicknessMm: boardT, frontSetbackMm: 0, depthMm: usableDepth,
      });
    }
  }
  for (let dIdx = 0; dIdx < dividers.length; dIdx++) {
    const div = dividers[dIdx]!;
    const divH = (div.topYMm ?? (plinthH + carcassHeightMm - topInset)) - Math.max(plinthH + bottomInset, div.bottomYMm);
    const divD = div.depthMm ?? carcassDepthMm;
    addPart({
      partId: `part-divider-${div.id}`,
      partKey: `divider-${div.id}`,
      label: `جداکننده ${dIdx + 1}`,
      semanticRole: 'DIVIDER',
      layerId: 'layer-interior',
      orientation: 'VERTICAL_SIDE',
      dimsMm: { widthMm: Math.max(10, divH), heightMm: divD, thicknessMm: div.thicknessMm },
      localTransformMm: {
        xMm: innerCenterX - innerWidthMm / 2 + div.xMm,
        yMm: elevationToWorldY(Math.max(plinthH + bottomInset, div.bottomYMm), Math.max(10, divH), 'BOTTOM'),
        zMm: carcassCenterZ + (dIdx >= cfg.dividers.length ? backReserve / 2 : 0),
        rotXDeg: 0,
        rotYDeg: 0,
        rotZDeg: 0,
      },
      ...commonMat,
      visibilityFlags: { hiddenInScene: false, exteriorVisible: false, concealedStructure: false, excludeFromBuild: false },
      locked: false,
      faces: {},
    });
  }

  // 7. Lower & Positioned Functional Zones (Front & Back Double-Sided: Doors, Glass Doors, Full Multi-Part Drawers)
  const isZonePositioned = (z: FurnitureZoneConfig): boolean =>
    z.startXMm !== undefined ||
    (z.bottomElevationMm !== undefined && z.bottomElevationMm > plinthH + 20);
  const zoneBounds = new Map<string, { startX: number; widthMm: number }>();

  for (const faceSide of ['FRONT', 'BACK'] as const) {
    const sideZones = cfg.zones.filter(z => (z.side ?? 'FRONT') === faceSide);
    if (sideZones.length === 0) continue;
    const isBackSide = faceSide === 'BACK';
    const flowZones = sideZones.filter(z => !isZonePositioned(z));
    const fixedZonesSum = flowZones.filter(z => z.widthMode === 'FIXED_MM').reduce((acc, z) => acc + (z.widthMm ?? 0), 0);
    const fixedScale = fixedZonesSum > innerWidthMm && fixedZonesSum > 0 ? innerWidthMm / fixedZonesSum : 1;
    const scaledFixedSum = flowZones
      .filter(z => z.widthMode === 'FIXED_MM')
      .reduce((acc, z) => acc + Math.max(40, Math.round((z.widthMm ?? innerWidthMm) * fixedScale)), 0);
    const flexWeightSum = flowZones.filter(z => z.widthMode === 'FLEX').reduce((acc, z) => acc + z.weight, 0);
    const flexAvailableMm = Math.max(0, innerWidthMm - scaledFixedSum);

    let zoneCursorX = innerCenterX - innerWidthMm / 2;

    for (let zIdx = 0; zIdx < sideZones.length; zIdx++) {
      const zone = sideZones[zIdx]!;
      const isPositioned = isZonePositioned(zone);
      const opening = openings.get(zone.id);
      const zoneStartXLocal = opening?.start ?? zone.startXMm ?? 0;
      const zoneStartAbsX = opening || isPositioned
        ? (innerCenterX - innerWidthMm / 2) + zoneStartXLocal
        : zoneCursorX;
      const zoneW = opening ? opening.width : isPositioned
        ? Math.min(zone.widthMm ?? innerWidthMm, Math.max(40, innerWidthMm - zoneStartXLocal))
        : zone.widthMode === 'FIXED_MM'
          ? Math.max(40, Math.round((zone.widthMm ?? innerWidthMm) * fixedScale))
          : flexWeightSum > 0
            ? fromUm(Math.round(toUm(flexAvailableMm) * (zone.weight / flexWeightSum)))
            : innerWidthMm / Math.max(1, flowZones.length);
      const zoneCenterX = zoneStartAbsX + zoneW / 2;
      zoneBounds.set(zone.id, { startX: zoneStartAbsX - (innerCenterX - innerWidthMm / 2), widthMm: zoneW });

      const boardDrawers = opening && (zone.kind === 'DRAWER_STACK' || zone.drawerCount > 0);
      const frontHeightMm = zone.heightMm ?? (opening
        ? Math.max(1, clearHeight + (boardDrawers ? 0 : bottomInset))
        : Math.max(100, cfg.lowerHeightMm - (cfg.boardThicknessMm ?? 18)));
      const zoneBottomY = zone.bottomElevationMm ?? (boardDrawers ? innerBase : plinthH);
      const zoneDepth = Math.min(carcassDepthMm, zone.depthMm ?? carcassDepthMm);
      const doorPlaneZ = isBackSide
        ? carcassCenterZ - carcassDepthMm / 2 - boardT / 2
        : carcassCenterZ + carcassDepthMm / 2 + boardT / 2;
      const doorRotYDeg = isBackSide ? 180 : 0;
      const zoneMat = {
        ...commonMat,
        ...(zone.materialId ? { materialId: zone.materialId } : {}),
        ...(zone.materialType ? { materialType: zone.materialType } : {}),
        ...(zone.finish ? { finish: zone.finish } : {}),
      };

      // Doors / Glass Doors
      if (!boardDrawers && (zone.front === 'DOOR' || zone.front === 'GLASS_DOOR')) {
        const leafCount = zone.leafCount;
        const doorOuterGap = calc ? calc.doors.widthGapMm / 2 : zone.doorOuterGapMm;
        const doorCenterGap = calc ? calc.doors.widthGapMm : zone.doorCenterGapMm;
        const horizGaps = doorOuterGap * 2 + Math.max(0, leafCount - 1) * doorCenterGap;
        const splitW = distributeEqualSpan({
          totalSpanMm: zoneW,
          count: leafCount,
          gapsMm: horizGaps,
          stepQuantumMm: 1,
        });
        const heightGapTotal = calc ? calc.doors.baseHeightGapMm : 2 * zone.doorOuterGapMm;
        const golaTopDeduct = calc?.doors.golaEnabled ? calc.doors.golaTopDeductionMm : 0;
        const leafH = Math.max(50, frontHeightMm - heightGapTotal - golaTopDeduct);

        if (splitW.ok) {
          let leafCursor = zoneStartAbsX + doorOuterGap;
          for (let l = 0; l < leafCount; l++) {
            const leafW = splitW.partsMm[l]!;
            const doorId = `part-zone-${zone.id}-door-${l + 1}`;
            const isGlassDoor = zone.front === 'GLASS_DOOR';
            const fw = calc ? calc.doors.frameRailWidthMm : zone.frameWidthMm;
            const glassClear = calc ? calc.doors.glassClearanceMm : zone.glassClearanceMm;
            const glassThick = calc ? calc.doors.glassThicknessMm : 4;
            const openingW = Math.max(20, leafW - 2 * fw);
            const openingH = Math.max(20, leafH - 2 * fw);

            addPart({
              partId: doorId,
              partKey: `zone-${zone.id}-door-${l + 1}`,
              label: zone.label
                ? `${zone.label}${leafCount > 1 ? ` (${l + 1})` : ''}`
                : isGlassDoor ? `درب شیشه‌خور ${zIdx + 1}-${l + 1}` : `درب ${zIdx + 1}-${l + 1}`,
              semanticRole: 'DOOR',
              layerId: 'layer-facade',
              orientation: 'VERTICAL_FACE',
              dimsMm: { widthMm: leafW, heightMm: leafH, thicknessMm: boardT },
              localTransformMm: {
                xMm: leafCursor + leafW / 2,
                yMm: elevationToWorldY(zoneBottomY + doorOuterGap, leafH, 'BOTTOM'),
                zMm: doorPlaneZ,
                rotXDeg: 0,
                rotYDeg: doorRotYDeg,
                rotZDeg: 0,
              },
              ...zoneMat,
              visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
              locked: false,
              faces: isGlassDoor
                ? {
                    FRONT: {
                      faceId: `${doorId}-front`,
                      surface: {
                        faceFeatures: [{
                          id: `win-${zone.id}-${l + 1}`,
                          kind: 'WINDOW_OPENING',
                          refEdgeX: 'LEFT',
                          refEdgeY: 'BOTTOM',
                          xMm: fw,
                          yMm: fw,
                          centered: false,
                          widthMm: openingW,
                          heightMm: openingH,
                          cornerRadiusMm: 0,
                          face: 'FRONT',
                          through: true,
                          glassInfill: {
                            enabled: true,
                            clearanceMm: glassClear,
                            thicknessMm: glassThick,
                          },
                        }],
                      },
                    },
                  }
                : {},
            });

            leafCursor += leafW + doorCenterGap;
          }
        }
      }

      // Drawers (`DRAWER_STACK` or `drawerCount > 0`): full multi-part drawer generation!
      const drawerCount = zone.drawerCount > 0 ? zone.drawerCount : zone.kind === 'DRAWER_STACK' ? 2 : 0;
      if (drawerCount > 0) {
        const gapMm = 3;
        const totalGapMm = (drawerCount + 1) * gapMm;
        const hasExplicitHeights =
          Array.isArray(zone.drawerHeightsMm) && zone.drawerHeightsMm.length === drawerCount;
        const splitH = hasExplicitHeights
          ? { ok: true as const, partsMm: zone.drawerHeightsMm! }
          : distributeEqualSpan({
              totalSpanMm: frontHeightMm,
              count: drawerCount,
              gapsMm: totalGapMm,
              stepQuantumMm: 1,
            });

        if (splitH.ok) {
          let curY = zoneBottomY + gapMm;
          const slideClearanceTotal = calc ? 2 * calc.drawersAndHardware.drawerSlideClearancePerSideMm : 26;
          const drawerBackDeduct = calc ? calc.drawersAndHardware.drawerBackLengthDeductionMm : 50;
          const drawerHeightDiff = calc ? calc.drawersAndHardware.drawerFrontToBoxHeightDiffMm : 30;
          const drawerSideThick = calc ? calc.drawersAndHardware.drawerBoxSideThicknessMm : 16;
          const drawerBotThick = calc ? calc.drawersAndHardware.drawerBottomThicknessMm : 8;
          const drawerBotClear = calc ? calc.drawersAndHardware.drawerBottomClearanceMm : 14;
          const boxW = Math.max(80, zoneW - slideClearanceTotal);
          const boxD = Math.max(120, boardDrawers
            ? Math.min(usableDepth, zoneDepth - drawerBackDeduct) : zoneDepth - drawerBackDeduct);
          const boxCenterZ = isBackSide
            ? carcassCenterZ - carcassDepthMm / 2 + boxD / 2 + 10
            : carcassCenterZ + carcassDepthMm / 2 - boxD / 2 - (boardDrawers ? 0 : 10);
          const drawerBackZ = isBackSide
            ? boxCenterZ + boxD / 2 - drawerSideThick / 2
            : boxCenterZ - boxD / 2 + drawerSideThick / 2;

          for (let dr = 0; dr < drawerCount; dr++) {
            const drFrontH = splitH.partsMm[dr]!;
            const drFrontW = Math.max(80, zoneW - (calc ? calc.doors.widthGapMm : 4));
            const boxH = Math.max(45, drFrontH - drawerHeightDiff);
            const prefix = `part-zone-${zone.id}-drawer-${dr + 1}`;

            // 1. Drawer Front
            addPart({
              partId: `${prefix}-front`,
              partKey: `zone-${zone.id}-drawer-${dr + 1}-front`,
              label: zone.label
                ? `${zone.label}${drawerCount > 1 ? ` ${dr + 1}` : ''}`
                : `پیشانی کشو ${dr + 1}`,
              semanticRole: 'DRAWER_FRONT',
              layerId: 'layer-facade',
              orientation: 'VERTICAL_FACE',
              dimsMm: { widthMm: drFrontW, heightMm: drFrontH, thicknessMm: boardT },
              localTransformMm: {
                xMm: zoneCenterX,
                yMm: elevationToWorldY(curY, drFrontH, 'BOTTOM'),
                zMm: doorPlaneZ,
                rotXDeg: 0,
                rotYDeg: doorRotYDeg,
                rotZDeg: 0,
              },
              ...zoneMat,
              visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
              locked: false,
              faces: {},
            });

            // 2 & 3. Drawer Left & Right Box Sides
            for (const side of ['left', 'right'] as const) {
              addPart({
                partId: `${prefix}-side-${side}`,
                partKey: `zone-${zone.id}-drawer-${dr + 1}-side-${side}`,
                label: `بدنه ${side === 'left' ? 'چپ' : 'راست'} کشو ${dr + 1}`,
                semanticRole: side === 'left' ? 'DRAWER_SIDE_LEFT' : 'DRAWER_SIDE_RIGHT',
                layerId: 'layer-interior',
                orientation: 'VERTICAL_SIDE',
                dimsMm: { widthMm: boxH, heightMm: boxD, thicknessMm: drawerSideThick },
                localTransformMm: {
                  xMm: zoneCenterX + (side === 'left' ? -boxW / 2 + drawerSideThick / 2 : boxW / 2 - drawerSideThick / 2),
                  yMm: elevationToWorldY(curY + 10, boxH, 'BOTTOM'),
                  zMm: boxCenterZ,
                  rotXDeg: 0,
                  rotYDeg: 0,
                  rotZDeg: 0,
                },
                materialId: cfg.substructureMaterialId ?? 'raw_mdf_16',
                materialRole: 'HIDDEN_SUBSTRUCTURE',
                visibilityFlags: { hiddenInScene: false, exteriorVisible: false, concealedStructure: true, excludeFromBuild: false },
                locked: false,
                faces: {},
              });
            }

            // 4. Drawer Back
            addPart({
              partId: `${prefix}-back`,
              partKey: `zone-${zone.id}-drawer-${dr + 1}-back`,
              label: `پشتی کشو ${dr + 1}`,
              semanticRole: 'DRAWER_BACK',
              layerId: 'layer-interior',
              orientation: 'VERTICAL_FACE',
              dimsMm: { widthMm: Math.max(40, boxW - 2 * drawerSideThick), heightMm: boxH, thicknessMm: drawerSideThick },
              localTransformMm: {
                xMm: zoneCenterX,
                yMm: elevationToWorldY(curY + 10, boxH, 'BOTTOM'),
                zMm: drawerBackZ,
                rotXDeg: 0,
                rotYDeg: 0,
                rotZDeg: 0,
              },
              materialId: cfg.substructureMaterialId ?? 'raw_mdf_16',
              materialRole: 'HIDDEN_SUBSTRUCTURE',
              visibilityFlags: { hiddenInScene: false, exteriorVisible: false, concealedStructure: true, excludeFromBuild: false },
              locked: false,
              faces: {},
            });

            // 5. Drawer Bottom
            addPart({
              partId: `${prefix}-bottom`,
              partKey: `zone-${zone.id}-drawer-${dr + 1}-bottom`,
              label: `کف کشو ${dr + 1}`,
              semanticRole: 'DRAWER_BOTTOM',
              layerId: 'layer-substructure',
              orientation: 'HORIZONTAL_BOARD',
              dimsMm: { widthMm: Math.max(40, boxW - 20), heightMm: Math.max(100, boxD - 20), thicknessMm: drawerBotThick },
              localTransformMm: {
                xMm: zoneCenterX,
                yMm: elevationToWorldY(curY + drawerBotClear, drawerBotThick, 'BOTTOM'),
                zMm: boxCenterZ,
                rotXDeg: 0,
                rotYDeg: 0,
                rotZDeg: 0,
              },
              materialId: 'hdf_8mm',
              materialRole: 'HIDDEN_SUBSTRUCTURE',
              visibilityFlags: { hiddenInScene: false, exteriorVisible: false, concealedStructure: true, excludeFromBuild: false },
              locked: false,
              faces: {},
            });

            // 6. Drawer Slide Hardware
            addPart({
              partId: `${prefix}-slides`,
              partKey: `zone-${zone.id}-drawer-${dr + 1}-slides`,
              label: `ریل کشو ${dr + 1}`,
              semanticRole: 'DRAWER_BOX',
              layerId: 'layer-accessory',
              orientation: 'HORIZONTAL_BOARD',
              dimsMm: { widthMm: 26, heightMm: boxD, thicknessMm: 45 },
              localTransformMm: {
                xMm: zoneCenterX,
                yMm: elevationToWorldY(curY + 20, 45, 'BOTTOM'),
                zMm: boxCenterZ,
                rotXDeg: 0,
                rotYDeg: 0,
                rotZDeg: 0,
              },
              sheetNestable: false,
              materialCostExempt: true,
              isHardwareAccessory: true,
              sku: 'HW-DRAWER-SLIDE-PAIR',
              visibilityFlags: { hiddenInScene: true, exteriorVisible: false, concealedStructure: true, excludeFromBuild: false },
              locked: false,
              faces: {},
            });

            curY += drFrontH + gapMm;
          }
        }
      }

      if (!isPositioned) {
        zoneCursorX += zoneW;
      }
    }
  }

  // 8. Interior & Floating Shelves
  const hasUnderShelfLiner = cfg.linerLocations.includes('UNDER_SHELF');
  for (let sIdx = 0; sIdx < shelves.length; sIdx++) {
    const sh = shelves[sIdx]!;
    let shelfStartX = 0;
    let shelfWidthMm = innerWidthMm;

    if (sh.zoneId && zoneBounds.has(sh.zoneId)) {
      const zb = zoneBounds.get(sh.zoneId)!;
      shelfStartX = zb.startX;
      shelfWidthMm = zb.widthMm;
    } else if (sh.startXMm !== undefined && sh.endXMm !== undefined) {
      shelfStartX = sh.startXMm;
      shelfWidthMm = Math.max(20, sh.endXMm - sh.startXMm);
    }

    const boardShelf = sIdx >= cfg.shelves.length ||
      (!!cfg.boardThicknessMm && !sh.depthMm && (sh.id === 'work' || sh.id === 'display'));
    const shelfD = sh.depthMm ?? (boardShelf ? Math.max(1, usableDepth - sh.frontSetbackMm)
      : Math.max(100, carcassDepthMm - (calc ? calc.carcass.baseShelfDepthDeductionMm : sh.frontSetbackMm)));
    const shelfPartId = `part-shelf-${sh.id}`;
    const worldX = (innerCenterX - innerWidthMm / 2) + shelfStartX + shelfWidthMm / 2;

    addPart({
      partId: shelfPartId,
      partKey: `shelf-${sh.id}`,
      label: sh.kind === 'FLOATING_SHELF' ? `شلف معلق ${sIdx + 1}` : `طبقه ${sIdx + 1}`,
      semanticRole: sh.kind === 'FLOATING_SHELF' ? 'FLOATING_SHELF' : 'SHELF',
      layerId: 'layer-interior',
      orientation: 'HORIZONTAL_BOARD',
      dimsMm: { widthMm: shelfWidthMm, heightMm: shelfD, thicknessMm: sh.thicknessMm },
      localTransformMm: {
        xMm: worldX,
        yMm: elevationToWorldY(sh.elevationFromFloorMm, sh.thicknessMm, 'BOTTOM'),
        zMm: carcassCenterZ + ((boardShelf ? backReserve : 0) - sh.frontSetbackMm) / 2,
        rotXDeg: 0,
        rotYDeg: 0,
        rotZDeg: 0,
      },
      ...(sh.materialId ? { materialId: sh.materialId } : commonMat),
      ...(sh.finish ? { finish: sh.finish } : {}),
      visibilityFlags: { hiddenInScene: false, exteriorVisible: false, concealedStructure: false, excludeFromBuild: false },
      locked: false,
      faces: {
        BOTTOM: {
          faceId: `${shelfPartId}-bottom`,
          ...(sh.lightLiner === true || (sh.lightLiner !== false && hasUnderShelfLiner && sIdx === 0)
            ? {
                surface: {
                  surfaceElements: [{
                    id: `liner-under-${sh.id}`,
                    kind: 'LIGHT_LINER',
                    variant: 'recessed',
                    orientation: 'HORIZONTAL',
                    refEdge: 'TOP',
                    offsetMm: calc?.accessoriesAndLighting.ledChannelOffsetMm ?? 15,
                    widthMm: calc?.accessoriesAndLighting.ledChannelWidthMm ?? 14,
                    depthMm: calc?.accessoriesAndLighting.ledChannelDepthMm ?? 6,
                    spanMode: 'FULL',
                    startMarginMm: 0,
                    endMarginMm: 0,
                  }],
                },
              }
            : {}),
        },
      },
    });
  }

  // 9. Stemware Racks (3 modes)
  for (let rIdx = 0; rIdx < cfg.stemwareRacks.length; rIdx++) {
    const rack = cfg.stemwareRacks[rIdx]!;
    const rackPartId = `part-stemware-${rack.id}`;
    if (rack.mode === 'MACHINING_ONLY' && rack.shelfId) {
      const targetShelf = parts.find(p => p.partId === `part-shelf-${rack.shelfId}` || p.partId === rack.shelfId);
      if (targetShelf) {
        const bottomFace = targetShelf.faces.BOTTOM ?? { faceId: `${targetShelf.partId}-bottom` };
        const existingAcc = bottomFace.surface?.independentAccessories ?? [];
        targetShelf.faces.BOTTOM = {
          ...bottomFace,
          surface: {
            ...(bottomFace.surface ?? {}),
            independentAccessories: [
              ...existingAcc,
              {
                id: rack.id,
                kind: 'STEMWARE_RACK',
                mode: 'MACHINING_ONLY',
                face: 'BOTTOM',
                widthMm: rack.widthMm,
                depthMm: rack.depthMm,
                heightMm: rack.heightMm,
                xMm: rack.xMm ?? 20,
                yMm: rack.yMm ?? 20,
                railCount: rack.railCount,
                pitchMm: rack.pitchMm,
                slotWidthMm: rack.slotWidthMm,
                quantity: 1,
                slotDepthMm: 6,
              },
            ],
          },
        };
      }
      continue;
    }

    const isHardware = rack.mode === 'HARDWARE_ACCESSORY';
    const boardThick = isHardware
      ? rack.heightMm
      : ([16, 18, 25, 32].includes(rack.heightMm) ? rack.heightMm : 18);
    const host = cfg.boardUnits && isHardware && rack.shelfId
      ? parts.find(p => p.partKey === 'shelf-' + rack.shelfId) : undefined;
    const rackElevMm = host ? host.localTransformMm.yMm - host.dimsMm.thicknessMm / 2 - boardThick
      : rack.yMm ?? plinthH + carcassHeightMm - 400;
    const rackXMm = rack.xMm !== undefined ? (innerCenterX - innerWidthMm / 2) + rack.xMm : innerCenterX;
    addPart({
      partId: rackPartId,
      partKey: `stemware-${rack.id}`,
      label: `جاگیلاسی ${rIdx + 1}`,
      semanticRole: 'STEMWARE_RACK',
      layerId: 'layer-accessory',
      orientation: 'HORIZONTAL_BOARD',
      dimsMm: { widthMm: rack.widthMm, heightMm: rack.depthMm, thicknessMm: boardThick },
      localTransformMm: {
        xMm: rackXMm,
        yMm: elevationToWorldY(rackElevMm, boardThick, 'BOTTOM'),
        zMm: carcassCenterZ,
        rotXDeg: 0,
        rotYDeg: 0,
        rotZDeg: 0,
      },
      sheetNestable: !isHardware,
      materialCostExempt: isHardware,
      isHardwareAccessory: isHardware,
      ...(rack.sku ? { sku: rack.sku } : { sku: 'HW-STEMWARE-RACK' }),
      visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
      locked: false,
      faces: {},
    });
  }

  // Emit back panel part(s); split oversized back (>1830mm in both width & height) into lower + upper so it nests on standard 3660x1830 sheets
  if (cfg.back.mode !== 'NONE') {
    const backT = cfg.back.thicknessMm;
    const eng = cfg.back.mode === 'GROOVED' ? (calc?.carcass.backGrooveDepthMm ?? cfg.back.grooveEngagementMm) : 0;
    const backW = calc
      ? Math.max(60, carcassLengthMm - calc.carcass.backWidthDeductionMm + 2 * eng)
      : (cfg.back.mode === 'FULL_OVERLAY' ? carcassLengthMm : fromUm(toUm(innerWidthMm) + 2 * toUm(eng)));
    const totalBackH = calc
      ? Math.max(60, carcassHeightMm - calc.carcass.backHeightDeductionBaseMm + 2 * eng)
      : (cfg.back.mode === 'FULL_OVERLAY' ? carcassHeightMm : fromUm(toUm(carcassHeightMm - topInset - bottomInset) + 2 * toUm(eng)));
    const backZones = cfg.zones.filter(z => (z.side ?? 'FRONT') === 'BACK');
    const maxBackZoneDepth = backZones.length > 0
      ? Math.min(carcassDepthMm - backT - 40, Math.max(...backZones.map(z => z.depthMm ?? Math.round(carcassDepthMm * 0.35))))
      : 0;
    const backSetback = calc?.carcass.backSetbackMm ?? cfg.back.setbackFromRearMm;
    const zBack = backZones.length > 0
      ? carcassCenterZ - carcassDepthMm / 2 + maxBackZoneDepth + backT / 2
      : cfg.back.mode === 'FULL_OVERLAY'
        ? carcassCenterZ - carcassDepthMm / 2 + backT / 2
        : carcassCenterZ - carcassDepthMm / 2 + backSetback + backT / 2;
    const backExt = cfg.back.exteriorVisible || cfg.back.doubleSided || cfg.back.mode === 'DECORATIVE';

    if (backW > 1830 && totalBackH > 1830) {
      const splitH1 = Math.min(totalBackH - 100, Math.max(100, cfg.lowerHeightMm));
      const splitH2 = fromUm(toUm(totalBackH) - toUm(splitH1));
      addPart({
        partId: 'part-back-panel-lower',
        partKey: 'back-panel-lower',
        label: 'پشتی پایین',
        semanticRole: 'BACK',
        layerId: backExt ? 'layer-structure' : 'layer-substructure',
        orientation: 'VERTICAL_FACE',
        dimsMm: { widthMm: backW, heightMm: splitH1, thicknessMm: backT },
        localTransformMm: {
          xMm: innerCenterX,
          yMm: elevationToWorldY(plinthH + bottomInset, splitH1, 'BOTTOM'),
          zMm: zBack,
          rotXDeg: 0,
          rotYDeg: 0,
          rotZDeg: 0,
        },
        ...(cfg.back.materialId ? { materialId: cfg.back.materialId } : commonMat),
        ...(cfg.back.materialType ? { materialType: cfg.back.materialType } : {}),
        ...(cfg.back.finish ? { finish: cfg.back.finish } : {}),
        materialRole: backExt ? 'VISIBLE_FACADE' : 'HIDDEN_SUBSTRUCTURE',
        visibilityFlags: { hiddenInScene: false, exteriorVisible: backExt, concealedStructure: !backExt, excludeFromBuild: false },
        locked: false,
        faces: {},
      });
      addPart({
        partId: 'part-back-panel-upper',
        partKey: 'back-panel-upper',
        label: 'پشتی بالا',
        semanticRole: 'BACK',
        layerId: backExt ? 'layer-structure' : 'layer-substructure',
        orientation: 'VERTICAL_FACE',
        dimsMm: { widthMm: backW, heightMm: splitH2, thicknessMm: backT },
        localTransformMm: {
          xMm: innerCenterX,
          yMm: elevationToWorldY(plinthH + bottomInset + splitH1, splitH2, 'BOTTOM'),
          zMm: zBack,
          rotXDeg: 0,
          rotYDeg: 0,
          rotZDeg: 0,
        },
        ...(cfg.back.materialId ? { materialId: cfg.back.materialId } : commonMat),
        ...(cfg.back.materialType ? { materialType: cfg.back.materialType } : {}),
        ...(cfg.back.finish ? { finish: cfg.back.finish } : {}),
        materialRole: backExt ? 'VISIBLE_FACADE' : 'HIDDEN_SUBSTRUCTURE',
        visibilityFlags: { hiddenInScene: false, exteriorVisible: backExt, concealedStructure: !backExt, excludeFromBuild: false },
        locked: false,
        faces: {},
      });
    } else {
      addPart({
        partId: 'part-back-panel',
        partKey: 'back-panel',
        label: 'پشتی بدنه',
        semanticRole: 'BACK',
        layerId: backExt ? 'layer-structure' : 'layer-substructure',
        orientation: 'VERTICAL_FACE',
        dimsMm: { widthMm: backW, heightMm: totalBackH, thicknessMm: backT },
        localTransformMm: {
          xMm: innerCenterX,
          yMm: elevationToWorldY(plinthH + bottomInset, totalBackH, 'BOTTOM'),
          zMm: zBack,
          rotXDeg: 0,
          rotYDeg: 0,
          rotZDeg: 0,
        },
        ...(cfg.back.materialId ? { materialId: cfg.back.materialId } : commonMat),
        ...(cfg.back.materialType ? { materialType: cfg.back.materialType } : {}),
        ...(cfg.back.finish ? { finish: cfg.back.finish } : {}),
        materialRole: backExt ? 'VISIBLE_FACADE' : 'HIDDEN_SUBSTRUCTURE',
        visibilityFlags: { hiddenInScene: false, exteriorVisible: backExt, concealedStructure: !backExt, excludeFromBuild: false },
        locked: false,
        faces: {},
      });
    }
  }

  // 10b. Attached Linear Trims (Crown, Plinth Trim, Under-Light)
  const solvedAttachedTrims: BuiltFurnitureMetadata['attachedTrims'] = {};
  const hasAnyAttachedTrim = Boolean(
    cfg.attachedTrims?.crown?.enabled ||
      cfg.attachedTrims?.plinthTrim?.enabled ||
      cfg.attachedTrims?.underLight?.enabled,
  );

  if (cfg.attachedTrims?.crown?.enabled) {
    const cr = cfg.attachedTrims.crown;
    const perimeterMm = computeTrimPerimeterMm(carcassLengthMm, carcassDepthMm, cr.wrapSides);
    const cornerCount90 = cr.wrapSides === 'THREE_SIDED' ? 2 : cr.wrapSides === 'FRONT_ONLY' ? 0 : 1;
    const solvedCrown = solveLinearTrim(
      {
        schemaVersion: 1,
        trimCategory: 'CROWN',
        coatingMode: cr.coatingMode as TrimCoatingMode,
        lengthInputMode: 'TOTAL_METERS',
        totalLengthMm: perimeterMm,
        cornerCount90,
        setbackFromUnitFrontMm: cr.setbackFromUnitFrontMm,
        mainBody: {
          heightBasis: 'MAIN_BODY',
          heightMm: cr.heightMm,
          thicknessMm: cr.thicknessMm,
          profile: cr.profile as TrimBodyProfile,
        },
        topCap: { mode: cr.topCapMode as TrimTopCapMode },
      },
      {
        ...(cfg.materialId ? { defaultMaterialId: cfg.materialId } : {}),
        ...(cfg.materialType ? { defaultMaterialType: cfg.materialType } : {}),
      },
    );
    solvedAttachedTrims.crown = solvedCrown;
    addPart({
      partId: 'part-attached-crown-front',
      partKey: 'attached-crown-front',
      label: 'تاج پیرامونی سازه',
      semanticRole: 'ARCH_FACIA',
      layerId: 'layer-facade',
      orientation: 'VERTICAL_FACE',
      dimsMm: {
        widthMm: carcassLengthMm,
        heightMm: solvedCrown.bodyCutHeightMm,
        thicknessMm: solvedCrown.bodyDoubling.effectiveThicknessMm,
      },
      localTransformMm: {
        xMm: carcassCenterX,
        yMm: elevationToWorldY(H + 1, solvedCrown.bodyCutHeightMm, 'BOTTOM'),
        zMm:
          carcassCenterZ +
          carcassDepthMm / 2 +
          cr.setbackFromUnitFrontMm -
          solvedCrown.bodyDoubling.effectiveThicknessMm / 2,
        rotXDeg: 0,
        rotYDeg: 0,
        rotZDeg: 0,
      },
      ...commonMat,
      materialRole: 'VISIBLE_FACADE',
      visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
      locked: false,
      faces: {},
    });
  }

  if (cfg.attachedTrims?.plinthTrim?.enabled) {
    const pt = cfg.attachedTrims.plinthTrim;
    const perimeterMm = computeTrimPerimeterMm(carcassLengthMm, carcassDepthMm, pt.wrapSides);
    const solvedPlinth = solveLinearTrim(
      {
        schemaVersion: 1,
        trimCategory: 'PLINTH',
        coatingMode: pt.coatingMode as TrimCoatingMode,
        lengthInputMode: 'TOTAL_METERS',
        totalLengthMm: perimeterMm,
        mainBody: {
          heightMm: pt.heightMm,
          thicknessMm: pt.thicknessMm,
          profile: 'FLAT',
        },
        linerChannel: pt.linerEnabled
          ? { enabled: true, mountMode: 'RECESSED', sectionKind: 'STRAIGHT', widthMm: 14, depthMm: 8 }
          : undefined,
        plinthWaterproofSeal: pt.waterproofSeal,
      },
      {
        ...(cfg.materialId ? { defaultMaterialId: cfg.materialId } : {}),
        ...(cfg.materialType ? { defaultMaterialType: cfg.materialType } : {}),
      },
    );
    solvedAttachedTrims.plinthTrim = solvedPlinth;
    const visH = Math.max(16, Math.min(pt.heightMm, plinthH > 0 ? plinthH : pt.heightMm));
    addPart({
      partId: 'part-attached-plinth-trim',
      partKey: 'attached-plinth-trim',
      label: 'نمای پاخور خطی سازه',
      semanticRole: 'PLINTH',
      layerId: 'layer-facade',
      orientation: 'VERTICAL_FACE',
      dimsMm: {
        widthMm: carcassLengthMm,
        heightMm: visH,
        thicknessMm: pt.thicknessMm,
      },
      localTransformMm: {
        xMm: carcassCenterX,
        yMm: elevationToWorldY(0, visH, 'BOTTOM'),
        zMm: carcassCenterZ + carcassDepthMm / 2 + pt.thicknessMm / 2 + 2,
        rotXDeg: 0,
        rotYDeg: 0,
        rotZDeg: 0,
      },
      ...commonMat,
      materialRole: 'VISIBLE_FACADE',
      visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
      locked: false,
      faces: {},
    });
  }

  if (cfg.attachedTrims?.underLight?.enabled) {
    const ul = cfg.attachedTrims.underLight;
    const perimeterMm = computeTrimPerimeterMm(carcassLengthMm, carcassDepthMm, ul.wrapSides);
    const isCover = ul.kind === 'COVER_PANEL';
    const covDepth = Math.min(carcassDepthMm, ul.heightOrDepthMm);
    const solvedUnderLight = solveLinearTrim(
      isCover
        ? {
            schemaVersion: 1,
            trimCategory: 'UNDER_LIGHT_COVER',
            coatingMode: ul.coatingMode as TrimCoatingMode,
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: perimeterMm,
            coverPanel: { depthMm: covDepth, thicknessMm: ul.thicknessMm },
            linerChannel: ul.linerEnabled
              ? {
                  enabled: true,
                  mountMode: 'RECESSED',
                  sectionKind: ul.flangedFlush ? 'FLANGED_FLUSH' : 'STRAIGHT',
                  widthMm: 17,
                  depthMm: 9,
                  ...(ul.flangedFlush ? { flangeWidthMm: 24, flangeDepthMm: 2 } : {}),
                }
              : undefined,
          }
        : {
            schemaVersion: 1,
            trimCategory: 'UNDER_LIGHT_STRIP',
            coatingMode: ul.coatingMode as TrimCoatingMode,
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: perimeterMm,
            mainBody: { heightMm: Math.min(80, ul.heightOrDepthMm), thicknessMm: ul.thicknessMm, profile: 'TWO_STEP' },
            linerChannel: ul.linerEnabled
              ? { enabled: true, mountMode: 'RECESSED', sectionKind: 'STRAIGHT', widthMm: 14, depthMm: 8 }
              : undefined,
          },
      {
        ...(cfg.materialId ? { defaultMaterialId: cfg.materialId } : {}),
        ...(cfg.materialType ? { defaultMaterialType: cfg.materialType } : {}),
      },
    );
    solvedAttachedTrims.underLight = solvedUnderLight;
    const underElevMm = Math.max(
      plinthH + bottomInset + 10,
      H - cfg.topStyle.fasciaHeightMm - ul.thicknessMm - 4,
    );
    addPart({
      partId: 'part-attached-underlight',
      partKey: 'attached-underlight',
      label: isCover ? 'کفی‌پوش زیرچراغی لاینردار' : 'تریشه زیرچراغی سازه',
      semanticRole: 'CUSTOM',
      layerId: 'layer-facade',
      orientation: isCover ? 'HORIZONTAL_BOARD' : 'VERTICAL_FACE',
      dimsMm: isCover
        ? { widthMm: Math.max(40, innerWidthMm - 4), heightMm: covDepth, thicknessMm: ul.thicknessMm }
        : { widthMm: Math.max(40, innerWidthMm - 4), heightMm: Math.min(80, ul.heightOrDepthMm), thicknessMm: ul.thicknessMm },
      localTransformMm: {
        xMm: carcassCenterX,
        yMm: elevationToWorldY(underElevMm, ul.thicknessMm, 'BOTTOM'),
        zMm: isCover
          ? carcassCenterZ
          : carcassCenterZ + carcassDepthMm / 2 + ul.thicknessMm / 2 + 2,
        rotXDeg: 0,
        rotYDeg: 0,
        rotZDeg: 0,
      },
      ...commonMat,
      materialRole: 'VISIBLE_FACADE',
      visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
      locked: false,
      faces: {},
    });
  }

  // 10c. Custom Freeform Parts
  for (const cp of cfg.customParts ?? []) {
    addPart({
      partId: `part-custom-${cp.id}`,
      partKey: `custom-${cp.id}`,
      label: cp.label,
      semanticRole: cp.role,
      layerId: cp.role === 'SHELF' || cp.role === 'FLOATING_SHELF' || cp.role === 'DIVIDER' ? 'layer-interior' : 'layer-facade',
      orientation: cp.orientation,
      dimsMm: { widthMm: cp.widthMm, heightMm: cp.heightMm, thicknessMm: cp.thicknessMm },
      localTransformMm: {
        xMm: cp.xMm,
        yMm: cp.yMm,
        zMm: cp.zMm,
        rotXDeg: 0,
        rotYDeg: cp.rotYDeg,
        rotZDeg: 0,
      },
      ...(cp.materialId ? { materialId: cp.materialId } : commonMat),
      ...(cp.materialType ? { materialType: cp.materialType } : {}),
      ...(cp.finish ? { finish: cp.finish } : {}),
      materialRole: 'VISIBLE_FACADE',
      visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
      locked: false,
      faces: {},
    });
  }

  // Detect `PART_OVERRIDE_CONFLICT` if a previously customized part was removed by config change (`T20`)
  const nextPartIds = new Set(parts.map(p => p.partId));
  if (nextPartIds.size !== parts.length) throw new Error('Duplicate parametric part ID');
  const removed = new Set([...prevPartById.keys()].filter(id => !nextPartIds.has(id)));
  const detached = new Set<string>();
  function referencesSurvive(ids: Array<string | undefined>) {
    const missing = ids.filter((id): id is string => !!id && removed.has(id));
    for (const id of missing) detached.add(id);
    return missing.length === 0;
  }
  const constraints = (previousSpec?.constraints ?? []).filter(c =>
    referencesSurvive([c.targetPartId, c.referencePartId, ...(c.targetPartIds ?? []), ...(c.referencePartIds ?? [])]),
  );
  for (const joint of joints) {
    joint.partAId = instanceIds.get(joint.partAId) ?? joint.partAId;
    joint.partBId = instanceIds.get(joint.partBId) ?? joint.partBId;
    const prior = previousSpec?.joints.find(j =>
      j.partAId === joint.partAId && j.partBId === joint.partBId &&
      j.edgeOrFaceA === joint.edgeOrFaceA && j.edgeOrFaceB === joint.edgeOrFaceB && j.kind === joint.kind);
    if (prior) joint.jointId = prior.jointId;
  }
  const generatedIds = new Set(joints.map(j => j.jointId));
  for (const joint of previousSpec?.joints ?? []) {
    // These connections are derived from the wall mode. Never revive them after a mode change.
    if (generatedIds.has(joint.jointId) ||
        /^joint-(waterfall-(left|right)|(left|right)-col-(outer|inner)-front)$/.test(joint.jointId)) continue;
    if (referencesSurvive([joint.partAId, joint.partBId])) joints.push(joint);
  }
  const overrideConflicts: PartOverrideConflict[] = [...(previousSpec?.overrideConflicts ?? [])];
  if (previousSpec) {
    for (const prev of previousSpec.parts) {
      if (nextPartIds.has(prev.partId)) continue;
      const hasCustomWork =
        detached.has(prev.partId) ||
        prev.metadata?.boardDrilling !== undefined ||
        Boolean(prev.edgeBandsMm) ||
        Boolean(prev.overrides && Object.keys(prev.overrides).length > 0) ||
        Object.values(prev.faces ?? {}).some(
          f =>
            Boolean(f.canvas) ||
            Boolean(f.cncOps?.length) ||
            Boolean(f.surface?.machiningOperations?.length) ||
            Boolean(f.surface?.surfaceElements?.length) ||
            Boolean(f.features?.length),
        );
      if (hasCustomWork && !overrideConflicts.some(c => c.conflictId === `conflict-${prev.partId}`)) {
        overrideConflicts.push({
          conflictId: `conflict-${prev.partId}`,
          partId: prev.partId,
          partLabel: prev.label,
          semanticRole: prev.semanticRole,
          field: 'part',
          reason: `Removed part "${prev.label}" (${prev.partId}) had manual edits or dependent references. Review before production.`,
          resolutionActions: ['remove'],
        });
      }
    }
  }

  const backPanel: BackPanelConfig = {
    mode:
      cfg.back.mode === 'NONE'
        ? 'NONE'
        : cfg.back.mode === 'FULL_OVERLAY'
          ? 'OVERLAY'
          : cfg.back.mode === 'GROOVED'
            ? 'GROOVED'
            : 'INSET',
    thicknessMm: cfg.back.thicknessMm,
    grooveEngagementMm: cfg.back.grooveEngagementMm,
    setbackFromRearMm: cfg.boardThicknessMm ? calc?.carcass.backSetbackMm ?? cfg.back.setbackFromRearMm : cfg.back.setbackFromRearMm,
    veneerOrientation: 'NONE',
    affectsOverallDepth: false,
    exteriorVisible: cfg.back.exteriorVisible || cfg.back.doubleSided || cfg.back.mode === 'DECORATIVE',
    ...(cfg.back.materialId ? { materialId: cfg.back.materialId } : {}),
    ...(cfg.back.materialType ? { materialType: cfg.back.materialType } : {}),
  };

  const spec: ParametricAssemblySpec = {
    modelType: PARAMETRIC_MODEL_TYPE,
    modelVersion: PARAMETRIC_MODEL_VERSION,
    schemaVersion: PARAMETRIC_SCHEMA_VERSION,
    assemblyKind: cfg.subKind === 'ISLAND' ? 'ISLAND' : cfg.subKind === 'DECOR' ? 'DECOR' : 'COFFEE_BAR',
    ...(cfg.partName ? { partName: cfg.partName } : {}),
    overallDimsMm: {
      lengthMm: carcassLengthMm,
      depthMm: carcassDepthMm,
      heightMm: carcassHeightMm,
    },
    backPanel,
    layers: previousSpec?.layers ?? createDefaultDesignLayers(),
    parts,
    joints,
    constraints,
    furnitureConfig: cfg as unknown as Record<string, unknown>,
    ...(overrideConflicts.length > 0 ? { overrideConflicts } : {}),
    ...commonMat,
    ...(cfg.substructureMaterialId ? { substructureMaterialId: cfg.substructureMaterialId } : {}),
    ...(cfg.substructureMaterialType ? { substructureMaterialType: cfg.substructureMaterialType } : {}),
  };

  const solved = solveParametricAssembly(spec);
  return {
    spec: solved.spec,
    metadata: {
      carcassEnvelopeMm: {
        lengthMm: carcassLengthMm,
        depthMm: carcassDepthMm,
        heightMm: carcassHeightMm,
      },
      ...(archGeometry ? { archGeometry } : {}),
      leftOccupiedWidthMm: leftOccupied,
      rightOccupiedWidthMm: rightOccupied,
      innerWidthMm,
      ...(hasAnyAttachedTrim ? { attachedTrims: solvedAttachedTrims } : {}),
    },
    solved,
  };
}
