import {
  canonicalJsonStringify,
  createCarcassAssemblySpec,
  duplicateParametricAssembly,
  parametricAssemblySpecSchema,
  parametricPartSchema,
  type ParametricAssemblySpec,
} from '@warehouse-os/wood-engine';
export type Unit = { id: number; width: number; front: 'open' | 'single' | 'pair'; shelves: number };
export type Kitchen = {
  units: Unit[];
  height: number;
  depth: number;
  thickness: number;
  upper: boolean;
  upperHeight: number;
  upperDepth: number;
  clearance: number;
  counter: boolean;
  gap: number;
  materialId?: string;
  materialType?: string;
};

export function kitchenSpec(k: Kitchen) {
  const { thickness: t, gap } = k;
  const length = k.units.reduce((n, u) => n + u.width, 0);
  if (
    !k.units.length ||
    k.units.length > 12 ||
    new Set(k.units.map((u) => u.id)).size !== k.units.length ||
    ![t, k.height, k.depth, gap, ...(k.upper ? [k.upperHeight, k.upperDepth, k.clearance] : [])].every(
      (n) => Number.isFinite(n) && n > 0,
    )
  )
    throw Error('اندازه‌ها و فاصله‌ها باید مثبت باشند.');
  if (k.upper && k.upperDepth > k.depth) throw Error('عمق کابینت بالا از پایین بیشتر است.');
  const material = { materialId: k.materialId, materialType: k.materialType };
  const parts: ParametricAssemblySpec['parts'] = [],
    joints: ParametricAssemblySpec['joints'] = [],
    constraints: ParametricAssemblySpec['constraints'] = [];
  const upperY = k.height + (k.counter ? t : 0) + k.clearance;
  let left = -length / 2;
  for (const u of k.units) {
    const w = u.width;
    if (
      !Number.isSafeInteger(u.id) ||
      !Number.isFinite(w) ||
      w <= 2 * t ||
      !Number.isInteger(u.shelves) ||
      u.shelves < 0 ||
      u.shelves > 8
    )
      throw Error('عرض یونیت و تعداد طبقه‌ها را بررسی کن.');
    for (const upper of k.upper ? [false, true] : [false]) {
      const id = (upper ? 'wall' : 'base') + '-' + u.id;
      const h = upper ? k.upperHeight : k.height,
        d = upper ? k.upperDepth : k.depth;
      const y = upper ? upperY : 0,
        z = (d - k.depth) / 2,
        x = left + w / 2;
      if (h <= (2 + u.shelves) * t || d <= t || gap * 3 >= Math.min(w, h))
        throw Error('برای طبقه‌ها یا درها جای کافی نیست.');
      const unit = duplicateParametricAssembly(
        createCarcassAssemblySpec({
          lengthMm: w,
          heightMm: h,
          depthMm: d,
          leftWallThicknessMm: t,
          rightWallThicknessMm: t,
          topPanelThicknessMm: t,
          bottomPanelThicknessMm: t,
          shelfThicknessMm: t,
          shelfCount: u.shelves,
          ...material,
        }),
        id,
      ).spec;
      for (const p of unit.parts) {
        const tr = p.localTransformMm;
        parts.push({
          ...p,
          partKey: id + '-' + p.partKey,
          label: (upper ? 'دیواری ' : 'زمینی ') + u.id + ' · ' + p.label,
          localTransformMm: { ...tr, xMm: tr.xMm + x, yMm: tr.yMm + y, zMm: tr.zMm + z },
        });
      }
      // Each board already has the clear span of its unit. A second deduction
      // would recalculate its width from the full kitchen length.
      joints.push(...unit.joints.map(j=>({...j,deductFrom:'NEITHER' as const})));
      constraints.push(...unit.constraints);
      const count = u.front === 'pair' ? 2 : u.front === 'single' ? 1 : 0;
      if (count) {
        const doorW = (w - gap * (count + 1)) / count;
        for (let i = 0; i < count; i++) {
          const key = id + '-door-' + i;
          parts.push(
            parametricPartSchema.parse({
              partId: key,
              partKey: key,
              label: (upper ? 'در دیواری ' : 'در زمینی ') + u.id + ' · ' + (i + 1),
              semanticRole: 'DOOR',
              ...material,
              dimsMm: { widthMm: doorW, heightMm: h - 2 * gap, thicknessMm: t },
              localTransformMm: {
                xMm: left + gap + doorW / 2 + i * (doorW + gap),
                yMm: y + h / 2,
                zMm: z + (d + t) / 2,
              },
            }),
          );
        }
      }
    }
    left += w;
  }
  if (k.counter)
    parts.push(
      parametricPartSchema.parse({
        partId: 'worktop',
        partKey: 'worktop',
        label: 'صفحهٔ روی کابینت',
        semanticRole: 'COUNTERTOP',
        orientation: 'HORIZONTAL_BOARD',
        ...material,
        dimsMm: { widthMm: length, heightMm: k.depth + t, thicknessMm: t },
        localTransformMm: { xMm: 0, yMm: k.height + t / 2, zMm: t / 2 },
      }),
    );
  parts[0]!.metadata = { ...parts[0]!.metadata, kitchenV1: structuredClone(k) };
  return parametricAssemblySpecSchema.parse({
    ...createCarcassAssemblySpec({
      lengthMm: length,
      depthMm: k.depth,
      heightMm: k.height,
      shelfCount: 0,
      ...material,
    }),
    assemblyKind: 'CABINET',
    partName: k.units.length === 1 ? 'یونیت سفارشی' : 'آشپزخانه خطی',
    thicknesses: {
      leftWallThicknessMm: t,
      rightWallThicknessMm: t,
      topPanelThicknessMm: t,
      bottomPanelThicknessMm: t,
      shelfThicknessMm: t,
    },
    parts,
    joints,
    constraints,
    overallDimsMm: {
      lengthMm: length,
      depthMm: k.depth + t,
      heightMm: k.upper ? upperY + k.upperHeight : k.height + (k.counter ? t : 0),
    },
  });
}

export function readKitchen(spec: Record<string, unknown>): Kitchen | undefined {
  const first = Array.isArray(spec.parts) ? spec.parts[0] : undefined;
  const k = first?.metadata?.kitchenV1 as Kitchen | undefined;
  if (!k) return;
  try {
    kitchenSpec(k);
    return structuredClone(k);
  } catch {
    return;
  }
}
export function kitchenUpdate(previous: Record<string, unknown>, next: Kitchen) {
  const old = readKitchen(previous);
  if (!old || canonicalJsonStringify(previous) !== canonicalJsonStringify(kitchenSpec(old)))
    throw Error('این طرح در بخش پیشرفته تغییر کرده است. برای حفظ تغییرها، از همان بخش ادامه بده.');
  return kitchenSpec(next);
}
