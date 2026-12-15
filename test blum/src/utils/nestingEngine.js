/**
 * الگوریتم بهینه‌سازی چیدمان برش ورق (Guillotine Cut / Bin Packing)
 * مناسب برای دستگاه‌های پنل‌بر و دورکن (برش‌های سرتاسری صنعتی)
 */

import { findNestingSpace, splitNestingSpace } from './cadKernel.js';

export const STANDARD_SHEETS = {
  '3660x1830': { name: 'ورق ۳۶۶ × ۱۸۳ سانتی‌متر (استاندارد ایران)', width: 3660, height: 1830 },
  '2500x2000': { name: 'ورق ۲۵۰ × ۲۰۰ سانتی‌متر (تست اسمارت‌کات / خاص)', width: 2500, height: 2000 },
  '2440x1220': { name: 'ورق ۲۴۴ × ۱۲۲ سانتی‌متر (ورق کوچک)', width: 2440, height: 1220 },
  '2800x2070': { name: 'ورق ۲۸۰ × ۲۰۷ سانتی‌متر (اروپایی)', width: 2800, height: 2070 },
};

export const PART_PALETTE = [
  '#0284c7', // آبی
  '#0d9488', // سبز سدری
  '#059669', // زمردی
  '#d97706', // کهربایی
  '#7c3aed', // بنفش
  '#ca8a04', // طلایی
  '#2563eb', // نیلی
  '#dc2626', // یاقوتی
  '#4f46e5', // لاجوردی
  '#9333ea', // ارغوانی
];

export class GuillotineSheet {
  constructor(width, height, kerf = 4, trim = 10) {
    this.fullWidth = width;
    this.fullHeight = height;
    this.kerf = kerf;
    this.trim = trim;

    // فضای مفید ورق پس از کسر حاشیه اصلاح (Trim) از ۴ طرف
    this.usableWidth = width - trim * 2;
    this.usableHeight = height - trim * 2;

    this.placedParts = [];
    // لیست مستطیل‌های خالی باقیمانده روی ورق
    this.freeRects = [
      {
        x: trim,
        y: trim,
        width: this.usableWidth,
        height: this.usableHeight,
      },
    ];
  }

  /**
   * پیدا کردن بهترین فضای خالی برای قرار دادن قطعه (Best Short Side Fit — کرنل WASM)
   */
  findBestRect(part) {
    if (!this.freeRects.length) return null;
    const w = Number(part?.width);
    const h = Number(part?.height);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      return null;
    }
    return findNestingSpace(this.freeRects, {
      width: w,
      height: h,
      allowRotation: Boolean(part.allowRotation),
    });
  }

  /**
   * قرار دادن قطعه و تقسیم فضای خالی به دو بخش گیوتینی (کرنل WASM)
   */
  placePart(part, splitRule = 'shorterAxis') {
    const match = this.findBestRect(part);
    if (!match) return false;

    const { rectIndex, rotated } = match;
    const rect = this.freeRects[rectIndex];

    const placedW = rotated ? part.height : part.width;
    const placedH = rotated ? part.width : part.height;

    // ثبت قطعه در ورق
    this.placedParts.push({
      ...part,
      id: part.id,
      name: part.name,
      x: rect.x,
      y: rect.y,
      width: placedW,
      height: placedH,
      originalWidth: part.width,
      originalHeight: part.height,
      rotated,
      color: part.color,
      material: part.material,
    });

    // حذف مستطیل قدیمی و تقسیم آن به دو مستطیل جدید با احتساب ضخامت تیغ (Kerf)
    this.freeRects.splice(rectIndex, 1);

    const splitRects = splitNestingSpace(rect, placedW, placedH, this.kerf, splitRule);
    if (splitRects.length > 0) {
      this.freeRects.push(...splitRects);
    }

    // ادغام پرتی‌های هم‌جوار برای ایجاد تکه‌های بزرگ‌تر و کاربردی‌تر
    this.mergeFreeRects();

    return true;
  }

  /**
   * ادغام پرتی‌های مجاور (Offcut Merging) برای یکپارچه‌سازی فضاهای خالی
   */
  mergeFreeRects() {
    let merged = true;
    while (merged) {
      merged = false;
      for (let i = 0; i < this.freeRects.length; i++) {
        for (let j = i + 1; j < this.freeRects.length; j++) {
          const a = this.freeRects[i];
          const b = this.freeRects[j];

          // ادغام افقی (ارتفاع و y یکسان، چسبیده به هم با تلرانس دقیق ۰.۰۱mm)
          if (Math.abs(a.y - b.y) <= 0.01 && Math.abs(a.height - b.height) <= 0.01) {
            if (Math.abs(a.x + a.width + this.kerf - b.x) <= 0.01) {
              a.width = b.x + b.width - a.x;
              this.freeRects.splice(j, 1);
              merged = true;
              break;
            }
            if (Math.abs(b.x + b.width + this.kerf - a.x) <= 0.01) {
              b.width = a.x + a.width - b.x;
              this.freeRects.splice(i, 1);
              merged = true;
              break;
            }
          }

          // ادغام عمودی (عرض و x یکسان، چسبیده به هم با تلرانس دقیق ۰.۰۱mm)
          if (Math.abs(a.x - b.x) <= 0.01 && Math.abs(a.width - b.width) <= 0.01) {
            if (Math.abs(a.y + a.height + this.kerf - b.y) <= 0.01) {
              a.height = b.y + b.height - a.y;
              this.freeRects.splice(j, 1);
              merged = true;
              break;
            }
            if (Math.abs(b.y + b.height + this.kerf - a.y) <= 0.01) {
              b.height = a.y + a.height - b.y;
              this.freeRects.splice(i, 1);
              merged = true;
              break;
            }
          }
        }
        if (merged) break;
      }
    }
  }

  getUsedArea() {
    return this.placedParts.reduce((sum, p) => sum + p.width * p.height, 0);
  }
}

