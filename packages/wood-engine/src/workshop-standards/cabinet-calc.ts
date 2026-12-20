import { z } from 'zod';

const nonNeg = z.number().nonnegative();
const pos = z.number().positive();

export const cabinetUnitsCalcSchema = z.strictObject({
  boardThicknessMm: pos.default(18),
  baseHeightMm: pos.default(720),
  wallHeightMm: pos.default(900),
  tallHeightMm: pos.default(2200),
  coffeeBarHeightMm: pos.default(2000),
  baseDepthMm: pos.default(550),
  wallDepthMm: pos.default(300),
  openDepthMm: pos.default(450),
  tallDepthMm: pos.default(580),
  islandDepthMm: pos.default(900),
  plinthHeightMm: nonNeg.default(140),
  plinthSetbackMm: nonNeg.default(50),
  countertopThicknessMm: pos.default(36),
  countertopFrontOverhangMm: nonNeg.default(25),
  countertopSideOverhangMm: nonNeg.default(0),
  backsplashHeightMm: nonNeg.default(600),
});

export const cabinetCarcassCalcSchema = z.strictObject({
  bottomMountMode: z.enum(['UNDER_SIDES', 'BETWEEN_SIDES']).default('UNDER_SIDES'),
  carcassJoineryMethod: z.enum(['SCREW', 'ELITE_CAM', 'DOWEL']).default('SCREW'),
  topRailWidthMm: pos.default(80),
  doubleRailAndMullionWidthMm: pos.default(60),
  baseShelfDepthDeductionMm: nonNeg.default(50),
  wallShelfDepthDeductionMm: nonNeg.default(30),
  wallBottomTopDiffMm: z.number().default(0),
  backThicknessMm: pos.default(3),
  backMountMode: z.enum(['GROOVED', 'NAILED', 'INSET']).default('GROOVED'),
  backGrooveDepthMm: nonNeg.default(6),
  backSetbackMm: nonNeg.default(18),
  backWidthDeductionMm: nonNeg.default(18),
  backHeightDeductionBaseMm: nonNeg.default(10),
  backHeightDeductionWallMm: nonNeg.default(18),
  backHeightDeductionDishRackMm: nonNeg.default(10),
  system32FrontSetbackMm: nonNeg.default(37),
  system32PitchMm: pos.default(32),
});

export const cabinetDoorsCalcSchema = z.strictObject({
  widthGapMm: nonNeg.default(3),
  baseHeightGapMm: nonNeg.default(10),
  wallHeightGapMm: nonNeg.default(3),
  overlayMode: z.enum(['FULL_OVERLAY', 'HALF_OVERLAY', 'INSET']).default('FULL_OVERLAY'),
  golaEnabled: z.boolean().default(false),
  golaTopDeductionMm: nonNeg.default(35),
  golaMiddleDeductionMm: nonNeg.default(32),
  frameRailWidthMm: pos.default(70),
  frameRailLengthAdditionMm: nonNeg.default(50),
  glassThicknessMm: pos.default(4),
  glassClearanceMm: nonNeg.default(2),
  jPullChamferDeg: z.number().min(0).max(60).default(45),
  jPullGripWidthMm: nonNeg.default(22),
});

export const cabinetDrawersAndHardwareCalcSchema = z.strictObject({
  drawerSlideType: z
    .enum(['BALL_BEARING', 'TANDEM_UNDERMOUNT', 'METAL_BOX'])
    .default('BALL_BEARING'),
  drawerSlideClearancePerSideMm: nonNeg.default(12.7),
  drawerBoxSideThicknessMm: pos.default(16),
  drawerBackLengthDeductionMm: nonNeg.default(90),
  drawerFrontToBoxHeightDiffMm: nonNeg.default(60),
  drawerBottomThicknessMm: pos.default(8),
  drawerBottomClearanceMm: nonNeg.default(14),
  drawerBottomMountMode: z.enum(['GROOVED', 'BOTTOM_NAILED']).default('GROOVED'),
  hingeCupDiameterMm: pos.default(35),
  hingeCupDepthMm: nonNeg.default(12.5),
  hingeEdgeOffsetMm: nonNeg.default(21.5),
  hingeTopBottomOffsetMm: nonNeg.default(95),
  minRemainingWebMm: nonNeg.default(2),
});

