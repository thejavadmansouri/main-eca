import type { CanonicalNestingPart } from '../studio-draft.js';
import type { SkinGrainDirection } from './layer-development.js';
import { fromUm, toUm } from '../geometry/parametric/coordinates.js';

export interface SheetPackingSpec {
  widthMm: number;
  heightMm: number;
  marginMm?: number;
  kerfMm?: number;
  allowRotation?: boolean;
  zeroGap?: boolean;
}

export interface SheetPackingPartInput {
  partId: string;
  partName?: string;
  widthMm: number;
  heightMm: number;
  quantity: number;
  grainDirection?: SkinGrainDirection;
  allowRotation?: boolean;
  materialId?: string;
  thicknessMm?: number;
}

export interface PackedSheetPlacement {
  partId: string;
  pieceIndex: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotated: boolean;
}

export interface PackedSheet {
  sheetIndex: number;
  widthMm: number;
  heightMm: number;
  usableWidthMm: number;
  usableHeightMm: number;
  marginMm: number;
  kerfMm: number;
  placements: PackedSheetPlacement[];
  utilizationRatio: number;
}

export interface UnplacedPackingPart {
  partId: string;
  pieceIndex: number;
  widthMm: number;
  heightMm: number;
  reason: string;
}

export interface SheetPackingResult {
  sheets: PackedSheet[];
  sheetCount: number;
  unplaced: UnplacedPackingPart[];
}

