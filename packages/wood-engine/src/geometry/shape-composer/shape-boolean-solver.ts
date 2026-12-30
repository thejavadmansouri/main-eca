import { z } from 'zod';
import type { DfmIssue, DfmStatus } from '../../validation/dfm.js';
import {
  type CabinetCalcSettings,
  defaultCabinetCalcSettings,
} from '../../workshop-standards/cabinet-calc.js';
import { developCurveSkin } from '../../manufacturing/layer-development.js';
import type { MaterialRole } from '../../offcut-matching/index.js';
import type {
  StudioCurveArchRowSpec,
  StudioFlatPanelSpec,
  StudioRow,
} from '../../studio-draft.js';
import type { FaceFeatureOp } from '../surface/face-features.js';
import type { PositiveVolumeOp } from '../surface/positive-volumes.js';
import type { StaveSurfaceSpec } from '../surface/surface-schema.js';
import {
  type PolyarcGeom,
  polyarcGeomSchema,
  clonePolyarcGeom,
  computePolyarcAreaMm2,
  computePolyarcBounds,
  computePolyarcMetrics,
  evalPolyarcSegment,
  normalizePolyarc,
  samplePolyarcPoints,
  scalePolyarcToBox,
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
  face: z.enum(['FRONT', 'BACK']).optional(),
  materialId: z.string().trim().min(1).optional(),
  materialType: z.string().trim().min(1).optional(),
  finish: z.string().trim().min(1).optional(),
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
  materialId: z.string().trim().min(1).optional(),
  materialType: z.string().trim().min(1).optional(),
  finish: z.string().trim().min(1).optional(),
  role: z.enum(['VISIBLE_FACADE', 'HIDDEN_SUBSTRUCTURE', 'LAMINATION_CORE']).optional(),
  productCategory: z.enum(['DOOR', 'DRAWER', 'PANEL', 'GENERAL']).optional(),
  layerId: z.string().trim().min(1).optional(),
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

const round3 = (v: number): number => Math.round((v + Number.EPSILON) * 1000) / 1000;

const DEFAULT_FLAT_MATERIAL_ID = 'mdf_raw_18';
const DEFAULT_FLAT_MATERIAL_TYPE = 'ام‌دی‌اف خام ۱۸ میل';
const DEFAULT_CURVE_MATERIAL_ID = 'mdf_raw_3';
const DEFAULT_CURVE_MATERIAL_TYPE = 'ام‌دی‌اف خام خم‌شو';

export interface ConvertShapeDocumentOptions {
  rowId?: string;
  rowOrder?: number;
  quantity?: number;
  thicknessMm?: number;
  materialId?: string;
  materialType?: string;
  finish?: string;
  role?: MaterialRole;
  productCategory?: 'DOOR' | 'DRAWER' | 'PANEL' | 'GENERAL';
  layerId?: string;
}

function cloneShapeLayer(layer: ShapeLayerSpec): ShapeLayerSpec {
  return {
    ...layer,
    normGeom: clonePolyarcGeom(layer.normGeom),
  };
}

function cloneShapeDocument(doc: ShapeDocumentSpec): ShapeDocumentSpec {
  return {
    ...doc,
    canvasGeom: clonePolyarcGeom(doc.canvasGeom),
    layers: doc.layers.map(cloneShapeLayer),
  };
}

function makeCenteredRectPolyarc(w: number, h: number): PolyarcGeom {
  const hw = w / 2;
  const hh = h / 2;
  return {
    nodes: [
      { xMm: -hw, yMm: -hh },
      { xMm: hw, yMm: -hh },
      { xMm: hw, yMm: hh },
      { xMm: -hw, yMm: hh },
    ],
    segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: 0 }, { bulge: 0 }],
    closed: true,
  };
}

function makeCenteredRoundedRectPolyarc(w: number, h: number, cornerRadiusMm: number): PolyarcGeom {
  const hw = w / 2;
  const hh = h / 2;
  const r = Math.max(0.5, Math.min(cornerRadiusMm, hw * 0.9, hh * 0.9));
  const k = -0.41421356;
  return {
    nodes: [
      { xMm: -hw + r, yMm: -hh },
      { xMm: hw - r, yMm: -hh },
      { xMm: hw, yMm: -hh + r },
      { xMm: hw, yMm: hh - r },
      { xMm: hw - r, yMm: hh },
      { xMm: -hw + r, yMm: hh },
      { xMm: -hw, yMm: hh - r },
      { xMm: -hw, yMm: -hh + r },
    ],
    segments: [
      { bulge: 0 },
      { bulge: k },
      { bulge: 0 },
      { bulge: k },
      { bulge: 0 },
      { bulge: k },
      { bulge: 0 },
      { bulge: k },
    ],
    closed: true,
  };
}

function makeCenteredCirclePolyarc(): PolyarcGeom {
  const k = -0.41421356;
  return {
    nodes: [
      { xMm: -0.5, yMm: 0 },
      { xMm: 0, yMm: -0.5 },
      { xMm: 0.5, yMm: 0 },
      { xMm: 0, yMm: 0.5 },
    ],
    segments: [{ bulge: k }, { bulge: k }, { bulge: k }, { bulge: k }],
    closed: true,
  };
}

