import type { CabinetCalcSettings } from '../workshop-standards/cabinet-calc.js';

export type CabinetBoxUnitKind =
  | 'BASE'
  | 'WALL'
  | 'OPEN'
  | 'TALL'
  | 'DRAWER'
  | 'SINK'
  | 'DISH_RACK';

export interface SolveCabinetBoxInput {
  unitType: CabinetBoxUnitKind;
  widthMm: number;
  heightMm?: number;
  depthMm?: number;
  doorCount?: number;
  drawerCount?: number;
  shelfCount?: number;
  framedDoor?: boolean;
  glassDoor?: boolean;
  withLed?: boolean;
  withCrown?: boolean;
  withCountertop?: boolean;
}

export interface CabinetBoxCutPart {
  partKey: string;
  labelFa: string;
  materialRole: 'CARCASS' | 'FACADE' | 'BACK' | 'DRAWER' | 'ACCESSORY' | 'COUNTERTOP';
  materialKind: 'BOARD' | 'PVC' | 'MDF' | 'BACK_THIN' | 'GLASS';
  grainDirection: 'NONE' | 'LENGTHWISE';
  widthMm: number;
  heightMm: number;
  cutWidthMm: number;
  cutHeightMm: number;
  thicknessMm: number;
  quantity: number;
  edgeBandsMm: { L1?: number; L2?: number; W1?: number; W2?: number };
  edgeBandConsumptionMm: number;
  drillingOpsCount: number;
  drillingMeta?: Record<string, unknown>;
}

