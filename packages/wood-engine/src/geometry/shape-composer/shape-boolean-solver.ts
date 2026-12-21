import { z } from 'zod';
import type { DfmIssue, DfmStatus } from '../../validation/dfm.js';
import {
  type CabinetCalcSettings,
  defaultCabinetCalcSettings,
} from '../../workshop-standards/cabinet-calc.js';
import { developCurveSkin } from '../../manufacturing/layer-development.js';
import type { StudioRow } from '../../studio-draft.js';
import {
  type PolyarcGeom,
  polyarcGeomSchema,
  computePolyarcAreaMm2,
  computePolyarcBounds,
  computePolyarcMetrics,
  samplePolyarcPoints,
  transformPolyarc,
} from './shape-library.js';

export const shapeBooleanOpSchema = z.enum([
  'SUBTRACT',
  'ADD',
  'INTERSECT',
  'FRAME',
  'INDEPENDENT',
]);
export type ShapeBooleanOp = z.infer<typeof shapeBooleanOpSchema>;

export const shapeHostKindSchema = z.enum([
  'SHAPE_CANVAS',
  'COFFEE_BAR',
  'ISLAND',
  'HOOD',
  'DOOR_PANEL',
]);
export type ShapeHostKind = z.infer<typeof shapeHostKindSchema>;

export const shapeSkinMethodSchema = z.enum([
  '5+3',
  '3+3+3',
  'Kerf 16+3',
  'SEGMENTED_FACETED',
]);
export type ShapeSkinMethod = z.infer<typeof shapeSkinMethodSchema>;

export const shapeLayerSpecSchema = z.strictObject({
  id: z.string().trim().min(1),
  nameFa: z.string().trim().min(1),
  op: shapeBooleanOpSchema,
  visible: z.boolean().default(true),
  locked: z.boolean().default(false),
  xMm: z.number().finite(),
  yMm: z.number().finite(),
  widthMm: z.number().positive(),
  heightMm: z.number().positive(),
  rotDeg: z.number().finite().default(0),
  depthMode: z.enum(['THROUGH', 'BLIND']).default('THROUGH'),
  blindDepthMm: z.number().positive().optional(),
  skinMethod: shapeSkinMethodSchema.default('5+3'),
  normGeom: polyarcGeomSchema,
});
export type ShapeLayerSpec = z.infer<typeof shapeLayerSpecSchema>;

export const shapeDocumentSpecSchema = z.strictObject({
  id: z.string().trim().min(1),
  titleFa: z.string().trim().min(1),
  kind: shapeHostKindSchema,
  widthMm: z.number().positive(),
  depthMm: z.number().positive(),
  heightMm: z.number().positive(),
  fixedOverallWidth: z.boolean().default(true),
  lockLeftCabinet: z.boolean().default(false),
  lockRightCabinet: z.boolean().default(false),
  canvasShapeName: z.string().trim().min(1).default('شکل سفارشی'),
  canvasGeom: polyarcGeomSchema,
  layers: z.array(shapeLayerSpecSchema),
  sourceProjectId: z.string().trim().min(1).optional(),
});
export type ShapeDocumentSpec = z.infer<typeof shapeDocumentSpecSchema>;

export const SHAPE_OP_META: Record<
  ShapeBooleanOp,
  { labelFa: string; shortFa: string; descriptionFa: string }
> = {
  SUBTRACT: {
    labelFa: 'کسر از حجم اصلی',
    shortFa: 'کسر',
    descriptionFa: 'به اندازه این شکل از حجم اصلی کم و حفر می‌شود؛ قطعات زیرین و پوسته پوشاننده خودکار تنظیم می‌شوند.',
  },
  ADD: {
    labelFa: 'افزودن به حجم اصلی',
    shortFa: 'افزودن',
    descriptionFa: 'شکل پیست‌شده به حجم اصلی الحاق و یکپارچه می‌شود (مناسب پیشانی هود و برآمدگی کانتر).',
  },
  INTERSECT: {
    labelFa: 'اشتراک دو شکل',
    shortFa: 'اشتراک',
    descriptionFa: 'فقط فصل مشترک شکل اصلی و شکل پیست‌شده باقی می‌ماند.',
  },
  FRAME: {
    labelFa: 'قاب و شیار سطحی',
    shortFa: 'قاب',
    descriptionFa: 'فقط روی سطح نما قرار می‌گیرد (قاب شیشه‌خور، شیار CNC یا کانال نور مخفی بدون حذف کل عمق).',
  },
  INDEPENDENT: {
    labelFa: 'قطعه مستقل',
    shortFa: 'مستقل',
    descriptionFa: 'بدون تغییر در حجم اصلی، به‌صورت یک لایه مستقل وارد همین تب می‌شود.',
  },
};

