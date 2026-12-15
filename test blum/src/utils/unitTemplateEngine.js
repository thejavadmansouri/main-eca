/**
 * موتور قالب یونیت فرمول‌محور و چندزونه کاردو AI (Formula & Zone-Driven Unit Engine)
 *
 * پشتیبانی از تمام یونیت‌های استاندارد و تخصصی آشپزخانه:
 *   - کافی‌بار مدرن و کلاسیک (چندزونه: پایین + نیش لاینردار + بالای ویترین/کمد)
 *   - باکس یخچال ساید و تک (دیواره‌های قدی + باکس بالا با تلرانس تهویه)
 *   - یونیت هود مخفی و شومینه‌ای (برش کف و کانال دودکش CNC)
 *   - جزیره آبشاری و کارگاهی + شبه‌جزیره (اوورهنگ صندلی + پنل آبشاری فارسی‌بر ۴۵°)
 *   - کمد فر و مایکروویو، سوپرمارکت قدی، آبچکان استیل، کنج L، زیرسینک ضدآب PVC و...
 *
 * خروجی کامل هر یونیت:
 *   { parts[], hardwareList[], accessoriesList[], notes[], totals, blumReport, productionSummary, zones[] }
 */

import { patternToPartFields } from './doorPatterns.js';
import {
  inferMaterialCore,
  calculatePartWeightKg,
  calculateBlumHingeCount,
  selectBlumHingeCranking,
  selectBlumRunnerLength,
  evaluateBlumAventosLift,
} from './blumHardwareEngine.js';
import {
  evaluatePartRouting,
  getNextStation,
} from './workflowGenerator.js';

export const DEFAULT_POLYBOARD_CONSTRUCTION = {
  overlayMode: 'full_overlay', // 'full_overlay' | 'half_overlay' | 'inset' | 'custom'
  overlayLeftMm: 16,
  overlayRightMm: 16,
  overlayTopMm: 16,
  overlayBottomMm: 16,
  centerGapMm: 3,
  insetGapMm: 2,
  topPriority: 'between_sides', // 'between_sides' | 'over_sides'
  bottomPriority: 'between_sides', // 'between_sides' | 'under_sides'
  topConstruction: 'stretchers', // 'stretchers' | 'full_top'
  backConstruction: 'grooved', // 'grooved' | 'rebated' | 'overlay_nailed' | 'inset'
  backGrooveDepthMm: 8,
  backGrooveOffsetMm: 16,
  shelfSetbackMm: 10,
  cncBoring: false,
};

/**
 * محاسبه دقیق ابعاد درب / نمای کشو بر اساس استاندارد Polyboard
 * - full_overlay: پوشش (T - insetGap) از هر ضلع → عرض کل W - 2*insetGap، ارتفاع کل H - 2*insetGap
 * - half_overlay: پوشش (T/2 - insetGap/2) در چپ و راست → عرض کل W - T - insetGap
 * - inset: توکار داخل کادر بدنه → W_in - 2*insetGap و H_in - 2*insetGap
 * - custom: W_in + overlayLeftMm + overlayRightMm و H_in + overlayTopMm + overlayBottomMm
 */
export function computePolyboardFrontDimensions({
  outerW,
  outerH,
  thickness = 18,
  overlayMode = 'full_overlay',
  overlayLeftMm,
  overlayRightMm,
  overlayTopMm,
  overlayBottomMm,
  centerGapMm = 3,
  insetGapMm = 2,
  doorCount = 1,
  hingeSide = 'left',
} = {}) {
  const W = Math.max(60, Number(outerW) || 600);
  const H = Math.max(60, Number(outerH) || 720);
  const T = Math.max(8, Number(thickness) || 18);
  const insetGap = Math.max(0, Number(insetGapMm ?? 2));
  const centerGap = Math.max(0, Number(centerGapMm ?? 3));
  const count = Math.max(1, Number(doorCount) || 1);
  const mode = String(overlayMode || 'full_overlay').toLowerCase();

  const innerW = Math.max(40, W - 2 * T);
  const innerH = Math.max(40, H - 2 * T);

  let covL;
  let covR;
  let covT;
  let covB;

  if (mode === 'half_overlay') {
    covL = T / 2 - insetGap / 2;
    covR = T / 2 - insetGap / 2;
    covT = T - insetGap;
    covB = T - insetGap;
  } else if (mode === 'inset') {
    covL = -insetGap;
    covR = -insetGap;
    covT = -insetGap;
    covB = -insetGap;
  } else if (mode === 'custom') {
    const defOv = T - insetGap;
    covL = Number.isFinite(Number(overlayLeftMm)) ? Number(overlayLeftMm) : defOv;
    covR = Number.isFinite(Number(overlayRightMm)) ? Number(overlayRightMm) : defOv;
    covT = Number.isFinite(Number(overlayTopMm)) ? Number(overlayTopMm) : defOv;
    covB = Number.isFinite(Number(overlayBottomMm)) ? Number(overlayBottomMm) : defOv;
  } else {
    // full_overlay
    covL = T - insetGap;
    covR = T - insetGap;
    covT = T - insetGap;
    covB = T - insetGap;
  }

  const roundDim = (v) => Math.max(40, Math.round(v * 10) / 10);
  const totalFrontW = roundDim(innerW + covL + covR);
  const totalFrontH = roundDim(innerH + covT + covB);
  const singleDoorW = count > 1
    ? roundDim((totalFrontW - centerGap * (count - 1)) / count)
    : totalFrontW;

  const hingeCranking = selectBlumHingeCranking(mode, {
    thickness: T,
    overlayLeftMm: covL,
    overlayRightMm: covR,
    hingeSide,
  });

  return {
    overlayMode: mode,
    innerW: Math.round(innerW),
    innerH: Math.round(innerH),
    totalFrontW,
    totalFrontH,
    singleDoorW,
    centerGapMm: centerGap,
    insetGapMm: insetGap,
    effectiveOverlays: {
      left: Math.round(covL * 10) / 10,
      right: Math.round(covR * 10) / 10,
      top: Math.round(covT * 10) / 10,
      bottom: Math.round(covB * 10) / 10,
    },
    hingeCranking,
  };
}

const bandAll = (label = 'PVC ۲میل') => [
  { side: 'L', bandLabel: label },
  { side: 'T', bandLabel: label },
  { side: 'R', bandLabel: label },
  { side: 'B', bandLabel: label },
];

const bandFront = (label = 'PVC ۱میل', sides = ['T']) =>
  sides.map((side) => ({ side, bandLabel: label }));

function shelfHoles(lengthMm, depthMm, countShelves = 1) {
  const holes = [];
  const rows = Math.max(2, countShelves + 1);
  const startY = Math.min(150, Math.round(lengthMm * 0.2));
  const endY = Math.max(startY + 50, lengthMm - startY);
  const stepY = rows > 1 ? (endY - startY) / (rows - 1) : 0;
  [37, Math.max(74, depthMm - 37)].forEach((x) => {
    for (let r = 0; r < rows; r++) {
      holes.push({ x, y: Math.round(startY + stepY * r), d: 5, depth: 13, fromSide: 'B' });
    }
  });
  return holes;
}

function hingeHoles(doorH, doorW, hingeSide = 'left', hingeCountOverride = null) {
  const count = hingeCountOverride || (doorH <= 900 ? 2 : doorH <= 1600 ? 3 : doorH <= 2100 ? 4 : 5);
  const margin = Math.min(100, Math.round(doorH * 0.15));
  const x = hingeSide === 'left' ? 22.5 : Math.max(22.5, doorW - 22.5);
  const holes = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    holes.push({
      x,
      y: Math.round(margin + (doorH - 2 * margin) * t),
      d: 35,
      depth: 12.5,
      fromSide: 'B',
    });
  }
  return holes;
}

function makeDoorPart(cfg, w, h, name, hingeSide = 'left', extra = {}) {
  const doorStyle = extra.doorStyle || cfg.doorStyle || 'flat';
  const doorMaterialId = extra.materialId || cfg.doorMaterialId || 'oak_18';
  const roundDim = (v) => Math.max(40, Math.round(Number(v) * 10) / 10);
  const finalW = roundDim(w);
  const finalH = roundDim(h);
  const patFields =
    doorStyle && doorStyle !== 'flat'
      ? patternToPartFields(doorStyle, Math.round(finalW), Math.round(finalH), {})
      : { grooves: [], holes: [] };

  const core = inferMaterialCore(doorMaterialId);
  const { weightKg } = calculatePartWeightKg(finalW, finalH, 18, core);
  const hingeInfo = calculateBlumHingeCount(finalH, weightKg);
  const overlayMode = cfg.overlayMode || cfg.cabDoorType || 'full_overlay';
  const hingeCranking = selectBlumHingeCranking(overlayMode, {
    thickness: cfg.thickness || 18,
    overlayLeftMm: cfg.overlayLeftMm,
    overlayRightMm: cfg.overlayRightMm,
    hingeSide,
  });
  const isDrawerFront = extra.role === 'drawer_front';
  const isHardwareNone = String(cfg.hardwareScope || 'WORKSHOP').toUpperCase() === 'NONE';
  const enableCncBoring = Boolean(cfg.cncBoring);
  const computedHingeHoles =
    isDrawerFront || isHardwareNone
      ? []
      : hingeHoles(finalH, finalW, hingeSide, hingeInfo.count).map((h) =>
          enableCncBoring ? h : { ...h, manual: true }
        );
  const holes = enableCncBoring
    ? [...computedHingeHoles, ...(patFields.holes || [])]
    : [...(patFields.holes || [])];
  const grooves = patFields.grooves || [];
  const hasCncPattern = Boolean(doorStyle) && doorStyle !== 'flat';

  return {
    name,
    count: 1,
    length: finalH,
    width: finalW,
    thickness: 18,
    materialId: doorMaterialId,
    isDoor: true,
    role: extra.role || 'door',
    style: doorStyle,
    styleId: doorStyle,
    isCnc: hasCncPattern || Boolean(extra.hasGlassRebate) || holes.some((h) => h && h.manual !== true) || grooves.length > 0,
    cncBoring: enableCncBoring,
    hasGlassRebate: doorStyle === 'glass' || Boolean(extra.hasGlassRebate),
    finishId: cfg.finishId || null,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    allowRotation: false,
    holes,
    grooves,
    hingePositions: computedHingeHoles,
    overlayMode,
    hingeCranking,
    notes: extra.notes || '',
    _hingeCount: isDrawerFront || isHardwareNone ? 0 : hingeInfo.count,
    _weightKg: weightKg,
  };
}

function buildFronts(cfg, zoneW, zoneH, frontTypeOverride = null) {
  const parts = [];
  const frontType = frontTypeOverride || cfg.frontType || 'door_double';
  const drawerCount = cfg.drawerCount || 3;
  const centerGapMm = cfg.centerGapMm ?? 3;
  const insetGapMm = cfg.insetGapMm ?? cfg.cabDoorGap ?? 2;
  const overlayMode = cfg.overlayMode || cfg.cabDoorType || 'full_overlay';

  const dims = computePolyboardFrontDimensions({
    outerW: zoneW,
    outerH: zoneH,
    thickness: cfg.thickness || 18,
    overlayMode,
    overlayLeftMm: cfg.overlayLeftMm,
    overlayRightMm: cfg.overlayRightMm,
    overlayTopMm: cfg.overlayTopMm,
    overlayBottomMm: cfg.overlayBottomMm,
    centerGapMm,
    insetGapMm,
    doorCount: 1,
    hingeSide: cfg.hingeSide || 'left',
  });
  const frontW = dims.totalFrontW;
  const frontH = dims.totalFrontH;
  const doubleW = Math.max(40, Math.round(((frontW - centerGapMm) / 2) * 10) / 10);

  if (frontType === 'drawers') {
    const total = Math.max(80, frontH - centerGapMm * (drawerCount - 1));
    const weights = Array.from({ length: drawerCount }, (_, i) => 1 + (drawerCount - 1 - i) * 0.25);
    const sumW = weights.reduce((a, b) => a + b, 0);
    weights.forEach((wt, i) => {
      const h = (total * wt) / sumW;
      parts.push(
        makeDoorPart(cfg, frontW, h, `نمای کشو ${i + 1} از ${drawerCount}`, 'left', {
          role: 'drawer_front',
        })
      );
    });
  } else if (frontType === 'combo') {
    const drawerH = Math.round(frontH * 0.24);
    const doorH = Math.max(200, frontH - drawerH - centerGapMm);
    parts.push(
      makeDoorPart(cfg, frontW, drawerH, 'نمای کشو بالایی', 'left', {
        role: 'drawer_front',
      })
    );
    if (zoneW >= 650) {
      parts.push(makeDoorPart(cfg, doubleW, doorH, 'درب چپ پایین', 'left'));
      parts.push(makeDoorPart(cfg, doubleW, doorH, 'درب راست پایین', 'right'));
    } else {
      parts.push(makeDoorPart(cfg, frontW, doorH, 'درب پایین', 'left'));
    }
  } else if (frontType === 'sink') {
    parts.push(makeDoorPart(cfg, doubleW, frontH, 'درب چپ زیرسینک', 'left'));
    parts.push(makeDoorPart(cfg, doubleW, frontH, 'درب راست زیرسینک', 'right'));
  } else if (frontType === 'door_single' || frontType === 'patrin' || frontType === 'basket') {
    const label =
      frontType === 'patrin'
        ? 'درب قدی پاترین'
        : frontType === 'basket'
        ? 'درب سبدی سوپری'
        : 'درب تک‌لنگه';
    parts.push(makeDoorPart(cfg, frontW, frontH, label, cfg.hingeSide || 'left'));
  } else if (frontType === 'glass') {
    if (zoneW >= 650) {
      parts.push(makeDoorPart(cfg, doubleW, frontH, 'درب ویترین شیشه‌خور چپ', 'left', { doorStyle: 'glass', hasGlassRebate: true }));
      parts.push(makeDoorPart(cfg, doubleW, frontH, 'درب ویترین شیشه‌خور راست', 'right', { doorStyle: 'glass', hasGlassRebate: true }));
    } else {
      parts.push(makeDoorPart(cfg, frontW, frontH, 'درب ویترین شیشه‌خور', 'left', { doorStyle: 'glass', hasGlassRebate: true }));
    }
  } else if (frontType === 'lift') {
    const halfH = Math.max(100, (frontH - centerGapMm) / 2);
    parts.push(makeDoorPart(cfg, frontW, halfH, 'درب تاشو بالایی (اونتوس HF)', 'left'));
    parts.push(makeDoorPart(cfg, frontW, halfH, 'درب تاشو پایینی (اونتوس HF)', 'left'));
  } else {
    // door_double
    parts.push(makeDoorPart(cfg, doubleW, frontH, 'درب چپ', 'left'));
    parts.push(makeDoorPart(cfg, doubleW, frontH, 'درب راست', 'right'));
  }

  return parts;
}

function addDrawerBoxParts(parts, cfg, drawerCount, W, D, t) {
  const runner = selectBlumRunnerLength(D, t, cfg.backThickness || 4, 'GROOVED');
  const boxLen = runner.nominalLengthMm - 10;
  const innerBoxW = Math.max(120, W - 2 * t - 42);
  const boxH = 140;

  parts.push({
    name: `دیواره کناری باکس کشو (ریل ${runner.nominalLengthMm}mm)`,
    count: drawerCount * 2,
    width: Math.round(boxLen),
    height: boxH,
    length: boxH,
    thickness: 16,
    materialId: cfg.carcassMaterialId || 'white_16',
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
    notes: runner.note,
  });
  parts.push({
    name: 'پشت و جلوی باکس کشو',
    count: drawerCount * 2,
    width: Math.round(innerBoxW),
    height: boxH,
    length: boxH,
    thickness: 16,
    materialId: cfg.carcassMaterialId || 'white_16',
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'کف باکس کشو (فیبر ۴ میل)',
    count: drawerCount,
    length: Math.round(boxLen - 16),
    width: Math.round(innerBoxW + 12),
    thickness: 4,
    materialId: 'fiber_4',
    edges: [],
    allowRotation: true,
    role: 'back_panel',
  });
  return runner;
}

function baseCarcass(cfg) {
  const {
    width: W,
    height: H,
    depth: D,
    thickness: t = 18,
    plinthHeight = 100,
    shelvesCount = 1,
    topConstruction = 'stretchers',
    topPriority = 'between_sides',
    bottomPriority = 'between_sides',
    backConstruction = 'grooved',
    backGrooveDepthMm = 8,
    backGrooveOffsetMm = 16,
    shelfSetbackMm = 10,
    cncBoring = false,
    carcassMaterialId = 'white_16',
    frontType = 'door_double',
    hasPartition = false,
    backThickness = 4,
    skipFronts = false,
  } = cfg;

  const isBase = cfg.category !== 'wall';
  const plinth = isBase ? plinthHeight : 0;
  const carcassH = Math.max(200, H - plinth);
  const innerW = Math.max(100, W - 2 * t);
  const bottomW = bottomPriority === 'under_sides' ? Math.round(W) : Math.round(innerW);
  const topW = topPriority === 'over_sides' ? Math.round(W) : Math.round(innerW);
  const sideH = Math.max(
    100,
    carcassH - (topPriority === 'over_sides' ? t : 0) - (bottomPriority === 'under_sides' ? t : 0),
  );
  const innerH = Math.max(100, carcassH - (topConstruction === 'full_top' ? 2 * t : t));
  const hasBackPanel = backThickness > 0 && cfg.backType !== 'open';
  const needsBackGroove = hasBackPanel && backConstruction === 'grooved';
  const needsBackRebate = hasBackPanel && backConstruction === 'rebated';
  const grooveWidth = Math.max(4, Number(backThickness) || 4);
  const grooveDepth = Math.max(4, Number(backGrooveDepthMm) || 8);
  const grooveOffset = Math.max(8, Number(backGrooveOffsetMm) || 16);

  const makeBackMachining = (spanLen, partTag) => {
    if (needsBackGroove) {
      return [
        {
          id: `back_groove_${partTag}`,
          label: 'شیار فیبر پشت',
          type: 'GROOVE',
          face: 'BACK',
          path: [{ x: grooveOffset, y: 0 }, { x: grooveOffset, y: Math.round(spanLen) }],
          width: grooveWidth,
          depth: grooveDepth,
        },
      ];
    }
    if (needsBackRebate) {
      return [
        {
          id: `back_rebate_${partTag}`,
          label: 'فاق پله فیبر پشت (CNC)',
          type: 'POCKET',
          face: 'BACK',
          path: [{ x: 0, y: 0 }, { x: 0, y: Math.round(spanLen) }],
          width: grooveWidth + 1,
          depth: grooveDepth,
        },
      ];
    }
    return [];
  };

  const parts = [];

  parts.push({
    name: 'دیواره طرفین (Gables)',
    count: 2,
    length: Math.round(sideH),
    width: Math.round(D),
    thickness: t,
    materialId: carcassMaterialId,
    edges: bandFront('PVC ۱میل', ['T', 'B', 'L']),
    pvc1mm: true,
    allowRotation: true,
    cncBoring: Boolean(cncBoring),
    holes: cncBoring ? shelfHoles(sideH, D, shelvesCount) : [],
    grooves: makeBackMachining(sideH, 'gable'),
    role: 'carcass',
  });

  parts.push({
    name: 'کف یونیت (Deck)',
    count: 1,
    width: bottomW,
    height: Math.round(D),
    length: Math.round(D),
    thickness: t,
    materialId: carcassMaterialId,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
    grooves: makeBackMachining(bottomW, 'deck'),
  });

  if (topConstruction === 'full_top') {
    parts.push({
      name: 'سقف یونیت (Top Deck)',
      count: 1,
      width: topW,
      height: Math.round(D),
      length: Math.round(D),
      thickness: t,
      materialId: carcassMaterialId,
      edges: bandFront('PVC ۱میل', ['T']),
      allowRotation: true,
      role: 'carcass',
      grooves: makeBackMachining(topW, 'top'),
    });
  } else {
    parts.push({
      name: 'قیدهای سقف (Stretchers)',
      count: 2,
      width: topW,
      height: 100,
      length: 100,
      thickness: t,
      materialId: carcassMaterialId,
      edges: bandFront('PVC ۱میل', ['T']),
      allowRotation: true,
      role: 'carcass',
      grooves: [],
    });
  }

  if (hasPartition) {
    parts.push({
      name: 'دیواره وسط (Partition)',
      count: 1,
      length: Math.round(innerH - 2),
      width: Math.round(D - 30),
      thickness: t,
      materialId: carcassMaterialId,
      edges: bandFront('PVC ۱میل', ['T']),
      allowRotation: true,
      role: 'carcass',
      grooves: [],
    });
  }

  if (shelvesCount > 0) {
    const backShelfClearance = backConstruction === 'grooved' ? 30 : backConstruction === 'overlay_nailed' ? 0 : 10;
    const shelfDepth = Math.max(100, Math.round(D - backShelfClearance - (Number(shelfSetbackMm) || 0)));
    parts.push({
      name: 'طبقات متحرک (Shelves)',
      count: shelvesCount,
      width: Math.round(innerW - 4),
      height: shelfDepth,
      length: shelfDepth,
      thickness: t,
      materialId: carcassMaterialId,
      edges: bandFront('PVC ۱میل', ['T']),
      allowRotation: true,
      role: 'carcass',
      grooves: [],
    });
  }

  if (hasBackPanel) {
    let backW;
    let backH;
    let backLabel;
    if (backConstruction === 'grooved') {
      backW = Math.round(innerW + 2 * grooveDepth - 2);
      backH = Math.round(
        (topConstruction === 'full_top' ? innerH + 2 * grooveDepth : carcassH - t + grooveDepth) - 2,
      );
      backLabel = `فیبر پشت ${backThickness} میل (شیارخورده)`;
    } else if (backConstruction === 'rebated') {
      backW = Math.round(innerW + 2 * grooveDepth - 2);
      backH = Math.round(innerH + 2 * grooveDepth - 2);
      backLabel = `فیبر پشت ${backThickness} میل (فاق‌دار پله)`;
    } else if (backConstruction === 'inset') {
      backW = Math.round(innerW - 2);
      backH = Math.round(innerH - 2);
      backLabel = `فیبر پشت ${backThickness} میل (توکار)`;
    } else {
      // overlay | overlay_nailed
      backW = Math.round(W - 4);
      backH = Math.round(carcassH - 4);
      backLabel = `پنل پشتی ${backThickness} میل (روکوب پشت بدنه)`;
    }

    parts.push({
      name: backLabel,
      partType: 'back',
      count: 1,
      length: backH,
      width: backW,
      thickness: backThickness,
      materialId: cfg.backMaterialId || (backThickness >= 16 ? carcassMaterialId : 'fiber_4'),
      edges: [],
      holes: [],
      grooves: [],
      isCnc: false,
      skipPvc: true,
      allowRotation: false,
      role: 'back_panel',
    });
  }

  if (isBase && plinth > 0) {
    parts.push({
      name: 'پاخور جلو (Plinth)',
      count: 1,
      width: Math.round(W),
      height: Math.round(plinth),
      length: Math.round(plinth),
      thickness: t,
      materialId: carcassMaterialId,
      edges: bandFront('PVC ۱میل', ['T']),
      allowRotation: true,
      role: 'filler',
      grooves: [],
    });
  }

  if (!skipFronts) {
    // اینجا W (عرض یونیت) و carcassH (ارتفاع بدنه) دقیق ارسال می‌شوند
    parts.push(...buildFronts(cfg, W, carcassH, frontType));
  }

  return { parts, carcassH, bottomW: innerW };
}

/* ────────────── سازنده‌های اختصاصی یونیت‌های چندزونه و کارگاهی ────────────── */