function isRightAngleMultiple(rotDeg: number): boolean {
  const mod = ((rotDeg % 90) + 90) % 90;
  return mod < 1e-3 || Math.abs(mod - 90) < 1e-3;
}

function isCirclePolyarc(geom: PolyarcGeom): boolean {
  if (!geom.closed || geom.nodes.length < 3) return false;
  if (geom.segments.some(s => Math.abs(s.bulge) < 0.05)) return false;
  const b = computePolyarcBounds(geom);
  if (b.widthMm <= 1e-4 || b.heightMm <= 1e-4) return false;
  const maxDim = Math.max(b.widthMm, b.heightMm);
  if (Math.abs(b.widthMm - b.heightMm) / maxDim > 0.025) return false;
  const rExpected = (b.widthMm + b.heightMm) / 4;
  const pts = samplePolyarcPoints(geom, 12);
  if (pts.length < 6) return false;
  const tol = Math.max(0.05, rExpected * 0.025);
  for (const p of pts) {
    const d = Math.hypot(p.xMm - b.cx, p.yMm - b.cy);
    if (Math.abs(d - rExpected) > tol) return false;
  }
  return true;
}

function isAxisAlignedRectPolyarc(geom: PolyarcGeom): boolean {
  if (!geom.closed || geom.nodes.length !== 4) return false;
  if (geom.segments.some(s => Math.abs(s.bulge) > 1e-4)) return false;
  let prevHoriz: boolean | null = null;
  for (let i = 0; i < 4; i++) {
    const a = geom.nodes[i]!;
    const b = geom.nodes[(i + 1) % 4]!;
    const dx = Math.abs(b.xMm - a.xMm);
    const dy = Math.abs(b.yMm - a.yMm);
    const isHoriz = dy <= 1e-3 && dx > 1e-3;
    const isVert = dx <= 1e-3 && dy > 1e-3;
    if (!isHoriz && !isVert) return false;
    if (prevHoriz !== null && prevHoriz === isHoriz) return false;
    prevHoriz = isHoriz;
  }
  return true;
}

function detectRoundedRectCornerRadiusMm(worldGeom: PolyarcGeom): number | null {
  if (!worldGeom.closed || worldGeom.nodes.length !== 8 || worldGeom.segments.length < 8) {
    return null;
  }
  const radii: number[] = [];
  let straightParity: number | null = null;
  for (let i = 0; i < 8; i++) {
    const a = worldGeom.nodes[i]!;
    const b = worldGeom.nodes[(i + 1) % 8]!;
    const bulge = worldGeom.segments[i]?.bulge ?? 0;
    const absB = Math.abs(bulge);
    if (absB <= 1e-4) {
      const dx = Math.abs(b.xMm - a.xMm);
      const dy = Math.abs(b.yMm - a.yMm);
      if (dx > 1e-2 && dy > 1e-2) return null;
      if (straightParity === null) straightParity = i % 2;
      else if (straightParity !== i % 2) return null;
    } else {
      if (absB < 0.36 || absB > 0.47) return null;
      const info = evalPolyarcSegment(a, b, bulge);
      if (!info.isArc || !Number.isFinite(info.radiusMm)) return null;
      radii.push(info.radiusMm);
    }
  }
  if (radii.length !== 4) return null;
  const avg = radii.reduce((s, r) => s + r, 0) / 4;
  if (radii.some(r => Math.abs(r - avg) > Math.max(0.5, avg * 0.05))) return null;
  return round3(avg);
}

function sampleWorldPolygonVertices(
  worldGeom: PolyarcGeom,
  offsetX: number,
  offsetY: number,
): Array<{ xMm: number; yMm: number }> {
  const raw = samplePolyarcPoints(worldGeom, 12);
  const out: Array<{ xMm: number; yMm: number }> = [];
  for (const p of raw) {
    const pt = { xMm: round3(offsetX + p.xMm), yMm: round3(offsetY + p.yMm) };
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt.xMm - prev.xMm, pt.yMm - prev.yMm) > 1e-3) {
      out.push(pt);
    }
  }
  if (out.length > 2) {
    const first = out[0]!;
    const last = out[out.length - 1]!;
    if (Math.hypot(first.xMm - last.xMm, first.yMm - last.yMm) <= 1e-3) {
      out.pop();
    }
  }
  return out;
}

function resolveFlatPanelFrame(doc: ShapeDocumentSpec): {
  panelW: number;
  panelH: number;
  offsetX: number;
  offsetY: number;
  canvasIsCustomContour: boolean;
} {
  if (doc.kind === 'SHAPE_CANVAS') {
    const b = computePolyarcBounds(doc.canvasGeom);
    const panelW = b.widthMm > 1e-3 ? round3(b.widthMm) : round3(doc.widthMm);
    const panelH = b.heightMm > 1e-3 ? round3(b.heightMm) : round3(doc.heightMm);
    return {
      panelW,
      panelH,
      offsetX: panelW / 2 - b.cx,
      offsetY: panelH / 2 - b.cy,
      canvasIsCustomContour: !isAxisAlignedRectPolyarc(doc.canvasGeom),
    };
  }
  if (doc.kind === 'ISLAND') {
    const panelW = round3(doc.widthMm);
    const panelH = round3(doc.depthMm);
    return {
      panelW,
      panelH,
      offsetX: panelW / 2,
      offsetY: panelH / 2,
      canvasIsCustomContour: false,
    };
  }
  const panelW = round3(doc.widthMm);
  const panelH = round3(doc.heightMm);
  return {
    panelW,
    panelH,
    offsetX: panelW / 2,
    offsetY: panelH / 2,
    canvasIsCustomContour: false,
  };
}