export const SHAPE_SKIN_SPECS: Record<
  ShapeSkinMethod,
  { labelFa: string; minRadiusMm: number; totalThicknessMm: number }
> = {
  '5+3': { labelFa: '۵+۳ دولایه', minRadiusMm: 150, totalThicknessMm: 8 },
  '3+3+3': { labelFa: '۳+۳+۳ سه‌لایه', minRadiusMm: 80, totalThicknessMm: 9 },
  'Kerf 16+3': { labelFa: 'کرف ۱۶+۳', minRadiusMm: 120, totalThicknessMm: 19 },
  SEGMENTED_FACETED: { labelFa: 'لت‌دار چندوجهی', minRadiusMm: 60, totalThicknessMm: 18 },
};

export const HOOD_MOTOR_CLEARANCE = {
  widthMm: 540,
  depthMm: 280,
} as const;

export const MIN_STANDARD_DRAWER_DEPTH_MM = 350;

export interface ShapePartImpact {
  partName: string;
  badge: string;
  kind: ShapeBooleanOp | 'INFO';
  beforeText: string;
  afterText: string;
}

export interface ShapeSkinLayerBom {
  layerId: string;
  shapeNameFa: string;
  skinMethod: ShapeSkinMethod;
  layerIndex: number;
  thicknessMm: number;
  developedLengthMm: number;
  ribCount: number;
  kerfGrooveCount: number;
}

export interface SolvedCoffeeBarShelf {
  index: number;
  elevationMm: number;
  originalWidthMm: number;
  trimmedWidthMm: number;
  removed: boolean;
}

export interface SolvedIslandUnit {
  id: 'LEFT' | 'MIDDLE' | 'RIGHT';
  nameFa: string;
  xMinMm: number;
  xMaxMm: number;
  widthMm: number;
  originalDepthMm: number;
  trimmedDepthMm: number;
  hasDrawer: boolean;
}

export interface SolvedHoodLayout {
  totalWidthMm: number;
  leftCabinetWidthMm: number;
  centerHoodWidthMm: number;
  rightCabinetWidthMm: number;
  netMotorWidthMm: number;
  netMotorDepthMm: number;
}

export interface ShapeDocumentSolveResult {
  status: DfmStatus;
  issues: DfmIssue[];
  impacts: ShapePartImpact[];
  skinBom: ShapeSkinLayerBom[];
  totalAreaM2: number;
  netAreaM2: number;
  coffeeBarShelves?: SolvedCoffeeBarShelf[];
  islandUnits?: SolvedIslandUnit[];
  hoodLayout?: SolvedHoodLayout;
}

const round1 = (v: number): number => Math.round((v + Number.EPSILON) * 10) / 10;
const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;

function computeShapeSkinBomForLayer(
  layer: ShapeLayerSpec,
  hostHeightMm: number,
  worldGeom: PolyarcGeom,
  metrics: { perimeterMm: number; curvedLengthMm: number; minRadiusMm: number },
  curvatureDir: 'CONVEX' | 'CONCAVE',
): ShapeSkinLayerBom[] {
  const effectiveRadius = Number.isFinite(metrics.minRadiusMm) && metrics.minRadiusMm > 20
    ? metrics.minRadiusMm
    : 300;
  const effectiveArcLen = metrics.curvedLengthMm > 10 ? metrics.curvedLengthMm : metrics.perimeterMm;
  const sweepDeg = Math.max(10, Math.min(350, ((effectiveArcLen / effectiveRadius) * 180) / Math.PI));

  const skinInput =
    layer.skinMethod === 'SEGMENTED_FACETED'
      ? ({ method: 'SEGMENTED_FACETED', segmentCount: 6, segmentThicknessMm: 18 } as const)
      : ({ method: layer.skinMethod } as const);

  const skinRes = developCurveSkin({
    finishedRadiusMm: effectiveRadius,
    sweepDeg,
    curvatureDirection: curvatureDir,
    skin: skinInput,
  });

  const ribCount = Math.max(2, Math.ceil(hostHeightMm / 400) + 1);
  if (skinRes.status === 'OK') {
    return skinRes.layers.map(l => ({
      layerId: layer.id,
      shapeNameFa: layer.nameFa,
      skinMethod: layer.skinMethod,
      layerIndex: l.layerIndex,
      thicknessMm: l.thicknessMm,
      developedLengthMm: round1(
        Math.max(50, effectiveArcLen + (l.neutralAxisRadiusMm - effectiveRadius) * ((sweepDeg * Math.PI) / 180)),
      ),
      ribCount,
      kerfGrooveCount: l.layerIndex === 1 && skinRes.kerf ? skinRes.kerf.grooveCount : 0,
    }));
  }

  // Fallback estimate when radius is below skin stack (DFM error already emitted)
  const spec = SHAPE_SKIN_SPECS[layer.skinMethod];
  return [
    {
      layerId: layer.id,
      shapeNameFa: layer.nameFa,
      skinMethod: layer.skinMethod,
      layerIndex: 0,
      thicknessMm: spec.totalThicknessMm,
      developedLengthMm: round1(effectiveArcLen),
      ribCount,
      kerfGrooveCount: 0,
    },
  ];
}

