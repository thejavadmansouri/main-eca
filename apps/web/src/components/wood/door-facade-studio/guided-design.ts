import { createCarcassAssemblySpec, type ParametricAssemblySpec } from '@warehouse-os/wood-engine';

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
  if (![width, height, depth, t].every(n => Number.isFinite(n) && n > 0) ||
      Math.min(width, height, depth) <= t * 2) {
    throw new Error('اندازه‌ها باید مثبت و بزرگ‌تر از دو برابر ضخامت ورق باشند.');
  }
  return createCarcassAssemblySpec({
    partName: 'بدنهٔ کافی‌بار', lengthMm: width, heightMm: height, depthMm: depth,
    leftWallThicknessMm: t, rightWallThicknessMm: t, topPanelThicknessMm: t,
    bottomPanelThicknessMm: t, shelfThicknessMm: t, shelfCount: 0, materialId, materialType,
  });
}
