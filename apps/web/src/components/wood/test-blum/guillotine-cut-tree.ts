/**
 * درخت برش گیوتینی (Guillotine Cut Tree)، نواحی ممنوعه (Exclusion Zones)
 * و تولید دنباله گام‌به‌گام برش اره برای پنل‌بر (Panel Saw) و اره‌دیسکی/ریلی (Track Saw)
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SheetExclusionZone {
  id: string;
  name?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** اگر خالی باشد روی همه ورق‌ها اعمال می‌شود؛ در غیر این صورت فقط روی شماره ورق یا شناسه پرتی مشخص */
  sheetIndex?: number;
}

export type CutOrientation = "H" | "V";
export type SawMode = "panel_saw" | "track_saw";

export interface RawGuillotineCut {
  stage: number;
  orientation: CutOrientation;
  /** مختصات خط برش در راستای عمود بر برش (Y برای افقی، X برای عمودی) */
  coordinate: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** طول برش به میلی‌متر */
  cutLengthMm: number;
  /** اندازه گونیای پنل‌بر از لبه مرجع ناحیه */
  fenceSettingMm: number;
  partName?: string;
}

export interface CuttingStep extends RawGuillotineCut {
  stepNumber: number;
  description: string;
}

export interface TrackedFreeRect extends Rect {
  stage: number;
}

/**
 * برش نواحی ممنوعه (Exclusion Zones) از مستطیل قابل استفاده ورق
 * با روش برش‌های متوالی بدون هم‌پوشانی تا قطعات روی نواحی عیب/گیره قرار نگیرند.
 */
export function carveExclusionZones(
  usableRect: Rect,
  zones: SheetExclusionZone[] = [],
  marginMm = 0,
): TrackedFreeRect[] {
  let rects: TrackedFreeRect[] = [{ ...usableRect, stage: 1 }];

  for (const z of zones) {
    const zx1 = Math.max(usableRect.x, z.x - marginMm);
    const zy1 = Math.max(usableRect.y, z.y - marginMm);
    const zx2 = Math.min(usableRect.x + usableRect.width, z.x + z.width + marginMm);
    const zy2 = Math.min(usableRect.y + usableRect.height, z.y + z.height + marginMm);

    if (zx2 <= zx1 || zy2 <= zy1) continue;

    const next: TrackedFreeRect[] = [];
    for (const r of rects) {
      const rx2 = r.x + r.width;
      const ry2 = r.y + r.height;

      const overlaps = zx1 < rx2 && zx2 > r.x && zy1 < ry2 && zy2 > r.y;
      if (!overlaps) {
        next.push(r);
        continue;
      }

      // تقسیم غیرهم‌پوشان به حداکثر ۴ مستطیل آزاد اطراف ناحیه ممنوعه
      // ۱. نوار چپ کامل
      if (zx1 > r.x) {
        next.push({ x: r.x, y: r.y, width: zx1 - r.x, height: r.height, stage: r.stage });
      }
      // ۲. نوار راست کامل
      if (zx2 < rx2) {
        next.push({ x: zx2, y: r.y, width: rx2 - zx2, height: r.height, stage: r.stage });
      }
      // ۳. نوار بالا (محدود بین zx1 و zx2)
      const midLeft = Math.max(r.x, zx1);
      const midRight = Math.min(rx2, zx2);
      if (midRight > midLeft && zy1 > r.y) {
        next.push({ x: midLeft, y: r.y, width: midRight - midLeft, height: zy1 - r.y, stage: r.stage });
      }
      // ۴. نوار پایین (محدود بین zx1 و zx2)
      if (midRight > midLeft && zy2 < ry2) {
        next.push({ x: midLeft, y: zy2, width: midRight - midLeft, height: ry2 - zy2, stage: r.stage });
      }
    }
    rects = next.filter((r) => r.width >= 10 && r.height >= 10);
  }

  return rects;
}

/**
 * مرتب‌سازی برش‌های خام گیوتینی متناسب با نوع دستگاه اره:
 * - panel_saw (اره‌پنل‌بر / دورکن): بر اساس مرحله (Stage) و هم‌ترازی گونیا (جهت + اندازه گونیا)
 * - track_saw (اره‌دیسکی / ریلی): بر اساس طولانی‌ترین پاس‌های سراسری و پیمایش خطی روی ورق
 */
export function buildCuttingSequence(
  rawCuts: RawGuillotineCut[],
  sawMode: SawMode = "panel_saw",
): CuttingStep[] {
  if (rawCuts.length === 0) return [];

  // حذف برش‌های تکراری کاملاً منطبق
  const deduped: RawGuillotineCut[] = [];
  const seen = new Set<string>();
  for (const c of rawCuts) {
    const key = `${c.orientation}:${Math.round(c.x1)}:${Math.round(c.y1)}:${Math.round(c.x2)}:${Math.round(c.y2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(c);
  }

  const sorted = [...deduped].sort((a, b) => {
    if (sawMode === "panel_saw") {
      if (a.stage !== b.stage) return a.stage - b.stage;
      if (a.orientation !== b.orientation) return a.orientation === "H" ? -1 : 1;
      if (a.fenceSettingMm !== b.fenceSettingMm) return a.fenceSettingMm - b.fenceSettingMm;
      return a.coordinate - b.coordinate;
    }

    // track_saw: پاس‌های سرتاسری طولانی‌تر اول (کاهش جابه‌جایی ریل)
    if (Math.abs(b.cutLengthMm - a.cutLengthMm) > 1) return b.cutLengthMm - a.cutLengthMm;
    if (a.orientation !== b.orientation) return a.orientation === "H" ? -1 : 1;
    return a.coordinate - b.coordinate;
  });

  return sorted.map((cut, index) => {
    const axisLabel = cut.orientation === "H" ? "برش افقی" : "برش عمودی";
    const coordAxis = cut.orientation === "H" ? "Y" : "X";
    const partSuffix = cut.partName ? ` · قطعه: ${cut.partName}` : "";
    const description =
      sawMode === "panel_saw"
        ? `مرحله ${cut.stage} · ${axisLabel} (گونیا ${Math.round(cut.fenceSettingMm)} mm، ${coordAxis}=${Math.round(cut.coordinate)} mm، طول ${Math.round(cut.cutLengthMm)} mm)${partSuffix}`
        : `پاس ${index + 1} · ${axisLabel} در ${coordAxis}=${Math.round(cut.coordinate)} mm (طول ریل ${Math.round(cut.cutLengthMm)} mm)${partSuffix}`;

    return {
      ...cut,
      stepNumber: index + 1,
      description,
    };
  });
}