/**
 * یافتن بهترین جهت قطعه درون یک نوار عمودی با عرض مشخص (stripW) و ارتفاع آزاد (availH)
 */
function pickOrientationForStrip(part, stripW, availH) {
  const opts = [];
  if (part.width <= stripW && part.height <= availH) {
    opts.push({ pw: part.width, ph: part.height, rotated: false, diff: stripW - part.width });
  }
  if (part.allowRotation && part.height <= stripW && part.width <= availH) {
    opts.push({ pw: part.height, ph: part.width, rotated: true, diff: stripW - part.height });
  }
  if (opts.length === 0) return null;
  // اولویت با جهتی است که بیشترین هم‌عرضی با عرض نوار داشته باشد تا فضای کناری هدر نرود
  opts.sort((a, b) => a.diff - b.diff || b.ph - a.ph);
  return opts[0];
}

/**
 * پر کردن یک نوار عمودی (عرض ثابت stripW، ارتفاع usableH) به روش برش سرتاسری دو‌مرحله‌ای
 */
function packSingleVerticalStrip(partsPool, stripW, usableH, kerf, mode, forcedSeedIdx = -1) {
  let curY = 0;
  let remH = usableH;
  const placed = [];
  const usedPoolIdx = new Set();
  const sideRects = [];

  // در حالت اولویت قطعه بذر (مثلاً بلندترین قطعه)، ابتدا خود قطعه بذر داخل نوار نشانده می‌شود
  if (forcedSeedIdx >= 0 && partsPool[forcedSeedIdx]) {
    const seedPart = partsPool[forcedSeedIdx];
    const seedOrient = pickOrientationForStrip(seedPart, stripW, remH);
    if (!seedOrient) {
      return { stripW, placed: [], usedPoolIdx, usedArea: 0, fillRatio: 0, sideRects: [] };
    }
    placed.push({
      ...seedPart,
      poolIdx: forcedSeedIdx,
      localX: 0,
      localY: curY,
      placedW: seedOrient.pw,
      placedH: seedOrient.ph,
      rotated: seedOrient.rotated,
    });
    usedPoolIdx.add(forcedSeedIdx);
    const sideW = stripW - seedOrient.pw - kerf;
    if (sideW >= 50 && seedOrient.ph >= 50) {
      sideRects.push({ localX: seedOrient.pw + kerf, localY: curY, width: sideW, height: seedOrient.ph });
    }
    curY += seedOrient.ph + kerf;
    remH = usableH - curY;
  }

  const candidates = [];
  partsPool.forEach((p, poolIdx) => {
    if (usedPoolIdx.has(poolIdx)) return;
    const o = pickOrientationForStrip(p, stripW, usableH);
    if (o) candidates.push({ poolIdx, part: p, ...o });
  });

  // مرتب‌سازی نامزدها: ابتدا هم‌عرض‌های دقیق نوار، سپس نزدیک‌ترین عرض‌ها
  candidates.sort((a, b) => {
    const aExact = a.diff <= 8 ? 0 : 1;
    const bExact = b.diff <= 8 ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;
    if (a.diff !== b.diff) return a.diff - b.diff;
    if (mode === 'short_first') return a.ph - b.ph;
    if (mode === 'area_desc') return b.pw * b.ph - a.pw * a.ph;
    return b.ph - a.ph; // tall_first
  });

  for (const c of candidates) {
    if (usedPoolIdx.has(c.poolIdx) || remH <= 0) continue;
    // بررسی دوباره برای حالتی که قطعه چرخیده یا هم‌ارتفاع با فضای مانده تنظیم شود
    const orient = pickOrientationForStrip(c.part, stripW, remH);
    if (!orient) continue;

    placed.push({
      ...c.part,
      poolIdx: c.poolIdx,
      localX: 0,
      localY: curY,
      placedW: orient.pw,
      placedH: orient.ph,
      rotated: orient.rotated,
    });
    usedPoolIdx.add(c.poolIdx);

    const sideW = stripW - orient.pw - kerf;
    if (sideW > 0 && orient.ph > 0) {
      sideRects.push({ localX: orient.pw + kerf, localY: curY, width: sideW, height: orient.ph });
    }

    curY += orient.ph + kerf;
    remH = usableH - curY;
    if (remH <= 0) break;
  }

  // تکمیل فضای باقیمانده پایین نوار یا کناره‌های نوار با قطعات کوچک‌تر
  if (remH >= 20) {
    const fillerBox = new GuillotineSheet(stripW, remH, kerf, 0);
    const leftoverCands = [];
    partsPool.forEach((p, poolIdx) => {
      if (usedPoolIdx.has(poolIdx)) return;
      const o = pickOrientationForStrip(p, stripW, remH);
      if (o) leftoverCands.push({ poolIdx, part: p, ...o });
    });
    leftoverCands.sort((a, b) => a.diff - b.diff || b.pw * b.ph - a.pw * a.ph);
    for (const c of leftoverCands) {
      if (fillerBox.placePart(c.part, 'maxArea')) {
        const last = fillerBox.placedParts[fillerBox.placedParts.length - 1];
        placed.push({
          ...c.part,
          poolIdx: c.poolIdx,
          localX: last.x,
          localY: curY + last.y,
          placedW: last.width,
          placedH: last.height,
          rotated: last.rotated,
        });
        usedPoolIdx.add(c.poolIdx);
      }
    }
    fillerBox.freeRects.forEach((fr) => {
      if (fr.width > 0 && fr.height > 0) {
        sideRects.push({ localX: fr.x, localY: curY + fr.y, width: fr.width, height: fr.height });
      }
    });
  } else if (remH > 0) {
    sideRects.push({ localX: 0, localY: curY, width: stripW, height: remH });
  }

  const usedArea = placed.reduce((s, p) => s + p.placedW * p.placedH, 0);
  const stripArea = stripW * usableH;
  return {
    stripW,
    placed,
    usedPoolIdx,
    usedArea,
    fillRatio: stripArea > 0 ? usedArea / stripArea : 0,
    sideRects,
  };
}