export function convertLayerToSurfaceEntry(
  layer: ShapeLayerSpec,
  doc: Pick<ShapeDocumentSpec, 'materialId' | 'materialType'>,
  offsetX: number,
  offsetY: number,
  panelThicknessMm: number,
): { feature?: FaceFeatureOp; positiveVolume?: PositiveVolumeOp } {
  const face = layer.face ?? 'FRONT';
  const through = layer.depthMode === 'THROUGH';
  const blindDepthMm = round3(
    layer.blindDepthMm ?? Math.min(10, Math.max(1, panelThicknessMm / 2)),
  );
  const worldGeom = transformPolyarc(layer.normGeom, layer);
  const worldBounds = computePolyarcBounds(worldGeom);
  const cx = round3(offsetX + worldBounds.cx);
  const cy = round3(offsetY + worldBounds.cy);
  const hiddenProps = layer.visible === false ? { hidden: true as const } : {};
  const lockedProps = layer.locked === true ? { locked: true as const } : {};

  if (layer.op === 'SUBTRACT') {
    if (isCirclePolyarc(worldGeom)) {
      return {
        feature: {
          id: layer.id,
          kind: 'CIRCULAR_HOLE',
          refEdgeX: 'LEFT',
          refEdgeY: 'BOTTOM',
          xMm: cx,
          yMm: cy,
          diameterMm: round3((worldBounds.widthMm + worldBounds.heightMm) / 2),
          face,
          through,
          ...(through ? {} : { depthMm: blindDepthMm }),
          label: layer.nameFa,
          ...hiddenProps,
          ...lockedProps,
        },
      };
    }

    const roundedRadius = isRightAngleMultiple(layer.rotDeg)
      ? detectRoundedRectCornerRadiusMm(worldGeom)
      : null;
    if (
      isRightAngleMultiple(layer.rotDeg) &&
      (isAxisAlignedRectPolyarc(worldGeom) || roundedRadius !== null)
    ) {
      return {
        feature: {
          id: layer.id,
          kind: 'RECT_CUTOUT',
          refEdgeX: 'LEFT',
          refEdgeY: 'BOTTOM',
          xMm: cx,
          yMm: cy,
          centered: true,
          widthMm: round3(worldBounds.widthMm),
          heightMm: round3(worldBounds.heightMm),
          cornerRadiusMm: roundedRadius ?? 0,
          face,
          through,
          ...(through ? {} : { depthMm: blindDepthMm }),
          label: layer.nameFa,
          ...hiddenProps,
          ...lockedProps,
        },
      };
    }

    const vertices = sampleWorldPolygonVertices(worldGeom, offsetX, offsetY);
    if (vertices.length >= 3) {
      return {
        feature: {
          id: layer.id,
          kind: 'CUSTOM_POLYGON',
          vertices,
          face,
          through,
          ...(through ? {} : { depthMm: blindDepthMm }),
          label: layer.nameFa,
          ...hiddenProps,
          ...lockedProps,
        },
      };
    }
    return {};
  }

  if (layer.op === 'FRAME') {
    const roundedRadius = isRightAngleMultiple(layer.rotDeg)
      ? detectRoundedRectCornerRadiusMm(worldGeom)
      : null;
    if (
      isRightAngleMultiple(layer.rotDeg) &&
      (isAxisAlignedRectPolyarc(worldGeom) || roundedRadius !== null)
    ) {
      return {
        feature: {
          id: layer.id,
          kind: 'WINDOW_OPENING',
          refEdgeX: 'LEFT',
          refEdgeY: 'BOTTOM',
          xMm: cx,
          yMm: cy,
          centered: true,
          widthMm: round3(worldBounds.widthMm),
          heightMm: round3(worldBounds.heightMm),
          cornerRadiusMm: roundedRadius ?? 0,
          face,
          through,
          ...(through
            ? { glassInfill: { enabled: true, clearanceMm: 2, thicknessMm: 4 } }
            : { depthMm: blindDepthMm }),
          purpose: 'WINDOW',
          label: layer.nameFa,
          ...hiddenProps,
          ...lockedProps,
        },
      };
    }

    if (isCirclePolyarc(worldGeom)) {
      return {
        feature: {
          id: layer.id,
          kind: 'CIRCULAR_HOLE',
          refEdgeX: 'LEFT',
          refEdgeY: 'BOTTOM',
          xMm: cx,
          yMm: cy,
          diameterMm: round3((worldBounds.widthMm + worldBounds.heightMm) / 2),
          face,
          through,
          ...(through ? {} : { depthMm: blindDepthMm }),
          label: layer.nameFa,
          ...hiddenProps,
          ...lockedProps,
        },
      };
    }

    const vertices = sampleWorldPolygonVertices(worldGeom, offsetX, offsetY);
    if (vertices.length >= 3) {
      return {
        feature: {
          id: layer.id,
          kind: 'CUSTOM_POLYGON',
          vertices,
          face,
          through,
          ...(through ? {} : { depthMm: blindDepthMm }),
          label: layer.nameFa,
          ...hiddenProps,
          ...lockedProps,
        },
      };
    }
    return {};
  }

  if (layer.op === 'ADD') {
    const unrotGeom = transformPolyarc(layer.normGeom, {
      xMm: layer.xMm,
      yMm: layer.yMm,
      widthMm: layer.widthMm,
      heightMm: layer.heightMm,
      rotDeg: 0,
    });
    const unrotBounds = computePolyarcBounds(unrotGeom);
    const cornerRadiusMm = detectRoundedRectCornerRadiusMm(unrotGeom) ?? 0;
    const padWidthMm = round3(Math.max(1, unrotBounds.widthMm));
    const padHeightMm = round3(Math.max(1, unrotBounds.heightMm));
    const padThicknessMm = round3(layer.blindDepthMm ?? panelThicknessMm);
    const rotDeg = round3(layer.rotDeg ?? 0);
    const matId = layer.materialId ?? doc.materialId;
    const matType = layer.materialType ?? doc.materialType;

    return {
      positiveVolume: {
        id: layer.id,
        kind: 'RAISED_PAD',
        refEdgeX: 'LEFT',
        refEdgeY: 'BOTTOM',
        xMm: round3(offsetX + unrotBounds.cx),
        yMm: round3(offsetY + unrotBounds.cy),
        centered: true,
        widthMm: padWidthMm,
        heightMm: padHeightMm,
        thicknessMm: padThicknessMm,
        cornerRadiusMm,
        face,
        mountMethod: 'GLUE_PRESS',
        ...(matId ? { materialId: matId } : {}),
        ...(matType ? { materialType: matType } : {}),
        label: layer.nameFa,
        ...hiddenProps,
        ...lockedProps,
        ...(Math.abs(rotDeg) > 1e-4 ? { rotDeg } : {}),
      },
    };
  }

  return {};
}