export const cabinetEdgeAndCuttingCalcSchema = z.strictObject({
  carcassEdgeBandMm: nonNeg.default(2),
  doorEdgeBandMm: nonNeg.default(2),
  deductEdgeBandFromCut: z.boolean().default(true),
  deductEdgeBandMinMm: nonNeg.default(0.5),
  edgeBandOverhangPerSideMm: nonNeg.default(50),
  minEdgeBandableDimMm: nonNeg.default(70),
  sheetTrimPerSideMm: nonNeg.default(10),
  sawKerfMm: pos.default(3.2),
  sheetWastePercent: z.number().min(0).max(60).default(12),
  edgeBandWastePercent: z.number().min(0).max(60).default(8),
  grainPolicy: z
    .enum(['RESPECT_PART', 'LOCK_VERTICAL_FACADES', 'FREE_ALL'])
    .default('RESPECT_PART'),
});

export const cabinetAccessoriesCalcSchema = z.strictObject({
  underLightValanceWidthMm: nonNeg.default(60),
  addUnderLightToWallFacade: z.boolean().default(true),
  fittingWidthMm: nonNeg.default(80),
  calculateWallFitting: z.boolean().default(true),
  sinkDefaultMaterial: z.enum(['PVC', 'MDF']).default('PVC'),
  sinkAluminumRailCount: z.number().int().min(0).max(6).default(2),
  ledChannelWidthMm: pos.default(14),
  ledChannelDepthMm: pos.default(8),
  ledChannelOffsetMm: nonNeg.default(20),
  defaultCrownHeightMm: nonNeg.default(80),
});

export const cabinetCalcSettingsSchema = z.strictObject({
  units: cabinetUnitsCalcSchema.default(() => cabinetUnitsCalcSchema.parse({})),
  carcass: cabinetCarcassCalcSchema.default(() => cabinetCarcassCalcSchema.parse({})),
  doors: cabinetDoorsCalcSchema.default(() => cabinetDoorsCalcSchema.parse({})),
  drawersAndHardware: cabinetDrawersAndHardwareCalcSchema.default(() =>
    cabinetDrawersAndHardwareCalcSchema.parse({}),
  ),
  edgeAndCutting: cabinetEdgeAndCuttingCalcSchema.default(() =>
    cabinetEdgeAndCuttingCalcSchema.parse({}),
  ),
  accessoriesAndLighting: cabinetAccessoriesCalcSchema.default(() =>
    cabinetAccessoriesCalcSchema.parse({}),
  ),
});
export type CabinetCalcSettings = z.infer<typeof cabinetCalcSettingsSchema>;

export const cabinetCalcSettingsPatchSchema = z.strictObject({
  units: cabinetUnitsCalcSchema.partial().optional(),
  carcass: cabinetCarcassCalcSchema.partial().optional(),
  doors: cabinetDoorsCalcSchema.partial().optional(),
  drawersAndHardware: cabinetDrawersAndHardwareCalcSchema.partial().optional(),
  edgeAndCutting: cabinetEdgeAndCuttingCalcSchema.partial().optional(),
  accessoriesAndLighting: cabinetAccessoriesCalcSchema.partial().optional(),
});
export type CabinetCalcSettingsPatch = z.infer<typeof cabinetCalcSettingsPatchSchema>;

export function defaultCabinetCalcSettings(): CabinetCalcSettings {
  return cabinetCalcSettingsSchema.parse({});
}

export function mergeCabinetCalcSettings(
  base: CabinetCalcSettings,
  patch?: CabinetCalcSettingsPatch | null,
): CabinetCalcSettings {
  if (!patch) return base;
  return cabinetCalcSettingsSchema.parse({
    units: { ...base.units, ...(patch.units ?? {}) },
    carcass: { ...base.carcass, ...(patch.carcass ?? {}) },
    doors: { ...base.doors, ...(patch.doors ?? {}) },
    drawersAndHardware: {
      ...base.drawersAndHardware,
      ...(patch.drawersAndHardware ?? {}),
    },
    edgeAndCutting: { ...base.edgeAndCutting, ...(patch.edgeAndCutting ?? {}) },
    accessoriesAndLighting: {
      ...base.accessoriesAndLighting,
      ...(patch.accessoriesAndLighting ?? {}),
    },
  });
}