/** ۱-ب. کافی‌بار آرک‌دار شیشه‌خور مشکی و بلوط (Arched Glass Coffee Bar) — دقیق با استاندارد Polyboard Inset */
function buildArchedCoffeeBar(cfg) {
  const W = cfg.width || 1200;
  const H = cfg.height || 2150;
  const D = cfg.depth || 500;
  const t = cfg.thickness || 18;
  const plinth = cfg.plinthHeight ?? 100;
  const lowerH = cfg.lowerHeight ?? 900;
  const counterT = 36;
  const upperH = Math.max(600, H - lowerH);
  const upperD = Math.min(D, cfg.upperDepth ?? 320);
  const lowerCarcassH = Math.max(500, lowerH - plinth - counterT);
  const innerW = Math.max(300, W - 2 * t);
  const paintFinishId = cfg.finishId || 'finish_polyurethane';
  const blackRawMat = cfg.doorMaterialId || 'raw_18';
  const oakMat = 'oak_18';
  const drawerMelamineMat = 'white_16';
  const overlayMode = cfg.overlayMode || 'inset';

  const parts = [];

  // ۱. قاب آرک قوسی بالای کافی‌بار (MDF 18mm خام، CNC کانتور قوسی، رنگ مشکی مات پلی‌اورتان، بدون PVC)
  const archSpanW = Math.round(W);
  const archBandH = Math.round(Math.min(280, Math.max(180, upperH * 0.22)));
  const archContour = [];
  const segs = 16;
  archContour.push({ x: 0, y: 0 });
  archContour.push({ x: 0, y: archBandH });
  archContour.push({ x: archSpanW, y: archBandH });
  archContour.push({ x: archSpanW, y: 0 });
  for (let i = 0; i <= segs; i++) {
    const angle = (i / segs) * Math.PI;
    const rx = (archSpanW - 140) / 2;
    const ry = archBandH - 55;
    const px = Math.round(archSpanW / 2 + Math.cos(angle) * rx);
    const py = Math.round(Math.sin(angle) * ry);
    archContour.push({ x: px, y: py });
  }
  parts.push({
    name: 'قاب آرک قوسی بالای کافی‌بار',
    count: 1,
    length: archSpanW,
    width: archBandH,
    thickness: t,
    materialId: blackRawMat,
    role: 'filler',
    isCnc: true,
    isNonRectangular: true,
    contour: archContour,
    cncOps: [
      {
        id: 'arch_top_contour',
        type: 'PROFILE',
        face: 'FRONT',
        label: 'کانتور قوسی آرک بالا',
        depthMm: t,
      },
    ],
    edges: [],
    skipPvc: true,
    finishId: paintFinishId,
    allowRotation: false,
    notes: 'برش CNC کانتور قوسی آرک بالا + رنگ مشکی مات پلی‌اورتان',
  });

  // ۲. پاخور قوس‌دار پایین (CNC Scalloped Plinth، خام ۱۸ میل، بدون PVC، رنگ مشکی مات)
  const plinthContour = [
    { x: 0, y: 0 },
    { x: 0, y: plinth },
    { x: W, y: plinth },
    { x: W, y: 0 },
    { x: Math.round(W - 95), y: 0 },
    { x: Math.round(W - 140), y: Math.round(plinth * 0.42) },
    { x: Math.round(W / 2), y: Math.round(plinth * 0.5) },
    { x: 140, y: Math.round(plinth * 0.42) },
    { x: 95, y: 0 },
  ];
  parts.push({
    name: 'پاخور قوس‌دار پایین (CNC)',
    count: 1,
    length: Math.round(W),
    width: Math.round(plinth),
    thickness: t,
    materialId: blackRawMat,
    role: 'filler',
    isCnc: true,
    isNonRectangular: true,
    contour: plinthContour,
    cncOps: [
      {
        id: 'plinth_scallop_contour',
        type: 'PROFILE',
        face: 'FRONT',
        label: 'کانتور قوسی پاخور پایین CNC',
        depthMm: t,
      },
    ],
    edges: [],
    skipPvc: true,
    finishId: paintFinishId,
    allowRotation: false,
    notes: 'پاخور قوس‌دار اسکلپ CNC + رنگ مشکی مات پلی‌اورتان',
  });

  // ۳. ریل آویز گیلاس (Stemware Rack — CNC Keyhole Slots، خام ۱۸ میل، رنگ مشکی مات)
  const stemRackW = Math.round(Math.max(260, innerW * 0.38));
  const stemRackD = Math.round(Math.max(220, upperD - 35));
  const stemGrooves = [0.22, 0.5, 0.78].map((frac, idx) => {
    const x = Math.round(stemRackW * frac);
    return {
      id: `stem_slot_${idx + 1}`,
      label: 'شیار کلیدی آویز گیلاس CNC',
      type: 'GROOVE',
      face: 'FRONT',
      path: [
        { x, y: 0 },
        { x, y: Math.round(stemRackD - 30) },
      ],
      width: 24,
      depth: t,
    };
  });
  parts.push({
    name: 'ریل آویز گیلاس (Stemware Rack)',
    count: 1,
    length: stemRackW,
    width: stemRackD,
    thickness: t,
    materialId: blackRawMat,
    role: 'carcass',
    isCnc: true,
    grooves: stemGrooves,
    cncOps: [
      {
        id: 'stemware_keyholes',
        type: 'POCKET',
        face: 'FRONT',
        label: 'شیار کلیدی آویز گیلاس (۳ ردیف CNC)',
        depthMm: t,
      },
    ],
    edges: [],
    skipPvc: true,
    finishId: paintFinishId,
    allowRotation: false,
    notes: '۳ ردیف شیار کلیدی CNC آویز لیوان و گیلاس زیر طبقه چپ',
  });

  // ۴. درب‌های شیشه‌خور پایین (۴خانه چپ + ۶خانه راست — توکار Inset با لولای تمام‌خم ۱۸mm بلوم)
  const drawerBandH = 165;
  const doorZoneOuterH = Math.max(360, lowerCarcassH - drawerBandH);
  const leftBayOuterW = Math.round(W * 0.42);
  const rightBayOuterW = Math.max(300, W - leftBayOuterW);

  const leftGlassDims = computePolyboardFrontDimensions({
    outerW: leftBayOuterW,
    outerH: doorZoneOuterH,
    thickness: t,
    overlayMode,
    insetGapMm: cfg.insetGapMm ?? 2,
    centerGapMm: cfg.centerGapMm ?? 3,
    doorCount: 1,
    hingeSide: 'left',
  });
  const rightGlassDims = computePolyboardFrontDimensions({
    outerW: rightBayOuterW,
    outerH: doorZoneOuterH,
    thickness: t,
    overlayMode,
    insetGapMm: cfg.insetGapMm ?? 2,
    centerGapMm: cfg.centerGapMm ?? 3,
    doorCount: 1,
    hingeSide: 'right',
  });

  const enableArchedBoring = Boolean(cfg.cncBoring);
  const leftDoorHingeHoles = hingeHoles(leftGlassDims.totalFrontH, leftGlassDims.totalFrontW, 'left', 2).map((h) =>
    enableArchedBoring ? h : { ...h, manual: true }
  );
  const rightDoorHingeHoles = hingeHoles(rightGlassDims.totalFrontH, rightGlassDims.totalFrontW, 'right', 2).map((h) =>
    enableArchedBoring ? h : { ...h, manual: true }
  );

  parts.push({
    name: 'درب شیشه‌خور ۴خانه چپ (توکار)',
    count: 1,
    length: leftGlassDims.totalFrontH,
    width: leftGlassDims.totalFrontW,
    thickness: t,
    materialId: blackRawMat,
    isDoor: true,
    role: 'door',
    style: 'glass',
    styleId: 'glass',
    isCnc: true,
    cncBoring: enableArchedBoring,
    hasGlassRebate: true,
    finishId: paintFinishId,
    edges: [],
    skipPvc: true,
    allowRotation: false,
    holes: leftDoorHingeHoles,
    hingePositions: leftDoorHingeHoles,
    grooves: [
      {
        id: 'glass_rebate_4pane',
        label: 'فاق شیشه‌خور ۴خانه و شبکه مولیون CNC',
        type: 'POCKET',
        face: 'BACK',
        path: [
          { x: 55, y: 55 },
          { x: Math.round(leftGlassDims.totalFrontW - 55), y: 55 },
          { x: Math.round(leftGlassDims.totalFrontW - 55), y: Math.round(leftGlassDims.totalFrontH - 55) },
          { x: 55, y: Math.round(leftGlassDims.totalFrontH - 55) },
        ],
        closed: true,
        width: 12,
        depth: 10,
      },
    ],
    overlayMode,
    hingeCranking: leftGlassDims.hingeCranking,
    _hingeCount: 2,
    notes: 'درب توکار (Inset) شیشه‌خور ۴خانه با لولای تمام‌خم بلوم 18mm (71B3750)',
  });

  parts.push({
    name: 'درب شیشه‌خور ۶خانه راست (توکار)',
    count: 1,
    length: rightGlassDims.totalFrontH,
    width: rightGlassDims.totalFrontW,
    thickness: t,
    materialId: blackRawMat,
    isDoor: true,
    role: 'door',
    style: 'glass',
    styleId: 'glass',
    isCnc: true,
    cncBoring: enableArchedBoring,
    hasGlassRebate: true,
    finishId: paintFinishId,
    edges: [],
    skipPvc: true,
    allowRotation: false,
    holes: rightDoorHingeHoles,
    hingePositions: rightDoorHingeHoles,
    grooves: [
      {
        id: 'glass_rebate_6pane',
        label: 'فاق شیشه‌خور ۶خانه و شبکه مولیون CNC',
        type: 'POCKET',
        face: 'BACK',
        path: [
          { x: 55, y: 55 },
          { x: Math.round(rightGlassDims.totalFrontW - 55), y: 55 },
          { x: Math.round(rightGlassDims.totalFrontW - 55), y: Math.round(rightGlassDims.totalFrontH - 55) },
          { x: 55, y: Math.round(rightGlassDims.totalFrontH - 55) },
        ],
        closed: true,
        width: 12,
        depth: 10,
      },
    ],
    overlayMode,
    hingeCranking: rightGlassDims.hingeCranking,
    _hingeCount: 2,
    notes: 'درب توکار (Inset) شیشه‌خور ۶خانه با لولای تمام‌خم بلوم 18mm (71B3750)',
  });

  // ۵. نمای کشوی شیکر بالا (۲ عدد — توکار)
  const drawerFrontDims = computePolyboardFrontDimensions({
    outerW: W,
    outerH: drawerBandH,
    thickness: t,
    overlayMode,
    insetGapMm: cfg.insetGapMm ?? 2,
    centerGapMm: cfg.centerGapMm ?? 3,
    doorCount: 2,
  });
  parts.push({
    name: 'نمای کشوی شیکر بالا (۲ عدد — توکار)',
    count: 2,
    length: drawerFrontDims.totalFrontH,
    width: drawerFrontDims.singleDoorW,
    thickness: t,
    materialId: blackRawMat,
    isDoor: true,
    role: 'drawer_front',
    style: 'shaker',
    styleId: 'shaker',
    isCnc: true,
    finishId: paintFinishId,
    edges: [],
    skipPvc: true,
    allowRotation: false,
    grooves: [
      {
        id: 'shaker_drawer_pocket',
        label: 'قاب شیکر CNC نمای کشو',
        type: 'POCKET',
        face: 'FRONT',
        path: [
          { x: 45, y: 35 },
          { x: Math.round(drawerFrontDims.singleDoorW - 45), y: 35 },
          { x: Math.round(drawerFrontDims.singleDoorW - 45), y: Math.round(drawerFrontDims.totalFrontH - 35) },
          { x: 45, y: Math.round(drawerFrontDims.totalFrontH - 35) },
        ],
        closed: true,
        width: 16,
        depth: 6,
      },
    ],
    overlayMode,
    notes: '۲ عدد نمای کشو شیکر توکار (Inset) با دستگیره دکمه‌ای چوب بلوط',
  });

  // ۶. قطعات روکش بلوط طبیعی با پرس روکش + نوار + شیار CNC + سنباده + رنگ (سیلر/کیلر)
  parts.push({
    name: 'صفحه رویه بلوط طبیعی (۳۶ میل دوبل)',
    count: 1,
    length: Math.round(W + 30),
    width: Math.round(D + 25),
    thickness: counterT,
    materialId: oakMat,
    role: 'countertop',
    requiresVeneerPress: true,
    finishId: 'finish_veneer_press',
    isCnc: true,
    edges: bandFront('PVC بلوط ۲میل', ['T', 'L', 'R']),
    pvc2mm: true,
    grooves: [
      {
        id: 'oak_top_drip_groove',
        label: 'ابزار لبه و شیار آبچک صفحه بلوط CNC',
        type: 'GROOVE',
        face: 'BACK',
        path: [
          { x: 18, y: 15 },
          { x: Math.round(W + 12), y: 15 },
        ],
        width: 6,
        depth: 4,
      },
    ],
    allowRotation: false,
    notes: 'صفحه ۳۶ میل دوبل با پرس روکش بلوط طبیعی + ابزار لبه CNC',
  });

  parts.push({
    name: 'طبقه نوری بلوط بالا (۲ عدد با شیار LED)',
    count: 2,
    length: Math.round(innerW - 2),
    width: Math.round(upperD - 24),
    thickness: t,
    materialId: oakMat,
    role: 'shelf',
    requiresVeneerPress: true,
    finishId: 'finish_veneer_press',
    isCnc: true,
    hasLightLiner: true,
    liner: 'recessed',
    edges: bandFront('PVC بلوط ۲میل', ['T']),
    pvc2mm: true,
    grooves: [
      {
        id: 'oak_shelf_led_groove',
        label: 'شیار لاینر نوری LED زیر طبقه بلوط',
        type: 'GROOVE',
        face: 'BACK',
        path: [
          { x: 40, y: 20 },
          { x: 40, y: Math.round(innerW - 22) },
        ],
        width: 16,
        depth: 10,
      },
    ],
    allowRotation: false,
    notes: 'پرس روکش بلوط طبیعی + شیار پروفیل LED گرم 3000K زیر هر ۲ طبقه',
  });

  const oakBackH = Math.round(upperH - t);
  const vGrooveCount = Math.max(6, Math.floor(innerW / 90));
  const vGrooveLines = Array.from({ length: vGrooveCount }, (_, idx) => {
    const x = Math.round(((idx + 1) / (vGrooveCount + 1)) * innerW);
    return {
      id: `oak_vgroove_${idx + 1}`,
      label: 'شیار عمودی V-Groove بلوط',
      type: 'GROOVE',
      face: 'FRONT',
      path: [
        { x, y: 0 },
        { x, y: oakBackH },
      ],
      width: 4,
      depth: 3,
      toolFamily: 'V_BIT',
    };
  });
  parts.push({
    name: 'پنل پشتی بلوط شیارعمودی (V-Groove)',
    count: 1,
    length: oakBackH,
    width: Math.round(innerW),
    thickness: t,
    materialId: oakMat,
    role: 'carcass',
    requiresVeneerPress: true,
    finishId: 'finish_veneer_press',
    isCnc: true,
    edges: bandFront('PVC بلوط ۱میل', ['T', 'B']),
    grooves: vGrooveLines,
    allowRotation: false,
    notes: 'بک‌گراند طاقچه بالا با پرس روکش بلوط و شیارعمودی V-Groove با ابزار V-Bit',
  });

  // ۷. بدنه و دیواره‌های مشکی (MDF خام ۱۸ میل، نوار لبه، سنباده و رنگ مشکی مات — بدون CNC)
  parts.push({
    name: 'بدنه و دیواره‌های مشکی',
    count: 2,
    length: Math.round(lowerCarcassH),
    width: Math.round(D - t),
    thickness: t,
    materialId: blackRawMat,
    role: 'carcass',
    isCnc: false,
    grooves: [],
    holes: [],
    edges: bandFront('PVC مشکی ۱میل قابل رنگ', ['T', 'B']),
    finishId: paintFinishId,
    allowRotation: true,
    notes: 'دیواره‌های کناری بخش پایین — نوار لبه + سنباده و رنگ مشکی مات پلی‌اورتان',
  });
  parts.push({
    name: 'دیواره کناری طاقچه آرک بالا (مشکی)',
    count: 2,
    length: Math.round(upperH),
    width: Math.round(upperD),
    thickness: t,
    materialId: blackRawMat,
    role: 'carcass',
    isCnc: false,
    grooves: [],
    holes: [],
    edges: bandFront('PVC مشکی ۱میل قابل رنگ', ['T']),
    finishId: paintFinishId,
    allowRotation: true,
    notes: 'دیواره‌های جانبی طاقچه قوس‌دار بالا — رنگ مشکی مات',
  });
  parts.push({
    name: 'کف و جداکننده داخلی بخش پایین (مشکی)',
    count: 2,
    length: Math.round(innerW),
    width: Math.round(D - 2 * t),
    thickness: t,
    materialId: blackRawMat,
    role: 'carcass',
    isCnc: false,
    grooves: [],
    holes: [],
    edges: bandFront('PVC مشکی ۱میل قابل رنگ', ['T']),
    finishId: paintFinishId,
    allowRotation: true,
    notes: 'کف اصلی و طبقه داخلی بدنه پایین — رنگ مشکی مات',
  });
  parts.push({
    name: 'سقف طاقچه بالای کافی‌بار (مشکی)',
    count: 1,
    length: Math.round(innerW),
    width: Math.round(upperD),
    thickness: t,
    materialId: blackRawMat,
    role: 'carcass',
    isCnc: false,
    grooves: [],
    holes: [],
    edges: bandFront('PVC مشکی ۱میل قابل رنگ', ['T']),
    finishId: paintFinishId,
    allowRotation: true,
  });

  // ۸. بدنه داخلی کشوها (ملامینه سفید ۱۶ میل، نوار PVC 1mm، بدون CNC و بدون رنگ)
  const runner = selectBlumRunnerLength(D, t, 3, 'GROOVED');
  const drawerSideLen = Math.max(280, runner.nominalLengthMm - 10);
  const singleDrawerInnerW = Math.max(180, Math.round(innerW / 2 - 42));
  parts.push({
    name: 'بدنه داخلی کشوها',
    count: 4,
    length: Math.round(drawerSideLen),
    width: 120,
    thickness: 16,
    materialId: drawerMelamineMat,
    role: 'carcass',
    isCnc: false,
    grooves: [],
    holes: [],
    finishId: null,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    notes: `دیواره‌های کناری ۲ کشو (ریل تاندم ${runner.nominalLengthMm}mm) — ملامینه آماده بدون رنگ`,
  });
  parts.push({
    name: 'پشت و جلوی داخلی کشوها (ملامینه)',
    count: 4,
    length: Math.round(singleDrawerInnerW),
    width: 120,
    thickness: 16,
    materialId: drawerMelamineMat,
    role: 'carcass',
    isCnc: false,
    grooves: [],
    holes: [],
    finishId: null,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
  });

  // ۹. فیبر ۳ میل پشت بخش پایین (بدون نوار، بدون CNC، بدون رنگ → دقیقاً SAW → ASSM → QC_PACK)
  parts.push({
    name: 'فیبر ۳ میل پشت بخش پایین',
    count: 1,
    length: Math.round(lowerCarcassH - 4),
    width: Math.round(W - 4),
    thickness: 3,
    materialId: 'fiber_4',
    role: 'back_panel',
    edges: [],
    holes: [],
    grooves: [],
    isCnc: false,
    skipPvc: true,
    finishId: null,
    allowRotation: false,
    notes: 'فیبر ۳ میل پشت بخش پایین — بدون نوار و بدون CNC',
  });

  const ledMeters = Number((((innerW * 3) / 1000)).toFixed(2));

  return {
    parts,
    hardware: [
      { id: 'hw_hinge_inset', qty: 4 },
      { id: 'hw_slide', qty: 2 },
      { id: 'hw_handle', qty: 4 },
      { id: 'hw_leg', qty: 6 },
      { id: 'hw_shelfpin', qty: 8 },
      { id: 'hw_led_liner', qty: ledMeters },
      { id: 'hw_led_driver', qty: 1 },
      { id: 'hw_minifix', qty: 18 },
    ],
    notes: [
      `کافی‌بار آرک‌دار مشکی مات و بلوط طبیعی (${W}×${H}×${D}mm) با استاندارد توکار (Inset)`,
      'درب‌های شیشه‌خور ۴خانه چپ و ۶خانه راست با لولای تمام‌خم ۱۸mm بلوم (71B3750)',
      'صفحه ۳۶ میل دوبل، ۲ طبقه نوری LED و بک‌گراند V-Groove با پرس روکش طبیعی بلوط',
      'ریل آویز گیلاس CNC (Stemware Rack) و پاخور قوس‌دار اسکلپ CNC',
    ],
    zones: [
      { type: 'lower', height: lowerH, frontType: 'glass', drawerCount: 2, overlayMode },
      { type: 'upper_arch', height: upperH, depth: upperD, hasLedLiner: true, hasStemwareRack: true },
    ],
  };
}

/** ۱. کافی‌بار (مدرن لاینردار و کلاسیک ویترین‌دار) — ۳ زون: پایین + نیش باز + بالا */
function buildCoffeeBar(cfg) {
  const W = cfg.width || 1200;
  const H = cfg.height || 2150;
  const D = cfg.depth || 560;
  const t = cfg.thickness || 18;
  const plinth = cfg.plinthHeight ?? 100;
  const lowerH = cfg.lowerHeight ?? 850;
  const nicheH = cfg.nicheHeight ?? 550;
  const upperH = Math.max(250, H - lowerH - nicheH);
  const lowerCarcassH = Math.max(300, lowerH - plinth);
  const bottomW = W - 2 * t;
  const upperD = Math.min(D, cfg.upperDepth ?? 360);
  const hasLedLiner = cfg.hasLedLiner !== false;
  const hasCupShelf = cfg.hasCupShelf !== false;
  const lowerFrontType = cfg.lowerFrontType || 'drawers';
  const upperFrontType = cfg.upperFrontType || 'door_double';
  const drawerCount = cfg.drawerCount ?? 3;
  const shelvesCount = cfg.shelvesCount ?? 2;
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const doorMat = cfg.doorMaterialId || 'oak_18';

  const parts = [];

  // دیواره‌های قدی کناری (۲ عدد از بالای پاخور تا سقف)
  parts.push({
    name: 'دیواره قدی طرفین کافی‌بار',
    count: 2,
    length: Math.round(H - plinth),
    width: Math.round(D),
    thickness: t,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    allowRotation: false,
    role: 'carcass',
  });

  // زون ۱: کف پایین + پاخور + صفحه تاپس روی زون پایین (میز کافی‌بار)
  parts.push({
    name: 'کف بخش پایین کافی‌بار',
    count: 1,
    width: Math.round(bottomW),
    height: Math.round(D),
    length: Math.round(D),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'صفحه تاپس میز کافی‌بار (مقاوم)',
    count: 1,
    width: Math.round(bottomW),
    height: Math.round(D + 20),
    length: Math.round(D + 20),
    thickness: Math.max(t, 18),
    materialId: doorMat,
    edges: bandFront('PVC ۲میل', ['T']),
    pvc2mm: true,
    allowRotation: false,
    role: 'carcass',
    notes: 'لبه جلو دوبل ۲ میل ضدآب برای دستگاه اسپرسو',
  });
  if (plinth > 0) {
    parts.push({
      name: 'پاخور کافی‌بار',
      count: 1,
      width: Math.round(W),
      height: Math.round(plinth),
      length: Math.round(plinth),
      thickness: t,
      materialId: doorMat,
      edges: bandFront('PVC ۱میل', ['T']),
      allowRotation: true,
      role: 'filler',
    });
  }

  // زون ۲ (نیش میانی باز): دیوارپوش پشت دکوراتیو + سقف نیش لاینردار + طبقه ماگ‌خور
  parts.push({
    name: 'دیوارپوش پشت نیش کافی‌بار (بین‌کابینتی)',
    count: 1,
    length: Math.round(bottomW),
    width: Math.round(nicheH),
    thickness: 16,
    materialId: doorMat,
    edges: [],
    allowRotation: false,
    role: 'carcass',
  });
  parts.push({
    name: 'کف زون بالا / سقف نیش کافی‌بار (شیار لاینر LED)',
    count: 1,
    width: Math.round(bottomW),
    height: Math.round(upperD),
    length: Math.round(upperD),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۲میل', ['T']),
    hasLightLiner: hasLedLiner,
    liner: hasLedLiner ? 'recessed' : 'none',
    allowRotation: true,
    role: 'carcass',
    grooves: hasLedLiner ? [{ path: [{ x: 45, y: 0 }, { x: 45, y: bottomW }], width: 16, depth: 10 }] : [],
    notes: hasLedLiner ? `شیار پروفیل لاینر نوری LED در عمق ۴۵mm به طول ${Math.round(bottomW - 40)}mm` : '',
  });
  if (hasCupShelf) {
    parts.push({
      name: 'شلف دکوراتیو ماگ و لیوان داخل نیش',
      count: 1,
      width: Math.round(bottomW - 4),
      height: 180,
      length: 180,
      thickness: 18,
      materialId: doorMat,
      edges: bandFront('PVC ۲میل', ['T']),
      hasLightLiner: hasLedLiner,
      allowRotation: false,
      role: 'carcass',
    });
  }

  // زون ۳ (کمد بالا): سقف + طبقات + فیبر پشت بالا و پایین
  parts.push({
    name: 'سقف کمد بالای کافی‌بار',
    count: 1,
    width: Math.round(bottomW),
    height: Math.round(upperD),
    length: Math.round(upperD),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });
  if (shelvesCount > 0) {
    parts.push({
      name: 'طبقات کمد بالای کافی‌بار',
      count: shelvesCount,
      width: Math.round(bottomW - 4),
      height: Math.round(upperD - 30),
      length: Math.round(upperD - 30),
      thickness: t,
      materialId: carcassMat,
      edges: bandFront('PVC ۱میل', ['T']),
      allowRotation: true,
      role: 'carcass',
    });
  }
  parts.push({
    name: 'فیبر پشت بخش پایین و بالای کافی‌بار',
    count: 2,
    length: Math.round(bottomW + 10),
    width: Math.round(Math.max(lowerCarcassH, upperH)),
    thickness: 4,
    materialId: 'fiber_4',
    edges: [],
    allowRotation: true,
    role: 'back_panel',
  });

  // نماهای پایین و بالا + باکس کشو در صورت کشودار بودن پایین
  const lowerFronts = buildFronts(cfg, W, lowerCarcassH, lowerFrontType);
  const upperFronts = buildFronts(cfg, W, upperH, upperFrontType);
  parts.push(...lowerFronts, ...upperFronts);

  let runner = null;
  if (lowerFrontType === 'drawers') {
    runner = addDrawerBoxParts(parts, cfg, drawerCount, W, D, t);
  }

  const hingeQty = [...lowerFronts, ...upperFronts].reduce((sum, p) => sum + (p._hingeCount || 0), 0);
  const linerMeters = hasLedLiner ? Number(((bottomW * (hasCupShelf ? 2 : 1)) / 1000).toFixed(2)) : 0;

  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: hingeQty },
      { id: 'hw_slide', qty: lowerFrontType === 'drawers' ? drawerCount : 0 },
      { id: 'hw_handle', qty: lowerFronts.length + upperFronts.length },
      { id: 'hw_leg', qty: W > 950 ? 6 : 4 },
      { id: 'hw_shelfpin', qty: shelvesCount * 4 },
      { id: 'hw_led_liner', qty: linerMeters },
      { id: 'hw_led_driver', qty: hasLedLiner ? 1 : 0 },
      { id: 'hw_minifix', qty: 16 },
    ],
    notes: [
      `زون‌بندی کافی‌بار: پایین ${lowerH}mm + نیش میانی ${nicheH}mm + کمد بالا ${upperH}mm`,
      hasLedLiner ? `نور مخفی: ${linerMeters} متر لاینر توکار + ۱ ترانس ۱۲ ولت و تاچ سنسور` : 'بدون نور مخفی LED',
      runner ? runner.note : 'زون پایین با درب لولایی بلوم',
    ],
    zones: [
      { type: 'lower', height: lowerH, frontType: lowerFrontType, drawerCount },
      { type: 'niche', height: nicheH, depth: upperD, hasLedLiner, hasCupShelf },
      { type: 'upper', height: upperH, depth: upperD, frontType: upperFrontType },
    ],
  };
}

