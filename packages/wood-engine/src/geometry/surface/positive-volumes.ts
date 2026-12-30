import { z } from 'zod';
import { identifier, nonNegativeMm, positiveMm } from '../../validation/geometry-validation.js';
import type { DfmIssue, DfmStatus } from '../../validation/dfm.js';

const positiveVolumeMarginsSchema = z.strictObject({
  top: nonNegativeMm,
  bottom: nonNegativeMm,
  left: nonNegativeMm,
  right: nonNegativeMm,
});

const positiveVolumeOrientationSchema = z.enum(['VERTICAL', 'HORIZONTAL']);

export const positiveVolumeFaceSchema = z.enum(['FRONT', 'BACK']);
export type PositiveVolumeFace = z.infer<typeof positiveVolumeFaceSchema>;

export const raisedPadMountMethodSchema = z.enum(['GLUE_PRESS', 'SCREW_HIDDEN', 'MITER_BOX']);
export type RaisedPadMountMethod = z.infer<typeof raisedPadMountMethodSchema>;

export const raisedPadVolumeSchema = z.strictObject({
  id: identifier,
  kind: z.literal('RAISED_PAD'),
  refEdgeX: z.enum(['LEFT', 'RIGHT']).default('LEFT'),
  refEdgeY: z.enum(['BOTTOM', 'TOP']).default('BOTTOM'),
  xMm: z.number(),
  yMm: z.number(),
  centered: z.boolean().default(false),
  widthMm: positiveMm,
  heightMm: positiveMm,
  thicknessMm: positiveMm.default(16),
  cornerRadiusMm: nonNegativeMm.default(0),
  face: positiveVolumeFaceSchema.default('FRONT'),
  mountMethod: raisedPadMountMethodSchema.default('GLUE_PRESS'),
  materialId: identifier.optional(),
  materialType: z.string().trim().min(1).optional(),
  label: z.string().trim().min(1).optional(),
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
  rotDeg: z.number().finite().optional(),
});
export type RaisedPadVolume = z.infer<typeof raisedPadVolumeSchema>;

export const appliedMoldingVolumeSchema = z.strictObject({
  id: identifier,
  kind: z.literal('APPLIED_MOLDING'),
  margins: positiveVolumeMarginsSchema.default({ top: 60, bottom: 60, left: 60, right: 60 }),
  moldingWidthMm: positiveMm.default(35),
  thicknessMm: positiveMm.default(12),
  miterCorners: z.boolean().default(true),
  face: positiveVolumeFaceSchema.default('FRONT'),
  materialId: identifier.optional(),
  materialType: z.string().trim().min(1).optional(),
  label: z.string().trim().min(1).optional(),
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
});
export type AppliedMoldingVolume = z.infer<typeof appliedMoldingVolumeSchema>;

export const positiveSlatsVolumeSchema = z.strictObject({
  id: identifier,
  kind: z.literal('POSITIVE_SLATS'),
  orientation: positiveVolumeOrientationSchema.default('VERTICAL'),
  margins: positiveVolumeMarginsSchema.default({ top: 0, bottom: 0, left: 0, right: 0 }),
  slatWidthMm: positiveMm.default(24),
  thicknessMm: positiveMm.default(16),
  gapMm: positiveMm.default(16),
  count: z.int().positive().optional(),
  face: positiveVolumeFaceSchema.default('FRONT'),
  materialId: identifier.optional(),
  materialType: z.string().trim().min(1).optional(),
  label: z.string().trim().min(1).optional(),
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
});
export type PositiveSlatsVolume = z.infer<typeof positiveSlatsVolumeSchema>;

export const positiveVolumeOpSchema = z.discriminatedUnion('kind', [
  raisedPadVolumeSchema,
  appliedMoldingVolumeSchema,
  positiveSlatsVolumeSchema,
]);
export type PositiveVolumeOp = z.infer<typeof positiveVolumeOpSchema>;
export type PositiveVolumeOpInput = z.input<typeof positiveVolumeOpSchema>;

