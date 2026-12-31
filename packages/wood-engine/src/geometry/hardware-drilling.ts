import { z } from 'zod';
import type { DfmIssue } from '../validation/dfm.js';
import { solveFaceFeatures, type CircularHoleFeature } from './surface/face-features.js';

const positive = z.number().positive();
const bore = { diameterMm: positive, depthMm: positive, edgeMm: positive, endMm: positive };
export const hardwareDrillingSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('hinge'), ...bore,
    side: z.enum(['left', 'right', 'top']), count: z.int().min(2).max(8) }),
  z.strictObject({ kind: z.literal('slide'), ...bore,
    side: z.enum(['left', 'right']), pitchMm: positive }),
]);
export type HardwareDrilling = z.infer<typeof hardwareDrillingSchema>;

// Finished face coordinates throughout. A drawer side is laid flat with +X
// pointing up the drawer and +Y pointing from the front edge towards the back.
export function hardwareCenters(pattern: HardwareDrilling, width: number, height: number) {
  if (pattern.kind === 'slide') {
    return [pattern.endMm, pattern.endMm + pattern.pitchMm].map(yMm => ({
      xMm: pattern.edgeMm, yMm, face: pattern.side === 'left' ? 'FRONT' as const : 'BACK' as const,
    }));
  }
  const span = pattern.side === 'top' ? width : height;
  return Array.from({ length: pattern.count }, (_, i) => {
    const t = pattern.endMm + i * (span - 2 * pattern.endMm) / (pattern.count - 1);
    return {
      xMm: pattern.side === 'top' ? t : pattern.side === 'left' ? pattern.edgeMm : width - pattern.edgeMm,
      yMm: pattern.side === 'top' ? height - pattern.edgeMm : t,
      face: 'BACK' as const,
    };
  });
}

export function compileHardwareDrilling(
  raw: unknown,
  ctx: {
    partId: string; widthMm: number; heightMm: number; thicknessMm: number;
    minRemainingWebMm?: number; toolDiameterMm?: number; role: string;
    otherOps: Record<string, unknown>[]; frontDepthMm?: number;
  },
): { issues: DfmIssue[]; cncOps: Record<string, unknown>[] } {
  const blocked = (message: string) => ({ issues: [{
    code: 'INVALID_DIMENSIONS' as const, severity: 'BLOCKED' as const,
    message, anchor: { partId: ctx.partId, field: 'boardDrilling' },
  }], cncOps: [] });
  const result = hardwareDrillingSchema.safeParse(raw);
  if (!result.success) return blocked('اندازه یا تعداد سوراخ‌های یراق معتبر نیست.');
  const p = result.data;
  if (p.kind === 'slide' ? ctx.role !== 'DRAWER_SIDE_' + p.side.toUpperCase() : ctx.role !== 'DOOR')
    return blocked('نوع یراق با قطعه همخوان نیست.');
  const { widthMm: width, heightMm: height, thicknessMm: thickness } = ctx;
  const span = p.kind === 'hinge' && p.side === 'top' ? width : height;
  const pitch = p.kind === 'hinge' ? (span - 2*p.endMm) / (p.count-1) : p.pitchMm;
  if (pitch <= p.diameterMm) return blocked('فاصله مرکز سوراخ‌ها باید از قطر بیشتر باشد.');
  const centers = hardwareCenters(p, width, height);
  const radius = p.diameterMm / 2;
  if (centers.some(c => Math.min(c.xMm, c.yMm, width-c.xMm, height-c.yMm) <= radius))
    return blocked('سوراخ یراق به لبه قطعه می‌رسد.');
  const web = ctx.minRemainingWebMm ?? 4;
  if (thickness - p.depthMm - (ctx.frontDepthMm ?? 0) < web - 1e-6 || p.depthMm >= thickness)
    return blocked('عمق سوراخ زیاد است. حداقل گوشت باقی‌مانده ' + web + ' میلی‌متر است.');
  if (ctx.toolDiameterMm && ctx.toolDiameterMm > p.diameterMm)
    return blocked('قطر ابزار انتخاب‌شده از قطر سوراخ بیشتر است.');
  // An unknown or through cut on a shared face cannot be cleared by depth alone.
  if (ctx.otherOps.some(op => {
    if(op.type==='WINDOW_OPENING' && op.face==='FRONT' && op.through===true){
      const x0=Number(op.minXMm),x1=Number(op.maxXMm),y0=Number(op.minYMm),y1=Number(op.maxYMm);
      if(![x0,x1,y0,y1].every(Number.isFinite)||x0>=x1||y0>=y1)return true;
      return centers.some(c=>Math.hypot(Math.max(0,x0-c.xMm,c.xMm-x1),Math.max(0,y0-c.yMm,c.yMm-y1))<=radius+web);
    }
    return op.type === 'PANEL_OUTLINE' || op.through ||
      (op.face === 'BACK' || p.kind === 'slide') ||
      (typeof op.depthMm === 'number' && thickness - op.depthMm - p.depthMm < web);
  }))
    return blocked('تداخل با برش یا ماشین‌کاری دیگر را بررسی کنید.');
  const features: CircularHoleFeature[] = centers.map((c,i) => ({
    ...c, kind: 'CIRCULAR_HOLE', id: 'hardware-' + p.kind + '-' + (i+1),
    refEdgeX: 'LEFT', refEdgeY: 'BOTTOM', through: false, diameterMm: p.diameterMm, depthMm: p.depthMm,
  }));
  const plan = solveFaceFeatures({
    features, partId: ctx.partId, panelWidthMm: width, panelHeightMm: height,
    panelThicknessMm: thickness, minRemainingWebMm: web, toolDiameterMm: ctx.toolDiameterMm,
  });
  return { issues: plan.issues, cncOps: plan.cncOps.map(op => ({ ...op, hardware: p.kind, side: p.side })) };
}