/** ۲. باکس یخچال (ساید‌بای‌ساید / تک‌درب) */
function buildFridgeBox(cfg) {
  const fridgeW = cfg.fridgeWidth ?? (cfg.width ? cfg.width - 50 : 910);
  const sideClearance = cfg.sideClearance ?? 25;
  const topClearance = cfg.topClearance ?? 50;
  const fridgeH = cfg.fridgeHeight ?? 1790;
  const t = cfg.thickness || 18;
  const W = cfg.width || fridgeW + sideClearance * 2 + 2 * t;
  const H = cfg.height || 2150;
  const D = cfg.depth || 650;
  const topBoxH = Math.max(240, H - fridgeH - topClearance);
  const innerW = Math.max(300, W - 2 * t);
  const doorMat = cfg.doorMaterialId || 'oak_18';
  const carcassMat = cfg.carcassMaterialId || 'white_16';

  const parts = [];

  // دیواره‌های قدی کاور طرفین یخچال
  parts.push({
    name: 'دیواره قدی کاور بغل یخچال',
    count: 2,
    length: Math.round(H),
    width: Math.round(D),
    thickness: t,
    materialId: doorMat,
    edges: bandFront('PVC ۲میل', ['T', 'B', 'L']),
    pvc2mm: true,
    allowRotation: false,
    role: 'carcass',
  });

  // باکس بالای یخچال: کف، سقف، فیبر پشت و دو درب (یا جک HK-S)
  parts.push({
    name: 'کف و سقف باکس بالای یخچال',
    count: 2,
    width: Math.round(innerW),
    height: Math.round(D),
    length: Math.round(D),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'فیبر پشت باکس بالای یخچال',
    count: 1,
    length: Math.round(topBoxH - 4),
    width: Math.round(innerW + 8),
    thickness: 4,
    materialId: 'fiber_4',
    edges: [],
    allowRotation: true,
    role: 'back_panel',
  });

  const fronts = buildFronts(cfg, W, topBoxH, cfg.frontType || 'door_double');
  parts.push(...fronts);

  const aventosCheck =
    cfg.frontType === 'lift'
      ? evaluateBlumAventosLift('AVENTOS_HK_S', topBoxH, W, 18, inferMaterialCore(doorMat))
      : null;

  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: cfg.frontType === 'lift' ? 0 : fronts.reduce((s, p) => s + (p._hingeCount || 2), 0) },
      { id: 'hw_jack_hks', qty: cfg.frontType === 'lift' ? 1 : 0 },
      { id: 'hw_handle', qty: fronts.length },
      { id: 'hw_minifix', qty: 12 },
    ],
    notes: [
      `فضای خالص جای یخچال: عرض ${Math.round(innerW)}mm × ارتفاع ${Math.round(fridgeH + topClearance)}mm (با ${sideClearance}mm تلرانس بغل و ${topClearance}mm تهویه سقف)`,
      'پشت یخچال کاملاً باز برای گردش هوای موتور و کندانسور',
      aventosCheck ? aventosCheck.message : 'باکس بالای یخچال با لولا بلوم ۱۱° آرام‌بند',
    ],
    zones: [
      { type: 'fridge_bay', height: fridgeH + topClearance, innerW, fridgeW, fridgeH },
      { type: 'upper', height: topBoxH, depth: D, frontType: cfg.frontType || 'door_double' },
    ],
  };
}

/** ۳. یونیت هود (مخفی توکار و کاور شومینه‌ای) */
function buildHoodUnit(cfg) {
  const W = cfg.width || 900;
  const H = cfg.height || 720;
  const D = cfg.depth || 340;
  const t = cfg.thickness || 18;
  const ductDiameter = cfg.ductDiameter ?? 150;
  const hasDuctCutout = cfg.hasDuctCutout !== false;
  const doorOverhang = cfg.doorOverhang ?? 30;
  const bottomW = W - 2 * t;
  const carcassMat = cfg.carcassMaterialId || 'white_16';

  const parts = [];

  parts.push({
    name: 'دیواره طرفین یونیت هود',
    count: 2,
    length: Math.round(H),
    width: Math.round(D),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T', 'B', 'L']),
    allowRotation: true,
    role: 'carcass',
  });

  parts.push({
    name: 'کف یونیت هود (با برش دهانه مکش CNC)',
    count: 1,
    width: Math.round(bottomW),
    height: Math.round(D),
    length: Math.round(D),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۲میل', ['T', 'B', 'L', 'R']),
    hasDuctCutout: true,
    allowRotation: true,
    role: 'carcass',
    notes: `برش مستطیل دهانه هود توکار داخل کف (حاشیه جلویی ۶۰mm)`,
  });

  parts.push({
    name: `سقف یونیت هود (با برش دودکش ⌀${ductDiameter}mm)`,
    count: 1,
    width: Math.round(bottomW),
    height: Math.round(D),
    length: Math.round(D),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    hasDuctCutout,
    allowRotation: true,
    role: 'carcass',
    holes: hasDuctCutout ? [{ x: Math.round(bottomW / 2), y: Math.round(D / 2), d: ductDiameter, depth: 'عبور', fromSide: 'F' }] : [],
    notes: hasDuctCutout ? `سوراخ گرد عبور لوله دودکش با قطر ${ductDiameter}mm با CNC` : '',
  });

  parts.push({
    name: `طبقه میانی هود (عقب‌نشینی برای دودکش ⌀${ductDiameter}mm)`,
    count: 1,
    width: Math.round(bottomW - 4),
    height: Math.round(Math.max(120, D - ductDiameter - 30)),
    length: Math.round(Math.max(120, D - ductDiameter - 30)),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    hasDuctCutout,
    allowRotation: true,
    role: 'carcass',
  });

  parts.push({
    name: 'فیبر پشت یونیت هود',
    count: 1,
    length: Math.round(H - 4),
    width: Math.round(W - 4),
    thickness: 4,
    materialId: 'fiber_4',
    edges: [],
    allowRotation: true,
    role: 'back_panel',
  });

  // درب‌های هود با پوشش پایین (Overhang) یا نمای هود شومینه‌ای کلاسیک منبت‌دار
  const isClassicMantle = cfg.hoodStyle === 'classic_mantle';
  const doorMat = cfg.doorMaterialId || 'raw_18';
  const fronts = isClassicMantle
    ? []
    : buildFronts(cfg, W, H + doorOverhang, cfg.frontType || 'door_double');
  parts.push(...fronts);

  const extraHw = [];
  if (isClassicMantle) {
    const dropToCounter = Math.max(450, (Number(cfg.mountHeightMm) || 1550) - 882);
    const pilasterLen = Math.round(H + dropToCounter);
    parts.push({
      name: 'نمای قاب‌دار هود شومینه‌ای کلاسیک (CNC)',
      count: 1,
      length: Math.round(H * 0.54),
      width: Math.round(W - 4),
      thickness: t,
      materialId: doorMat,
      edges: bandAll('PVC ۲میل'),
      isCnc: true,
      style: 'raised_panel',
      allowRotation: false,
      role: 'door',
    });
    parts.push({
      name: 'ستون شیاردار چپ و راست هود شومینه‌ای (CNC)',
      count: 2,
      length: pilasterLen,
      width: 150,
      thickness: 25,
      materialId: doorMat,
      edges: bandAll('PVC ۲میل'),
      isCnc: true,
      style: 'fluted',
      allowRotation: false,
      role: 'door',
    });
    parts.push({
      name: 'تاج پله‌ای بالای هود کلاسیک (فارسی‌بر ۴۵°)',
      count: 1,
      length: Math.round(W + 120),
      width: 130,
      thickness: 25,
      materialId: doorMat,
      edges: bandAll('PVC ۲میل'),
      isCnc: true,
      hasMiter45: true,
      allowRotation: false,
      role: 'filler',
    });
    extraHw.push(
      { id: 'hw_carved_capital', qty: 2 },
      { id: 'hw_led_liner', qty: 1 },
    );
  }

  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: fronts.reduce((s, p) => s + (p._hingeCount || 2), 0) },
      { id: 'hw_handle', qty: fronts.length },
      { id: 'hw_hanging_bracket', qty: 1 },
      { id: 'hw_hood_duct', qty: 1 },
      ...extraHw,
    ],
    notes: [
      isClassicMantle
        ? 'هود شومینه‌ای کلاسیک با ستون شیاردار CNC، تاج فارسی‌بر ۴۵° و سرستون منبت'
        : `برش CNC دهانه مکش در کف و دودکش ${ductDiameter}mm در سقف`,
      !isClassicMantle
        ? `درب جلو ${doorOverhang}mm بلندتر از بدنه برای پوشش کامل فریم هود مخفی`
        : 'نور خطی زیرمنقل و حریم استاندارد تا صفحه گاز ۶۵۰–۷۵۰mm',
      'حداقل فاصله ایمنی از صفحه گاز رومیزی: ۶۵۰ تا ۷۵۰ میلی‌متر',
    ],
  };
}

/** ۴. جزیره و شبه‌جزیره (دوطرفه + پیشخوان صندلی + پنل آبشاری فارسی‌بر ۴۵°) */
function buildIsland(cfg) {
  const W = cfg.width || 1800;
  const H = cfg.height || 900;
  const D = cfg.depth || 950;
  const t = cfg.thickness || 18;
  const plinth = cfg.plinthHeight ?? 100;
  const overhang = cfg.overhangDepth ?? 300;
  const hasWaterfall = Boolean(cfg.hasWaterfallSides);
  const isRoyalClassic = cfg.islandStyle === 'royal_classic';
  const hasIslandSink = cfg.hasIslandSink !== undefined ? Boolean(cfg.hasIslandSink) : isRoyalClassic;
  const backPanelStyle = cfg.backPanelStyle || (isRoyalClassic ? 'raised_panel' : 'fluted_panel');
  const drawerCount = cfg.drawerCount ?? 3;
  const rawCarcassDepth = Math.max(400, D - overhang);
  const carcassDepth = isRoyalClassic ? Math.min(580, Math.max(460, rawCarcassDepth)) : rawCarcassDepth;
  const countertopT = isRoyalClassic ? 40 : 36; // صفحه رویه دوبل سنگین / ۳۶ میل
  const carcassH = Math.max(400, H - plinth - countertopT);
  const bayCount = isRoyalClassic ? 4 : W >= 1400 ? 2 : 1;
  const bayW = Math.round((W - (hasWaterfall ? 2 * t : 0)) / bayCount);
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const doorMat = cfg.doorMaterialId || (isRoyalClassic ? 'raw_18' : 'oak_18');
  const countertopMat = cfg.countertopMaterialId || (isRoyalClassic ? 'granite_brown_gold' : doorMat);

  const parts = [];

  if (isRoyalClassic) {
    // ۱. صفحه گرانیت پله‌دار روی جزیره با برش سینک توکار CNC
    parts.push({
      name: hasIslandSink ? 'صفحه گرانیت جزیره کلاسیک (با برش سینک توکار)' : 'صفحه گرانیت جزیره کلاسیک یکپارچه',
      count: 1,
      length: Math.round(W + 60),
      width: Math.round(D + 60),
      thickness: 20,
      materialId: countertopMat,
      edges: bandAll('PVC ۲میل'),
      hasSinkCutout: hasIslandSink,
      isCnc: hasIslandSink,
      ...(hasIslandSink
        ? {
            cutouts: [
              {
                id: `${cfg.id || 'isl'}_sink_cut`,
                label: 'برش سینک توکار جزیره',
                shape: 'rounded_rect',
                xMm: Math.round(W / 2),
                yMm: Math.round(D * 0.42),
                widthMm: 520,
                heightMm: 420,
                throughCut: true,
              },
            ],
          }
        : {}),
      allowRotation: false,
      role: 'carcass',
      notes: 'صفحه سنگ گرانیت قهوه‌ای طلایی با پیش‌آمدگی پله‌ای روی ۴ ستون کنج',
    });

    // ۲. کارکاس باکس زیر جزیره (عمق استاندارد ۵۶۰–۵۸۰mm؛ دهنه سینک با ورق ضدآب PVC)
    parts.push({
      name: 'دیواره طرفین بدنه جزیره کلاسیک',
      count: 6,
      length: Math.round(carcassH),
      width: Math.round(carcassDepth),
      thickness: t,
      materialId: carcassMat,
      edges: bandFront('PVC ۱میل', ['T']),
      allowRotation: true,
      role: 'carcass',
    });
    if (hasIslandSink) {
      parts.push({
        name: 'باکس ضدآب PVC زیرسینک جزیره',
        count: 2,
        length: Math.round(carcassH),
        width: Math.round(carcassDepth),
        thickness: 16,
        materialId: 'pvc_16',
        edges: bandAll('PVC ۲میل'),
        allowRotation: true,
        role: 'carcass',
      });
    }
    parts.push({
      name: 'کف بدنه باکس‌های جزیره کلاسیک',
      count: bayCount,
      width: Math.round(bayW - 2 * t),
      height: Math.round(carcassDepth),
      length: Math.round(carcassDepth),
      thickness: t,
      materialId: carcassMat,
      edges: bandFront('PVC ۱میل', ['T']),
      allowRotation: true,
      role: 'carcass',
    });
    parts.push({
      name: 'قیدهای بالای بدنه جزیره کلاسیک',
      count: bayCount * 2,
      width: Math.round(bayW - 2 * t),
      height: 100,
      length: 100,
      thickness: t,
      materialId: carcassMat,
      edges: bandFront('PVC ۱میل', ['T']),
      allowRotation: true,
      role: 'carcass',
    });

    // ۳. ستون‌های شیاردار، پنل‌های بغل قاب‌دار و پاخور پله‌ای ممبران کلاسیک
    parts.push({
      name: 'ستون شیاردار کنج جزیره کلاسیک (CNC)',
      count: 4,
      length: Math.round(carcassH),
      width: 140,
      thickness: 25,
      materialId: doorMat,
      edges: bandAll('PVC ۲میل'),
      isCnc: true,
      style: 'fluted',
      allowRotation: false,
      role: 'door',
    });
    parts.push({
      name: 'پنل نما قاب‌دار بغل جزیره کلاسیک (CNC)',
      count: 2,
      length: Math.round(carcassH),
      width: Math.round(D - 40),
      thickness: 18,
      materialId: doorMat,
      edges: bandAll('PVC ۲میل'),
      isCnc: true,
      style: 'raised_panel',
      allowRotation: false,
      role: 'door',
    });
    parts.push({
      name: 'پاخور پله‌ای جلو و پشت جزیره کلاسیک',
      count: 2,
      width: Math.round(plinth),
      height: Math.round(plinth),
      length: Math.round(W - 20),
      thickness: t,
      materialId: doorMat,
      edges: bandFront('PVC ۱میل', ['T']),
      allowRotation: true,
      role: 'filler',
    });
    parts.push({
      name: 'پاخور پله‌ای طرفین جزیره کلاسیک',
      count: 2,
      width: Math.round(plinth),
      height: Math.round(plinth),
      length: Math.round(D - 60),
      thickness: t,
      materialId: doorMat,
      edges: bandFront('PVC ۱میل', ['T']),
      allowRotation: true,
      role: 'filler',
    });

    // ۴. پنل پشت جزیره (قاب‌دار کلاسیک)
    parts.push({
      name: 'پنل نما قاب‌دار پشت جزیره کلاسیک (CNC)',
      count: 1,
      length: Math.round(W - 80),
      width: Math.round(carcassH),
      thickness: 18,
      materialId: doorMat,
      isCnc: true,
      style: 'raised_panel',
      edges: bandAll('PVC ۲میل'),
      allowRotation: false,
      role: 'door',
    });

    // ۵. جبهه جلو ۴ دهنه (پس از کسر ستون‌های کنجی): چپ و راست کومبو + وسط دودرب قدی
    const innerFrontW = Math.max(800, W - 260);
    const sideBayW = Math.round(innerFrontW * 0.255);
    const centerBayW = Math.round(innerFrontW - sideBayW * 2);
    parts.push(...buildFronts({ ...cfg, doorStyle: 'raised_panel', handleStyle: 'knob' }, sideBayW, carcassH, 'combo'));
    parts.push(...buildFronts({ ...cfg, doorStyle: 'raised_panel', handleStyle: 'knob' }, centerBayW, carcassH, 'door_double'));
    parts.push(...buildFronts({ ...cfg, doorStyle: 'raised_panel', handleStyle: 'knob' }, sideBayW, carcassH, 'combo'));
    const runner = addDrawerBoxParts(parts, cfg, 2, sideBayW, carcassDepth, t);

    return {
      parts,
      hardware: [
        { id: 'hw_hinge', qty: 8 },
        { id: 'hw_slide', qty: 2 },
        { id: 'hw_handle', qty: 8 },
        { id: 'hw_carved_capital', qty: 4 },
        { id: 'hw_leg', qty: 12 },
        { id: 'hw_countertop_join', qty: 1 },
        { id: 'hw_minifix', qty: 48 },
      ],
      notes: [
        `جزیره سلطنتی کلاسیک ۴ دهنه با ${hasIslandSink ? 'سینک توکار و باکس ضدآب PVC + ' : ''}۴ ستون شیاردار و سرستون منبت`,
        'صفحه گرانیت قهوه‌ای طلایی پله‌دار با پیش‌آمدگی روی سرستون‌ها',
        runner ? runner.note : 'چیدمان درب قاب‌دار و کشوهای کلاسیک بلوم',
      ],
      zones: [
        { type: 'island', overhang, hasWaterfall: false, bayCount, carcassDepth, backPanelStyle: 'raised_panel', islandStyle: 'royal_classic' },
      ],
    };
  }

  // ۱. صفحه یکپارچه روی جزیره (با فارسی‌بر در صورت آبشاری بودن)
  parts.push({
    name: 'صفحه تاپس رویه جزیره (دوبل ۳۶ میل)',
    count: 1,
    length: Math.round(W),
    width: Math.round(D),
    thickness: t,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    isMiter45: hasWaterfall,
    allowRotation: false,
    role: 'carcass',
    notes: hasWaterfall ? 'دو سر طولی فارسی‌بر ۴۵° برای اتصال به پنل‌های آبشاری' : 'لبه دور تا دور نوار ۲ میل',
  });

  // ۲. پنل‌های آبشاری بغل تا کف (اختیاری)
  if (hasWaterfall) {
    parts.push({
      name: 'پنل آبشاری بغل جزیره (Waterfall 45°)',
      count: 2,
      length: Math.round(H),
      width: Math.round(D),
      thickness: t,
      materialId: doorMat,
      edges: bandFront('PVC ۲میل', ['T', 'B', 'L']),
      pvc2mm: true,
      isMiter45: true,
      allowRotation: false,
      role: 'carcass',
      notes: 'لبه بالا فارسی‌بر ۴۵° متصل به صفحه رویه',
    });
  }

  // ۳. بدنه باکس‌های زیر جزیره
  parts.push({
    name: 'دیواره طرفین بدنه جزیره',
    count: bayCount * 2,
    length: Math.round(carcassH),
    width: Math.round(carcassDepth),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'کف و قیدهای بدنه جزیره',
    count: bayCount * 3,
    width: Math.round(bayW - 2 * t),
    height: Math.round(carcassDepth),
    length: Math.round(carcassDepth),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'پاخور جزیره (دور کار)',
    count: 2,
    width: Math.round(W - (hasWaterfall ? 2 * t : 0)),
    height: Math.round(plinth),
    length: Math.round(plinth),
    thickness: t,
    materialId: doorMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'filler',
  });

  // ۴. پنل دکوراتیو پشت جزیره (سمت نشیمن/صندلی)
  parts.push({
    name: backPanelStyle === 'fluted_panel' ? 'پنل دکوراتیو پشت جزیره (شیاردار CNC)' : 'پنل کاور پشت جزیره',
    count: 1,
    length: Math.round(W - (hasWaterfall ? 2 * t : 0)),
    width: Math.round(carcassH),
    thickness: 18,
    materialId: doorMat,
    isCnc: backPanelStyle === 'fluted_panel' || backPanelStyle === 'cnc_panel',
    style: backPanelStyle === 'fluted_panel' ? 'fluted' : 'flat',
    edges: bandAll('PVC ۲میل'),
    allowRotation: false,
    role: 'door',
  });

  // ۵. درب یا کشوهای سمت کار آشپزخانه
  const frontType = cfg.frontType || 'drawers';
  let runner = null;
  for (let b = 0; b < bayCount; b++) {
    parts.push(...buildFronts(cfg, bayW, carcassH, frontType));
    if (frontType === 'drawers') {
      runner = addDrawerBoxParts(parts, cfg, drawerCount, bayW, carcassDepth, t);
    }
  }

  const totalDrawers = frontType === 'drawers' ? drawerCount * bayCount : 0;
  const totalDoors = frontType === 'drawers' ? 0 : bayCount * 2;
  const hingeQty = totalDoors * 2;

  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: hingeQty },
      { id: 'hw_slide', qty: totalDrawers },
      { id: 'hw_handle', qty: totalDrawers + totalDoors },
      { id: 'hw_leg', qty: bayCount * 4 },
      { id: 'hw_countertop_join', qty: 1 },
      { id: 'hw_minifix', qty: bayCount * 12 },
    ],
    notes: [
      `جزیره ${bayCount} دهنه | پیشخوان نشستن (Overhang): ${overhang}mm | عمق باکس: ${carcassDepth}mm`,
      hasWaterfall ? 'لبه‌های بالا و بغل فارسی‌بر ۴۵° آبشاری (نیازمند ایستگاه ۴۵°)' : 'صفحه با نوار ۲ میل دور تا دور',
      runner ? runner.note : 'چیدمان درب لولایی بلوم',
    ],
    zones: [
      { type: 'island', overhang, hasWaterfall, bayCount, carcassDepth, backPanelStyle },
    ],
  };
}

/** ۵. کمد فر و مایکروویو */
function buildTallOven(cfg) {
  const W = cfg.width || 600;
  const H = cfg.height || 2150;
  const D = cfg.depth || 580;
  const t = cfg.thickness || 18;
  const plinth = cfg.plinthHeight ?? 100;
  const ovenH = cfg.ovenCavityHeight ?? 600;
  const microH = cfg.microCavityHeight ?? 400;
  const baseH = 700;
  const carcassH = H - plinth;
  const bottomW = W - 2 * t;
  const topH = Math.max(250, carcassH - baseH - ovenH - microH - 4 * t);
  const ventDepth = D - 50;
  const carcassMat = cfg.carcassMaterialId || 'white_16';

  const parts = [];
  parts.push({
    name: 'دیواره قدی کمد فر و مایکرو',
    count: 2,
    length: Math.round(carcassH),
    width: Math.round(D),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۲میل', ['T', 'B', 'L']),
    allowRotation: false,
    role: 'carcass',
  });
  parts.push({
    name: 'کف و سقف اصلی کمد فر',
    count: 2,
    width: Math.round(bottomW),
    height: Math.round(D),
    length: Math.round(D),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'طبقات باربر فر و مایکرو (عقب‌نشینی تهویه ۵۰mm)',
    count: 3,
    width: Math.round(bottomW),
    height: Math.round(ventDepth),
    length: Math.round(ventDepth),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۲میل', ['T']),
    allowRotation: true,
    role: 'carcass',
    notes: 'کاهش عمق ۵۰mm جهت جریان هوای گرم پشت فر',
  });
  parts.push({
    name: 'پاخور کمد فر',
    count: 1,
    width: Math.round(W),
    height: Math.round(plinth),
    length: Math.round(plinth),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'filler',
  });
  parts.push({
    name: 'فیبر پشت کمد پایین و بالا (پشت فر باز)',
    count: 2,
    length: Math.round(bottomW + 10),
    width: Math.round(Math.max(baseH, topH)),
    thickness: 4,
    materialId: 'fiber_4',
    edges: [],
    allowRotation: true,
    role: 'back_panel',
  });

  const lowerFronts = buildFronts(cfg, W, baseH, 'drawers');
  const upperFronts = buildFronts(cfg, W, topH, W >= 700 ? 'door_double' : 'door_single');
  parts.push(...lowerFronts, ...upperFronts);
  const runner = addDrawerBoxParts(parts, cfg, cfg.drawerCount ?? 2, W, D, t);

  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: upperFronts.reduce((s, p) => s + (p._hingeCount || 2), 0) },
      { id: 'hw_slide', qty: cfg.drawerCount ?? 2 },
      { id: 'hw_handle', qty: lowerFronts.length + upperFronts.length },
      { id: 'hw_leg', qty: 4 },
      { id: 'hw_minifix', qty: 12 },
    ],
    notes: [
      `جای فر: ${ovenH}mm | جای مایکرو: ${microH}mm | کمد بالا: ${topH}mm`,
      runner.note,
    ],
  };
}

/** ۶. کمد سوپرمارکت قدی (پنتری ۵ طبقه) و ویترین قدی شیشه‌خور کلاسیک */
function buildTallPantry(cfg) {
  const isGlassVitrine = cfg.frontType === 'glass' || cfg.doorStyle === 'glass';
  const W = cfg.width || 800;
  const D = cfg.depth || 560;
  const t = cfg.thickness || 18;
  const { parts, carcassH } = baseCarcass({
    ...cfg,
    topConstruction: 'full_top',
    shelvesCount: 0,
    frontType: isGlassVitrine ? 'glass' : (cfg.width >= 700 ? 'door_double' : 'door_single'),
  });
  const hinges = carcassH <= 1600 ? 3 : carcassH <= 2000 ? 4 : 5;
  const doors = cfg.width >= 700 ? 2 : 1;
  if (isGlassVitrine) {
    parts.push({
      name: 'طبقه شیشه سکوریت ۸ میل ویترین قدی',
      count: 4,
      length: Math.round(W - 2 * t - 8),
      width: Math.round(Math.max(240, D - 40)),
      thickness: 8,
      materialId: 'glass_smoked',
      edges: [],
      allowRotation: true,
      role: 'glass',
      notes: '۴ طبقه شیشه سکوریت با پین نگهدارنده و نور خطی عمودی ویترین',
    });
    return {
      parts,
      hardware: [
        { id: 'hw_hinge', qty: hinges * doors },
        { id: 'hw_shelfpin', qty: 16 },
        { id: 'hw_handle', qty: doors },
        { id: 'hw_led_liner', qty: 1 },
        { id: 'hw_led_driver', qty: 1 },
        { id: 'hw_leg', qty: 4 },
      ],
      notes: ['ویترین قدی شیشه‌خور کلاسیک با ۴ طبقه شیشه سکوریت و نورپردازی داخلی'],
    };
  }
  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: hinges * doors },
      { id: 'hw_supermarket_basket', qty: 1 },
      { id: 'hw_handle', qty: doors },
      { id: 'hw_leg', qty: 4 },
    ],
    notes: ['یونیت سوپرمارکت قدی بدون طبقه چوبی — مناسب نصب سبد ریلی ۵ طبقه آرام‌بند'],
  };
}

