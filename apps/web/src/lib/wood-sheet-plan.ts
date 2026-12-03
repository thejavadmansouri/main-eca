export interface CutPart {
  id?: string;
  name: string;
  material?: string;
  thicknessMm?: number;
  lengthMm: number;
  widthMm: number;
  count: number;
  grain?: string;
  /** اگر رگه باید بین لنگه‌ها/کشوها پیوسته بماند، چرخش قطعه مجاز نیست. */
  continuousGrain?: boolean;
  grainGroupCode?: string;
}

export const stock = { length: 2800, width: 1220, trim: 5, kerf: 3 };
type Rect = { x: number; y: number; l: number; w: number };
type Sheet = {
  material: string;
  thickness: number;
  free: Rect[];
  cuts: (Rect & { name: string; partId?: string; pieceIndex: number; rotated?: boolean; grainGroupCode?: string })[];
};
const area = (r: Rect) => r.l * r.w;
export const reusable = (r: Rect) => Math.min(r.l, r.w) >= 150 && Math.max(r.l, r.w) >= 300;

// Guillotine layout. The first cut runs along the sheet length.
// Keep the listed orientation unless the part explicitly allows free rotation (grain === "NONE" and !continuousGrain).
export function planSheets(parts: CutPart[]) {
  const sheets: Sheet[] = [];
  const errors: string[] = [];
  const usable = { x: stock.trim, y: stock.trim, l: stock.length - 2 * stock.trim, w: stock.width - 2 * stock.trim };
  const sorted = [...parts].sort((a, b) => b.widthMm * b.lengthMm - a.widthMm * a.lengthMm);
  let pieces = 0;
  for (const part of sorted) {
    const baseL = part.grain === "HORIZONTAL" ? part.widthMm : part.lengthMm;
    const baseW = part.grain === "HORIZONTAL" ? part.lengthMm : part.widthMm;
    const canRotate = (!part.grain || part.grain === "NONE") && !part.continuousGrain;
    const fitsNormal = baseL > 0 && baseL <= usable.l && baseW > 0 && baseW <= usable.w;
    const fitsRotated = canRotate && baseW > 0 && baseW <= usable.l && baseL > 0 && baseL <= usable.w;

    if (
      !part.material?.trim() ||
      !(part.thicknessMm && part.thicknessMm > 0) ||
      (!fitsNormal && !fitsRotated) ||
      !Number.isSafeInteger(part.count) ||
      part.count < 1
    ) {
      errors.push(part.name);
      continue;
    }
    pieces += part.count;
    if (pieces > 5000) {
      errors.push("سقف چیدمان ۵۰۰۰ قطعه است");
      break;
    }
    for (let n = 0; n < part.count; n++) {
      let best: { sheet: Sheet; index: number; size: number; l: number; w: number; rotated: boolean } | undefined;
      for (const sheet of sheets) {
        if (sheet.material !== part.material.trim() || sheet.thickness !== part.thicknessMm) continue;
        sheet.free.forEach((r, index) => {
          if (fitsNormal && r.l >= baseL && r.w >= baseW && (!best || area(r) < best.size)) {
            best = { sheet, index, size: area(r), l: baseL, w: baseW, rotated: false };
          }
          if (fitsRotated && r.l >= baseW && r.w >= baseL && (!best || area(r) < best.size)) {
            best = { sheet, index, size: area(r), l: baseW, w: baseL, rotated: true };
          }
        });
      }
      if (!best) {
        const sheet: Sheet = { material: part.material.trim(), thickness: part.thicknessMm, free: [{ ...usable }], cuts: [] };
        sheets.push(sheet);
        const useRot = !fitsNormal && fitsRotated;
        best = {
          sheet,
          index: 0,
          size: area(usable),
          l: useRot ? baseW : baseL,
          w: useRot ? baseL : baseW,
          rotated: useRot,
        };
      }
      const { sheet, index, l, w, rotated } = best;
      const [r] = sheet.free.splice(index, 1);
      sheet.cuts.push({
        x: r.x,
        y: r.y,
        l,
        w,
        name: part.name,
        partId: part.id,
        pieceIndex: n + 1,
        rotated,
        grainGroupCode: part.grainGroupCode,
      });
      const right = r.l - l - stock.kerf;
      const bottom = r.w - w - stock.kerf;
      if (right > 0) sheet.free.push({ x: r.x + l + stock.kerf, y: r.y, l: right, w });
      if (bottom > 0) sheet.free.push({ x: r.x, y: r.y + w + stock.kerf, l: r.l, w: bottom });
    }
  }
  const raw = sheets.length * stock.length * stock.width;
  const used = sheets.reduce((sum, s) => sum + s.cuts.reduce((a, r) => a + area(r), 0), 0);
  const saved = sheets.reduce((sum, s) => sum + s.free.filter(reusable).reduce((a, r) => a + area(r), 0), 0);
  return { sheets, errors, raw, used, saved, scrap: raw - used - saved };
}