export function solveShapeDocument(
  doc: ShapeDocumentSpec,
  cabinetCalc: CabinetCalcSettings = defaultCabinetCalcSettings(),
): ShapeDocumentSolveResult {
  const issues: DfmIssue[] = [];
  const impacts: ShapePartImpact[] = [];
  const skinBom: ShapeSkinLayerBom[] = [];
  const visibleLayers = doc.layers.filter(l => l.visible);

  const boardT = cabinetCalc.units.boardThicknessMm;
  const topT = cabinetCalc.units.countertopThicknessMm;
  const baseCarcassD = cabinetCalc.units.baseDepthMm;
  const glassClearance = cabinetCalc.doors.glassClearanceMm;
  const ledW = cabinetCalc.accessoriesAndLighting.ledChannelWidthMm;
  const ledD = cabinetCalc.accessoriesAndLighting.ledChannelDepthMm;

  const isPlan = doc.kind === 'ISLAND' || doc.kind === 'HOOD';
  const hostSpanY = isPlan ? doc.depthMm : doc.heightMm;
  const totalAreaM2 = doc.kind === 'SHAPE_CANVAS'
    ? round2(computePolyarcAreaMm2(doc.canvasGeom) / 1_000_000)
    : round2((doc.widthMm * hostSpanY) / 1_000_000);
  let netAreaM2 = totalAreaM2;

  let coffeeBarShelves: SolvedCoffeeBarShelf[] | undefined;
  let islandUnits: SolvedIslandUnit[] | undefined;
  let hoodLayout: SolvedHoodLayout | undefined;

  if (doc.kind === 'SHAPE_CANVAS') {
    const m = computePolyarcMetrics(doc.canvasGeom);
    const b = computePolyarcBounds(doc.canvasGeom);
    impacts.push({
      partName: doc.canvasShapeName,
      badge: 'شکل پایه',
      kind: 'INFO',
      beforeText: `${Math.round(b.widthMm)}×${Math.round(b.heightMm)} mm`,
      afterText: `محیط ${round1(m.perimeterMm)} mm`,
    });
    if (Number.isFinite(m.minRadiusMm) && m.minRadiusMm < SHAPE_SKIN_SPECS['5+3'].minRadiusMm) {
      issues.push({
        code: 'SHAPE_RADIUS_BELOW_SKIN_MIN',
        severity: 'WARNING',
        message: `حداقل شعاع شکل پایه (${Math.round(m.minRadiusMm)}mm) کمتر از حداقل مجاز لمینیت ۵+۳ (${SHAPE_SKIN_SPECS['5+3'].minRadiusMm}mm) است.`,
        anchor: { field: 'canvasGeom' },
      });
    }
  } else if (doc.kind === 'COFFEE_BAR') {
    const innerW = Math.max(100, doc.widthMm - 2 * boardT);
    const shelfElevations = [1200, 1520, 1820];
    coffeeBarShelves = shelfElevations.map((elevationMm, index) => ({
      index,
      elevationMm,
      originalWidthMm: innerW,
      trimmedWidthMm: innerW,
      removed: false,
    }));

    impacts.push({
      partName: 'بدنه کافی‌بار',
      badge: 'پایه',
      kind: 'INFO',
      beforeText: `${doc.widthMm}×${doc.heightMm}×${doc.depthMm}`,
      afterText: `دهانه داخلی ${innerW} mm`,
    });

    for (const l of visibleLayers) {
      if (l.op !== 'SUBTRACT') continue;
      const wg = transformPolyarc(l.normGeom, l);
      const pts = samplePolyarcPoints(wg, 14);
      const b = computePolyarcBounds(wg);
      const metrics = computePolyarcMetrics(wg);
      const areaM2 = round2(metrics.areaMm2 / 1_000_000);
      netAreaM2 = round2(Math.max(0.1, netAreaM2 - areaM2));

      impacts.push({
        partName: `پیشانی جلو و عقب (${l.nameFa})`,
        badge: `کسر −${areaM2}m²`,
        kind: 'SUBTRACT',
        beforeText: `پانل ${doc.widthMm}×${doc.heightMm}`,
        afterText: `برش CNC ${Math.round(l.widthMm)}×${Math.round(l.heightMm)}`,
      });

      const localTopFromBase = doc.heightMm / 2 + b.maxY;
      const topThroatMm = doc.heightMm - localTopFromBase;
      if (topThroatMm < 80) {
        issues.push({
          code: 'ARCH_THROAT_THIN',
          severity: 'WARNING',
          message: `گلوگاه بالای طاق «${l.nameFa}» باریک است (${Math.round(topThroatMm)}mm).`,
          anchor: { field: 'layers' },
        });
      }

      // Intersect shelf lines (converted to host-centered Y coords) against subtracted contour
      coffeeBarShelves = coffeeBarShelves.map(sh => {
        const yLocal = sh.elevationMm - doc.heightMm / 2;
        if (yLocal < b.minY - 5 || yLocal > b.maxY + 5) return sh;
        const hits: number[] = [];
        for (let i = 0; i < pts.length; i++) {
          const p1 = pts[i]!;
          const p2 = pts[(i + 1) % pts.length]!;
          if ((p1.yMm <= yLocal && p2.yMm >= yLocal) || (p1.yMm >= yLocal && p2.yMm <= yLocal)) {
            if (Math.abs(p2.yMm - p1.yMm) > 1e-4) {
              const t = (yLocal - p1.yMm) / (p2.yMm - p1.yMm);
              hits.push(p1.xMm + t * (p2.xMm - p1.xMm));
            }
          }
        }
        if (hits.length >= 2) {
          const spanW = Math.max(0, Math.round(Math.max(...hits) - Math.min(...hits) - 2));
          if (spanW < 100) {
            return { ...sh, trimmedWidthMm: 0, removed: true };
          }
          if (spanW < sh.trimmedWidthMm) {
            return { ...sh, trimmedWidthMm: spanW, removed: false };
          }
        }
        return sh;
      });

      const skinLayers = computeShapeSkinBomForLayer(l, doc.depthMm, wg, metrics, 'CONCAVE');
      skinBom.push(...skinLayers);
      impacts.push({
        partName: `پوسته زیرطاق (${SHAPE_SKIN_SPECS[l.skinMethod].labelFa})`,
        badge: 'قطعه جدید',
        kind: 'ADD',
        beforeText: '—',
        afterText: `طول ${round1(metrics.curvedLengthMm || metrics.perimeterMm)}×${doc.depthMm} mm`,
      });
    }

    for (const sh of coffeeBarShelves) {
      if (sh.removed) {
        impacts.push({
          partName: `طبقه داخلی ${sh.index + 1} (${sh.elevationMm}mm)`,
          badge: 'حذف شد',
          kind: 'SUBTRACT',
          beforeText: `${sh.originalWidthMm} mm`,
          afterText: 'خارج از محدوده',
        });
      } else if (sh.trimmedWidthMm < sh.originalWidthMm - 4) {
        impacts.push({
          partName: `طبقه داخلی ${sh.index + 1} (${sh.elevationMm}mm)`,
          badge: `−${sh.originalWidthMm - sh.trimmedWidthMm} mm`,
          kind: 'SUBTRACT',
          beforeText: `${sh.originalWidthMm} mm`,
          afterText: `${sh.trimmedWidthMm} mm`,
        });
      }
    }
  } else if (doc.kind === 'ISLAND') {
    const hw = doc.widthMm / 2;
    const leftW = Math.round(doc.widthMm * 0.32);
    const midW = Math.round(doc.widthMm * 0.36);
    const rightW = doc.widthMm - leftW - midW;
    islandUnits = [
      { id: 'LEFT', nameFa: 'یونیت چپ', xMinMm: -hw, xMaxMm: -hw + leftW, widthMm: leftW, originalDepthMm: baseCarcassD, trimmedDepthMm: baseCarcassD, hasDrawer: false },
      { id: 'MIDDLE', nameFa: 'یونیت کشودار وسط', xMinMm: -hw + leftW, xMaxMm: -hw + leftW + midW, widthMm: midW, originalDepthMm: baseCarcassD, trimmedDepthMm: baseCarcassD, hasDrawer: true },
      { id: 'RIGHT', nameFa: 'یونیت راست', xMinMm: -hw + leftW + midW, xMaxMm: hw, widthMm: rightW, originalDepthMm: baseCarcassD, trimmedDepthMm: baseCarcassD, hasDrawer: false },
    ];

    for (const l of visibleLayers) {
      const wg = transformPolyarc(l.normGeom, l);
      const b = computePolyarcBounds(wg);
      const metrics = computePolyarcMetrics(wg);
      const areaM2 = round2(metrics.areaMm2 / 1_000_000);

      if (l.op === 'SUBTRACT') {
        netAreaM2 = round2(Math.max(0.2, netAreaM2 - areaM2));
        impacts.push({
          partName: `صفحه رویه (${topT} میل)`,
          badge: `−${areaM2}m²`,
          kind: 'SUBTRACT',
          beforeText: `${totalAreaM2} m²`,
          afterText: `${netAreaM2} m²`,
        });

        const frontEdgeY = -doc.depthMm / 2;
        const pts = samplePolyarcPoints(wg, 14);
        islandUnits = islandUnits.map(u => {
          let maxPenetration = 0;
          for (const p of pts) {
            if (p.xMm >= u.xMinMm - 4 && p.xMm <= u.xMaxMm + 4) {
              const pen = Math.max(0, p.yMm - frontEdgeY);
              if (pen > maxPenetration) maxPenetration = pen;
            }
          }
          if (maxPenetration <= 20) return u;
          const deduction = Math.max(0, Math.round(maxPenetration * 0.78));
          const trimmedDepthMm = Math.max(140, Math.min(u.trimmedDepthMm, u.originalDepthMm - deduction));
          return { ...u, trimmedDepthMm };
        });

        const skinLayers = computeShapeSkinBomForLayer(l, doc.heightMm - topT, wg, metrics, 'CONCAVE');
        skinBom.push(...skinLayers);
        impacts.push({
          partName: `پوسته پوشاننده (${SHAPE_SKIN_SPECS[l.skinMethod].labelFa})`,
          badge: 'قطعه جدید',
          kind: 'ADD',
          beforeText: '—',
          afterText: `${round1(metrics.curvedLengthMm || metrics.perimeterMm)}×${doc.heightMm - topT} mm`,
        });
      } else if (l.op === 'ADD') {
        netAreaM2 = round2(netAreaM2 + areaM2);
        impacts.push({
          partName: `صفحه رویه (${topT} میل)`,
          badge: `+${areaM2}m²`,
          kind: 'ADD',
          beforeText: `${totalAreaM2} m²`,
          afterText: `${netAreaM2} m²`,
        });
        const skinLayers = computeShapeSkinBomForLayer(l, doc.heightMm - topT, wg, metrics, 'CONVEX');
        skinBom.push(...skinLayers);
      }
      if (b.widthMm > doc.widthMm * 1.15) {
        issues.push({
          code: 'SHAPE_EXCEEDS_HOST_WIDTH',
          severity: 'WARNING',
          message: `عرض لایه «${l.nameFa}» از عرض جزیره بزرگ‌تر است.`,
          anchor: { field: 'layers' },
        });
      }
    }

    for (const u of islandUnits) {
      if (u.trimmedDepthMm < u.originalDepthMm) {
        impacts.push({
          partName: u.nameFa,
          badge: `−${u.originalDepthMm - u.trimmedDepthMm} mm عمق`,
          kind: 'SUBTRACT',
          beforeText: `عمق ${u.originalDepthMm} mm`,
          afterText: `عمق ${u.trimmedDepthMm} mm`,
        });
        if (u.hasDrawer && u.trimmedDepthMm < MIN_STANDARD_DRAWER_DEPTH_MM) {
          issues.push({
            code: 'DRAWER_DEPTH_INSUFFICIENT',
            severity: 'BLOCKED',
            message: `عمق ${u.nameFa} (${u.trimmedDepthMm}mm) برای ریل کشوی استاندارد (${MIN_STANDARD_DRAWER_DEPTH_MM}mm) کافی نیست.`,
            anchor: { field: 'layers' },
          });
        }
      }
    }

    if (impacts.length === 0) {
      impacts.push({
        partName: `صفحه رویه جزیره (${topT} میل)`,
        badge: 'پایه',
        kind: 'INFO',
        beforeText: `${doc.widthMm}×${doc.depthMm} mm`,
        afterText: `${totalAreaM2} m²`,
      });
    }
  } else if (doc.kind === 'HOOD') {
    const baseSideW = 600;
    const baseCenterW = Math.max(400, doc.widthMm - 2 * baseSideW);
    const activeHood = visibleLayers.find(l => l.op === 'ADD' || l.op === 'SUBTRACT');
    const centerW = activeHood ? Math.round(activeHood.widthMm) : baseCenterW;
    const delta = centerW - baseCenterW;

    let leftW = baseSideW;
    let rightW = baseSideW;
    let totalW = doc.widthMm;

    if (doc.fixedOverallWidth) {
      const freeLeft = doc.lockLeftCabinet ? 0 : 1;
      const freeRight = doc.lockRightCabinet ? 0 : 1;
      const freeCount = freeLeft + freeRight;
      if (freeCount === 0 && delta !== 0) {
        issues.push({
          code: 'HOOD_SIDE_CABINETS_LOCKED',
          severity: 'BLOCKED',
          message: 'هر دو کابینت دیواری چپ و راست قفل هستند و امکان تغییر عرض هلال هود در عرض کل ثابت وجود ندارد.',
          anchor: { field: 'fixedOverallWidth' },
        });
      } else if (freeCount > 0) {
        const share = delta / freeCount;
        if (freeLeft) leftW = Math.round(baseSideW - share);
        if (freeRight) rightW = Math.round(baseSideW - share);
      }
    } else {
      totalW = baseSideW + baseSideW + centerW;
    }

    if (leftW < 200 || rightW < 200) {
      issues.push({
        code: 'SIDE_CABINET_TOO_NARROW',
        severity: 'BLOCKED',
        message: `عرض کابینت کناری کمتر از حداقل استاندارد (200mm) شد (چپ: ${leftW}mm، راست: ${rightW}mm).`,
        anchor: { field: 'layers' },
      });
    }

    const skinT = activeHood ? SHAPE_SKIN_SPECS[activeHood.skinMethod].totalThicknessMm : 8;
    const netMotorW = Math.max(0, centerW - 2 * skinT);
    const netMotorD = activeHood
      ? activeHood.op === 'SUBTRACT'
        ? Math.max(0, doc.depthMm - activeHood.heightMm - skinT)
        : Math.max(0, doc.depthMm + activeHood.heightMm * 0.65 - skinT)
      : doc.depthMm - skinT;

    if (netMotorW < HOOD_MOTOR_CLEARANCE.widthMm || netMotorD < HOOD_MOTOR_CLEARANCE.depthMm) {
      issues.push({
        code: 'HOOD_MOTOR_COLLISION',
        severity: 'BLOCKED',
        message: `فضای داخلی هود (${Math.round(netMotorW)}×${Math.round(netMotorD)}mm) برای موتور هود (${HOOD_MOTOR_CLEARANCE.widthMm}×${HOOD_MOTOR_CLEARANCE.depthMm}mm) کافی نیست.`,
        anchor: { field: 'layers' },
      });
    }

    hoodLayout = {
      totalWidthMm: totalW,
      leftCabinetWidthMm: leftW,
      centerHoodWidthMm: centerW,
      rightCabinetWidthMm: rightW,
      netMotorWidthMm: round1(netMotorW),
      netMotorDepthMm: round1(netMotorD),
    };

    impacts.push({
      partName: 'کابینت دیواری چپ',
      badge: leftW === baseSideW ? 'بدون تغییر' : `${leftW - baseSideW > 0 ? '+' : ''}${leftW - baseSideW} mm`,
      kind: leftW < baseSideW ? 'SUBTRACT' : leftW > baseSideW ? 'ADD' : 'INFO',
      beforeText: `${baseSideW} mm`,
      afterText: `${leftW} mm`,
    });
    impacts.push({
      partName: 'کابینت دیواری راست',
      badge: rightW === baseSideW ? 'بدون تغییر' : `${rightW - baseSideW > 0 ? '+' : ''}${rightW - baseSideW} mm`,
      kind: rightW < baseSideW ? 'SUBTRACT' : rightW > baseSideW ? 'ADD' : 'INFO',
      beforeText: `${baseSideW} mm`,
      afterText: `${rightW} mm`,
    });
    if (activeHood) {
      const wg = transformPolyarc(activeHood.normGeom, activeHood);
      const metrics = computePolyarcMetrics(wg);
      const skinLayers = computeShapeSkinBomForLayer(
        activeHood,
        doc.heightMm,
        wg,
        metrics,
        activeHood.op === 'SUBTRACT' ? 'CONCAVE' : 'CONVEX',
      );
      skinBom.push(...skinLayers);
      impacts.push({
        partName: `کاور هلال هود (${SHAPE_SKIN_SPECS[activeHood.skinMethod].labelFa})`,
        badge: SHAPE_OP_META[activeHood.op].shortFa,
        kind: activeHood.op,
        beforeText: `دهانه ${baseCenterW} mm`,
        afterText: `${centerW}×${Math.round(activeHood.heightMm)} mm`,
      });
    }
  } else {
    // DOOR_PANEL
    impacts.push({
      partName: `پنل درب CNC (${doc.depthMm} میل)`,
      badge: 'پایه',
      kind: 'INFO',
      beforeText: `${doc.widthMm}×${doc.heightMm} mm`,
      afterText: `${totalAreaM2} m²`,
    });
  }

  // Common layer checks (FRAME glass/LED, INTERSECT, INDEPENDENT, min bending radius)
  for (const l of visibleLayers) {
    const wg = transformPolyarc(l.normGeom, l);
    const metrics = computePolyarcMetrics(wg);
    if (l.op === 'FRAME') {
      const glassW = Math.max(40, Math.round(l.widthMm - 2 * glassClearance));
      const glassH = Math.max(40, Math.round(l.heightMm - 2 * glassClearance));
      impacts.push({
        partName: `قاب و شیار سطحی (${l.nameFa})`,
        badge: 'سطحی',
        kind: 'FRAME',
        beforeText: '—',
        afterText: `شیشه ${glassW}×${glassH} · LED ${round2(metrics.perimeterMm / 1000)}m (${ledW}×${ledD})`,
      });
    } else if (l.op === 'INTERSECT') {
      impacts.push({
        partName: `اشتراک هندسی (${l.nameFa})`,
        badge: 'اشتراک',
        kind: 'INTERSECT',
        beforeText: '—',
        afterText: `${Math.round(l.widthMm)}×${Math.round(l.heightMm)} mm`,
      });
    } else if (l.op === 'INDEPENDENT') {
      impacts.push({
        partName: `قطعه مستقل (${l.nameFa})`,
        badge: 'مستقل',
        kind: 'INDEPENDENT',
        beforeText: '—',
        afterText: `${Math.round(l.widthMm)}×${Math.round(l.heightMm)} mm`,
      });
    }

    if (
      (l.op === 'ADD' || l.op === 'SUBTRACT') &&
      doc.kind !== 'DOOR_PANEL' &&
      Number.isFinite(metrics.minRadiusMm) &&
      metrics.minRadiusMm < SHAPE_SKIN_SPECS[l.skinMethod].minRadiusMm
    ) {
      issues.push({
        code: 'MIN_BEND_RADIUS_VIOLATION',
        severity: 'WARNING',
        message: `لایه «${l.nameFa}»: حداقل شعاع (${Math.round(metrics.minRadiusMm)}mm) کمتر از مجاز ${SHAPE_SKIN_SPECS[l.skinMethod].labelFa} (${SHAPE_SKIN_SPECS[l.skinMethod].minRadiusMm}mm) است.`,
        anchor: { field: 'layers' },
      });
    }
  }

  const status: DfmStatus = issues.some(i => i.severity === 'BLOCKED')
    ? 'BLOCKED'
    : issues.length > 0
      ? 'WARNING'
      : 'OK';

  return {
    status,
    issues,
    impacts,
    skinBom,
    totalAreaM2,
    netAreaM2,
    ...(coffeeBarShelves ? { coffeeBarShelves } : {}),
    ...(islandUnits ? { islandUnits } : {}),
    ...(hoodLayout ? { hoodLayout } : {}),
  };
}