/** ۷. هوایی آبچکان استیل (با کف باز + سبد آبچکان + جک اونتوس HF) */
function buildWallDrainer(cfg) {
  const W = cfg.width || 800;
  const H = cfg.height || 720;
  const D = cfg.depth || 340;
  const t = cfg.thickness || 18;
  const bottomW = W - 2 * t;
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const doorMat = cfg.doorMaterialId || 'oak_18';

  const parts = [];
  parts.push({
    name: 'دیواره طرفین آبچکان (مقاوم رطوبت)',
    count: 2,
    length: Math.round(H),
    width: Math.round(D),
    thickness: t,
    materialId: carcassMat,
    edges: bandAll('PVC ۲میل'),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'قیدهای کف و سقف آبچکان (کف باز جهت چکه آب)',
    count: 3,
    width: Math.round(bottomW),
    height: 90,
    length: 90,
    thickness: t,
    materialId: carcassMat,
    edges: bandAll('PVC ۲میل'),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'فیبر پشت آبچکان',
    count: 1,
    length: Math.round(H - 4),
    width: Math.round(W - 4),
    thickness: 4,
    materialId: 'fiber_4',
    edges: [],
    allowRotation: true,
    role: 'back_panel',
  });

  const fronts = buildFronts(cfg, W, H, cfg.frontType || 'lift');
  parts.push(...fronts);

  const liftEval = evaluateBlumAventosLift('AVENTOS_HF', H, W, 18, inferMaterialCore(doorMat));

  return {
    parts,
    hardware: [
      { id: 'hw_drainer_rack', qty: 1 },
      { id: 'hw_jack', qty: cfg.frontType === 'door_double' ? 0 : 1 },
      { id: 'hw_hinge', qty: cfg.frontType === 'door_double' ? 4 : 0 },
      { id: 'hw_handle', qty: fronts.length },
      { id: 'hw_hanging_bracket', qty: 1 },
    ],
    notes: [
      'کف یونیت به صورت قید باز طراحی شده برای تهویه و سینی آبچکان استیل',
      liftEval.message,
    ],
    blumReport: { aventos: liftEval },
  };
}

/** ۸. یونیت کنج زمینی L شکل */
function buildCornerBase(cfg) {
  const { parts, carcassH } = baseCarcass({
    ...cfg,
    frontType: 'door_single',
    shelvesCount: cfg.shelvesCount ?? 1,
  });
  parts.push({
    name: 'فیلر و پیشانی ثابت بخش کور کنج',
    count: 1,
    length: Math.round(carcassH),
    width: 120,
    thickness: cfg.thickness || 18,
    materialId: cfg.doorMaterialId || 'oak_18',
    edges: bandAll('PVC ۲میل'),
    allowRotation: false,
    role: 'filler',
  });
  return {
    parts,
    hardware: [
      { id: 'hw_hinge_165', qty: 2 },
      { id: 'hw_corner_magic', qty: 1 },
      { id: 'hw_handle', qty: 1 },
      { id: 'hw_leg', qty: 6 },
    ],
    notes: ['دارای فیلر کنج و لولا زاویه ۱۶۵° بلوم برای باز شدن کامل و نصب مجیک‌کرنر'],
  };
}

/** سایر سازنده‌های استاندارد ارتقایافته */
function buildBaseStandard(cfg) {
  const { parts } = baseCarcass(cfg);
  const doors = parts.filter((p) => p.isDoor);
  const hingeQty = doors.reduce((sum, d) => sum + (d._hingeCount || 2), 0);
  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: hingeQty },
      { id: 'hw_leg', qty: cfg.width > 950 ? 6 : 4 },
      { id: 'hw_handle', qty: doors.length },
      { id: 'hw_shelfpin', qty: (cfg.shelvesCount ?? 1) * 4 },
    ],
    notes: ['اتصال بدنه استاندارد با فیبر ۴ میل داخل شیار'],
  };
}

function buildBaseDrawers(cfg) {
  const { parts } = baseCarcass({
    ...cfg,
    frontType: 'drawers',
    shelvesCount: 0,
    topConstruction: 'full_top',
  });
  const drawers = cfg.drawerCount || 3;
  const runner = addDrawerBoxParts(parts, cfg, drawers, cfg.width, cfg.depth, cfg.thickness || 18);
  return {
    parts,
    hardware: [
      { id: 'hw_slide', qty: drawers },
      { id: 'hw_handle', qty: drawers },
      { id: 'hw_leg', qty: 4 },
    ],
    notes: [runner.note, 'بدنه کشو ۱۶ میل به همراه کف فیبر ۴ میل'],
    blumReport: { runner },
  };
}

function buildBaseCombo(cfg) {
  const { parts } = baseCarcass({
    ...cfg,
    frontType: 'combo',
    shelvesCount: cfg.shelvesCount ?? 1,
    topConstruction: 'stretchers',
  });
  const runner = addDrawerBoxParts(parts, cfg, 1, cfg.width, cfg.depth, cfg.thickness || 18);
  const doors = parts.filter((p) => p.role === 'door');
  const hingeQty = doors.reduce((sum, d) => sum + (d._hingeCount || 2), 0);
  return {
    parts,
    hardware: [
      { id: 'hw_slide', qty: 1 },
      { id: 'hw_hinge', qty: hingeQty },
      { id: 'hw_handle', qty: doors.length + 1 },
      { id: 'hw_leg', qty: 4 },
      { id: 'hw_shelfpin', qty: 4 },
    ],
    notes: [runner.note, 'ترکیب ۱ کشوی ابزار بالایی و درب پایین'],
  };
}

function buildBaseSink(cfg) {
  const pvcMat = cfg.carcassMaterialId === 'white_16' ? 'pvc_16' : cfg.carcassMaterialId || 'pvc_16';
  const { parts, carcassH, bottomW } = baseCarcass({
    ...cfg,
    carcassMaterialId: pvcMat,
    frontType: 'sink',
    shelvesCount: 0,
    topConstruction: 'stretchers',
  });
  const back = parts.find((p) => p.role === 'back_panel');
  if (back) {
    back.length = Math.round((carcassH - 4) * 0.65);
    back.name = 'فیبر پشت زیرسینک (تاسیساتی ۶۵٪)';
  }
  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: 4 },
      { id: 'hw_leg', qty: 4 },
      { id: 'hw_handle', qty: 2 },
      { id: 'hw_countertop_join', qty: 1 },
    ],
    notes: [
      'بدنه زیرسینک با ورق PVC فومیزه ضدآب محاسبه شده است',
      `عرض داخلی مفید: ${Math.round(bottomW)}mm — مناسب لگن سینک کوچک‌تر از این عرض`,
    ],
  };
}

function buildTallWardrobe(cfg) {
  const { parts } = baseCarcass({
    ...cfg,
    topConstruction: 'full_top',
    shelvesCount: cfg.shelvesCount ?? 3,
  });
  const doors = parts.filter((p) => p.isDoor);
  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: doors.reduce((s, d) => s + (d._hingeCount || 4), 0) },
      { id: 'hw_handle', qty: doors.length },
      { id: 'hw_leg', qty: 4 },
      { id: 'hw_shelfpin', qty: (cfg.shelvesCount ?? 3) * 4 },
    ],
    notes: ['کمد قدی کامل با محاسبه تعداد لولای متناسب با ارتفاع درب'],
  };
}

function buildWallStandard(cfg) {
  const { parts } = baseCarcass({ ...cfg, category: 'wall', topConstruction: 'full_top' });
  const doors = parts.filter((p) => p.isDoor);
  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: doors.reduce((s, d) => s + (d._hingeCount || 2), 0) },
      { id: 'hw_handle', qty: doors.length },
      { id: 'hw_hanging_bracket', qty: 1 },
      { id: 'hw_shelfpin', qty: (cfg.shelvesCount ?? 1) * 4 },
    ],
    notes: ['کابینت دیواری همراه با یراق آویز مخفی دیواری'],
  };
}

function buildWallGlass(cfg) {
  return buildWallStandard({
    ...cfg,
    frontType: 'glass',
    doorStyle: 'glass',
    shelvesCount: cfg.shelvesCount ?? 2,
  });
}

function buildWallLift(cfg) {
  const { parts } = baseCarcass({
    ...cfg,
    category: 'wall',
    frontType: 'lift',
    topConstruction: 'full_top',
    shelvesCount: cfg.shelvesCount ?? 1,
  });
  const doorMat = cfg.doorMaterialId || 'oak_18';
  const liftEval = evaluateBlumAventosLift('AVENTOS_HF', cfg.height, cfg.width, 18, inferMaterialCore(doorMat));
  return {
    parts,
    hardware: [
      { id: 'hw_jack', qty: 1 },
      { id: 'hw_handle', qty: 1 },
      { id: 'hw_hanging_bracket', qty: 1 },
    ],
    notes: [liftEval.message],
    blumReport: { aventos: liftEval },
  };
}

function buildBasket(cfg) {
  const { parts } = baseCarcass({
    ...cfg,
    frontType: 'basket',
    topConstruction: 'full_top',
    shelvesCount: 0,
  });
  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: 2 },
      { id: 'hw_handle', qty: 1 },
      { id: 'hw_leg', qty: 4 },
    ],
    notes: ['باکس سبدی ادویه و بطری — بدون طبقه چوبی'],
  };
}

function buildPatrin(cfg) {
  const { parts } = baseCarcass({
    ...cfg,
    frontType: 'patrin',
    topConstruction: 'full_top',
    shelvesCount: 0,
  });
  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: 4 },
      { id: 'hw_handle', qty: 1 },
      { id: 'hw_leg', qty: 4 },
    ],
    notes: ['پاترین باریک — عمق کامل ۵۸۰mm'],
  };
}

/** ۹. هوایی دوطبقه مدرن (طبقه بالا عمیق تا سقف + طبقه پایین کم‌عمق + لاینر LED زیرکابینتی) */
function buildWallTwoTier(cfg) {
  const W = cfg.width || 900;
  const upperD = cfg.upperTierDepth ?? 560;
  const upperH = cfg.upperTierHeight ?? 400;
  const lowerD = cfg.depth ?? 340;
  const lowerH = cfg.lowerTierHeight ?? 550;
  const t = cfg.thickness || 18;
  const bottomW = Math.max(100, W - 2 * t);
  const shelvesCount = cfg.shelvesCount ?? 1;
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const doorMat = cfg.doorMaterialId || 'oak_18';
  const upperLift = cfg.upperFrontType !== 'door_double';

  const parts = [];

  // زون بالا: باکس عمیق چسبیده به سقف
  parts.push({
    name: `دیواره طرفین طبقه بالا دوطبقه (عمق ${upperD}mm)`,
    count: 2,
    length: Math.round(upperH),
    width: Math.round(upperD),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T', 'B', 'L']),
    pvc1mm: true,
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'کف و سقف طبقه بالا دوطبقه',
    count: 2,
    width: Math.round(bottomW),
    height: Math.round(upperD),
    length: Math.round(upperD),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'فیبر پشت طبقه بالا دوطبقه',
    count: 1,
    length: Math.round(upperH - 4),
    width: Math.round(W - 4),
    thickness: 4,
    materialId: 'fiber_4',
    edges: [],
    allowRotation: true,
    role: 'back_panel',
  });

  const upperFronts = upperLift
    ? [makeDoorPart(cfg, W - 4, upperH - 4, 'درب بالابر طبقه بالا (اونتوس HK-S)', 'left')]
    : buildFronts(cfg, W, upperH, 'door_double');

  // زون پایین: باکس کم‌عمق با شیار نور مخفی زیرکابینتی
  parts.push({
    name: `دیواره طرفین طبقه پایین دوطبقه (عمق ${lowerD}mm)`,
    count: 2,
    length: Math.round(lowerH),
    width: Math.round(lowerD),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T', 'B', 'L']),
    pvc1mm: true,
    allowRotation: true,
    cncBoring: Boolean(cfg.cncBoring),
    holes: cfg.cncBoring ? shelfHoles(lowerH, lowerD, shelvesCount) : [],
    role: 'carcass',
  });
  parts.push({
    name: 'سقف طبقه پایین دوطبقه',
    count: 1,
    width: Math.round(bottomW),
    height: Math.round(lowerD),
    length: Math.round(lowerD),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'کف طبقه پایین دوطبقه (شیار LED زیرکابینتی)',
    count: 1,
    width: Math.round(bottomW),
    height: Math.round(lowerD),
    length: Math.round(lowerD),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۲میل', ['T']),
    hasLightLiner: true,
    liner: 'recessed',
    allowRotation: true,
    role: 'carcass',
    features: { hasCNC: true, cncType: 'led_groove', pvcEdgesCount: 1, hasMiter45: false, hasBackGroove: true, hasHingeDrill: false },
    grooves: [{ path: [{ x: 45, y: 0 }, { x: 45, y: bottomW }], width: 16, depth: 10 }],
    notes: 'شیار پروفیل نور مخفی LED زیرکابینتی در کف زون پایین',
  });

  if (shelvesCount > 0) {
    parts.push({
      name: 'طبقات متحرک طبقه پایین دوطبقه',
      count: shelvesCount,
      width: Math.round(bottomW - 4),
      height: Math.round(lowerD - 40),
      length: Math.round(lowerD - 40),
      thickness: t,
      materialId: carcassMat,
      edges: bandFront('PVC ۱میل', ['T']),
      allowRotation: true,
      role: 'carcass',
    });
  }
  parts.push({
    name: 'فیبر پشت طبقه پایین دوطبقه',
    count: 1,
    length: Math.round(lowerH - 4),
    width: Math.round(W - 4),
    thickness: 4,
    materialId: 'fiber_4',
    edges: [],
    allowRotation: true,
    role: 'back_panel',
  });

  const lowerFrontType = cfg.frontType === 'lift' ? 'lift' : (W >= 650 ? 'door_double' : 'door_single');
  const lowerFronts = buildFronts(cfg, W, lowerH, lowerFrontType);
  parts.push(...upperFronts, ...lowerFronts);

  const upperLiftEval = upperLift
    ? evaluateBlumAventosLift('AVENTOS_HK_S', upperH, W, 18, inferMaterialCore(doorMat))
    : null;
  const hingedDoors = [
    ...(upperLift ? [] : upperFronts),
    ...(lowerFrontType === 'lift' ? [] : lowerFronts),
  ];
  const hingeQty = hingedDoors.reduce((s, d) => s + (d._hingeCount || 2), 0);
  const ledMeters = Number((W / 1000).toFixed(2));

  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: hingeQty },
      { id: 'hw_jack_hks', qty: upperLift ? 1 : 0 },
      { id: 'hw_jack', qty: lowerFrontType === 'lift' ? 1 : 0 },
      { id: 'hw_under_led', qty: ledMeters },
      { id: 'hw_led_driver', qty: 1 },
      { id: 'hw_hanging_bracket', qty: 2 },
      { id: 'hw_shelfpin', qty: shelvesCount * 4 },
      { id: 'hw_handle', qty: upperFronts.length + lowerFronts.length },
      { id: 'hw_minifix', qty: 12 },
    ],
    notes: [
      `هوایی دوطبقه: طبقه بالا عمیق ${upperH}×${upperD}mm + طبقه پایین ${lowerH}×${lowerD}mm`,
      `نور مخفی زیرکابینتی: ${ledMeters} متر لاینر در کف زون پایین + ترانس ۱۲ ولت`,
      upperLiftEval ? upperLiftEval.message : 'درب‌های لولایی بلوم آرام‌بند',
    ],
    zones: [
      { type: 'upper_deep', height: upperH, depth: upperD },
      { type: 'lower_shallow', height: lowerH, depth: lowerD, hasUnderLed: true },
    ],
    blumReport: upperLiftEval ? { aventos: upperLiftEval } : null,
  };
}

/** ۱۰. هوایی کنج قوس‌دار با شلف باز گردو و نور مخفی (Curved Corner Wall Unit) */
function buildWallCurvedCorner(cfg) {
  const W = cfg.width || 650;
  const H = cfg.height || 900;
  const D = cfg.depth || 340;
  const t = cfg.thickness || 18;
  const upperH = cfg.upperTierHeight ?? Math.round(H * 0.65);
  const lowerH = Math.max(200, H - upperH);
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const doorMat = cfg.doorMaterialId || 'raw_18';
  const arcRadius = Math.min(W, D);
  const arcLen = Math.round((Math.PI * arcRadius) / 2);

  const parts = [];

  parts.push({
    name: 'صفحه الگوی کف و سقف قوس‌دار کنج هوایی',
    count: 2,
    width: Math.round(W),
    height: Math.round(D),
    length: Math.round(D),
    thickness: t,
    materialId: carcassMat,
    role: 'carcass',
    cncFirst: true,
    skipPvc: true,
    allowRotation: false,
    features: { hasCNC: true, cncType: 'cnc_ribs', pvcEdgesCount: 0, hasMiter45: false, hasBackGroove: false, hasHingeDrill: false },
    notes: 'ایستگاه ۱ مستقیم CNC روتاری — الگوی ربع‌دایره کنج بدون نوار PVC',
  });

  parts.push({
    name: 'دنده عمودی و کلاف قوس‌دار کنج (CNC Ribs)',
    count: 3,
    length: Math.round(upperH),
    width: Math.round(Math.min(260, Math.max(120, D * 0.6))),
    thickness: t,
    materialId: carcassMat,
    role: 'carcass',
    cncFirst: true,
    skipPvc: true,
    allowRotation: true,
    features: { hasCNC: true, cncType: 'cnc_ribs', pvcEdgesCount: 0, hasMiter45: false, hasBackGroove: false, hasHingeDrill: false },
    notes: 'دنده‌های عمودی فاق‌دار برای نگهداری انحنای کنج هوایی',
  });

  parts.push({
    name: 'دیواره پشت زاویه ۹۰ درجه کنج هوایی',
    count: 2,
    length: Math.round(H),
    width: Math.round(D),
    thickness: t,
    materialId: carcassMat,
    role: 'carcass',
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
  });

  parts.push({
    name: 'درب قوس‌دار شیاردار کنج هوایی (CNC Kerf)',
    count: 1,
    length: Math.round(upperH - 4),
    width: arcLen,
    thickness: 16,
    materialId: doorMat,
    role: 'door',
    isDoor: true,
    materialType: 'raw_mdf',
    finish: cfg.finishId ? undefined : 'polyurethane',
    hasBendPress: true,
    skipPvc: true,
    edges: [],
    allowRotation: false,
    hingeSide: 'left',
    cncBoring: Boolean(cfg.cncBoring),
    holes: hingeHoles(upperH - 4, arcLen, 'left', 2).map((h) => (cfg.cncBoring ? h : { ...h, manual: true })),
    features: { hasCNC: true, cncType: 'cnc_kerf', pvcEdgesCount: 0, hasMiter45: false, hasBackGroove: false, hasHingeDrill: Boolean(cfg.cncBoring) },
    notes: `درب منحنی CNC Kerf به طول کمان ${arcLen}mm + پرس خم روی قالب`,
  });

  parts.push({
    name: 'شلف باز قوس‌دار چوب گردو با نور مخفی (Backlit Walnut)',
    count: 2,
    width: Math.round(W),
    height: Math.round(D),
    length: Math.round(D),
    thickness: t,
    materialId: 'walnut_18',
    role: 'carcass',
    cncFirst: true,
    skipPvc: true,
    hasLightLiner: true,
    liner: 'recessed',
    allowRotation: false,
    features: { hasCNC: true, cncType: 'led_groove', pvcEdgesCount: 0, hasMiter45: false, hasBackGroove: false, hasHingeDrill: false },
    grooves: [{ path: [{ x: 40, y: 0 }, { x: 40, y: W }], width: 14, depth: 8 }],
    notes: 'طبقه باز هلالی چوب گردو با شیار نور مخفی LED در زون پایین',
  });

  const ledMeters = Number(((arcLen * 2) / 1000).toFixed(2));

  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: 2 },
      { id: 'hw_under_led', qty: ledMeters },
      { id: 'hw_led_driver', qty: 1 },
      { id: 'hw_hanging_bracket', qty: 1 },
      { id: 'hw_minifix', qty: 12 },
    ],
    notes: [
      `کنج قوس‌دار هوایی: کمد منحنی بالا (${upperH}mm) + شلف باز گردو نورپردازی‌شده پایین (${lowerH}mm)`,
      `طول کمان درب خم: ${arcLen}mm با شیار CNC Kerf و پرس خم`,
    ],
    zones: [
      { type: 'curved_upper', height: upperH, arcLen },
      { type: 'open_walnut_shelves', height: lowerH, hasUnderLed: true },
    ],
  };
}

/** ۱۱. یونیت زمینی بدون دستگیره با پروفیل گولا (Gola L / C Handleless Base) */
function buildBaseGola(cfg) {
  const W = cfg.width || 800;
  const golaProfile = cfg.golaProfile === 'C' ? 'C' : 'L';
  const frontType = cfg.frontType || 'drawers';
  const drawerCount = cfg.drawerCount ?? 3;
  const shelvesCount = cfg.shelvesCount ?? 1;

  const { parts } = baseCarcass({
    ...cfg,
    frontType,
    shelvesCount: frontType === 'drawers' ? 0 : shelvesCount,
    topConstruction: 'stretchers',
  });

  // فاق‌زنی CNC جلو-بالای دیواره‌های کناری برای جاگذاری پروفیل آلومینیوم گولا
  const gables = parts.find((p) => p.name.includes('Gables'));
  if (gables) {
    gables.name = `دیواره طرفین گولاخور (فاق CNC پروفیل ${golaProfile})`;
    gables.features = {
      hasCNC: true,
      cncType: 'gola_cnc',
      pvcEdgesCount: 3,
      hasMiter45: false,
      hasBackGroove: true,
      hasHingeDrill: false,
    };
    gables.notes = `برش فاق CNC جلو-بالای دیواره برای نصب پروفیل گولا (${golaProfile}-Profile) به ابعاد ۲۶×۵۷mm`;
  }

  let runner = null;
  if (frontType === 'drawers') {
    runner = addDrawerBoxParts(parts, cfg, drawerCount, W, cfg.depth || 560, cfg.thickness || 18);
  } else if (frontType === 'combo') {
    runner = addDrawerBoxParts(parts, cfg, 1, W, cfg.depth || 560, cfg.thickness || 18);
  }

  const doors = parts.filter((p) => p.role === 'door');
  const hingeQty = doors.reduce((sum, d) => sum + (d._hingeCount || 2), 0);
  const golaMeters = Number(((W / 1000) * (golaProfile === 'C' ? 2 : 1)).toFixed(2));

  return {
    parts,
    hardware: [
      { id: 'hw_gola_profile', qty: golaMeters },
      { id: 'hw_slide', qty: frontType === 'drawers' ? drawerCount : frontType === 'combo' ? 1 : 0 },
      { id: 'hw_hinge', qty: hingeQty },
      { id: 'hw_leg', qty: W > 950 ? 6 : 4 },
      { id: 'hw_shelfpin', qty: frontType === 'drawers' ? 0 : shelvesCount * 4 },
      { id: 'hw_minifix', qty: 8 },
    ],
    notes: [
      `کابینت زمینی بدون دستگیره با پروفیل گولا (${golaProfile}) به طول ${golaMeters} متر`,
      'فاق‌زنی CNC در جلو-بالای دیواره‌های کناری بدون نیاز به دستگیره روی درب/کشو',
      ...(runner ? [runner.note] : []),
    ],
    blumReport: runner ? { runner } : null,
  };
}

/** ۱۲. هوایی ویترین فریم آلومینیوم برنز و شیشه دودی با نور داخلی (Alu-Glass Vitrine) */
function buildWallAluGlass(cfg) {
  const W = cfg.width || 800;
  const H = cfg.height || 720;
  const shelvesCount = cfg.shelvesCount ?? 2;

  const { parts } = baseCarcass({
    ...cfg,
    category: 'wall',
    topConstruction: 'full_top',
    shelvesCount,
    skipFronts: true,
  });

  // فعال‌سازی شیار نور مخفی داخل باکس ویترین
  const bottomDeck = parts.find((p) => p.name.includes('کف یونیت'));
  if (bottomDeck) {
    bottomDeck.hasLightLiner = true;
    bottomDeck.liner = 'recessed';
    bottomDeck.features = {
      hasCNC: true,
      cncType: 'led_groove',
      pvcEdgesCount: 1,
      hasMiter45: false,
      hasBackGroove: true,
      hasHingeDrill: false,
    };
  }

  const doorCount = W >= 650 ? 2 : 1;
  const gap = 2;
  const doorW = Math.round((W - gap * (doorCount + 1)) / doorCount);
  const doorH = Math.round(H - gap * 2);

  parts.push({
    name: doorCount === 2 ? 'فریم آلومینیوم برنز درب ویترین (چپ و راست)' : 'فریم آلومینیوم برنز درب ویترین',
    count: doorCount,
    length: doorH,
    width: doorW,
    thickness: 20,
    materialId: 'alum_bronze',
    materialType: 'alu_glass',
    finish: 'none',
    role: 'door',
    isDoor: true,
    isMiter45: true,
    skipPvc: true,
    edges: [],
    allowRotation: false,
    features: { hasCNC: false, pvcEdgesCount: 0, hasMiter45: true, hasBackGroove: false, hasHingeDrill: false },
    notes: 'پروفیل آلومینیوم آنودایز برنز برش ۴۵° + مونتاژ با گونیا',
  });

  parts.push({
    name: 'پنل شیشه سکوریت دودی ۴ میل داخل فریم',
    count: doorCount,
    length: Math.max(100, doorH - 16),
    width: Math.max(100, doorW - 16),
    thickness: 4,
    materialId: 'glass_smoked',
    materialType: 'alu_glass',
    finish: 'none',
    role: 'door',
    skipPvc: true,
    edges: [],
    allowRotation: false,
    features: { hasCNC: false, pvcEdgesCount: 0, hasMiter45: false, hasBackGroove: false, hasHingeDrill: false },
    notes: 'شیشه سکوریت ۴ میل دودی لب‌لول شده مخصوص فریم آلومینیومی',
  });

  const aluMeters = Number((((doorH + doorW) * 2 * doorCount) / 1000).toFixed(2));
  const glassHinges = doorCount * (doorH > 1000 ? 3 : 2);
  const ledMeters = Number((W / 1000).toFixed(2));

  return {
    parts,
    hardware: [
      { id: 'hw_alu_frame', qty: aluMeters },
      { id: 'hw_glass_hinge', qty: glassHinges },
      { id: 'hw_under_led', qty: ledMeters },
      { id: 'hw_led_driver', qty: 1 },
      { id: 'hw_hanging_bracket', qty: 1 },
      { id: 'hw_shelfpin', qty: shelvesCount * 4 },
    ],
    notes: [
      `ویترین فریم آلومینیومی برنز با شیشه سکوریت دودی (${doorCount} لنگه درب)`,
      `طول پروفیل آلومینیوم مورد نیاز: ${aluMeters} متر + ${glassHinges} عدد لولای مخصوص فریم آلومینیوم`,
      `نورپردازی داخلی/زیرکابینتی: ${ledMeters} متر لاینر LED`,
    ],
  };
}