function buildSurfaceSpecFromShapeDocument(
  doc: ShapeDocumentSpec,
  offsetX: number,
  offsetY: number,
  panelThicknessMm: number,
): StaveSurfaceSpec | undefined {
  const faceFeatures: FaceFeatureOp[] = [];
  const positiveVolumes: PositiveVolumeOp[] = [];

  for (const layer of doc.layers) {
    const converted = convertLayerToSurfaceEntry(
      layer,
      doc,
      offsetX,
      offsetY,
      panelThicknessMm,
    );
    if (converted.feature) faceFeatures.push(converted.feature);
    if (converted.positiveVolume) positiveVolumes.push(converted.positiveVolume);
  }

  if (faceFeatures.length === 0 && positiveVolumes.length === 0) {
    return undefined;
  }

  return {
    ...(faceFeatures.length > 0 ? { faceFeatures } : {}),
    ...(positiveVolumes.length > 0 ? { positiveVolumes } : {}),
  };
}

function convertFaceFeatureToShapeLayer(
  feat: FaceFeatureOp,
  panelW: number,
  panelH: number,
): ShapeLayerSpec | null {
  const offsetX = panelW / 2;
  const offsetY = panelH / 2;
  const visible = feat.hidden !== true;
  const locked = feat.locked === true;

  if (feat.kind === 'CIRCULAR_HOLE') {
    const cx = feat.refEdgeX === 'RIGHT' ? panelW - feat.xMm : feat.xMm;
    const cy = feat.refEdgeY === 'TOP' ? panelH - feat.yMm : feat.yMm;
    const through = feat.through !== false;
    return {
      id: feat.id,
      nameFa: feat.label ?? 'سوراخ گرد',
      op: 'SUBTRACT',
      visible,
      locked,
      xMm: round3(cx - offsetX),
      yMm: round3(cy - offsetY),
      widthMm: round3(feat.diameterMm),
      heightMm: round3(feat.diameterMm),
      rotDeg: 0,
      depthMode: through ? 'THROUGH' : 'BLIND',
      ...(!through && feat.depthMm !== undefined ? { blindDepthMm: feat.depthMm } : {}),
      skinMethod: '5+3',
      normGeom: makeCenteredCirclePolyarc(),
      ...(feat.face && feat.face !== 'FRONT' ? { face: feat.face } : {}),
    };
  }

  if (feat.kind === 'RECT_CUTOUT' || feat.kind === 'WINDOW_OPENING') {
    const centered = feat.centered === true;
    const rawX = feat.refEdgeX === 'RIGHT'
      ? panelW - feat.xMm - (centered ? 0 : feat.widthMm)
      : feat.xMm;
    const rawY = feat.refEdgeY === 'TOP'
      ? panelH - feat.yMm - (centered ? 0 : feat.heightMm)
      : feat.yMm;
    const cx = centered ? rawX : rawX + feat.widthMm / 2;
    const cy = centered ? rawY : rawY + feat.heightMm / 2;
    const through = feat.through !== false;
    const r = feat.cornerRadiusMm ?? 0;
    const unitRect = r > 0
      ? normalizePolyarc(makeCenteredRoundedRectPolyarc(feat.widthMm, feat.heightMm, r)).normGeom
      : makeCenteredRectPolyarc(1, 1);

    return {
      id: feat.id,
      nameFa: feat.label ?? (feat.kind === 'WINDOW_OPENING' ? 'قاب بازشو' : 'برش مستطیلی'),
      op: feat.kind === 'WINDOW_OPENING' ? 'FRAME' : 'SUBTRACT',
      visible,
      locked,
      xMm: round3(cx - offsetX),
      yMm: round3(cy - offsetY),
      widthMm: round3(feat.widthMm),
      heightMm: round3(feat.heightMm),
      rotDeg: 0,
      depthMode: through ? 'THROUGH' : 'BLIND',
      ...(!through && feat.depthMm !== undefined ? { blindDepthMm: feat.depthMm } : {}),
      skinMethod: '5+3',
      normGeom: unitRect,
      ...(feat.face && feat.face !== 'FRONT' ? { face: feat.face } : {}),
    };
  }

  if (feat.kind === 'CUSTOM_POLYGON' && feat.vertices.length >= 3) {
    const centeredPoly: PolyarcGeom = {
      nodes: feat.vertices.map(v => ({
        xMm: round3(v.xMm - offsetX),
        yMm: round3(v.yMm - offsetY),
      })),
      segments: feat.vertices.map(() => ({ bulge: 0 })),
      closed: true,
    };
    const bounds = computePolyarcBounds(centeredPoly);
    const norm = normalizePolyarc(centeredPoly);
    const through = feat.through !== false;
    return {
      id: feat.id,
      nameFa: feat.label ?? 'برش چندضلعی',
      op: 'SUBTRACT',
      visible,
      locked,
      xMm: round3(bounds.cx),
      yMm: round3(bounds.cy),
      widthMm: Math.max(1, norm.widthMm),
      heightMm: Math.max(1, norm.heightMm),
      rotDeg: 0,
      depthMode: through ? 'THROUGH' : 'BLIND',
      ...(!through && feat.depthMm !== undefined ? { blindDepthMm: feat.depthMm } : {}),
      skinMethod: '5+3',
      normGeom: norm.normGeom,
      ...(feat.face && feat.face !== 'FRONT' ? { face: feat.face } : {}),
    };
  }

  return null;
}