export interface SolvedPositiveRegion {
  opId: string;
  subKey: string;
  kind: PositiveVolumeOp['kind'];
  face: PositiveVolumeFace;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  minXMm: number;
  maxXMm: number;
  minYMm: number;
  maxYMm: number;
  thicknessMm: number;
  cornerRadiusMm: number;
  mountMethod?: RaisedPadMountMethod;
  miterCorners?: boolean;
  materialId?: string;
  materialType?: string;
  label?: string;
  hidden?: boolean;
  rotDeg?: number;
}

export interface PositiveVolumeBomPartSpec {
  id: string;
  sourceOpId: string;
  kind: PositiveVolumeOp['kind'];
  partKey: string;
  partName: string;
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  quantity: number;
  requiresCnc: boolean;
  hasMiter45: boolean;
  mountMethod?: RaisedPadMountMethod;
  linearMeters?: number;
  materialId?: string;
  materialType?: string;
  face: PositiveVolumeFace;
  rotDeg?: number;
}

export interface ThroughCutoutRectInput {
  id: string;
  minXMm: number;
  maxXMm: number;
  minYMm: number;
  maxYMm: number;
}

export interface SolvePositiveVolumesInput {
  panelWidthMm: number;
  panelHeightMm: number;
  panelThicknessMm?: number;
  volumes: readonly PositiveVolumeOpInput[];
  throughCutoutRects?: readonly ThroughCutoutRectInput[];
  partId?: string;
  faceId?: string;
}

export interface SolvedPositiveVolumesResult {
  status: DfmStatus;
  issues: DfmIssue[];
  regions: SolvedPositiveRegion[];
  bomParts: PositiveVolumeBomPartSpec[];
  maxFrontProtrusionMm: number;
  maxBackProtrusionMm: number;
  totalLinearMeters: number;
}

const round3 = (v: number): number => Math.round((v + Number.EPSILON) * 1000) / 1000;

function rectsOverlap2D(
  a: { minXMm: number; maxXMm: number; minYMm: number; maxYMm: number },
  b: { minXMm: number; maxXMm: number; minYMm: number; maxYMm: number },
  tol = 0.01,
): boolean {
  return (
    a.minXMm < b.maxXMm - tol &&
    a.maxXMm > b.minXMm + tol &&
    a.minYMm < b.maxYMm - tol &&
    a.maxYMm > b.minYMm + tol
  );
}