/* ────────────── ۱۵ سازنده مهندسی پارامتریک میز، TV، کنسول، روشویی، جاکفشی، پذیرش، کمد ریلی و جزیره L ────────────── */

function makeZeroEdgeFiberBack(name, lengthMm, widthMm, backThickness = 4) {
  return {
    name,
    count: 1,
    length: Math.max(80, Math.round(lengthMm)),
    width: Math.max(80, Math.round(widthMm)),
    thickness: backThickness,
    materialId: 'fiber_4',
    edges: [],
    holes: [],
    grooves: [],
    isCnc: false,
    skipPvc: true,
    allowRotation: true,
    role: 'back_panel',
  };
}

function makeFlutedGrooves(spanW, spanH, step = 28) {
  const grooves = [];
  const count = Math.max(3, Math.min(24, Math.floor((spanW - 40) / step)));
  const startX = Math.round((spanW - (count - 1) * step) / 2);
  for (let i = 0; i < count; i++) {
    const x = startX + i * step;
    grooves.push({
      id: `flute_${i + 1}`,
      label: 'شیار کرکره‌ای CNC',
      type: 'GROOVE',
      face: 'FRONT',
      path: [{ x, y: 12 }, { x, y: Math.max(30, Math.round(spanH - 12)) }],
      width: 10,
      depth: 6,
    });
  }
  return grooves;
}