function convertPositiveVolumeToShapeLayer(
  vol: PositiveVolumeOp,
  panelW: number,
  panelH: number,
): ShapeLayerSpec | null {
  if (vol.kind !== 'RAISED_PAD') return null;
  const offsetX = panelW / 2;
  const offsetY = panelH / 2;
  const centered = vol.centered === true;
  const rawX = vol.refEdgeX === 'RIGHT'
    ? panelW - vol.xMm - (centered ? 0 : vol.widthMm)
    : vol.xMm;
  const rawY = vol.refEdgeY === 'TOP'
    ? panelH - vol.yMm - (centered ? 0 : vol.heightMm)
    : vol.yMm;
  const cx = centered ? rawX : rawX + vol.widthMm / 2;
  const cy = centered ? rawY : rawY + vol.heightMm / 2;
  const r = vol.cornerRadiusMm ?? 0;
  const unitRect = r > 0
    ? normalizePolyarc(makeCenteredRoundedRectPolyarc(vol.widthMm, vol.heightMm, r)).normGeom
    : makeCenteredRectPolyarc(1, 1);

  return {
    id: vol.id,
    nameFa: vol.label ?? 'پد برجسته',
    op: 'ADD',
    visible: vol.hidden !== true,
    locked: vol.locked === true,
    xMm: round3(cx - offsetX),
    yMm: round3(cy - offsetY),
    widthMm: round3(vol.widthMm),
    heightMm: round3(vol.heightMm),
    rotDeg: round3(vol.rotDeg ?? 0),
    depthMode: 'BLIND',
    blindDepthMm: round3(vol.thicknessMm),
    skinMethod: '5+3',
    normGeom: unitRect,
    ...(vol.face && vol.face !== 'FRONT' ? { face: vol.face } : {}),
    ...(vol.materialId ? { materialId: vol.materialId } : {}),
    ...(vol.materialType ? { materialType: vol.materialType } : {}),
  };
}

/**
 * Converts a ShapeDocumentSpec into a compilable StudioRow for DoorFacadeStudio's main project draft,
 * preserving original geometry, boolean operations (ADD/SUBTRACT/FRAME), rotation, dimensions,
 * depth, materials, and layer IDs.
 */