export function solvePositiveVolumes(input: SolvePositiveVolumesInput): SolvedPositiveVolumesResult {
  const {
    panelWidthMm,
    panelHeightMm,
    panelThicknessMm = 18,
    volumes,
    throughCutoutRects = [],
  } = input;
  const anchor = {
    ...(input.partId ? { partId: input.partId } : {}),
    ...(input.faceId ? { faceId: input.faceId } : {}),
  };

  const issues: DfmIssue[] = [];
  const regions: SolvedPositiveRegion[] = [];
  const bomParts: PositiveVolumeBomPartSpec[] = [];
  let maxFrontProtrusionMm = 0;
  let maxBackProtrusionMm = 0;
  let totalLinearMeters = 0;

  const trackProtrusion = (face: PositiveVolumeFace, tMm: number) => {
    if (face === 'BACK') {
      if (tMm > maxBackProtrusionMm) maxBackProtrusionMm = tMm;
    } else {
      if (tMm > maxFrontProtrusionMm) maxFrontProtrusionMm = tMm;
    }
  };

  const checkOutOfBounds = (
    opId: string,
    rect: { minXMm: number; maxXMm: number; minYMm: number; maxYMm: number },
  ): boolean => {
    const out =
      rect.minXMm < -0.01 ||
      rect.minYMm < -0.01 ||
      rect.maxXMm > panelWidthMm + 0.01 ||
      rect.maxYMm > panelHeightMm + 0.01;
    if (out) {
      issues.push({
        code: 'POSITIVE_VOLUME_OUT_OF_BOUNDS',
        severity: 'BLOCKED',
        message: `Positive volume "${opId}" exceeds panel bounds (${panelWidthMm}x${panelHeightMm}mm).`,
        anchor: { ...anchor, field: 'positiveVolumes' },
      });
    }
    return out;
  };

  const checkThroughCutoutOverlap = (
    opId: string,
    rect: { minXMm: number; maxXMm: number; minYMm: number; maxYMm: number },
  ) => {
    for (const cut of throughCutoutRects) {
      if (rectsOverlap2D(rect, cut)) {
        issues.push({
          code: 'POSITIVE_OVER_THROUGH_CUTOUT',
          severity: 'WARNING',
          message: `Positive volume "${opId}" overlaps through cutout "${cut.id}".`,
          anchor: {
            ...anchor,
            field: 'positiveVolumes',
            point: {
              xMm: round3((Math.max(rect.minXMm, cut.minXMm) + Math.min(rect.maxXMm, cut.maxXMm)) / 2),
              yMm: round3((Math.max(rect.minYMm, cut.minYMm) + Math.min(rect.maxYMm, cut.maxYMm)) / 2),
            },
          },
        });
        break;
      }
    }
  };

  for (const rawVol of volumes) {
    const parsed = positiveVolumeOpSchema.safeParse(rawVol);
    if (!parsed.success) {
      issues.push({
        code: 'POSITIVE_VOLUME_INVALID_GEOMETRY',
        severity: 'BLOCKED',
        message: parsed.error.issues[0]?.message ?? 'Invalid positive volume specification.',
        anchor: { ...anchor, field: 'positiveVolumes' },
      });
      continue;
    }

    const vol = parsed.data;
    const isHidden = vol.hidden === true;

    if (vol.kind === 'RAISED_PAD') {
      const rawX =
        vol.refEdgeX === 'LEFT'
          ? vol.xMm
          : panelWidthMm - vol.xMm - (vol.centered ? 0 : vol.widthMm);
      const rawY =
        vol.refEdgeY === 'BOTTOM'
          ? vol.yMm
          : panelHeightMm - vol.yMm - (vol.centered ? 0 : vol.heightMm);
      const x0 = round3(vol.centered ? rawX - vol.widthMm / 2 : rawX);
      const y0 = round3(vol.centered ? rawY - vol.heightMm / 2 : rawY);
      const x1 = round3(x0 + vol.widthMm);
      const y1 = round3(y0 + vol.heightMm);
      const rotDeg = vol.rotDeg ?? 0;
      const hasRot = Math.abs(rotDeg) > 1e-4;
      let minXMm = x0;
      let maxXMm = x1;
      let minYMm = y0;
      let maxYMm = y1;
      if (hasRot) {
        const rad = (rotDeg * Math.PI) / 180;
        const absC = Math.abs(Math.cos(rad));
        const absS = Math.abs(Math.sin(rad));
        const rotW = vol.widthMm * absC + vol.heightMm * absS;
        const rotH = vol.widthMm * absS + vol.heightMm * absC;
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2;
        minXMm = round3(cx - rotW / 2);
        maxXMm = round3(cx + rotW / 2);
        minYMm = round3(cy - rotH / 2);
        maxYMm = round3(cy + rotH / 2);
      }

      const box = { minXMm, maxXMm, minYMm, maxYMm };
      checkOutOfBounds(vol.id, box);
      checkThroughCutoutOverlap(vol.id, box);
      trackProtrusion(vol.face, vol.thicknessMm);

      regions.push({
        opId: vol.id,
        subKey: 'pad',
        kind: 'RAISED_PAD',
        face: vol.face,
        xMm: x0,
        yMm: y0,
        widthMm: round3(vol.widthMm),
        heightMm: round3(vol.heightMm),
        minXMm,
        maxXMm,
        minYMm,
        maxYMm,
        thicknessMm: round3(vol.thicknessMm),
        cornerRadiusMm: round3(vol.cornerRadiusMm),
        mountMethod: vol.mountMethod,
        ...(vol.materialId ? { materialId: vol.materialId } : {}),
        ...(vol.materialType ? { materialType: vol.materialType } : {}),
        ...(vol.label ? { label: vol.label } : {}),
        ...(isHidden ? { hidden: true } : {}),
        ...(hasRot ? { rotDeg: round3(rotDeg) } : {}),
      });

      const baseLabel = vol.label ?? `پد برجسته (${vol.id})`;
      if (vol.mountMethod === 'MITER_BOX') {
        const skinThicknessMm = round3(Math.min(16, panelThicknessMm));
        const rimDepthMm = round3(vol.thicknessMm);
        bomParts.push(
          {
            id: `${vol.id}-front`,
            sourceOpId: vol.id,
            kind: 'RAISED_PAD',
            partKey: `pos-pad-box-front-${vol.id}`,
            partName: `${baseLabel} (پیشانی باکس)`,
            widthMm: round3(vol.widthMm),
            heightMm: round3(vol.heightMm),
            thicknessMm: skinThicknessMm,
            quantity: 1,
            requiresCnc: vol.cornerRadiusMm > 0,
            hasMiter45: true,
            mountMethod: 'MITER_BOX',
            ...(vol.materialId ? { materialId: vol.materialId } : {}),
            ...(vol.materialType ? { materialType: vol.materialType } : {}),
            face: vol.face,
          },
          {
            id: `${vol.id}-tb`,
            sourceOpId: vol.id,
            kind: 'RAISED_PAD',
            partKey: `pos-pad-box-tb-${vol.id}`,
            partName: `${baseLabel} (بالا و پایین باکس)`,
            widthMm: round3(vol.widthMm),
            heightMm: rimDepthMm,
            thicknessMm: skinThicknessMm,
            quantity: 2,
            requiresCnc: true,
            hasMiter45: true,
            mountMethod: 'MITER_BOX',
            ...(vol.materialId ? { materialId: vol.materialId } : {}),
            ...(vol.materialType ? { materialType: vol.materialType } : {}),
            face: vol.face,
          },
          {
            id: `${vol.id}-lr`,
            sourceOpId: vol.id,
            kind: 'RAISED_PAD',
            partKey: `pos-pad-box-lr-${vol.id}`,
            partName: `${baseLabel} (چپ و راست باکس)`,
            widthMm: rimDepthMm,
            heightMm: round3(vol.heightMm),
            thicknessMm: skinThicknessMm,
            quantity: 2,
            requiresCnc: true,
            hasMiter45: true,
            mountMethod: 'MITER_BOX',
            ...(vol.materialId ? { materialId: vol.materialId } : {}),
            ...(vol.materialType ? { materialType: vol.materialType } : {}),
            face: vol.face,
          },
        );
      } else {
        bomParts.push({
          id: `${vol.id}-pad`,
          sourceOpId: vol.id,
          kind: 'RAISED_PAD',
          partKey: `pos-pad-${vol.id}`,
          partName: baseLabel,
          widthMm: round3(vol.widthMm),
          heightMm: round3(vol.heightMm),
          thicknessMm: round3(vol.thicknessMm),
          quantity: 1,
          requiresCnc: vol.cornerRadiusMm > 0,
          hasMiter45: false,
          mountMethod: vol.mountMethod,
          ...(vol.materialId ? { materialId: vol.materialId } : {}),
          ...(vol.materialType ? { materialType: vol.materialType } : {}),
          face: vol.face,
          ...(hasRot ? { rotDeg: round3(rotDeg) } : {}),
        });
      }
    } else if (vol.kind === 'APPLIED_MOLDING') {
      const frameX = round3(vol.margins.left);
      const frameY = round3(vol.margins.bottom);
      const frameW = round3(panelWidthMm - vol.margins.left - vol.margins.right);
      const frameH = round3(panelHeightMm - vol.margins.top - vol.margins.bottom);
      const mw = round3(vol.moldingWidthMm);

      if (frameW <= 2 * mw + 0.01 || frameH <= 2 * mw + 0.01) {
        issues.push({
          code: 'POSITIVE_VOLUME_INVALID_GEOMETRY',
          severity: 'BLOCKED',
          message: `Applied molding "${vol.id}" inner clear span collapses (${frameW}x${frameH}mm with molding width ${mw}mm).`,
          anchor: { ...anchor, field: 'moldingWidthMm' },
        });
        continue;
      }

      const outerBox = {
        minXMm: frameX,
        maxXMm: round3(frameX + frameW),
        minYMm: frameY,
        maxYMm: round3(frameY + frameH),
      };
      checkOutOfBounds(vol.id, outerBox);
      trackProtrusion(vol.face, vol.thicknessMm);

      const bars: Array<{
        subKey: string;
        xMm: number;
        yMm: number;
        widthMm: number;
        heightMm: number;
      }> = [
        // Top bar
        {
          subKey: 'top',
          xMm: frameX,
          yMm: round3(frameY + frameH - mw),
          widthMm: frameW,
          heightMm: mw,
        },
        // Bottom bar
        {
          subKey: 'bottom',
          xMm: frameX,
          yMm: frameY,
          widthMm: frameW,
          heightMm: mw,
        },
        // Left bar (full height in mitered visuals/cut, inner height when straight butt)
        {
          subKey: 'left',
          xMm: frameX,
          yMm: vol.miterCorners ? frameY : round3(frameY + mw),
          widthMm: mw,
          heightMm: vol.miterCorners ? frameH : round3(frameH - 2 * mw),
        },
        // Right bar
        {
          subKey: 'right',
          xMm: round3(frameX + frameW - mw),
          yMm: vol.miterCorners ? frameY : round3(frameY + mw),
          widthMm: mw,
          heightMm: vol.miterCorners ? frameH : round3(frameH - 2 * mw),
        },
      ];

      for (const bar of bars) {
        const barBox = {
          minXMm: bar.xMm,
          maxXMm: round3(bar.xMm + bar.widthMm),
          minYMm: bar.yMm,
          maxYMm: round3(bar.yMm + bar.heightMm),
        };
        checkThroughCutoutOverlap(vol.id, barBox);
        regions.push({
          opId: vol.id,
          subKey: bar.subKey,
          kind: 'APPLIED_MOLDING',
          face: vol.face,
          xMm: bar.xMm,
          yMm: bar.yMm,
          widthMm: bar.widthMm,
          heightMm: bar.heightMm,
          ...barBox,
          thicknessMm: round3(vol.thicknessMm),
          cornerRadiusMm: 0,
          miterCorners: vol.miterCorners,
          ...(vol.materialId ? { materialId: vol.materialId } : {}),
          ...(vol.materialType ? { materialType: vol.materialType } : {}),
          ...(vol.label ? { label: vol.label } : {}),
          ...(isHidden ? { hidden: true } : {}),
        });
      }

      const vertCutLen = vol.miterCorners ? frameH : round3(frameH - 2 * mw);
      const linearM = round3((2 * frameW + 2 * vertCutLen) / 1000);
      totalLinearMeters = round3(totalLinearMeters + linearM);
      const baseLabel = vol.label ?? `زهوار قاب روکار (${vol.id})`;

      bomParts.push(
        {
          id: `${vol.id}-horiz`,
          sourceOpId: vol.id,
          kind: 'APPLIED_MOLDING',
          partKey: `pos-molding-h-${vol.id}`,
          partName: `${baseLabel} — بالا و پایین`,
          widthMm: frameW,
          heightMm: mw,
          thicknessMm: round3(vol.thicknessMm),
          quantity: 2,
          requiresCnc: false,
          hasMiter45: vol.miterCorners,
          linearMeters: round3((2 * frameW) / 1000),
          ...(vol.materialId ? { materialId: vol.materialId } : {}),
          ...(vol.materialType ? { materialType: vol.materialType } : {}),
          face: vol.face,
        },
        {
          id: `${vol.id}-vert`,
          sourceOpId: vol.id,
          kind: 'APPLIED_MOLDING',
          partKey: `pos-molding-v-${vol.id}`,
          partName: `${baseLabel} — چپ و راست`,
          widthMm: mw,
          heightMm: vertCutLen,
          thicknessMm: round3(vol.thicknessMm),
          quantity: 2,
          requiresCnc: false,
          hasMiter45: vol.miterCorners,
          linearMeters: round3((2 * vertCutLen) / 1000),
          ...(vol.materialId ? { materialId: vol.materialId } : {}),
          ...(vol.materialType ? { materialType: vol.materialType } : {}),
          face: vol.face,
        },
      );
    } else if (vol.kind === 'POSITIVE_SLATS') {
      const areaX = round3(vol.margins.left);
      const areaY = round3(vol.margins.bottom);
      const areaW = round3(panelWidthMm - vol.margins.left - vol.margins.right);
      const areaH = round3(panelHeightMm - vol.margins.top - vol.margins.bottom);
      const sw = round3(vol.slatWidthMm);
      const gap = round3(vol.gapMm);
      const step = round3(sw + gap);
      const isVert = vol.orientation === 'VERTICAL';
      const spanAlongDistribution = isVert ? areaW : areaH;
      const slatLen = isVert ? areaH : areaW;

      if (areaW <= 0 || areaH <= 0 || slatLen <= 0 || sw > spanAlongDistribution + 0.01) {
        issues.push({
          code: 'POSITIVE_VOLUME_INVALID_GEOMETRY',
          severity: 'BLOCKED',
          message: `Positive slats "${vol.id}" active area (${areaW}x${areaH}mm) cannot fit slat width (${sw}mm).`,
          anchor: { ...anchor, field: 'slatWidthMm' },
        });
        continue;
      }

      const maxFitCount = Math.floor((spanAlongDistribution + gap + 0.01) / step);
      const slatCount = vol.count ?? maxFitCount;
      if (slatCount <= 0) {
        issues.push({
          code: 'POSITIVE_VOLUME_INVALID_GEOMETRY',
          severity: 'BLOCKED',
          message: `Positive slats "${vol.id}" yielded 0 slats.`,
          anchor: { ...anchor, field: 'count' },
        });
        continue;
      }

      const totalOccupied = round3(slatCount * sw + Math.max(0, slatCount - 1) * gap);
      if (totalOccupied > spanAlongDistribution + 0.01) {
        issues.push({
          code: 'POSITIVE_VOLUME_OUT_OF_BOUNDS',
          severity: 'BLOCKED',
          message: `Positive slats "${vol.id}" (${slatCount} slats = ${totalOccupied}mm) exceeds span (${spanAlongDistribution}mm).`,
          anchor: { ...anchor, field: 'count' },
        });
      }

      checkOutOfBounds(vol.id, {
        minXMm: areaX,
        maxXMm: round3(areaX + areaW),
        minYMm: areaY,
        maxYMm: round3(areaY + areaH),
      });
      trackProtrusion(vol.face, vol.thicknessMm);

      // Center slats symmetrically inside the active area
      const startInset = round3(Math.max(0, (spanAlongDistribution - totalOccupied) / 2));
      for (let i = 0; i < slatCount; i++) {
        const posAlong = round3(startInset + i * step);
        const rx = isVert ? round3(areaX + posAlong) : areaX;
        const ry = isVert ? areaY : round3(areaY + posAlong);
        const rw = isVert ? sw : areaW;
        const rh = isVert ? areaH : sw;
        const slatBox = {
          minXMm: rx,
          maxXMm: round3(rx + rw),
          minYMm: ry,
          maxYMm: round3(ry + rh),
        };
        checkThroughCutoutOverlap(vol.id, slatBox);
        regions.push({
          opId: vol.id,
          subKey: `slat-${i + 1}`,
          kind: 'POSITIVE_SLATS',
          face: vol.face,
          xMm: rx,
          yMm: ry,
          widthMm: rw,
          heightMm: rh,
          ...slatBox,
          thicknessMm: round3(vol.thicknessMm),
          cornerRadiusMm: 0,
          ...(vol.materialId ? { materialId: vol.materialId } : {}),
          ...(vol.materialType ? { materialType: vol.materialType } : {}),
          ...(vol.label ? { label: vol.label } : {}),
          ...(isHidden ? { hidden: true } : {}),
        });
      }

      const linearM = round3((slatCount * slatLen) / 1000);
      totalLinearMeters = round3(totalLinearMeters + linearM);
      bomParts.push({
        id: `${vol.id}-slats`,
        sourceOpId: vol.id,
        kind: 'POSITIVE_SLATS',
        partKey: `pos-slats-${vol.id}`,
        partName: vol.label ?? `میله‌ای برجسته (${slatCount} عدد)`,
        widthMm: isVert ? sw : slatLen,
        heightMm: isVert ? slatLen : sw,
        thicknessMm: round3(vol.thicknessMm),
        quantity: slatCount,
        requiresCnc: false,
        hasMiter45: false,
        linearMeters: linearM,
        ...(vol.materialId ? { materialId: vol.materialId } : {}),
        ...(vol.materialType ? { materialType: vol.materialType } : {}),
        face: vol.face,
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
    regions,
    bomParts,
    maxFrontProtrusionMm: round3(maxFrontProtrusionMm),
    maxBackProtrusionMm: round3(maxBackProtrusionMm),
    totalLinearMeters: round3(totalLinearMeters),
  };
}