/** ۱. میز کار و تحریر کشودار با سوراخ عبور کابل ۶۰ میل CNC */
function buildDeskOffice(cfg) {
  const W = Math.max(1000, cfg.width || 1400);
  const H = Math.max(680, cfg.height || 750);
  const D = Math.max(550, cfg.depth || 650);
  const t = cfg.thickness || 18;
  const topT = cfg.topThickness || 36;
  const legH = Math.max(500, H - topT);
  const pedW = Math.min(460, Math.max(360, Math.round(W * 0.3)));
  const pedD = Math.max(460, D - 40);
  const drawerCount = cfg.drawerCount ?? 3;
  const doorMat = cfg.doorMaterialId || 'oak_18';
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const topPriority = cfg.topPriority || 'between_sides';
  const bottomPriority = cfg.bottomPriority || 'between_sides';
  const pedInnerW = Math.max(180, pedW - 2 * t);
  const pedSideH = Math.max(300, legH - (topPriority === 'over_sides' ? t : 0) - (bottomPriority === 'under_sides' ? t : 0));
  const pedDeckW = bottomPriority === 'under_sides' ? pedW : pedInnerW;
  const pedTopW = topPriority === 'over_sides' ? pedW : pedInnerW;
  const kneeW = Math.max(550, W - pedW - t);
  const parts = [];

  // صفحه رویه دوبل ۳۶ میل با سوراخ عبور کابل Ø60mm CNC
  parts.push({
    name: `صفحه رویه میز کار (${topT} میل دوبل + سوراخ کابل CNC)`,
    count: 1,
    length: Math.round(W),
    width: Math.round(D),
    thickness: topT,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    allowRotation: false,
    role: 'countertop',
    isCnc: true,
    cncBoring: true,
    holes: [
      { id: 'cable_grommet_1', x: Math.round(W * 0.22), y: Math.round(D - 85), d: 60, depth: 'عبور', fromSide: 'F' },
    ],
    cncReasons: ['سوراخ عبور کابل ۶۰ میل'],
    notes: 'صفحه دوبل مقاوم + سوراخ CNC قطر ۶۰ میلی‌متر برای داکت کابل',
  });

  // پایه صفحه‌ای آزاد سمت چپ
  parts.push({
    name: 'پایه صفحه‌ای چپ میز کار',
    count: 1,
    length: Math.round(legH),
    width: Math.round(D - 20),
    thickness: t,
    materialId: doorMat,
    edges: bandFront('PVC ۲میل', ['T', 'B', 'L']),
    pvc2mm: true,
    allowRotation: false,
    role: 'carcass',
  });

  // پیشانی میز (Modesty Panel) + قید تقویتی زیر صفحه
  parts.push({
    name: 'پیشانی میز (Modesty Panel)',
    count: 1,
    length: Math.round(kneeW),
    width: Math.round(legH * 0.56),
    thickness: t,
    materialId: doorMat,
    edges: bandFront('PVC ۱میل', ['T', 'B']),
    allowRotation: false,
    role: 'carcass',
  });
  parts.push({
    name: 'قید تقویتی زیر صفحه میز',
    count: 1,
    length: Math.round(kneeW),
    width: 100,
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });

  // بدنه فایل کشودار بغل (پدال ۳ کشو با رعایت اولویت Polyboard)
  parts.push({
    name: 'دیواره طرفین فایل کشودار میز',
    count: 2,
    length: Math.round(pedSideH),
    width: Math.round(pedD),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T', 'B', 'L']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'کف و سقف فایل کشودار میز',
    count: 2,
    length: Math.round(pedD),
    width: Math.round(Math.max(pedDeckW, pedTopW)),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push(makeZeroEdgeFiberBack('فیبر پشت فایل کشودار (۴ میل)', pedSideH - 4, pedInnerW + 10, cfg.backThickness || 4));

  const drawerFronts = buildFronts(cfg, pedW, legH, 'drawers');
  parts.push(...drawerFronts);
  const runner = addDrawerBoxParts(parts, cfg, drawerCount, pedW, pedD, t);

  return {
    parts,
    hardware: [
      { id: 'hw_slide', qty: drawerCount },
      { id: 'hw_handle', qty: drawerFronts.length },
      { id: 'hw_cable_grommet', qty: 1 },
      { id: 'hw_leg', qty: 4 },
      { id: 'hw_minifix', qty: 18 },
    ],
    notes: [
      `میز کار ${W}×${H}×${D}mm با صفحه دوبل ${topT}mm و فضای پای آزاد ${Math.round(kneeW)}mm`,
      'سوراخ عبور کابل Ø60mm CNC روی صفحه رویه',
      runner.note,
    ],
  };
}

/** ۲. میز مدیریت لاکچری با برش پریز رومیزی CNC، ال جانبی کشودار و پیشانی کرکره‌ای */
function buildDeskExecutive(cfg) {
  const W = Math.max(1600, cfg.width || 2000);
  const H = Math.max(720, cfg.height || 760);
  const D = Math.max(750, cfg.depth || 850);
  const t = cfg.thickness || 18;
  const topT = 36;
  const legH = Math.max(580, H - topT);
  const returnW = cfg.returnWidth || Math.min(1400, Math.round(W * 0.62));
  const returnD = 480;
  const returnH = Math.max(580, H - 80);
  const drawerCount = cfg.drawerCount ?? 3;
  const doorMat = cfg.doorMaterialId || 'walnut_18';
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const topPriority = cfg.topPriority || 'between_sides';
  const bottomPriority = cfg.bottomPriority || 'between_sides';
  const parts = [];

  // صفحه رویه ۳۶ میل با برش CNC پریز رومیزی پاپ‌آپ + سوراخ کابل
  const pbX = Math.round(W / 2 - 132);
  const pbY = Math.round(D - 220);
  parts.push({
    name: 'صفحه رویه میز مدیریت ۳۶ میل (برش پریز رومیزی CNC)',
    count: 1,
    length: Math.round(W),
    width: Math.round(D),
    thickness: topT,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    allowRotation: false,
    role: 'countertop',
    isCnc: true,
    cncBoring: true,
    cutouts: [{ id: 'popup_power_box', label: 'برش پریز رومیزی CNC', width: 265, height: 118, depth: 'عبور' }],
    grooves: [
      {
        id: 'popup_power_box_cut',
        label: 'برش پریز رومیزی CNC',
        type: 'POCKET',
        face: 'FRONT',
        closed: true,
        path: [
          { x: pbX, y: pbY },
          { x: pbX + 265, y: pbY },
          { x: pbX + 265, y: pbY + 118 },
          { x: pbX, y: pbY + 118 },
        ],
        width: 8,
        depth: topT,
      },
    ],
    holes: [{ id: 'exec_cable_60', x: Math.round(W - 180), y: Math.round(D - 110), d: 60, depth: 'عبور', fromSide: 'F' }],
    cncReasons: ['برش پریز رومیزی CNC', 'سوراخ عبور کابل ۶۰ میل'],
    notes: 'برش CNC جای پریز رومیزی ۲۶۵×۱۱۸mm + داکت کابل ۶۰mm',
  });

  // پایه صفحه‌ای دوبل ۳۶ میل آبشاری
  parts.push({
    name: 'پایه صفحه‌ای دوبل ۳۶ میل میز مدیریت (فارسی‌بر ۴۵°)',
    count: 1,
    length: Math.round(legH),
    width: Math.round(D),
    thickness: topT,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    isMiter45: true,
    isCnc: true,
    allowRotation: false,
    role: 'carcass',
    notes: 'اتصال فارسی‌بر ۴۵ درجه با صفحه رویه',
  });

  // پیشانی کرکره‌ای (Fluted Front Modesty Panel)
  const modW = Math.max(900, W - 460);
  const modH = Math.round(legH * 0.72);
  parts.push({
    name: 'پیشانی کرکره‌ای میز مدیریت (CNC Fluted)',
    count: 1,
    length: Math.round(modW),
    width: modH,
    thickness: t,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    style: 'fluted',
    styleId: 'fluted',
    isCnc: true,
    grooves: makeFlutedGrooves(modW, modH, 32),
    cncReasons: ['شیار کرکره‌ای پیشانی میز مدیریت'],
    allowRotation: false,
    role: 'carcass',
  });

  // ال جانبی مدیریت (فایل ۳ کشو + ۲ درب کمدی با رعایت Polyboard)
  const retInnerW = Math.max(600, returnW - 2 * t);
  const retSideH = Math.max(320, returnH - 80 - (topPriority === 'over_sides' ? t : 0) - (bottomPriority === 'under_sides' ? t : 0));
  parts.push({
    name: 'صفحه رویه ال جانبی مدیریت (۳۶ میل)',
    count: 1,
    length: Math.round(returnW),
    width: returnD,
    thickness: topT,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    allowRotation: false,
    role: 'countertop',
  });
  parts.push({
    name: 'دیواره طرفین و جداکننده ال جانبی مدیریت',
    count: 3,
    length: Math.round(retSideH),
    width: returnD - 20,
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T', 'B', 'L']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'کف ال جانبی مدیریت',
    count: 1,
    length: returnD - 20,
    width: bottomPriority === 'under_sides' ? Math.round(returnW) : Math.round(retInnerW),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push(makeZeroEdgeFiberBack('فیبر پشت ال جانبی مدیریت (۴ میل)', retSideH - 4, retInnerW + 10, cfg.backThickness || 4));

  const pedBayW = Math.round(returnW * 0.4);
  const cabBayW = Math.max(400, returnW - pedBayW);
  const drawerFronts = buildFronts(cfg, pedBayW, retSideH, 'drawers');
  const doorFronts = buildFronts(cfg, cabBayW, retSideH, 'door_double');
  parts.push(...drawerFronts, ...doorFronts);
  addDrawerBoxParts(parts, cfg, drawerCount, pedBayW, returnD - 20, t);

  const hingeQty = doorFronts.reduce((s, p) => s + (p._hingeCount || 2), 0);

  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: hingeQty },
      { id: 'hw_slide', qty: drawerCount },
      { id: 'hw_handle', qty: drawerFronts.length + doorFronts.length },
      { id: 'hw_power_box', qty: 1 },
      { id: 'hw_cable_grommet', qty: 1 },
      { id: 'hw_leg', qty: 6 },
      { id: 'hw_minifix', qty: 28 },
    ],
    notes: [
      `میز مدیریت ${W}×${H}×${D}mm همراه با ال جانبی ${returnW}×${returnD}mm`,
      'برش CNC پریز رومیزی پاپ‌آپ + پیشانی کرکره‌ای CNC + پایه فارسی‌بر ۴۵°',
    ],
  };
}

/** ۳. میز کار کنج ال-شکل (L-Shaped Workstation) با ۲ سوراخ عبور کابل ۶۰ میل */
function buildDeskLShaped(cfg) {
  const W = Math.max(1400, cfg.width || 1600);
  const H = Math.max(680, cfg.height || 750);
  const D = Math.max(1200, cfg.depth || 1400);
  const mainD = 650;
  const wingD = 550;
  const wingLen = Math.max(550, D - mainD);
  const t = cfg.thickness || 18;
  const topT = 36;
  const legH = Math.max(520, H - topT);
  const pedW = 420;
  const drawerCount = cfg.drawerCount ?? 3;
  const doorMat = cfg.doorMaterialId || 'oak_18';
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const parts = [];

  // صفحه اصلی میز ال + سوراخ کابل ۱
  parts.push({
    name: 'صفحه اصلی میز کار ال-شکل (۳۶ میل + عبور کابل CNC)',
    count: 1,
    length: Math.round(W),
    width: mainD,
    thickness: topT,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    allowRotation: false,
    role: 'countertop',
    isCnc: true,
    cncBoring: true,
    holes: [{ id: 'l_desk_grommet_1', x: Math.round(W * 0.35), y: mainD - 80, d: 60, depth: 'عبور', fromSide: 'F' }],
    cncReasons: ['سوراخ عبور کابل ۶۰ میل (صفحه اصلی)'],
  });

  // صفحه بال کناری میز ال + سوراخ کابل ۲
  parts.push({
    name: 'صفحه بال کناری میز ال-شکل (۳۶ میل + عبور کابل CNC)',
    count: 1,
    length: Math.round(wingLen),
    width: wingD,
    thickness: topT,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    allowRotation: false,
    role: 'countertop',
    isCnc: true,
    cncBoring: true,
    holes: [{ id: 'l_desk_grommet_2', x: Math.round(wingLen * 0.5), y: wingD - 80, d: 60, depth: 'عبور', fromSide: 'F' }],
    cncReasons: ['سوراخ عبور کابل ۶۰ میل (بال کناری)'],
  });

  // پایه‌های صفحه‌ای کنج و بیرونی + پیشانی
  parts.push({
    name: 'پایه صفحه‌ای کنج و بیرونی میز ال',
    count: 3,
    length: Math.round(legH),
    width: mainD - 30,
    thickness: t,
    materialId: doorMat,
    edges: bandFront('PVC ۲میل', ['T', 'B', 'L']),
    allowRotation: false,
    role: 'carcass',
  });
  parts.push({
    name: 'پیشانی میز کار ال-شکل',
    count: 1,
    length: Math.round(Math.max(600, W - pedW - 2 * t)),
    width: Math.round(legH * 0.55),
    thickness: t,
    materialId: doorMat,
    edges: bandFront('PVC ۱میل', ['T', 'B']),
    allowRotation: false,
    role: 'carcass',
  });

  // فایل ۳ کشو در انتهای بال کناری
  const pedInnerW = pedW - 2 * t;
  parts.push({
    name: 'دیواره طرفین فایل کشودار میز ال',
    count: 2,
    length: Math.round(legH),
    width: wingD - 40,
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T', 'B', 'L']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'کف و سقف فایل کشودار میز ال',
    count: 2,
    length: wingD - 40,
    width: Math.round(pedInnerW),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push(makeZeroEdgeFiberBack('فیبر پشت فایل کشودار میز ال (۴ میل)', legH - 4, pedInnerW + 10, cfg.backThickness || 4));

  const drawerFronts = buildFronts(cfg, pedW, legH, 'drawers');
  parts.push(...drawerFronts);
  addDrawerBoxParts(parts, cfg, drawerCount, pedW, wingD - 40, t);

  return {
    parts,
    hardware: [
      { id: 'hw_slide', qty: drawerCount },
      { id: 'hw_handle', qty: drawerFronts.length },
      { id: 'hw_cable_grommet', qty: 2 },
      { id: 'hw_leg', qty: 6 },
      { id: 'hw_minifix', qty: 24 },
    ],
    notes: [
      `میز کار کنج ال-شکل ${W}×${D}mm (صفحه اصلی عمق ${mainD}mm + بال کناری ${wingLen}×${wingD}mm)`,
      'دارای ۲ عدد سوراخ عبور کابل ۶۰ میل CNC + فایل ۳ کشو',
    ],
  };
}

/** ۴. میز ناهارخوری صفحه دوبل ۳۶ میل (با ابزار لبه CNC یا پایه آبشاری ۴۵°) */
function buildTableDining(cfg) {
  const W = Math.max(1200, cfg.width || 1800);
  const H = Math.max(700, cfg.height || 750);
  const D = Math.max(800, cfg.depth || 950);
  const t = cfg.thickness || 18;
  const topT = 36;
  const legH = Math.max(550, H - topT);
  const isWaterfall = Boolean(cfg.hasWaterfallSides);
  const doorMat = cfg.doorMaterialId || 'oak_18';
  const parts = [];

  // صفحه اصلی ۳۶ میل با ابزار پخ لبه CNC (یا فارسی‌بر ۴۵°)
  parts.push({
    name: isWaterfall ? 'صفحه رویه میز ناهارخوری ۳۶ میل (آبشاری ۴۵°)' : 'صفحه رویه میز ناهارخوری ۳۶ میل (پخ لبه CNC)',
    count: 1,
    length: Math.round(W),
    width: Math.round(D),
    thickness: topT,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    isMiter45: isWaterfall,
    isCnc: true,
    grooves: [
      {
        id: 'dining_bevel_edge',
        label: isWaterfall ? 'فارسی‌بر ۴۵° لبه آبشاری' : 'پخ و ابزار لبه CNC میز ناهارخوری',
        type: 'PROFILE',
        face: 'FRONT',
        closed: true,
        path: [
          { x: 10, y: 10 },
          { x: Math.round(W - 10), y: 10 },
          { x: Math.round(W - 10), y: Math.round(D - 10) },
          { x: 10, y: Math.round(D - 10) },
        ],
        width: 12,
        depth: 8,
      },
    ],
    cncReasons: [isWaterfall ? 'فارسی‌بر ۴۵ درجه آبشاری' : 'ابزار پخ لبه CNC'],
    allowRotation: false,
    role: 'countertop',
  });

  // کلاف تقویتی زیر صفحه (قیدهای طولی و عرضی)
  parts.push({
    name: 'کلاف طولی زیر صفحه میز ناهارخوری',
    count: 2,
    length: Math.round(W - 220),
    width: 90,
    thickness: t,
    materialId: doorMat,
    edges: bandFront('PVC ۱میل', ['T', 'B']),
    allowRotation: false,
    role: 'carcass',
  });
  parts.push({
    name: 'کلاف عرضی زیر صفحه میز ناهارخوری',
    count: 2,
    length: Math.round(D - 220),
    width: 90,
    thickness: t,
    materialId: doorMat,
    edges: bandFront('PVC ۱میل', ['T', 'B']),
    allowRotation: false,
    role: 'carcass',
  });

  // پایه‌های میز (۴ پایه باکس یا ۲ پایه صفحه‌ای آبشاری)
  if (isWaterfall) {
    parts.push({
      name: 'پایه صفحه‌ای آبشاری میز ناهارخوری (۳۶ میل فارسی‌بر)',
      count: 2,
      length: Math.round(legH),
      width: Math.round(D),
      thickness: topT,
      materialId: doorMat,
      edges: bandAll('PVC ۲میل'),
      isMiter45: true,
      isCnc: true,
      allowRotation: false,
      role: 'carcass',
    });
  } else {
    parts.push({
      name: 'پایه باکس میز ناهارخوری (۸۰×۸۰mm)',
      count: 4,
      length: Math.round(legH),
      width: 80,
      thickness: 36,
      materialId: doorMat,
      edges: bandAll('PVC ۲میل'),
      pvc2mm: true,
      allowRotation: false,
      role: 'carcass',
    });
  }

  return {
    parts,
    hardware: [
      { id: 'hw_table_bracket', qty: 4 },
      { id: 'hw_leg', qty: 4 },
      { id: 'hw_minifix', qty: 16 },
    ],
    notes: [
      `میز ناهارخوری ${Math.round(W / 10)}×${Math.round(D / 10)}cm (${W >= 2200 ? '۸ تا ۱۰ نفره' : W >= 1800 ? '۶ تا ۸ نفره' : '۴ تا ۶ نفره'})`,
      isWaterfall ? 'طراحی آبشاری فارسی‌بر ۴۵ درجه' : '۴ پایه مستحکم + کلاف زیر صفحه',
    ],
  };
}

/** ۵. میز کنفرانس و جلسه با باکس برق و شبکه مرکزی CNC */
function buildTableMeeting(cfg) {
  const W = Math.max(2000, cfg.width || 2800);
  const H = Math.max(720, cfg.height || 750);
  const D = Math.max(1000, cfg.depth || 1150);
  const t = cfg.thickness || 18;
  const topT = 36;
  const legH = Math.max(580, H - topT);
  const doorMat = cfg.doorMaterialId || 'walnut_18';
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const splitTop = W > 2400;
  const slabLen = splitTop ? Math.round(W / 2) : Math.round(W);
  const parts = [];

  // صفحه کنفرانس ۳۶ میل با برش مرکزی باکس برق و شبکه CNC
  const trayX = Math.round(slabLen / 2 - 210);
  const trayY = Math.round(D / 2 - 70);
  parts.push({
    name: splitTop ? 'صفحه رویه میز کنفرانس (دوتکه ۳۶ میل + باکس برق CNC)' : 'صفحه رویه میز کنفرانس ۳۶ میل (باکس برق CNC)',
    count: splitTop ? 2 : 1,
    length: slabLen,
    width: Math.round(D),
    thickness: topT,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    allowRotation: false,
    role: 'countertop',
    isCnc: true,
    cncBoring: true,
    cutouts: [{ id: 'meeting_power_tray', label: 'برش باکس برق و شبکه وسط میز جلسه CNC', width: 420, height: 140, depth: 'عبور' }],
    grooves: [
      {
        id: 'meeting_power_cut',
        label: 'برش باکس برق و شبکه وسط میز جلسه CNC',
        type: 'POCKET',
        face: 'FRONT',
        closed: true,
        path: [
          { x: Math.max(40, trayX), y: Math.max(40, trayY) },
          { x: Math.max(40, trayX) + 420, y: Math.max(40, trayY) },
          { x: Math.max(40, trayX) + 420, y: Math.max(40, trayY) + 140 },
          { x: Math.max(40, trayX), y: Math.max(40, trayY) + 140 },
        ],
        width: 8,
        depth: topT,
      },
    ],
    cncReasons: ['برش باکس برق و شبکه وسط میز جلسه CNC'],
  });

  // دو پایه باکس دوبل (Dual Box Pedestal Legs) با عبور سیم داخلی
  parts.push({
    name: 'پنل طرفین پایه باکس میز جلسه',
    count: 4,
    length: Math.round(legH),
    width: Math.round(D - 280),
    thickness: t,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    allowRotation: false,
    role: 'carcass',
  });
  parts.push({
    name: 'دریچه دسترسی کابل پایه باکس میز جلسه',
    count: 4,
    length: Math.round(legH - 36),
    width: 240,
    thickness: t,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    allowRotation: false,
    role: 'carcass',
  });

  // تیرک تقویتی مرکزی + سینی مدیریت کابل زیر صفحه
  parts.push({
    name: 'تیرک تقویتی مرکزی زیر میز جلسه',
    count: 2,
    length: Math.round(Math.max(800, W - 620)),
    width: 180,
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T', 'B']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'سینی مدیریت کابل زیر میز جلسه',
    count: 1,
    length: Math.round(Math.max(800, W - 700)),
    width: 220,
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T', 'B']),
    allowRotation: true,
    role: 'carcass',
  });

  return {
    parts,
    hardware: [
      { id: 'hw_power_box', qty: splitTop ? 2 : 1 },
      { id: 'hw_table_bracket', qty: 8 },
      { id: 'hw_leg', qty: 8 },
      { id: 'hw_minifix', qty: 24 },
    ],
    notes: [
      `میز کنفرانس ${W}×${D}mm مناسب ${Math.max(6, Math.round(W / 320))} نفر`,
      'مجهز به برش مرکزی باکس برق/شبکه CNC و پایه‌های باکس عبور کابل',
    ],
  };
}

/** ۶. میز بار و کافه پایه آبشاری + قید زیرپایی (Bar / Cafe Table) */
function buildTableBar(cfg) {
  const W = Math.max(1000, cfg.width || 1500);
  const H = Math.max(950, cfg.height || 1050);
  const D = Math.max(500, cfg.depth || 650);
  const t = cfg.thickness || 18;
  const topT = 36;
  const legH = Math.max(700, H - topT);
  const doorMat = cfg.doorMaterialId || 'oak_18';
  const parts = [];

  parts.push({
    name: 'صفحه رویه میز بار ۳۶ میل (اوورهنگ صندلی + فارسی‌بر ۴۵°)',
    count: 1,
    length: Math.round(W),
    width: Math.round(D),
    thickness: topT,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    isMiter45: true,
    isCnc: true,
    cncReasons: ['فارسی‌بر ۴۵ درجه اتصال آبشاری میز بار'],
    allowRotation: false,
    role: 'countertop',
  });

  parts.push({
    name: 'پایه صفحه‌ای آبشاری طرفین میز بار (۳۶ میل فارسی‌بر)',
    count: 2,
    length: Math.round(legH),
    width: Math.round(D),
    thickness: topT,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    isMiter45: true,
    isCnc: true,
    cncReasons: ['فارسی‌بر ۴۵ درجه پایه آبشاری'],
    allowRotation: false,
    role: 'carcass',
  });

  parts.push({
    name: 'قید تقویتی زیر صفحه میز بار',
    count: 1,
    length: Math.round(W - 2 * topT),
    width: 120,
    thickness: t,
    materialId: doorMat,
    edges: bandFront('PVC ۱میل', ['T', 'B']),
    allowRotation: false,
    role: 'carcass',
  });

  parts.push({
    name: 'قید زیرپایی پایینی میز بار (ارتفاع ۳۰۰mm)',
    count: 1,
    length: Math.round(W - 2 * topT),
    width: 90,
    thickness: 32,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    allowRotation: false,
    role: 'carcass',
  });

  return {
    parts,
    hardware: [
      { id: 'hw_footrest_rail', qty: 1 },
      { id: 'hw_table_bracket', qty: 4 },
      { id: 'hw_leg', qty: 4 },
      { id: 'hw_minifix', qty: 16 },
    ],
    notes: [
      `میز بار مرتفع ${W}×${H}×${D}mm با اتصال آبشاری فارسی‌بر ۴۵° و لوله زیرپایی استیل`,
    ],
  };
}

/** ۷. میز جلو مبلی مدرن با طبقه باز و ۲ کشو مخفی پوش‌اپن (Coffee Table) */
function buildTableCoffee(cfg) {
  const W = Math.max(800, cfg.width || 1100);
  const H = Math.max(340, cfg.height || 420);
  const D = Math.max(500, cfg.depth || 650);
  const t = cfg.thickness || 18;
  const topT = 32;
  const legClear = cfg.baseMode === 'full_floor' ? 0 : 120;
  const boxH = Math.max(180, H - legClear);
  const innerW = Math.max(300, W - 2 * t);
  const doorMat = cfg.doorMaterialId || 'walnut_18';
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const parts = [];

  parts.push({
    name: 'صفحه رویه میز جلو مبلی ۳۲ میل (فارسی‌بر ۴۵°)',
    count: 1,
    length: Math.round(W),
    width: Math.round(D),
    thickness: topT,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    isMiter45: true,
    isCnc: true,
    cncReasons: ['فارسی‌بر ۴۵ درجه کناره‌های میز جلو مبلی'],
    allowRotation: false,
    role: 'countertop',
  });

  parts.push({
    name: 'دیواره کناری فارسی‌بر میز جلو مبلی',
    count: 2,
    length: Math.round(boxH),
    width: Math.round(D),
    thickness: t,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    isMiter45: true,
    isCnc: true,
    allowRotation: false,
    role: 'carcass',
  });

  parts.push({
    name: 'کف و طبقه باز پایینی میز جلو مبلی',
    count: 1,
    length: Math.round(D - 20),
    width: Math.round(innerW),
    thickness: t,
    materialId: doorMat,
    edges: bandFront('PVC ۲میل', ['T', 'B']),
    allowRotation: false,
    role: 'carcass',
  });

  parts.push({
    name: 'جداکننده میانی کشوهای میز جلو مبلی',
    count: 1,
    length: Math.round(boxH - topT - t),
    width: Math.round(D - 30),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });

  // ۲ کشو مخفی پوش‌اپن (نمای جلو با محاسبه اورلی Polyboard)
  const drawerFronts = buildFronts({ ...cfg, drawerCount: 1 }, Math.round(W / 2), Math.max(120, boxH - topT), 'drawers');
  const pairFronts = [
    { ...drawerFronts[0], name: 'نمای کشو مخفی چپ (پوش‌اپن)' },
    { ...drawerFronts[0], name: 'نمای کشو مخفی راست (پوش‌اپن)' },
  ];
  parts.push(...pairFronts);
  addDrawerBoxParts(parts, cfg, 2, Math.round(W / 2), Math.round(D * 0.72), t);

  return {
    parts,
    hardware: [
      { id: 'hw_slide', qty: 2 },
      { id: 'hw_push', qty: 2 },
      { id: 'hw_exposed_leg', qty: legClear > 0 ? 4 : 0 },
      { id: 'hw_minifix', qty: 12 },
    ],
    notes: [
      `میز جلو مبلی ${W}×${H}×${D}mm با ۲ کشو مخفی مگنتی (TIP-ON) و کناره‌های فارسی‌بر ۴۵°`,
    ],
  };
}

/** ۸. میز تلویزیون مدرن (TV Console) با بخش گیرنده باز و برش عبور کابل CNC */
function buildTvConsole(cfg) {
  const W = Math.max(1200, cfg.width || 1800);
  const H = Math.max(320, cfg.height || 440);
  const D = Math.max(350, cfg.depth || 420);
  const t = cfg.thickness || 18;
  const drawerCount = Math.min(4, Math.max(2, cfg.drawerCount ?? 3));
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const doorMat = cfg.doorMaterialId || 'walnut_18';

  const { parts, carcassH } = baseCarcass({
    ...cfg,
    width: W,
    height: H,
    depth: D,
    plinthHeight: cfg.baseMode === 'floating' || cfg.baseMode === 'full_floor' ? 0 : (cfg.plinthHeight ?? 100),
    topConstruction: 'full_top',
    shelvesCount: 1,
    hasPartition: false,
    skipFronts: true,
  });

  // افزودن سوراخ CNC عبور کابل روی سقف میز TV
  const topDeck = parts.find((p) => p.name?.includes('سقف'));
  if (topDeck) {
    topDeck.materialId = doorMat;
    topDeck.edges = bandAll('PVC ۲میل');
    topDeck.isCnc = true;
    topDeck.cncBoring = true;
    topDeck.holes = [
      ...(topDeck.holes || []),
      { id: 'tv_cable_1', x: Math.round(topDeck.width * 0.5), y: Math.round(D - 55), d: 60, depth: 'عبور', fromSide: 'F' },
    ];
    topDeck.cncReasons = ['برش عبور کابل پشت میز TV CNC'];
  }

  // دو دیواره جداکننده برای ایجاد بخش باز دستگاه گیرنده در وسط
  parts.push({
    name: 'دیواره جداکننده بخش‌های میز TV',
    count: 2,
    length: Math.round(Math.max(140, carcassH - 2 * t)),
    width: Math.round(D - 30),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });

  // نماهای کشو/درب داشبردی با محاسبه دقیق Polyboard
  const bayW = Math.round(W / drawerCount);
  const fronts = [];
  for (let i = 0; i < drawerCount; i++) {
    const f = buildFronts({ ...cfg, drawerCount: 1 }, bayW, carcassH, 'drawers')[0];
    fronts.push({ ...f, name: `نمای کشو / درب داشبردی ${i + 1} میز TV` });
  }
  parts.push(...fronts);
  addDrawerBoxParts(parts, cfg, drawerCount, bayW, D - 20, t);

  const isFloating = cfg.baseMode === 'floating';
  return {
    parts,
    hardware: [
      { id: 'hw_slide', qty: drawerCount },
      { id: 'hw_push', qty: drawerCount },
      { id: 'hw_cable_grommet', qty: 2 },
      ...(isFloating ? [{ id: 'hw_hanging_bracket', qty: 2 }] : [{ id: 'hw_leg', qty: W > 1600 ? 6 : 4 }]),
      { id: 'hw_minifix', qty: 16 },
    ],
    notes: [
      `میز تلویزیون ${W}×${H}×${D}mm با ${drawerCount} بخش کشو/درب و فضای گیرنده`,
      'دارای برش عبور کابل Ø60mm CNC و فیبر پشت بدون نوار',
    ],
  };
}

/** ۹. تی‌وی‌وال کامل (کنسول پایین + دیوارپوش کرکره‌ای/سنگ + لاینر LED عمودی + باکس معلق بالا) */
function buildTvWall(cfg) {
  const W = Math.max(2000, cfg.width || 2800);
  const H = Math.max(2100, cfg.height || 2400);
  const D = Math.max(360, cfg.depth || 420);
  const t = cfg.thickness || 18;
  const consoleH = 420;
  const upperBoxH = 380;
  const upperBoxD = 320;
  const doorMat = cfg.doorMaterialId || 'walnut_18';
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const parts = [];

  // زون ۱: کنسول پایین (۳ کشو پوش‌اپن)
  const lower = buildTvConsole({
    ...cfg,
    width: Math.round(W * 0.85),
    height: consoleH,
    depth: D,
    drawerCount: 3,
    baseMode: 'floating',
  });
  parts.push(...lower.parts);

  // زون ۲: دیوارپوش پشت TV (اسلب مرکزی + ۲ پنل کرکره‌ای CNC با شیار لاینر LED عمودی)
  const centerPanelW = Math.round(W * 0.56);
  const sideFlutedW = Math.max(260, Math.round((W - centerPanelW) / 2));
  parts.push({
    name: 'پنل دیوارپوش مرکزی پشت TV (طرح سنگ / چوب + شیار LED)',
    count: 1,
    length: Math.round(H),
    width: centerPanelW,
    thickness: t,
    materialId: cfg.countertopMaterialId || doorMat,
    edges: bandFront('PVC ۲میل', ['L', 'R']),
    hasLightLiner: true,
    liner: 'recessed',
    isCnc: true,
    grooves: [
      { id: 'tvwall_led_l', label: 'شیار لاینر نوری LED چپ', type: 'GROOVE', face: 'FRONT', path: [{ x: 25, y: 0 }, { x: 25, y: H }], width: 14, depth: 8 },
      { id: 'tvwall_led_r', label: 'شیار لاینر نوری LED راست', type: 'GROOVE', face: 'FRONT', path: [{ x: centerPanelW - 25, y: 0 }, { x: centerPanelW - 25, y: H }], width: 14, depth: 8 },
    ],
    cncReasons: ['شیار لاینر نوری LED عمودی تی‌وی‌وال'],
    allowRotation: false,
    role: 'carcass',
  });
  parts.push({
    name: 'پنل کرکره‌ای / ترمووال طرفین تی‌وی‌وال (CNC)',
    count: 2,
    length: Math.round(H),
    width: sideFlutedW,
    thickness: t,
    materialId: doorMat,
    edges: bandFront('PVC ۲میل', ['L', 'R']),
    style: 'fluted',
    styleId: 'fluted',
    isCnc: true,
    grooves: makeFlutedGrooves(sideFlutedW, H, 28),
    cncReasons: ['شیار کرکره‌ای ترمووال CNC'],
    allowRotation: false,
    role: 'carcass',
  });

  // زون ۳: باکس معلق نمایشی بالا
  const upperW = Math.round(W * 0.55);
  const upperInnerW = Math.max(300, upperW - 2 * t);
  parts.push({
    name: 'کف و سقف باکس معلق بالای تی‌وی‌وال',
    count: 2,
    length: upperBoxD,
    width: upperInnerW,
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'دیواره طرفین باکس معلق بالای تی‌وی‌وال',
    count: 2,
    length: upperBoxH,
    width: upperBoxD,
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T', 'B', 'L']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push(makeZeroEdgeFiberBack('فیبر پشت باکس بالای تی‌وی‌وال (۴ میل)', upperBoxH - 4, upperInnerW + 8, cfg.backThickness || 4));
  const upperFronts = buildFronts(cfg, upperW, upperBoxH, 'door_double');
  parts.push(...upperFronts);

  const ledMeters = Number(((H * 2) / 1000).toFixed(2));
  return {
    parts,
    hardware: [
      { id: 'hw_slide', qty: 3 },
      { id: 'hw_hinge', qty: upperFronts.reduce((s, p) => s + (p._hingeCount || 2), 0) },
      { id: 'hw_push', qty: 5 },
      { id: 'hw_led_liner', qty: ledMeters },
      { id: 'hw_led_driver', qty: 1 },
      { id: 'hw_hanging_bracket', qty: 3 },
      { id: 'hw_cable_grommet', qty: 2 },
      { id: 'hw_minifix', qty: 24 },
    ],
    notes: [
      `سیستم کامل تی‌وی‌وال ${W}×${H}mm شامل کنسول معلق، پنل ترمووال CNC و باکس بالا`,
      `نورپردازی عمودی: ${ledMeters} متر لاینر نوری LED + ترانس ۱۲ ولت`,
    ],
    zones: [
      { type: 'lower', height: consoleH },
      { type: 'backdrop', height: H - consoleH - upperBoxH },
      { type: 'upper', height: upperBoxH },
    ],
  };
}

/** ۱۰. کنسول و میز آرایش با کشوی جداکننده‌دار + پنل آینه نوری LED */
function buildConsoleVanity(cfg) {
  const W = Math.max(900, cfg.width || 1200);
  const H = Math.max(750, cfg.height || 820);
  const D = Math.max(380, cfg.depth || 450);
  const t = cfg.thickness || 18;
  const boxH = 190;
  const innerW = Math.max(300, W - 2 * t);
  const drawerCount = Math.min(3, Math.max(2, cfg.drawerCount ?? 2));
  const doorMat = cfg.doorMaterialId || 'oak_18';
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const hasMirror = cfg.hasMirror !== false;
  const parts = [];

  // بدنه باریک کشودار (احترام به اولویت Polyboard)
  const topPriority = cfg.topPriority || 'over_sides';
  const bottomPriority = cfg.bottomPriority || 'under_sides';
  const sideH = Math.max(120, boxH - (topPriority === 'over_sides' ? t : 0) - (bottomPriority === 'under_sides' ? t : 0));

  parts.push({
    name: 'صفحه رویه کنسول / میز آرایش',
    count: 1,
    length: Math.round(topPriority === 'over_sides' ? W : innerW),
    width: Math.round(D),
    thickness: t,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    allowRotation: false,
    role: 'countertop',
  });
  parts.push({
    name: 'کف بدنه کنسول / میز آرایش',
    count: 1,
    length: Math.round(D),
    width: Math.round(bottomPriority === 'under_sides' ? W : innerW),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'دیواره طرفین باکس کنسول',
    count: 2,
    length: Math.round(sideH),
    width: Math.round(D),
    thickness: t,
    materialId: doorMat,
    edges: bandFront('PVC ۲میل', ['T', 'B', 'L']),
    allowRotation: false,
    role: 'carcass',
  });
  parts.push(makeZeroEdgeFiberBack('فیبر پشت کنسول (۴ میل)', sideH - 4, innerW + 8, cfg.backThickness || 4));

  // کشوهای کناری + جداکننده داخلی اکسسوری (Organizer Dividers)
  const bayW = Math.round(W / drawerCount);
  for (let i = 0; i < drawerCount; i++) {
    const f = buildFronts({ ...cfg, drawerCount: 1 }, bayW, boxH, 'drawers')[0];
    parts.push({ ...f, name: `نمای کشو اکسسوری ${i + 1} میز آرایش` });
  }
  addDrawerBoxParts(parts, cfg, drawerCount, bayW, D - 20, t);
  parts.push({
    name: 'جداکننده داخلی اکسسوری و لوازم آرایش داخل کشو',
    count: 4,
    length: Math.round(D - 100),
    width: 75,
    thickness: 12,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });

  // پنل پشت آینه با شیار هالو LED
  if (hasMirror) {
    const mirrorW = Math.min(750, Math.round(W * 0.65));
    const mirrorH = 700;
    parts.push({
      name: 'پنل پشت آینه دکوراتیو با شیار نور هالو LED (CNC)',
      count: 1,
      length: mirrorH,
      width: mirrorW,
      thickness: t,
      materialId: doorMat,
      edges: bandAll('PVC ۲میل'),
      hasLightLiner: true,
      liner: 'recessed',
      isCnc: true,
      grooves: [
        {
          id: 'vanity_mirror_led',
          label: 'شیار نور هالو LED پشت آینه CNC',
          type: 'GROOVE',
          face: 'BACK',
          closed: true,
          path: [
            { x: 45, y: 45 },
            { x: mirrorW - 45, y: 45 },
            { x: mirrorW - 45, y: mirrorH - 45 },
            { x: 45, y: mirrorH - 45 },
          ],
          width: 12,
          depth: 8,
        },
      ],
      cncReasons: ['شیار نور هالو LED پشت آینه CNC'],
      allowRotation: false,
      role: 'carcass',
    });
  }

  return {
    parts,
    hardware: [
      { id: 'hw_slide', qty: drawerCount },
      { id: 'hw_handle', qty: drawerCount },
      { id: 'hw_exposed_leg', qty: 4 },
      ...(hasMirror ? [{ id: 'hw_led_liner', qty: 2.4 }, { id: 'hw_led_driver', qty: 1 }] : []),
      { id: 'hw_minifix', qty: 12 },
    ],
    notes: [
      `کنسول / میز آرایش ${W}×${H}×${D}mm با ${drawerCount} کشو و جداکننده اکسسوری`,
      hasMirror ? 'شامل پنل پشت آینه با شیار CNC لاینر هالو LED' : 'بدون آینه',
    ],
  };
}

/** ۱۱. کابینت روشویی ضدآب PVC (برش لگن CNC + کشو U-شکل عبور سیفون + نصب دیواری معلق) */
function buildBathroomVanity(cfg) {
  const W = Math.max(600, cfg.width || 900);
  const H = Math.max(450, cfg.height || 600);
  const D = Math.max(420, cfg.depth || 500);
  const t = cfg.thickness || 16;
  const pvcMat = cfg.carcassMaterialId || 'pvc_16';
  const doorMat = cfg.doorMaterialId || 'pvc_16';
  const drawerCount = Math.min(3, Math.max(1, cfg.drawerCount ?? 2));

  const { parts, carcassH, bottomW } = baseCarcass({
    ...cfg,
    width: W,
    height: H,
    depth: D,
    thickness: t,
    plinthHeight: cfg.baseMode === 'floating' ? 0 : (cfg.plinthHeight ?? 0),
    carcassMaterialId: pvcMat,
    topConstruction: 'full_top',
    shelvesCount: 0,
    backThickness: 0, // پشت باز جهت لوله آب و فاضلاب روشویی
    skipFronts: true,
  });

  // صفحه رویه با برش CNC لگن روشویی + سوراخ شیر آب Ø35mm
  const topDeck = parts.find((p) => p.name?.includes('سقف'));
  if (topDeck) {
    topDeck.name = 'صفحه رویه روشویی ضدآب (برش لگن و شیر آب CNC)';
    topDeck.thickness = 20;
    topDeck.materialId = cfg.countertopMaterialId || pvcMat;
    topDeck.edges = bandAll('PVC ۲میل');
    topDeck.isCnc = true;
    topDeck.cncBoring = true;
    const basinW = Math.min(460, Math.round(W * 0.52));
    const basinD = Math.min(320, Math.round(D * 0.62));
    const bx = Math.round((topDeck.width - basinW) / 2);
    const by = Math.round((D - basinD) / 2);
    topDeck.cutouts = [{ id: 'sink_basin_cutout', label: 'برش لگن روشویی CNC', width: basinW, height: basinD, depth: 'عبور' }];
    topDeck.grooves = [
      {
        id: 'vanity_basin_cut',
        label: 'برش لگن روشویی CNC',
        type: 'POCKET',
        face: 'FRONT',
        closed: true,
        path: [
          { x: bx, y: by },
          { x: bx + basinW, y: by },
          { x: bx + basinW, y: by + basinD },
          { x: bx, y: by + basinD },
        ],
        width: 8,
        depth: 20,
      },
    ];
    topDeck.holes = [{ id: 'faucet_35', x: Math.round(topDeck.width / 2), y: Math.max(45, by - 35), d: 35, depth: 'عبور', fromSide: 'F' }];
    topDeck.cncReasons = ['برش لگن روشویی CNC', 'سوراخ شیر آب ۳۵ میل'];
  }

  // قید تقویتی پشت PVC
  parts.push({
    name: 'قید آویز پشت روشویی PVC ضدآب',
    count: 2,
    length: Math.round(bottomW),
    width: 90,
    thickness: t,
    materialId: pvcMat,
    edges: bandFront('PVC ۱میل', ['T', 'B']),
    allowRotation: true,
    role: 'carcass',
  });

  // نماهای کشو با محاسبه اورلی Polyboard
  const fronts = buildFronts({ ...cfg, doorMaterialId: doorMat, drawerCount }, W, carcassH, 'drawers');
  parts.push(...fronts);

  // باکس کشو بالایی U-شکل عبور سیفون CNC
  const uBoxW = Math.max(200, W - 2 * t - 42);
  const uBoxD = Math.max(300, D - 70);
  const uCutW = 160;
  const uCutD = 220;
  const ux = Math.round((uBoxW - uCutW) / 2);
  parts.push({
    name: 'کف کشو بالایی روشویی (برش U-شکل عبور سیفون CNC)',
    count: 1,
    length: Math.round(uBoxD),
    width: Math.round(uBoxW),
    thickness: 16,
    materialId: pvcMat,
    edges: bandFront('PVC ۱میل', ['T']),
    isCnc: true,
    cutouts: [{ id: 'siphon_u_cutout', label: 'برش U-شکل عبور سیفون CNC', width: uCutW, height: uCutD, depth: 'عبور' }],
    grooves: [
      {
        id: 'siphon_u_path',
        label: 'برش U-شکل عبور سیفون CNC',
        type: 'POCKET',
        face: 'FRONT',
        path: [
          { x: ux, y: uBoxD },
          { x: ux, y: uBoxD - uCutD },
          { x: ux + uCutW, y: uBoxD - uCutD },
          { x: ux + uCutW, y: uBoxD },
        ],
        width: 8,
        depth: 16,
      },
    ],
    cncReasons: ['کشو U-شکل عبور سیفون CNC'],
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'دیواره باکس کشو PVC ضدآب (بغل + جداره U سیفون)',
    count: drawerCount * 2 + 2,
    length: Math.round(uBoxD),
    width: 130,
    thickness: 16,
    materialId: pvcMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });

  return {
    parts,
    hardware: [
      { id: 'hw_slide', qty: drawerCount },
      { id: 'hw_handle', qty: fronts.length },
      { id: 'hw_hanging_bracket', qty: 2 },
      { id: 'hw_countertop_join', qty: 1 },
      { id: 'hw_minifix', qty: 12 },
    ],
    notes: [
      `روشویی ضدآب PVC (${pvcMat}) ابعاد ${W}×${H}×${D}mm با آویز دیواری معلق`,
      'برش CNC لگن روشویی + کشو U-شکل عبور سیفون فاضلاب',
    ],
  };
}

/** ۱۲. جاکفشی و رخت‌کن ورودی با طبقات شیب‌دار، شیار تهویه CNC و نیمکت/کمد بالا */
function buildShoeCabinet(cfg) {
  const W = Math.max(700, cfg.width || 1100);
  const H = Math.max(1000, cfg.height || 1850);
  const D = Math.max(340, cfg.depth || 380);
  const t = cfg.thickness || 18;
  const hasHallTree = H >= 1600;
  const tiltedShelvesCount = hasHallTree ? 4 : 5;
  const doorMat = cfg.doorMaterialId || 'oak_18';
  const carcassMat = cfg.carcassMaterialId || 'white_16';

  const { parts, carcassH, bottomW } = baseCarcass({
    ...cfg,
    width: W,
    height: H,
    depth: D,
    topConstruction: 'full_top',
    shelvesCount: 0,
    skipFronts: true,
  });

  // شیارهای تهویه CNC روی دیواره‌های طرفین جاکفشی
  const gables = parts.find((p) => p.name?.includes('Gables'));
  if (gables) {
    gables.isCnc = true;
    gables.grooves = [
      ...(gables.grooves || []),
      { id: 'shoe_vent_1', label: 'شیار تهویه CNC جاکفشی', type: 'GROOVE', face: 'FRONT', path: [{ x: 60, y: 220 }, { x: 60, y: 360 }], width: 12, depth: t },
      { id: 'shoe_vent_2', label: 'شیار تهویه CNC جاکفشی', type: 'GROOVE', face: 'FRONT', path: [{ x: 95, y: 220 }, { x: 95, y: 360 }], width: 12, depth: t },
      { id: 'shoe_vent_3', label: 'شیار تهویه CNC جاکفشی', type: 'GROOVE', face: 'FRONT', path: [{ x: 130, y: 220 }, { x: 130, y: 360 }], width: 12, depth: t },
    ];
    gables.cncReasons = [...(gables.cncReasons || []), 'شیار تهویه CNC جاکفشی'];
  }

  // طبقات شیب‌دار جاکفشی + لبه نگهدارنده پاشنه کفش
  const shoeBayW = hasHallTree ? Math.round(bottomW * 0.55) : Math.round(bottomW - 4);
  parts.push({
    name: 'طبقات شیب‌دار جاکفشی (زاویه ۱۵°)',
    count: tiltedShelvesCount,
    length: Math.round(D - 45),
    width: shoeBayW,
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'shelf',
  });
  parts.push({
    name: 'لبه نگهدارنده کفش (Heel Stop)',
    count: tiltedShelvesCount,
    length: shoeBayW,
    width: 40,
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });

  let fronts;
  if (hasHallTree) {
    // بخش نیمکت + پنل رخت‌آویز + کمد بالا
    const shoeW = Math.round(W * 0.56);
    const benchW = Math.max(350, W - shoeW);
    parts.push({
      name: 'دیواره جداکننده جاکفشی و نیمکت ورودی',
      count: 1,
      length: Math.round(carcassH - 2 * t),
      width: Math.round(D - 20),
      thickness: t,
      materialId: doorMat,
      edges: bandFront('PVC ۲میل', ['T']),
      allowRotation: false,
      role: 'carcass',
    });
    parts.push({
      name: 'صفحه نشیمن نیمکت جاکفشی (۳۲ میل مقاوم)',
      count: 1,
      length: Math.round(benchW),
      width: Math.round(D),
      thickness: 32,
      materialId: doorMat,
      edges: bandAll('PVC ۲میل'),
      pvc2mm: true,
      allowRotation: false,
      role: 'countertop',
    });
    parts.push({
      name: 'پنل پشت رخت‌آویز پالتو (کرکره‌ای CNC)',
      count: 1,
      length: Math.round(carcassH * 0.52),
      width: Math.round(benchW),
      thickness: t,
      materialId: doorMat,
      edges: bandFront('PVC ۲میل', ['L', 'R']),
      isCnc: true,
      grooves: makeFlutedGrooves(benchW, carcassH * 0.52, 30),
      cncReasons: ['شیار کرکره‌ای پنل رخت‌آویز'],
      allowRotation: false,
      role: 'carcass',
    });
    const tallDoors = buildFronts(cfg, shoeW, carcassH, 'door_double');
    const upperBoxDoors = buildFronts(cfg, benchW, 380, 'door_single');
    fronts = [...tallDoors, ...upperBoxDoors];
  } else {
    fronts = buildFronts(cfg, W, carcassH, 'door_double');
  }
  parts.push(...fronts);

  const hingeQty = fronts.reduce((s, p) => s + (p._hingeCount || 2), 0);
  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: hingeQty },
      { id: 'hw_handle', qty: fronts.length },
      { id: 'hw_shelfpin', qty: tiltedShelvesCount * 4 },
      ...(hasHallTree ? [{ id: 'hw_coat_hook', qty: 4 }] : []),
      { id: 'hw_leg', qty: 4 },
      { id: 'hw_minifix', qty: 16 },
    ],
    notes: [
      `جاکفشی ${W}×${H}×${D}mm با ${tiltedShelvesCount} طبقه شیب‌دار و شیارهای تهویه CNC`,
      hasHallTree ? 'شامل نیمکت نشیمن، پنل رخت‌آویز کرکره‌ای و کمد بالای سر' : 'جاکفشی ایستاده کم‌عمق',
    ],
  };
}

/** ۱۳. کانتر پذیرش و کافه دوطبقه (ارتفاع اپراتور ۷۵۰ + پیشخوان مشتری ۱۱۵۰ + نمای کرکره‌ای CNC + LED پاخور) */
function buildReceptionCounter(cfg) {
  const W = Math.max(1400, cfg.width || 2000);
  const H = Math.max(1050, cfg.height || 1150);
  const D = Math.max(680, cfg.depth || 800);
  const t = cfg.thickness || 18;
  const topT = 36;
  const opH = 750;
  const opD = Math.max(520, D - 180);
  const ledgeD = 300;
  const pedW = 420;
  const drawerCount = cfg.drawerCount ?? 3;
  const doorMat = cfg.doorMaterialId || 'walnut_18';
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const parts = [];

  // پیشخوان بالای مشتری (ارتفاع ۱۱۵۰mm، ضخامت ۳۶mm)
  parts.push({
    name: 'پیشخوان تحویل مشتری کانتر پذیرش (ارتفاع ۱۱۵۰mm، ۳۶ میل)',
    count: 1,
    length: Math.round(W),
    width: ledgeD,
    thickness: topT,
    materialId: cfg.countertopMaterialId || doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    allowRotation: false,
    role: 'countertop',
  });

  // صفحه کار اپراتور (ارتفاع ۷۵۰mm) با سوراخ عبور کابل Ø60mm CNC
  parts.push({
    name: 'صفحه کار اپراتور پذیرش (ارتفاع ۷۵۰mm + سوراخ کابل CNC)',
    count: 1,
    length: Math.round(W - 2 * t),
    width: opD,
    thickness: 32,
    materialId: carcassMat,
    edges: bandFront('PVC ۲میل', ['T', 'B']),
    pvc2mm: true,
    isCnc: true,
    cncBoring: true,
    holes: [{ id: 'rec_cable_60', x: Math.round((W - 2 * t) * 0.5), y: 75, d: 60, depth: 'عبور', fromSide: 'F' }],
    cncReasons: ['سوراخ عبور کابل ۶۰ میل صفحه اپراتور'],
    allowRotation: true,
    role: 'countertop',
  });

  // دیواره‌های قدی بغل کانتر
  parts.push({
    name: 'دیواره قدی طرفین کانتر پذیرش',
    count: 2,
    length: Math.round(H - topT),
    width: Math.round(D),
    thickness: t,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    allowRotation: false,
    role: 'carcass',
  });

  // نمای جلوی دکوراتیو کرکره‌ای CNC
  parts.push({
    name: 'نمای جلوی کرکره‌ای کانتر پذیرش (CNC Fluted)',
    count: 1,
    length: Math.round(W - 2 * t),
    width: Math.round(H - topT - 100),
    thickness: t,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    style: 'fluted',
    styleId: 'fluted',
    isCnc: true,
    grooves: makeFlutedGrooves(W - 2 * t, H - topT - 100, 32),
    cncReasons: ['شیار کرکره‌ای CNC نمای کانتر پذیرش'],
    allowRotation: false,
    role: 'carcass',
  });

  // پاخور جلوی نوری LED
  parts.push({
    name: 'پاخور تورفته نوری LED کانتر پذیرش',
    count: 1,
    length: Math.round(W - 2 * t),
    width: 100,
    thickness: t,
    materialId: doorMat,
    edges: bandFront('PVC ۱میل', ['T']),
    hasLightLiner: true,
    liner: 'recessed',
    isCnc: true,
    grooves: [{ id: 'rec_led_toe', label: 'شیار لاینر نوری پاخور کانتر', type: 'GROOVE', face: 'FRONT', path: [{ x: 0, y: 20 }, { x: W - 2 * t, y: 20 }], width: 14, depth: 8 }],
    cncReasons: ['شیار لاینر LED پاخور کانتر'],
    allowRotation: false,
    role: 'filler',
  });

  // فایل ۳ کشو اپراتور
  const pedH = opH - 32;
  const pedInnerW = pedW - 2 * t;
  parts.push({
    name: 'دیواره طرفین فایل کشودار اپراتور پذیرش',
    count: 2,
    length: Math.round(pedH),
    width: opD - 40,
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T', 'B', 'L']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push({
    name: 'کف فایل کشودار اپراتور پذیرش',
    count: 1,
    length: opD - 40,
    width: Math.round(pedInnerW),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });
  parts.push(makeZeroEdgeFiberBack('فیبر پشت فایل اپراتور (۴ میل)', pedH - 4, pedInnerW + 8, cfg.backThickness || 4));

  const fronts = buildFronts(cfg, pedW, pedH, 'drawers');
  parts.push(...fronts);
  addDrawerBoxParts(parts, cfg, drawerCount, pedW, opD - 40, t);

  const ledMeters = Number((W / 1000).toFixed(2));
  return {
    parts,
    hardware: [
      { id: 'hw_slide', qty: drawerCount },
      { id: 'hw_handle', qty: fronts.length },
      { id: 'hw_cable_grommet', qty: 1 },
      { id: 'hw_led_liner', qty: ledMeters },
      { id: 'hw_led_driver', qty: 1 },
      { id: 'hw_leg', qty: 6 },
      { id: 'hw_minifix', qty: 24 },
    ],
    notes: [
      `کانتر پذیرش دوطبقه ${W}×${H}×${D}mm (صفحه اپراتور ۷۵۰mm + پیشخوان مشتری ۱۱۵۰mm)`,
      `نمای کرکره‌ای CNC + ${ledMeters} متر لاینر LED پاخور + داکت کابل اپراتور`,
    ],
  };
}

/** ۱۴. کمد دیواری درب ریلی (برج ۴ کشو + رگال لباس + طبقه چمدان بالا + ریل آلومینیومی) */
function buildWardrobeSliding(cfg) {
  const W = Math.max(1400, cfg.width || 2000);
  const H = Math.max(2100, cfg.height || 2400);
  const D = Math.max(600, cfg.depth || 640);
  const t = cfg.thickness || 18;
  const trackReserve = 80; // فضای ریل بالا و پایین ریلی
  const internalD = Math.max(480, D - trackReserve);
  const slidingDoorCount = W >= 2100 ? 3 : 2;
  const drawerCount = 4;
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const doorMat = cfg.doorMaterialId || 'oak_18';

  const { parts, carcassH, bottomW } = baseCarcass({
    ...cfg,
    width: W,
    height: H,
    depth: D,
    topConstruction: 'full_top',
    shelvesCount: 0,
    hasPartition: false,
    skipFronts: true,
  });

  // طبقه چمدان سرتاسری بالا (Upper Luggage Loft)
  const loftH = 420;
  const lowerZoneH = Math.max(1400, carcassH - loftH - 2 * t);
  parts.push({
    name: 'طبقه چمدان سرتاسری بالای کمد (Luggage Loft)',
    count: 1,
    length: Math.round(internalD - 10),
    width: Math.round(bottomW),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'shelf',
  });

  // دیواره جداکننده میانی (زون رگال لباس + زون برج ۴ کشو و طبقه)
  parts.push({
    name: 'دیواره جداکننده عمودی داخل کمد ریلی',
    count: 1,
    length: Math.round(lowerZoneH),
    width: Math.round(internalD - 10),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });

  // ۳ طبقه بالای برج کشو
  const bayW = Math.round((bottomW - t) / 2);
  parts.push({
    name: 'طبقات لباس بالای برج کشو کمد ریلی',
    count: 3,
    length: Math.round(internalD - 20),
    width: Math.round(bayW - 4),
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'shelf',
  });

  // برج ۴ کشو داخلی کمد
  const drawerTowerH = 740;
  const drawerFronts = buildFronts({ ...cfg, drawerCount }, bayW, drawerTowerH, 'drawers');
  parts.push(...drawerFronts);
  addDrawerBoxParts(parts, cfg, drawerCount, bayW, internalD - 20, t);

  // درب‌های ریلی هم‌پوشان (Overlapping Sliding Doors) با جای غلطک CNC
  const overlapMm = 26;
  const slidingDoorW = Math.round((bottomW + (slidingDoorCount - 1) * overlapMm) / slidingDoorCount);
  const slidingDoorH = Math.max(1600, Math.round(carcassH - 45));
  for (let i = 0; i < slidingDoorCount; i++) {
    const doorPart = makeDoorPart(cfg, slidingDoorW, slidingDoorH, `درب ریلی ${i + 1} از ${slidingDoorCount}`, 'left', {
      materialId: doorMat,
      notes: 'مجهز به جای غلطک و ریل آلومینیومی بالا و پایین',
    });
    // درب ریلی لولای گازور ندارد، اما شیار/جای غلطک CNC دارد
    doorPart._hingeCount = 0;
    doorPart.hingePositions = [];
    doorPart.isCnc = true;
    doorPart.cncBoring = true;
    doorPart.holes = [
      { id: `sld_roller_l_${i}`, x: 85, y: 40, d: 35, depth: 12, fromSide: 'B' },
      { id: `sld_roller_r_${i}`, x: Math.max(120, slidingDoorW - 85), y: 40, d: 35, depth: 12, fromSide: 'B' },
    ];
    doorPart.cncReasons = ['سوراخ‌کاری جای غلطک درب ریلی CNC'];
    parts.push(doorPart);
  }

  return {
    parts,
    hardware: [
      { id: 'hw_sliding_track', qty: 1 },
      { id: 'hw_hanging_rail', qty: W >= 2000 ? 2 : 1 },
      { id: 'hw_slide', qty: drawerCount },
      { id: 'hw_shelfpin', qty: 16 },
      { id: 'hw_leg', qty: 6 },
      { id: 'hw_minifix', qty: 28 },
    ],
    notes: [
      `کمد دیواری ریلی ${W}×${H}×${D}mm با ${slidingDoorCount} لنگه درب ریلی هم‌پوشان`,
      `عمق داخلی مفید ${internalD}mm (کسر ${trackReserve}mm فضای ریل آلومینیومی) + برج ۴ کشو + طبقه چمدان`,
    ],
  };
}

/** ۱۵. جزیره آشپزخانه ال-شکل (L-Shape Island) با بال صندلی‌خور ۳۰۰mm و آبشاری ۴۵° */
function buildIslandLShape(cfg) {
  const W = Math.max(1800, cfg.width || 2400);
  const H = Math.max(820, cfg.height || 900);
  const D = Math.max(1050, cfg.depth || 1350);
  const t = cfg.thickness || 18;
  const plinth = cfg.plinthHeight ?? 100;
  const mainD = 600;
  const returnLen = Math.max(450, D - mainD);
  const overhang = cfg.overhangDepth ?? 300;
  const hasWaterfall = cfg.hasWaterfallSides !== false;
  const drawerCount = cfg.drawerCount ?? 3;
  const doorMat = cfg.doorMaterialId || 'walnut_18';
  const carcassMat = cfg.carcassMaterialId || 'white_16';
  const carcassH = Math.max(400, H - plinth - 36);
  const parts = [];

  // بال اصلی (ذخیره‌سازی با بدنه کامل Polyboard)
  const mainCarcass = baseCarcass({
    ...cfg,
    width: W,
    height: H - 36,
    depth: mainD,
    plinthHeight: plinth,
    topConstruction: 'stretchers',
    shelvesCount: 1,
    hasPartition: true,
    skipFronts: true,
  });
  parts.push(...mainCarcass.parts);

  // نماهای بال اصلی (نیمه کشو + نیمه دو درب)
  const leftBayW = Math.round(W / 2);
  const rightBayW = W - leftBayW;
  const drawers = buildFronts(cfg, leftBayW, carcassH, 'drawers');
  const doors = buildFronts(cfg, rightBayW, carcassH, 'door_double');
  parts.push(...drawers, ...doors);
  addDrawerBoxParts(parts, cfg, drawerCount, leftBayW, mainD - 20, t);

  // پنل پشتی دکوراتیو کرکره‌ای CNC سمت سالن
  parts.push({
    name: 'پنل پشت کرکره‌ای جزیره ال-شکل (CNC Fluted)',
    count: 1,
    length: Math.round(W),
    width: Math.round(H - 36),
    thickness: t,
    materialId: doorMat,
    edges: bandAll('PVC ۲میل'),
    style: 'fluted',
    styleId: 'fluted',
    isCnc: true,
    grooves: makeFlutedGrooves(W, H - 36, 32),
    cncReasons: ['شیار کرکره‌ای پشت جزیره ال'],
    allowRotation: false,
    role: 'carcass',
  });

  // صفحه رویه اصلی + بال عمود صندلی‌خور (با اتصال فارسی‌بر CNC و اوورهنگ ۳۰۰mm)
  parts.push({
    name: 'صفحه رویه اصلی جزیره ال (۳۶ میل فارسی‌بر)',
    count: 1,
    length: Math.round(W),
    width: Math.round(mainD + overhang),
    thickness: 36,
    materialId: cfg.countertopMaterialId || doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    isMiter45: hasWaterfall,
    isCnc: true,
    cncReasons: ['برش اتصال ال و فارسی‌بر صفحه جزیره'],
    allowRotation: false,
    role: 'countertop',
  });
  parts.push({
    name: `صفحه بال عمود صندلی‌خور جزیره ال (اوورهنگ ${overhang}mm)`,
    count: 1,
    length: Math.round(returnLen),
    width: 750,
    thickness: 36,
    materialId: cfg.countertopMaterialId || doorMat,
    edges: bandAll('PVC ۲میل'),
    pvc2mm: true,
    isMiter45: hasWaterfall,
    isCnc: true,
    allowRotation: false,
    role: 'countertop',
  });

  // پایه نگهدارنده / پنل آبشاری فارسی‌بر بال عمود
  parts.push({
    name: hasWaterfall ? 'پنل آبشاری ۴۵° انتهای جزیره ال' : 'پایه صفحه‌ای انتهای بال صندلی‌خور جزیره ال',
    count: 1,
    length: Math.round(H - 36),
    width: 750,
    thickness: 36,
    materialId: cfg.countertopMaterialId || doorMat,
    edges: bandAll('PVC ۲میل'),
    isMiter45: hasWaterfall,
    isCnc: hasWaterfall,
    allowRotation: false,
    role: 'carcass',
  });

  // کلاف زیر بال صندلی‌خور
  parts.push({
    name: 'قید تقویتی زیر بال صندلی‌خور جزیره ال',
    count: 2,
    length: Math.round(returnLen - 40),
    width: 120,
    thickness: t,
    materialId: carcassMat,
    edges: bandFront('PVC ۱میل', ['T']),
    allowRotation: true,
    role: 'carcass',
  });

  const hingeQty = doors.reduce((s, p) => s + (p._hingeCount || 2), 0);
  return {
    parts,
    hardware: [
      { id: 'hw_hinge', qty: hingeQty },
      { id: 'hw_slide', qty: drawerCount },
      { id: 'hw_handle', qty: drawers.length + doors.length },
      { id: 'hw_leg', qty: 8 },
      { id: 'hw_countertop_join', qty: 2 },
      { id: 'hw_minifix', qty: 28 },
      ...(cfg.hasLedLiner ? [{ id: 'hw_under_led', qty: Number(((W + returnLen) / 1000).toFixed(2)) }, { id: 'hw_led_driver', qty: 1 }] : []),
    ],
    notes: [
      `جزیره آشپزخانه ال-شکل ${W}×${D}mm (بال اصلی ${W}×${mainD} + بال صندلی‌خور ${returnLen}×750 با اوورهنگ ${overhang}mm)`,
      hasWaterfall ? 'اتصال آبشاری فارسی‌بر ۴۵ درجه در انتهای بال' : 'پایه صفحه‌ای مستقیم',
    ],
  };
}

function applyUnitLuxuryOverrides(result, cfg) {
  const parts = result.parts;
  const hardware = [...(result.hardware || [])];
  const notes = [...(result.notes || [])];

  const isStoneMat = (matId) => {
    const s = String(matId || '').toLowerCase();
    return s === 'marble_black' || s === 'quartz_white' || s.includes('stone') || s.includes('marble') || s.includes('quartz');
  };

  if (cfg.countertopMaterialId) {
    const isStone = isStoneMat(cfg.countertopMaterialId);
    parts.push({
      name: isStone ? 'صفحه رویه اسلب سنگ / کوارتز (CNC کانتور)' : 'صفحه تاپس رویه کابینت',
      count: 1,
      width: Math.round(cfg.width),
      height: Math.round(cfg.depth + 20),
      length: Math.round(cfg.depth + 20),
      thickness: isStone ? 20 : 32,
      materialId: cfg.countertopMaterialId,
      materialType: isStone ? 'stone_slab' : undefined,
      cncFirst: isStone,
      skipPvc: isStone,
      isMiter45: isStone,
      edges: isStone ? [] : bandAll('PVC ۲میل'),
      allowRotation: false,
      role: 'carcass',
      features: isStone
        ? { hasCNC: true, cncType: 'stone_contour', pvcEdgesCount: 0, hasMiter45: true, hasBackGroove: false, hasHingeDrill: false }
        : undefined,
      notes: isStone ? 'اسلب سنگ طبیعی / کوارتز با برش کانتور CNC و فارسی‌بر لبه' : 'صفحه تاپس رویه کابینت',
    });
  }

  if (cfg.backsplashMaterialId) {
    const isStone = isStoneMat(cfg.backsplashMaterialId);
    parts.push({
      name: isStone ? 'دیوارپوش بین‌کابینتی اسلب سنگ / کوارتز (Backsplash)' : 'دیوارپوش بین‌کابینتی',
      count: 1,
      length: Math.round(cfg.width),
      width: 600,
      thickness: isStone ? 20 : 16,
      materialId: cfg.backsplashMaterialId,
      materialType: isStone ? 'stone_slab' : undefined,
      cncFirst: isStone,
      skipPvc: isStone,
      edges: isStone ? [] : bandFront('PVC ۱میل', ['T', 'B']),
      allowRotation: false,
      role: 'carcass',
      features: isStone
        ? { hasCNC: true, cncType: 'stone_contour', pvcEdgesCount: 0, hasMiter45: false, hasBackGroove: false, hasHingeDrill: false }
        : undefined,
      notes: isStone ? 'اسلب بین‌کابینتی سنگ با برش جای کلید و پریز CNC' : 'دیوارپوش بین‌کابینتی',
    });
  }

  if (cfg.hasUnderCabinetLed) {
    const bottomDeck = parts.find((p) => p.name?.includes('کف') && !p.hasLightLiner);
    if (bottomDeck) {
      bottomDeck.hasLightLiner = true;
      bottomDeck.liner = 'recessed';
      if (!bottomDeck.features) {
        bottomDeck.features = {
          hasCNC: true,
          cncType: 'led_groove',
          pvcEdgesCount: 1,
          hasMiter45: false,
          hasBackGroove: true,
          hasHingeDrill: false,
        };
      }
    }
    if (!hardware.some((h) => h.id === 'hw_under_led')) {
      hardware.push({ id: 'hw_under_led', qty: Number((cfg.width / 1000).toFixed(2)) });
    }
    if (!hardware.some((h) => h.id === 'hw_led_driver')) {
      hardware.push({ id: 'hw_led_driver', qty: 1 });
    }
    notes.push(`نور مخفی زیرکابینتی فعال (${Number((cfg.width / 1000).toFixed(2))} متر لاینر LED + ترانس)`);
  }

  return applyEngineeringCustomizations({ ...result, parts, hardware, notes }, cfg);
}

/**
 * اعمال سفارشی‌سازی‌های دقیق مهندسی روی هر یونیت:
 *   ۱. جنس و ضخامت پشت یونیت (فیبر ۴/۶، MDF ۱۶/۲۰، شیشه/آینه، پشت باز) + فضای تاسیسات عقب
 *   ۲. ساختار پایین و پایه (ادامه دیواره تا زمین بدون پایه، پایه+پاخور، پاخور هم‌تراز، پاخور LED، پایه نمایان، معلق)
 *   ۳. عبور لوله گاز/آب، ستون و پریز با برش CNC خودکار و هشدار تداخل با کشو
 *   ۴. نوع دستگیره و مکانیزم‌های ویژه کافی‌بار (جیب‌رو / کرکره رولی)
 */
function applyEngineeringCustomizations(result, cfg) {
  let parts = [...(result.parts || [])];
  let hardware = [...(result.hardware || [])];
  const notes = [...(result.notes || [])];

  const backType = cfg.backType || 'fiber_4';
  const serviceVoidMm = Math.max(0, Math.min(100, Number(cfg.serviceVoidMm) || 0));
  const baseMode = cfg.baseMode || 'legs_plinth';
  const utilities = Array.isArray(cfg.utilities) ? cfg.utilities : [];
  const handleStyle = cfg.handleStyle || null;

  const isUnitBackPanel = (p) => p.role === 'back_panel' && !p.name?.includes('کف باکس کشو');

  // ۱. شخصی‌سازی پشت یونیت
  if (backType !== 'fiber_4') {
    const isSolidMdf = backType === 'mdf_16' || backType === 'mdf_20';
    const isOpenBack = backType === 'open';
    const isGlassBack = backType === 'glass_mirror';
    const isRemovable6 = backType === 'fiber_6_removable';

    if (isSolidMdf) {
      const mdfThk = Number(cfg.backThickness) >= 4 ? Number(cfg.backThickness) : (backType === 'mdf_20' ? 20 : 16);
      const matId = cfg.backMaterialId || (backType === 'mdf_20' ? (cfg.doorMaterialId || cfg.carcassMaterialId) : (cfg.carcassMaterialId || 'white_16'));
      parts = parts.map((p) => {
        if (isUnitBackPanel(p)) {
          return {
            ...p,
            name: `پشت کامل ام‌دی‌اف ${mdfThk} میل`,
            partType: 'back',
            thickness: mdfThk,
            materialId: matId,
            materialType: 'melamine_mdf',
            role: 'carcass',
            edges: bandFront('PVC ۱میل', ['T', 'B']),
            features: {
              hasCNC: false,
              pvcEdgesCount: 2,
              hasMiter45: false,
              hasBackGroove: false,
              hasHingeDrill: false,
            },
            notes: `پشت پرقدرت ${mdfThk}mm (اتصال مستقیم با پیچ/الیت بدون شیار فیبر)`,
          };
        }
        // حذف شیار فیبر از کف و دیواره‌ها وقتی پشت MDF کامل است
        if (p.role === 'carcass' && p.grooves?.length && p.name?.includes('کف')) {
          return { ...p, grooves: [], features: { ...(p.features || {}), hasBackGroove: false } };
        }
        return p;
      });
      notes.push(`پشت یونیت: ام‌دی‌اف کامل ${mdfThk} میل (حذف شیار فیبر + افزایش استحکام)`);
    } else if (isRemovable6) {
      parts = parts.map((p) =>
        isUnitBackPanel(p)
          ? {
              ...p,
              name: 'پشت فیبر/پلای‌وود ۶ میل قابل بازشدن (سرویس لوله)',
              thickness: 6,
              notes: 'قابل بازشدن سریع با پیچ از داخل برای دسترسی تاسیسات',
            }
          : p
      );
      notes.push('پشت یونیت: فیبر ۶ میل سرویس‌خور (دسترسی تاسیسات)');
    } else if (isGlassBack) {
      parts = parts.filter((p) => !isUnitBackPanel(p));
      notes.push('پشت یونیت: شیشه دکوراتیو / آینه پشت نیش (سفارش شیشه‌بری مجزا)');
    } else if (isOpenBack) {
      parts = parts.filter((p) => !isUnitBackPanel(p));
      parts.push({
        name: 'قید تقویتی پشت (حالت پشت باز)',
        count: 2,
        width: Math.max(100, Math.round((cfg.width || 800) - 2 * (cfg.thickness || 18))),
        height: 100,
        length: 100,
        thickness: cfg.thickness || 18,
        materialId: cfg.carcassMaterialId || 'white_16',
        edges: bandFront('PVC ۱میل', ['T']),
        allowRotation: true,
        role: 'carcass',
        notes: 'جایگزین فیبر برای عبور لوله‌ها و پریز بدون برش پشت',
      });
      notes.push('پشت یونیت: کاملاً باز + ۲ قید ۱۰۰mm بالا و پایین برای گونیا ماندن کار');
    }
  } else if (Number(cfg.backThickness) > 4 || cfg.backMaterialId) {
    const customThk = Number(cfg.backThickness) > 4 ? Number(cfg.backThickness) : null;
    parts = parts.map((p) => {
      if (!isUnitBackPanel(p)) return p;
      return {
        ...p,
        partType: 'back',
        ...(customThk ? { thickness: customThk } : {}),
        ...(cfg.backMaterialId ? { materialId: cfg.backMaterialId } : {}),
      };
    });
  }

  // اعمال فضای عبور تاسیسات پشت یونیت (Service Void) روی عمق کشو و طبقات
  if (serviceVoidMm > 0) {
    parts = parts.map((p) => {
      if (p.name?.includes('طبقه') || p.name?.includes('طبقات') || p.role === 'shelf') {
        const nextD = Math.max(120, Math.round((p.height ?? p.width ?? 300) - serviceVoidMm));
        return {
          ...p,
          height: nextD,
          length: nextD,
          notes: `${p.notes ? `${p.notes} • ` : ''}کسر ${serviceVoidMm}mm بابت فضای لوله پشت`,
        };
      }
      if (p.name?.includes('دیواره کناری باکس کشو')) {
        const nextLen = Math.max(180, Math.round((p.width ?? p.length ?? 450) - serviceVoidMm));
        return {
          ...p,
          width: nextLen,
          notes: `${p.notes ? `${p.notes} • ` : ''}کسر ${serviceVoidMm}mm بابت فضای لوله پشت`,
        };
      }
      if (p.name?.includes('کف باکس کشو')) {
        return {
          ...p,
          length: Math.max(180, Math.round((p.length || 450) - serviceVoidMm)),
          notes: `${p.notes ? `${p.notes} • ` : ''}کسر ${serviceVoidMm}mm بابت فضای لوله پشت`,
        };
      }
      return p;
    });
    notes.push(`عقب‌نشینی فضای تاسیسات پشت یونیت: ${Math.round(serviceVoidMm / 10)} سانتی‌متر (${serviceVoidMm}mm)`);
  }

  // ۲. ساختار پایین و پایه یونیت
  if (baseMode === 'full_floor') {
    parts = parts.filter((p) => !p.name?.includes('پاخور'));
    hardware = hardware.filter((h) => h.id !== 'hw_leg');
    notes.push('ساختار پایین: ادامه دیواره‌های بغل تا کف زمین (بدون پایه پلاستیکی)');
  } else if (baseMode === 'exposed_legs') {
    parts = parts.filter((p) => !p.name?.includes('پاخور'));
    const legEntry = hardware.find((h) => h.id === 'hw_leg');
    const qty = legEntry?.qty || ((cfg.width || 800) >= 1200 ? 6 : 4);
    hardware = hardware.filter((h) => h.id !== 'hw_leg');
    hardware.push({ id: 'hw_exposed_leg', qty });
    notes.push(`ساختار پایین: ${qty} عدد پایه دکوراتیو نمایان (بدون پاخور جلویی)`);
  } else if (baseMode === 'flush_plinth') {
    parts = parts.map((p) =>
      p.name?.includes('پاخور')
        ? {
            ...p,
            name: 'پاخور هم‌تراز با درب (Flush Plinth)',
            materialId: cfg.doorMaterialId || p.materialId,
            edges: bandAll('PVC ۲میل'),
            pvc2mm: true,
          }
        : p
    );
    notes.push('ساختار پایین: پاخور هم‌تراز و هم‌رنگ درب (سبک مینیمال بدون فرورفتگی)');
  } else if (baseMode === 'led_plinth') {
    const ledM = Number(((cfg.width || 800) / 1000).toFixed(2));
    if (!hardware.some((h) => h.id === 'hw_under_led')) hardware.push({ id: 'hw_under_led', qty: ledM });
    if (!hardware.some((h) => h.id === 'hw_led_driver')) hardware.push({ id: 'hw_led_driver', qty: 1 });
    notes.push('ساختار پایین: پاخور تورفته نوری همراه با پروفیل LED زیر یونیت');
  } else if (baseMode === 'floating') {
    parts = parts.filter((p) => !p.name?.includes('پاخور'));
    hardware = hardware.filter((h) => h.id !== 'hw_leg');
    if (!hardware.some((h) => h.id === 'hw_hanging_bracket')) hardware.push({ id: 'hw_hanging_bracket', qty: 1 });
    notes.push('ساختار پایین: نصب دیواری معلق بدون پایه');
  }

  // ۳. موانع اجرایی پشت و داخل یونیت (لوله گاز، لوله آب، ستون، پریز)
  if (utilities.length > 0) {
    utilities.forEach((ut, uIdx) => {
      const size = Math.max(20, Number(ut.sizeMm) || 50);
      const depthCut = Math.max(20, Number(ut.depthMm) || 60);
      const xPos = Math.max(0, Number(ut.offsetFromLeftMm) || 60);
      const yPos = Math.max(0, Number(ut.offsetFromBottomMm) || 400);
      const kindLabel =
        ut.kind === 'gas_pipe'
          ? 'لوله گاز'
          : ut.kind === 'water_pipe'
          ? 'لوله آب/فاضلاب'
          : ut.kind === 'pillar'
          ? 'ستون ساختمان'
          : 'کلید و پریز برق';

      if (ut.kind === 'outlet') {
        const backPart = parts.find((p) => isUnitBackPanel(p) || p.name?.includes('پشت'));
        if (backPart) {
          backPart.holes = [
            ...(backPart.holes || []),
            { x: xPos + size / 2, y: yPos + size / 2, d: Math.min(85, size), depth: 'عبور', fromSide: 'B' },
          ];
          backPart.isCnc = true;
          backPart.features = {
            ...(backPart.features || {}),
            hasCNC: true,
            cncType: 'duct_cutout',
          };
          backPart.notes = `${backPart.notes ? `${backPart.notes} • ` : ''}برش CNC محل ${kindLabel} (${Math.round(size / 10)}×${Math.round(depthCut / 10)}cm)`;
        }
      } else {
        // لوله عمودی یا ستون: ایجاد فاق CNC در کف، سقف، طبقات و صفحه
        const isHorizontal = ut.orient === 'horizontal';
        const targetPredicate = isHorizontal
          ? (p) => p.name?.includes('دیواره') && !p.isDoor
          : (p) => p.name?.includes('کف') || p.name?.includes('سقف') || p.name?.includes('طبقه') || p.name?.includes('صفحه');

        parts.forEach((p) => {
          if (!targetPredicate(p)) return;
          const depthSpan = p.height ?? p.width ?? 400;
          const notchPath = [
            { x: xPos, y: Math.max(0, depthSpan - depthCut) },
            { x: xPos + size, y: Math.max(0, depthSpan - depthCut) },
            { x: xPos + size, y: depthSpan },
          ];
          p.grooves = [...(p.grooves || []), { path: notchPath, width: 8, depth: 'عبور' }];
          p.isCnc = true;
          p.features = {
            ...(p.features || {}),
            hasCNC: true,
            cncType: 'duct_cutout',
          };
          p.notes = `${p.notes ? `${p.notes} • ` : ''}فاق CNC عبور ${kindLabel} #${uIdx + 1} (${size}×${depthCut}mm)`;
        });

        if (parts.some((p) => p.role === 'drawer_front' || p.name?.includes('باکس کشو')) && depthCut > 35) {
          notes.push(`توجه برای نصاب: بابت ${kindLabel} (${depthCut}mm)، باکس کشوها یک سایز کوتاه‌تر لحاظ شود`);
        }
      }

      notes.push(
        `مانع ${uIdx + 1}: ${kindLabel} (${ut.orient === 'horizontal' ? 'افقی' : 'عمودی'}) در فاصله ${Math.round(xPos / 10)}cm از چپ (${Math.round(size / 10)}×${Math.round(depthCut / 10)}cm)`
      );
    });
  }

  // ۴. یراق دستگیره و مکانیزم کافی‌بار (در حالت hardwareScope === 'NONE' یا handleStyle === 'none' یراق حذف می‌شود)
  const isHardwareNone = String(cfg.hardwareScope || 'WORKSHOP').toUpperCase() === 'NONE';
  if (isHardwareNone || handleStyle === 'none') {
    hardware = hardware.filter((h) => h.id !== 'hw_handle');
  } else if (handleStyle === 'gola' || cfg.unitType === 'base_gola') {
    hardware = hardware.filter((h) => h.id !== 'hw_handle');
    if (!hardware.some((h) => h.id === 'hw_gola_profile')) {
      hardware.push({ id: 'hw_gola_profile', qty: Number(((cfg.width || 800) / 1000).toFixed(2)) });
    }
  } else if (handleStyle === 'push') {
    hardware = hardware.filter((h) => h.id !== 'hw_handle');
    const doorCount = parts.filter((p) => p.isDoor).reduce((a, p) => a + (p.count || 1), 0) || 1;
    if (!hardware.some((h) => h.id === 'hw_push')) hardware.push({ id: 'hw_push', qty: doorCount });
  } else if (handleStyle === 'j_pull') {
    hardware = hardware.filter((h) => h.id !== 'hw_handle');
    parts.forEach((p) => {
      if (p.isDoor) {
        p.isCnc = true;
        p.features = { ...(p.features || {}), hasCNC: true, cncType: 'gola_cnc' };
      }
    });
  }

  if (!isHardwareNone && cfg.coffeeStyle === 'pocket_doors') {
    if (!hardware.some((h) => h.id === 'hw_pocket_slide')) hardware.push({ id: 'hw_pocket_slide', qty: 1 });
    notes.push('مکانیزم کافی‌بار: درب‌های جیب‌رو (Pocket Door) مخفی‌شونده در دو بغل بدنه');
  } else if (!isHardwareNone && cfg.coffeeStyle === 'tambour_roll') {
    if (!hardware.some((h) => h.id === 'hw_tambour_track')) hardware.push({ id: 'hw_tambour_track', qty: 1 });
    notes.push('مکانیزم کافی‌بار: کرکره رولی متحرک (Tambour Door) روی نیش میانی');
  }

  if (isHardwareNone) {
    hardware = [];
    notes.push('حالت بدون یراق و مونتاژ (hardwareScope: NONE): فقط تولید قطعات برش/نوار/CNC بدون یراق‌آلات و ایستگاه مونتاژ');
  }

  return { ...result, parts, hardware, notes };
}

export const TEMPLATE_BUILDERS = {
  ut_coffee_bar_arched: buildArchedCoffeeBar,
  ut_coffee_bar_modern: buildCoffeeBar,
  ut_coffee_bar_classic: (cfg) => buildCoffeeBar({ ...cfg, lowerFrontType: 'door_double', upperFrontType: 'glass', doorStyle: cfg.doorStyle || 'double_frame' }),
  ut_fridge_side: buildFridgeBox,
  ut_fridge_single: (cfg) => buildFridgeBox({ ...cfg, fridgeWidth: cfg.fridgeWidth ?? 700, width: cfg.width ?? 750 }),
  ut_hood_hidden: buildHoodUnit,
  ut_hood_chimney: (cfg) => buildHoodUnit({ ...cfg, doorOverhang: 0 }),
  ut_classic_mantle_hood: (cfg) => buildHoodUnit({ ...cfg, hoodStyle: 'classic_mantle', doorOverhang: 0 }),
  ut_island_waterfall: (cfg) => buildIsland({ ...cfg, hasWaterfallSides: cfg.hasWaterfallSides ?? true }),
  ut_island_standard: (cfg) => buildIsland({ ...cfg, hasWaterfallSides: false, overhangDepth: cfg.overhangDepth ?? 200 }),
  ut_island_royal_classic: (cfg) => buildIsland({ ...cfg, islandStyle: 'royal_classic', hasWaterfallSides: false, overhangDepth: cfg.overhangDepth ?? 180 }),
  ut_peninsula_bar: (cfg) => buildIsland({ ...cfg, hasWaterfallSides: false, overhangDepth: cfg.overhangDepth ?? 300 }),
  ut_tall_oven: buildTallOven,
  ut_tall_pantry: buildTallPantry,
  ut_tall_wardrobe: buildTallWardrobe,
  ut_patrin: buildPatrin,
  ut_base_standard: buildBaseStandard,
  ut_base_drawers: buildBaseDrawers,
  ut_base_combo: buildBaseCombo,
  ut_base_sink: buildBaseSink,
  ut_base_gola: buildBaseGola,
  ut_corner_base: buildCornerBase,
  ut_basket: buildBasket,
  ut_wall_standard: buildWallStandard,
  ut_wall_lift: buildWallLift,
  ut_wall_drainer: buildWallDrainer,
  ut_wall_glass: buildWallGlass,
  ut_wall_twotier: buildWallTwoTier,
  ut_wall_curved_corner: buildWallCurvedCorner,
  ut_wall_alu_glass: buildWallAluGlass,
  ut_desk_office: buildDeskOffice,
  ut_desk_executive: buildDeskExecutive,
  ut_desk_l_shaped: buildDeskLShaped,
  ut_table_dining: buildTableDining,
  ut_table_meeting: buildTableMeeting,
  ut_table_bar: buildTableBar,
  ut_table_coffee: buildTableCoffee,
  ut_tv_console: buildTvConsole,
  ut_tv_wall: buildTvWall,
  ut_console_vanity: buildConsoleVanity,
  ut_bathroom_vanity: buildBathroomVanity,
  ut_shoe_cabinet: buildShoeCabinet,
  ut_reception_counter: buildReceptionCounter,
  ut_wardrobe_sliding: buildWardrobeSliding,
  ut_island_l_shape: buildIslandLShape,
};

export function buildUnitFromTemplate(templateId, override = {}, catalogs = null) {
  const builder = TEMPLATE_BUILDERS[templateId];
  if (!builder) throw new Error(`قالب یونیت «${templateId}» شناخته نشد`);

  const meta = (catalogs?.unitTemplates || []).find((t) => t.id === templateId) || {};

  const isArchedCoffee = templateId === 'ut_coffee_bar_arched';
  const rawHardwareScope = String(override.hardwareScope || 'WORKSHOP').trim().toUpperCase();
  const resolvedHardwareScope =
    rawHardwareScope === 'NONE' ||
    rawHardwareScope === 'INSTALLER' ||
    rawHardwareScope === 'ON_SITE' ||
    rawHardwareScope === 'WORKSHOP'
      ? rawHardwareScope
      : 'WORKSHOP';
  const isHardwareNone = resolvedHardwareScope === 'NONE';
  const omitWorkshopAssembly =
    isHardwareNone || resolvedHardwareScope === 'INSTALLER' || resolvedHardwareScope === 'ON_SITE';

  const cfg = {
    category: override.category || meta.category || (isArchedCoffee ? 'special' : 'base'),
    unitType: override.unitType || meta.unitType || (isArchedCoffee ? 'coffee_bar_arched' : 'base_standard'),
    frontType: override.frontType || meta.frontType || (isArchedCoffee ? 'glass' : 'door_double'),
    width: override.width ?? meta.defaultW ?? (isArchedCoffee ? 1200 : 800),
    height: override.height ?? meta.defaultH ?? (isArchedCoffee ? 2150 : 850),
    depth: override.depth ?? meta.defaultD ?? (isArchedCoffee ? 500 : 560),
    thickness: override.thickness ?? 18,
    baseMode: override.baseMode ?? 'legs_plinth',
    plinthHeight:
      override.baseMode === 'full_floor' || override.baseMode === 'floating'
        ? 0
        : (override.plinthHeight ?? 100),
    backType: override.backType ?? 'fiber_4',
    serviceVoidMm: override.serviceVoidMm ?? 0,
    utilities: Array.isArray(override.utilities) ? override.utilities : [],
    hardwareScope: resolvedHardwareScope,
    handleStyle: isHardwareNone ? 'none' : (override.handleStyle ?? (isArchedCoffee ? 'knob' : null)),
    hingeSide: override.hingeSide ?? 'left',
    coffeeStyle: override.coffeeStyle ?? (isArchedCoffee ? 'arched_glass' : 'modern_liner'),
    shelvesCount: override.shelvesCount ?? (isArchedCoffee ? 2 : 1),
    topConstruction: override.topConstruction ?? 'stretchers',
    // تنظیمات ساختار و اورلی Polyboard
    overlayMode:
      override.overlayMode ??
      override.cabDoorType ??
      (isArchedCoffee ? 'inset' : DEFAULT_POLYBOARD_CONSTRUCTION.overlayMode),
    overlayLeftMm: override.overlayLeftMm ?? DEFAULT_POLYBOARD_CONSTRUCTION.overlayLeftMm,
    overlayRightMm: override.overlayRightMm ?? DEFAULT_POLYBOARD_CONSTRUCTION.overlayRightMm,
    overlayTopMm: override.overlayTopMm ?? DEFAULT_POLYBOARD_CONSTRUCTION.overlayTopMm,
    overlayBottomMm: override.overlayBottomMm ?? DEFAULT_POLYBOARD_CONSTRUCTION.overlayBottomMm,
    centerGapMm: override.centerGapMm ?? DEFAULT_POLYBOARD_CONSTRUCTION.centerGapMm,
    insetGapMm: override.insetGapMm ?? override.cabDoorGap ?? DEFAULT_POLYBOARD_CONSTRUCTION.insetGapMm,
    topPriority: override.topPriority ?? DEFAULT_POLYBOARD_CONSTRUCTION.topPriority,
    bottomPriority: override.bottomPriority ?? DEFAULT_POLYBOARD_CONSTRUCTION.bottomPriority,
    backConstruction:
      override.backConstruction === 'overlay'
        ? 'overlay_nailed'
        : (override.backConstruction ?? DEFAULT_POLYBOARD_CONSTRUCTION.backConstruction),
    backGrooveDepthMm: override.backGrooveDepthMm ?? DEFAULT_POLYBOARD_CONSTRUCTION.backGrooveDepthMm,
    backGrooveOffsetMm: override.backGrooveOffsetMm ?? DEFAULT_POLYBOARD_CONSTRUCTION.backGrooveOffsetMm,
    backMaterialId: override.backMaterialId ?? override.panelOverrides?.back?.materialId ?? null,
    shelfSetbackMm: override.shelfSetbackMm ?? DEFAULT_POLYBOARD_CONSTRUCTION.shelfSetbackMm,
    cncBoring: override.cncBoring ?? DEFAULT_POLYBOARD_CONSTRUCTION.cncBoring,
    carcassMaterialId:
      override.carcassMaterialId ??
      (isArchedCoffee
        ? 'raw_18'
        : templateId === 'ut_bathroom_vanity' || templateId === 'ut_base_sink'
          ? 'pvc_16'
          : 'white_16'),
    doorMaterialId: override.doorMaterialId ?? (isArchedCoffee ? 'raw_18' : 'oak_18'),
    doorStyle: override.doorStyle ?? (isArchedCoffee ? 'glass' : 'flat'),
    finishId: override.finishId !== undefined ? override.finishId : (isArchedCoffee ? 'finish_polyurethane' : null),
    requiresVeneerPress: Boolean(override.requiresVeneerPress),
    drawerCount: override.drawerCount ?? (isArchedCoffee ? 2 : 3),
    hasPartition: override.hasPartition ?? false,
    backThickness:
      override.backThicknessMm ??
      override.backThickness ??
      (override.backType === 'mdf_20'
        ? 20
        : override.backType === 'mdf_16'
          ? 16
          : override.backType === 'fiber_6_removable'
            ? 6
            : isArchedCoffee
              ? 3
              : 4),
    // پارامترهای تخصصی یونیت‌های پیشرفته
    lowerHeight: override.lowerHeight ?? (isArchedCoffee ? 900 : 850),
    nicheHeight: override.nicheHeight ?? 550,
    upperDepth: override.upperDepth ?? (isArchedCoffee ? 320 : 360),
    lowerFrontType: override.lowerFrontType ?? 'drawers',
    upperFrontType: override.upperFrontType ?? (templateId === 'ut_wall_twotier' ? 'lift' : 'door_double'),
    hasLedLiner: override.hasLedLiner ?? true,
    hasCupShelf: override.hasCupShelf ?? true,
    fridgeWidth: override.fridgeWidth,
    fridgeHeight: override.fridgeHeight ?? 1790,
    sideClearance: override.sideClearance ?? 25,
    topClearance: override.topClearance ?? 50,
    ductDiameter: override.ductDiameter ?? 150,
    hasDuctCutout: override.hasDuctCutout ?? true,
    doorOverhang: override.doorOverhang ?? 30,
    overhangDepth: override.overhangDepth ?? 300,
    hasWaterfallSides: override.hasWaterfallSides,
    backPanelStyle: override.backPanelStyle ?? 'fluted_panel',
    ovenCavityHeight: override.ovenCavityHeight ?? 600,
    microCavityHeight: override.microCavityHeight ?? 400,
    golaProfile: override.golaProfile ?? 'L',
    hasUnderCabinetLed: override.hasUnderCabinetLed ?? false,
    upperTierDepth: override.upperTierDepth ?? 560,
    upperTierHeight: override.upperTierHeight ?? 400,
    lowerTierHeight: override.lowerTierHeight ?? 550,
    countertopMaterialId: override.countertopMaterialId ?? null,
    backsplashMaterialId: override.backsplashMaterialId ?? null,
    grainDirection: override.grainDirection ?? 'vertical',
  };

  const result = applyUnitLuxuryOverrides(builder(cfg), cfg);

  const matById = new Map((catalogs?.materials || []).map((m) => [m.id, m]));
  result.parts.forEach((p) => {
    const m = matById.get(p.materialId);
    p.material = m?.label || p.material || p.materialId;
    p.unitWidth = cfg.width;
    p.unitHeight = cfg.height;
    p.unitDepth = cfg.depth;
    p.grainDirection = cfg.grainDirection || 'vertical';
    const isBackFiber = p.role === 'back_panel' || p.materialId === 'fiber_4' || (p.thickness && p.thickness <= 4);
    if (!isBackFiber) {
      if (cfg.finishId && !p.finishId && (p.isDoor || p.role === 'door' || p.role === 'drawer_front' || p.role === 'countertop')) {
        p.finishId = cfg.finishId;
      }
      if (cfg.requiresVeneerPress && (p.isDoor || p.role === 'door' || p.role === 'drawer_front' || p.role === 'countertop')) {
        p.requiresVeneerPress = true;
      }
    }
    p.hardwareScope = cfg.hardwareScope;
    if (omitWorkshopAssembly) {
      p.omitAssembly = true;
    }
    // تولید مسیر قطعی و دلایل فارسی CNC و کدهای استاندارد کاردو ERP برای تک‌تک قطعات
    const evalRes = evaluatePartRouting(p);
    p.hasCNC = evalRes.hasCNC;
    p.isCnc = evalRes.hasCNC;
    p.cncReasons = evalRes.cncReasons;
    p.canonicalStationCodes = evalRes.canonicalStationCodes;
    p.productionRoute = evalRes.route;
    p.nextStation = getNextStation(evalRes.route);
  });

  // انتخاب خودکار نوع خم لولای بلوم (ساده / نیم‌خم / تمام‌خم) بر اساس اورلی
  const hingeCranking = selectBlumHingeCranking(cfg.overlayMode, {
    thickness: cfg.thickness || 18,
    overlayLeftMm: cfg.overlayLeftMm,
    overlayRightMm: cfg.overlayRightMm,
    hingeSide: cfg.hingeSide || 'left',
  });

  const hwById = new Map((catalogs?.hardware || []).map((h) => [h.id, h]));
  const hardwareList = isHardwareNone
    ? []
    : (result.hardware || [])
        .filter((h) => (h.qty || 0) > 0)
        .map((h) => {
          const resolvedId = h.id === 'hw_hinge' ? hingeCranking.id : h.id;
          const def = hwById.get(resolvedId) || hwById.get(h.id);
          const isStandardHinge = h.id === 'hw_hinge';
          return {
            id: resolvedId,
            label: def?.label || (isStandardHinge ? hingeCranking.labelFa : resolvedId),
            code: def?.code || (isStandardHinge ? hingeCranking.code : ''),
            unit: def?.unit || 'عدد',
            price: def?.price ?? 0,
            qty: h.qty,
            ...(isStandardHinge ? { cranking: hingeCranking.cranking, crankingMm: hingeCranking.crankingMm } : {}),
          };
        });

  const totalHinges = isHardwareNone
    ? 0
    : hardwareList
        .filter((h) => h.id === 'hw_hinge' || h.id === 'hw_hinge_half' || h.id === 'hw_hinge_inset' || h.id === 'hw_hinge_165')
        .reduce((sum, h) => sum + (Number(h.qty) || 0), 0);

  const totals = summarizeParts(result.parts);

  // ملزومات کارگاهی و مصرفی تولید (لوازم مورد نیاز کارگاه)
  const accessoriesList = buildWorkshopAccessories(result.parts, hardwareList, totals, cfg);

  // خلاصه روند تولید در سطح یونیت
  const stationSet = new Map();
  result.parts.forEach((p) => {
    (p.productionRoute || []).forEach((st) => {
      if (st.active) {
        stationSet.set(st.id, {
          id: st.id,
          code: st.code,
          title: st.title,
          partsCount: (stationSet.get(st.id)?.partsCount || 0) + (p.count || 1),
        });
      }
    });
  });

  return {
    templateId,
    label: meta.label || templateId,
    config: cfg,
    hardwareScope: cfg.hardwareScope,
    handleStyle: cfg.handleStyle,
    totalHinges,
    parts: result.parts,
    hardwareList,
    accessoriesList,
    notes: result.notes || [],
    zones: result.zones || [],
    blumReport: {
      ...(result.blumReport || {}),
      hingeCranking,
    },
    polyboardSummary: {
      overlayMode: cfg.overlayMode,
      topPriority: cfg.topPriority,
      bottomPriority: cfg.bottomPriority,
      topConstruction: cfg.topConstruction,
      backConstruction: cfg.backConstruction,
      shelfSetbackMm: cfg.shelfSetbackMm,
      hingeCranking,
    },
    productionSummary: [...stationSet.values()],
    totals,
    grainDirection: cfg.grainDirection || 'vertical',
  };
}

function buildWorkshopAccessories(parts, hardwareList, totals, cfg) {
  const list = [];
  const pieces = totals.pieceCount || 1;
  const isHardwareNone = String(cfg.hardwareScope || 'WORKSHOP').toUpperCase() === 'NONE';
  if (!isHardwareNone) {
    list.push({ name: 'پیچ ام‌دی‌اف ۳.۵×۵۰ و مونتاژ بدنه', qty: pieces * 4, unit: 'عدد' });
    list.push({ name: 'دوبل چوبی و چسب مونتاژ', qty: pieces * 2, unit: 'عدد' });
  }
  if (totals.pvcMeters > 0) {
    list.push({ name: 'نوار PVC + گرانول چسب هات‌ملت', qty: Number((totals.pvcMeters * 1.15).toFixed(1)), unit: 'متر' });
  }
  if (parts.some((p) => p.role === 'door' && (p.styleId === 'glass' || p.hasGlassRebate))) {
    list.push({ name: 'شیشه سکوریت ۴ میل دودی / سندبلاست', qty: 1, unit: 'پانل' });
  }
  if (parts.some((p) => p.hasLightLiner)) {
    list.push({ name: 'دیفیوزر پلکسی لاینر + سیم‌کشی ۱۲ ولت', qty: 1, unit: 'ست' });
  }
  if (parts.some((p) => p.isMiter45)) {
    list.push({ name: 'چسب پلی‌اورتان و چسب نواری مهار فارسی‌بر ۴۵°', qty: 1, unit: 'ست' });
  }
  if (cfg.unitType === 'base_sink') {
    list.push({ name: 'نوار آب‌بندی آلومینیومی و سیلیکون ضدقارچ', qty: 1, unit: 'ست' });
  }
  list.push({ name: 'فوم ضربه‌گیر و سلفون بسته‌بندی', qty: Math.max(1, Math.ceil(totals.areaM2)), unit: 'متر' });
  return list;
}

export function summarizeParts(parts = []) {
  let areaM2 = 0;
  let pvcMeters = 0;
  const byMaterial = {};
  parts.forEach((p) => {
    const pieces = p.count || 1;
    const a = ((p.length || 0) * (p.width || 0) * pieces) / 1_000_000;
    areaM2 += a;
    byMaterial[p.materialId] = (byMaterial[p.materialId] || 0) + a;
    if (Array.isArray(p.edges) && p.edges.length) {
      const per = (2 * ((p.length || 0) + (p.width || 0))) / 1000;
      const frac = p.edges.length / 4;
      pvcMeters += per * frac * pieces;
    }
  });
  return {
    areaM2: Number(areaM2.toFixed(3)),
    pvcMeters: Number(pvcMeters.toFixed(1)),
    byMaterial,
    pieceCount: parts.reduce((a, p) => a + (p.count || 1), 0),
    doorCount: parts.filter((p) => p.isDoor).reduce((a, p) => a + (p.count || 1), 0),
  };
}

export function listTemplates(catalogs = null) {
  const templates = catalogs?.unitTemplates?.length
    ? catalogs.unitTemplates
    : Object.keys(TEMPLATE_BUILDERS).map((id) => ({ id, label: id, active: true }));
  return templates.filter((t) => t.active !== false && TEMPLATE_BUILDERS[t.id]);
}