export function convertShapeDocumentToStudioRow(
  doc: ShapeDocumentSpec,
  opts?: ConvertShapeDocumentOptions,
): StudioRow {
  const rowId = opts?.rowId ?? `shape-row-${doc.id}`;
  const rowOrder = opts?.rowOrder ?? 0;
  const quantity = opts?.quantity ?? 1;
  const thicknessMm = round3(
    opts?.thicknessMm ?? (doc.kind === 'ISLAND' ? 36 : doc.depthMm),
  );

  const embeddedDoc = cloneShapeDocument(doc);
  if (opts?.materialId !== undefined) embeddedDoc.materialId = opts.materialId;
  if (opts?.materialType !== undefined) embeddedDoc.materialType = opts.materialType;
  if (opts?.finish !== undefined) embeddedDoc.finish = opts.finish;
  if (opts?.role !== undefined) embeddedDoc.role = opts.role;
  if (opts?.productCategory !== undefined) embeddedDoc.productCategory = opts.productCategory;
  if (opts?.layerId !== undefined) embeddedDoc.layerId = opts.layerId;

  const effectiveLayerId = opts?.layerId ?? doc.layerId;
  const visibleLayers = doc.layers.filter(l => l.visible);
  const primaryCurveLayer = visibleLayers.find(l => l.op === 'ADD' || l.op === 'SUBTRACT');

  if (doc.kind === 'HOOD' || (doc.kind === 'COFFEE_BAR' && primaryCurveLayer)) {
    const curveThicknessMm = opts?.thicknessMm ?? 18;
    const chordMm = Math.max(200, Math.round(primaryCurveLayer?.widthMm ?? Math.min(900, doc.widthMm * 0.7)));
    const sagittaMm = Math.max(80, Math.round(Math.min(chordMm * 0.45, (primaryCurveLayer?.heightMm ?? 260) * 0.5)));
    const radiusMm = Math.round((chordMm * chordMm) / (8 * sagittaMm) + sagittaMm / 2);
    const skinMethod = primaryCurveLayer?.skinMethod ?? '5+3';
    const skinSpec =
      skinMethod === 'SEGMENTED_FACETED'
        ? { method: 'SEGMENTED_FACETED' as const, segmentCount: 6, segmentThicknessMm: curveThicknessMm }
        : { method: skinMethod };

    const materialId = opts?.materialId ?? doc.materialId ?? DEFAULT_CURVE_MATERIAL_ID;
    const materialType = opts?.materialType ?? doc.materialType ?? DEFAULT_CURVE_MATERIAL_TYPE;
    const finish = opts?.finish ?? doc.finish;

    const spec: StudioCurveArchRowSpec = {
      partName: doc.titleFa,
      materialId,
      materialType,
      ...(finish !== undefined ? { finish } : {}),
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
      shapeDocument: embeddedDoc,
    };

    return {
      studioRowId: rowId,
      rowOrder,
      label: doc.titleFa,
      quantity,
      kind: 'CURVE_ARCH',
      spec: spec as Record<string, unknown>,
      ...(effectiveLayerId ? { layerId: effectiveLayerId } : {}),
    };
  }

  const { panelW, panelH, offsetX, offsetY, canvasIsCustomContour } = resolveFlatPanelFrame(doc);
  const surface = buildSurfaceSpecFromShapeDocument(doc, offsetX, offsetY, thicknessMm);
  const materialId = opts?.materialId ?? doc.materialId ?? DEFAULT_FLAT_MATERIAL_ID;
  const materialType = opts?.materialType ?? doc.materialType ?? DEFAULT_FLAT_MATERIAL_TYPE;
  const finish = opts?.finish ?? doc.finish;
  const role = opts?.role ?? doc.role;
  const productCategory =
    opts?.productCategory ??
    doc.productCategory ??
    (doc.kind === 'DOOR_PANEL' ? 'DOOR' : 'PANEL');
  const requiresCnc =
    canvasIsCustomContour ||
    Boolean(surface?.faceFeatures && surface.faceFeatures.length > 0);

  const spec: StudioFlatPanelSpec = {
    productCategory,
    partName: doc.titleFa,
    widthMm: panelW,
    heightMm: panelH,
    thicknessMm,
    materialId,
    materialType,
    ...(finish !== undefined ? { finish } : {}),
    ...(role !== undefined ? { role } : {}),
    ...(requiresCnc ? { requiresCnc: true } : {}),
    ...(surface ? { surface } : {}),
    shapeDocument: embeddedDoc,
  };

  return {
    studioRowId: rowId,
    rowOrder,
    label: doc.titleFa,
    quantity,
    kind: 'FLAT_PANEL',
    spec: spec as Record<string, unknown>,
    ...(effectiveLayerId ? { layerId: effectiveLayerId } : {}),
  };
}

/**
 * Extracts and validates the lossless ShapeDocumentSpec embedded inside a StudioRow, if present.
 */
export function extractShapeDocumentFromStudioRow(row: StudioRow): ShapeDocumentSpec | null {
  const sp = row.spec as Record<string, unknown> | undefined;
  if (!sp || !sp.shapeDocument) return null;
  const parsed = shapeDocumentSpecSchema.safeParse(sp.shapeDocument);
  if (!parsed.success) return null;
  return cloneShapeDocument(parsed.data);
}

/**
 * Converts a StudioRow back into a ShapeDocumentSpec.
 * Uses the lossless embedded ShapeDocumentSpec when present (synchronizing any edits made on the StudioRow),
 * and falls back to reconstructing a ShapeDocumentSpec from legacy FLAT_PANEL / CURVE_ARCH StudioRows.
 */
