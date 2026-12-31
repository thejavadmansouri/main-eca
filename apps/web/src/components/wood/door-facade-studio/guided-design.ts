import { attachFront, type Attachment } from './face-attachment';
import {
  canonicalJsonStringify,
  parametricAssemblySpecSchema,
  createCarcassAssemblySpec,
  type ParametricAssemblySpec,
} from '@warehouse-os/wood-engine';

export interface Body {
  width: number;
  height: number;
  depth: number;
  thickness: number;
  materialId?: string;
  materialType?: string;
}

export function makeBody(body: Body): ParametricAssemblySpec {
  const { width, height, depth, thickness: t, materialId, materialType } = body;
  if (
    ![width, height, depth, t].every((n) => Number.isFinite(n) && n > 0) ||
    Math.min(width, height, depth) <= t * 2
  ) {
    throw new Error('اندازه‌ها باید مثبت و بزرگ‌تر از دو برابر ضخامت ورق باشند.');
  }
  return createCarcassAssemblySpec({
    partName: 'بدنهٔ کافی‌بار',
    lengthMm: width,
    heightMm: height,
    depthMm: depth,
    leftWallThicknessMm: t,
    rightWallThicknessMm: t,
    topPanelThicknessMm: t,
    bottomPanelThicknessMm: t,
    shelfThicknessMm: t,
    shelfCount: 0,
    materialId,
    materialType,
  });
}

export interface Design {
  body: Body;
  front: boolean;
  attachment?: Attachment;
  proportional?: { width: number; height: number };
}

export function fittedProfile(d: Design) {
  const { attachment: a, proportional: r } = d;
  if (!a || !r) return a;
  return {
    ...a,
    width: (a.width * d.body.width) / r.width,
    height: (a.height * d.body.height) / r.height,
  };
}

export function buildDesign(d: Design): ParametricAssemblySpec {
  const base = makeBody(d.body);
  const assembly = d.front ? attachFront(base, d.body.thickness, fittedProfile(d)) : base;
  const top = assembly.parts.find((p) => p.partId === 'part-top')!;
  top.metadata = { ...top.metadata, studioGuideV1: structuredClone(d) };
  return parametricAssemblySpecSchema.parse(assembly);
}

export function savedDesign(spec: Record<string, unknown>): Design | undefined {
  const parsed = parametricAssemblySpecSchema.safeParse(spec);
  if (!parsed.success) return;
  const design = parsed.data.parts.find((p) => p.partId === 'part-top')?.metadata?.studioGuideV1;
  if (!design || typeof design !== 'object' || !('body' in design)) return;
  try {
    const candidate = design as Design;
    buildDesign(candidate);
    return structuredClone(candidate);
  } catch {
    return;
  }
}

// Editing a regenerated part in the advanced inspector transfers ownership to that editor.
export function rebuildDesign(spec: Record<string, unknown>, next: Design) {
  const prev = savedDesign(spec);
  if (!prev || canonicalJsonStringify(spec) !== canonicalJsonStringify(buildDesign(prev))) {
    throw Error('قطعات در بخش پیشرفته تغییر کرده‌اند. برای حفظ تغییرها، از همان بخش ویرایش کن.');
  }
  return buildDesign(next);
}