/**
 * Exports the ShapeDocumentSpec as an AutoCAD-compatible DXF with real LWPOLYLINE bulge group code 42.
 * Internal Y-up left-normal bulge signs are inverted to match AutoCAD CCW DXF convention.
 */
export function exportShapeDocumentDxf(doc: ShapeDocumentSpec): string {
  const lines: string[] = [
    '0', 'SECTION',
    '2', 'HEADER',
    '9', '$INSUNITS', '70', '4',
    '0', 'ENDSEC',
    '0', 'SECTION',
    '2', 'ENTITIES',
  ];

  const writePoly = (layerName: string, geom: PolyarcGeom) => {
    lines.push('0', 'LWPOLYLINE', '8', layerName, '90', String(geom.nodes.length), '70', geom.closed ? '1' : '0');
    const segCount = geom.closed ? geom.nodes.length : Math.max(0, geom.nodes.length - 1);
    for (let i = 0; i < geom.nodes.length; i++) {
      const n = geom.nodes[i]!;
      lines.push('10', round2(n.xMm).toFixed(2));
      lines.push('20', round2(n.yMm).toFixed(2));
      const dxfBulge = -(geom.segments[i]?.bulge ?? 0);
      if (i < segCount && Math.abs(dxfBulge) > 1e-5) {
        lines.push('42', dxfBulge.toFixed(6));
      }
    }
  };

  if (doc.kind === 'SHAPE_CANVAS') {
    writePoly('SHAPE_BASE', doc.canvasGeom);
  } else {
    const hw = doc.widthMm / 2;
    const hh = (doc.kind === 'ISLAND' || doc.kind === 'HOOD' ? doc.depthMm : doc.heightMm) / 2;
    writePoly('HOST_OUTLINE', {
      nodes: [
        { xMm: -hw, yMm: -hh },
        { xMm: hw, yMm: -hh },
        { xMm: hw, yMm: hh },
        { xMm: -hw, yMm: hh },
      ],
      segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: 0 }, { bulge: 0 }],
      closed: true,
    });
  }

  for (const l of doc.layers) {
    if (!l.visible) continue;
    writePoly(`OP_${l.op}`, transformPolyarc(l.normGeom, l));
  }

  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n');
}