/**
 * بهینه‌ساز نواری/ستونی گیلوتینی (الهام‌گرفته از SmartCUT برای رسیدن به راندمان ۹۶٪+)
 */
function runStripGuillotine(expandedParts, sheetWidth, sheetHeight, kerf, trim, transpose = false, scoreMode = 'fill_ratio', itemMode = 'tall_first', seedLongest = false) {
  const effW = transpose ? sheetHeight : sheetWidth;
  const effH = transpose ? sheetWidth : sheetHeight;
  const usableW = effW - trim * 2;
  const usableH = effH - trim * 2;

  let remaining = expandedParts.map((p) =>
    transpose
      ? { ...p, width: p.height, height: p.width, _transposedSource: true }
      : { ...p, _transposedSource: false }
  );

  const sheets = [];
  const unplaced = [];

  while (remaining.length > 0) {
    // حذف قطعاتی که اصلاً در ابعاد مفید ورق جا نمی‌شوند
    const valid = [];
    for (const p of remaining) {
      const fitsNormal = p.width <= usableW && p.height <= usableH;
      const fitsRot = p.allowRotation && p.height <= usableW && p.width <= usableH;
      if (fitsNormal || fitsRot) valid.push(p);
      else unplaced.push(p);
    }
    remaining = valid;
    if (remaining.length === 0) break;

    const sheet = new GuillotineSheet(effW, effH, kerf, trim);
    sheet.freeRects = [];
    let curX = trim;
    let remW = usableW;

    while (remaining.length > 0 && remW > 0) {
      // پیدا کردن بلندترین قطعه باقیمانده (برای استراتژی رزرو قطعات بزرگ در ابتدا)
      let longestIdx = -1;
      if (seedLongest) {
        let maxSide = -1;
        remaining.forEach((p, idx) => {
          const canFit =
            (p.width <= remW && p.height <= usableH) ||
            (p.allowRotation && p.height <= remW && p.width <= usableH);
          if (canFit) {
            const side = Math.max(p.width, p.height);
            if (side > maxSide) {
              maxSide = side;
              longestIdx = idx;
            }
          }
        });
      }

      // جمع‌آوری عرض‌های کاندید از قطعات باقیمانده
      const widthSet = new Set();
      remaining.forEach((p) => {
        if (p.width <= remW && p.height <= usableH) widthSet.add(p.width);
        if (p.allowRotation && p.height <= remW && p.width <= usableH) widthSet.add(p.height);
      });
      if (widthSet.size === 0) break;

      let bestStrip = null;
      let bestContainsSeed = null;
      for (const candW of widthSet) {
        const res = packSingleVerticalStrip(
          remaining,
          candW,
          usableH,
          kerf,
          itemMode,
          seedLongest ? longestIdx : -1
        );
        if (res.placed.length === 0) continue;

        const pickBetter = (prev) =>
          !prev ||
          (scoreMode === 'area'
            ? res.usedArea > prev.usedArea || (res.usedArea === prev.usedArea && res.fillRatio > prev.fillRatio)
            : res.fillRatio > prev.fillRatio + 0.0005 ||
              (Math.abs(res.fillRatio - prev.fillRatio) <= 0.0005 && res.usedArea > prev.usedArea));

        if (pickBetter(bestStrip)) bestStrip = res;
        if (longestIdx !== -1 && res.usedPoolIdx.has(longestIdx) && pickBetter(bestContainsSeed)) {
          bestContainsSeed = res;
        }
      }

      const chosenStrip = bestContainsSeed || bestStrip;
      if (!chosenStrip) break;
      bestStrip = chosenStrip;

      bestStrip.placed.forEach((pl) => {
        sheet.placedParts.push({
          ...pl,
          id: pl.id,
          name: pl.name,
          x: curX + pl.localX,
          y: trim + pl.localY,
          width: pl.placedW,
          height: pl.placedH,
          originalWidth: transpose ? pl.height : pl.width,
          originalHeight: transpose ? pl.width : pl.height,
          rotated: pl.rotated,
          color: pl.color,
          material: pl.material,
        });
      });

      bestStrip.sideRects.forEach((sr) => {
        sheet.freeRects.push({
          x: curX + sr.localX,
          y: trim + sr.localY,
          width: sr.width,
          height: sr.height,
        });
      });

      remaining = remaining.filter((_, idx) => !bestStrip.usedPoolIdx.has(idx));
      curX += bestStrip.stripW + kerf;
      remW = usableW - (curX - trim);
    }

    if (remW > 0) {
      sheet.freeRects.push({ x: curX, y: trim, width: remW, height: usableH });
    }

    // اگر قرار است چیدمان ترانهاده بوده باشد، مختصات را به محور اصلی ورق برمی‌گردانیم
    if (transpose) {
      sheet.fullWidth = sheetWidth;
      sheet.fullHeight = sheetHeight;
      sheet.usableWidth = sheetWidth - trim * 2;
      sheet.usableHeight = sheetHeight - trim * 2;
      sheet.placedParts = sheet.placedParts.map((pp) => ({
        ...pp,
        x: pp.y,
        y: pp.x,
        width: pp.height,
        height: pp.width,
      }));
      sheet.freeRects = sheet.freeRects.map((fr) => ({
        x: fr.y,
        y: fr.x,
        width: fr.height,
        height: fr.width,
      }));
    }

    sheet.mergeFreeRects();
    sheets.push(sheet);
  }

  return { sheets, unplaced };
}