export function resolveCabinetCalcSettings(
  workshopStandards?: { cabinetCalc?: CabinetCalcSettings | null } | null,
  projectSettings?: { cabinetCalc?: CabinetCalcSettingsPatch | null } | null,
): CabinetCalcSettings {
  const base = workshopStandards?.cabinetCalc
    ? mergeCabinetCalcSettings(defaultCabinetCalcSettings(), workshopStandards.cabinetCalc)
    : defaultCabinetCalcSettings();
  return mergeCabinetCalcSettings(base, projectSettings?.cabinetCalc);
}

export type CabinetCalcPresetKey =
  | 'KABINETKAR_IR'
  | 'MODERN_GOLA_18'
  | 'NEOCLASSIC_PAINT_18'
  | 'EUROPEAN_BLUM_18';

export interface CabinetCalcPreset {
  key: CabinetCalcPresetKey;
  labelFa: string;
  descriptionFa: string;
  settings: CabinetCalcSettings;
}

export const CABINET_CALC_PRESETS: Record<CabinetCalcPresetKey, CabinetCalcPreset> = {
  KABINETKAR_IR: {
    key: 'KABINETKAR_IR',
    labelFa: 'کابینت‌کار ایران (۱۶ میل)',
    descriptionFa: 'مقادیر کلاسیک ۱۶ میل با زیرچراغ ۶ سانتی، پایه ۱۴ و فیبر ۳ میل',
    settings: mergeCabinetCalcSettings(defaultCabinetCalcSettings(), {
      units: {
        boardThicknessMm: 16,
        plinthHeightMm: 140,
        baseHeightMm: 720,
        wallHeightMm: 900,
        baseDepthMm: 550,
        wallDepthMm: 300,
        openDepthMm: 450,
      },
      carcass: {
        bottomMountMode: 'UNDER_SIDES',
        topRailWidthMm: 80,
        doubleRailAndMullionWidthMm: 60,
        baseShelfDepthDeductionMm: 50,
        wallShelfDepthDeductionMm: 30,
        wallBottomTopDiffMm: 0,
        backThicknessMm: 3,
        backMountMode: 'GROOVED',
        backWidthDeductionMm: 18,
        backHeightDeductionBaseMm: 10,
        backHeightDeductionWallMm: 18,
        backHeightDeductionDishRackMm: 10,
      },
      doors: {
        widthGapMm: 3,
        baseHeightGapMm: 10,
        wallHeightGapMm: 3,
        golaEnabled: false,
        frameRailWidthMm: 70,
        frameRailLengthAdditionMm: 50,
      },
      drawersAndHardware: {
        drawerSlideType: 'BALL_BEARING',
        drawerSlideClearancePerSideMm: 12.7,
        drawerBackLengthDeductionMm: 90,
        drawerFrontToBoxHeightDiffMm: 60,
      },
      edgeAndCutting: {
        carcassEdgeBandMm: 2,
        doorEdgeBandMm: 2,
        edgeBandOverhangPerSideMm: 50,
        deductEdgeBandFromCut: true,
      },
      accessoriesAndLighting: {
        underLightValanceWidthMm: 60,
        addUnderLightToWallFacade: true,
        fittingWidthMm: 80,
        calculateWallFitting: true,
        sinkDefaultMaterial: 'PVC',
      },
    }),
  },
  MODERN_GOLA_18: {
    key: 'MODERN_GOLA_18',
    labelFa: 'مدرن بدون دستگیره / گولا (۱۸ میل)',
    descriptionFa: 'ورق ۱۸ میل، کسر پروفیل گولا ۳۵/۳۲ میل، ریل مخفی تاندم و حذف زیرچراغ سنتی',
    settings: mergeCabinetCalcSettings(defaultCabinetCalcSettings(), {
      units: {
        boardThicknessMm: 18,
        plinthHeightMm: 100,
        plinthSetbackMm: 60,
        baseHeightMm: 740,
        wallHeightMm: 800,
      },
      carcass: {
        bottomMountMode: 'BETWEEN_SIDES',
        carcassJoineryMethod: 'ELITE_CAM',
        backThicknessMm: 8,
        backMountMode: 'GROOVED',
      },
      doors: {
        widthGapMm: 3,
        baseHeightGapMm: 4,
        wallHeightGapMm: 3,
        golaEnabled: true,
        golaTopDeductionMm: 35,
        golaMiddleDeductionMm: 32,
      },
      drawersAndHardware: {
        drawerSlideType: 'TANDEM_UNDERMOUNT',
        drawerSlideClearancePerSideMm: 10,
        drawerBoxSideThicknessMm: 16,
      },
      edgeAndCutting: {
        carcassEdgeBandMm: 1,
        doorEdgeBandMm: 1,
        edgeBandOverhangPerSideMm: 40,
      },
      accessoriesAndLighting: {
        addUnderLightToWallFacade: false,
        calculateWallFitting: true,
        ledChannelWidthMm: 14,
        ledChannelDepthMm: 8,
      },
    }),
  },
  NEOCLASSIC_PAINT_18: {
    key: 'NEOCLASSIC_PAINT_18',
    labelFa: 'نئوکلاسیک رنگ پلی‌اورتان (۱۸ میل)',
    descriptionFa: 'بدون کسر نوار از برش درب (رنگ تمام)، قاب ۷۰ میل و تاج ۹۰ میل',
    settings: mergeCabinetCalcSettings(defaultCabinetCalcSettings(), {
      units: {
        boardThicknessMm: 18,
        plinthHeightMm: 120,
        wallHeightMm: 900,
      },
      doors: {
        widthGapMm: 3,
        baseHeightGapMm: 6,
        wallHeightGapMm: 3,
        golaEnabled: false,
        frameRailWidthMm: 70,
        frameRailLengthAdditionMm: 40,
      },
      edgeAndCutting: {
        carcassEdgeBandMm: 2,
        doorEdgeBandMm: 0,
        deductEdgeBandFromCut: false,
        grainPolicy: 'FREE_ALL',
      },
      accessoriesAndLighting: {
        defaultCrownHeightMm: 90,
        addUnderLightToWallFacade: true,
        calculateWallFitting: true,
      },
    }),
  },
  EUROPEAN_BLUM_18: {
    key: 'EUROPEAN_BLUM_18',
    labelFa: 'اروپایی / سیستم ۳۲ بلوم (۱۸ میل)',
    descriptionFa: 'اتصال بین دیواره، سیستم سوراخ ۳۷×۳۲، تاندم‌باکس و گازور ۳۵ میل استاندارد بلوم',
    settings: mergeCabinetCalcSettings(defaultCabinetCalcSettings(), {
      units: {
        boardThicknessMm: 18,
        plinthHeightMm: 100,
        baseHeightMm: 720,
        wallHeightMm: 720,
        baseDepthMm: 560,
        wallDepthMm: 320,
      },
      carcass: {
        bottomMountMode: 'BETWEEN_SIDES',
        carcassJoineryMethod: 'DOWEL',
        system32FrontSetbackMm: 37,
        system32PitchMm: 32,
        backThicknessMm: 8,
        backMountMode: 'GROOVED',
        backGrooveDepthMm: 8,
        backSetbackMm: 18,
      },
      drawersAndHardware: {
        drawerSlideType: 'TANDEM_UNDERMOUNT',
        drawerSlideClearancePerSideMm: 10.5,
        hingeCupDiameterMm: 35,
        hingeCupDepthMm: 13,
        hingeEdgeOffsetMm: 21.5,
        hingeTopBottomOffsetMm: 100,
      },
      edgeAndCutting: {
        carcassEdgeBandMm: 2,
        doorEdgeBandMm: 2,
        sawKerfMm: 3.2,
        sheetWastePercent: 10,
      },
    }),
  },
};

export function exportCabinetCalcToJson(settings: CabinetCalcSettings): string {
  return JSON.stringify(
    {
      schema: 'kardo-cabinet-calc-v1',
      exportedAt: new Date().toISOString(),
      settings: cabinetCalcSettingsSchema.parse(settings),
    },
    null,
    2,
  );
}

export function importCabinetCalcFromJson(rawJson: string): CabinetCalcSettings {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('فرمت فایل JSON معتبر نیست.');
  }
  const obj =
    parsed && typeof parsed === 'object' && 'settings' in (parsed as Record<string, unknown>)
      ? (parsed as Record<string, unknown>).settings
      : parsed;
  const res = cabinetCalcSettingsSchema.safeParse(obj);
  if (res.success) return res.data;
  const patchRes = cabinetCalcSettingsPatchSchema.safeParse(obj);
  if (patchRes.success) {
    return mergeCabinetCalcSettings(defaultCabinetCalcSettings(), patchRes.data);
  }
  throw new Error('ساختار فایل تنظیمات کابینت با استاندارد کاردو هم‌خوانی ندارد.');
}