/**
 * Converts a ShapeDocumentSpec into a compilable StudioRow for DoorFacadeStudio's main project draft.
 */
export function convertShapeDocumentToStudioRow(
  doc: ShapeDocumentSpec,
  opts?: { rowId?: string; rowOrder?: number; thicknessMm?: number },
): StudioRow {
  const rowId = opts?.rowId ?? `shape-row-${doc.id}`;
  const rowOrder = opts?.rowOrder ?? 0;
  const thicknessMm = opts?.thicknessMm ?? 18;
  const visibleLayers = doc.layers.filter(l => l.visible);
  const primaryCurveLayer = visibleLayers.find(l => l.op === 'ADD' || l.op === 'SUBTRACT');

  if (doc.kind === 'HOOD' || (doc.kind === 'COFFEE_BAR' && primaryCurveLayer)) {
    const chordMm = Math.max(200, Math.round(primaryCurveLayer?.widthMm ?? Math.min(900, doc.widthMm * 0.7)));
    const sagittaMm = Math.max(80, Math.round(Math.min(chordMm * 0.45, (primaryCurveLayer?.heightMm ?? 260) * 0.5)));
    const radiusMm = Math.round((chordMm * chordMm) / (8 * sagittaMm) + sagittaMm / 2);
    const skinMethod = primaryCurveLayer?.skinMethod ?? '5+3';
    const skinSpec =
      skinMethod === 'SEGMENTED_FACETED'
        ? { method: 'SEGMENTED_FACETED' as const, segmentCount: 6, segmentThicknessMm: thicknessMm }
        : { method: skinMethod };

    return {
      studioRowId: rowId,
      rowOrder,
      label: doc.titleFa,
      quantity: 1,
      kind: 'CURVE_ARCH',
      spec: {
        partName: doc.titleFa,
        materialId: 'mdf_raw_3',
        materialType: 'ام‌دی‌اف خام خم‌شو',
        curveArchSpec: {
          kind: doc.kind === 'COFFEE_BAR' ? 'CONCAVE_ARCH' : 'SINGLE_EDGE',
          heightMm: doc.heightMm,
          arc: {
            geometryMode: 'CHORD_SAGITTA',
            chordMm,
            sagittaMm,
            finishedRadiusMm: radiusMm,
            curveStartMm: 0,
            curveEndMm: chordMm,
            curvatureDirection: doc.kind === 'COFFEE_BAR' ? 'CONCAVE' : 'CONVEX',
            skin: skinSpec,
          },
          seams: {
            minStaggerMm: 300,
            support: 'VERTICAL_STUD_CENTER',
          },
          generateSubstructure: true,
        },
      },
    };
  }

  // FLAT_PANEL fallback (safe for DOOR_PANEL, SHAPE_CANVAS, and ISLAND tabletop CNC export)
  const panelW = Math.max(120, Math.round(doc.kind === 'SHAPE_CANVAS' ? Math.max(400, computePolyarcBounds(doc.canvasGeom).widthMm) : doc.widthMm));
  const panelH = Math.max(120, Math.round(doc.kind === 'ISLAND' ? doc.depthMm : doc.kind === 'SHAPE_CANVAS' ? Math.max(400, computePolyarcBounds(doc.canvasGeom).heightMm) : doc.heightMm));

  return {
    studioRowId: rowId,
    rowOrder,
    label: doc.titleFa,
    quantity: 1,
    kind: 'FLAT_PANEL',
    spec: {
      productCategory: doc.kind === 'DOOR_PANEL' ? 'DOOR' : 'PANEL',
      partName: doc.titleFa,
      widthMm: panelW,
      heightMm: panelH,
      thicknessMm: doc.kind === 'ISLAND' ? 36 : thicknessMm,
      materialId: 'mdf_raw_18',
      materialType: 'ام‌دی‌اف خام ۱۸ میل',
    },
  };
}