const LOCKED_GRAIN_DIRECTIONS = new Set(['LENGTHWISE', 'WIDTHWISE', 'VERTICAL', 'HORIZONTAL']);

function hasLockedGrainDirection(part) {
  if (!part?.grainDirection) return false;
  return LOCKED_GRAIN_DIRECTIONS.has(String(part.grainDirection).trim().toUpperCase());
}

/**
 * تابع اصلی اپتیمایز: ترکیب‌های چیدمان گیلوتینی و نواری/ستونی Smart-Strip را تست کرده
 * و کم‌ضایعات‌ترین چیدمان با کمترین تعداد ورق و بزرگ‌ترین پرتی یکپارچه را برمی‌گرداند.
 */
export function optimizeCutList(rawParts, options = {}) {
  const {
    sheetWidth = 3660,
    sheetHeight = 1830,
    kerf = 4,
    trim = 10,
    forceAllowRotation = null, // در صورت مقداردهی، برای همه اعمال می‌شود
    rotationMode = null, // 'smart' | 'free' | 'lock'
  } = options;

  const effectiveMode =
    rotationMode === 'free'
      ? 'free'
      : rotationMode === 'lock' || forceAllowRotation === false
      ? 'lock'
      : 'smart';

  // ۱. باز کردن تعداد قطعات بر اساس تیراژ (با حذف زیرمجموعه‌ها و اقلام غیرورقی)
  const expandedParts = [];
  rawParts.forEach((p, idx) => {
    if (p.sheetNestable === false || p.partKind === 'SUB_ASSEMBLY' || p.materialCostExempt === true) {
      return;
    }
    const count = p.count || 1;
    const color = p.color || PART_PALETTE[idx % PART_PALETTE.length];
    let canRotate;
    if (effectiveMode === 'lock') {
      canRotate = false;
    } else if (effectiveMode === 'free') {
      canRotate = true;
    } else {
      if (hasLockedGrainDirection(p) || p.allowRotation === false) {
        canRotate = false;
      } else {
        canRotate = forceAllowRotation !== null ? Boolean(forceAllowRotation) : (p.allowRotation ?? true);
      }
    }

    // استاندارد: عرض در راستای افقی ورق و ارتفاع در راستای عمودی ورق
    // اگر length و width به جای width و height بود هماهنگ می‌کنیم
    const partW = Number(p.width ?? p.w);
    const partH = Number(p.height ?? p.length ?? p.h);

    const origBaseId = String(p.baseId || p.partId || p.id || idx);
    for (let i = 0; i < count; i++) {
      const resolvedPieceIndex =
        count > 1 ? i + 1 : Number(p.pieceIndex) > 0 ? Number(p.pieceIndex) : 1;
      expandedParts.push({
        ...p,
        baseId: origBaseId,
        partId: String(p.partId || origBaseId),
        pieceIndex: resolvedPieceIndex,
        id:
          count > 1 || !p.baseId
            ? `${origBaseId}-${resolvedPieceIndex}`
            : p.id || `${origBaseId}-${resolvedPieceIndex}`,
        name: p.name || `قطعه ${idx + 1}`,
        width: partW,
        height: partH,
        allowRotation: canRotate,
        color,
        material: p.material,
      });
    }
  });

  if (expandedParts.length === 0) {
    return null;
  }

  // ۲. استراتژی‌های مرتب‌سازی برای تست چیدمان
  const sortStrategies = [
    { name: 'بیشترین مساحت (Max Area)', fn: (a, b) => b.width * b.height - a.width * a.height },
    { name: 'بلندترین ضلع (Max Side)', fn: (a, b) => Math.max(b.width, b.height) - Math.max(a.width, a.height) },
    { name: 'بیشترین طول (Max Width)', fn: (a, b) => b.width - a.width },
    { name: 'بیشترین عرض (Max Height)', fn: (a, b) => b.height - a.height },
  ];

  const splitRules = [
    { name: 'محور کوتاه‌تر (Shorter Axis)', id: 'shorterAxis' },
    { name: 'محور بلندتر (Longer Axis)', id: 'longerAxis' },
    { name: 'حداکثر پرتی یکپارچه (Max Offcut Area)', id: 'maxArea' },
  ];

  let bestResult = null;

  const isUsableRect = (r) =>
    Math.min(r.width, r.height) >= 200 && Math.max(r.width, r.height) >= 400;

  const rectQualityScore = (r) => {
    const shortS = Math.min(r.width, r.height);
    const longS = Math.max(r.width, r.height, 1);
    return r.width * r.height * (0.5 + 0.5 * (shortS / longS));
  };

  const evaluateCandidate = (sheets, unplaced, strategyLabel) => {
    const totalSheetArea = sheets.length * sheetWidth * sheetHeight;
    const totalUsedArea = sheets.reduce((sum, s) => sum + s.getUsedArea(), 0);
    const efficiency = totalSheetArea > 0 ? (totalUsedArea / totalSheetArea) * 100 : 0;

    // امتیازدهی کیفیت پرتی ورق آخر: ترجیح بزرگ‌ترین قطعه مربعی/مستطیلی قابل‌استفاده (مانند R5 در اسمارت‌کات)
    const lastFree = sheets.length ? sheets[sheets.length - 1].freeRects : [];
    const lastSheetMaxOffcut = lastFree.length ? Math.max(...lastFree.map(rectQualityScore), 0) : 0;

    const isBetter =
      !bestResult ||
      sheets.length < bestResult.sheets.length ||
      (sheets.length === bestResult.sheets.length && efficiency > bestResult.rawEfficiency + 0.05) ||
      (sheets.length === bestResult.sheets.length &&
        Math.abs(efficiency - bestResult.rawEfficiency) <= 0.05 &&
        lastSheetMaxOffcut > bestResult.lastSheetMaxOffcut);

    if (isBetter) {
      bestResult = {
        sheets: sheets.map((s, index) => {
          const sheetArea = s.fullWidth * s.fullHeight;
          const usableSheetArea = s.usableWidth * s.usableHeight;
          const trimArea = Math.max(0, sheetArea - usableSheetArea);
          const usedArea = s.getUsedArea();
          const allFreeArea = s.freeRects.reduce((sum, r) => sum + r.width * r.height, 0);
          const usableRects = s.freeRects.filter(isUsableRect);
          const usableOffcutArea = usableRects.reduce((sum, r) => sum + r.width * r.height, 0);
          const smallScrapArea = Math.max(0, allFreeArea - usableOffcutArea);
          const sawArea = Math.max(0, usableSheetArea - usedArea - allFreeArea);

          const effPct = Number(((usedArea / sheetArea) * 100).toFixed(1));
          const usableOffcutPct = Number(((usableOffcutArea / sheetArea) * 100).toFixed(1));
          const sawPct = Number(((sawArea / sheetArea) * 100).toFixed(2));
          const scrapPct = Number((((smallScrapArea + trimArea) / sheetArea) * 100).toFixed(1));

          const displayOffcuts = s.freeRects
            .filter((r) => r.width >= 50 && r.height >= 50)
            .sort((a, b) => a.y - b.y || a.x - b.x);
          let rIdx = 0;
          const labeledOffcuts = displayOffcuts.map((r) =>
            isUsableRect(r) ? { ...r, code: `R${++rIdx}` } : r
          );

          return {
            sheetNumber: index + 1,
            width: s.fullWidth,
            height: s.fullHeight,
            usableWidth: s.usableWidth,
            usableHeight: s.usableHeight,
            trim: s.trim,
            kerf: s.kerf,
            efficiency: effPct,
            usableOffcutPercent: usableOffcutPct,
            sawLossPercent: sawPct,
            scrapPercent: scrapPct,
            wastePercent: Number((100 - effPct).toFixed(1)),
            parts: s.placedParts,
            offcuts: labeledOffcuts,
            usedAreaM2: (usedArea / 1_000_000).toFixed(2),
          };
        }),
        totalSheets: sheets.length,
        rawEfficiency: efficiency,
        overallEfficiency: Number(efficiency.toFixed(1)),
        overallWaste: Number((100 - efficiency).toFixed(1)),
        totalParts: expandedParts.length,
        totalUsedAreaM2: (totalUsedArea / 1_000_000).toFixed(2),
        totalSheetAreaM2: (totalSheetArea / 1_000_000).toFixed(2),
        unplaced,
        lastSheetMaxOffcut,
        winningStrategy: strategyLabel,
      };
    }
  };

  // ۳الف. اجرای ۱۲ استراتژی کلاسیک BSSF گیلوتین
  for (const sortStrat of sortStrategies) {
    const sortedParts = [...expandedParts].sort(sortStrat.fn);

    for (const splitRule of splitRules) {
      const sheets = [];
      const unplaced = [];

      for (const part of sortedParts) {
        let placed = false;

        for (const sheet of sheets) {
          if (sheet.placePart(part, splitRule.id)) {
            placed = true;
            break;
          }
        }

        if (!placed) {
          const newSheet = new GuillotineSheet(sheetWidth, sheetHeight, kerf, trim);
          if (newSheet.placePart(part, splitRule.id)) {
            sheets.push(newSheet);
          } else {
            unplaced.push(part);
          }
        }
      }

      evaluateCandidate(sheets, unplaced, `${sortStrat.name} + ${splitRule.name}`);
    }
  }

  // ۳ب. اجرای استراتژی‌های نواری/ستونی چندمرحله‌ای (Smart-Strip Vertical & Horizontal)
  const stripConfigs = [
    { transpose: false, scoreMode: 'fill_ratio', itemMode: 'tall_first', seedLongest: false, label: 'ستون عمودی (بیشترین پرشدگی ستون)' },
    { transpose: false, scoreMode: 'fill_ratio', itemMode: 'tall_first', seedLongest: true, label: 'ستون عمودی (اولویت قطعات بلند Smart-Strip)' },
    { transpose: false, scoreMode: 'fill_ratio', itemMode: 'short_first', seedLongest: false, label: 'ستون عمودی (پشته‌چینی ریزها اول)' },
    { transpose: false, scoreMode: 'area', itemMode: 'area_desc', seedLongest: false, label: 'ستون عمودی (حداکثر مساحت)' },
    { transpose: false, scoreMode: 'area', itemMode: 'area_desc', seedLongest: true, label: 'ستون عمودی (اولویت قطعه بلند + مساحت)' },
    { transpose: true, scoreMode: 'fill_ratio', itemMode: 'tall_first', seedLongest: false, label: 'نوار افقی (بیشترین پرشدگی نوار)' },
    { transpose: true, scoreMode: 'fill_ratio', itemMode: 'tall_first', seedLongest: true, label: 'نوار افقی (اولویت قطعات بلند Smart-Strip)' },
    { transpose: true, scoreMode: 'fill_ratio', itemMode: 'short_first', seedLongest: false, label: 'نوار افقی (پشته‌چینی ریزها اول)' },
    { transpose: true, scoreMode: 'area', itemMode: 'area_desc', seedLongest: false, label: 'نوار افقی (حداکثر مساحت)' },
  ];

  for (const cfg of stripConfigs) {
    const res = runStripGuillotine(
      expandedParts,
      sheetWidth,
      sheetHeight,
      kerf,
      trim,
      cfg.transpose,
      cfg.scoreMode,
      cfg.itemMode,
      cfg.seedLongest
    );
    evaluateCandidate(res.sheets, res.unplaced, cfg.label);
  }

  return bestResult;
}

// تابع سازگار با کامپوننت‌های قبلی
export function runNestingOptimization(partsList, options = {}) {
  const sheetDef = STANDARD_SHEETS[options.sheetSizeKey] || STANDARD_SHEETS['3660x1830'];
  return optimizeCutList(partsList, {
    sheetWidth: sheetDef.width,
    sheetHeight: sheetDef.height,
    kerf: options.kerf || 4,
    trim: options.trim || 10,
    forceAllowRotation: options.allowRotation !== undefined ? options.allowRotation : null,
    rotationMode: options.rotationMode ?? null,
  });
}