export function convertStudioRowToShapeDocument(row: StudioRow): ShapeDocumentSpec {
  const stored = extractShapeDocumentFromStudioRow(row);
  if (stored) {
    const sp = row.spec as Record<string, unknown>;
    if (row.label && row.label.trim() && row.label !== stored.titleFa) {
      stored.titleFa = row.label.trim();
    }
    if (row.layerId !== undefined) {
      stored.layerId = row.layerId;
    }

    const defaultMatId =
      row.kind === 'CURVE_ARCH' ? DEFAULT_CURVE_MATERIAL_ID : DEFAULT_FLAT_MATERIAL_ID;
    const defaultMatType =
      row.kind === 'CURVE_ARCH' ? DEFAULT_CURVE_MATERIAL_TYPE : DEFAULT_FLAT_MATERIAL_TYPE;

    if (typeof sp.materialId === 'string' && sp.materialId.trim()) {
      if (stored.materialId !== undefined || sp.materialId !== defaultMatId) {
        stored.materialId = sp.materialId;
      }
    }
    if (typeof sp.materialType === 'string' && sp.materialType.trim()) {
      if (stored.materialType !== undefined || sp.materialType !== defaultMatType) {
        stored.materialType = sp.materialType;
      }
    }
    if (typeof sp.finish === 'string' && sp.finish.trim()) {
      stored.finish = sp.finish;
    }

    if (row.kind === 'FLAT_PANEL') {
      const flat = sp as StudioFlatPanelSpec;
      if (typeof flat.role === 'string') {
        stored.role = flat.role as MaterialRole;
      }
      if (
        flat.productCategory &&
        (stored.productCategory !== undefined ||
          flat.productCategory !== (stored.kind === 'DOOR_PANEL' ? 'DOOR' : 'PANEL'))
      ) {
        stored.productCategory = flat.productCategory;
      }

      const { panelW: origW, panelH: origH, offsetX, offsetY } = resolveFlatPanelFrame(stored);
      const origThickness = stored.kind === 'ISLAND' ? 36 : stored.depthMm;

      if (typeof flat.widthMm === 'number' && flat.widthMm > 0 && Math.abs(flat.widthMm - origW) > 1e-4) {
        stored.widthMm = flat.widthMm;
      }
      if (typeof flat.heightMm === 'number' && flat.heightMm > 0 && Math.abs(flat.heightMm - origH) > 1e-4) {
        if (stored.kind === 'ISLAND') {
          stored.depthMm = flat.heightMm;
        } else {
          stored.heightMm = flat.heightMm;
        }
      }
      if (
        typeof flat.thicknessMm === 'number' &&
        flat.thicknessMm > 0 &&
        Math.abs(flat.thicknessMm - origThickness) > 1e-4 &&
        stored.kind !== 'ISLAND'
      ) {
        stored.depthMm = flat.thicknessMm;
      }

      const expectedSurface = buildSurfaceSpecFromShapeDocument(
        stored,
        offsetX,
        offsetY,
        origThickness,
      );
      const actualSurface = flat.surface
        ? {
            ...(flat.surface.faceFeatures && flat.surface.faceFeatures.length > 0
              ? { faceFeatures: flat.surface.faceFeatures }
              : {}),
            ...(flat.surface.positiveVolumes && flat.surface.positiveVolumes.length > 0
              ? { positiveVolumes: flat.surface.positiveVolumes }
              : {}),
          }
        : undefined;

      if (JSON.stringify(actualSurface ?? null) !== JSON.stringify(expectedSurface ?? null)) {
        const curW = typeof flat.widthMm === 'number' && flat.widthMm > 0 ? flat.widthMm : origW;
        const curH = typeof flat.heightMm === 'number' && flat.heightMm > 0 ? flat.heightMm : origH;
        const curT =
          typeof flat.thicknessMm === 'number' && flat.thicknessMm > 0
            ? flat.thicknessMm
            : origThickness;

        const storedById = new Map(stored.layers.map(l => [l.id, l]));
        const expectedById = new Map<string, string>();
        for (const f of expectedSurface?.faceFeatures ?? []) {
          expectedById.set(f.id, JSON.stringify(f));
        }
        for (const v of expectedSurface?.positiveVolumes ?? []) {
          expectedById.set(v.id, JSON.stringify(v));
        }

        const nextLayers: ShapeLayerSpec[] = [];
        for (const l of stored.layers) {
          if (l.op === 'INTERSECT' || l.op === 'INDEPENDENT') {
            nextLayers.push(cloneShapeLayer(l));
          }
        }
        for (const feat of flat.surface?.faceFeatures ?? []) {
          const prev = storedById.get(feat.id);
          if (prev && expectedById.get(feat.id) === JSON.stringify(feat)) {
            nextLayers.push(cloneShapeLayer(prev));
          } else {
            const converted = convertFaceFeatureToShapeLayer(feat, curW, curH);
            if (converted) {
              if (prev) {
                converted.skinMethod = prev.skinMethod;
                if (prev.rotDeg !== 0 && converted.rotDeg === 0 && feat.kind !== 'CUSTOM_POLYGON') {
                  converted.rotDeg = prev.rotDeg;
                }
              }
              nextLayers.push(converted);
            }
          }
        }
        for (const vol of flat.surface?.positiveVolumes ?? []) {
          const prev = storedById.get(vol.id);
          if (prev && expectedById.get(vol.id) === JSON.stringify(vol)) {
            nextLayers.push(cloneShapeLayer(prev));
          } else {
            const converted = convertPositiveVolumeToShapeLayer(vol, curW, curH);
            if (converted) {
              if (prev) converted.skinMethod = prev.skinMethod;
              nextLayers.push(converted);
            }
          }
        }
        stored.layers = nextLayers;
        void curT;
      }
    }

    return stored;
  }

  // Backward compatibility: reconstruct ShapeDocumentSpec from legacy StudioRow
  const sp = row.spec as Record<string, unknown>;
  const titleFa =
    row.label?.trim() ||
    (typeof sp.partName === 'string' && sp.partName.trim()) ||
    row.studioRowId;

  if (row.kind === 'CURVE_ARCH') {
    const curveSpec = (sp.curveArchSpec as Record<string, unknown> | undefined) ?? {};
    const arc = (curveSpec.arc as Record<string, unknown> | undefined) ?? {};
    const isConcave = curveSpec.kind === 'CONCAVE_ARCH';
    const chordMm =
      typeof arc.chordMm === 'number' && arc.chordMm > 0 ? arc.chordMm : 900;
    const sagittaMm =
      typeof arc.sagittaMm === 'number' && arc.sagittaMm > 0 ? arc.sagittaMm : 200;
    const heightMm =
      typeof curveSpec.heightMm === 'number' && curveSpec.heightMm > 0
        ? curveSpec.heightMm
        : 900;
    const widthMm = Math.max(1200, Math.round(chordMm + 600));
    const depthMm = isConcave ? 450 : 360;
    const skinRaw = (arc.skin as Record<string, unknown> | undefined)?.method;
    const skinMethod: ShapeSkinMethod =
      skinRaw === '3+3+3' || skinRaw === 'Kerf 16+3' || skinRaw === 'SEGMENTED_FACETED'
        ? skinRaw
        : '5+3';
    const bulge = round3((isConcave ? 1 : -1) * Math.min(1.5, (2 * sagittaMm) / chordMm));
    const normGeom: PolyarcGeom = {
      nodes: [
        { xMm: -0.5, yMm: -0.5 },
        { xMm: 0.5, yMm: -0.5 },
        { xMm: 0.5, yMm: 0.2 },
        { xMm: -0.5, yMm: 0.2 },
      ],
      segments: [{ bulge: 0 }, { bulge: 0 }, { bulge }, { bulge: 0 }],
      closed: true,
    };

    return {
      id: `shape-from-${row.studioRowId}`,
      titleFa,
      kind: isConcave ? 'COFFEE_BAR' : 'HOOD',
      widthMm,
      depthMm,
      heightMm,
      fixedOverallWidth: true,
      lockLeftCabinet: false,
      lockRightCabinet: false,
      canvasShapeName: titleFa,
      canvasGeom: scalePolyarcToBox(normGeom, chordMm, sagittaMm * 2),
      layers: [
        {
          id: `${row.studioRowId}-arc`,
          nameFa: titleFa,
          op: isConcave ? 'SUBTRACT' : 'ADD',
          visible: true,
          locked: false,
          xMm: 0,
          yMm: 0,
          widthMm: chordMm,
          heightMm: Math.max(100, sagittaMm * 2),
          rotDeg: 0,
          depthMode: 'THROUGH',
          skinMethod,
          normGeom,
        },
      ],
      ...(typeof sp.materialId === 'string' && sp.materialId.trim()
        ? { materialId: sp.materialId }
        : {}),
      ...(typeof sp.materialType === 'string' && sp.materialType.trim()
        ? { materialType: sp.materialType }
        : {}),
      ...(typeof sp.finish === 'string' && sp.finish.trim() ? { finish: sp.finish } : {}),
      ...(row.layerId ? { layerId: row.layerId } : {}),
    };
  }

  const flat = sp as StudioFlatPanelSpec;
  const widthMm =
    typeof flat.widthMm === 'number' && flat.widthMm > 0 ? flat.widthMm : 600;
  const heightMm =
    typeof flat.heightMm === 'number' && flat.heightMm > 0 ? flat.heightMm : 900;
  const depthMm =
    typeof flat.thicknessMm === 'number' && flat.thicknessMm > 0 ? flat.thicknessMm : 18;

  const layers: ShapeLayerSpec[] = [];
  for (const feat of flat.surface?.faceFeatures ?? []) {
    const lyr = convertFaceFeatureToShapeLayer(feat, widthMm, heightMm);
    if (lyr) layers.push(lyr);
  }
  for (const vol of flat.surface?.positiveVolumes ?? []) {
    const lyr = convertPositiveVolumeToShapeLayer(vol, widthMm, heightMm);
    if (lyr) layers.push(lyr);
  }

  return {
    id: `shape-from-${row.studioRowId}`,
    titleFa,
    kind: 'DOOR_PANEL',
    widthMm,
    depthMm,
    heightMm,
    fixedOverallWidth: true,
    lockLeftCabinet: false,
    lockRightCabinet: false,
    canvasShapeName: titleFa,
    canvasGeom: makeCenteredRectPolyarc(widthMm, heightMm),
    layers,
    ...(typeof flat.materialId === 'string' && flat.materialId.trim()
      ? { materialId: flat.materialId }
      : {}),
    ...(typeof flat.materialType === 'string' && flat.materialType.trim()
      ? { materialType: flat.materialType }
      : {}),
    ...(typeof flat.finish === 'string' && flat.finish.trim() ? { finish: flat.finish } : {}),
    ...(flat.role ? { role: flat.role } : {}),
    ...(flat.productCategory ? { productCategory: flat.productCategory } : {}),
    ...(row.layerId ? { layerId: row.layerId } : {}),
  };
}