export interface SolvedCabinetBoxResult {
  unitType: CabinetBoxUnitKind;
  envelopeMm: {
    widthMm: number;
    heightMm: number;
    depthMm: number;
    plinthHeightMm: number;
    plinthSetbackMm: number;
    backsplashHeightMm: number;
  };
  parts: CabinetBoxCutPart[];
  warningsFa: string[];
  totals: {
    totalPieces: number;
    carcassAreaSqm: number;
    facadeAreaSqm: number;
    backAreaSqm: number;
    sheetAreaWithWasteSqm: number;
    totalEdgeBandMeters: number;
    hingeCount: number;
    slidePairCount: number;
    effectiveSinkMaterial: 'PVC' | 'MDF';
    carcassJoineryMethod: CabinetCalcSettings['carcass']['carcassJoineryMethod'];
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function solveCabinetBoxUnit(
  input: SolveCabinetBoxInput,
  calc: CabinetCalcSettings,
): SolvedCabinetBoxResult {
  const { units, carcass, doors, drawersAndHardware, edgeAndCutting, accessoriesAndLighting } = calc;

  const isWallFamily = input.unitType === 'WALL' || input.unitType === 'DISH_RACK';
  const defaultH = isWallFamily
    ? units.wallHeightMm
    : input.unitType === 'TALL'
      ? units.tallHeightMm
      : units.baseHeightMm;
  const defaultD = isWallFamily
    ? units.wallDepthMm
    : input.unitType === 'OPEN'
      ? units.openDepthMm
      : input.unitType === 'TALL'
        ? units.tallDepthMm
        : units.baseDepthMm;

  const W = Math.max(120, input.widthMm);
  const H = Math.max(200, input.heightMm ?? defaultH);
  const D = Math.max(150, input.depthMm ?? defaultD);
  const T = units.boardThicknessMm;
  const isSink = input.unitType === 'SINK';
  const carcassMatKind: CabinetBoxCutPart['materialKind'] =
    isSink ? accessoriesAndLighting.sinkDefaultMaterial : 'BOARD';

  const deductEdge = (finishedMm: number, e1 = 0, e2 = 0): number => {
    if (!edgeAndCutting.deductEdgeBandFromCut) return r2(finishedMm);
    const d1 = e1 >= edgeAndCutting.deductEdgeBandMinMm ? e1 : 0;
    const d2 = e2 >= edgeAndCutting.deductEdgeBandMinMm ? e2 : 0;
    return r2(Math.max(20, finishedMm - d1 - d2));
  };

  const parts: CabinetBoxCutPart[] = [];
  const warningsFa: string[] = [];

  const pushPart = (
    raw: Omit<CabinetBoxCutPart, 'cutWidthMm' | 'cutHeightMm' | 'edgeBandConsumptionMm' | 'grainDirection'>,
  ) => {
    const e = raw.edgeBandsMm;
    const cutWidthMm = deductEdge(raw.widthMm, e.L1 ?? 0, e.L2 ?? 0);
    const cutHeightMm = deductEdge(raw.heightMm, e.W1 ?? 0, e.W2 ?? 0);

    const activeLenMm =
      ((e.L1 ?? 0) > 0 ? raw.heightMm + 2 * edgeAndCutting.edgeBandOverhangPerSideMm : 0) +
      ((e.L2 ?? 0) > 0 ? raw.heightMm + 2 * edgeAndCutting.edgeBandOverhangPerSideMm : 0) +
      ((e.W1 ?? 0) > 0 ? raw.widthMm + 2 * edgeAndCutting.edgeBandOverhangPerSideMm : 0) +
      ((e.W2 ?? 0) > 0 ? raw.widthMm + 2 * edgeAndCutting.edgeBandOverhangPerSideMm : 0);

    const edgeBandConsumptionMm = r2(
      activeLenMm * (1 + edgeAndCutting.edgeBandWastePercent / 100) * raw.quantity,
    );

    if (
      activeLenMm > 0 &&
      Math.min(raw.widthMm, raw.heightMm) < edgeAndCutting.minEdgeBandableDimMm
    ) {
      warningsFa.push(
        `قطعه «${raw.labelFa}» با کمترین بعد ${Math.round(Math.min(raw.widthMm, raw.heightMm))}mm کوچک‌تر از حداقل دستگاه نوار (${edgeAndCutting.minEdgeBandableDimMm}mm) است.`,
      );
    }

    const grainDirection: CabinetBoxCutPart['grainDirection'] =
      edgeAndCutting.grainPolicy === 'FREE_ALL'
        ? 'NONE'
        : edgeAndCutting.grainPolicy === 'LOCK_VERTICAL_FACADES' && raw.materialRole === 'FACADE'
          ? 'LENGTHWISE'
          : raw.materialRole === 'FACADE'
            ? 'LENGTHWISE'
            : 'NONE';

    parts.push({
      ...raw,
      grainDirection,
      cutWidthMm,
      cutHeightMm,
      edgeBandConsumptionMm,
    });
  };

  const innerW = Math.max(40, W - 2 * T);
  const carcassEdge = edgeAndCutting.carcassEdgeBandMm;
  const doorEdge = edgeAndCutting.doorEdgeBandMm;

  // 1. Sides + Bottom + Top (respecting bottomMountMode UNDER_SIDES vs BETWEEN_SIDES and wallBottomTopDiffMm)
  const sideHeightMm = carcass.bottomMountMode === 'UNDER_SIDES' ? H - T : H;
  const horizontalWidthMm = carcass.bottomMountMode === 'UNDER_SIDES' ? W : innerW;
  const system32CountPerSide =
    Math.max(1, Math.floor((sideHeightMm - 100) / Math.max(16, carcass.system32PitchMm))) * 2;

  pushPart({
    partKey: 'side-panels',
    labelFa: 'دیواره چپ و راست بدنه',
    materialRole: 'CARCASS',
    materialKind: carcassMatKind,
    widthMm: r2(sideHeightMm),
    heightMm: r2(D),
    thicknessMm: T,
    quantity: 2,
    edgeBandsMm: { L1: carcassEdge },
    drillingOpsCount: system32CountPerSide,
    drillingMeta: {
      system32FrontSetbackMm: carcass.system32FrontSetbackMm,
      system32PitchMm: carcass.system32PitchMm,
      joinery: carcass.carcassJoineryMethod,
    },
  });

  const bottomDepthMm = Math.max(80, D - (isWallFamily ? carcass.wallBottomTopDiffMm : 0));
  pushPart({
    partKey: 'bottom-panel',
    labelFa: 'کف یونیت',
    materialRole: 'CARCASS',
    materialKind: carcassMatKind,
    widthMm: r2(horizontalWidthMm),
    heightMm: r2(bottomDepthMm),
    thicknessMm: T,
    quantity: 1,
    edgeBandsMm: { W1: carcassEdge },
    drillingOpsCount: carcass.carcassJoineryMethod === 'ELITE_CAM' ? 4 : 0,
  });

  if (isWallFamily || input.unitType === 'TALL' || input.unitType === 'OPEN') {
    pushPart({
      partKey: 'top-panel',
      labelFa: 'طاق (سقف) یونیت',
      materialRole: 'CARCASS',
      materialKind: carcassMatKind,
      widthMm: r2(horizontalWidthMm),
      heightMm: r2(D),
      thicknessMm: T,
      quantity: 1,
      edgeBandsMm: { W1: carcassEdge },
      drillingOpsCount: carcass.carcassJoineryMethod === 'ELITE_CAM' ? 4 : 0,
    });
  } else {
    const railCount = isSink ? Math.max(2, accessoriesAndLighting.sinkAluminumRailCount) : 2;
    pushPart({
      partKey: 'top-rails',
      labelFa: isSink ? 'قید بالا و مهار سینک' : 'تیرک بالا (جلو و عقب)',
      materialRole: 'CARCASS',
      materialKind: carcassMatKind,
      widthMm: r2(innerW),
      heightMm: r2(carcass.topRailWidthMm),
      thicknessMm: T,
      quantity: railCount,
      edgeBandsMm: { W1: carcassEdge },
      drillingOpsCount: 0,
    });
  }

  // Mullion / double rail when 2+ doors on wide units or OPEN
  const doorCount =
    input.unitType === 'DRAWER'
      ? 0
      : (input.doorCount ?? (W >= 600 ? 2 : 1));
  if (doorCount >= 2 && carcass.doubleRailAndMullionWidthMm > 0) {
    pushPart({
      partKey: 'mullion-double-rail',
      labelFa: 'تیرک دوبل / وادار میانی',
      materialRole: 'CARCASS',
      materialKind: carcassMatKind,
      widthMm: r2(innerW),
      heightMm: r2(carcass.doubleRailAndMullionWidthMm),
      thicknessMm: T,
      quantity: 1,
      edgeBandsMm: { W1: carcassEdge },
      drillingOpsCount: 0,
    });
  }

  // 2. Shelves
  const shelfCount = input.shelfCount ?? (input.unitType === 'DRAWER' || isSink ? 0 : 1);
  if (shelfCount > 0) {
    const shelfDeduct = isWallFamily
      ? carcass.wallShelfDepthDeductionMm
      : carcass.baseShelfDepthDeductionMm;
    const shelfDepth = Math.max(60, D - shelfDeduct);
    pushPart({
      partKey: 'shelf-panels',
      labelFa: isWallFamily ? 'طبقه دیواری' : 'طبقه زمینی',
      materialRole: 'CARCASS',
      materialKind: carcassMatKind,
      widthMm: r2(innerW),
      heightMm: r2(shelfDepth),
      thicknessMm: T,
      quantity: shelfCount,
      edgeBandsMm: { W1: carcassEdge },
      drillingOpsCount: input.withLed ? 1 : 0,
      ...(input.withLed
        ? {
            drillingMeta: {
              ledChannelWidthMm: accessoriesAndLighting.ledChannelWidthMm,
              ledChannelDepthMm: accessoriesAndLighting.ledChannelDepthMm,
              ledChannelOffsetMm: accessoriesAndLighting.ledChannelOffsetMm,
            },
          }
        : {}),
    });
  }

  // 3. Back panel (skipped on sink)
  if (!isSink) {
    const grooveBonus = carcass.backMountMode === 'GROOVED' ? carcass.backGrooveDepthMm * 2 : 0;
    const backW = Math.max(60, W - carcass.backWidthDeductionMm + (carcass.backMountMode === 'INSET' ? -2 * T : 0) + grooveBonus);
    const backHDeduct =
      input.unitType === 'DISH_RACK'
        ? carcass.backHeightDeductionDishRackMm
        : isWallFamily
          ? carcass.backHeightDeductionWallMm
          : carcass.backHeightDeductionBaseMm;
    const backH = Math.max(60, H - backHDeduct + grooveBonus);
    pushPart({
      partKey: 'back-panel',
      labelFa: 'پشتی بدنه (فیبر)',
      materialRole: 'BACK',
      materialKind: 'BACK_THIN',
      widthMm: r2(backW),
      heightMm: r2(backH),
      thicknessMm: carcass.backThicknessMm,
      quantity: 1,
      edgeBandsMm: {},
      drillingOpsCount: 0,
      drillingMeta: { backMountMode: carcass.backMountMode, backSetbackMm: carcass.backSetbackMm },
    });
  }

  // 4. Doors & hinge drilling / optional under-light valance / framing / glass
  let hingeCount = 0;
  if (doorCount > 0) {
    const overlayAdj =
      doors.overlayMode === 'INSET'
        ? -2 * T - doors.widthGapMm
        : doors.overlayMode === 'HALF_OVERLAY'
          ? -T - doors.widthGapMm
          : -doors.widthGapMm;
    const leafW = Math.max(80, (W - 2 * doors.widthGapMm - (doorCount - 1) * doors.widthGapMm) / doorCount + (overlayAdj + doors.widthGapMm));
    const hGap = isWallFamily ? doors.wallHeightGapMm : doors.baseHeightGapMm;
    const golaCut = !isWallFamily && doors.golaEnabled ? doors.golaTopDeductionMm : 0;
    const underLightAdd =
      isWallFamily && accessoriesAndLighting.addUnderLightToWallFacade
        ? accessoriesAndLighting.underLightValanceWidthMm
        : 0;
    const leafH = Math.max(100, H - hGap - golaCut + underLightAdd);

    const hingesPerDoor = leafH > 1500 ? 4 : leafH > 1000 ? 3 : 2;
    hingeCount = hingesPerDoor * doorCount;

    pushPart({
      partKey: 'door-fronts',
      labelFa: input.glassDoor ? 'فریم درب شیشه‌خور' : input.framedDoor ? 'درب قابی / ابزارخور' : 'درب نما',
      materialRole: 'FACADE',
      materialKind: 'BOARD',
      widthMm: r2(leafW),
      heightMm: r2(leafH),
      thicknessMm: T,
      quantity: doorCount,
      edgeBandsMm: { L1: doorEdge, L2: doorEdge, W1: doorEdge, W2: doorEdge },
      drillingOpsCount: hingesPerDoor,
      drillingMeta: {
        hingeCupDiameterMm: drawersAndHardware.hingeCupDiameterMm,
        hingeCupDepthMm: drawersAndHardware.hingeCupDepthMm,
        hingeEdgeOffsetMm: drawersAndHardware.hingeEdgeOffsetMm,
        hingeTopBottomOffsetMm: drawersAndHardware.hingeTopBottomOffsetMm,
        minRemainingWebMm: drawersAndHardware.minRemainingWebMm,
        jPullChamferDeg: doors.golaEnabled ? 0 : doors.jPullChamferDeg,
        jPullGripWidthMm: doors.jPullGripWidthMm,
      },
    });

    if (input.framedDoor) {
      pushPart({
        partKey: 'door-frame-rails',
        labelFa: 'قید درب قابی',
        materialRole: 'FACADE',
        materialKind: 'BOARD',
        widthMm: r2(Math.max(40, leafH - 2 * doors.frameRailWidthMm + doors.frameRailLengthAdditionMm)),
        heightMm: r2(doors.frameRailWidthMm),
        thicknessMm: T,
        quantity: 2 * doorCount,
        edgeBandsMm: { L1: doorEdge, L2: doorEdge },
        drillingOpsCount: 0,
      });
    }

    if (input.glassDoor) {
      const glassW = Math.max(40, leafW - 2 * doors.frameRailWidthMm - 2 * doors.glassClearanceMm);
      const glassH = Math.max(40, leafH - 2 * doors.frameRailWidthMm - 2 * doors.glassClearanceMm);
      pushPart({
        partKey: 'door-glass-infill',
        labelFa: 'شیشه درب ویترینی',
        materialRole: 'ACCESSORY',
        materialKind: 'GLASS',
        widthMm: r2(glassW),
        heightMm: r2(glassH),
        thicknessMm: doors.glassThicknessMm,
        quantity: doorCount,
        edgeBandsMm: {},
        drillingOpsCount: 0,
      });
    }
  }

  // 5. Drawers
  const drawerCount =
    input.drawerCount ?? (input.unitType === 'DRAWER' ? 3 : 0);
  if (drawerCount > 0) {
    const golaMiddle = doors.golaEnabled && drawerCount > 1 ? doors.golaMiddleDeductionMm : 0;
    const frontH = Math.max(
      80,
      (H - doors.baseHeightGapMm - Math.max(0, drawerCount - 1) * (golaMiddle + 3)) / drawerCount,
    );
    const frontW = Math.max(100, W - 2 * doors.widthGapMm);
    const boxW = Math.max(60, innerW - 2 * drawersAndHardware.drawerSlideClearancePerSideMm);
    const boxSideD = Math.max(120, D - drawersAndHardware.drawerBackLengthDeductionMm);
    const boxSideH = Math.max(45, frontH - drawersAndHardware.drawerFrontToBoxHeightDiffMm);

    pushPart({
      partKey: 'drawer-fronts',
      labelFa: 'نمای کشو',
      materialRole: 'FACADE',
      materialKind: 'BOARD',
      widthMm: r2(frontW),
      heightMm: r2(frontH),
      thicknessMm: T,
      quantity: drawerCount,
      edgeBandsMm: { L1: doorEdge, L2: doorEdge, W1: doorEdge, W2: doorEdge },
      drillingOpsCount: 0,
    });

    pushPart({
      partKey: 'drawer-sides',
      labelFa: 'بدنه بغل کشو',
      materialRole: 'DRAWER',
      materialKind: 'BOARD',
      widthMm: r2(boxSideD),
      heightMm: r2(boxSideH),
      thicknessMm: drawersAndHardware.drawerBoxSideThicknessMm,
      quantity: drawerCount * 2,
      edgeBandsMm: { W1: carcassEdge },
      drillingOpsCount: 0,
      drillingMeta: {
        slideType: drawersAndHardware.drawerSlideType,
        bottomClearanceMm: drawersAndHardware.drawerBottomClearanceMm,
      },
    });

    pushPart({
      partKey: 'drawer-back-and-inner-front',
      labelFa: 'پشت و داخلی کشو',
      materialRole: 'DRAWER',
      materialKind: 'BOARD',
      widthMm: r2(Math.max(40, boxW - 2 * drawersAndHardware.drawerBoxSideThicknessMm)),
      heightMm: r2(boxSideH),
      thicknessMm: drawersAndHardware.drawerBoxSideThicknessMm,
      quantity: drawerCount * 2,
      edgeBandsMm: { W1: carcassEdge },
      drillingOpsCount: 0,
    });

    const bottomAdjust = drawersAndHardware.drawerBottomMountMode === 'GROOVED' ? 12 : 0;
    pushPart({
      partKey: 'drawer-bottom',
      labelFa: 'کف کشو',
      materialRole: 'DRAWER',
      materialKind: 'BACK_THIN',
      widthMm: r2(Math.max(40, boxW - 2 * drawersAndHardware.drawerBoxSideThicknessMm + bottomAdjust)),
      heightMm: r2(Math.max(100, boxSideD - 10)),
      thicknessMm: drawersAndHardware.drawerBottomThicknessMm,
      quantity: drawerCount,
      edgeBandsMm: {},
      drillingOpsCount: 0,
    });
  }

  // 6. Accessories: Under-light valance strip, wall fitting strip, plinth, crown, countertop
  if (isWallFamily && accessoriesAndLighting.underLightValanceWidthMm > 0) {
    pushPart({
      partKey: 'under-light-valance',
      labelFa: 'زیرچراغ یونیت دیواری',
      materialRole: 'ACCESSORY',
      materialKind: 'BOARD',
      widthMm: r2(W),
      heightMm: r2(accessoriesAndLighting.underLightValanceWidthMm),
      thicknessMm: T,
      quantity: 1,
      edgeBandsMm: { L1: carcassEdge, W1: carcassEdge },
      drillingOpsCount: 0,
    });
  }

  if (isWallFamily && accessoriesAndLighting.calculateWallFitting && accessoriesAndLighting.fittingWidthMm > 0) {
    pushPart({
      partKey: 'wall-fitting',
      labelFa: 'فیتینگ یونیت دیواری',
      materialRole: 'ACCESSORY',
      materialKind: 'BOARD',
      widthMm: r2(H),
      heightMm: r2(accessoriesAndLighting.fittingWidthMm),
      thicknessMm: T,
      quantity: 1,
      edgeBandsMm: { L1: doorEdge },
      drillingOpsCount: 0,
    });
  }

  if (!isWallFamily && units.plinthHeightMm > 0) {
    pushPart({
      partKey: 'plinth-strip',
      labelFa: 'پاخور زمینی',
      materialRole: 'ACCESSORY',
      materialKind: 'BOARD',
      widthMm: r2(W),
      heightMm: r2(units.plinthHeightMm),
      thicknessMm: T,
      quantity: 1,
      edgeBandsMm: { W1: doorEdge },
      drillingOpsCount: 0,
    });
  }

  if (input.withCrown && accessoriesAndLighting.defaultCrownHeightMm > 0) {
    pushPart({
      partKey: 'crown-trim',
      labelFa: 'تاج بالای یونیت',
      materialRole: 'ACCESSORY',
      materialKind: 'BOARD',
      widthMm: r2(W),
      heightMm: r2(accessoriesAndLighting.defaultCrownHeightMm),
      thicknessMm: T,
      quantity: 1,
      edgeBandsMm: { W1: doorEdge, W2: doorEdge },
      drillingOpsCount: 0,
    });
  }

  if (!isWallFamily && input.withCountertop) {
    pushPart({
      partKey: 'countertop',
      labelFa: 'صفحه رویه (کانترتاپ)',
      materialRole: 'COUNTERTOP',
      materialKind: 'BOARD',
      widthMm: r2(W + 2 * units.countertopSideOverhangMm),
      heightMm: r2(D + units.countertopFrontOverhangMm),
      thicknessMm: units.countertopThicknessMm,
      quantity: 1,
      edgeBandsMm: {},
      drillingOpsCount: 0,
    });
  }

  // Compute totals (factoring sawKerf + sheetTrimPerSide into effective area waste)
  const trimOverheadFactor = 1 + edgeAndCutting.sheetTrimPerSideMm / 1000 + edgeAndCutting.sawKerfMm / 1000;
  let totalPieces = 0;
  let carcassAreaSqm = 0;
  let facadeAreaSqm = 0;
  let backAreaSqm = 0;
  let boardCutAreaSqm = 0;
  let totalEdgeBandMm = 0;

  for (const p of parts) {
    totalPieces += p.quantity;
    const areaSqm = (p.widthMm * p.heightMm * p.quantity) / 1_000_000;
    const cutSqm = (p.cutWidthMm * p.cutHeightMm * p.quantity) / 1_000_000;
    if (p.materialRole === 'CARCASS' || p.materialRole === 'DRAWER') carcassAreaSqm += areaSqm;
    else if (p.materialRole === 'FACADE') facadeAreaSqm += areaSqm;
    else if (p.materialRole === 'BACK') backAreaSqm += areaSqm;
    if (p.materialKind !== 'GLASS' && p.materialKind !== 'BACK_THIN') {
      boardCutAreaSqm += cutSqm;
    }
    totalEdgeBandMm += p.edgeBandConsumptionMm;
  }

  const sheetAreaWithWasteSqm = r2(
    boardCutAreaSqm * trimOverheadFactor * (1 + edgeAndCutting.sheetWastePercent / 100),
  );

  return {
    unitType: input.unitType,
    envelopeMm: {
      widthMm: r2(W),
      heightMm: r2(H),
      depthMm: r2(D),
      plinthHeightMm: isWallFamily ? 0 : units.plinthHeightMm,
      plinthSetbackMm: units.plinthSetbackMm,
      backsplashHeightMm: units.backsplashHeightMm,
    },
    parts,
    warningsFa,
    totals: {
      totalPieces,
      carcassAreaSqm: r2(carcassAreaSqm),
      facadeAreaSqm: r2(facadeAreaSqm),
      backAreaSqm: r2(backAreaSqm),
      sheetAreaWithWasteSqm,
      totalEdgeBandMeters: r2(totalEdgeBandMm / 1000),
      hingeCount,
      slidePairCount: drawerCount,
      effectiveSinkMaterial: accessoriesAndLighting.sinkDefaultMaterial,
      carcassJoineryMethod: carcass.carcassJoineryMethod,
    },
  };
}
