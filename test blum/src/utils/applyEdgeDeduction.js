import { blumEdgeBands, DimensionError, resolvePartDimensions } from '@warehouse-os/wood-engine/dimensions';

/**
 * کسر خودکار ضخامت نوار PVC از ابعاد قطعات قبل از ارسال به الگوریتم Nesting
 * 
 * نکته هندسی:
 * - نوارهای بالا و پایین به عرض (height) اضافه می‌شوند؛ پس ضخامت آنها باید از height کسر شود.
 * - نوارهای چپ و راست به طول (width) اضافه می‌شوند؛ پس ضخامت آنها باید از width کسر شود.
 */

/**
 * استخراج ضخامت نوار از برچسب فارسی/انگلیسی (مثلاً «PVC ۱میل» ← 1، «PVC ۲میل» ← 2)
 */
function parseBandLabelThickness(label, fallbackThickness) {
  if (label === null || label === undefined || label === false || label === '') return 0;
  if (typeof label === 'number') return label;
  const normalized = String(label)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .toLowerCase();
  const match = normalized.match(/(\d+(?:\.\d+)?)\s*(?:mm|میل)/);
  if (match) return Number(match[1]);
  return fallbackThickness;
}

/**
 * نرمال‌سازی ساختار لبه‌های قطعه به ضخامت نوار چهار ضلع { top, bottom, left, right }
 * پشتیبانی همزمان از:
 *   ۱. آرایه موتور قالب یونیت: [{ side: 'L'|'T'|'R'|'B', bandLabel, thickness }]
 *   ۲. شیء بولین/رشته‌ای: { top, bottom, left, right } یا { L1, L2, W1, W2 }
 *   ۳. فلگ‌های قدیمی: pvc1mm / pvc2mm
 */
export function resolveSideEdgeThicknesses(part, defaultThickness = 2) {
  const baseThickness = Number(part?.edgeThickness ?? defaultThickness);
  const sides = { top: 0, bottom: 0, left: 0, right: 0 };
  if (!part) return sides;

  const { edges } = part;

  if (Array.isArray(edges)) {
    edges.forEach((entry) => {
      if (!entry) return;
      const side = String(entry.side || '').trim().toUpperCase();
      const thk =
        entry.thickness !== undefined
          ? Number(entry.thickness)
          : entry.bandLabel !== undefined
            ? parseBandLabelThickness(entry.bandLabel, baseThickness)
            : baseThickness;
      if (side === 'L' || side === 'LEFT' || side === 'L1') sides.left = thk;
      else if (side === 'R' || side === 'RIGHT' || side === 'L2') sides.right = thk;
      else if (side === 'T' || side === 'TOP' || side === 'W1') sides.top = thk;
      else if (side === 'B' || side === 'BOTTOM' || side === 'W2') sides.bottom = thk;
    });
    return sides;
  }

  if (edges && typeof edges === 'object') {
    const resolveVal = (val) => {
      if (typeof val === 'number') return val;
      if (!val) return 0;
      if (typeof val === 'string') {
        return parseBandLabelThickness(val, baseThickness);
      }
      return baseThickness;
    };
    sides.top = resolveVal(edges.top ?? edges.W1);
    sides.bottom = resolveVal(edges.bottom ?? edges.W2);
    sides.left = resolveVal(edges.left ?? edges.L1);
    sides.right = resolveVal(edges.right ?? edges.L2);
    return sides;
  }

  if (part.pvc1mm || part.pvc2mm) {
    const t1 = part.edgeThickness !== undefined ? baseThickness : 1;
    const t2 = part.edgeThickness !== undefined ? baseThickness : 2;
    sides.top = part.pvc1mm ? t1 : 0;
    sides.bottom = part.pvc2mm ? t2 : part.pvc1mm ? t1 : 0;
    sides.left = part.pvc1mm ? t1 : 0;
    sides.right = part.pvc1mm ? t1 : 0;
  }

  return sides;
}

export function applyEdgeDeduction(parts, options = {}) {
  const { enabled = true, defaultThickness = 2, ignoreUnderMm = 0.5 } = options;
  return (parts || []).map((part) => {
    const bands = enabled && !part.edgeDeducted
      ? blumEdgeBands(resolveSideEdgeThicknesses(part, defaultThickness))
      : {};
    const result = resolvePartDimensions(part, bands, ignoreUnderMm);
    if (result.status === 'BLOCKED') throw new DimensionError(result.issues);
    const { finishedDims, cutDims, edgeBandsMm } = result;
    const maxBand = Math.max(0, ...Object.values(edgeBandsMm));
    return {
      ...part,
      finishedWidth: finishedDims.widthMm,
      finishedHeight: finishedDims.heightMm,
      width: cutDims.widthMm,
      height: cutDims.heightMm,
      // The designer bridge uses length for the finished size and height for the cut.
      length: finishedDims.heightMm,
      edgeDeducted: Boolean(part.edgeDeducted || maxBand || result.pressOversizePerSideMm ||
        result.cncTrimOversizePerSideMm || cutDims.widthMm !== finishedDims.widthMm ||
        cutDims.heightMm !== finishedDims.heightMm),
      deductedThickness: part.edgeDeducted ? (part.deductedThickness ?? 0) : maxBand,
    };
  });
}