interface FreeRectUm {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Deterministic guillotine packer in integer micrometers.
 * Preserves explicit `marginMm: 0` via nullish coalescing (`??`) and keeps saw `kerfMm`
 * strictly independent of design reveal gaps (`T17`).
 */
export function packPartsOntoSheets(
  parts: readonly SheetPackingPartInput[],
  sheet: SheetPackingSpec,
): SheetPackingResult {
  const marginMm = sheet.marginMm ?? 0;
  const rawKerfMm = sheet.kerfMm ?? 4;
  const effectiveKerfMm = sheet.zeroGap ? 0 : rawKerfMm;
  const globalAllowRotation = sheet.allowRotation ?? false;

  // This low-level helper packs one stock type. Partition before calling it.
  function checkMm(value: number, field: string, allowZero = false) {
    if (!Number.isFinite(value) || !Number.isSafeInteger(toUm(value)) ||
        value < 0 || (toUm(value) === 0 && !(allowZero && value === 0))) {
      throw new RangeError(`Invalid ${field} for sheet packing`);
    }
  }
  checkMm(sheet.widthMm, 'sheet width');
  checkMm(sheet.heightMm, 'sheet height');
  checkMm(marginMm, 'margin', true);
  checkMm(rawKerfMm, 'kerf', true);
  for (const p of parts) {
    checkMm(p.widthMm, 'part width');
    checkMm(p.heightMm, 'part height');
    if (p.thicknessMm != null) checkMm(p.thicknessMm, 'thickness');
    if (!Number.isSafeInteger(p.quantity) || p.quantity < 1) {
      throw new RangeError('Invalid part quantity for sheet packing');
    }
    if (p.materialId !== parts[0]!.materialId || p.thicknessMm !== parts[0]!.thicknessMm) {
      throw new RangeError('Separate material and thickness groups before sheet packing');
    }
  }

  const sheetWUm = toUm(sheet.widthMm);
  const sheetHUm = toUm(sheet.heightMm);
  const marginUm = toUm(marginMm);
  const kerfUm = toUm(effectiveKerfMm);
  const usableWUm = sheetWUm - 2 * marginUm;
  const usableHUm = sheetHUm - 2 * marginUm;

  if (usableWUm <= 0 || usableHUm <= 0) {
    const unplaced: UnplacedPackingPart[] = [];
    for (const p of parts) {
      for (let q = 1; q <= p.quantity; q++) {
        unplaced.push({
          partId: p.partId,
          pieceIndex: q,
          widthMm: p.widthMm,
          heightMm: p.heightMm,
          reason: 'INVALID_USABLE_SHEET_DIMENSIONS',
        });
      }
    }
    return { sheets: [], sheetCount: 0, unplaced };
  }

  interface ExpandedPiece {
    partId: string;
    pieceIndex: number;
    wUm: number;
    hUm: number;
    widthMm: number;
    heightMm: number;
    canRotate: boolean;
  }

  const expanded: ExpandedPiece[] = [];
  for (const p of parts) {
    const grainLocked = p.grainDirection !== undefined && p.grainDirection !== 'NONE';
    const canRotate = globalAllowRotation && (p.allowRotation ?? true) && !grainLocked;
    for (let q = 1; q <= p.quantity; q++) {
      expanded.push({
        partId: p.partId,
        pieceIndex: q,
        wUm: toUm(p.widthMm),
        hUm: toUm(p.heightMm),
        widthMm: p.widthMm,
        heightMm: p.heightMm,
        canRotate,
      });
    }
  }

  // Deterministic area-descending sort, preserving input order on ties
  expanded.sort((a, b) => {
    const areaDiff = b.wUm * b.hUm - a.wUm * a.hUm;
    if (areaDiff !== 0) return areaDiff;
    const maxDiff = Math.max(b.wUm, b.hUm) - Math.max(a.wUm, a.hUm);
    if (maxDiff !== 0) return maxDiff;
    if (a.partId !== b.partId) return a.partId < b.partId ? -1 : 1;
    return a.pieceIndex - b.pieceIndex;
  });

  const openSheets: Array<{ free: FreeRectUm[]; placements: PackedSheetPlacement[]; usedAreaUm2: number }> = [];
  const unplaced: UnplacedPackingPart[] = [];

  const canFitOnFreshSheet = (piece: ExpandedPiece) =>
    (piece.wUm <= usableWUm && piece.hUm <= usableHUm) ||
    (piece.canRotate && piece.hUm <= usableWUm && piece.wUm <= usableHUm);

  const tryPlaceInSheet = (
    st: { free: FreeRectUm[]; placements: PackedSheetPlacement[]; usedAreaUm2: number },
    piece: ExpandedPiece,
  ): boolean => {
    let bestIdx = -1;
    let bestRotated = false;
    let bestScore = Number.POSITIVE_INFINITY;

    for (let i = 0; i < st.free.length; i++) {
      const r = st.free[i]!;
      if (piece.wUm <= r.w && piece.hUm <= r.h) {
        const score = Math.min(r.w - piece.wUm, r.h - piece.hUm);
        if (score < bestScore) {
          bestScore = score;
          bestIdx = i;
          bestRotated = false;
        }
      }
      if (piece.canRotate && piece.hUm <= r.w && piece.wUm <= r.h) {
        const score = Math.min(r.w - piece.hUm, r.h - piece.wUm);
        if (score < bestScore) {
          bestScore = score;
          bestIdx = i;
          bestRotated = true;
        }
      }
    }

    if (bestIdx < 0) return false;

    const r = st.free.splice(bestIdx, 1)[0]!;
    const placedWUm = bestRotated ? piece.hUm : piece.wUm;
    const placedHUm = bestRotated ? piece.wUm : piece.hUm;

    st.placements.push({
      partId: piece.partId,
      pieceIndex: piece.pieceIndex,
      xMm: fromUm(r.x),
      yMm: fromUm(r.y),
      widthMm: fromUm(placedWUm),
      heightMm: fromUm(placedHUm),
      rotated: bestRotated,
    });
    st.usedAreaUm2 += placedWUm * placedHUm;

    const remRight = r.w - placedWUm - kerfUm;
    const remTop = r.h - placedHUm - kerfUm;

    // Guillotine split choosing larger leftover rectangle
    if (remRight * r.h >= r.w * remTop) {
      if (remRight > 0) {
        st.free.push({
          x: r.x + placedWUm + kerfUm,
          y: r.y,
          w: remRight,
          h: r.h,
        });
      }
      if (remTop > 0) {
        st.free.push({
          x: r.x,
          y: r.y + placedHUm + kerfUm,
          w: placedWUm,
          h: remTop,
        });
      }
    } else {
      if (remTop > 0) {
        st.free.push({
          x: r.x,
          y: r.y + placedHUm + kerfUm,
          w: r.w,
          h: remTop,
        });
      }
      if (remRight > 0) {
        st.free.push({
          x: r.x + placedWUm + kerfUm,
          y: r.y,
          w: remRight,
          h: placedHUm,
        });
      }
    }

    return true;
  };

  for (const piece of expanded) {
    if (!canFitOnFreshSheet(piece)) {
      unplaced.push({
        partId: piece.partId,
        pieceIndex: piece.pieceIndex,
        widthMm: piece.widthMm,
        heightMm: piece.heightMm,
        reason: 'EXCEEDS_USABLE_SHEET_DIMENSIONS',
      });
      continue;
    }

    let placed = false;
    for (const st of openSheets) {
      if (tryPlaceInSheet(st, piece)) {
        placed = true;
        break;
      }
    }
    if (!placed) {
      const fresh = {
        free: [{ x: marginUm, y: marginUm, w: usableWUm, h: usableHUm }],
        placements: [],
        usedAreaUm2: 0,
      };
      if (!tryPlaceInSheet(fresh, piece)) throw new Error('Fresh sheet placement failed');
      openSheets.push(fresh);
    }
  }

  const usableAreaUm2 = usableWUm * usableHUm;
  // Sweep the shorter active set instead of comparing every pair on large sheets.
  for (const { placements } of openSheets) {
    let active: { right: number; top: number; bottom: number }[] = [];
    for (const p of [...placements].sort((a, b) => a.xMm - b.xMm)) {
      const x = toUm(p.xMm), y = toUm(p.yMm);
      const right = x + toUm(p.widthMm), bottom = y + toUm(p.heightMm);
      if (x < marginUm || y < marginUm || right > sheetWUm - marginUm || bottom > sheetHUm - marginUm) {
        throw new Error('Placement outside usable sheet');
      }
      active = active.filter(a => a.right + kerfUm > x);
      if (active.some(a => a.bottom + kerfUm > y && bottom + kerfUm > a.top)) {
        throw new Error('Overlapping placements or insufficient kerf');
      }
      active.push({ right, top: y, bottom });
    }
  }
  const sheets: PackedSheet[] = openSheets.map((st, idx) => ({
    sheetIndex: idx + 1,
    widthMm: sheet.widthMm,
    heightMm: sheet.heightMm,
    usableWidthMm: fromUm(usableWUm),
    usableHeightMm: fromUm(usableHUm),
    marginMm,
    kerfMm: effectiveKerfMm,
    placements: st.placements,
    utilizationRatio: usableAreaUm2 > 0 ? Math.round((st.usedAreaUm2 / usableAreaUm2) * 10000) / 10000 : 0,
  }));

  return {
    sheets,
    sheetCount: sheets.length,
    unplaced,
  };
}

export function packCanonicalNestingParts(
  nestingParts: readonly CanonicalNestingPart[],
  sheet: SheetPackingSpec,
): SheetPackingResult {
  return packPartsOntoSheets(
    nestingParts.map(p => ({
      partId: p.partId,
      partName: p.partName,
      widthMm: p.cutDims.widthMm,
      heightMm: p.cutDims.heightMm,
      quantity: p.quantity,
      grainDirection: p.grainDirection,
      materialId: p.materialId,
      thicknessMm: p.thicknessMm,
    })),
    sheet,
  );
}
