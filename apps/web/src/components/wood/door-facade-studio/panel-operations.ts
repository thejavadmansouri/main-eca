import { z } from 'zod';
import { solveFaceFeatures, solvePositiveVolumes, type FaceFeatureOp, type RaisedPadVolume, type StudioRow } from '@warehouse-os/wood-engine';
import type { Point } from './panel-layout';

// Coordinates are in mm from the lower left of the front face. For a groove,
// dx/dy are a directed chord. A signed rise preserves which way the arc bends.
const opSchema = z.strictObject({
  id: z.string().min(1), kind: z.enum(['groove', 'pocket', 'pad']),
  x: z.number(), y: z.number(), dx: z.number(), dy: z.number(),
  depth: z.number().positive(), through: z.boolean(),
  rise: z.number(), width: z.number().positive(),
  profile: z.array(z.object({ xMm: z.number(), yMm: z.number() })).min(3).max(2048).optional(),
});
export type PanelOperation = z.infer<typeof opSchema>;
export type PanelTool = PanelOperation['kind'];
export const opNames = { groove: 'شیار منحنی', pocket: 'برش مستطیلی', pad: 'حجم برجسته' };
const round = (n: number) => Math.round(n * 1000) / 1000;
const vertex = (x: number, y: number) => ({ xMm: round(x), yMm: round(y) });
export const chordErrorMm = 0.05;

export function crown(op: PanelOperation): Point {
  const length = Math.hypot(op.dx, op.dy) || 1;
  return { x: op.x + op.dx/2 - op.dy * op.rise / length, y: op.y + op.dy/2 + op.dx * op.rise / length };
}

export function outline(op: PanelOperation) {
  const { x, y, dx, dy, rise, width } = op;
  if (op.kind !== 'groove') {
    if (dx <= 0 || dy <= 0) return [];
    if (op.profile) return op.profile.map(p => vertex(x + p.xMm*dx, y + p.yMm*dy));
    return [vertex(x,y), vertex(x+dx,y), vertex(x+dx,y+dy), vertex(x,y+dy)];
  }
  const length = Math.hypot(dx, dy);
  if (length < 1 || Math.abs(rise) > length/2) return [];
  const ux = dx / length, uy = dy / length;
  const local = (u: number, v: number) => vertex(x + ux*u - uy*v, y + uy*u + ux*v);
  if (rise === 0) return [local(0,-width/2),local(length,-width/2),local(length,width/2),local(0,width/2)];
  // The two sides are concentric arcs, so the width is measured normal to the path.
  const radius = length*length/(8*Math.abs(rise)) + Math.abs(rise)/2;
  if (radius <= width/2) return [];
  const halfAngle = 2*Math.atan(2*Math.abs(rise)/length);
  const sign = Math.sign(rise);
  // Reserve 0.001 mm for rounding. Include the crown in both contours.
  const step = Math.acos(1 - (chordErrorMm - 0.001)/(radius + width/2));
  const count = 2*Math.ceil(halfAngle/(2*step));
  if (!Number.isFinite(count) || count > 1024 || !count) return [];
  function side(offset: number) {
    const r = radius + offset;
    return Array.from({length: count + 1}, (_, i) => {
      const a = (2*i/count - 1) * halfAngle;
      return local(length/2 + r*Math.sin(a), rise + sign*(offset - 2*r*Math.sin(a/2)**2));
    });
  }
  const points = side(-width/2).concat(side(width/2).reverse());
  return sign === 1 ? points : points.reverse();
}

function surfaceFor(ops: PanelOperation[]) {
  const faceFeatures: FaceFeatureOp[] = [];
  const positiveVolumes: RaisedPadVolume[] = [];
  for (const op of ops) {
    if (op.kind === 'pad') {
      positiveVolumes.push({
        id: op.id, kind: 'RAISED_PAD', label: opNames.pad, face: 'FRONT',
        refEdgeX: 'LEFT', refEdgeY: 'BOTTOM', centered: false, cornerRadiusMm: 0,
        xMm: op.x, yMm: op.y, widthMm: op.dx, heightMm: op.dy,
        thicknessMm: op.depth, mountMethod: 'GLUE_PRESS',
      });
    } else {
      faceFeatures.push({
        id: op.id, kind: 'CUSTOM_POLYGON', label: op.profile ? 'برش آزاد' : opNames[op.kind], face: 'FRONT',
        vertices: outline(op), through: op.through, ...(op.through ? {} : { depthMm: op.depth }),
      });
    }
  }
  return { faceFeatures, positiveVolumes };
}

// The manufacturing surface is authoritative. If another editor changed it,
// leave that project in the full editor instead of rebuilding stale parameters.
const cache = new WeakMap<StudioRow, { snapshot: string; ops: PanelOperation[] | null }>();
export function boardOps(row: StudioRow) {
  if (!row.spec.surface && !row.spec.boardOps) return [];
  const snapshot = JSON.stringify([row.spec.boardOps, row.spec.surface]);
  const last = cache.get(row);
  if (last?.snapshot === snapshot) return last.ops;
  const parsed = z.array(opSchema).safeParse(row.spec.boardOps);
  const stable = (v: unknown) => JSON.stringify(v, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a],[b]) => a.localeCompare(b))) : value);
  const ops = parsed.success && stable(surfaceFor(parsed.data)) === stable(row.spec.surface) ? parsed.data : null;
  cache.set(row, {snapshot, ops});
  return ops;
}

export function buildSurface(ops: PanelOperation[], width: number, height: number, thickness: number, minWeb = 4) {
  const size = { panelWidthMm: width, panelHeightMm: height, panelThicknessMm: thickness };
  if (![width, height, thickness].every(n => Number.isFinite(n) && n > 0)) return { error: 'ابعاد قطعه نامعتبر است.' };
  const boxes: Array<{left: number; right: number; top: number; bottom: number}> = [];
  for (const op of ops) {
    if (!opSchema.safeParse(op).success) return { error: 'اندازه‌ها را بررسی کنید.' };
    const path = outline(op);
    if (path.length < 3) return { error: 'طول مسیر را بیشتر یا عرض و خیز را کمتر کنید.' };
    if (!op.through && op.kind !== 'pad' && (thickness - op.depth < minWeb || op.depth >= thickness)) {
      return { error: 'حداقل ضخامت باقی‌مانده ' + minWeb + ' میلی‌متر است.' };
    }
    const xs = path.map(p => p.xMm), ys = path.map(p => p.yMm);
    const box = { left: Math.min(...xs), right: Math.max(...xs), top: Math.max(...ys), bottom: Math.min(...ys) };
    if (box.left <= 0 || box.bottom <= 0 || box.right >= width || box.top >= height) {
      return { error: 'شکل باید داخل قطعه و دور از لبه باشد.' };
    }
    if (boxes.some(b => b.right >= box.left && box.right >= b.left && b.top >= box.bottom && box.top >= b.bottom)) {
      return { error: 'محدودهٔ شکل‌ها روی هم افتاده است.' };
    }
    boxes.push(box);
  }
  const surface = surfaceFor(ops);
  const cuts = solveFaceFeatures({ ...size, features: surface.faceFeatures, minRemainingWebMm: minWeb });
  const pads = solvePositiveVolumes({ ...size, volumes: surface.positiveVolumes });
  if ([...cuts.issues, ...pads.issues].some(i => i.severity === 'BLOCKED')) return { error: 'هندسه یا عمق مجاز نیست.' };
  return { spec: { boardOps: ops, surface } };
}
